// Public surface of RES / space. Other modules import from here only.
export { SpaceModule } from './space.module';
export {
  AREA_TYPES,
  OCCUPANCY_STATUSES,
  type AreaType,
  type OccupancyStatus,
  type UnitDto,
} from './space.dto';
export { ProjectReader } from './project.reader';
export { UnitAreaReader, type UnitArea } from './unit.reader';
export { UnitCodeReader } from './unit-code.reader';
export { ResidencyHistoryReader, type UnitResidencyItem } from './residency-history.reader';
