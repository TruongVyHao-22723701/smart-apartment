import { type DynamicModule, Module } from '@nestjs/common';
import { ChangeRequestService } from './change-request.service';
import { ConfigFileReferences } from './config.files';
import { ConfigController } from './config.controller';
import { ConfigReader } from './config.reader';
import { ConfigService } from './config.service';
import { PgConfigReader } from './pg-config.reader';
import { PublicFeeReader } from './public-fee.reader';

/** CFG (layer L2, data-model §6B): effective-dated configuration, water tiers, change requests. */
@Module({})
export class CfgModule {
  /** `auth`/`files` are the app's AUTH and FILES module instances (PolicyEnforcer, file registry). */
  static register(auth: DynamicModule, files: DynamicModule): DynamicModule {
    return {
      module: CfgModule,
      imports: [auth, files],
      controllers: [ConfigController],
      providers: [
        ConfigService,
        ChangeRequestService,
        ConfigFileReferences,
        { provide: ConfigReader, useClass: PgConfigReader },
        PublicFeeReader,
      ],
      exports: [ConfigReader, PublicFeeReader],
    };
  }
}
