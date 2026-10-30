// Public surface of L0 (data-model §6A). Modules import from here, not from the files below.
export { AuditService, type AuditEntry } from './audit/audit.service';
export { BUSINESS_TZ, Clock, FixedClock, SystemClock, businessDate } from './clock/clock';
export { AppError, type FieldError } from './errors/app-error';
export { ApiProblemResponses } from './errors/problem.dto';
export { EventBus, type DomainEvents, type EventHandler, type EventName } from './events/event-bus';
export {
  IdempotencyService,
  normalizeEndpoint,
  requestHash,
  type IdempotencyClaim,
  type IdempotencyRequest,
} from './idempotency/idempotency.service';
export { PlatformModule } from './platform.module';
export { TxRunner, type TxContext } from './tx/tx-context';
