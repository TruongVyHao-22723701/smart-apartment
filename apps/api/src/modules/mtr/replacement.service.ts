import { Injectable } from '@nestjs/common';
import { type Actor, PolicyEnforcer } from '../../auth';
import {
  type ApprovalView,
  ApprovalPort,
  AuditService,
  IdempotencyService,
  TxRunner,
  type TxContext,
  normalizeEndpoint,
  requestHash,
} from '../../platform';
import {
  DEFAULT_LIMIT,
  type RequestInfo,
  badField,
  conflict,
  decodeCursor,
  encodeCursor,
  ID,
  notFound,
  unprocessable,
} from './mtr.common';
import type {
  ListReplacementsQuery,
  MeterReplacementDto,
  MeterReplacementListDto,
  RequestReplacementDto,
} from './mtr.dto';
import { loadPeriod } from './period.service';
import { REPLACEMENT_SUBJECT, ReadingService } from './reading.service';

export const REPLACEMENT_APPROVER_ROLE = 'BQL_HEAD';

interface ReplacementRow {
  id: string;
  meter_id: string;
  meter_serial_no: string | null;
  meter_kind: string;
  building_id: string;
  period_id: string;
  old_final_value_x1000: string;
  new_initial_value_x1000: string;
  reason: string;
  requested_by: string;
  created_at: Date;
}

/** Overall state of the newest approval round of a subject. */
function stateOf(steps: ApprovalView[]): { status: string; decidedBy: string | null } {
  if (steps.length === 0) return { status: 'pending', decidedBy: null };
  const round = Math.max(...steps.map((s) => s.round));
  const current = steps.filter((s) => s.round === round).sort((a, b) => a.step - b.step);
  const decided = [...current].reverse().find((s) => s.decidedBy !== null);
  const decidedBy = decided?.decidedBy ?? null;
  if (current.some((s) => s.status === 'rejected')) return { status: 'rejected', decidedBy };
  if (current.some((s) => s.status === 'cancelled')) return { status: 'cancelled', decidedBy };
  if (current.every((s) => s.status === 'approved')) return { status: 'approved', decidedBy };
  return { status: 'pending', decidedBy };
}

/** Meter replacement / roll-over (FR-MTR-03): request by the person in charge, approval by a BQL head. */
@Injectable()
export class ReplacementService {
  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly audit: AuditService,
    private readonly approvals: ApprovalPort,
    private readonly idempotency: IdempotencyService,
    private readonly readings: ReadingService,
  ) {}

  private select(tx: TxContext) {
    return tx.db
      .selectFrom('meter_replacement as r')
      .innerJoin('meter as m', 'm.id', 'r.meter_id')
      .select([
        'r.id',
        'r.meter_id',
        'm.serial_no as meter_serial_no',
        'm.kind as meter_kind',
        'm.building_id',
        'r.period_id',
        'r.old_final_value_x1000',
        'r.new_initial_value_x1000',
        'r.reason',
        'r.requested_by',
        'r.created_at',
      ]);
  }

  private async view(tx: TxContext, rows: ReplacementRow[]): Promise<MeterReplacementDto[]> {
    const out: MeterReplacementDto[] = [];
    for (const r of rows) {
      const steps = await this.approvals.listForSubject(tx, {
        subjectType: REPLACEMENT_SUBJECT,
        subjectId: r.id,
      });
      const state = stateOf(steps);
      out.push({
        id: r.id,
        meter_id: r.meter_id,
        meter_serial_no: r.meter_serial_no,
        meter_kind: r.meter_kind,
        building_id: r.building_id,
        period_id: r.period_id,
        old_final_value_x1000: Number(r.old_final_value_x1000),
        new_initial_value_x1000: Number(r.new_initial_value_x1000),
        reason: r.reason,
        requested_by: r.requested_by,
        status: state.status,
        decided_by: state.decidedBy,
        created_at: r.created_at.toISOString(),
      });
    }
    return out;
  }

  /** api §8.4: the requester sees their own, a BQL head sees the pending ones of their buildings. */
  async list(
    actor: Actor,
    query: ListReplacementsQuery,
    requestId?: string,
  ): Promise<MeterReplacementListDto> {
    const readScope = await this.enforcer.scopeFor(actor, 'meter_replacement.read_pending');
    const ownScope = await this.enforcer.scopeFor(actor, 'meter_replacement.request');
    if (readScope.kind === 'none' && ownScope.kind === 'none') {
      await this.enforcer.authorizeAction(actor, 'meter_replacement.request', requestId);
    }
    const limit = query.limit ?? DEFAULT_LIMIT;
    const after = query.cursor === undefined ? undefined : decodeCursor(query.cursor);
    return this.tx.run(async (tx) => {
      let q = this.select(tx)
        .orderBy('r.id', 'desc')
        .limit(limit + 1);
      if (after !== undefined) q = q.where('r.id', '<', after);
      if (readScope.kind === 'all') {
        // every building
      } else if (readScope.kind === 'buildings') {
        const ids = readScope.ids;
        q = q.where((eb) =>
          eb.or([eb('m.building_id', 'in', ids), eb('r.requested_by', '=', actor.userId)]),
        );
      } else {
        q = q.where('r.requested_by', '=', actor.userId);
      }
      const rows = await q.execute();
      const page = rows.slice(0, limit);
      let items = await this.view(tx, page);
      if (query.status !== undefined) items = items.filter((i) => i.status === query.status);
      const last = page.at(-1);
      return { items, next_cursor: rows.length > limit && last ? encodeCursor(last.id) : null };
    });
  }

  async request(
    actor: Actor,
    input: RequestReplacementDto,
    req: RequestInfo,
  ): Promise<MeterReplacementDto> {
    const meter = await this.enforcer.authorizeObject(
      actor,
      'meter_replacement.request',
      () => this.readings.meterRef(input.meter_id),
      req.requestId,
    );
    const reason = input.reason.trim();
    if (reason === '') throw badField('reason', 'required');
    const created = await this.tx.run(async (tx) => {
      if (req.idempotencyKey !== undefined) {
        const claim = await this.idempotency.claim(tx, {
          key: req.idempotencyKey,
          userId: actor.userId,
          endpoint: normalizeEndpoint(req.method, req.url),
          requestHash: requestHash({ ...input, reason }),
        });
        if (claim.kind === 'replay') {
          return this.loadOne(tx, (claim.body as { id: string }).id);
        }
      }
      await tx.db
        .selectFrom('meter')
        .select('id')
        .where('id', '=', meter.id as string)
        .forUpdate()
        .execute();
      const period = ID.test(input.period_id) ? await loadPeriod(tx, input.period_id) : undefined;
      if (!period) throw badField('period_id', 'invalid');
      if (period.reading_locked_at !== null) {
        throw conflict('PERIOD_LOCKED', 'Chỉ số của kỳ đã khóa');
      }
      const closing = await tx.db
        .selectFrom('meter_reading')
        .select('id')
        .where('meter_id', '=', input.meter_id)
        .where('period_id', '=', input.period_id)
        .where('reading_kind', '=', 'period_close')
        .executeTakeFirst();
      if (closing) {
        throw conflict('READING_EXISTS', 'Đồng hồ đã có chỉ số chốt của kỳ, không thay được nữa');
      }
      const prev = await tx.db
        .selectFrom('meter_reading')
        .select('value_m3_x1000')
        .where('meter_id', '=', input.meter_id)
        .where('value_m3_x1000', 'is not', null)
        .orderBy('measured_on', 'desc')
        .limit(1)
        .executeTakeFirst();
      if (prev && Number(prev.value_m3_x1000) > input.old_final_value_x1000) {
        throw unprocessable(
          'OLD_FINAL_BELOW_PREVIOUS',
          'Số cuối đồng hồ cũ nhỏ hơn chỉ số kỳ trước',
          'old_final_value_x1000',
        );
      }
      const inserted = await tx.db
        .insertInto('meter_replacement')
        .values({
          meter_id: input.meter_id,
          period_id: input.period_id,
          old_final_value_x1000: String(input.old_final_value_x1000),
          new_initial_value_x1000: String(input.new_initial_value_x1000),
          reason,
          requested_by: actor.userId,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await this.approvals.create(tx, {
        subjectType: REPLACEMENT_SUBJECT,
        subjectId: inserted.id,
        buildingId: meter.buildingId,
        stepRole: REPLACEMENT_APPROVER_ROLE,
        requestedBy: actor.userId,
      });
      const row = await this.loadOne(tx, inserted.id);
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'meter_replacement.request',
        objectType: 'meter_replacement',
        objectId: row.id,
        buildingId: row.building_id,
        after: {
          meter_id: row.meter_id,
          period_id: row.period_id,
          old_final_value_x1000: input.old_final_value_x1000,
          new_initial_value_x1000: input.new_initial_value_x1000,
        },
        reason,
        correlationId: req.requestId,
      });
      if (req.idempotencyKey !== undefined) {
        await this.idempotency.complete(tx, req.idempotencyKey, 201, { id: row.id });
      }
      return row;
    });
    return this.tx.run(async (tx) => (await this.view(tx, [created]))[0] as MeterReplacementDto);
  }

  private async loadOne(tx: TxContext, id: string): Promise<ReplacementRow> {
    return this.select(tx).where('r.id', '=', id).executeTakeFirstOrThrow();
  }

  async approve(actor: Actor, id: string, req: RequestInfo): Promise<MeterReplacementDto> {
    const ref = await this.enforcer.authorizeObject(
      actor,
      'meter_replacement.approve',
      async () => {
        if (!ID.test(id)) return undefined;
        const r = await this.tx.run(async (tx) =>
          this.select(tx).where('r.id', '=', id).executeTakeFirst(),
        );
        return r ? { type: 'meter_replacement', id: r.id, buildingId: r.building_id } : undefined;
      },
      req.requestId,
    );
    const roles = actor.assignments
      .filter((a) => a.scope === 'global' || a.buildingId === ref.buildingId)
      .map((a) => a.role as string);
    return this.tx.run(async (tx) => {
      if (req.idempotencyKey !== undefined) {
        const claim = await this.idempotency.claim(tx, {
          key: req.idempotencyKey,
          userId: actor.userId,
          endpoint: normalizeEndpoint(req.method, req.url),
          requestHash: requestHash({ id }),
        });
        if (claim.kind === 'replay') {
          return (await this.view(tx, [await this.loadOne(tx, id)]))[0] as MeterReplacementDto;
        }
      }
      const row = await this.loadOne(tx, id);
      const period = await loadPeriod(tx, row.period_id, true);
      if (!period) throw notFound();
      if (period.reading_locked_at !== null) {
        throw conflict('PERIOD_LOCKED', 'Chỉ số của kỳ đã khóa');
      }
      const pending = (
        await this.approvals.listForSubject(tx, { subjectType: REPLACEMENT_SUBJECT, subjectId: id })
      )
        .filter((a) => a.status === 'pending')
        .sort((a, b) => a.step - b.step)[0];
      if (!pending) throw conflict('NOT_PENDING', 'Đề nghị không ở trạng thái chờ duyệt');
      await this.approvals.decide(tx, {
        approvalId: pending.id,
        decision: 'approved',
        actor: { userId: actor.userId, roles },
      });
      const dto = (await this.view(tx, [row]))[0] as MeterReplacementDto;
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'meter_replacement.approve',
        objectType: 'meter_replacement',
        objectId: id,
        buildingId: row.building_id,
        after: { status: dto.status },
        correlationId: req.requestId,
      });
      if (req.idempotencyKey !== undefined) {
        await this.idempotency.complete(tx, req.idempotencyKey, 200, { id });
      }
      return dto;
    });
  }
}
