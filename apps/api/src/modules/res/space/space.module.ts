import { type DynamicModule, Module } from '@nestjs/common';
import { SpaceController } from './space.controller';
import { PgProjectReader, ProjectReader } from './project.reader';
import { PgUnitAreaReader, UnitAreaReader } from './unit.reader';
import { PgUnitCodeReader, UnitCodeReader } from './unit-code.reader';
import { PgResidencyHistoryReader, ResidencyHistoryReader } from './residency-history.reader';
import { SpaceService } from './space.service';

/** RES / space (layer L2, data-model §6A): projects and buildings (read), units. */
@Module({})
export class SpaceModule {
  /** `auth` is the app's AUTH module instance (PolicyEnforcer lives there). */
  static register(auth: DynamicModule): DynamicModule {
    return {
      module: SpaceModule,
      imports: [auth],
      controllers: [SpaceController],
      providers: [
        SpaceService,
        { provide: ProjectReader, useClass: PgProjectReader },
        { provide: UnitAreaReader, useClass: PgUnitAreaReader },
        { provide: UnitCodeReader, useClass: PgUnitCodeReader },
        { provide: ResidencyHistoryReader, useClass: PgResidencyHistoryReader },
      ],
      exports: [ProjectReader, UnitAreaReader, UnitCodeReader, ResidencyHistoryReader],
    };
  }
}
