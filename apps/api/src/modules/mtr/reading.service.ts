import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { type Actor, PolicyEnforcer, type Resource } from '../../auth';
import { FileAttachPort } from '../../files';
import {
  AppError,
  ApprovalPort,
  ApprovalSettingsPort,
  AuditService,
  Clock,
  IdempotencyService,
  SeparationOfDutiesError,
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
  dateText,
  decodeCursor,
  encodeCursor,
  ID,
  isRealDate,
  notFound,
  pgCode,
  pgConstraint,
  unprocessable,
} from './mtr.common';
import { readingDeltas } from './correction.gate';
import type {
  ListMetersQuery,
  ListReadingsQuery,
  MeterDto,
  MeterListDto,
  MeterReadingDto,
  MeterReadingListDto,
  OcrStatusDto,
  RecordReadingDto,
} from './mtr.dto';
import { OcrGate } from './ocr.gate';
import { loadPeriod } from './period.service';

export const REPLACEMENT_SUBJECT = 'meter_replacement';

export interface MeterRef extends Resource {
  buildingId: string;
  active: boolean;
}

/** What a reading needs from the replacement that was approved for its meter and period. */
interface AppliedReplacement {
  oldFinal: number;
  newInitial: number;
}

type Scope = { all: true } | { all: false; ids: string[] };

const READING_COLUMNS = [
  'id',
  'meter_id',
  'period_id',
  'building_id',
  'unit_id',
  'value_m3_x1000',
  'consumption_m3_x1000',
  'prev_reading_id',
  'photo_file_id',
  'reading_kind',
  'source',
  'status',
  'recorded_by',
  'verified_by',
  'verified_at',
  'recorded_at',
] as const;

type ReadingRow = {
  id: string;
  meter_id: string;
  period_id: string;
  building_id: string;
  unit_id: string | null;
  value_m3_x1000: string | null;
  consumption_m3_x1000: string | null;
  prev_reading_id: string | null;
  photo_file_id: string | null;
  reading_kind: string;
  measured_on: string;
  source: string;
  status: string;
  recorded_by: string;
  verified_by: string | null;
  verified_at: Date | null;
  recorded_at: Date;
};

const num = (v: string | null) => (v === null ? null : Number(v));

export function readingView(r: ReadingRow): MeterReadingDto {
  return {
    id: r.id,
    meter_id: r.meter_id,
    period_id: r.period_id,
    building_id: r.building_id,
    unit_id: r.unit_id,
    value_m3_x1000: num(r.value_m3_x1000),
    consumption_m3_x1000: num(r.consumption_m3_x1000),
    prev_reading_id: r.prev_reading_id,
    photo_file_id: r.photo_file_id,
    reading_kind: r.reading_kind,
    measured_on: r.measured_on,
    source: r.source,
    status: r.status,
    recorded_by: r.recorded_by,
    verified_by: r.verified_by,
    verified_at: r.verified_at === null ? null : r.verified_at.toISOString(),
    recorded_at: r.recorded_at.toISOString(),
  };
}

async function loadReading(
  tx: TxContext,
  id: string,
  lock = false,
): Promise<ReadingRow | undefined> {
  let q = tx.db
    .selectFrom('meter_reading')
    .select([...READING_COLUMNS, dateText('measured_on').as('measured_on')])
    .where('id', '=', id);
  if (lock) q = q.forUpdate();
  return q.executeTakeFirst();
}

/** FR-AUD-06: meter photos are kept 12 months (fixed, not configurable yet). */
const METER_PHOTO_RETAIN_MONTHS = 12;

/** Meters and readings: entry with photo, the no-decrease rule, second check (FR-MTR-01…06, 08). */
@Injectable()
export class ReadingService {
  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly audit: AuditService,
    private readonly approvals: ApprovalPort,
    private readonly settings: ApprovalSettingsPort,
    private readonly idempotency: IdempotencyService,
    private readonly files: FileAttachPort,
    private readonly clock: Clock,
    private readonly ocr: OcrGate,
  ) {}

  async ocrStatus(): Promise<OcrStatusDto> {
    return { enabled: (await this.ocrRefusal()) === undefined };
  }

  private async ocrRefusal(): Promise<AppError | undefined> {
    try {
      await this.ocr.assertEnabled();
      return undefined;
    } catch (err) {
      if (err instanceof AppError && ['AI_STOPPED', 'AI_DISABLED'].includes(err.code)) return err;
      throw err;
    }
  }

  /** Buildings whose meters the caller may see for any of these actions; 403 when there is none. */
  async scope(actor: Actor, actions: readonly string[], requestId?: string): Promise<Scope> {
    const ids = new Set<string>();
    for (const action of actions) {
      const s = await this.enforcer.scopeFor(actor, action);
      if (s.kind === 'all') return { all: true };
      if (s.kind === 'buildings') for (const id of s.ids) ids.add(id);
    }
    if (ids.size === 0) await this.enforcer.authorizeAction(actor, actions[0] as string, requestId);
    return { all: false, ids: [...ids] };
  }

  async meterRef(id: string): Promise<MeterRef | undefined> {
    if (!ID.test(id)) return undefined;
    const row = await this.tx.run(({ db }) =>
      db
        .selectFrom('meter')
        .select(['id', 'building_id', 'unit_id', 'active'])
        .where('id', '=', id)
        .executeTakeFirst(),
    );
    if (!row) return undefined;
    return {
      type: 'meter',
      id: row.id,
      buildingId: row.building_id,
      unitId: row.unit_id ?? undefined,
      active: row.active,
    };
  }

  async listMeters(
    actor: Actor,
    query: ListMetersQuery,
    requestId?: string,
  ): Promise<MeterListDto> {
    const scope = await this.scope(actor, ['meter_reading.record'], requestId);
    const limit = query.limit ?? DEFAULT_LIMIT;
    const after = query.cursor === undefined ? undefined : decodeCursor(query.cursor);
    const rows = await this.tx.run(async ({ db }) => {
      let q = db
        .selectFrom('meter')
        .select([
          'id',
          'building_id',
          'unit_id',
          'kind',
          'serial_no',
          'digits',
          'active',
          dateText('ended_on').as('ended_on'),
        ])
        .orderBy('id')
        .limit(limit + 1);
      if (query.building_id !== undefined) q = q.where('building_id', '=', query.building_id);
      if (query.kind !== undefined) q = q.where(sql<boolean>`kind::text = ${query.kind}`);
      if (after !== undefined) q = q.where('id', '>', after);
      if (!scope.all) q = q.where('building_id', 'in', scope.ids);
      return q.execute();
    });
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      items: page.map((r): MeterDto => ({ ...r, ended_on: r.ended_on })),
      next_cursor: rows.length > limit && last ? encodeCursor(last.id) : null,
    };
  }

  async list(
    actor: Actor,
    query: ListReadingsQuery,
    requestId?: string,
  ): Promise<MeterReadingListDto> {
    const scope = await this.scope(
      actor,
      ['meter_reading.record', 'meter_reading.verify'],
      requestId,
    );
    const limit = query.limit ?? DEFAULT_LIMIT;
    const after = query.cursor === undefined ? undefined : decodeCursor(query.cursor);
    const rows = await this.tx.run(async ({ db }) => {
      let q = db
        .selectFrom('meter_reading')
        .select([...READING_COLUMNS, dateText('measured_on').as('measured_on')])
        .orderBy('id', 'desc')
        .limit(limit + 1);
      if (query.period_id !== undefined) q = q.where('period_id', '=', query.period_id);
      if (query.building_id !== undefined) q = q.where('building_id', '=', query.building_id);
      if (query.meter_id !== undefined) q = q.where('meter_id', '=', query.meter_id);
      if (query.status !== undefined) q = q.where('status', '=', query.status);
      if (after !== undefined) q = q.where('id', '<', after);
      if (!scope.all) q = q.where('building_id', 'in', scope.ids);
      return q.execute();
    });
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      items: page.map(readingView),
      next_cursor: rows.length > limit && last ? encodeCursor(last.id) : null,
    };
  }

  /**
   * FR-MTR-01/02/05/06/08: record a reading. Policy decides on the stored meter (NT-B3: a building 1
   * technician naming a building 2 meter gets 404). The closing point and the day are unique; a
   * decrease is refused unless a replacement was approved for the meter and period (FR-MTR-03).
   */
  async record(actor: Actor, input: RecordReadingDto, req: RequestInfo): Promise<MeterReadingDto> {
    if (!isRealDate(input.measured_on)) throw badField('measured_on', 'invalid');
    const kind = input.reading_kind ?? 'period_close';
    const meter = await this.enforcer.authorizeObject(
      actor,
      'meter_reading.record',
      () => this.meterRef(input.meter_id),
      req.requestId,
    );
    if (input.photo_file_id === undefined) {
      throw unprocessable('PHOTO_REQUIRED', 'Cần ảnh đồng hồ kèm chỉ số', 'photo_file_id');
    }
    const source = input.source ?? 'manual';
    // FR-AI-09 order: Policy first (above), then kill switch and flag. Thrown after the replay check, so a
    // retry of a reading that was already saved still gets its answer.
    const refusal = source === 'ocr' ? await this.ocrRefusal() : undefined;
    const values = {
      ...(source === 'ocr' ? { source } : {}),
      meter_id: input.meter_id,
      period_id: input.period_id,
      value: input.value_m3_x1000,
      photo: input.photo_file_id,
      kind,
      measured_on: input.measured_on,
    };
    try {
      const row = await this.tx.run(async (tx) => {
        if (req.idempotencyKey !== undefined) {
          const claim = await this.idempotency.claim(tx, {
            key: req.idempotencyKey,
            userId: actor.userId,
            endpoint: normalizeEndpoint(req.method, req.url),
            requestHash: requestHash(values),
          });
          if (claim.kind === 'replay') {
            return (await loadReading(tx, (claim.body as { id: string }).id)) as ReadingRow;
          }
        }
        if (refusal) throw refusal;
        // One writer per meter: lock its row so two entries are checked one after the other.
        const locked = await tx.db
          .selectFrom('meter')
          .select(['active'])
          .where('id', '=', meter.id as string)
          .forUpdate()
          .executeTakeFirstOrThrow();
        if (!locked.active) throw conflict('METER_INACTIVE', 'Đồng hồ đã ngừng hiệu lực');
        const period = ID.test(input.period_id) ? await loadPeriod(tx, input.period_id) : undefined;
        if (!period) throw badField('period_id', 'invalid');
        if (period.reading_locked_at !== null) {
          throw conflict('PERIOD_LOCKED', 'Chỉ số của kỳ đã khóa');
        }
        if (input.measured_on < period.period_start || input.measured_on > period.cutoff_date) {
          throw unprocessable('OUT_OF_PERIOD', 'Ngày đo nằm ngoài kỳ', 'measured_on');
        }
        const closing = await tx.db
          .selectFrom('meter_reading')
          .select('id')
          .where('meter_id', '=', input.meter_id)
          .where('period_id', '=', input.period_id)
          .where('reading_kind', '=', 'period_close')
          .executeTakeFirst();
        if (closing) throw conflict('READING_EXISTS', 'Đồng hồ đã có chỉ số chốt của kỳ');
        const latest = await tx.db
          .selectFrom('meter_reading')
          .select(['id', 'value_m3_x1000', dateText('measured_on').as('measured_on')])
          .where('meter_id', '=', input.meter_id)
          .where('value_m3_x1000', 'is not', null)
          .orderBy('measured_on', 'desc')
          .limit(1)
          .executeTakeFirst();
        if (latest && latest.measured_on >= input.measured_on) {
          throw conflict('READING_OUT_OF_ORDER', 'Đã có chỉ số cùng hoặc sau ngày đo này');
        }
        const replacement = await this.appliedReplacement(tx, input.meter_id, input.period_id);
        const consumption = this.consumption(
          latest ? Number(latest.value_m3_x1000) : null,
          input.value_m3_x1000,
          replacement,
        );
        // The stored figure is measured from the original previous value; an approved correction of that value
        // (FR-MTR-07) moves the effective figure by −δ, which must not go below 0 either (BR-201).
        if (consumption !== null && latest) {
          const prevDelta = (await readingDeltas(tx, [latest.id])).get(latest.id) ?? 0;
          if (consumption - prevDelta < 0) {
            throw unprocessable('READING_DECREASE', 'Số đọc nhỏ hơn kỳ trước', 'value_m3_x1000');
          }
        }
        await this.files.claim(tx, {
          fileId: input.photo_file_id as string,
          callerId: actor.userId,
          purpose: 'meter_photo',
          buildingId: meter.buildingId,
          retainMonths: METER_PHOTO_RETAIN_MONTHS,
        });
        const inserted = await tx.db
          .insertInto('meter_reading')
          .values({
            meter_id: input.meter_id,
            period_id: input.period_id,
            building_id: meter.buildingId,
            unit_id: meter.unitId ?? null,
            value_m3_x1000: String(input.value_m3_x1000),
            prev_reading_id: latest?.id ?? null,
            consumption_m3_x1000: consumption === null ? null : String(consumption),
            photo_file_id: input.photo_file_id as string,
            reading_kind: kind,
            measured_on: input.measured_on,
            source,
            status: 'recorded',
            recorded_by: actor.userId,
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        const created = (await loadReading(tx, inserted.id)) as ReadingRow;
        await this.audit.record(tx, {
          actorUserId: actor.userId,
          action: 'meter_reading.record',
          objectType: 'meter_reading',
          objectId: created.id,
          buildingId: created.building_id,
          after: {
            meter_id: created.meter_id,
            period_id: created.period_id,
            source: created.source,
            reading_kind: created.reading_kind,
            value_m3_x1000: num(created.value_m3_x1000),
            consumption_m3_x1000: num(created.consumption_m3_x1000),
          },
          correlationId: req.requestId,
        });
        if (req.idempotencyKey !== undefined) {
          await this.idempotency.complete(tx, req.idempotencyKey, 201, { id: created.id });
        }
        return created;
      });
      return readingView(row);
    } catch (err) {
      if (err instanceof AppError && err.code === 'READING_DECREASE') {
        await this.noteBlockedDecrease(actor, meter, input, req);
      }
      if (pgCode(err) === '23505') {
        const c = pgConstraint(err);
        if (c === 'meter_reading_photo_uq') throw conflict('PHOTO_IN_USE', 'Ảnh đã được dùng');
        throw conflict('READING_EXISTS', 'Đồng hồ đã có chỉ số tại điểm này');
      }
      throw err;
    }
  }

  /**
   * A refused lower reading rolled its transaction back and left no trace, so the AS-08 report could not count it.
   * The attempt is logged in its own transaction (ids and the entered figure, no photo, no person data). A failure
   * here must never hide the 422 the caller is about to get.
   */
  private async noteBlockedDecrease(
    actor: Actor,
    meter: { id?: string; buildingId?: string },
    input: RecordReadingDto,
    req: RequestInfo,
  ): Promise<void> {
    try {
      await this.tx.run((tx) =>
        this.audit.record(tx, {
          actorUserId: actor.userId,
          action: 'meter_reading.decrease_blocked',
          objectType: 'meter',
          objectId: meter.id,
          buildingId: meter.buildingId,
          after: {
            meter_id: input.meter_id,
            period_id: input.period_id,
            value_m3_x1000: input.value_m3_x1000,
          },
          correlationId: req.requestId,
        }),
      );
    } catch {
      // best effort: the report is a count, the refusal is what matters
    }
  }

  /** consumption = value - previous; a decrease needs an approved replacement (BR-201, FR-MTR-02/03). */
  private consumption(
    prev: number | null,
    value: number,
    replacement: AppliedReplacement | undefined,
  ): number | null {
    if (prev === null) return null; // first reading: a baseline, nothing to consume yet
    if (replacement) {
      if (replacement.oldFinal < prev || value < replacement.newInitial) {
        throw unprocessable('READING_DECREASE', 'Số đọc nhỏ hơn kỳ trước', 'value_m3_x1000');
      }
      return replacement.oldFinal - prev + (value - replacement.newInitial);
    }
    if (value < prev) {
      throw unprocessable('READING_DECREASE', 'Số đọc nhỏ hơn kỳ trước', 'value_m3_x1000');
    }
    return value - prev;
  }

  /** The newest replacement of the meter in the period whose approval chain is complete. */
  private async appliedReplacement(
    tx: TxContext,
    meterId: string,
    periodId: string,
  ): Promise<AppliedReplacement | undefined> {
    const rows = await tx.db
      .selectFrom('meter_replacement')
      .select(['id', 'old_final_value_x1000', 'new_initial_value_x1000'])
      .where('meter_id', '=', meterId)
      .where('period_id', '=', periodId)
      .orderBy('id', 'desc')
      .execute();
    for (const r of rows) {
      const steps = await this.approvals.listForSubject(tx, {
        subjectType: REPLACEMENT_SUBJECT,
        subjectId: r.id,
      });
      const round = Math.max(0, ...steps.map((s) => s.round));
      const current = steps.filter((s) => s.round === round);
      if (current.length > 0 && current.every((s) => s.status === 'approved')) {
        return {
          oldFinal: Number(r.old_final_value_x1000),
          newInitial: Number(r.new_initial_value_x1000),
        };
      }
    }
    return undefined;
  }

  /** FR-MTR-04: second check by the technician; the recorder cannot check their own entry. */
  async verify(actor: Actor, id: string, req: RequestInfo): Promise<MeterReadingDto> {
    const ref = await this.enforcer.authorizeObject(
      actor,
      'meter_reading.verify',
      async () => {
        if (!ID.test(id)) return undefined;
        const r = await this.tx.run(({ db }) =>
          db
            .selectFrom('meter_reading')
            .select(['id', 'building_id', 'unit_id'])
            .where('id', '=', id)
            .executeTakeFirst(),
        );
        return r
          ? {
              type: 'meter_reading',
              id: r.id,
              buildingId: r.building_id,
              unitId: r.unit_id ?? undefined,
            }
          : undefined;
      },
      req.requestId,
    );
    const row = await this.tx.run(async (tx) => {
      if (req.idempotencyKey !== undefined) {
        const claim = await this.idempotency.claim(tx, {
          key: req.idempotencyKey,
          userId: actor.userId,
          endpoint: normalizeEndpoint(req.method, req.url),
          requestHash: requestHash({ id }),
        });
        if (claim.kind === 'replay') return (await loadReading(tx, id)) as ReadingRow;
      }
      const before = await loadReading(tx, id, true);
      if (!before) throw notFound();
      if (before.status === 'locked') throw conflict('PERIOD_LOCKED', 'Chỉ số của kỳ đã khóa');
      if (before.status !== 'recorded') {
        throw conflict('READING_NOT_VERIFIABLE', 'Chỉ số không ở trạng thái chờ kiểm');
      }
      if (
        before.recorded_by === actor.userId &&
        (await this.settings.separationOfDuties(tx, ref.buildingId ?? null))
      ) {
        throw new SeparationOfDutiesError();
      }
      await tx.db
        .updateTable('meter_reading')
        .set({ status: 'verified', verified_by: actor.userId, verified_at: this.clock.now() })
        .where('id', '=', id)
        .execute();
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'meter_reading.verify',
        objectType: 'meter_reading',
        objectId: id,
        buildingId: before.building_id,
        before: { status: before.status },
        after: { status: 'verified' },
        correlationId: req.requestId,
      });
      if (req.idempotencyKey !== undefined) {
        await this.idempotency.complete(tx, req.idempotencyKey, 200, { id });
      }
      return (await loadReading(tx, id)) as ReadingRow;
    });
    return readingView(row);
  }
}
