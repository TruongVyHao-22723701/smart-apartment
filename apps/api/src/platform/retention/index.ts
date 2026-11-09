import { type DynamicModule, Global, Module } from '@nestjs/common';
import { RETENTION_URL, RetentionDatabase } from './retention.database';
import { RetentionRegistry } from './retention.registry';
import { RetentionService } from './retention.service';

@Global()
@Module({})
export class RetentionModule {
  static forRoot(url: string | undefined): DynamicModule {
    return {
      module: RetentionModule,
      providers: [
        { provide: RETENTION_URL, useValue: url },
        RetentionDatabase,
        RetentionRegistry,
        RetentionService,
      ],
      exports: [RetentionDatabase, RetentionRegistry, RetentionService],
    };
  }
}
export { RetentionDatabase, type RetentionCutoff } from './retention.database';
export {
  RetentionRegistry,
  type RetentionCounts,
  type RetentionHandler,
} from './retention.registry';
export { RetentionService } from './retention.service';
