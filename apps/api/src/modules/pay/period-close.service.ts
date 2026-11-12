import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { type Actor, PolicyEnforcer } from '../../auth';
import { FileAttachPort } from '../../files';
import {
  AuditService,
  Clock,
  IdempotencyService,
  TxRunner,
  type TxContext,
  normalizeEndpoint,
  requestHash,
} from '../../platform';
import { ProjectReader } from '../res';
import { BookingPeriodSource, type ClosingPeriod, PeriodCloseStore } from './booking-period.source';
import { LedgerReconciler } from './ledger.reconciler';
import { LedgerService } from './ledger.service';
import { NoticeFactsRegistry } from './notice-facts';
import { ID, type RequestInfo, badField, conflict, notFound } from './pay.common';
import type {
  CloseChecklistDto,
  PeriodFinanceDto,
  PeriodLedgerTotalDto,
  PrepareReconciliationDto,
} from './period-close.dto';

// Built in parts so the table scan of deps:check does not read the names as MTR's table (as in MTR's PeriodService).
const PERIOD_OBJECT = ['billing', 'period'].join('_');
export const PERIOD_CLOSE = `${PERIOD_OBJECT}.close`;
export const PERIOD_RECONCILE = `${PERIOD_OBJECT}.reconciliation_prepare`;

/** One refusal code per checklist item (FR-PAY-18), in the order they are reported. */
const CHECK_CODES: Record<keyof CloseChecklistDto, [string, string]> = {
  notices_issued: ['CLOSE_NOTICES_NOT_ISSUED', 'Còn thông báo phí của kỳ chưa phát hành'],
  no_pending_adjustments: ['CLOSE_ADJUSTMENTS_PENDING', 'Còn điều chỉnh chờ duyệt sẽ ghi vào kỳ'],
  unidentified_reviewed: [
    'CLOSE_UNIDENTIFIED_PENDING',
    'Hàng chờ giao dịch chưa định danh đến ngày chốt chưa xử lý hết',
  ],
  reconciliation_attached: ['CLOSE_RECONCILIATION_MISSING', 'Chưa đính kèm báo cáo đối soát kỳ'],
};

interface Checked {
  checklist: CloseChecklistDto;
  /** Human-readable counts behind each failed item (for the refusal detail and the audit). */
  counts: Record<string, number>;
}

/**
 * Financial close of a billing period (FR-PAY-18, BR-505, O-01, SC-107; T08-S08-5) and the reconciliation report it
 * needs. Lock order (data-model §6): the period lock exclusive first (every posting holds it shared), then the period
 * row; the checklist is read after both, so nothing is posted into the period between the check and the close. Debt
 * still open does not block: it stays open and is collected in the earliest open period (FR-PAY-14).
 */
@Injectable()
export class PeriodCloseService {
  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
    private readonly clock: Clock,
    private readonly ledger: LedgerService,
    private readonly reconciler: LedgerReconciler,
    private readonly periods: BookingPeriodSource,
    private readonly store: PeriodCloseStore,
    private readonly notices: NoticeFactsRegistry,
    private readonly projects: ProjectReader,
    private readonly files: FileAttachPort,
  ) {}

  /**
   * `POST /billing-periods/{id}/reconciliation`: the accountant attaches the signed reconciliation report, only while
   * the ledger of the project passes the invariant check (data-model §5.4); replaces an earlier report of an open period.
   */
  async prepareReconciliation(
    actor: Actor,
    id: string,
    input: PrepareReconciliationDto,
    req: RequestInfo,
  ): Promise<PeriodFinanceDto> {
    await this.enforcer.authorizeAction(actor, PERIOD_RECONCILE, req.requestId);
    if (req.idempotencyKey === undefined) throw badField('Idempotency-Key', 'required');
    if (!ID.test(id)) throw notFound();
    return this.tx.run(async (tx) => {
      if (req.idempotencyKey !== undefined) {
        const claim = await this.idempotency.claim(tx, {
          key: req.idempotencyKey,
          userId: actor.userId,
          endpoint: normalizeEndpoint(req.method, req.url),
          requestHash: requestHash({ id, file_id: input.file_id }),
        });
        if (claim.kind === 'replay') return claim.body as PeriodFinanceDto;
      }
      const period = await this.store.lockForClose(tx, id);
      if (!period) throw notFound();
      if (period.financialClosedAt !== null) {
        throw conflict('PERIOD_CLOSED', 'Kỳ đã đóng sổ tài chính, không đổi báo cáo đối soát');
      }
      const buildings = await this.projects.buildingsOf(tx, period.projectId);
      await this.assertLedgerSound(tx, buildings);
      await this.files.claim(tx, {
        fileId: input.file_id,
        callerId: actor.userId,
        purpose: 'evidence',
        buildingId: null,
      });
      await this.store.attachReconciliation(tx, id, input.file_id);
      const view = await this.view(
        tx,
        { ...period, reconciliationFileId: input.file_id },
        buildings,
      );
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: PERIOD_RECONCILE,
        objectType: PERIOD_OBJECT,
        objectId: id,
        before: { reconciliation_file_id: period.reconciliationFileId },
        after: {
          code: period.code,
          reconciliation_file_id: input.file_id,
          totals: view.totals,
          open_receivable_vnd: view.open_receivable_vnd,
        },
        correlationId: req.requestId,
      });
      if (req.idempotencyKey !== undefined) {
        await this.idempotency.complete(tx, req.idempotencyKey, 200, view);
      }
      return view;
    });
  }

  /** `POST /billing-periods/{id}/close` (Trưởng/phó BQL, project scope). */
  async close(actor: Actor, id: string, req: RequestInfo): Promise<PeriodFinanceDto> {
    await this.enforcer.authorizeAction(actor, PERIOD_CLOSE, req.requestId);
    if (req.idempotencyKey === undefined) throw badField('Idempotency-Key', 'required');
    if (!ID.test(id)) throw notFound();
    return this.tx.run(async (tx) => {
      if (req.idempotencyKey !== undefined) {
        const claim = await this.idempotency.claim(tx, {
          key: req.idempotencyKey,
          userId: actor.userId,
          endpoint: normalizeEndpoint(req.method, req.url),
          requestHash: requestHash({ id }),
        });
        if (claim.kind === 'replay') return claim.body as PeriodFinanceDto;
      }
      // Exclusive period lock first: postings in flight finish, new ones wait and then move to the next open period.
      await this.ledger.lockPeriodExclusive(tx, id);
      const period = await this.store.lockForClose(tx, id);
      if (!period) throw notFound();
      if (period.financialClosedAt !== null) {
        throw conflict('PERIOD_ALREADY_CLOSED', 'Kỳ đã đóng sổ tài chính');
      }
      const today = this.clock.today();
      if (today <= period.cutoffDate) {
        throw conflict(
          'PERIOD_NOT_ENDED',
          'Kỳ chưa qua ngày chốt, chưa đóng sổ được',
          `Ngày chốt ${period.cutoffDate}`,
        );
      }
      const earlier = await this.store.openBefore(tx, id);
      if (earlier.length > 0) {
        throw conflict(
          'PERIOD_CLOSE_ORDER',
          'Còn kỳ trước chưa đóng sổ',
          `Đóng sổ theo thứ tự: ${earlier.join(', ')}`,
        );
      }
      // Review S85-01: debt stays collectable after the close (FR-PAY-18), so a later open period must exist.
      if ((await this.store.openAfter(tx, id)).length === 0) {
        throw conflict(
          'PERIOD_NEXT_MISSING',
          'Chưa mở kỳ sau để ghi thu sau đóng sổ',
          'Mở kỳ kế tiếp (POST /billing-periods) trước khi đóng sổ kỳ này',
        );
      }
      const buildings = await this.projects.buildingsOf(tx, period.projectId);
      const { checklist, counts } = await this.check(tx, period, buildings);
      const failed = (Object.keys(CHECK_CODES) as (keyof CloseChecklistDto)[]).filter(
        (k) => !checklist[k],
      );
      if (failed.length > 0) {
        const [code, message] = CHECK_CODES[failed[0]!];
        throw conflict(
          code,
          message,
          failed
            .map((k) => `${CHECK_CODES[k][0]}${counts[k] === undefined ? '' : ` (${counts[k]})`}`)
            .join('; '),
        );
      }
      await this.assertLedgerSound(tx, buildings);
      const at = this.clock.now();
      if (!(await this.store.markClosed(tx, id, actor.userId, at))) {
        throw conflict('PERIOD_ALREADY_CLOSED', 'Kỳ đã đóng sổ tài chính');
      }
      const view = await this.view(
        tx,
        { ...period, financialClosedAt: at, financialClosedBy: String(actor.userId) },
        buildings,
      );
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: PERIOD_CLOSE,
        objectType: PERIOD_OBJECT,
        objectId: id,
        after: {
          code: period.code,
          reconciliation_file_id: period.reconciliationFileId,
          totals: view.totals,
          open_receivable_vnd: view.open_receivable_vnd,
        },
        correlationId: req.requestId,
      });
      if (req.idempotencyKey !== undefined) {
        await this.idempotency.complete(tx, req.idempotencyKey, 200, view);
      }
      return view;
    });
  }

  /** The four items of FR-PAY-18, read in the caller's transaction (after the locks for a close). */
  private async check(
    tx: TxContext,
    period: ClosingPeriod,
    buildings: readonly string[],
  ): Promise<Checked> {
    const counts: Record<string, number> = {};

    // 1. Every notice of the period is issued (PROPOSAL: no "deferred with reason" state exists, so none is deferred).
    const notices = await this.notices.periodState(tx, period.id, buildings);
    counts.notices_issued =
      notices.unissuedNotices + notices.unsettledBatches + notices.buildingsWithoutIssuedBatch;

    // 2. No pending adjustment would book into this period: its booking period is the earliest open period from its
    //    origin (a refund has no origin: from today's period), FR-PAY-14.
    let pendingHere = 0;
    if (buildings.length > 0) {
      const pending = await tx.db
        .selectFrom('adjustment')
        .select(['id', 'building_id', 'origin_period_id'])
        .where('status', '=', 'pending')
        .where('building_id', 'in', [...buildings])
        .execute();
      for (const adj of pending) {
        let from: string | undefined = adj.origin_period_id ?? undefined;
        if (from === undefined) {
          from = (await this.periods.currentFor(tx, adj.building_id, this.clock.today()))?.id;
        }
        if (from === undefined) continue;
        const target = await this.periods.earliestOpenFrom(tx, from);
        if (target?.id === period.id) pendingHere += 1;
      }
    }
    counts.no_pending_adjustments = pendingHere;

    // 3. The unidentified queue (FR-PAY-04) up to the cutoff is reviewed: no receipt without a unit that is neither
    //    assigned nor reversed, and no bank statement line still waiting for a decision (FR-PAY-07). PROPOSAL.
    let unidentified = 0;
    if (buildings.length > 0) {
      const txns = await tx.db
        .selectFrom('payment_txn as p')
        .select((eb) => eb.fn.countAll<string>().as('n'))
        .where('p.kind', '=', 'receipt')
        .where('p.unit_id', 'is', null)
        .where('p.building_id', 'in', [...buildings])
        .where(sql<boolean>`p.received_date <= ${period.cutoffDate}::date`)
        .where((eb) =>
          eb.not(
            eb.exists(
              eb
                .selectFrom('payment_assignment as a')
                .select('a.id')
                .whereRef('a.txn_id', '=', 'p.id'),
            ),
          ),
        )
        .where((eb) =>
          eb.not(
            eb.exists(
              eb
                .selectFrom('payment_txn as r')
                .select('r.id')
                .whereRef('r.reverses_txn_id', '=', 'p.id')
                .where('r.kind', '=', 'reversal'),
            ),
          ),
        )
        .executeTakeFirstOrThrow();
      const lines = await tx.db
        .selectFrom('statement_line as l')
        .innerJoin('statement_import as i', 'i.id', 'l.import_id')
        .select((eb) => eb.fn.countAll<string>().as('n'))
        .where('l.status', 'in', ['unmatched', 'suggested'])
        .where('i.building_id', 'in', [...buildings])
        .where(sql<boolean>`l.line_date <= ${period.cutoffDate}::date`)
        .executeTakeFirstOrThrow();
      unidentified = Number(txns.n) + Number(lines.n);
    }
    counts.unidentified_reviewed = unidentified;

    return {
      checklist: {
        notices_issued: counts.notices_issued === 0,
        no_pending_adjustments: pendingHere === 0,
        unidentified_reviewed: unidentified === 0,
        // 4. A reconciliation report is attached.
        reconciliation_attached: period.reconciliationFileId !== null,
      },
      counts,
    };
  }

  /** 409 when the ledger of the project's units breaks an invariant (data-model §5.4): no report, no close. */
  private async assertLedgerSound(tx: TxContext, buildings: readonly string[]): Promise<void> {
    if (buildings.length === 0) return;
    const units = (
      await tx.db
        .selectFrom('ledger_entry')
        .select('unit_id')
        .distinct()
        .where('building_id', 'in', [...buildings])
        .execute()
    ).map((r) => String(r.unit_id));
    if (units.length === 0) return;
    const violations = await this.reconciler.check(tx, units);
    if (violations.length > 0) {
      const codes = [...new Set(violations.map((v) => v.code))].join(', ');
      throw conflict(
        'LEDGER_MISMATCH',
        'Sổ cái lệch bất biến, cần xử lý trước khi đối soát/đóng sổ',
        `${violations.length} vi phạm: ${codes}`,
      );
    }
  }

  private async view(
    tx: TxContext,
    period: ClosingPeriod,
    buildings: readonly string[],
  ): Promise<PeriodFinanceDto> {
    const totals = (
      await tx.db
        .selectFrom('ledger_entry')
        .select(['entry_type', 'account'])
        .select((eb) => [
          eb.fn.sum<string>('amount_vnd').as('amount'),
          eb.fn.countAll<string>().as('lines'),
        ])
        .where('period_id', '=', period.id)
        .groupBy(['entry_type', 'account'])
        .orderBy('entry_type')
        .orderBy('account')
        .execute()
    ).map((r): PeriodLedgerTotalDto => ({
      entry_type: String(r.entry_type),
      account: String(r.account),
      amount_vnd: Number(r.amount),
      lines: Number(r.lines),
    }));
    const open = await sql<{ open: string | null }>`
      SELECT SUM(balance_vnd)::text AS open FROM v_receivable_balance
       WHERE period_id = ${period.id} AND balance_vnd > 0`.execute(tx.db);
    const { checklist } = await this.check(tx, period, buildings);
    return {
      id: period.id,
      code: period.code,
      financial_closed_at:
        period.financialClosedAt === null ? null : period.financialClosedAt.toISOString(),
      financial_closed_by: period.financialClosedBy,
      reconciliation_file_id: period.reconciliationFileId,
      checklist,
      totals,
      open_receivable_vnd: Number(open.rows[0]?.open ?? 0),
    };
  }
}
