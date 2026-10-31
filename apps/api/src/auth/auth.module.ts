import { type DynamicModule, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AUTH_CONFIG, type AuthConfig } from './auth.config';
import { AuthController } from './auth.controller';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { AccountAdminController } from './admin/admin.controller';
import { AccountAdminService } from './admin/admin.service';
import { PasswordChangeFlag, NoPasswordChangeFlag } from './password-change-flag';
import {
  ActorLoader,
  BqtStepFlag,
  ClosedBqtStepFlag,
  NoResidencyReader,
  PolicyEnforcer,
  PolicyGuard,
  PolicyPort,
  PolicyService,
  ResidencyReader,
} from './policy';
import { SessionService } from './session.service';

/** AUTH (layer L1, data-model §6A): accounts, sessions, CSRF. The guard applies to every route. */
@Module({})
export class AuthModule {
  static forRoot(config: AuthConfig): DynamicModule {
    return {
      module: AuthModule,
      controllers: [AuthController, AccountAdminController],
      providers: [
        { provide: AUTH_CONFIG, useValue: config },
        SessionService,
        AuthService,
        AccountAdminService,
        { provide: PasswordChangeFlag, useClass: NoPasswordChangeFlag },
        // Order matters: the session check first, then the action check.
        { provide: APP_GUARD, useClass: AuthGuard },
        { provide: APP_GUARD, useClass: PolicyGuard },
        ActorLoader,
        PolicyEnforcer,
        { provide: PolicyPort, useClass: PolicyService },
        // Replaced by the approval service of L0A-7; until then every *_bqt action is refused.
        { provide: BqtStepFlag, useClass: ClosedBqtStepFlag },
        // Replaced by the RES module's reader in S01-2; until then residents are denied.
        { provide: ResidencyReader, useClass: NoResidencyReader },
      ],
      exports: [
        AuthService,
        SessionService,
        ActorLoader,
        PolicyEnforcer,
        PolicyPort,
        ResidencyReader,
      ],
    };
  }
}
