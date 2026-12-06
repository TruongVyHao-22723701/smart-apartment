import { type DynamicModule, Module } from '@nestjs/common';
import { PeopleController } from './people.controller';
import { PersonService } from './person.service';
import { ResidencyAccountService } from './residency-account.service';
import { ResidencyEndService } from './residency-end.service';
import { ResidencyService } from './residency.service';

/** RES / people (layer L2, data-model §6A): persons, residency relations and their approval. */
@Module({})
export class PeopleModule {
  /**
   * `auth` is the app's AUTH module instance (PolicyEnforcer lives there); `pay` provides the read-only
   * DebtSummaryReader port (platform, LC-05), so RES never names a PAY table or class.
   */
  static register(auth: DynamicModule, pay: DynamicModule): DynamicModule {
    return {
      module: PeopleModule,
      imports: [auth, pay],
      controllers: [PeopleController],
      providers: [PersonService, ResidencyService, ResidencyEndService, ResidencyAccountService],
    };
  }
}
