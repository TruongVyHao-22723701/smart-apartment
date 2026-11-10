import { Injectable } from '@nestjs/common';
import type { TxContext } from '../../platform';
import { UNIT_KIND, conflict, unprocessable } from './mtr.common';

export const CORRECTION_SUBJECT = 'meter_reading_correction';
/** The one approval step of a correction (FR-MTR-07: head/deputy of the management board). */
export const CORRECTION_APPROVER_ROLE = 'BQL_HEAD';

/**
 * δ of each reading: value of its newest approved correction − its original value (0 when none). The effective
 * value of a reading is `value + δ` (FR-MTR-07); one pending correction per reading, so id order = approval order.
 */
export async function readingDeltas(
  tx: TxContext,
  readingIds: readonly (string | null)[],
): Promise<Map<string, number>> {
  const ids = [...new Set(readingIds.filter((i): i is string => i !== null))];
  const out = new Map<string, number>();
  if (ids.length === 0) return out;
  const rows = await tx.db
    .selectFrom('meter_reading_correction as c')
    .innerJoin('meter_reading as r', 'r.id', 'c.reading_id')
    .select(['c.reading_id', 'c.corrected_value_x1000', 'r.value_m3_x1000'])
    .where('c.reading_id', 'in', ids)
    .where('c.status', '=', 'approved')
    .orderBy('c.id', 'asc')
    .execute();
  for (const r of rows) {
    out.set(r.reading_id, Number(r.corrected_value_x1000) - Number(r.value_m3_x1000));
  }
  return out;
}

export interface CorrectionRef {
  id: string;
  status: string;
  readingId: string;
  meterId: string;
  /** null for a master meter (it bills nothing). */
  unitId: string | null;
  buildingId: string;
  /** Period of the corrected reading. */
  periodId: string;
  originalValueX1000: number;
  correctedValueX1000: number;
  reason: string;
  evidenceFileId: string;
  requestedBy: string;
}

/** A period whose consumption a correction changes, for the unit that pays for it. */
export interface CorrectionImpact {
  periodId: string;
  unitId: string | null;
  /**
   * The changed stretch is measured from a reading older than the previous period (a period without a closing
   * reading in between): attributing it to one period is not the issue-time rule, so it needs manual handling
   * (plan §6 S08 fallback for SR-13: only the D-077 case is automatic).
   */
  spansPeriods: boolean;
}

interface ReadingLink {
  id: string;
  period_id: string;
  unit_id: string | null;
  value_m3_x1000: string | null;
  consumption_m3_x1000: string | null;
  prev_reading_id: string | null;
}

/**
 * The correction gate of MTR for the approval that FEE orchestrates (data-model §6A mechanism A): FEE never reads
 * the meter tables. Every method takes the caller's transaction; the caller holds period → unit locks first and
 * takes the meter lock here (§6 order).
 */
export abstract class ReadingCorrections {
  /** `lock`: FOR UPDATE on the correction row (after the meter lock, before the approval step: S84-01). */
  abstract find(tx: TxContext, id: string, lock?: boolean): Promise<CorrectionRef | undefined>;
  /** Step (3) of the lock order: the meter row, FOR UPDATE. */
  abstract lockMeter(tx: TxContext, meterId: string): Promise<void>;
  /** Periods whose consumption changes if the correction is applied (corrected reading and its successor). */
  abstract impact(tx: TxContext, id: string): Promise<CorrectionImpact[]>;
  /**
   * Re-reads the correction under lock, checks it is still pending and that no consumption goes below 0 with the
   * new value, then marks it approved. From then on the consumption gate returns the corrected figures.
   */
  abstract markApproved(tx: TxContext, id: string): Promise<CorrectionRef>;
}

/** Throws 422 when the value would make the reading or its successor consume less than 0 (BR-201). */
export async function assertNoDecrease(
  tx: TxContext,
  readingId: string,
  newValueX1000: number,
): Promise<void> {
  const reading = await linkOf(tx, readingId);
  const next = await successors(tx, readingId);
  const deltas = await readingDeltas(tx, [
    readingId,
    reading.prev_reading_id,
    ...next.map((n) => n.id),
  ]);
  const newDelta = newValueX1000 - Number(reading.value_m3_x1000);
  if ((deltas.get(readingId) ?? 0) === newDelta) {
    throw unprocessable(
      'NO_CHANGE',
      'Giá trị đính chính trùng giá trị hiệu lực',
      'corrected_value_m3_x1000',
    );
  }
  const own =
    reading.consumption_m3_x1000 === null
      ? 0
      : Number(reading.consumption_m3_x1000) +
        newDelta -
        (reading.prev_reading_id === null ? 0 : (deltas.get(reading.prev_reading_id) ?? 0));
  const after = next.map(
    (n) => Number(n.consumption_m3_x1000 ?? 0) + (deltas.get(n.id) ?? 0) - newDelta,
  );
  if (own < 0 || after.some((c) => c < 0)) {
    throw unprocessable(
      'READING_DECREASE',
      'Giá trị đính chính làm lượng tiêu thụ âm',
      'corrected_value_m3_x1000',
    );
  }
}

async function linkOf(tx: TxContext, readingId: string): Promise<ReadingLink> {
  return tx.db
    .selectFrom('meter_reading')
    .select([
      'id',
      'period_id',
      'unit_id',
      'value_m3_x1000',
      'consumption_m3_x1000',
      'prev_reading_id',
    ])
    .where('id', '=', readingId)
    .executeTakeFirstOrThrow();
}

/** Readings whose consumption is measured from `readingId` (the chain has at most one). */
async function successors(tx: TxContext, readingId: string): Promise<ReadingLink[]> {
  return tx.db
    .selectFrom('meter_reading')
    .select([
      'id',
      'period_id',
      'unit_id',
      'value_m3_x1000',
      'consumption_m3_x1000',
      'prev_reading_id',
    ])
    .where('prev_reading_id', '=', readingId)
    .where('status', 'not in', ['rejected', 'missing'])
    .orderBy('id')
    .execute();
}

/** True when `fromPeriod` is neither `toPeriod` nor the period right before it (by cutoff, same project). */
async function spans(tx: TxContext, fromPeriod: string, toPeriod: string): Promise<boolean> {
  if (fromPeriod === toPeriod) return false;
  const before = await tx.db
    .selectFrom('billing_period as p')
    .innerJoin('billing_period as t', (j) =>
      j.onRef('t.project_id', '=', 'p.project_id').onRef('p.cutoff_date', '<', 't.cutoff_date'),
    )
    .select('p.id')
    .where('t.id', '=', toPeriod)
    .orderBy('p.cutoff_date', 'desc')
    .limit(1)
    .executeTakeFirst();
  return before?.id !== fromPeriod;
}

@Injectable()
export class PgReadingCorrections extends ReadingCorrections {
  async find(tx: TxContext, id: string, lock = false): Promise<CorrectionRef | undefined> {
    let q = tx.db
      .selectFrom('meter_reading_correction as c')
      .innerJoin('meter_reading as r', 'r.id', 'c.reading_id')
      .innerJoin('meter as m', 'm.id', 'r.meter_id')
      .select([
        'c.id',
        'c.status',
        'c.reading_id',
        'r.meter_id',
        'm.kind',
        'm.unit_id',
        'r.building_id',
        'r.period_id',
        'r.value_m3_x1000',
        'c.corrected_value_x1000',
        'c.reason',
        'c.evidence_file_id',
        'c.requested_by',
      ])
      .where('c.id', '=', id);
    if (lock) q = q.forUpdate('c');
    const r = await q.executeTakeFirst();
    if (!r) return undefined;
    return {
      id: r.id,
      status: r.status,
      readingId: r.reading_id,
      meterId: r.meter_id,
      unitId: String(r.kind) === UNIT_KIND ? r.unit_id : null,
      buildingId: r.building_id,
      periodId: r.period_id,
      originalValueX1000: Number(r.value_m3_x1000),
      correctedValueX1000: Number(r.corrected_value_x1000),
      reason: r.reason,
      evidenceFileId: r.evidence_file_id,
      requestedBy: r.requested_by,
    };
  }

  async lockMeter(tx: TxContext, meterId: string): Promise<void> {
    await tx.db.selectFrom('meter').select('id').where('id', '=', meterId).forUpdate().execute();
  }

  async impact(tx: TxContext, id: string): Promise<CorrectionImpact[]> {
    const ref = await this.find(tx, id);
    if (!ref) return [];
    const reading = await linkOf(tx, ref.readingId);
    const out: CorrectionImpact[] = [];
    const add = (periodId: string, spansPeriods: boolean) => {
      const seen = out.find((o) => o.periodId === periodId);
      if (seen) seen.spansPeriods ||= spansPeriods;
      else out.push({ periodId, unitId: ref.unitId, spansPeriods });
    };
    // A baseline reading consumes nothing; only its successor changes.
    if (reading.consumption_m3_x1000 !== null) {
      const prev =
        reading.prev_reading_id === null ? undefined : await linkOf(tx, reading.prev_reading_id);
      add(reading.period_id, prev ? await spans(tx, prev.period_id, reading.period_id) : false);
    }
    for (const n of await successors(tx, ref.readingId)) {
      add(n.period_id, await spans(tx, reading.period_id, n.period_id));
    }
    return out;
  }

  async markApproved(tx: TxContext, id: string): Promise<CorrectionRef> {
    const ref = await this.find(tx, id, true);
    if (!ref) throw conflict('NOT_PENDING', 'Đính chính không còn chờ duyệt');
    if (ref.status !== 'pending') throw conflict('NOT_PENDING', 'Đính chính không còn chờ duyệt');
    await assertNoDecrease(tx, ref.readingId, ref.correctedValueX1000);
    await tx.db
      .updateTable('meter_reading_correction')
      .set({ status: 'approved' })
      .where('id', '=', id)
      .execute();
    return { ...ref, status: 'approved' };
  }
}
