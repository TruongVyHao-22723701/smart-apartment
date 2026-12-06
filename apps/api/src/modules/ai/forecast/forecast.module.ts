import { type DynamicModule, Module } from '@nestjs/common';
import { LlmExplainer } from '../assistant';
import { WaterForecastController } from './forecast.controller';
import { WaterForecastService } from './forecast.service';

/** STANDOUT-01. Same module instances as A3: auth, control, gateway, cfg, mtr (WaterSeriesReader). */
@Module({})
export class WaterForecastModule {
  static register(
    auth: DynamicModule,
    control: DynamicModule,
    gateway: DynamicModule,
    cfg: DynamicModule,
    mtr: DynamicModule,
  ): DynamicModule {
    return {
      module: WaterForecastModule,
      imports: [auth, control, gateway, cfg, mtr],
      controllers: [WaterForecastController],
      providers: [WaterForecastService, LlmExplainer],
    };
  }
}
