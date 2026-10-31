import { type DynamicModule, Module } from '@nestjs/common';
import { SpaceController } from './space.controller';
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
      providers: [SpaceService],
    };
  }
}
