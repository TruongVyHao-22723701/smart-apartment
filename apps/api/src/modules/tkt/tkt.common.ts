import { AppError } from '../../platform';
import type { Priority, TicketStatus } from './tkt.dto';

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
export const invalid = (field: string, code: string) =>
  new AppError(422, 'VALIDATION', 'Dữ liệu không hợp lệ', undefined, [{ field, code }]);

/**
 * ST-07 (state-diagrams §ST-07). `new → closed` is not listed: a spam or out-of-scope ticket is
 * received first (`new → triaged`) and then closed, so the history shows both steps. `closed →
 * reopened` is allowed only inside `reopen_until` (checked by the caller).
 */
export const TRANSITIONS: Readonly<Record<TicketStatus, readonly TicketStatus[]>> = {
  new: ['triaged'],
  triaged: ['assigned', 'closed'],
  assigned: ['in_progress'],
  in_progress: ['waiting_material', 'pending_confirm'],
  waiting_material: ['in_progress'],
  pending_confirm: ['closed', 'reopened'],
  reopened: ['assigned'],
  closed: ['reopened'],
};

/** Closing a still-open ticket because its parent closed (FR-TKT-08) skips the lifecycle on purpose. */
export const OPEN_STATUSES: readonly TicketStatus[] = [
  'new',
  'triaged',
  'assigned',
  'in_progress',
  'waiting_material',
  'pending_confirm',
  'reopened',
];

/**
 * Placeholders until O-11 is answered (BR-706/707, EX-703); the real values are the `ticket.*`
 * configuration keys. Seconds.
 */
export const FALLBACK_SECONDS = {
  sla: { urgent: 2 * 3600, high: 12 * 3600, normal: 3 * 86400 } satisfies Record<Priority, number>,
  reopenWindow: 7 * 86400,
  autoclose: 3 * 86400,
} as const;

export const SLA_KEYS: Readonly<Record<Priority, string>> = {
  urgent: 'ticket.sla_urgent',
  high: 'ticket.sla_high',
  normal: 'ticket.sla_normal',
};
export const REOPEN_KEY = 'ticket.reopen_window';
export const AUTOCLOSE_KEY = 'ticket.autoclose_after';

export const encodeCursor = (id: string) => Buffer.from(`t:${id}`).toString('base64url');
export function decodeCursor(cursor: string): string {
  const text = Buffer.from(cursor, 'base64url').toString();
  const id = text.startsWith('t:') ? text.slice(2) : '';
  if (!/^\d{1,18}$/.test(id)) throw badField('cursor', 'invalid');
  return id;
}
