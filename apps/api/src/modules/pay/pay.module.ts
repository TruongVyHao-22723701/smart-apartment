import { type DynamicModule, Module } from '@nestjs/common';
import { DebtSummaryReader } from '../../platform';
import { PgDebtSummaryReader } from './debt-summary.reader';
import { LedgerReconciler } from './ledger.reconciler';
import { LedgerService } from './ledger.service';

/** PAY (layer L3, data-model §6A): the ledger core. S06-1 has no endpoint; S07 adds payments. */
@Module({})
export class PayModule {
  /** `cfg` is the app's CFG module instance (`ConfigReader` for the fee-type allocation order). */
  static register(cfg: DynamicModule): DynamicModule {
    return {
      module: PayModule,
      imports: [cfg],
      providers: [
        LedgerService,
        LedgerReconciler,
        { provide: DebtSummaryReader, useClass: PgDebtSummaryReader },
      ],
      exports: [LedgerService, LedgerReconciler, DebtSummaryReader],
    };
  }
}
