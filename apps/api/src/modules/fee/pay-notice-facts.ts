import { Injectable, type OnModuleInit } from '@nestjs/common';
import type { TxContext } from '../../platform';
import { type NoticeFacts, NoticeFactsRegistry, type PeriodNoticeState } from '../pay';

/**
 * FEE answers PAY's questions about a fee notice (adjustment, FR-PAY-11/12) so PAY never reads FEE tables
 * (data-model §6A) and PAY does not import FEE (FEE sits above PAY). Registered at start-up.
 */
@Injectable()
export class PayNoticeFacts implements OnModuleInit {
  constructor(private readonly registry: NoticeFactsRegistry) {}

  onModuleInit(): void {
    this.registry.register({
      get: (tx, id) => this.get(tx, id),
      periodState: (tx, id, buildings) => this.periodState(tx, id, buildings),
    });
  }

  async get(tx: TxContext, noticeId: string): Promise<NoticeFacts | undefined> {
    const notice = await tx.db
      .selectFrom('fee_notice')
      .select(['id', 'unit_id', 'building_id', 'period_id', 'status'])
      .where('id', '=', noticeId)
      .executeTakeFirst();
    if (!notice) return undefined;
    const lines = await tx.db
      .selectFrom('fee_notice_line')
      .select('id')
      .where('notice_id', '=', noticeId)
      .orderBy('id')
      .execute();
    return {
      id: String(notice.id),
      unitId: String(notice.unit_id),
      buildingId: String(notice.building_id),
      periodId: String(notice.period_id),
      status: notice.status,
      lineIds: lines.map((l) => String(l.id)),
    };
  }

  /**
   * FR-PAY-18 item 1: every notice of the period is issued (or replaced / cancelled). D-134 (2): no deferral without a
   * recorded reason. A deferral with a reason has no state and no later issue path into a closed period yet, so a
   * notice left unissued (held for a missing reading included) blocks the close (stricter than the FR, never looser).
   */
  async periodState(
    tx: TxContext,
    periodId: string,
    buildingIds: readonly string[],
  ): Promise<PeriodNoticeState> {
    const notices = await tx.db
      .selectFrom('fee_notice')
      .select((eb) => eb.fn.countAll<string>().as('n'))
      .where('period_id', '=', periodId)
      .where('status', 'in', ['draft', 'pending_review', 'pending_bqt', 'approved'])
      .executeTakeFirstOrThrow();
    const batches = await tx.db
      .selectFrom('fee_batch')
      .select((eb) => eb.fn.countAll<string>().as('n'))
      .where('period_id', '=', periodId)
      .where((eb) =>
        eb.or([
          eb('status', 'not in', ['issued', 'cancelled']),
          eb('issue_state', 'in', ['issuing', 'partially_failed']),
        ]),
      )
      .executeTakeFirstOrThrow();
    const issued =
      buildingIds.length === 0
        ? []
        : await tx.db
            .selectFrom('fee_batch')
            .select('building_id')
            .where('period_id', '=', periodId)
            .where('building_id', 'in', [...buildingIds])
            .where('status', '=', 'issued')
            .where('issue_state', '=', 'issued')
            .execute();
    const withBatch = new Set(issued.map((r) => String(r.building_id)));
    return {
      unissuedNotices: Number(notices.n),
      unsettledBatches: Number(batches.n),
      buildingsWithoutIssuedBatch: buildingIds.filter((b) => !withBatch.has(String(b))).length,
    };
  }
}
