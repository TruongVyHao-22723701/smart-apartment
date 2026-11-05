import { type DynamicModule, Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import type { DestinationStream } from 'pino';
import { type AuthConfig, AuthModule, authConfigFromEnv } from './auth';
import { FilesModule, type FileConfig, fileConfigFromEnv } from './files';
import { filesScope } from './files-scope';
import { HealthController } from './health/health.controller';
import { CfgModule } from './modules/cfg';
import { NtfModule } from './modules/ntf';
import { PeopleModule, PgResidencyReader } from './modules/res/people';
import { SpaceModule } from './modules/res/space';
import { DbModule } from './platform/db/db.module';
import { loggerParams } from './platform/logging/logger.params';
import { PlatformModule } from './platform/platform.module';

export interface AppOptions {
  databaseUrl: string;
  /** Tests capture log lines here; default is stdout. */
  logStream?: DestinationStream;
  /** Default: read from the environment (AUTH_HASH_KEY, session placeholders). */
  auth?: AuthConfig;
  /** Default: read from the environment (FILE_STORAGE_DIR). */
  files?: FileConfig;
}

@Module({})
export class AppModule {
  static forRoot(options: AppOptions): DynamicModule {
    // One instance, shared by AppModule and FilesModule (the scope adapter needs PolicyPort).
    const auth = AuthModule.forRoot(options.auth ?? authConfigFromEnv(), {
      residencyReader: PgResidencyReader,
    });
    const files = FilesModule.forRoot({
      config: options.files ?? fileConfigFromEnv(),
      ...filesScope(auth),
    });
    return {
      module: AppModule,
      imports: [
        LoggerModule.forRoot(loggerParams(options.logStream)),
        DbModule.forRoot(options.databaseUrl),
        PlatformModule,
        auth,
        files,
        SpaceModule.register(auth),
        PeopleModule.register(auth),
        CfgModule.register(auth, files),
        NtfModule.register(auth, files),
      ],
      controllers: [HealthController],
    };
  }
}
