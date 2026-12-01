// Public surface of RES. Other modules import from here only (data-model §6A).
export { PersonNameModule, PersonNameReader } from './people/person-name.reader';
export { type AudienceMember, AudienceModule, AudiencePort, type AudienceScope } from './people';
export {
  ProjectReader,
  ResidencyHistoryReader,
  UnitAreaReader,
  UnitCodeReader,
  type UnitArea,
  type UnitResidencyItem,
} from './space';
export { VehicleCountReader, VehicleModule } from './vehicle';
