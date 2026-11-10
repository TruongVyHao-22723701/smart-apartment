import { createHash, randomBytes } from 'node:crypto';
import { sql } from 'kysely';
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
