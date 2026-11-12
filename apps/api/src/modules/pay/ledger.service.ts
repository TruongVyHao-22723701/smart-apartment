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

/** One `unit_credit` line of a unit, as the reversal check reads it (data-model §5.3.1). */
export interface CreditLine {
  id: string;
  entryType: string;
  amountVnd: number;
  txnId: string | null;
  reversesEntryId: string | null;
}

export interface CreditReversalCheck {
  /** `C`: live `credit_in` of the source being reversed. */
  creditInVnd: number;
  /** `P`: live sources written before the first source line. */
  priorVnd: number;
  /** `U`: live spending (credit_apply, refund, other negative lines). */
  spentVnd: number;
  /** `B`: Dư có now (every line, reversals included). */
  balanceVnd: number;
  /**
   * Which layer refuses: FIFO (`C > 0` and `U > P`), the guard (`B − C < 0`, RC-02: also when `C = 0`), or
   * `reclassified` (review S83-01): part of what the receipt paid was turned into Dư có by a FR-PAY-17 adjustment,
   * so reversing it would reopen more debt than the receivable now charges (`balance > netCharge`).
   */
  blockedBy: 'fifo' | 'guard' | 'reclassified' | null;
  consumedVnd: number;
}

/**
 * data-model §5.3.1 (AF-009, G3-RV-01, RC-02/03/06): may the source lines be reversed without touching spent Dư có?
 * Pairs origin/reversal cancel out and count nowhere; sources `N` = live `credit_in`; spending `K` = live negative
 * lines of any other type; FIFO over `N` by id (Dư có is fungible, RC-06). Then the guard `B − C ≥ 0`, applied even
 * when `C = 0` (RC-02). Pure: the caller reads the lines under the unit lock.
 */
export function assessCreditReversal(
  lines: readonly CreditLine[],
  isSource: (line: CreditLine) => boolean,
): CreditReversalCheck {
  const sorted = [...lines].sort((a, b) => byId(a.id, b.id));
  const reversed = new Set(
    sorted.filter((l) => l.entryType === 'reversal').map((l) => l.reversesEntryId as string),
  );
  let balance = 0;
  let spent = 0;
  const sources: CreditLine[] = [];
  for (const l of sorted) {
    balance += l.amountVnd;
    if (l.entryType === 'reversal' || reversed.has(l.id)) continue;
    if (l.entryType === 'credit_in' && l.amountVnd > 0) sources.push(l);
    else if (l.amountVnd < 0) spent -= l.amountVnd;
    // A positive line of another type is not a source (conservative: it can only refuse more).
  }
  const own = sources.filter(isSource);
  const credit = own.reduce((s, l) => s + l.amountVnd, 0);
  const first = own[0]?.id;
  const prior =
    first === undefined
      ? 0
      : sources.filter((l) => byId(l.id, first) < 0).reduce((s, l) => s + l.amountVnd, 0);
  let blockedBy: CreditReversalCheck['blockedBy'] = null;
  let consumed = 0;
  if (credit > 0 && spent > prior) {
    blockedBy = 'fifo';
    consumed = Math.min(credit, spent - prior);
  } else if (balance - credit < 0) {
    blockedBy = 'guard';
    consumed = Math.min(credit, credit - balance);
  }
  return {
    creditInVnd: credit,
    priorVnd: prior,
    spentVnd: spent,
    balanceVnd: balance,
    blockedBy,
    consumedVnd: consumed,
  };
}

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
      /** A receipt booked again on the right unit by a `move_payment` carries its adjustment (seq-04). */
      adjustmentId?: string;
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
      adjustment_id: input.adjustmentId ?? null,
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
   * count (FR-MTR-09: "không trừ tiền đã thanh toán"). A reversed adjustment line or reversed reclassified
   * `credit_in` counts with its reversal, i.e. not at all (review S81-02, S08-3). A caller that decides on it holds
   * the unit lock first (the approval does).
   */
  async netCharge(tx: TxContext, receivableId: string): Promise<number> {
    const row = await sql<{ net: string }>`
      WITH adj AS (
        SELECT e.id, e.amount_vnd, e.adjustment_id FROM ledger_entry e
         WHERE e.receivable_id = ${receivableId} AND e.account = 'receivable' AND e.entry_type = 'adjustment'),
      reclass AS (
        SELECT c.id, c.amount_vnd FROM ledger_entry c
         WHERE c.account = 'unit_credit' AND c.entry_type = 'credit_in'
           AND c.adjustment_id IN (SELECT adjustment_id FROM adj WHERE adjustment_id IS NOT NULL))
      SELECT r.amount_vnd
             + COALESCE((SELECT SUM(amount_vnd) FROM adj), 0)
             + COALESCE((SELECT SUM(x.amount_vnd) FROM ledger_entry x WHERE x.reverses_entry_id IN (SELECT id FROM adj)), 0)
             - COALESCE((SELECT SUM(amount_vnd) FROM reclass), 0)
             - COALESCE((SELECT SUM(y.amount_vnd) FROM ledger_entry y WHERE y.reverses_entry_id IN (SELECT id FROM reclass)), 0)
             AS net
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

  /**
   * data-model §5.3.1 for reversing receipt `txnId` booked on `unitId` (RC-01: the caller resolved the unit as
   * `COALESCE(payment_txn.unit_id, payment_assignment.unit_id)`). Takes the unit lock, then reads. Every ledger line of
   * the receipt must be on that unit and its live `credit_in`, counted without a unit filter, must equal the `C` read
   * from the unit: otherwise the ledger breaks the assumptions of the check and nothing is written (500).
   */
  async creditReversalCheck(
    tx: TxContext,
    unitId: string,
    txnId: string,
  ): Promise<CreditReversalCheck> {
    await this.lockUnits(tx, [unitId]);
    const own = await sql<{
      unit_id: string;
      account: string;
      entry_type: string;
      amount_vnd: string;
      receivable_id: string | null;
      live: boolean;
    }>`
      SELECT e.unit_id::text, e.account::text, e.entry_type::text, e.amount_vnd::text, e.receivable_id::text,
             NOT EXISTS (SELECT 1 FROM ledger_entry x WHERE x.reverses_entry_id = e.id) AS live
        FROM ledger_entry e WHERE e.txn_id = ${txnId}`.execute(tx.db);
    if (own.rows.some((r) => r.unit_id !== unitId)) {
      throw new AppError(500, 'LEDGER_INCONSISTENT', 'Bút toán của giao dịch nằm ở căn khác');
    }
    const rows = await tx.db
      .selectFrom('ledger_entry')
      .select(['id', 'entry_type', 'amount_vnd', 'txn_id', 'reverses_entry_id'])
      .where('unit_id', '=', unitId)
      .where('account', '=', 'unit_credit')
      .orderBy('id')
      .execute();
    const check = assessCreditReversal(
      rows.map((r) => ({
        id: String(r.id),
        entryType: r.entry_type,
        amountVnd: Number(r.amount_vnd),
        txnId: r.txn_id === null ? null : String(r.txn_id),
        reversesEntryId: r.reverses_entry_id === null ? null : String(r.reverses_entry_id),
      })),
      (l) => l.txnId === txnId,
    );
    const anyUnit = own.rows
      .filter((r) => r.account === 'unit_credit' && r.entry_type === 'credit_in' && r.live)
      .reduce((s, r) => s + Number(r.amount_vnd), 0);
    if (anyUnit !== check.creditInVnd) {
      throw new AppError(500, 'LEDGER_INCONSISTENT', 'Dư có của giao dịch không khớp sổ cái căn');
    }
    if (check.blockedBy !== null) return check;
    // Review S83-01: reopening an allocation must leave each receivable at most at its net charge; above it, the
    // paid part already became Dư có (FR-PAY-17) and would be counted twice. Refused, handled by hand (D-081).
    const reopened = new Map<string, number>();
    for (const r of own.rows) {
      if (
        r.account === 'receivable' &&
        r.entry_type === 'allocation' &&
        r.live &&
        r.receivable_id
      ) {
        reopened.set(r.receivable_id, (reopened.get(r.receivable_id) ?? 0) - Number(r.amount_vnd));
      }
    }
    let excess = 0;
    for (const [receivableId, amount] of reopened) {
      const after = (await this.receivableBalance(tx, receivableId)) + amount;
      excess += Math.max(0, after - (await this.netCharge(tx, receivableId)));
    }
    return excess > 0 ? { ...check, blockedBy: 'reclassified', consumedVnd: excess } : check;
  }

  /**
   * FR-PAY-15 / data-model §5.3: one `reversal` line per live line of receipt `txnId` (its allocations and its
   * `credit_in`), each the exact opposite of its origin (`reverses_entry_id`, UNIQUE: a line is reversed once), tied
   * to the reversal transaction and the adjustment, in the booking period. Runs under the unit lock; the caller ran
   * {@link creditReversalCheck} first. Reversing an allocation reopens the debt it paid; nothing is re-offset here.
   */
  async reversePaymentLines(
    tx: TxContext,
    input: {
      unitId: string;
      txnId: string;
      reversalTxnId: string;
      adjustmentId: string;
      periodId: string;
      postedBy: string;
    },
  ): Promise<{ entryIds: string[]; reopenedVnd: number; creditOutVnd: number }> {
    await this.lockUnits(tx, [input.unitId]);
    const live = await sql<{
      id: string;
      unit_id: string;
      building_id: string;
      account: 'receivable' | 'unit_credit';
      receivable_id: string | null;
      entry_type: string;
      amount_vnd: string;
    }>`
      SELECT e.id::text, e.unit_id::text, e.building_id::text, e.account, e.receivable_id::text, e.entry_type::text,
             e.amount_vnd::text
        FROM ledger_entry e
       WHERE e.txn_id = ${input.txnId}
         AND e.entry_type <> 'reversal'
         AND NOT EXISTS (SELECT 1 FROM ledger_entry x WHERE x.reverses_entry_id = e.id)
       ORDER BY e.id`.execute(tx.db);
    const entryIds: string[] = [];
    let reopenedVnd = 0;
    let creditOutVnd = 0;
    for (const r of live.rows) {
      if (r.unit_id !== input.unitId) {
        throw new AppError(500, 'LEDGER_INCONSISTENT', 'Bút toán của giao dịch nằm ở căn khác');
      }
      const inserted = await tx.db
        .insertInto('ledger_entry')
        .values({
          unit_id: r.unit_id,
          building_id: r.building_id,
          account: r.account,
          receivable_id: r.receivable_id,
          entry_type: 'reversal',
          amount_vnd: -Number(r.amount_vnd),
          txn_id: input.reversalTxnId,
          adjustment_id: input.adjustmentId,
          reverses_entry_id: r.id,
          period_id: input.periodId,
          posted_by: input.postedBy,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      entryIds.push(String(inserted.id));
      if (r.account === 'receivable') reopenedVnd -= Number(r.amount_vnd);
      else creditOutVnd += Number(r.amount_vnd);
    }
    return { entryIds, reopenedVnd, creditOutVnd };
  }

  /**
   * AF-010 (data-model §5.3.2): pays `amountVnd` of the unit's Dư có back. Re-reads the Dư có under the unit lock;
   * more than it ⇒ 409 `REFUND_EXCEEDS_CREDIT`. One `refund` line (−amount on unit_credit) tied to the refund
   * transaction and the adjustment; no receivable changes.
   */
  async postRefund(
    tx: TxContext,
    input: {
      unitId: string;
      buildingId: string;
      txnId: string;
      adjustmentId: string;
      periodId: string;
      amountVnd: number;
      postedBy: string;
    },
  ): Promise<{ entryId: string; creditVnd: number }> {
    assertWholeVnd(input.amountVnd, 'amountVnd');
    const credit = await this.creditBalance(tx, input.unitId);
    if (input.amountVnd > credit) {
      throw new AppError(409, 'REFUND_EXCEEDS_CREDIT', 'Số hoàn vượt Dư có hiện tại của căn');
    }
    const row = await tx.db
      .insertInto('ledger_entry')
      .values({
        unit_id: input.unitId,
        building_id: input.buildingId,
        account: 'unit_credit',
        entry_type: 'refund',
        amount_vnd: -input.amountVnd,
        txn_id: input.txnId,
        adjustment_id: input.adjustmentId,
        period_id: input.periodId,
        posted_by: input.postedBy,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    return { entryId: String(row.id), creditVnd: credit - input.amountVnd };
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
