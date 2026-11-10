import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { type Actor, PolicyEnforcer } from '../../auth';
import {
  ApprovalPort,
  AuditService,
  IdempotencyService,
  TxRunner,
  type TxContext,
  normalizeEndpoint,
  requestHash,
} from '../../platform';
import { ConfigReader } from '../cfg';
import {
  BillingPeriodReader,
  CORRECTION_SUBJECT,
  type CorrectionImpact,
  ReadingCorrections,
} from '../mtr';
import { CorrectionPosting, LedgerService } from '../pay';
import { FeeCalculator } from './fee.calculator';
import { type RequestInfo, ID, badField, conflict, notFound } from './fee.common';
import type { CorrectionApprovalDto, CorrectionPeriodResultDto } from './fee.dto';

/** Built from the subject (deps:check reads a quoted `<table>.<x>` literal as a table access). */
export const APPROVE_ACTION = `${CORRECTION_SUBJECT}.approve`;
const NOT_ISSUED = ['draft', 'pending_review', 'pending_bqt', 'approved'];

const byId = (a: string, b: string): number =>
  BigInt(a) < BigInt(b) ? -1 : BigInt(a) > BigInt(b) ? 1 : 0;

const rolesIn = (actor: Actor, buildingId: string): string[] => [
  ...new Set(
    actor.assignments
      .filter((a) => a.scope === 'global' || a.buildingId === buildingId)
      .map((a) => a.role as string),
  ),
];

/**
 * Approval of a meter-reading correction (FR-MTR-07, FR-MTR-09; api §8.4; seq-05), orchestrated by FEE (data-model
 * §6A mechanism A): FEE takes the locks, MTR applies the correction, FEE prices each affected period again and PAY
 * books the differences, all in one transaction.
 *
 * Lock order (data-model §6): booking periods (shared, ascending) → the unit's money lock → the meter row. Under the
 * locks, per affected period k of the unit (the period of the corrected reading and of its successor):
 *  - a notice of (unit, k) still in draft/review/approval ⇒ 409 `NOTICE_IN_PROGRESS` (its water line was priced
 *    from the old value; wait for its issue, or redo the draft, then approve);
 *  - no notice ⇒ nothing is recorded yet; the draft will read the corrected consumption (`not_issued`);
 *  - an issued notice ⇒ Δ = correct amount (effective consumption, tiers and rounding at k's cutoff, CR-001 §5) −
 *    the net charge recorded on its water receivables (ledger, prior adjustments included; payments do not count);
 *    Δ ≠ 0 is booked by PAY as an approved adjustment on the water receivable, in the earliest open period.
 * The consumption of a reading is attributed to the reading's period, as at issue time (no by_days split, see PR).
 */
@Injectable()
export class CorrectionApprovalService {
  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
    private readonly approvals: ApprovalPort,
    private readonly corrections: ReadingCorrections,
    private readonly periods: BillingPeriodReader,
    private readonly calculator: FeeCalculator,
    private readonly config: ConfigReader,
    private readonly ledger: LedgerService,
    private readonly posting: CorrectionPosting,
  ) {}

  async approve(actor: Actor, id: string, req: RequestInfo): Promise<CorrectionApprovalDto> {
    if (req.idempotencyKey === undefined) throw badField('Idempotency-Key', 'required');
    const ref = await this.enforcer.authorizeObject(
      actor,
      APPROVE_ACTION,
      async () => {
        if (!ID.test(id)) return undefined;
        const c = await this.tx.run((tx) => this.corrections.find(tx, id));
        return c ? { type: CORRECTION_SUBJECT, id: c.id, buildingId: c.buildingId } : undefined;
      },
      req.requestId,
    );
    const buildingId = ref.buildingId as string;
    const key = req.idempotencyKey;
    return this.tx.run(async (tx) => {
      const claim = await this.idempotency.claim(tx, {
        key,
        userId: actor.userId,
        endpoint: normalizeEndpoint(req.method, req.url),
        requestHash: requestHash({ id, decision: 'approved' }),
      });
      if (claim.kind === 'replay') return claim.body as CorrectionApprovalDto;
      const before = await this.corrections.find(tx, id);
      if (!before) throw notFound();
      if (before.status !== 'pending') {
        throw conflict('NOT_PENDING', 'Đính chính không còn chờ duyệt');
      }
      const planned = await this.corrections.impact(tx, id);

      // (1) booking periods, shared, ascending; (2) the unit; (3) the meter.
      const booking = new Map<string, string>();
      if (before.unitId !== null) {
        for (const imp of planned) {
          booking.set(imp.periodId, (await this.posting.bookingPeriod(tx, imp.periodId)).id);
        }
      }
      const bookingIds = [...new Set(booking.values())].sort(byId);
      for (const p of bookingIds) await this.ledger.lockPeriodShared(tx, p);
      for (const p of bookingIds) await this.posting.assertOpen(tx, p);
      if (before.unitId !== null) await this.ledger.lockUnits(tx, [before.unitId]);
      await this.corrections.lockMeter(tx, before.meterId);
      // The correction row before the approval step, as the reject does (one order, no ABBA deadlock: S84-01).
      const locked = await this.corrections.find(tx, id, true);
      if (!locked || locked.status !== 'pending') {
        throw conflict('NOT_PENDING', 'Đính chính không còn chờ duyệt');
      }
      // A new successor reading may have appeared before the meter lock: the plan must still cover it.
      const impact = await this.corrections.impact(tx, id);
      if (impact.some((i) => !planned.some((p) => p.periodId === i.periodId))) {
        throw conflict('CORRECTION_CHANGED', 'Chỉ số vừa thay đổi, thử duyệt lại');
      }
      if (before.unitId !== null && impact.some((i) => i.spansPeriods)) {
        // Plan §6 S08 (SR-13 fallback): only the one-period stretch is re-priced automatically (S84-04).
        throw conflict(
          'MANUAL_REQUIRED',
          'Đoạn tiêu thụ trải qua kỳ thiếu chỉ số chốt, cần xử lý tay',
        );
      }

      const pending = (
        await this.approvals.listForSubject(tx, { subjectType: CORRECTION_SUBJECT, subjectId: id })
      ).find((a) => a.status === 'pending');
      if (!pending) throw conflict('NOT_PENDING', 'Đính chính không còn chờ duyệt');
      const decided = await this.approvals.decide(tx, {
        approvalId: pending.id,
        decision: 'approved',
        actor: { userId: actor.userId, roles: rolesIn(actor, buildingId) },
      });
      const correction = await this.corrections.markApproved(tx, id);

      const periods: CorrectionPeriodResultDto[] = [];
      if (correction.unitId !== null) {
        const ordered = await this.byCutoff(tx, impact);
        for (const { imp, cutoff } of ordered) {
          periods.push(
            await this.settlePeriod(tx, {
              unitId: correction.unitId,
              buildingId,
              periodId: imp.periodId,
              cutoff,
              bookingPeriodId: booking.get(imp.periodId) as string,
              correctionId: id,
              reason: `Đính chính chỉ số #${id}: ${correction.reason}`,
              evidenceFileId: correction.evidenceFileId,
              requestedBy: correction.requestedBy,
              approvedBy: actor.userId,
            }),
          );
        }
      }
      const dto: CorrectionApprovalDto = {
        id,
        status: 'approved',
        reading_id: correction.readingId,
        corrected_value_m3_x1000: correction.correctedValueX1000,
        periods,
      };
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: APPROVE_ACTION,
        objectType: CORRECTION_SUBJECT,
        objectId: id,
        buildingId,
        after: {
          separation_waived: decided.separationWaived,
          original_value_m3_x1000: correction.originalValueX1000,
          corrected_value_m3_x1000: correction.correctedValueX1000,
          periods,
        },
        correlationId: req.requestId,
      });
      await this.idempotency.complete(tx, key, 200, dto);
      return dto;
    });
  }

  private async byCutoff(tx: TxContext, impact: CorrectionImpact[]) {
    const out: { imp: CorrectionImpact; cutoff: string }[] = [];
    for (const imp of impact) {
      const p = await this.periods.get(tx, imp.periodId);
      if (!p) throw notFound();
      out.push({ imp, cutoff: p.cutoffDate });
    }
    return out.sort((a, b) => a.cutoff.localeCompare(b.cutoff));
  }

  /** One origin period k of the unit, under the locks (see the class comment). */
  private async settlePeriod(
    tx: TxContext,
    input: {
      unitId: string;
      buildingId: string;
      periodId: string;
      cutoff: string;
      bookingPeriodId: string;
      correctionId: string;
      reason: string;
      evidenceFileId: string;
      requestedBy: string;
      approvedBy: string;
    },
  ): Promise<CorrectionPeriodResultDto> {
    const notices = await tx.db
      .selectFrom('fee_notice')
      .select(['id', 'status'])
      .where('unit_id', '=', input.unitId)
      .where('period_id', '=', input.periodId)
      .where('status', 'in', [...NOT_ISSUED, 'issued'])
      .execute();
    if (notices.some((n) => NOT_ISSUED.includes(n.status))) {
      throw conflict(
        'NOTICE_IN_PROGRESS',
        'Thông báo phí của kỳ bị ảnh hưởng đang lập/duyệt; phát hành hoặc lập lại nháp rồi duyệt đính chính',
      );
    }
    const issued = notices.find((n) => n.status === 'issued');
    const base = { period_id: input.periodId };
    if (!issued) {
      return { ...base, outcome: 'not_issued', delta_vnd: 0 };
    }
    // A pending adjustment of the same notice may fix the same error: settle it first (S84-02, no double change).
    await this.posting.assertNoPendingAdjustment(tx, issued.id);
    const water = await this.calculator.water(tx, {
      unitId: input.unitId,
      buildingId: input.buildingId,
      periodId: input.periodId,
      cutoff: input.cutoff,
    });
    if (water.state !== 'ok') {
      throw conflict('MANUAL_REQUIRED', 'Không tính lại được tiền nước của kỳ, cần xử lý tay');
    }
    const waterType = (await this.config.feeTypes(tx, {})).find((t) => t.code === 'water');
    const lines = waterType
      ? await tx.db
          .selectFrom('fee_notice_line')
          .select(['id', sql<boolean>`coalesce(basis ->> 'manual', 'false') = 'true'`.as('manual')])
          .where('notice_id', '=', issued.id)
          .where('fee_type_id', '=', waterType.id)
          .orderBy('id')
          .execute()
      : [];
    const receivables = await this.ledger.receivablesOfLines(
      tx,
      lines.map((l) => l.id),
    );
    let recorded = 0;
    for (const r of receivables.values()) recorded += await this.ledger.netCharge(tx, r);
    const delta = water.amountVnd - recorded;
    const result = {
      ...base,
      notice_id: issued.id,
      correct_amount_vnd: water.amountVnd,
      recorded_vnd: recorded,
      delta_vnd: delta,
    };
    if (delta === 0) return { ...result, outcome: 'no_difference' };
    const target = lines.find((l) => !l.manual) ?? lines[0];
    const receivableId = target ? receivables.get(target.id) : undefined;
    if (!receivableId) {
      // The notice priced no water (0 m³): there is no receivable to adjust (INV-6 forbids a new line).
      throw conflict(
        'MANUAL_REQUIRED',
        'Thông báo gốc không có dòng tiền nước để điều chỉnh, cần xử lý tay',
      );
    }
    const posted = await this.posting.post(tx, {
      correctionId: input.correctionId,
      unitId: input.unitId,
      buildingId: input.buildingId,
      noticeId: issued.id,
      receivableId,
      originPeriodId: input.periodId,
      bookingPeriodId: input.bookingPeriodId,
      amountVnd: delta,
      reason: input.reason,
      evidenceFileId: input.evidenceFileId,
      requestedBy: input.requestedBy,
      approvedBy: input.approvedBy,
    });
    return {
      ...result,
      outcome: 'posted',
      adjustment_id: posted.adjustmentId,
      booking_period_id: input.bookingPeriodId,
      credit_in_vnd: posted.creditInVnd,
      ledger_entry_ids: posted.entryIds,
    };
  }
}
