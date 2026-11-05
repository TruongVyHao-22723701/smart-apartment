import { type DynamicModule, Module } from '@nestjs/common';
import { FeeCalculator } from './fee.calculator';

/** FEE (layer L4, data-model §6A): fee formulas now; batches, notices and issue follow in S06-3/4. */
@Module({})
export class FeeModule {
  /**
   * `cfg` (ConfigReader), `mtr` (ConsumptionReader) and `vehicle` (VehicleCountReader) are the app's
   * module instances; FEE reads their data only through those gates.
   */
  static register(cfg: DynamicModule, mtr: DynamicModule, vehicle: DynamicModule): DynamicModule {
    return {
      module: FeeModule,
      imports: [cfg, mtr, vehicle],
      providers: [FeeCalculator],
      exports: [FeeCalculator],
    };
  }
}
