import { type DynamicModule, Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import type { DestinationStream } from 'pino';
import { HealthController } from './health/health.controller';
import { DbModule } from './platform/db/db.module';
import { loggerParams } from './platform/logging/logger.params';
import { PlatformModule } from './platform/platform.module';

export interface AppOptions {
  databaseUrl: string;
  /** Tests capture log lines here; default is stdout. */
  logStream?: DestinationStream;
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
      ],
      controllers: [HealthController],
    };
  }
}
