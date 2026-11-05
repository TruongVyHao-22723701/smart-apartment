import { type DynamicModule, type Provider, Module } from '@nestjs/common';
import { CardService } from './card.service';
import { ResidencyEndedHandler } from './residency-ended.handler';
import {
  PgVehicleCountReader,
  VehicleCountReader,
  VehicleLimitSource,
} from './vehicle-count.reader';
import { VehicleController } from './vehicle.controller';
import { VehicleService } from './vehicle.service';

/** RES / vehicle (layer L2, data-model §6A): vehicles, cards, the fee-count port and the `ResidencyEnded` handler. */
@Module({})
export class VehicleModule {
  /**
   * `auth` is the app's AUTH module instance (PolicyEnforcer). `limit` provides `VehicleLimitSource`
   * (the app wires a `ConfigReader` adapter, because RES may not import CFG).
   */
  static register(
    auth: DynamicModule,
    limit: { imports: DynamicModule[]; provider: Provider },
  ): DynamicModule {
    return {
      module: VehicleModule,
      imports: [auth, ...limit.imports],
      controllers: [VehicleController],
      providers: [
        VehicleService,
        CardService,
        ResidencyEndedHandler,
        { provide: VehicleCountReader, useClass: PgVehicleCountReader },
        limit.provider,
      ],
      exports: [VehicleCountReader],
    };
  }
}

export { VehicleLimitSource };
