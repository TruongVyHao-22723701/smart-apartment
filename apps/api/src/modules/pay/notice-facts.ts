import { Injectable } from '@nestjs/common';
import type { TxContext } from '../../platform';

/** A fee notice as PAY needs it for an adjustment (FR-PAY-11, 12): no FEE table is read by PAY (data-model §6A). */
export interface NoticeFacts {
  id: string;
  unitId: string;
  buildingId: string;
  periodId: string;
  /** `draft`, `pending_review`, `pending_bqt`, `issued`, `replaced`, `cancelled`. */
  status: string;
  /** The notice lines; each issued line has one receivable (`receivable.notice_line_id`). */
  lineIds: string[];
}

export interface NoticeFactsSource {
  get(tx: TxContext, noticeId: string): Promise<NoticeFacts | undefined>;
}

/**
 * FEE sits above PAY (FEE imports PAY), so PAY cannot import FEE nor wire an adapter over it without a module
 * cycle. FEE registers its reader here at start-up (same pattern as `FileReferenceRegistry`); PAY calls it in the
 * caller's transaction.
 */
@Injectable()
export class NoticeFactsRegistry implements NoticeFactsSource {
  private source?: NoticeFactsSource;

  register(source: NoticeFactsSource): void {
    this.source = source;
  }

  get(tx: TxContext, noticeId: string): Promise<NoticeFacts | undefined> {
    if (!this.source) throw new Error('NoticeFactsRegistry: FEE chưa đăng ký nguồn thông báo phí');
    return this.source.get(tx, noticeId);
  }
}
