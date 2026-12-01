import { Inject, Injectable, Optional } from '@nestjs/common';
import { Clock } from '../../platform';
import { ACTIONS, type ActionRule } from './grants';
import { dayInRange, isEffective } from './residency';
import {
  type Actor,
  BqtStepFlag,
  ClosedBqtStepFlag,
  type ScopeFilter,
  type Decision,
  type DenyReason,
  PolicyPort,
  type Resource,
  ResidencyReader,
  type ResidencyView,
  type RoleGrant,
} from './types';

/** Denials by reason: 404 hides that the object exists (security §1 S3), 403 says "not allowed". */
const STATUS: Readonly<Record<DenyReason, 403 | 404>> = {
  unknown_action: 403,
  action_not_granted: 403,
  global_scope_required: 403,
  out_of_scope: 404,
  no_residency_relation: 404,
  history_not_visible: 404,
  bqt_step_disabled: 403,
};
const deny = (reason: DenyReason): Decision => ({ effect: 'deny', reason, status: STATUS[reason] });

/**
 * Resident actions that rest on the person, not the unit: `notice_delivery.person_id` (security
 * §4) and the person record itself (L6-01: `_own` must not widen to everyone in the flat).
 */
// One text so the table scan (scripts/deps) does not read action names as table.column.
const [NO_OBJECT_ACTION, HISTORY, ...PERSON_OWNED_LIST] =
  'ai.faq.ask history.read_own announcement.read_own person.read_own'.split(' ');
const PERSON_OWNED = new Set(PERSON_OWNED_LIST);
const NONE: ScopeFilter = { kind: 'none' };
/** Resident actions with no object at all: any effective residency is enough (FR-AI-09 scopes the data). */

/**
 * Deny-by-default Policy (security-design §3 steps 3–6, ADR-P04): a caller is allowed only when a
 * role held today grants the action explicitly (§5.2), the building/unit scope fits, and — for a
 * resident — an effective residency links the person to the object's unit. Everything else is a
 * denial. Steps 1, 2, 7 and 8 (session, Kill Switch, maker–checker, object state) live elsewhere.
 */
@Injectable()
export class PolicyService extends PolicyPort {
  constructor(
    @Inject(Clock) private readonly clock: Clock,
    @Inject(ResidencyReader) private readonly residencies: ResidencyReader,
    @Optional() @Inject(BqtStepFlag) private readonly bqt: BqtStepFlag = new ClosedBqtStepFlag(),
  ) {
    super();
  }

  async decide(actor: Actor, action: string, resource?: Resource): Promise<Decision> {
    // Own-property check: 'constructor' or '__proto__' must not read as a catalogue entry.
    const rule = Object.hasOwn(ACTIONS, action) ? ACTIONS[action] : undefined;
    if (!rule) return deny('unknown_action');

    // Step 7 (D-018): the app binds an open flag (a pending BQT step is the gate); the default stays closed.
    if (action.endsWith('_bqt') && !(await this.bqt.enabled())) return deny('bqt_step_disabled');

    const today = this.clock.today();
    let refusal: DenyReason | undefined;

    for (const grant of actor.assignments) {
      if (grant.role === 'RESIDENT' || !rule.roles.includes(grant.role)) continue;
      if (!dayInRange(today, grant.validFrom, grant.validTo)) continue;
      const outcome = STAFF_SCOPE[grant.scope](grant, rule, resource);
      if (outcome === 'ok') return { effect: 'allow', role: grant.role };
      refusal ??= outcome;
    }

    if (rule.roles.includes('RESIDENT') && actor.personId) {
      const outcome = await this.residentScope(actor.personId, action, today, resource);
      if (outcome === 'ok') return { effect: 'allow', role: 'RESIDENT' };
      if (outcome !== 'not_a_resident') refusal ??= outcome;
    }
    return deny(refusal ?? 'action_not_granted');
  }

  async scopeFor(actor: Actor, action: string): Promise<ScopeFilter> {
    const rule = Object.hasOwn(ACTIONS, action) ? ACTIONS[action] : undefined;
    if (!rule) return { kind: 'none' };
    if (action.endsWith('_bqt') && !(await this.bqt.enabled())) return { kind: 'none' };
    const today = this.clock.today();
    const buildings = new Set<string>();
    const units = new Set<string>();
    for (const g of actor.assignments) {
      if (g.role === 'RESIDENT' || !rule.roles.includes(g.role)) continue;
      if (!dayInRange(today, g.validFrom, g.validTo)) continue;
      if (g.scope === 'global') return { kind: 'all' };
      if (rule.projectOnly) continue;
      COLLECT[g.scope](g, buildings, units);
    }
    if (rule.roles.includes('RESIDENT') && actor.personId) {
      const personId = actor.personId;
      const mine = (await this.residencies.forPerson(personId)).filter(
        (r) => r.personId === personId,
      );
      // Person-owned reads list the caller's own rows only, never the whole unit (review L6-15).
      if (PERSON_OWNED.has(action)) {
        return mine.some((r) => isEffective(r, today)) ? { kind: 'self', personId } : NONE;
      }
      if (action === HISTORY) {
        const relations = mine
          .filter((r) => r.status === 'active' || r.status === 'ended')
          .map((r) => ({ unitId: r.unitId, from: r.validFrom, to: r.validTo ?? null }));
        return relations.length > 0 ? { kind: 'history', personId, relations } : NONE;
      }
      for (const r of mine) if (isEffective(r, today)) units.add(r.unitId);
    }
    if (buildings.size > 0) {
      return {
        kind: 'buildings',
        ids: [...buildings],
        ...(units.size > 0 ? { unitIds: [...units] } : {}),
      };
    }
    return units.size > 0 ? { kind: 'units', ids: [...units] } : { kind: 'none' };
  }

  private async residentScope(
    personId: string,
    action: string,
    today: string,
    resource?: Resource,
  ): Promise<'ok' | 'not_a_resident' | DenyReason> {
    const all = await this.residencies.forPerson(personId);
    // Defence in depth: ignore rows of other people if a reader returns too much.
    const mine = all.filter((r) => r.personId === personId);

    if (action === HISTORY) {
      // Own history after the relation ended (REV1-04): any active/ended relation counts.
      const past = mine.filter((r) => r.status === 'active' || r.status === 'ended');
      if (past.length === 0) return 'not_a_resident';
      if (resource === undefined) return 'ok';
      return historyVisible(past, resource, personId) ? 'ok' : 'history_not_visible';
    }

    const effective = mine.filter((r) => isEffective(r, today));
    if (effective.length === 0) {
      // Had a relation once (ended, pending, rejected): with an object that is a 404 (step 6).
      return mine.length > 0 && resource !== undefined ? 'no_residency_relation' : 'not_a_resident';
    }
    if (resource === undefined || action === NO_OBJECT_ACTION) return 'ok';

    if (PERSON_OWNED.has(action)) {
      return resource.personId === personId ? 'ok' : 'no_residency_relation';
    }
    const link = effective.find(
      (r) =>
        resource.unitId !== undefined &&
        r.unitId === resource.unitId &&
        // A building given with the unit must agree with the relation (NT-B5).
        (resource.buildingId === undefined || resource.buildingId === r.buildingId),
    );
    return link ? 'ok' : 'no_residency_relation';
  }
}

type ScopeOutcome = 'ok' | 'global_scope_required' | 'out_of_scope';

/** Per assignment scope (unquoted keys: see the note on action names above). */
const STAFF_SCOPE: Record<
  RoleGrant['scope'],
  (grant: RoleGrant, rule: ActionRule, resource?: Resource) => ScopeOutcome
> = {
  global: () => 'ok',
  building: (grant, rule, resource) => {
    if (rule.projectOnly) return 'global_scope_required';
    if (resource === undefined) return 'ok'; // route level: the service checks the object
    return resource.buildingId !== undefined && resource.buildingId === grant.buildingId
      ? 'ok'
      : 'out_of_scope';
  },
  unit: (grant, rule, resource) => {
    if (rule.projectOnly) return 'global_scope_required';
    if (resource === undefined) return 'ok';
    return resource.unitId !== undefined && resource.unitId === grant.unitId
      ? 'ok'
      : 'out_of_scope';
  },
};

/** Collects the ids of a non-global assignment (unquoted keys: see the note on action names). */
const COLLECT: Record<RoleGrant['scope'], (g: RoleGrant, b: Set<string>, u: Set<string>) => void> =
  {
    global: () => undefined,
    building: (g, b) => {
      if (g.buildingId !== undefined) b.add(g.buildingId);
    },
    unit: (g, _b, u) => {
      if (g.unitId !== undefined) u.add(g.unitId);
    },
  };

/** `history.read_own`: the record is the person's own, verified, inside that relation's dates. */
function historyVisible(
  relations: readonly ResidencyView[],
  resource: Resource,
  personId: string,
): boolean {
  // The record must be the caller's own (security §3 step 6: verified "với người đó", L6-02).
  if (resource.personId !== personId) return false;
  if (resource.directlyVerified !== true) return false;
  if (resource.withinRetention === false) return false;
  const day = resource.recordDate;
  if (day === undefined || resource.unitId === undefined) return false;
  return relations.some(
    (r) => r.unitId === resource.unitId && dayInRange(day, r.validFrom, r.validTo),
  );
}
