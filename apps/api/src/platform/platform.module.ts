import { Global, Module } from '@nestjs/common';
import { ApprovalModule } from './approval/approval.module';
import { AuditReader } from './audit/audit.reader';
import { AuditService } from './audit/audit.service';
import { Clock, SystemClock } from './clock/clock';
import { EventBus } from './events/event-bus';
import { IdempotencyService } from './idempotency/idempotency.service';
import { JobsModule } from './jobs/jobs.module';
import { MasterDataChangeService } from './master-data/master-data-change.service';
import { RateLimitModule } from './ratelimit/rate-limit.module';
import { TxRunner } from './tx/tx-context';

/** L0 foundation (data-model §6A): every module may depend on these, they depend on no module. */
@Global()
@Module({
  imports: [JobsModule, ApprovalModule, RateLimitModule],
  providers: [
    TxRunner,
    AuditService,
    AuditReader,
    EventBus,
    IdempotencyService,
    MasterDataChangeService,
    { provide: Clock, useClass: SystemClock },
  ],
  exports: [
    JobsModule,
    ApprovalModule,
    RateLimitModule,
    TxRunner,
    AuditService,
    AuditReader,
    EventBus,
    IdempotencyService,
    MasterDataChangeService,
    Clock,
  ],
})
export class PlatformModule {}
