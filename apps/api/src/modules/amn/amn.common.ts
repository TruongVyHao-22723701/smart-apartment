import { sql } from 'kysely';
import { AppError, type TxContext, businessDate } from '../../platform';

/** What the controller passes on from the request (idempotency binding, correlation id). */
export interface RequestInfo {
  method: string;
  url: string;
  requestId?: string;
  idempotencyKey?: string;
}

export const notFound = () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy');
export const conflict = (title: string, detail?: string) =>
  new AppError(409, 'STATE_CONFLICT', title, detail);
export const badField = (field: string, code: string) =>
  new AppError(400, 'BAD_REQUEST', 'Dữ liệu gửi lên không hợp lệ', undefined, [{ field, code }]);
export const invalid = (field: string, code: string, title = 'Dữ liệu không hợp lệ') =>
  new AppError(422, 'VALIDATION', title, undefined, [{ field, code }]);

export const pgCode = (err: unknown): string | undefined => (err as { code?: string }).code;

/** Vietnam is UTC+7 all year (no daylight saving), so local time is a fixed shift from UTC. */
const VN_OFFSET_MS = 7 * 3_600_000;
const DAY_MS = 86_400_000;

/** Minutes since local midnight in Vietnam. */
export function minuteOfDay(instant: Date): number {
  const local = new Date(instant.getTime() + VN_OFFSET_MS);
  return local.getUTCHours() * 60 + local.getUTCMinutes();
}

/** Instant of `YYYY-MM-DD` 00:00 Vietnam time. */
export const startOfDay = (date: string): Date => new Date(`${date}T00:00:00+07:00`);

/** `YYYY-MM-DD` shifted by `days` calendar days. */
export function addDays(date: string, days: number): string {
  return new Date(startOfDay(date).getTime() + days * DAY_MS + VN_OFFSET_MS)
    .toISOString()
    .slice(0, 10);
}

/** `HH:MM[:SS]` (a Postgres `time`) as minutes since midnight. */
export function timeMinutes(text: string): number {
  const [h, m] = text.split(':');
  return Number(h) * 60 + Number(m);
}

export type QuotaPeriod = 'week' | 'month';

/**
 * Quota window around a local date: ISO week (Monday–Sunday) or calendar month, as half-open
 * instants `[from, to)` in Vietnam time (FR-AMN-02, BR-798).
 */
export function quotaWindow(period: QuotaPeriod, date: string): { from: Date; to: Date } {
  if (period === 'month') {
    const first = `${date.slice(0, 7)}-01`;
    const [y, m] = [Number(date.slice(0, 4)), Number(date.slice(5, 7))];
    const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
    return { from: startOfDay(first), to: startOfDay(next) };
  }
  const dow = new Date(`${date}T12:00:00+07:00`).getUTCDay(); // 0 = Sunday
  const monday = addDays(date, -((dow + 6) % 7));
  return { from: startOfDay(monday), to: startOfDay(addDays(monday, 7)) };
}

/** Calendar quarter (Vietnam time) holding a local date, with a key such as `2026Q4` (FR-AMN-05). */
export function quarterOf(date: string): { key: string; from: Date; to: Date } {
  const y = Number(date.slice(0, 4));
  const q = Math.floor((Number(date.slice(5, 7)) - 1) / 3);
  const first = (n: number) =>
    `${y + Math.floor(n / 4)}-${String((n % 4) * 3 + 1).padStart(2, '0')}-01`;
  return { key: `${y}Q${q + 1}`, from: startOfDay(first(q)), to: startOfDay(first(q + 1)) };
}

export const localDate = businessDate;

/**
 * Serialises quota counting for one unit (quota is per unit, AF-027 default): two parallel bookings
 * of the same unit queue here, so both cannot see "one left". Held to the end of the transaction.
 */
export async function lockUnitQuota(tx: TxContext, unitId: string): Promise<void> {
  await sql`SELECT pg_advisory_xact_lock(hashtextextended(${`amn.quota:${unitId}`}, 0))`.execute(
    tx.db,
  );
}

/** Seats a booking holds in capacity mode: the holder plus the guests (SEQ-OPEN: n = 1 + guests). */
export const seats = (guests: number): number => 1 + guests;

/**
 * Gives seats back to `amenity_slot_load` after bookings were cancelled (capacity mode only).
 * Rows are applied in (amenity, slot) order so two releases never wait for each other in a cycle.
 */
export async function releaseSeats(
  tx: TxContext,
  released: readonly {
    amenity_id: string;
    slot_start: Date;
    guests: number;
    slot_exclusive: boolean;
  }[],
): Promise<void> {
  const sums = new Map<string, { amenityId: string; slotStart: Date; n: number }>();
  for (const b of released) {
    if (b.slot_exclusive) continue;
    const key = `${b.amenity_id}|${b.slot_start.toISOString()}`;
    const hit = sums.get(key);
    if (hit) hit.n += seats(b.guests);
    else sums.set(key, { amenityId: b.amenity_id, slotStart: b.slot_start, n: seats(b.guests) });
  }
  const ordered = [...sums.values()].sort(
    (a, b) =>
      Number(BigInt(a.amenityId) - BigInt(b.amenityId)) ||
      a.slotStart.getTime() - b.slotStart.getTime(),
  );
  for (const s of ordered) {
    await tx.db
      .updateTable('amenity_slot_load')
      .set({ booked: sql`booked - ${s.n}` })
      .where('amenity_id', '=', s.amenityId)
      .where('slot_start', '=', s.slotStart)
      .execute();
  }
}

/** A relation that gives rights on `today` (status `active`, `today` inside [valid_from, valid_to]). */
export const isEffectiveResidency = (
  r: { status: string; validFrom: string; validTo: string | null },
  today: string,
): boolean =>
  r.status === 'active' && r.validFrom <= today && (r.validTo === null || today <= r.validTo);
