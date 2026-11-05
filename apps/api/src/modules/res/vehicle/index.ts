// Public surface of RES / vehicle. Other modules import from here only (deps:check).
export { VehicleCountReader } from './vehicle-count.reader';
export { VehicleLimitSource } from './vehicle-count.reader';
export { VehicleModule } from './vehicle.module';
export {
  CARD_STATUSES,
  VEHICLE_STATUSES,
  VEHICLE_TYPES,
  type CardStatus,
  type VehicleStatus,
  type VehicleType,
} from './vehicle.dto';
