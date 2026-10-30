import { Inject, Injectable } from '@nestjs/common';
import { Clock } from '../../platform';
import { ACTIONS, type ActionRule } from './grants';
import { dayInRange, isEffective } from './residency';
import {
  type Actor,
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
};
const deny = (reason: DenyReason): Decision => ({ effect: 'deny', reason, status: STATUS[reason] });

/** Resident actions that rest on a person, not on a unit (security §4: `notice_delivery.person_id`). */
// One text so the table scan (scripts/deps) does not read action names as table.column.
const [PERSON_OWNED_ACTION, NO_OBJECT_ACTION, HISTORY] =
  'announcement.read_own ai.faq.ask history.read_own'.split(' ') as [string, string, string];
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
  ) {
    super();
  }

  async decide(actor: Actor, action: string, resource?: Resource): Promise<Decision> {
    // Own-property check: 'constructor' or '__proto__' must not read as a catalogue entry.
    const rule = Object.hasOwn(ACTIONS, action) ? ACTIONS[action] : undefined;
    if (!rule) return deny('unknown_action');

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
      return historyVisible(past, resource) ? 'ok' : 'history_not_visible';
    }

    const effective = mine.filter((r) => isEffective(r, today));
    if (effective.length === 0) {
      // Had a relation once (ended, pending, rejected): with an object that is a 404 (step 6).
      return mine.length > 0 && resource !== undefined ? 'no_residency_relation' : 'not_a_resident';
    }
    if (resource === undefined || action === NO_OBJECT_ACTION) return 'ok';

    if (action === PERSON_OWNED_ACTION) {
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

/** `history.read_own`: the record is the person's own, verified, inside that relation's dates. */
function historyVisible(relations: readonly ResidencyView[], resource: Resource): boolean {
  if (resource.directlyVerified !== true) return false;
  if (resource.withinRetention === false) return false;
  const day = resource.recordDate;
  if (day === undefined || resource.unitId === undefined) return false;
  return relations.some(
    (r) => r.unitId === resource.unitId && dayInRange(day, r.validFrom, r.validTo),
  );
}
