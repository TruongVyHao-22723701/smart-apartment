// Public surface of RES / people. Other modules import from here only.
export { PeopleModule } from './people.module';
export { PgResidencyReader } from './pg-residency.reader';
export {
  RESIDENCY_STATUSES,
  RESIDENCY_TYPES,
  type ResidencyDto,
  type ResidencyStatus,
  type ResidencyType,
} from './people.dto';
