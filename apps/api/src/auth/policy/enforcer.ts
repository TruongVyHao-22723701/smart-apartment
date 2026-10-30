import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { AppError, AuditService, Clock, TxRunner } from '../../platform';
import { type Actor, type Decision, PolicyPort, type Resource } from './types';

/**
 * Window for `authz.denied` audit rows (AF-024, PROPOSAL; placeholder, not an approved figure).
 * Security §3 step 9 says "unusual denials", api-contract says every 403/404, and an append-only
 * log cannot be cleaned after code guessing. Default: one audit row per (user, action, object type)
 * per window; every denial still reaches the application log as a counter line.
 */
export const AUTHZ_DENIED_WINDOW_MS = Symbol('AUTHZ_DENIED_WINDOW_MS');
export const DEFAULT_AUTHZ_DENIED_WINDOW_MS = 5 * 60_000;
const MAX_TRACKED = 10_000;

type Denied = Extract<Decision, { effect: 'deny' }>;

const forbidden = () => new AppError(403, 'FORBIDDEN', 'Không có quyền thực hiện thao tác này');
const notFound = () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy');

/** Turns a Policy denial into the API error and the `authz.denied` record (security §1 S3). */
@Injectable()
export class PolicyEnforcer {
  private readonly log = new Logger('authz');
  /** key → time of the last audit row; bounded, oldest first. */
  private readonly lastAudit = new Map<string, number>();

  constructor(
    @Inject(PolicyPort) private readonly policy: PolicyPort,
    private readonly tx: TxRunner,
    private readonly audit: AuditService,
    @Inject(Clock) private readonly clock: Clock,
    @Optional()
    @Inject(AUTHZ_DENIED_WINDOW_MS)
    private readonly windowMs: number = DEFAULT_AUTHZ_DENIED_WINDOW_MS,
  ) {}

  /** Role-level check (route guard): throws 403 when no role held today grants the action. */
  async authorizeAction(actor: Actor, action: string, requestId?: string): Promise<void> {
    const decision = await this.policy.decide(actor, action);
    if (decision.effect === 'deny')
      await this.refuse(actor, action, undefined, decision, requestId);
  }

  /** Full check against a loaded object; throws 403/404 and records `authz.denied`. */
  async authorize(
    actor: Actor,
    action: string,
    resource: Resource,
    requestId?: string,
  ): Promise<void> {
    const decision = await this.policy.decide(actor, action, resource);
    if (decision.effect === 'deny') await this.refuse(actor, action, resource, decision, requestId);
  }

  /**
   * Loads the object and authorises on what was loaded. The scope comes from the stored object, so
   * a `building_id`/`unit_id` in the request body changes nothing (NT-B5). A missing object and an
   * out-of-scope one answer the same 404 (S3). The role-level check runs first, so a caller who may
   * never do the action learns nothing about the object.
   */
  async authorizeObject<T extends Resource>(
    actor: Actor,
    action: string,
    load: () => Promise<T | undefined>,
    requestId?: string,
  ): Promise<T> {
    await this.authorizeAction(actor, action, requestId);
    const resource = await load();
    if (!resource) throw notFound();
    await this.authorize(actor, action, resource, requestId);
    return resource;
  }

  private async refuse(
    actor: Actor,
    action: string,
    resource: Resource | undefined,
    decision: Denied,
    requestId?: string,
  ): Promise<never> {
    const roles = [...new Set(actor.assignments.map((a) => a.role))].sort();
    this.log.warn(
      `authz.denied user=${actor.userId} action=${action} reason=${decision.reason} status=${decision.status}`,
    );
    if (this.shouldAudit(actor.userId, action, resource?.type)) {
      try {
        await this.tx.run((tx) =>
          this.audit.record(tx, {
            actorUserId: actor.userId,
            action: 'authz.denied',
            objectType: (resource?.type ?? 'route').slice(0, 40),
            objectId: numericId(resource?.id),
            buildingId: numericId(resource?.buildingId),
            // The pair role/action/object and the reason; no content of the object (security §8).
            after: { attempted_action: action, roles, reason: decision.reason },
            reason: `status ${decision.status}`,
            correlationId: requestId,
          }),
        );
      } catch (err) {
        // A broken audit write must not turn a denial into a pass or a 500.
        this.log.error(`authz.denied audit failed: ${(err as Error).message}`);
      }
    }
    throw decision.status === 404 ? notFound() : forbidden();
  }

  private shouldAudit(userId: string, action: string, objectType = 'route'): boolean {
    const now = this.clock.now().getTime();
    const key = `${userId}|${action}|${objectType}`;
    const last = this.lastAudit.get(key);
    if (last !== undefined && now - last < this.windowMs) return false;
    this.lastAudit.delete(key);
    this.lastAudit.set(key, now);
    if (this.lastAudit.size > MAX_TRACKED) {
      const oldest = this.lastAudit.keys().next().value;
      if (oldest !== undefined) this.lastAudit.delete(oldest);
    }
    return true;
  }
}

/** `audit_log.object_id` and `building_id` are bigint: pass only ids that are digits. */
const numericId = (id: string | undefined): string | undefined =>
  id !== undefined && /^\d{1,18}$/.test(id) ? id : undefined;
