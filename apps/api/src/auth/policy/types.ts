import { Injectable } from '@nestjs/common';
import type { RoleCode } from './roles';

/** Dates are business dates `YYYY-MM-DD` (Asia/Ho_Chi_Minh); they compare as text. */
export type DateText = string;

/** One effective-or-not `role_assignment` row (data-model §3, D-093: valid_to is included). */
/** Scope kinds of `role_assignment.scope` (unquoted keys: the table scan reads words in quotes). */
export const SCOPES = { global: true, building: true, unit: true } as const;
export type ScopeKind = keyof typeof SCOPES;

export interface RoleGrant {
  role: RoleCode;
  scope: ScopeKind;
  buildingId?: string;
  unitId?: string;
  validFrom: DateText;
  validTo: DateText | null;
}

/** The caller as Policy sees it. Built by ActorLoader from the session, never from the request. */
export interface Actor {
  userId: string;
  /** `user_account.person_id`; links a resident to `residency`. */
  personId?: string;
  assignments: readonly RoleGrant[];
}

/**
 * What the action is done to. The service fills it from the stored object, never from the request
 * body (NT-B5). A field Policy needs but the caller left out counts against the caller.
 */
export interface Resource {
  /** For logs and `authz.denied` only. */
  type?: string;
  id?: string;
  /** `null`/missing = project level (AF-013): only a global role assignment qualifies. */
  buildingId?: string;
  unitId?: string;
  /** Person the object belongs to (e.g. `notice_delivery.person_id`). */
  personId?: string;
  /** `history.read_own` only (security §3 step 6, §20): day the record refers to. */
  recordDate?: DateText;
  /** `history.read_own` only: the person is a directly verified party of the record. */
  directlyVerified?: boolean;
  /** `history.read_own` only: false once the data type's retention has passed (SR-10). */
  withinRetention?: boolean;
}

export type DenyReason =
  /** Action name is not in the catalogue: nothing grants it. */
  | 'unknown_action'
  /** No role held today grants the action (403). */
  | 'action_not_granted'
  /** A role grants it, but the object is outside the building/unit scope (404). */
  | 'out_of_scope'
  /** Project-level action needs a global role assignment (403). */
  | 'global_scope_required'
  /** Resident without an effective residency on the object's unit (404). */
  | 'no_residency_relation'
  /** `history.read_own` conditions not met (404). */
  | 'history_not_visible'
  /** `*_bqt` action while the BQT approval step is off (D-018, security §3 step 7): 403. */
  | 'bqt_step_disabled';

export type Decision =
  { effect: 'allow'; role: RoleCode } | { effect: 'deny'; reason: DenyReason; status: 403 | 404 };

/** A residency relation, as the Policy needs it (data-model §4: day-based validity). */
export interface ResidencyView {
  id: string;
  personId: string;
  unitId: string;
  buildingId: string;
  type?: 'owner' | 'tenant' | 'cohabitant';
  status: 'pending' | 'active' | 'ended' | 'rejected';
  validFrom: DateText;
  /** Included: rights end at 00:00 the day after (FR-RES-05, D-070, D-093). */
  validTo: DateText | null;
}

/**
 * Port to the RES module's `residency` data (data-model §4.1). L0A has an in-memory stub; the real
 * reader arrives with S01-2 and the same tests run against it.
 */
export abstract class ResidencyReader {
  /** Every relation of the person, whatever its status; Policy applies the date rules. */
  abstract forPerson(personId: string): Promise<readonly ResidencyView[]>;
}

/** `authorize(principal, action, resource) → ALLOW | DENY(reason)` (security §3). */
export abstract class PolicyPort {
  /**
   * Decides steps 3–6 of security §3 on the business date `today`. Without `resource` only the
   * role-level question is answered: "could this caller ever do this action?" (route guard).
   */
  abstract decide(actor: Actor, action: string, resource?: Resource): Promise<Decision>;

  /** The list-query filter under the same rules as `decide` (Vietnam day, project-only, residency). */
  abstract scopeFor(actor: Actor, action: string): Promise<ScopeFilter>;
}

/**
 * Is the optional BQT approval step switched on (D-018)? Fail closed: the default says no, and
 * Policy then refuses every `*_bqt` action. L0A-7 (approval service) provides the real flag.
 */
export abstract class BqtStepFlag {
  abstract enabled(): boolean | Promise<boolean>;
}

export class ClosedBqtStepFlag extends BqtStepFlag {
  enabled(): boolean {
    return false;
  }
}

/**
 * Production flag (D-134 (5), review M1): Policy never closes a `*_bqt` decision. The configuration switch only gates
 * CREATING a BQT step (`ApprovalSettingsPort.bqtStepEnabled`, read by the approval service when step 1 is approved),
 * so turning it off cannot strand a request whose step 2 already exists. Deciding still needs a pending step 2
 * (the approval service and the object state machines refuse anything else), and the role and building checks of
 * Policy apply as usual. `ClosedBqtStepFlag` stays for tests that want the old fail-closed Policy.
 */
@Injectable()
export class OpenBqtStepFlag extends BqtStepFlag {
  enabled(): boolean {
    return true;
  }
}

/**
 * Which objects a caller may list for an action. List queries MUST filter with this in the
 * repository (security §4, last paragraph), or the count and paging leak other buildings.
 * - `buildings`: `building_id IN ids`, OR `unit_id IN unitIds` when the caller is also a
 *   resident of those units (review L6-16).
 * - `self`: the caller's own rows only (`person_id = personId`), for `*.read_own` actions owned
 *   by a person (`person.read_own`, `announcement.read_own`).
 * - `history`: `history.read_own`: rows of `personId` whose day lies inside one of `relations`
 *   (unit plus inclusive dates); retention and "directly verified" are still checked per row.
 */
export type ScopeFilter =
  | { kind: 'all' }
  | { kind: 'buildings'; ids: string[]; unitIds?: string[] }
  | { kind: 'units'; ids: string[] }
  | { kind: 'self'; personId: string }
  | {
      kind: 'history';
      personId: string;
      relations: { unitId: string; from: string; to: string | null }[];
    }
  | { kind: 'none' };
