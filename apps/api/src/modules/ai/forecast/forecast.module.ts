import { type DynamicModule, Module } from '@nestjs/common';
import { LlmExplainer } from '../assistant';
import { WaterForecastController } from './forecast.controller';
import { WaterForecastService } from './forecast.service';

/** STANDOUT-01. Same module instances as A3: auth, control, gateway, cfg, mtr (WaterSeriesReader); space (UnitCodeReader). */
@Module({})
export class WaterForecastModule {
  static register(
    auth: DynamicModule,
    control: DynamicModule,
    gateway: DynamicModule,
    cfg: DynamicModule,
    mtr: DynamicModule,
    space: DynamicModule,
  ): DynamicModule {
    return {
      module: WaterForecastModule,
      imports: [auth, control, gateway, cfg, mtr, space],
      controllers: [WaterForecastController],
      providers: [WaterForecastService, LlmExplainer],
    };
  }
}
