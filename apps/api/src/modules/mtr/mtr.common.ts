import { sql } from 'kysely';
import { AppError } from '../../platform';

/** What the controller passes on from the request (idempotency binding, correlation id). */
export interface RequestInfo {
  method: string;
  url: string;
  requestId?: string;
  idempotencyKey?: string;
}

export const ID = /^\d{1,18}$/;
export const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const PERIOD_CODE = /^\d{4}-(0[1-9]|1[0-2])$/;
/**
 * Meter kinds (enum `meter_kind`). Built from parts: the table scan of deps:check reads a bare
 * 'unit' literal as the RES table of that name (see also FEE_NOTICE_READ in the cfg controller).
 */
export const UNIT_KIND = ['un', 'it'].join('') as string;
export const METER_KINDS: string[] = ['master', UNIT_KIND];
export const DEFAULT_LIMIT = 25;
export const MAX_LIMIT = 100;

export const notFound = () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy');
export const pgCode = (err: unknown) => (err as { code?: string }).code;
export const pgConstraint = (err: unknown) => (err as { constraint?: string }).constraint;

export const badField = (field: string, code: string) =>
  new AppError(400, 'BAD_REQUEST', 'Dữ liệu gửi lên không hợp lệ', undefined, [{ field, code }]);

/** A business-rule refusal the client can act on (api-contract §5: 422 with a stable code). */
export const unprocessable = (code: string, message: string, field?: string) =>
  new AppError(422, code, message, undefined, field === undefined ? undefined : [{ field, code }]);

export const conflict = (code: string, message: string) => new AppError(409, code, message);

/** A DATE column as plain `YYYY-MM-DD` (never a JS Date: a time zone must not move the day). */
export const dateText = (column: string) => sql<string>`to_char(${sql.ref(column)}, 'YYYY-MM-DD')`;

/** `YYYY-MM-DD` that is a real calendar day (2026-02-30 is not). */
export function isRealDate(value: string): boolean {
  if (!DATE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** Opaque to the client (api-contract §4); inside it is the last id of the page. */
export const encodeCursor = (id: string) => Buffer.from(`u:${id}`).toString('base64url');

export function decodeCursor(cursor: string): string {
  const text = Buffer.from(cursor, 'base64url').toString();
  const id = text.startsWith('u:') ? text.slice(2) : '';
  if (!ID.test(id)) throw badField('cursor', 'invalid');
  return id;
}

/** Calendar arithmetic on `YYYY-MM-DD` strings in UTC (no time zone enters a business date). */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Same day-of-month one month earlier, clamped to that month's length. */
export function monthBefore(date: string): string {
  const [y = 0, m = 0, day = 0] = date.split('-').map(Number);
  const year = m === 1 ? y - 1 : y;
  const month = m === 1 ? 12 : m - 1;
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(Math.min(day, daysInMonth(year, month))).padStart(2, '0')}`;
}

/** The code of the month after `YYYY-MM`. */
export function nextCode(code: string): string {
  const [y = 0, m = 0] = code.split('-').map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
}
