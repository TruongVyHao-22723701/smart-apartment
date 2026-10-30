import { Global, Module } from '@nestjs/common';
import { AuditService } from './audit/audit.service';
import { Clock, SystemClock } from './clock/clock';
import { EventBus } from './events/event-bus';
import { IdempotencyService } from './idempotency/idempotency.service';
import { JobsModule } from './jobs/jobs.module';
import { TxRunner } from './tx/tx-context';

/** L0 foundation (data-model §6A): every module may depend on these, they depend on no module. */
@Global()
@Module({
  imports: [JobsModule],
  providers: [
    TxRunner,
    AuditService,
    EventBus,
    IdempotencyService,
    { provide: Clock, useClass: SystemClock },
  ],
  exports: [JobsModule, TxRunner, AuditService, EventBus, IdempotencyService, Clock],
})
export class PlatformModule {}
