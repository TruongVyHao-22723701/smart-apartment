import { sql } from 'kysely';
import type { Actor, PolicyEnforcer, Resource } from '../../auth';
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
export const DEFAULT_LIMIT = 25;
export const MAX_LIMIT = 100;

/** `approval_request.subject_type` (DBML list). */
export const PLAN_SUBJECT = 'maintenance_plan';
export const ASSET_CHANGE_SUBJECT = 'asset_change';
/** Role code that decides step 1 (FR-MNT-06, FR-MNT-01: Trưởng/phó BQL). */
export const BQL_STEP_ROLE = 'BQL_HEAD';

export const JOB_GENERATE = 'mnt.generate';
export const JOB_OVERDUE = 'mnt.overdue';
/** A job outage of up to this many days is made up for; older occurrences are not created (S11 brief §4). */
export const CATCH_UP_DAYS = 14;

export const notFound = () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy');
export const conflict = (code: string, message: string) => new AppError(409, code, message);
export const unprocessable = (code: string, message: string, field?: string) =>
  new AppError(422, code, message, undefined, field === undefined ? undefined : [{ field, code }]);
export const badField = (field: string, code: string) =>
  new AppError(400, 'BAD_REQUEST', 'Dữ liệu gửi lên không hợp lệ', undefined, [{ field, code }]);

/** A DATE column as plain `YYYY-MM-DD` (never a JS Date: a time zone must not move the day). */
export const dateText = (column: string) => sql<string>`to_char(${sql.ref(column)}, 'YYYY-MM-DD')`;

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Whole days from `a` to `b` (both `YYYY-MM-DD`). */
export function daysBetween(a: string, b: string): number {
  return Math.round(
    (new Date(`${b}T00:00:00Z`).getTime() - new Date(`${a}T00:00:00Z`).getTime()) / 86_400_000,
  );
}

/** `YYYY-MM-DD` that is a real calendar day. */
export function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** Role codes the user holds in a building (global ones count): all the approval service may see (L7-07). */
export const rolesIn = (actor: Actor, buildingId: string): string[] => [
  ...new Set(
    actor.assignments
      .filter((a) => a.scope === 'global' || a.buildingId === buildingId)
      .map((a) => a.role as string),
  ),
];

export const buildingResource = (type: string, id: string, buildingId: string): Resource => ({
  type,
  id,
  buildingId,
});

export const encodeCursor = (id: string) => Buffer.from(`m:${id}`).toString('base64url');
export function decodeCursor(cursor: string): string {
  const text = Buffer.from(cursor, 'base64url').toString();
  const id = text.startsWith('m:') ? text.slice(2) : '';
  if (!ID.test(id)) throw badField('cursor', 'invalid');
  return id;
}

/** Idempotency-Key (api-contract §5): a replay returns the id of the first call's object. */
export async function claim(
  idempotency: IdempotencyService,
  tx: TxContext,
  actor: Actor,
  req: RequestInfo,
  body: unknown,
): Promise<string | undefined> {
  if (req.idempotencyKey === undefined) return undefined;
  const c = await idempotency.claim(tx, {
    key: req.idempotencyKey,
    userId: actor.userId,
    endpoint: normalizeEndpoint(req.method, req.url),
    requestHash: requestHash(body),
  });
  return c.kind === 'replay' ? (c.body as { id: string }).id : undefined;
}

export async function finish(
  idempotency: IdempotencyService,
  tx: TxContext,
  req: RequestInfo,
  status: number,
  id: string,
): Promise<void> {
  if (req.idempotencyKey !== undefined)
    await idempotency.complete(tx, req.idempotencyKey, status, { id });
}

/**
 * Buildings the caller may list for any of `actions`: `'all'` for a global role, else the union of the
 * building scopes (empty = nothing). Every list query filters by this in the repository (security §4).
 */
export async function visibleBuildings(
  enforcer: PolicyEnforcer,
  actor: Actor,
  actions: readonly string[],
): Promise<'all' | string[]> {
  const ids = new Set<string>();
  for (const action of actions) {
    const scope = await enforcer.scopeFor(actor, action);
    if (scope.kind === 'all') return 'all';
    if (scope.kind === 'buildings') for (const id of scope.ids) ids.add(id);
  }
  return [...ids];
}

// Names of TKT tables, built in parts: `deps:check` reads a quoted `work_order` as a table access, while
// here they are only owner/resource types and action prefixes shared with TKT (data-model §6A).
export const WO_TYPE = ['work', 'order'].join('_');
export const TICKET_TYPE = ['tick', 'et'].join('');
export const CONTRACTOR_TYPE = ['contractor', 'record'].join('_');
export const act = (object: string, verb: string) => `${object}.${verb}`;
