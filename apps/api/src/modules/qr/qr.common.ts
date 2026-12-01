import { createHash, createHmac, randomBytes } from 'node:crypto';
import { sql } from 'kysely';
import type { Actor, ResidencyReader } from '../../auth';
import { AppError, type TxContext } from '../../platform';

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
export const invalid = (field: string, code: string, title = 'Dữ liệu không hợp lệ') =>
  new AppError(422, 'VALIDATION', title, undefined, [{ field, code }]);
export const featureOff = () =>
  new AppError(409, 'QR_DISABLED', 'Tính năng QR ra vào đang tắt', 'Liên hệ Ban quản lý');

const HOUR_MS = 3_600_000;
export const addHours = (d: Date, hours: number): Date => new Date(d.getTime() + hours * HOUR_MS);

/** A new random pass code: 128 bits (BR-741), URL-safe, 22 characters. Only its hash is stored. */
export const newToken = (): string => randomBytes(16).toString('base64url');
export const hashToken = (token: string): string =>
  createHash('sha256').update(token, 'utf8').digest('hex');

/**
 * Orders everything that counts or changes the passes of one unit (the AF-025 limit is checked under it, and the
 * `ResidencyEnded` sweep takes it too). Held to the end of the transaction.
 */
export async function lockUnitPasses(tx: TxContext, unitId: string): Promise<void> {
  await sql`SELECT pg_advisory_xact_lock(hashtextextended(${`qr.unit:${unitId}`}, 0))`.execute(
    tx.db,
  );
}

/** A relation that gives rights on `today` (status `active`, `today` inside [valid_from, valid_to]). */
export const isEffectiveResidency = (
  r: { status: string; validFrom: string; validTo: string | null },
  today: string,
): boolean =>
  r.status === 'active' && r.validFrom <= today && (r.validTo === null || today <= r.validTo);

/**
 * The caller's relation on the unit that is effective `today` (several matches need `residency_id`). No relation ⇒
 * 404 (the caller must not learn whether the unit exists).
 */
export async function resolveResidency(
  residencies: ResidencyReader,
  today: string,
  actor: Actor,
  unitId: string,
  wanted?: string,
): Promise<string> {
  if (actor.personId === undefined) throw notFound();
  const rows = (await residencies.forPerson(actor.personId)).filter(
    (r) => r.unitId === unitId && isEffectiveResidency(r, today),
  );
  if (wanted !== undefined) {
    const hit = rows.find((r) => r.id === wanted);
    if (!hit) throw notFound();
    return hit.id;
  }
  if (rows.length === 0) throw notFound();
  if (rows.length > 1) {
    throw new AppError(
      422,
      'RESIDENCY_AMBIGUOUS',
      'Có nhiều quan hệ cư trú hiệu lực trên căn này',
      'Gửi residency_id',
    );
  }
  return (rows[0] as { id: string }).id;
}

/** `date` (YYYY-MM-DD, Vietnam business day) at `hour`:00 local time as an instant (UTC+7, no daylight saving). */
export const localInstant = (date: string, hour: number): Date =>
  new Date(`${date}T${String(hour).padStart(2, '0')}:00:00+07:00`);

/** The time a resident lived in a unit: from 00:00 of `valid_from` to the end of `valid_to` (Vietnam days). */
export interface ResidentWindow {
  unitId: string;
  from: Date;
  before: Date | null;
}

/**
 * QA2526-01: for the units the caller has rights on today, the periods of the caller's own relations (active, or
 * ended with a last day). The resident lists only show records created inside them, so the notes and guest names of
 * an earlier household stay hidden.
 */
export async function residentWindows(
  residencies: ResidencyReader,
  actor: Actor,
  unitIds: readonly string[],
): Promise<ResidentWindow[]> {
  if (actor.personId === undefined || unitIds.length === 0) return [];
  const units = new Set(unitIds);
  return (await residencies.forPerson(actor.personId))
    .filter(
      (r) =>
        r.personId === actor.personId &&
        units.has(r.unitId) &&
        (r.status === 'active' || (r.status === 'ended' && r.validTo !== null)),
    )
    .map((r) => ({
      unitId: r.unitId,
      from: localInstant(r.validFrom, 0),
      before:
        r.validTo === null ? null : new Date(localInstant(r.validTo, 0).getTime() + 86_400_000),
    }));
}

/** A record created inside one of the caller's windows: the same test as the resident branch of the lists. */
export const inWindows = (
  windows: readonly ResidentWindow[],
  unitId: string,
  createdAt: Date,
): boolean =>
  windows.some(
    (w) =>
      w.unitId === unitId && createdAt >= w.from && (w.before === null || createdAt < w.before),
  );

/**
 * Code of a guest/shipper pass (BR-741): 128 bits of HMAC (domain-separated, key = the app hash key) over the caller,
 * the Idempotency-Key and the creation instant. It is unguessable without the key and different for every pass, and it can
 * be rebuilt for a replay of the same key, so the idempotency table never has to hold the raw code (only the pass's SHA-256
 * is stored). The instant keeps a key that is reused after its 24 h window from producing the same code again.
 */
export const passToken = (
  key: Buffer,
  userId: string,
  idempotencyKey: string,
  createdAt: string,
): string =>
  createHmac('sha256', key)
    .update(`qr.pass:${userId}:${createdAt}:${idempotencyKey}`)
    .digest()
    .subarray(0, 16)
    .toString('base64url');

/** Token of an approved move/construction pass: HMAC of the request id, so the resident can be shown it again. */
export const moveToken = (key: Buffer, requestId: string): string =>
  createHmac('sha256', key)
    .update(`qr.move:${requestId}`)
    .digest()
    .subarray(0, 16)
    .toString('base64url');
