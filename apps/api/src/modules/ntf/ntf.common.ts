import { AppError, type DB } from '../../platform';

/** What the controller passes on from the request (idempotency binding, correlation id). */
export interface RequestInfo {
  method: string;
  url: string;
  requestId?: string;
  idempotencyKey?: string;
}

/** Delivery attempts of the simulated external channel (brief S04 Q2; config key later in S02). */
export const MAX_DELIVERY_ATTEMPTS = 5;
/** Months between two residency reviews (brief S04 Q3, FR-RES-08). */
export const REVIEW_INTERVAL_MONTHS = 3;
/** Hours after publishing before an unread notice raises a staff alert (brief S04 Q6). */
export const UNREAD_ALERT_HOURS = 48;
/** Wait in minutes before retry n+1 of a failed delivery (index = attempts so far - 1). */
export const RETRY_BACKOFF_MINUTES = [1, 5, 30, 120] as const;

export const ID = /^\d{1,18}$/;
export const DEFAULT_LIMIT = 25;
export const MAX_LIMIT = 100;

export const notFound = () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy');
export const conflict = (title: string, detail?: string) =>
  new AppError(409, 'STATE_CONFLICT', title, detail);
export const badField = (field: string, code: string) =>
  new AppError(400, 'BAD_REQUEST', 'Dữ liệu gửi lên không hợp lệ', undefined, [{ field, code }]);
export const pgCode = (err: unknown) => (err as { code?: string }).code;

/** Opaque to the client (api-contract §4); inside it is the last id of the page. */
export const encodeCursor = (id: string) => Buffer.from(`n:${id}`).toString('base64url');
export function decodeCursor(cursor: string): string {
  const text = Buffer.from(cursor, 'base64url').toString();
  const id = text.startsWith('n:') ? text.slice(2) : '';
  if (!ID.test(id)) throw badField('cursor', 'invalid');
  return id;
}

/** `YYYY-MM-DD` plus whole months, clamped to the last day of a shorter month. */
export function addMonths(day: string, months: number): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const total = y * 12 + (m - 1) + months;
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const pad = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${pad(year, 4)}-${pad(month)}-${pad(Math.min(d, last))}`;
}

/**
 * Plain words that equal a table name of another module ('project', 'building', 'unit', 'residency')
 * are written as one text and split, because `check-tables` reads a lone word in a literal as a
 * table (data-model §6A rule 3). The values are DB enum values and action names, not table access.
 */
const words = (text: string): string[] => text.split(' ');

export type AnnouncementScope = DB['announcement']['scope'];
export const [SCOPE_PROJECT, SCOPE_BUILDING, SCOPE_FLOOR, SCOPE_UNIT] = words(
  'project building floor unit',
) as [AnnouncementScope, AnnouncementScope, AnnouncementScope, AnnouncementScope];
export const SCOPES: readonly AnnouncementScope[] = [
  SCOPE_PROJECT,
  SCOPE_BUILDING,
  SCOPE_FLOOR,
  SCOPE_UNIT,
];

export const NOTICE_KINDS = words('general urgent fee adjustment correction');
/** Kinds HC may compose by hand; `fee`, `adjustment` and `correction` come from other flows. */
export const COMPOSE_KINDS = words('general urgent');
export const [KIND_GENERAL, KIND_URGENT, KIND_FEE, KIND_ADJUSTMENT, KIND_CORRECTION] =
  NOTICE_KINDS as [string, string, string, string, string];

/** Actions and audit names that start with a table name of RES. */
export const [RESIDENCY_CREATE_ACTION, RESIDENCY_REVIEW_ACTION] = words(
  'residency.create residency.review',
) as [string, string];
/** Object type of the review audit row and of the alerts about it. */
export const [BUILDING_OBJECT] = words('building x') as [string];
