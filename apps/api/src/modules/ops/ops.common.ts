import { sql, type RawBuilder } from 'kysely';
import type { Actor, PolicyEnforcer, ScopeFilter } from '../../auth';
import {
  AppError,
  IdempotencyService,
  type TxContext,
  normalizeEndpoint,
  requestHash,
} from '../../platform';

/** What the controller passes on from the request (idempotency binding, correlation id). */
export interface RequestInfo {
  method: string;
  url: string;
  requestId?: string;
  idempotencyKey?: string;
}

export const ID = /^\d{1,18}$/;
export const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const DEFAULT_LIMIT = 25;
export const MAX_LIMIT = 100;

export const notFound = () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy');
export const badField = (field: string, code: string) =>
  new AppError(400, 'BAD_REQUEST', 'Dữ liệu gửi lên không hợp lệ', undefined, [{ field, code }]);
export const unprocessable = (code: string, message: string, field?: string) =>
  new AppError(422, code, message, undefined, field === undefined ? undefined : [{ field, code }]);

export const encodeCursor = (id: string) => Buffer.from(`p:${id}`).toString('base64url');
export function decodeCursor(cursor: string): string {
  const text = Buffer.from(cursor, 'base64url').toString();
  const id = text.startsWith('p:') ? text.slice(2) : '';
  if (!ID.test(id)) throw badField('cursor', 'invalid');
  return id;
}

/**
 * The audit log is meant to hold ids and statuses, with PII reduced to `{changed:true}` when it is written. This is the
 * second line (review L4): a key that names personal data is shown as `[ẩn]` whatever its value, at any depth, so
 * a caller that forgot to redact does not expose it to `audit.read` holders (BQL head, system admin).
 */
const PII_KEY =
  /(^|_)(phone|mobile|email|plate|cccd|passport|address|fullname|full_name|guest_label|national|id_number|dob|birth|contact)|_name$|(?<=[a-z])(Phone|Email|Plate|Address|Name)$/i;
export const MASKED = '[ẩn]';
export function maskAuditData(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(maskAuditData);
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value))
      out[k] = PII_KEY.test(k) ? MASKED : maskAuditData(v);
    return out;
  }
  return value;
}

/** Buildings an actor may see for a set of actions: `all`, a list, or nothing. Other scope kinds grant none. */
export type Visible = { kind: 'all' } | { kind: 'buildings'; ids: string[] };

export function visibleOf(scopes: ScopeFilter[]): Visible | undefined {
  const ids = new Set<string>();
  for (const s of scopes) {
    if (s.kind === 'all') return { kind: 'all' };
    if (s.kind === 'buildings') for (const id of s.ids) ids.add(id);
  }
  return ids.size === 0 ? undefined : { kind: 'buildings', ids: [...ids] };
}

/** `column` restricted to what the actor may see and, if asked, to one building. Out-of-scope request → matches nothing. */
export function buildingFilter(
  column: string,
  visible: Visible,
  requested?: string,
): RawBuilder<boolean> {
  const col = sql.ref(column);
  if (requested !== undefined) {
    if (visible.kind === 'buildings' && !visible.ids.includes(requested))
      return sql<boolean>`false`;
    return sql<boolean>`${col} = ${requested}::bigint`;
  }
  return visible.kind === 'all'
    ? sql<boolean>`true`
    : sql<boolean>`${col} = ANY(${sql.val(visible.ids)}::bigint[])`;
}

/** Scope of any of `actions`; when none grants anything the first action is checked so the refusal is a 403 and audited. */
export async function visibleFor(
  policy: PolicyEnforcer,
  actor: Actor,
  actions: string[],
  requestId?: string,
): Promise<Visible> {
  const visible = visibleOf(await Promise.all(actions.map((a) => policy.scopeFor(actor, a))));
  if (visible) return visible;
  await policy.authorizeAction(actor, actions[0]!, requestId);
  // authorizeAction passed on a role with no building in scope today: an empty, not an error.
  return { kind: 'buildings', ids: [] };
}

/** Runs `work` once per idempotency key (replays the stored body), as the other modules do. */
export async function once<T>(
  idempotency: IdempotencyService,
  tx: TxContext,
  actor: Actor,
  req: RequestInfo,
  input: unknown,
  status: number,
  work: () => Promise<T>,
): Promise<T> {
  if (req.idempotencyKey !== undefined) {
    const claim = await idempotency.claim(tx, {
      key: req.idempotencyKey,
      userId: actor.userId,
      endpoint: normalizeEndpoint(req.method, req.url),
      requestHash: requestHash(input),
    });
    if (claim.kind === 'replay') return claim.body as T;
  }
  const result = await work();
  if (req.idempotencyKey !== undefined)
    await idempotency.complete(tx, req.idempotencyKey, status, result);
  return result;
}
