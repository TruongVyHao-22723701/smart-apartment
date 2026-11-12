import { describe, expect, it } from 'vitest';
import { type CreditLine, assessCreditReversal } from '../../src/modules/pay/ledger.service';

// data-model §5.3.1: the 13 hand-computed cases (and X1/X2 of review opus-g3-rv-01-recheck) on the pure rule. The
// same cases run against PostgreSQL through the API in reversal.test.ts.
const T = 'T';
const line = (
  id: number,
  entryType: string,
  amountVnd: number,
  txnId: string | null = null,
  reverses: number | null = null,
): CreditLine => ({
  id: String(id),
  entryType,
  amountVnd,
  txnId,
  reversesEntryId: reverses === null ? null : String(reverses),
});
const ofT = (l: CreditLine) => l.txnId === T;
const check = (lines: CreditLine[], src: (l: CreditLine) => boolean = ofT) =>
  assessCreditReversal(lines, src);

describe('assessCreditReversal (data-model §5.3.1)', () => {
  it('ca 1: credit_in of T fully spent ⇒ FIFO refuses, consumed 20.000', () => {
    const r = check([line(1, 'credit_in', 20_000, T), line(2, 'credit_apply', -20_000)]);
    expect(r).toMatchObject({ creditInVnd: 20_000, priorVnd: 0, spentVnd: 20_000 });
    expect(r).toMatchObject({ blockedBy: 'fifo', consumedVnd: 20_000 });
  });
  it('ca 2: partly spent ⇒ refuses', () => {
    expect(
      check([line(1, 'credit_in', 20_000, T), line(2, 'credit_apply', -10_000)]),
    ).toMatchObject({ blockedBy: 'fifo', consumedVnd: 10_000 });
  });
  it('ca 3: untouched ⇒ allowed, B 20.000 → 0', () => {
    const r = check([line(1, 'credit_in', 20_000, T)]);
    expect(r).toMatchObject({ blockedBy: null, balanceVnd: 20_000, creditInVnd: 20_000 });
  });
  it('ca 4: T has no credit_in, other Dư có spent ⇒ allowed (C = 0)', () => {
    const r = check([line(1, 'credit_in', 30_000, 'X'), line(2, 'credit_apply', -30_000)]);
    expect(r).toMatchObject({ creditInVnd: 0, blockedBy: null });
  });
  it('ca 5: older source covers the spending ⇒ allowed, B 25.000 → 5.000', () => {
    const r = check([
      line(1, 'credit_in', 30_000, 'A'),
      line(2, 'credit_in', 20_000, T),
      line(3, 'credit_apply', -25_000),
    ]);
    expect(r).toMatchObject({ priorVnd: 30_000, spentVnd: 25_000, blockedBy: null });
    expect(r.balanceVnd - r.creditInVnd).toBe(5_000);
  });
  it('ca 8 (G3-RV-01): a reversed source is no source ⇒ refuses on both layers', () => {
    const lines = [
      line(1, 'credit_in', 100_000, 'X'),
      line(2, 'reversal', -100_000, 'RX', 1),
      line(3, 'credit_in', 30_000, T),
      line(4, 'credit_apply', -20_000),
    ];
    const r = check(lines);
    expect(r).toMatchObject({
      priorVnd: 0,
      spentVnd: 20_000,
      blockedBy: 'fifo',
      consumedVnd: 20_000,
    });
    expect(r.balanceVnd - r.creditInVnd).toBe(-20_000);
  });
  it('ca 9: reverse an old source, then B is refused and D is allowed', () => {
    const lines = [
      line(1, 'credit_in', 50_000, 'A'),
      line(2, 'reversal', -50_000, 'RA', 1),
      line(3, 'credit_in', 40_000, 'B'),
      line(4, 'credit_apply', -10_000),
      line(5, 'credit_in', 25_000, 'D'),
    ];
    expect(check(lines, (l) => l.txnId === 'B')).toMatchObject({ blockedBy: 'fifo' });
    const d = check(lines, (l) => l.txnId === 'D');
    expect(d).toMatchObject({ priorVnd: 40_000, spentVnd: 10_000, blockedBy: null });
    expect(d.balanceVnd - d.creditInVnd).toBe(30_000);
  });
  it('ca 10: a reversed spending line is no spending ⇒ allowed', () => {
    const r = check([
      line(1, 'credit_in', 20_000, T),
      line(2, 'credit_apply', -20_000),
      line(3, 'reversal', 20_000, null, 2),
    ]);
    expect(r).toMatchObject({ spentVnd: 0, blockedBy: null, balanceVnd: 20_000 });
  });
  it('ca 11: a refund spends ⇒ refuses', () => {
    expect(check([line(1, 'credit_in', 50_000, T), line(2, 'refund', -10_000, 'H')])).toMatchObject(
      {
        blockedBy: 'fifo',
        consumedVnd: 10_000,
      },
    );
  });
  it('ca 12: a FR-PAY-17 reclassification is a source ⇒ allowed, B 30.000 → 0', () => {
    const r = check([
      line(1, 'credit_in', 20_000),
      line(2, 'credit_in', 30_000, T),
      line(3, 'credit_apply', -20_000),
    ]);
    expect(r).toMatchObject({ priorVnd: 20_000, spentVnd: 20_000, blockedBy: null });
    expect(r.balanceVnd - r.creditInVnd).toBe(0);
  });
  it('ca 13: a reversal that does not mirror its origin ⇒ the guard refuses', () => {
    const r = check([
      line(1, 'credit_in', 30_000, 'A'),
      line(2, 'reversal', -40_000, 'RA', 1),
      line(3, 'credit_in', 20_000, T),
    ]);
    expect(r).toMatchObject({
      spentVnd: 0,
      balanceVnd: 10_000,
      blockedBy: 'guard',
      consumedVnd: 10_000,
    });
  });
  it('RC-02 (X2): C = 0 on a broken ledger (B < 0) ⇒ the guard still refuses', () => {
    const r = check([line(1, 'credit_in', 10_000, 'A'), line(2, 'reversal', -20_000, 'RA', 1)]);
    expect(r).toMatchObject({ creditInVnd: 0, balanceVnd: -10_000, blockedBy: 'guard' });
  });
  it('RC-06 (X1): Dư có is fungible after a spending line is reversed', () => {
    const r = check([
      line(1, 'credit_in', 10_000, 'A'),
      line(2, 'credit_apply', -10_000),
      line(3, 'credit_in', 10_000, T),
      line(4, 'credit_apply', -10_000),
      line(5, 'reversal', 10_000, null, 2),
    ]);
    expect(r).toMatchObject({ priorVnd: 10_000, spentVnd: 10_000, blockedBy: null });
    expect(r.balanceVnd - r.creditInVnd).toBe(0);
  });
  it('orders by numeric id, not text (id 9 before id 10)', () => {
    const r = check([
      line(10, 'credit_in', 20_000, T),
      line(9, 'credit_in', 20_000, 'A'),
      line(11, 'credit_apply', -20_000),
    ]);
    expect(r).toMatchObject({ priorVnd: 20_000, blockedBy: null });
  });
});
