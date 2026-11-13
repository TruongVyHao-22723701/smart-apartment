import { type DynamicModule, Module } from '@nestjs/common';
import { ConsumptionReader, PgConsumptionReader } from './consumption.reader';
import { MeterChangeController } from './change.controller';
import { MeterChangeService } from './change.service';
import { PgReadingCorrections, ReadingCorrections } from './correction.gate';
import { CorrectionService } from './correction.service';
import { MeterController } from './mtr.controller';
import { MeterFileReferences } from './mtr.files';
import { BillingPeriodCloser, PgBillingPeriodCloser } from './period.closer';
import { BillingPeriodReader, PgBillingPeriodReader } from './period.reader';
import { PeriodService } from './period.service';
import { PgWaterSeriesReader, WaterSeriesReader } from './water-series.reader';
import { ReadingService } from './reading.service';
import { ReplacementService } from './replacement.service';

/** MTR (layer L3, data-model §6A): billing periods, meters, readings, replacements, corrections, the consumption gate. */
@Module({})
export class MtrModule {
  /**
   * `auth`/`files`/`cfg`/`space` are the app's module instances (PolicyEnforcer, file claims,
   * `ConfigReader`, `ProjectReader`).
   */
  static register(
    auth: DynamicModule,
    files: DynamicModule,
    cfg: DynamicModule,
    space: DynamicModule,
  ): DynamicModule {
    return {
      module: MtrModule,
      imports: [auth, files, cfg, space],
      controllers: [MeterController, MeterChangeController],
      providers: [
        PeriodService,
        MeterChangeService,
        ReadingService,
        ReplacementService,
        CorrectionService,
        PgReadingCorrections,
        { provide: ReadingCorrections, useExisting: PgReadingCorrections },
        MeterFileReferences,
        { provide: ConsumptionReader, useClass: PgConsumptionReader },
        { provide: BillingPeriodReader, useClass: PgBillingPeriodReader },
        { provide: BillingPeriodCloser, useClass: PgBillingPeriodCloser },
        { provide: WaterSeriesReader, useClass: PgWaterSeriesReader },
      ],
      exports: [
        ConsumptionReader,
        BillingPeriodReader,
        BillingPeriodCloser,
        ReadingCorrections,
        WaterSeriesReader,
      ],
    };
  }
}
