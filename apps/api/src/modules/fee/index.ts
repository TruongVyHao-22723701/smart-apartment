// Public surface of FEE. Other modules import from here only (deps:check).
export {
  FEE_KEYS,
  FeeCalculator,
  type CalculatedLine,
  type UnitFeeInput,
  type UnitFeeResult,
  type WaterAmount,
} from './fee.calculator';
export { FeeModule } from './fee.module';
export { NoticeService } from './notice.service';
export * from './fee.calc';
