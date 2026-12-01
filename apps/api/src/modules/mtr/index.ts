// Public surface of MTR. Other modules import from here only (deps:check).
export { MtrModule } from './mtr.module';
export {
  ConsumptionReader,
  type ConsumptionSegment,
  type UnitConsumption,
} from './consumption.reader';
export { BillingPeriodReader, type PeriodInfo } from './period.reader';
export { BillingPeriodCloser, type PeriodCloseFacts } from './period.closer';
export {
  CORRECTION_SUBJECT,
  ReadingCorrections,
  type CorrectionImpact,
  type CorrectionRef,
} from './correction.gate';
export {
  WaterSeriesReader,
  type UnitSeriesPoint,
  type WaterSeriesPeriod,
} from './water-series.reader';
export { OcrGate } from './ocr.gate';
