import { type DynamicModule, Module } from '@nestjs/common';
import { BatchService } from './batch.service';
import { CorrectionApprovalService } from './correction-approval.service';
import { DraftJobs } from './draft.job';
import { FeeCalculator } from './fee.calculator';
import { FeeController } from './fee.controller';
import { IssueJobs } from './issue.job';
import { NoticeService } from './notice.service';
import { PayNoticeFacts } from './pay-notice-facts';
import { ReplacementService } from './replacement.service';

/** FEE (layer L4, data-model §6A): formulas, draft batches, notices and the approval chain; issue follows in S06-4. */
@Module({})
export class FeeModule {
  /**
   * `auth` (PolicyEnforcer), `cfg` (ConfigReader), `mtr` (ConsumptionReader, BillingPeriodReader),
   * `vehicle` (VehicleCountReader) and `space` (ProjectReader, UnitAreaReader), `pay` (LedgerService) and `ntf` (NotificationPort) are the app's module
   * instances; FEE reads their data only through those gates.
   */
  static register(
    auth: DynamicModule,
    cfg: DynamicModule,
    mtr: DynamicModule,
    vehicle: DynamicModule,
    space: DynamicModule,
    pay: DynamicModule,
    ntf: DynamicModule,
  ): DynamicModule {
    return {
      module: FeeModule,
      imports: [auth, cfg, mtr, vehicle, space, pay, ntf],
      controllers: [FeeController],
      providers: [
        FeeCalculator,
        BatchService,
        NoticeService,
        ReplacementService,
        CorrectionApprovalService,
        DraftJobs,
        IssueJobs,
        PayNoticeFacts,
      ],
      exports: [FeeCalculator, NoticeService],
    };
  }
}
