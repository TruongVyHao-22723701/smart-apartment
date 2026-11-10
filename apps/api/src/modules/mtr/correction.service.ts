import { Injectable } from '@nestjs/common';
import { type Actor, PolicyEnforcer, type Resource } from '../../auth';
import { FileAttachPort } from '../../files';
import {
  ApprovalPort,
  AuditService,
  IdempotencyService,
  TxRunner,
  type TxContext,
  normalizeEndpoint,
  requestHash,
} from '../../platform';
import {
  CORRECTION_APPROVER_ROLE,
  CORRECTION_SUBJECT,
  PgReadingCorrections,
  assertNoDecrease,
} from './correction.gate';
import {
  DEFAULT_LIMIT,
  type RequestInfo,
  badField,
  conflict,
  decodeCursor,
  encodeCursor,
  ID,
  notFound,
  pgCode,
  pgConstraint,
  unprocessable,
} from './mtr.common';
import type {
  ListCorrectionsQuery,
  MeterReadingCorrectionDto,
  MeterReadingCorrectionListDto,
  RequestCorrectionDto,
} from './mtr.dto';

export const CA = {
  request: 'meter_reading_correction.request',
  read: 'meter_reading_correction.read',
  approve: 'meter_reading_correction.approve',
} as const;

interface CorrectionRow {
  id: string;
  reading_id: string;
  meter_id: string;
  building_id: string;
  period_id: string;
  value_m3_x1000: string | null;
  corrected_value_x1000: string;
  reason: string;
  evidence_file_id: string;
  requested_by: string;
  status: string;
  created_at: Date;
}

const rolesIn = (actor: Actor, buildingId: string): string[] => [
  ...new Set(
    actor.assignments
      .filter((a) => a.scope === 'global' || a.buildingId === buildingId)
      .map((a) => a.role as string),
  ),
];

/**
 * Corrections of a locked reading (FR-MTR-07, FR-MTR-09; api §8.4): request, read, reject. The approval moves money,
 * so FEE orchestrates it (data-model §6A) through `ReadingCorrections`; MTR never calls FEE or PAY.
 */
@Injectable()
export class CorrectionService {
  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly audit: AuditService,
    private readonly approvals: ApprovalPort,
    private readonly idempotency: IdempotencyService,
    private readonly files: FileAttachPort,
    private readonly gate: PgReadingCorrections,
  ) {}

  private select(tx: TxContext) {
    return tx.db
      .selectFrom('meter_reading_correction as c')
      .innerJoin('meter_reading as r', 'r.id', 'c.reading_id')
      .select([
        'c.id',
        'c.reading_id',
        'r.meter_id',
        'r.building_id',
        'r.period_id',
        'r.value_m3_x1000',
        'c.corrected_value_x1000',
        'c.reason',
        'c.evidence_file_id',
        'c.requested_by',
        'c.status',
        'c.created_at',
      ]);
  }

  private async view(tx: TxContext, rows: CorrectionRow[]): Promise<MeterReadingCorrectionDto[]> {
    const out: MeterReadingCorrectionDto[] = [];
    for (const r of rows) {
      const steps = await this.approvals.listForSubject(tx, {
        subjectType: CORRECTION_SUBJECT,
        subjectId: r.id,
      });
      const decided = [...steps].reverse().find((s) => s.decidedBy !== null);
      const rejected = steps.find((s) => s.status === 'rejected');
      out.push({
        id: r.id,
        reading_id: r.reading_id,
        meter_id: r.meter_id,
        building_id: r.building_id,
        period_id: r.period_id,
        original_value_m3_x1000: Number(r.value_m3_x1000),
        corrected_value_m3_x1000: Number(r.corrected_value_x1000),
        reason: r.reason,
        evidence_file_id: r.evidence_file_id,
        requested_by: r.requested_by,
        status: r.status,
        decided_by: decided?.decidedBy ?? null,
        reject_reason: rejected?.reason ?? null,
        affected: (await this.gate.impact(tx, r.id)).map((i) => ({
          period_id: i.periodId,
          unit_id: i.unitId,
        })),
        created_at: r.created_at.toISOString(),
      });
    }
    return out;
  }

  private async readingRef(id: string): Promise<(Resource & { status: string }) | undefined> {
    if (!ID.test(id)) return undefined;
    const row = await this.tx.run(({ db }) =>
      db
        .selectFrom('meter_reading')
        .select(['id', 'building_id', 'status'])
        .where('id', '=', id)
        .executeTakeFirst(),
    );
    return row
      ? { type: 'meter_reading', id: row.id, buildingId: row.building_id, status: row.status }
      : undefined;
  }

  private async correctionRef(id: string): Promise<Resource | undefined> {
    if (!ID.test(id)) return undefined;
    const row = await this.tx.run(async (tx) =>
      this.select(tx).where('c.id', '=', id).executeTakeFirst(),
    );
    return row ? { type: CORRECTION_SUBJECT, id: row.id, buildingId: row.building_id } : undefined;
  }

  async request(
    actor: Actor,
    input: RequestCorrectionDto,
    req: RequestInfo,
  ): Promise<MeterReadingCorrectionDto> {
    if (req.idempotencyKey === undefined) throw badField('Idempotency-Key', 'required');
    const reading = await this.enforcer.authorizeObject(
      actor,
      CA.request,
      () => this.readingRef(input.reading_id),
      req.requestId,
    );
    const reason = input.reason.trim();
    if (reason === '') throw badField('reason', 'required');
    const key = req.idempotencyKey;
    try {
      const created = await this.tx.run(async (tx) => {
        const claim = await this.idempotency.claim(tx, {
          key,
          userId: actor.userId,
          endpoint: normalizeEndpoint(req.method, req.url),
          requestHash: requestHash({ ...input, reason }),
        });
        if (claim.kind === 'replay') return this.loadOne(tx, (claim.body as { id: string }).id);
        const meter = await tx.db
          .selectFrom('meter_reading')
          .select('meter_id')
          .where('id', '=', input.reading_id)
          .executeTakeFirstOrThrow();
        await this.gate.lockMeter(tx, meter.meter_id);
        if (reading.status !== 'locked') {
          throw conflict('READING_NOT_LOCKED', 'Chỉ đính chính chỉ số đã khóa (FR-MTR-07)');
        }
        await assertNoDecrease(tx, input.reading_id, input.corrected_value_m3_x1000);
        await this.files.claim(tx, {
          fileId: input.evidence_file_id,
          callerId: actor.userId,
          purpose: 'evidence',
          buildingId: reading.buildingId ?? null,
        });
        const inserted = await tx.db
          .insertInto('meter_reading_correction')
          .values({
            reading_id: input.reading_id,
            corrected_value_x1000: String(input.corrected_value_m3_x1000),
            reason,
            evidence_file_id: input.evidence_file_id,
            requested_by: actor.userId,
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        await this.approvals.create(tx, {
          subjectType: CORRECTION_SUBJECT,
          subjectId: inserted.id,
          buildingId: reading.buildingId as string,
          stepRole: CORRECTION_APPROVER_ROLE,
          requestedBy: actor.userId,
        });
        const row = await this.loadOne(tx, inserted.id);
        await this.audit.record(tx, {
          actorUserId: actor.userId,
          action: CA.request,
          objectType: CORRECTION_SUBJECT,
          objectId: row.id,
          buildingId: row.building_id,
          after: {
            reading_id: row.reading_id,
            original_value_m3_x1000: Number(row.value_m3_x1000),
            corrected_value_m3_x1000: input.corrected_value_m3_x1000,
          },
          reason,
          correlationId: req.requestId,
        });
        await this.idempotency.complete(tx, key, 201, { id: row.id });
        return row;
      });
      return this.tx.run(
        async (tx) => (await this.view(tx, [created]))[0] as MeterReadingCorrectionDto,
      );
    } catch (err) {
      if (pgCode(err) === '23505' && pgConstraint(err) === 'meter_reading_correction_pending_uq') {
        throw conflict('CORRECTION_PENDING', 'Điểm đọc đã có một đính chính đang chờ duyệt');
      }
      throw err;
    }
  }

  private async loadOne(tx: TxContext, id: string): Promise<CorrectionRow> {
    return (await this.select(tx)
      .where('c.id', '=', id)
      .executeTakeFirstOrThrow()) as CorrectionRow;
  }

  /** api §8.4: the requester sees their own; readers of a building (BQL, KT, TQ, KY) see that building's. */
  async list(
    actor: Actor,
    query: ListCorrectionsQuery,
    requestId?: string,
  ): Promise<MeterReadingCorrectionListDto> {
    const scope = await this.enforcer.scopeFor(actor, CA.read);
    if (scope.kind === 'none') await this.enforcer.authorizeAction(actor, CA.read, requestId);
    const limit = query.limit ?? DEFAULT_LIMIT;
    const after = query.cursor === undefined ? undefined : decodeCursor(query.cursor);
    return this.tx.run(async (tx) => {
      let q = this.select(tx)
        .orderBy('c.id', 'desc')
        .limit(limit + 1);
      if (after !== undefined) q = q.where('c.id', '<', after);
      if (query.status !== undefined) q = q.where('c.status', '=', query.status);
      if (scope.kind === 'buildings') {
        const ids = scope.ids;
        q = q.where((eb) =>
          eb.or([eb('r.building_id', 'in', ids), eb('c.requested_by', '=', actor.userId)]),
        );
      } else if (scope.kind !== 'all') {
        q = q.where('c.requested_by', '=', actor.userId);
      }
      const rows = (await q.execute()) as CorrectionRow[];
      const page = rows.slice(0, limit);
      const last = page.at(-1);
      return {
        items: await this.view(tx, page),
        next_cursor: rows.length > limit && last ? encodeCursor(last.id) : null,
      };
    });
  }

  async get(actor: Actor, id: string, requestId?: string): Promise<MeterReadingCorrectionDto> {
    await this.enforcer.authorizeObject(actor, CA.read, () => this.correctionRef(id), requestId);
    return this.tx.run(async (tx) => {
      const row = await this.select(tx).where('c.id', '=', id).executeTakeFirst();
      if (!row) throw notFound();
      return (await this.view(tx, [row as CorrectionRow]))[0] as MeterReadingCorrectionDto;
    });
  }

  /** PROPOSAL (api §8.4 has no reject route): the approver turns a pending correction down, reason required. */
  async reject(
    actor: Actor,
    id: string,
    reasonIn: string,
    req: RequestInfo,
  ): Promise<MeterReadingCorrectionDto> {
    if (req.idempotencyKey === undefined) throw badField('Idempotency-Key', 'required');
    const reason = reasonIn.trim();
    if (reason === '') throw unprocessable('REASON_REQUIRED', 'Cần lý do từ chối', 'reason');
    const ref = await this.enforcer.authorizeObject(
      actor,
      CA.approve,
      () => this.correctionRef(id),
      req.requestId,
    );
    const key = req.idempotencyKey;
    return this.tx.run(async (tx) => {
      const claim = await this.idempotency.claim(tx, {
        key,
        userId: actor.userId,
        endpoint: normalizeEndpoint(req.method, req.url),
        requestHash: requestHash({ id, decision: 'rejected', reason }),
      });
      if (claim.kind === 'replay') return claim.body as MeterReadingCorrectionDto;
      const row = await tx.db
        .selectFrom('meter_reading_correction')
        .select('status')
        .where('id', '=', id)
        .forUpdate()
        .executeTakeFirst();
      if (!row) throw notFound();
      const pending = (
        await this.approvals.listForSubject(tx, { subjectType: CORRECTION_SUBJECT, subjectId: id })
      ).find((a) => a.status === 'pending');
      if (row.status !== 'pending' || !pending) {
        throw conflict('NOT_PENDING', 'Đính chính không còn chờ duyệt');
      }
      await this.approvals.decide(tx, {
        approvalId: pending.id,
        decision: 'rejected',
        actor: { userId: actor.userId, roles: rolesIn(actor, ref.buildingId as string) },
        reason,
      });
      await tx.db
        .updateTable('meter_reading_correction')
        .set({ status: 'rejected' })
        .where('id', '=', id)
        .execute();
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'meter_reading_correction.reject',
        objectType: CORRECTION_SUBJECT,
        objectId: id,
        buildingId: ref.buildingId as string,
        reason,
        correlationId: req.requestId,
      });
      const dto = (
        await this.view(tx, [await this.loadOne(tx, id)])
      )[0] as MeterReadingCorrectionDto;
      await this.idempotency.complete(tx, key, 200, dto);
      return dto;
    });
  }
}
