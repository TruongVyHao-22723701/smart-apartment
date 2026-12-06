import { type DynamicModule, Module, type Type } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AUTH_CONFIG, type AuthConfig } from './auth.config';
import { AuthController } from './auth.controller';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { AccountAdminController } from './admin/admin.controller';
import { AccountAdminService } from './admin/admin.service';
import { DbPasswordChangeFlag, PasswordChangeFlag } from './password-change-flag';
import {
  ActorLoader,
  BqtStepFlag,
  OpenBqtStepFlag,
  NoResidencyReader,
  PolicyEnforcer,
  PolicyGuard,
  PolicyPort,
  PolicyService,
  ResidencyReader,
} from './policy';
import { SessionService } from './session.service';
import { PgStaffDirectory, StaffDirectoryPort } from './staff-directory';
import { PgResidentAccounts, ResidentAccountPort } from './resident-accounts';

export interface AuthModuleOptions {
  /**
   * The real reader of residency relations. It lives in the RES module (L2), which `auth` (L1) may
   * not import, so the app passes the class in. Default: nobody has a residency (fail closed).
   */
  residencyReader?: Type<ResidencyReader>;
}

/** AUTH (layer L1, data-model §6A): accounts, sessions, CSRF. The guard applies to every route. */
@Module({})
export class AuthModule {
  static forRoot(config: AuthConfig, options: AuthModuleOptions = {}): DynamicModule {
    return {
      module: AuthModule,
      controllers: [AuthController, AccountAdminController],
      providers: [
        { provide: AUTH_CONFIG, useValue: config },
        SessionService,
        AuthService,
        AccountAdminService,
        { provide: PasswordChangeFlag, useClass: DbPasswordChangeFlag },
        // Order matters: the session check first, then the action check.
        { provide: APP_GUARD, useClass: AuthGuard },
        { provide: APP_GUARD, useClass: PolicyGuard },
        ActorLoader,
        PolicyEnforcer,
        { provide: StaffDirectoryPort, useClass: PgStaffDirectory },
        { provide: ResidentAccountPort, useClass: PgResidentAccounts },
        { provide: PolicyPort, useClass: PolicyService },
        // Policy leaves BQT decisions open; the config switch only gates creating step 2 (D-018, D-134 (5), review M1).
        { provide: BqtStepFlag, useClass: OpenBqtStepFlag },
        // The RES module's reader (S01-2) is passed in by the app; without it residents are denied.
        { provide: ResidencyReader, useClass: options.residencyReader ?? NoResidencyReader },
      ],
      exports: [
        AuthService,
        SessionService,
        ActorLoader,
        PolicyEnforcer,
        PolicyPort,
        ResidencyReader,
        StaffDirectoryPort,
        ResidentAccountPort,
      ],
    };
  }
}
