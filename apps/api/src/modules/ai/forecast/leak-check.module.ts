import { type DynamicModule, Module } from '@nestjs/common';
import { LeakCheckController } from './leak-check.controller';
import { LeakCheckService } from './leak-check.service';
import { LlmExplainer } from '../assistant';
import { WaterForecastService } from './forecast.service';

/** F6: the forecast inputs (auth, control, gateway, cfg, mtr) plus the app's TKT instance to file the ticket. */
@Module({})
export class WaterLeakCheckModule {
  static register(
    auth: DynamicModule,
    control: DynamicModule,
    gateway: DynamicModule,
    cfg: DynamicModule,
    mtr: DynamicModule,
    tkt: DynamicModule,
    space: DynamicModule,
  ): DynamicModule {
    return {
      module: WaterLeakCheckModule,
      imports: [auth, control, gateway, cfg, mtr, tkt, space],
      controllers: [LeakCheckController],
      providers: [WaterForecastService, LeakCheckService, LlmExplainer],
    };
  }
}
