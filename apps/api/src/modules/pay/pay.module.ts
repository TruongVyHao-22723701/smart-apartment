import { type DynamicModule, Module, type Provider } from '@nestjs/common';
import { DebtSummaryReader } from '../../platform';
import { DebtController } from './debt.controller';
import { DebtService } from './debt.service';
import { PgDebtSummaryReader } from './debt-summary.reader';
import { AdjustmentController } from './adjustment.controller';
import { AdjustmentService } from './adjustment.service';
import { CorrectionPosting } from './correction-posting';
import { LedgerReconciler } from './ledger.reconciler';
import { LedgerService } from './ledger.service';
import { NoticeFactsRegistry } from './notice-facts';
import { PayerLinkController } from './payer-link.controller';
import { PayerLinkService } from './payer-link.service';
import { PayFileReferences } from './pay.files';
import { PaymentController } from './payment.controller';
import { PeriodCloseController } from './period-close.controller';
import { PeriodCloseService } from './period-close.service';
import { BookingLock } from './booking-lock';
import { PaymentCorrection } from './payment-correction';
import { RefundController } from './refund.controller';
import { PaymentService } from './payment.service';
import { QueueService } from './queue.service';
import { ReminderService } from './reminder.service';
import { StatementService } from './statement.service';
import { ClaimController } from './claim.controller';
import { ClaimService } from './claim.service';
import { GatewayController } from './gateway.controller';
import { GATEWAY_CONFIG, gatewayConfigFromEnv } from './gateway.config';
import { GatewayService } from './gateway.service';

/** PAY (layer L3, data-model §6A): the ledger core (S06-1) and recording receipts (S07-1), adjustments (S08-1). */
@Module({})
export class PayModule {
  /**
   * `auth`/`files`/`cfg`/`space`/`ntf` are the app's module instances: `PolicyEnforcer`, `FileAttachPort`, `ConfigReader` (fee-type allocation
   * order, reminder stages), `UnitAreaReader`/`UnitCodeReader` (unit → building, codes), `NotificationPort` (reminders). `period` provides `BookingPeriodSource` and `PeriodCloseStore` (the app
   * wires adapters over MTR, because PAY and MTR are the same layer).
   */
  static register(
    auth: DynamicModule,
    files: DynamicModule,
    cfg: DynamicModule,
    space: DynamicModule,
    ntf: DynamicModule,
    period: { imports: DynamicModule[]; providers: Provider[] },
  ): DynamicModule {
    return {
      module: PayModule,
      imports: [auth, files, cfg, space, ntf, ...period.imports],
      controllers: [
        PaymentController,
        DebtController,
        AdjustmentController,
        RefundController,
        PayerLinkController,
        PeriodCloseController,
        GatewayController,
        ClaimController,
      ],
      providers: [
        PaymentService,
        BookingLock,
        PeriodCloseService,
        QueueService,
        StatementService,
        DebtService,
        ReminderService,
        AdjustmentService,
        PayerLinkService,
        PaymentCorrection,
        CorrectionPosting,
        NoticeFactsRegistry,
        PayFileReferences,
        ...period.providers,
        LedgerService,
        LedgerReconciler,
        { provide: DebtSummaryReader, useClass: PgDebtSummaryReader },
        GatewayService,
        ClaimService,
        { provide: GATEWAY_CONFIG, useFactory: () => gatewayConfigFromEnv() },
      ],
      exports: [
        LedgerService,
        LedgerReconciler,
        DebtSummaryReader,
        NoticeFactsRegistry,
        CorrectionPosting,
        DebtService,
      ],
    };
  }
}
