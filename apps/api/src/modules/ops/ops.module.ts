import { type DynamicModule, Module } from '@nestjs/common';
import { AuditLogService } from './audit.service';
import { OpsController } from './ops.controller';
import { ReportService } from './report.service';

/**
 * OPS (layer L5, data-model §6A): audit log search and correction (FR-AUD-01/07) and the report views of
 * `sa_report` (FR-AUD-03/04/05). It reads report views only, never another module's tables.
 * `auth` is the app's module instance.
 */
@Module({})
export class OpsModule {
  static register(auth: DynamicModule): DynamicModule {
    return {
      module: OpsModule,
      imports: [auth],
      controllers: [OpsController],
      providers: [ReportService, AuditLogService],
    };
  }
}
