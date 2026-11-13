// Policy (security-design §3, ADR-P04): deny by default. Re-exported by auth/index.ts.
export { ActorLoader } from './actor.loader';
export { AUTHZ_DENIED_WINDOW_MS, DEFAULT_AUTHZ_DENIED_WINDOW_MS, PolicyEnforcer } from './enforcer';
export { ACTIONS, type ActionRule } from './grants';
export {
  type PiiContext,
  type PiiField,
  type Visibility,
  maskValue,
  presentPii,
  visibility,
} from './pii';
export {
  CurrentActor,
  PolicyGuard,
  type PolicyRequest,
  RequireAction,
  SessionOnly,
} from './policy.guard';
export { PolicyService } from './policy.service';
export { InMemoryResidencyReader, NoResidencyReader, dayInRange, isEffective } from './residency';
export { ROLE_BY_ABBREVIATION, ROLE_CODES, type RoleCode, isRoleCode, parseRole } from './roles';
export {
  type Actor,
  BqtStepFlag,
  ClosedBqtStepFlag,
  SwitchBqtStepFlag,
  type ScopeFilter,
  type DateText,
  type Decision,
  type DenyReason,
  PolicyPort,
  type Resource,
  ResidencyReader,
  type ResidencyView,
  type RoleGrant,
} from './types';
