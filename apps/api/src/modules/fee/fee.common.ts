import { createHash } from 'node:crypto';
import { sql } from 'kysely';
import type { Actor } from '../../auth';
import { AppError } from '../../platform';

/** What the controller passes on from the request (idempotency binding, correlation id). */
export interface RequestInfo {
  method: string;
  url: string;
  requestId?: string;
  idempotencyKey?: string;
}

export const ID = /^\d{1,18}$/;

/** Subject of the batch approval chain (`approval_request.subject_type`, DBML list). */
export const BATCH_SUBJECT = 'fee_batch';
/** Role that decides step 1 of a batch (FR-FEE-07: Trưởng/phó BQL). */
export const BATCH_APPROVER_ROLE = 'BQL_HEAD';
/** FR-FEE-11: a constant of the interface and of every notice view, never a stored column. */
export const NOT_A_TAX_INVOICE = 'Thông báo phí quản lý, không phải hóa đơn thuế';

export const JOB_DRAFT = 'fee.draft';
export const JOB_DRAFT_CHUNK = 'fee.draft_chunk';
/** ~50 units per chunk (data-model §6 "Phát hành kỳ"). */
export const CHUNK_SIZE = 50;

export const DEFAULT_LIMIT = 25;
export const MAX_LIMIT = 100;

export const notFound = () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy');
export const conflict = (code: string, message: string) => new AppError(409, code, message);
export const unprocessable = (code: string, message: string, field?: string) =>
  new AppError(422, code, message, undefined, field === undefined ? undefined : [{ field, code }]);
export const badField = (field: string, code: string) =>
  new AppError(400, 'BAD_REQUEST', 'Dữ liệu gửi lên không hợp lệ', undefined, [{ field, code }]);
export const pgCode = (err: unknown) => (err as { code?: string }).code;

/** A DATE column as plain `YYYY-MM-DD` (never a JS Date: a time zone must not move the day). */
export const dateText = (column: string) => sql<string>`to_char(${sql.ref(column)}, 'YYYY-MM-DD')`;

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** `YYYY-MM-DD` that is a real calendar day. */
export function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export const roleCodes = (actor: Actor): string[] => [
  ...new Set(actor.assignments.map((a) => a.role as string)),
];

/** Role codes the user holds in a building (global ones count): all the approval service may see (L7-07). */
export const rolesIn = (actor: Actor, buildingId: string): string[] => [
  ...new Set(
    actor.assignments
      .filter((a) => a.scope === 'global' || a.buildingId === buildingId)
      .map((a) => a.role as string),
  ),
];

export const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

/** Opaque to the client (api-contract §4); inside it is the last id of the page. */
export const encodeCursor = (id: string) => Buffer.from(`u:${id}`).toString('base64url');

export function decodeCursor(cursor: string): string {
  const text = Buffer.from(cursor, 'base64url').toString();
  const id = text.startsWith('u:') ? text.slice(2) : '';
  if (!ID.test(id)) throw badField('cursor', 'invalid');
  return id;
}

export const JOB_ISSUE = 'fee.generate';
export const JOB_ISSUE_CHUNK = 'fee.issue_chunk';
export const JOB_ISSUE_DONE = 'fee.issue_done';
/** FR-FEE-09 (PROPOSAL, default `issue_rest`): what to do with a notice that has no closing reading. */
export const MISSING_READING_POLICY_KEY = 'fee.missing_reading_policy';
export type MissingReadingPolicy = 'issue_rest' | 'hold';

/** Days from the cutoff (draft) or from a late release (L-14) to the due date. */
export const DUE_DAYS_KEY = 'fee.due_days';
