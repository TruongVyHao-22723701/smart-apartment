import { sql } from 'kysely';
import { AppError } from '../../../platform';
import { ID } from './vehicle.dto';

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
export const pgCode = (err: unknown) => (err as { code?: string }).code;
export const badField = (field: string, code: string) =>
  new AppError(400, 'BAD_REQUEST', 'Dữ liệu gửi lên không hợp lệ', undefined, [{ field, code }]);
export const invalid = (field: string, code: string) =>
  new AppError(422, 'VALIDATION', 'Dữ liệu không hợp lệ', undefined, [{ field, code }]);

/** A DATE column as plain `YYYY-MM-DD` (never a JS Date: a time zone must not move the day). */
export const dateText = (column: string) => sql<string>`to_char(${sql.ref(column)}, 'YYYY-MM-DD')`;

/** `YYYY-MM-DD` that is a real calendar day (2026-02-30 is not). */
export function isRealDate(value: string): boolean {
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** Plate without spaces, dots and dashes, upper case: how two plates are compared (EX-602). */
export const normalizePlate = (plate: string): string =>
  plate.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
/** The same rule in SQL (matches the index `vehicle_plate_norm_idx`). */
export const plateNormSql = sql<string>`regexp_replace(upper(plate_no), '[^A-Z0-9]', '', 'g')`;

export const encodeCursor = (id: string) => Buffer.from(`v:${id}`).toString('base64url');

export function decodeCursor(cursor: string): string {
  const text = Buffer.from(cursor, 'base64url').toString();
  const id = text.startsWith('v:') ? text.slice(2) : '';
  if (!ID.test(id)) throw badField('cursor', 'invalid');
  return id;
}
