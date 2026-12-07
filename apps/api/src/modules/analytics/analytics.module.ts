import { type DynamicModule, Module } from '@nestjs/common';
import { LlmExplainer, WaterForecastService } from '../ai';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsData } from './analytics.data';
import { AnalyticsService } from './analytics.service';
import { UsageService } from './usage.service';

/**
 * Operating analytics (D-186). Imports the app's own instances: auth (Policy), control + gateway (the water forecast
 * it summarises), cfg (thresholds), mtr (locked water series), tkt (ticket of a flag), space (unit codes).
 */
@Module({})
export class AnalyticsModule {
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
      module: AnalyticsModule,
      imports: [auth, control, gateway, cfg, mtr, tkt, space],
      controllers: [AnalyticsController],
      providers: [
        AnalyticsData,
        AnalyticsService,
        UsageService,
        WaterForecastService,
        LlmExplainer,
      ],
    };
  }
}
