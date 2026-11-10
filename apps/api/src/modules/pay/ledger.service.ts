import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { AppError, type TxContext } from '../../platform';
import { ConfigReader } from '../cfg';

export interface PostReceivableInput {
  unitId: string;
  buildingId: string;
  /** Booking period (FR-PAY-14): the period the line is posted in. */
  periodId: string;
  feeTypeId: string;
  noticeLineId: string;
  amountVnd: number;
  /** `YYYY-MM-DD`. */
  dueDate: string;
  postedBy: string;
}

export interface PostedReceivable {
  receivableId: string;
  /** false when the same notice line was posted before (a replay returns the first result). */
  created: boolean;
}

export interface OpenReceivable {
  receivableId: string;
  feeTypeId: string;
  dueDate: string;
  balanceVnd: number;
}

export interface CreditApplied {
  appliedVnd: number;
  /** (receivable, amount) pairs offset, oldest first. */
  applied: { receivableId: string; amountVnd: number }[];
}

export interface PaymentAllocation {
  receivableId: string;
  amountVnd: number;
}

export interface PaymentPosted {
  allocations: PaymentAllocation[];
  /** The part that paid no receivable: it became Dư có (FR-PAY-03). */
  creditInVnd: number;
}

export interface UnitBalance {
  /** Total still owed on open receivables. */
  receivableVnd: number;
  creditVnd: number;
}

const assertWholeVnd = (n: number, what: string): void => {
  if (!Number.isSafeInteger(n) || n <= 0) {
    throw new AppError(
      422,
      'INVALID_AMOUNT',
      'Số tiền không hợp lệ',
      `${what} phải là số nguyên VND > 0`,
    );
  }
};

const byId = (a: string, b: string): number =>
  BigInt(a) < BigInt(b) ? -1 : BigInt(a) > BigInt(b) ? 1 : 0;

/**
 * Write side of the PAY ledger (FR-PAY-03 auto-offset, INV-4/6/7). Every method takes the `TxContext` of the
 * caller and never opens a transaction (data-model §6A, mechanism A). The money lock of a unit is taken
 * inside each method (transaction-scoped, re-entrant), so a caller that forgot cannot read a stale balance;
 * a caller that touches several units or a batch locks them in order first: batch/period lock → units by
 * ascending id (`lockUnits`) → meters by ascending id (§6). Never take a batch lock after a unit lock.
 */
@Injectable()
export class LedgerService {
  constructor(private readonly config: ConfigReader) {}

  /** Takes the money lock of every unit, ascending by id (deadlock-free order, data-model §6). */
  async lockUnits(tx: TxContext, unitIds: readonly string[]): Promise<void> {
    const ids = [...new Set(unitIds)].sort(byId);
    for (const id of ids) await sql`SELECT pay_lock_unit(${id}::bigint)`.execute(tx.db);
  }

  /**
   * FEE issue: one receivable plus its `charge` line. Idempotent on `noticeLineId`: a replay with the same
   * content returns the first result and writes nothing; different content is a conflict (409).
   */
  async postReceivable(tx: TxContext, input: PostReceivableInput): Promise<PostedReceivable> {
    assertWholeVnd(input.amountVnd, 'amountVnd');
    await this.lockUnits(tx, [input.unitId]);
    const inserted = await tx.db
      .insertInto('receivable')
      .values({
        unit_id: input.unitId,
        building_id: input.buildingId,
        period_id: input.periodId,
        fee_type_id: input.feeTypeId,
        notice_line_id: input.noticeLineId,
        amount_vnd: input.amountVnd,
        due_date: input.dueDate,
      })
      .onConflict((oc) => oc.column('notice_line_id').doNothing())
      .returning('id')
      .executeTakeFirst();
    if (!inserted) {
      const existing = await tx.db
        .selectFrom('receivable')
        .select([
          'id',
          'unit_id',
          'period_id',
          'fee_type_id',
          'amount_vnd',
          sql<string>`due_date::text`.as('due'),
        ])
        .where('notice_line_id', '=', input.noticeLineId)
        .executeTakeFirstOrThrow();
      const same =
        existing.unit_id === input.unitId &&
        existing.period_id === input.periodId &&
        existing.fee_type_id === input.feeTypeId &&
        Number(existing.amount_vnd) === input.amountVnd &&
        existing.due === input.dueDate;
      if (!same) {
        throw new AppError(
          409,
          'RECEIVABLE_CONFLICT',
          'Khoản phải thu đã tồn tại với nội dung khác',
        );
      }
      return { receivableId: existing.id, created: false };
    }
    await tx.db
      .insertInto('ledger_entry')
      .values({
        unit_id: input.unitId,
        building_id: input.buildingId,
        account: 'receivable',
        receivable_id: inserted.id,
        entry_type: 'charge',
        amount_vnd: input.amountVnd,
        period_id: input.periodId,
        posted_by: input.postedBy,
      })
      .execute();
    return { receivableId: inserted.id, created: true };
  }

  /**
   * Open receivables of a unit (balance > 0), oldest first: due date, then `fee_type.alloc_priority`
   * (water → parking → management → other, FR-PAY-02), then id. Shared by `applyCredit` and the payment
   * allocation of S07 so both use one order. Takes the unit lock itself.
   */
  async outstandingOrdered(tx: TxContext, unitId: string): Promise<OpenReceivable[]> {
    await this.lockUnits(tx, [unitId]);
    const rows = await tx.db
      .selectFrom('v_receivable_balance')
      .select([
        'receivable_id',
        'fee_type_id',
        'balance_vnd',
        sql<string>`due_date::text`.as('due'),
      ])
      .where('unit_id', '=', unitId)
      .where('balance_vnd', '>', '0')
      .execute();
    const priority = new Map(
      (await this.config.feeTypes(tx)).map((t) => [t.id, t.allocPriority] as const),
    );
    const rank = (feeTypeId: string) => priority.get(feeTypeId) ?? Number.MAX_SAFE_INTEGER;
    return rows
      .map((r) => ({
        receivableId: String(r.receivable_id),
        feeTypeId: String(r.fee_type_id),
        dueDate: r.due,
        balanceVnd: Number(r.balance_vnd),
      }))
      .sort(
        (a, b) =>
          a.dueDate.localeCompare(b.dueDate) ||
          rank(a.feeTypeId) - rank(b.feeTypeId) ||
          byId(a.receivableId, b.receivableId),
      );
  }

  /** Dư có of a unit, read under its lock. */
  async creditBalance(tx: TxContext, unitId: string): Promise<number> {
    await this.lockUnits(tx, [unitId]);
    const row = await tx.db
      .selectFrom('v_unit_balance')
      .select('credit_vnd')
      .where('unit_id', '=', unitId)
      .executeTakeFirst();
    return row ? Number(row.credit_vnd) : 0;
  }

  /**
   * FR-PAY-03: offsets the unit's Dư có against its open receivables, oldest first. Each offset is two
   * `credit_apply` lines of −X (unit_credit and receivable) without `txn_id`. Never exceeds the Dư có or a
   * balance; converges: calling again with nothing left to offset writes nothing.
   */
  async applyCredit(
    tx: TxContext,
    input: { unitId: string; buildingId: string; periodId: string; postedBy: string },
  ): Promise<CreditApplied> {
    let credit = await this.creditBalance(tx, input.unitId);
    const applied: CreditApplied['applied'] = [];
    if (credit <= 0) return { appliedVnd: 0, applied };
    for (const open of await this.outstandingOrdered(tx, input.unitId)) {
      if (credit <= 0) break;
      const x = Math.min(credit, open.balanceVnd);
      const common = {
        unit_id: input.unitId,
        building_id: input.buildingId,
        receivable_id: open.receivableId,
        entry_type: 'credit_apply' as const,
        amount_vnd: -x,
        period_id: input.periodId,
        posted_by: input.postedBy,
      };
      await tx.db
        .insertInto('ledger_entry')
        .values([
          { ...common, account: 'unit_credit' as const },
          { ...common, account: 'receivable' as const },
        ])
        .execute();
      credit -= x;
      applied.push({ receivableId: open.receivableId, amountVnd: x });
    }
    return { appliedVnd: applied.reduce((s, a) => s + a.amountVnd, 0), applied };
  }

  /**
   * FR-PAY-02/03 (seq-03): books one receipt of a unit. Pays the open receivables oldest first (the order of
   * {@link outstandingOrdered}) with
   * `allocation` lines tied to `txnId`, and turns the rest into one `credit_in` line. Together
   * −SUM(allocation) + SUM(credit_in) = amountVnd (the deferred check of `payment_txn` enforces it at COMMIT).
   * Runs under the unit money lock, in the caller's transaction.
   */
  async postPayment(
    tx: TxContext,
    input: {
      unitId: string;
      buildingId: string;
      periodId: string;
      txnId: string;
      amountVnd: number;
      postedBy: string;
    },
  ): Promise<PaymentPosted> {
    assertWholeVnd(input.amountVnd, 'amountVnd');
    const open = await this.outstandingOrdered(tx, input.unitId);
    let remaining = input.amountVnd;
    const allocations: PaymentAllocation[] = [];
    for (const o of open) {
      if (remaining <= 0) break;
      const x = Math.min(remaining, o.balanceVnd);
      allocations.push({ receivableId: o.receivableId, amountVnd: x });
      remaining -= x;
    }
    const common = {
      unit_id: input.unitId,
      building_id: input.buildingId,
      txn_id: input.txnId,
      period_id: input.periodId,
      posted_by: input.postedBy,
    };
    const lines = [
      ...allocations.map((a) => ({
        ...common,
        account: 'receivable' as const,
        receivable_id: a.receivableId,
        entry_type: 'allocation' as const,
        amount_vnd: -a.amountVnd,
      })),
      ...(remaining > 0
        ? [
            {
              ...common,
              account: 'unit_credit' as const,
              entry_type: 'credit_in' as const,
              amount_vnd: remaining,
            },
          ]
        : []),
    ];
    await tx.db.insertInto('ledger_entry').values(lines).execute();
    return { allocations, creditInVnd: remaining };
  }

  /**
   * Period lock (data-model §6 order: batch/period → units → meters). A posting into a period takes it shared, the
   * financial close (FR-PAY-18, S08-5) takes it exclusive, so nothing is posted into a period while it closes.
   */
  async lockPeriodShared(tx: TxContext, periodId: string): Promise<void> {
    await sql`SELECT pg_advisory_xact_lock_shared(hashtextextended(${`pay.period:${periodId}`}, 0))`.execute(
      tx.db,
    );
  }

  async lockPeriodExclusive(tx: TxContext, periodId: string): Promise<void> {
    await sql`SELECT pg_advisory_xact_lock(hashtextextended(${`pay.period:${periodId}`}, 0))`.execute(
      tx.db,
    );
  }

  /**
   * What a receivable charges after posted notice adjustments (FR-PAY-11), read from the ledger only (data-model
   * §5.1): its amount + every `adjustment` line on it − the `credit_in` reclassified out of those same adjustments
   * (FR-PAY-17 puts +N back on the receivable and +N into Dư có; the charge itself went down by N). Payments do not
   * count (FR-MTR-09: "không trừ tiền đã thanh toán"). Reversals of adjustment lines come with S08-3 and must be
   * added here then. A caller that decides on it holds the unit lock first (the approval does).
   */
  async netCharge(tx: TxContext, receivableId: string): Promise<number> {
    const row = await sql<{ net: string }>`
      SELECT r.amount_vnd
             + COALESCE((SELECT SUM(e.amount_vnd) FROM ledger_entry e
                          WHERE e.receivable_id = r.id AND e.account = 'receivable'
                            AND e.entry_type = 'adjustment'), 0)
             - COALESCE((SELECT SUM(c.amount_vnd) FROM ledger_entry c
                          WHERE c.account = 'unit_credit' AND c.entry_type = 'credit_in'
                            AND c.adjustment_id IN (SELECT e.adjustment_id FROM ledger_entry e
                                                     WHERE e.receivable_id = r.id AND e.entry_type = 'adjustment'
                                                       AND e.adjustment_id IS NOT NULL)), 0) AS net
        FROM receivable r
       WHERE r.id = ${receivableId}`.execute(tx.db);
    const first = row.rows[0];
    if (!first) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy khoản phải thu');
    return Number(first.net);
  }

  /** Receivables made from these notice lines (FEE knows its lines, PAY its receivables), by line id. */
  async receivablesOfLines(
    tx: TxContext,
    noticeLineIds: readonly string[],
  ): Promise<Map<string, string>> {
    if (noticeLineIds.length === 0) return new Map();
    const rows = await tx.db
      .selectFrom('receivable')
      .select(['id', 'notice_line_id'])
      .where('notice_line_id', 'in', [...noticeLineIds])
      .execute();
    return new Map(rows.map((r) => [r.notice_line_id, r.id]));
  }

  /** Balance still owed on one receivable (may be negative only inside a FR-PAY-17 posting). */
  async receivableBalance(tx: TxContext, receivableId: string): Promise<number> {
    const row = await tx.db
      .selectFrom('v_receivable_balance')
      .select('balance_vnd')
      .where('receivable_id', '=', receivableId)
      .executeTakeFirst();
    return row ? Number(row.balance_vnd) : 0;
  }

  /**
   * FR-PAY-11/14/17 (data-model §5.2): posts an approved notice adjustment. One `adjustment` line of `amountVnd`
   * (signed) on the receivable, in the booking period. When that leaves the receivable below 0 (it was already
   * paid), the negative part is reclassified in the same transaction: `adjustment` +N on the receivable (back to
   * 0) and `credit_in` +N on unit_credit, both carrying `adjustmentId` and no `txn_id`. Runs under the unit lock.
   */
  async postNoticeAdjustment(
    tx: TxContext,
    input: {
      unitId: string;
      buildingId: string;
      receivableId: string;
      periodId: string;
      adjustmentId: string;
      amountVnd: number;
      postedBy: string;
    },
  ): Promise<{ entryIds: string[]; creditInVnd: number }> {
    if (!Number.isSafeInteger(input.amountVnd) || input.amountVnd === 0) {
      throw new AppError(422, 'INVALID_AMOUNT', 'Số tiền không hợp lệ', 'amountVnd ≠ 0');
    }
    await this.lockUnits(tx, [input.unitId]);
    const common = {
      unit_id: input.unitId,
      building_id: input.buildingId,
      adjustment_id: input.adjustmentId,
      period_id: input.periodId,
      posted_by: input.postedBy,
    };
    const ids: string[] = [];
    const first = await tx.db
      .insertInto('ledger_entry')
      .values({
        ...common,
        account: 'receivable',
        receivable_id: input.receivableId,
        entry_type: 'adjustment',
        amount_vnd: input.amountVnd,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    ids.push(String(first.id));
    const balance = await this.receivableBalance(tx, input.receivableId);
    let creditInVnd = 0;
    if (balance < 0) {
      creditInVnd = -balance;
      const rows = await tx.db
        .insertInto('ledger_entry')
        .values([
          {
            ...common,
            account: 'receivable' as const,
            receivable_id: input.receivableId,
            entry_type: 'adjustment' as const,
            amount_vnd: creditInVnd,
          },
          {
            ...common,
            account: 'unit_credit' as const,
            entry_type: 'credit_in' as const,
            amount_vnd: creditInVnd,
          },
        ])
        .returning('id')
        .execute();
      ids.push(...rows.map((r) => String(r.id)));
    }
    return { entryIds: ids, creditInVnd };
  }

  /**
   * FR-PAY-12: what keeps an issued notice from being replaced, read under the unit lock. `collected` = a live
   * `allocation` (a receipt, not reversed) on one of its receivables; `adjusted` = an adjustment request on the
   * notice that is pending or approved (the notice then moves on through adjustments only). A Dư có offset
   * (`credit_apply`) is not a collection: the replacement gives it back and the new notice takes it again.
   */
  async replacementBlockers(
    tx: TxContext,
    input: { unitId: string; noticeId: string; noticeLineIds: readonly string[] },
  ): Promise<{ collected: boolean; adjusted: boolean }> {
    await this.lockUnits(tx, [input.unitId]);
    const lines = [...input.noticeLineIds];
    const row = await sql<{ collected: boolean; adjusted: boolean }>`
      SELECT EXISTS (
               SELECT 1 FROM ledger_entry e
                 JOIN receivable r ON r.id = e.receivable_id
                WHERE r.notice_line_id = ANY(${lines}::bigint[])
                  AND e.entry_type = 'allocation'
                  AND NOT EXISTS (SELECT 1 FROM ledger_entry x WHERE x.reverses_entry_id = e.id)) AS collected,
             EXISTS (
               SELECT 1 FROM adjustment a
                WHERE a.target_notice_id = ${input.noticeId}
                  AND a.status IN ('pending', 'approved')) AS adjusted`.execute(tx.db);
    const first = row.rows[0]!;
    return { collected: first.collected, adjusted: first.adjusted };
  }

  /**
   * FR-PAY-12 (data-model §5.3 "Thông báo chưa có thu"): reverses every live line of the receivables made from
   * these notice lines: each `charge`, and both legs of each `credit_apply` (the offset Dư có goes back to the unit).
   * The receivables stay (append-only) with balance 0. Refuses with 409 when any other live line is there (a
   * receipt or an adjustment: the caller checks {@link replacementBlockers} first). Runs under the unit lock, in
   * `periodId` (the notice period, still open).
   */
  async reverseNoticeReceivables(
    tx: TxContext,
    input: {
      unitId: string;
      noticeLineIds: readonly string[];
      periodId: string;
      postedBy: string;
    },
  ): Promise<{ reversedChargeVnd: number; creditReturnedVnd: number; entryIds: string[] }> {
    await this.lockUnits(tx, [input.unitId]);
    const lines = [...input.noticeLineIds];
    const live = await sql<{
      id: string;
      unit_id: string;
      building_id: string;
      account: 'receivable' | 'unit_credit';
      receivable_id: string;
      entry_type: string;
      amount_vnd: string;
    }>`
      SELECT e.id::text, e.unit_id::text, e.building_id::text, e.account, e.receivable_id::text, e.entry_type,
             e.amount_vnd::text
        FROM ledger_entry e
        JOIN receivable r ON r.id = e.receivable_id
       WHERE r.notice_line_id = ANY(${lines}::bigint[])
         AND e.entry_type <> 'reversal'
         AND NOT EXISTS (SELECT 1 FROM ledger_entry x WHERE x.reverses_entry_id = e.id)
       ORDER BY CASE e.entry_type WHEN 'credit_apply' THEN 0 ELSE 1 END, e.id`.execute(tx.db);
    if (live.rows.some((r) => r.entry_type !== 'charge' && r.entry_type !== 'credit_apply')) {
      throw new AppError(
        409,
        'NOTICE_COLLECTED',
        'Thông báo đã có thu hoặc điều chỉnh, không thay thế được; dùng điều chỉnh',
      );
    }
    if (live.rows.some((r) => r.unit_id !== input.unitId)) {
      throw new AppError(
        409,
        'RECEIVABLE_CONFLICT',
        'Khoản phải thu không thuộc căn của thông báo',
      );
    }
    let reversedChargeVnd = 0;
    let creditReturnedVnd = 0;
    const entryIds: string[] = [];
    for (const r of live.rows) {
      const inserted = await tx.db
        .insertInto('ledger_entry')
        .values({
          unit_id: r.unit_id,
          building_id: r.building_id,
          account: r.account,
          receivable_id: r.receivable_id,
          entry_type: 'reversal',
          amount_vnd: -Number(r.amount_vnd),
          reverses_entry_id: r.id,
          period_id: input.periodId,
          posted_by: input.postedBy,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      entryIds.push(String(inserted.id));
      if (r.entry_type === 'charge') reversedChargeVnd += Number(r.amount_vnd);
      if (r.entry_type === 'credit_apply' && r.account === 'unit_credit') {
        creditReturnedVnd -= Number(r.amount_vnd);
      }
    }
    return { reversedChargeVnd, creditReturnedVnd, entryIds };
  }

  /** Debt and Dư có of a unit, read under its lock. */
  async unitBalance(tx: TxContext, unitId: string): Promise<UnitBalance> {
    await this.lockUnits(tx, [unitId]);
    const row = await tx.db
      .selectFrom('v_unit_balance')
      .select(['receivable_vnd', 'credit_vnd'])
      .where('unit_id', '=', unitId)
      .executeTakeFirst();
    return {
      receivableVnd: row ? Number(row.receivable_vnd) : 0,
      creditVnd: row ? Number(row.credit_vnd) : 0,
    };
  }

  /** What a receipt booked (allocations oldest first by line id, and the Dư có part). Read only. */
  async paymentLines(tx: TxContext, txnId: string): Promise<PaymentPosted> {
    const rows = await tx.db
      .selectFrom('ledger_entry')
      .select(['entry_type', 'receivable_id', 'amount_vnd'])
      .where('txn_id', '=', txnId)
      .where('entry_type', 'in', ['allocation', 'credit_in'])
      .orderBy('id')
      .execute();
    const allocations = rows
      .filter((r) => r.entry_type === 'allocation')
      .map((r) => ({ receivableId: String(r.receivable_id), amountVnd: -Number(r.amount_vnd) }));
    const creditInVnd = rows
      .filter((r) => r.entry_type === 'credit_in')
      .reduce((s, r) => s + Number(r.amount_vnd), 0);
    return { allocations, creditInVnd };
  }
}
