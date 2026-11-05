import { type Transaction, sql } from 'kysely';
import { AppError, type TxContext } from '../../../platform';
import { ID } from './people.dto';

/** What the controller passes on from the request (idempotency binding, correlation id). */
export interface RequestInfo {
  method: string;
  url: string;
  requestId?: string;
  idempotencyKey?: string;
}

export const notFound = () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy');
export const pgCode = (err: unknown) => (err as { code?: string }).code;

/** A DATE column as plain `YYYY-MM-DD` (never a JS Date: a time zone must not move the day). */
export const dateText = (column: string) => sql<string>`to_char(${sql.ref(column)}, 'YYYY-MM-DD')`;

/** Opaque to the client (api-contract §4); inside it is the last id of the page. */
export const encodeCursor = (id: string) => Buffer.from(`u:${id}`).toString('base64url');

export function decodeCursor(cursor: string): string {
  const text = Buffer.from(cursor, 'base64url').toString();
  const id = text.startsWith('u:') ? text.slice(2) : '';
  if (!ID.test(id)) {
    throw new AppError(400, 'BAD_REQUEST', 'Dữ liệu gửi lên không hợp lệ', undefined, [
      { field: 'cursor', code: 'invalid' },
    ]);
  }
  return id;
}

/** `YYYY-MM-DD` that is a real calendar day (2026-02-30 is not). */
export function isRealDate(value: string): boolean {
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export const badField = (field: string, code: string) =>
  new AppError(400, 'BAD_REQUEST', 'Dữ liệu gửi lên không hợp lệ', undefined, [{ field, code }]);

/** The database type of the platform transaction (the generated schema file is not public API). */
export type Db = TxContext['db'] extends Transaction<infer D> ? D : never;
