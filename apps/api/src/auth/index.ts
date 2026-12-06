// Public surface of AUTH (data-model §6A). Other modules import from here only.
export { type AuthConfig, authConfigFromEnv } from './auth.config';
export { type AuthRequest, CSRF_COOKIE, CSRF_HEADER, Public, SESSION_COOKIE } from './auth.guard';
export { AuthModule } from './auth.module';
export { AuthService, type Me } from './auth.service';
export { ARGON2_OPTIONS, hashPassword } from './password';
export { type SessionInfo } from './session.service';
export { type StaffMember, StaffDirectoryPort } from './staff-directory';
export { type ProvisionedAccount, ResidentAccountPort } from './resident-accounts';
export {
  type Actor,
  type ScopeFilter,
  CurrentActor,
  type Decision,
  type DenyReason,
  InMemoryResidencyReader,
  PolicyEnforcer,
  PolicyPort,
  RequireAction,
  type Resource,
  ResidencyReader,
  type ResidencyView,
  type RoleCode,
  SessionOnly,
  presentPii,
} from './policy';
