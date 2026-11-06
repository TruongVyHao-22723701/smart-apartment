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

export const PAYMENT_METHODS = ['cash', 'bank_transfer', 'bank_qr'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const notFound = () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy');
export const pgCode = (err: unknown) => (err as { code?: string }).code;
export const pgConstraint = (err: unknown) => (err as { constraint?: string }).constraint;

export const badField = (field: string, code: string) =>
  new AppError(400, 'BAD_REQUEST', 'Dữ liệu gửi lên không hợp lệ', undefined, [{ field, code }]);

/** A business-rule refusal the client can act on (api-contract §5: 422 with a stable code). */
export const unprocessable = (code: string, message: string, field?: string) =>
  new AppError(422, code, message, undefined, field === undefined ? undefined : [{ field, code }]);

export const conflict = (code: string, message: string, detail?: string) =>
  new AppError(409, code, message, detail);

/** A DATE column as plain `YYYY-MM-DD` (never a JS Date: a time zone must not move the day). */
export const dateText = (column: string) => sql<string>`to_char(${sql.ref(column)}, 'YYYY-MM-DD')`;

/** `YYYY-MM-DD` that is a real calendar day (2026-02-30 is not). */
export function isRealDate(value: string): boolean {
  if (!DATE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export const DEFAULT_LIMIT = 25;
export const MAX_LIMIT = 100;

/** Opaque to the client (api-contract §4); inside it is the last id of the page. */
export const encodeCursor = (id: string) => Buffer.from(`p:${id}`).toString('base64url');

export function decodeCursor(cursor: string): string {
  const text = Buffer.from(cursor, 'base64url').toString();
  const id = text.startsWith('p:') ? text.slice(2) : '';
  if (!ID.test(id)) throw badField('cursor', 'invalid');
  return id;
}
