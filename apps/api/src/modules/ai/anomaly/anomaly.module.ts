import { type DynamicModule, Module } from '@nestjs/common';
import { AnomalyController } from './anomaly.controller';
import { AnomalyService } from './anomaly.service';

/**
 * A3 (T08-S18-1). `auth`, `control` (AiRunGate), `gateway` (AiUsageLogger), `cfg` (ConfigReader) and `mtr`
 * (WaterSeriesReader) are the app's module instances.
 */
@Module({})
export class AnomalyModule {
  static register(
    auth: DynamicModule,
    control: DynamicModule,
    gateway: DynamicModule,
    cfg: DynamicModule,
    mtr: DynamicModule,
  ): DynamicModule {
    return {
      module: AnomalyModule,
      imports: [auth, control, gateway, cfg, mtr],
      controllers: [AnomalyController],
      providers: [AnomalyService],
    };
  }
}
