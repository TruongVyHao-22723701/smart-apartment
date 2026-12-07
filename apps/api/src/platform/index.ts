// Public surface of L0 (data-model §6A). Modules import from here, not from the files below.
export {
  ApprovalPort,
  ApprovalSettingsPort,
  BQT_STEP_ROLE,
  SeparationOfDutiesError,
  type ApprovalActor,
  type ApprovalStatus,
  type ApprovalView,
  type CreateApprovalRequest,
  type DecideRequest,
  type DecideResult,
} from './approval/approval.port';
export { BqtSwitch, type BqtSwitchReader } from './approval/bqt-switch';
export {
  AuditReader,
  type AuditRow,
  type AuditSearch,
  type AuditVisibility,
} from './audit/audit.reader';
export { AuditService, type AuditEntry, type AuditLatest } from './audit/audit.service';
export { BUSINESS_TZ, Clock, FixedClock, SystemClock, businessDate } from './clock/clock';
export { AppError, type FieldError } from './errors/app-error';
export { ApiProblemResponses } from './errors/problem.dto';
export { EventBus, type DomainEvents, type EventHandler, type EventName } from './events/event-bus';
export type { ResidencyEndedPayload } from './events/residency-ended';
export type { ReadingsLockedPayload } from './events/reading-events';
export type {
  HouseholdRequestChangedPayload,
  ResidencyDecidedPayload,
  ResidencyRequestedPayload,
  VehicleDecidedPayload,
  CardChangedPayload,
} from './events/residency-events';
export {
  IdempotencyService,
  normalizeEndpoint,
  requestHash,
  type IdempotencyClaim,
  type IdempotencyRequest,
} from './idempotency/idempotency.service';
export {
  MasterDataChangeService,
  type MasterDataAction,
  type MasterDataChange,
  type MasterDataObject,
  type MasterDataStatus,
  type NewMasterDataChange,
} from './master-data/master-data-change.service';
export { DebtSummaryReader, type DebtSummary } from './ports/debt-summary.reader';
export { ACTION_KEY, SESSION_ONLY, SessionOnly } from './http/route-access';
export { cronDedupeKey, cronSlot, type SlotUnit } from './jobs/cron-slot';
export { JobScheduler, type Schedule } from './jobs/job-scheduler';
export { JobWorker, type JobHandler, type WorkerOptions } from './jobs/job-worker';
export { assertIdOnlyPayload, type JobPayload } from './jobs/job-payload';
export {
  JobFailedError,
  JobLeaseLostError,
  JobQueuePort,
  type ClaimedJob,
  type EnqueueRequest,
  type EnqueueResult,
  type JobResult,
  type JobStatus,
  type JobView,
} from './jobs/job-queue.port';
export type { DB } from './db/schema';
export { RateLimit } from './ratelimit/rate-limit.service';
export { PlatformModule } from './platform.module';
export { TxRunner, type TxContext } from './tx/tx-context';
export {
  RetentionModule,
  RetentionDatabase,
  RetentionRegistry,
  RetentionService,
  type RetentionCutoff,
  type RetentionCounts,
  type RetentionHandler,
} from './retention';
