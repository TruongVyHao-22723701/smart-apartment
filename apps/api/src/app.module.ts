import { type DynamicModule, Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import type { DestinationStream } from 'pino';
import { type AuthConfig, AuthModule, authConfigFromEnv } from './auth';
import { HealthController } from './health/health.controller';
import { DbModule } from './platform/db/db.module';
import { loggerParams } from './platform/logging/logger.params';
import { PlatformModule } from './platform/platform.module';

export interface AppOptions {
  databaseUrl: string;
  /** Tests capture log lines here; default is stdout. */
  logStream?: DestinationStream;
  /** Default: read from the environment (AUTH_HASH_KEY, session placeholders). */
  auth?: AuthConfig;
}

@Module({})
export class AppModule {
  static forRoot(options: AppOptions): DynamicModule {
    return {
      module: AppModule,
      imports: [
        LoggerModule.forRoot(loggerParams(options.logStream)),
        DbModule.forRoot(options.databaseUrl),
        PlatformModule,
        AuthModule.forRoot(options.auth ?? authConfigFromEnv()),
      ],
      controllers: [HealthController],
    };
  }
}
