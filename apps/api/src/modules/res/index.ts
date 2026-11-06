// Public surface of RES. Other modules import from here only (data-model §6A).
export { type AudienceMember, AudienceModule, AudiencePort, type AudienceScope } from './people';
export { ProjectReader, UnitAreaReader, UnitCodeReader, type UnitArea } from './space';
export { VehicleCountReader, VehicleModule } from './vehicle';
