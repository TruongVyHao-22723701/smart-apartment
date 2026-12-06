// Public surface of CFG. Other modules import from here only (deps:check).
export { CfgModule } from './config.module';
export {
  ConfigCorruptError,
  ConfigMissingError,
  ConfigReader,
  type ConfigEntry,
  type FeeTypeEntry,
  type WaterTierRow,
  type WaterTierSet,
} from './config.reader';
export { WATER_TIER_KEY, type ConfigValueType } from './config.values';
export { PublicFeeReader, type PublicFeeRate, type PublicFeeSchedule } from './public-fee.reader';
