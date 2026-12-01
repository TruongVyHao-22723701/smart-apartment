import { Injectable } from '@nestjs/common';
import { sql, type Selectable } from 'kysely';
import { AuditService } from '../audit/audit.service';
import { Clock } from '../clock/clock';
import type { ApprovalRequest } from '../db/schema';
import { AppError } from '../errors/app-error';
import type { TxContext } from '../tx/tx-context';
import {
  ApprovalPort,
  ApprovalSettingsPort,
  BQT_STEP_ROLE,
  SeparationOfDutiesError,
  type ApprovalStatus,
  type ApprovalView,
  type CreateApprovalRequest,
  type DecideRequest,
  type DecideResult,
} from './approval.port';

const ID = /^[0-9]{1,18}$/;
const SUBJECT_MAX = 40;
const ROLE_MAX = 30;
const REASON_MAX = 500;

type Row = Selectable<ApprovalRequest>;

function view(row: Row): ApprovalView {
  return {
    id: String(row.id),
    subjectType: row.subject_type,
    subjectId: String(row.subject_id),
    buildingId: buildingIdOf(row),
    step: row.step as 1 | 2,
    round: row.round,
    stepRole: row.step_role,
    status: row.status as ApprovalStatus,
    requestedBy: String(row.requested_by),
    decidedBy: row.decided_by === null ? null : String(row.decided_by),
    decidedAt: row.decided_at,
    reason: row.reason,
  };
}

function buildingIdOf(row: Row): string | null {
  return row.building_id === null ? null : String(row.building_id);
}

function invalid(detail: string): AppError {
  return new AppError(500, 'APPROVAL_REQUEST_INVALID', 'Yêu cầu duyệt không hợp lệ', detail);
}

function validation(field: string, code: string): AppError {
  return new AppError(422, 'VALIDATION', 'Dữ liệu không hợp lệ', undefined, [{ field, code }]);
}

/**
 * `approval_request` implementation (D-082). The decision locks its row (FOR UPDATE) so two
 * concurrent approvals serialise and the second sees a non-pending row. Maker-checker is checked here
 * and again by the table trigger; audit rows are written in the same transaction.
 */
@Injectable()
export class PgApprovalService extends ApprovalPort {
  constructor(
    private readonly clock: Clock,
    private readonly audit: AuditService,
    private readonly settings: ApprovalSettingsPort,
  ) {
    super();
  }

  async create(tx: TxContext, request: CreateApprovalRequest): Promise<ApprovalView[]> {
    let round = request.round ?? 1;
    if (
      request.subjectType.length === 0 ||
      request.subjectType.length > SUBJECT_MAX ||
      request.stepRole.length === 0 ||
      request.stepRole.length > ROLE_MAX ||
      !ID.test(request.subjectId) ||
      !ID.test(request.requestedBy) ||
      (request.buildingId !== undefined && !ID.test(request.buildingId)) ||
      !Number.isInteger(round) ||
      round < 1 ||
      round > 32767
    ) {
      throw invalid('create');
    }
    const buildingId = request.buildingId ?? null;
    // One chain per subject at a time (PROPOSAL, not a DBML index): serialise creators of the same
    // subject with an advisory lock, then refuse while any round is still pending.
    const lockKey = `approval:${request.subjectType}:${request.subjectId}`;
    await sql`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`.execute(tx.db);
    const open = await tx.db
      .selectFrom('approval_request')
      .select('id')
      .where('subject_type', '=', request.subjectType)
      .where('subject_id', '=', request.subjectId)
      .where('status', '=', 'pending')
      .limit(1)
      .executeTakeFirst();
    if (open) {
      throw new AppError(
        409,
        'APPROVAL_PENDING',
        'Đối tượng này đang có yêu cầu duyệt chờ xử lý',
        request.subjectType,
      );
    }
    if (request.round === undefined) {
      const last = await tx.db
        .selectFrom('approval_request')
        .select((eb) => eb.fn.max('round').as('max'))
        .where('subject_type', '=', request.subjectType)
        .where('subject_id', '=', request.subjectId)
        .executeTakeFirst();
      round = Number(last?.max ?? 0) + 1;
    }
    const steps: { step: 1 | 2; role: string }[] = [{ step: 1, role: request.stepRole }];
    if (request.bqtEligible === true && (await this.settings.bqtStepEnabled(tx, buildingId))) {
      steps.push({ step: 2, role: BQT_STEP_ROLE });
    }
    const created: ApprovalView[] = [];
    for (const { step, role } of steps) {
      const row = await tx.db
        .insertInto('approval_request')
        .values({
          subject_type: request.subjectType,
          subject_id: request.subjectId,
          building_id: buildingId,
          step,
          round,
          step_role: role,
          requested_by: request.requestedBy,
        })
        .onConflict((oc) => oc.columns(['subject_type', 'subject_id', 'round', 'step']).doNothing())
        .returningAll()
        .executeTakeFirst();
      if (!row) {
        throw new AppError(
          409,
          'APPROVAL_DUPLICATE',
          'Đã có yêu cầu duyệt cho đối tượng này',
          `${request.subjectType} lần ${round}`,
        );
      }
      created.push(view(row));
      await this.audit.record(tx, {
        actorUserId: request.requestedBy,
        action: 'approval.request',
        objectType: 'approval_request',
        objectId: row.id,
        buildingId: buildingId ?? undefined,
        after: {
          subject_type: row.subject_type,
          subject_id: String(row.subject_id),
          step,
          round,
          step_role: role,
          status: 'pending',
        },
      });
    }
    return created;
  }

  async decide(tx: TxContext, request: DecideRequest): Promise<DecideResult> {
    const { actor, decision } = request;
    if (!ID.test(request.approvalId) || !ID.test(actor.userId)) throw invalid('decide');
    const reason = request.reason?.trim();
    if (decision === 'rejected' && !reason) throw validation('reason', 'REQUIRED');
    if (reason && reason.length > REASON_MAX) throw validation('reason', 'TOO_LONG');

    // Lock every row of the round in one statement, in step order, so decide(step 1) and decide(step 2)
    // never lock in opposite orders (no deadlock); the row is read again under the lock.
    const head = await tx.db
      .selectFrom('approval_request')
      .select(['subject_type', 'subject_id', 'round'])
      .where('id', '=', request.approvalId)
      .executeTakeFirst();
    if (!head) throw new AppError(404, 'APPROVAL_NOT_FOUND', 'Không tìm thấy yêu cầu duyệt');
    const chain = await tx.db
      .selectFrom('approval_request')
      .selectAll()
      .where('subject_type', '=', head.subject_type)
      .where('subject_id', '=', head.subject_id)
      .where('round', '=', head.round)
      .orderBy('step')
      .forUpdate()
      .execute();
    const row = chain.find((r) => String(r.id) === request.approvalId);
    if (!row) throw new AppError(404, 'APPROVAL_NOT_FOUND', 'Không tìm thấy yêu cầu duyệt');
    if (row.status !== 'pending') {
      throw new AppError(
        409,
        'APPROVAL_NOT_PENDING',
        'Yêu cầu duyệt đã được xử lý',
        `trạng thái ${row.status}`,
      );
    }
    // The role set comes from the caller's session; see the contract on ApprovalPort.decide.
    if (!actor.roles.includes(row.step_role)) {
      throw new AppError(403, 'FORBIDDEN', 'Không đủ quyền thực hiện thao tác này');
    }
    const siblings = chain.filter((r) => r.id !== row.id);
    if (siblings.some((x) => x.step < row.step && x.status !== 'approved')) {
      throw new AppError(
        409,
        'APPROVAL_STEP_ORDER',
        'Bước trước chưa được duyệt',
        `bước ${row.step}`,
      );
    }

    // Maker-checker (security-design §3.7, D-018): neither approve nor reject by the maker, and no
    // later step by someone who decided an earlier step of the round. A maker withdraws with cancelPending.
    const conflict =
      String(row.requested_by) === actor.userId ||
      siblings.some((x) => x.step < row.step && String(x.decided_by) === actor.userId);
    let waived = false;
    if (conflict) {
      if (await this.settings.separationOfDuties(tx, buildingIdOf(row))) {
        throw new SeparationOfDutiesError();
      }
      waived = true;
      // Tell the table trigger the next statement runs with separation off (NT-D3); reset below.
      await sql`SELECT set_config('sa.separation_disabled', 'on', true)`.execute(tx.db);
    }

    const updated = await tx.db
      .updateTable('approval_request')
      .set({
        status: decision,
        decided_by: actor.userId,
        decided_at: this.clock.now(),
        reason: reason ?? null,
      })
      .where('id', '=', row.id)
      .where('status', '=', 'pending')
      .returningAll()
      .executeTakeFirstOrThrow();
    if (waived) {
      await sql`SELECT set_config('sa.separation_disabled', 'off', true)`.execute(tx.db);
    }

    const base = {
      actorUserId: actor.userId,
      objectType: 'approval_request',
      objectId: row.id,
      buildingId: buildingIdOf(row) ?? undefined,
    };
    if (waived) {
      await this.audit.record(tx, {
        ...base,
        action: 'separation_disabled',
        after: {
          subject_type: row.subject_type,
          subject_id: String(row.subject_id),
          step: row.step,
          requested_by: String(row.requested_by),
          decided_by: actor.userId,
        },
      });
    }
    await this.audit.record(tx, {
      ...base,
      action: decision === 'approved' ? 'approval.approve' : 'approval.reject',
      before: { status: 'pending' },
      after: {
        status: decision,
        subject_type: row.subject_type,
        subject_id: String(row.subject_id),
        step: row.step,
        round: row.round,
        requested_by: String(row.requested_by),
        separation_waived: waived,
      },
      reason,
    });

    if (decision === 'rejected') {
      // A rejection ends the chain: later pending steps are cancelled (resubmit as round + 1).
      for (const s of siblings.filter((x) => x.step > row.step && x.status === 'pending')) {
        await this.cancelRow(tx, s, actor.userId, 'bước trước bị từ chối');
      }
    }
    const chainApproved = decision === 'approved' && !siblings.some((s) => s.step > row.step);
    return { approval: view(updated), chainApproved, separationWaived: waived };
  }

  async cancelPending(
    tx: TxContext,
    subject: { subjectType: string; subjectId: string },
    actor: { userId: string | null; reason: string },
  ): Promise<number> {
    const reason = actor.reason.trim();
    if (
      !ID.test(subject.subjectId) ||
      subject.subjectType.length === 0 ||
      subject.subjectType.length > SUBJECT_MAX ||
      (actor.userId !== null && !ID.test(actor.userId))
    ) {
      throw invalid('cancelPending');
    }
    if (!reason) throw validation('reason', 'REQUIRED');
    if (reason.length > REASON_MAX) throw validation('reason', 'TOO_LONG');
    const rows = await tx.db
      .selectFrom('approval_request')
      .selectAll()
      .where('subject_type', '=', subject.subjectType)
      .where('subject_id', '=', subject.subjectId)
      .where('status', '=', 'pending')
      .orderBy('round')
      .orderBy('step')
      .forUpdate()
      .execute();
    for (const r of rows) await this.cancelRow(tx, r, actor.userId, reason);
    return rows.length;
  }

  async get(tx: TxContext, approvalId: string): Promise<ApprovalView | null> {
    if (!ID.test(approvalId)) return null;
    const row = await tx.db
      .selectFrom('approval_request')
      .selectAll()
      .where('id', '=', approvalId)
      .executeTakeFirst();
    return row ? view(row) : null;
  }

  async listForSubject(
    tx: TxContext,
    subject: { subjectType: string; subjectId: string },
  ): Promise<ApprovalView[]> {
    if (!ID.test(subject.subjectId)) return [];
    const rows = await tx.db
      .selectFrom('approval_request')
      .selectAll()
      .where('subject_type', '=', subject.subjectType)
      .where('subject_id', '=', subject.subjectId)
      .orderBy('round')
      .orderBy('step')
      .execute();
    return rows.map(view);
  }

  private async cancelRow(
    tx: TxContext,
    row: Row,
    userId: string | null,
    reason: string,
  ): Promise<void> {
    const res = await tx.db
      .updateTable('approval_request')
      .set({ status: 'cancelled', decided_by: userId, decided_at: this.clock.now(), reason })
      .where('id', '=', row.id)
      .where('status', '=', 'pending')
      .executeTakeFirst();
    if (Number(res.numUpdatedRows) !== 1) return;
    await this.audit.record(tx, {
      actorUserId: userId,
      action: 'approval.cancel',
      objectType: 'approval_request',
      objectId: row.id,
      buildingId: buildingIdOf(row) ?? undefined,
      before: { status: 'pending' },
      after: { status: 'cancelled', step: row.step, round: row.round },
      reason,
    });
  }
}
