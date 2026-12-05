import { Injectable, type OnModuleInit } from '@nestjs/common';
import {
  AuditService,
  Clock,
  JobFailedError,
  JobQueuePort,
  JobWorker,
  type ClaimedJob,
  type JobResult,
  type TxContext,
} from '../../platform';
import { ConfigReader } from '../cfg';
import { BillingPeriodReader } from '../mtr';
import { KIND_FEE, NotificationPort, noticeScope } from '../ntf';
import { LedgerService } from '../pay';
import {
  DUE_DAYS_KEY,
  JOB_ISSUE,
  JOB_ISSUE_CHUNK,
  JOB_ISSUE_DONE,
  MISSING_READING_POLICY_KEY,
  addDays,
  dateText,
  type MissingReadingPolicy,
} from './fee.common';

/** Seconds before the finalizer looks again: 5 s, doubling, at most 60 s (review M1). */
export const doneBackoffMs = (n: number): number => Math.min(5_000 * 2 ** Math.min(n, 10), 60_000);

/**
 * Notices per child job: FEE_ISSUE_CHUNK (1-500). A chunk holds its unit locks for the whole transaction, so the
 * default is small: at 50 the bench saw payments wait past the 2 s pool timeout (review RV-02, PROPOSAL).
 */
const DEFAULT_ISSUE_CHUNK = 10;
export const issueChunkSize = (): number => {
  const n = Number(process.env.FEE_ISSUE_CHUNK);
  return Number.isInteger(n) && n >= 1 && n <= 500 ? n : DEFAULT_ISSUE_CHUNK;
};

export const issueChunkKey = (parentId: string, k: number) => `fee.issue_chunk:${parentId}:${k}`;
export const issueDoneKey = (parentId: string, n: number) => `fee.issue_done:${parentId}:${n}`;

/** A notice that has just become `issued` and still has to be posted. */
interface IssuedNotice {
  id: string;
  unit_id: string;
  building_id: string;
  period_id: string;
  total_vnd: string | number;
  due_date: string;
}

interface Posted {
  receivables: number;
  creditAppliedVnd: number;
}

interface BatchState {
  id: string;
  period_id: string;
  building_id: string;
  version: number;
  status: string;
  issue_state: string;
  issue_job_id: string | null;
}

/**
 * Issue of an approved batch (FR-FEE-08…10, SEQ-F1, review of 06/11/2026): the parent splits the pending
 * notices into chunks of ~50; each child issues its chunk in ONE transaction: unit locks first (ascending),
 * then a guarded status update (the compare-and-set decides which notices are ours), then receivables,
 * Dư có offset and the resident notice, only for the notices that update returned. A finalizer, enqueued
 * by the issue endpoint (not by the parent), decides from the data whether the batch is `issued`.
 */
@Injectable()
export class IssueJobs implements OnModuleInit {
  constructor(
    private readonly worker: JobWorker,
    private readonly queue: JobQueuePort,
    private readonly ledger: LedgerService,
    private readonly notifications: NotificationPort,
    private readonly periods: BillingPeriodReader,
    private readonly config: ConfigReader,
    private readonly audit: AuditService,
    private readonly clock: Clock,
  ) {}

  onModuleInit(): void {
    this.worker.register(JOB_ISSUE, (tx, job) => this.parent(tx, job));
    this.worker.register(JOB_ISSUE_CHUNK, (tx, job) => this.chunk(tx, job));
    this.worker.register(JOB_ISSUE_DONE, (tx, job) => this.finalize(tx, job));
  }

  /** The batch if this run is still the current one; `share` takes the batch lock shared (children). */
  private async current(
    tx: TxContext,
    job: ClaimedJob,
    opts: { share?: boolean; update?: boolean; parentId?: string },
  ): Promise<BatchState | null> {
    let q = tx.db
      .selectFrom('fee_batch')
      .select([
        'id',
        'period_id',
        'building_id',
        'version',
        'status',
        'issue_state',
        'issue_job_id',
      ])
      .where('id', '=', String(job.payload.batch_id));
    if (opts.share) q = q.forShare();
    if (opts.update) q = q.forUpdate();
    const batch = (await q.executeTakeFirst()) as BatchState | undefined;
    if (!batch) throw new JobFailedError('batch not found');
    const parentId = opts.parentId ?? job.id;
    if (
      batch.version !== Number(job.payload.version) ||
      batch.issue_state !== 'issuing' ||
      batch.issue_job_id !== parentId ||
      batch.status !== 'approved'
    ) {
      return null;
    }
    return batch;
  }

  async policy(tx: TxContext, cutoff: string, buildingId: string): Promise<MissingReadingPolicy> {
    const v = (await this.config.find(tx, MISSING_READING_POLICY_KEY, cutoff, buildingId))?.text;
    return v === 'hold' ? 'hold' : 'issue_rest';
  }

  async parent(tx: TxContext, job: ClaimedJob): Promise<JobResult> {
    const batch = await this.current(tx, job, {});
    if (!batch) return { stale: 1 };
    const ids = (
      await tx.db
        .selectFrom('fee_notice')
        .select('id')
        .where('batch_id', '=', batch.id)
        .where('status', 'in', ['pending_review', 'pending_bqt'])
        .orderBy('id')
        .execute()
    ).map((r) => r.id);
    let chunks = 0;
    const size = issueChunkSize();
    for (let i = 0; i < ids.length; i += size) {
      await this.queue.enqueue(tx, {
        kind: JOB_ISSUE_CHUNK,
        payload: {
          batch_id: batch.id,
          version: batch.version,
          chunk: chunks,
          parent_id: job.id,
          notice_ids: ids.slice(i, i + size),
          requested_by: String(job.payload.requested_by),
        },
        dedupeKey: issueChunkKey(job.id, chunks),
        parentJobId: job.id,
      });
      chunks += 1;
    }
    return { chunks };
  }

  async chunk(tx: TxContext, job: ClaimedJob): Promise<JobResult> {
    // Batch first (shared: cancel takes it exclusive), then the period, then units ascending, then rows.
    const batch = await this.current(tx, job, {
      share: true,
      parentId: String(job.payload.parent_id),
    });
    if (!batch) return { stale: 1 };
    // Then the period shared (FR-PAY-18: the close takes it exclusive), so it cannot close while we post into it.
    await this.ledger.lockPeriodShared(tx, batch.period_id);
    const period = await this.periods.get(tx, batch.period_id);
    if (!period) throw new JobFailedError('period not found');
    if (period.financialClosed) throw new JobFailedError('PERIOD_CLOSED');
    const requestedBy = String(job.payload.requested_by);
    const noticeIds = (job.payload.notice_ids as readonly (string | number)[]).map(String);

    // Unlocked read only to learn which units to lock; the guarded update below is the truth.
    const peek = await tx.db
      .selectFrom('fee_notice')
      .select(['id', 'unit_id', 'building_id', 'period_id', 'batch_id'])
      .where('id', 'in', noticeIds)
      .execute();
    for (const n of peek) {
      if (
        String(n.batch_id) !== batch.id ||
        n.building_id !== batch.building_id ||
        n.period_id !== batch.period_id
      ) {
        throw new JobFailedError('NOTICE_BATCH_MISMATCH'); // never skip silently
      }
    }
    await this.ledger.lockUnits(
      tx,
      peek.map((n) => n.unit_id),
    );

    const policy = await this.policy(tx, period.cutoffDate, batch.building_id);
    const now = this.clock.now();
    let claim = tx.db
      .updateTable('fee_notice')
      .set({ status: 'issued', issued_at: now, issued_by: requestedBy })
      .where('id', 'in', noticeIds)
      .where('batch_id', '=', batch.id)
      .where('status', 'in', ['pending_review', 'pending_bqt']);
    if (policy === 'hold') claim = claim.where('missing_reading', '=', false);
    const issued = await claim
      .returning([
        'id',
        'unit_id',
        'building_id',
        'period_id',
        'total_vnd',
        dateText('due_date').as('due_date'),
      ])
      .execute();

    const result = { issued: 0, receivables: 0, credit_applied_vnd: 0, announced: 0, held: 0 };
    result.held = policy === 'hold' ? peek.length - issued.length : 0;
    for (const notice of issued) {
      const posted = await this.post(
        tx,
        { ...notice, due_date: String(notice.due_date) },
        period.code,
        requestedBy,
      );
      result.receivables += posted.receivables;
      result.credit_applied_vnd += posted.creditAppliedVnd;
      result.announced += 1;
      result.issued += 1;
    }
    await this.audit.record(tx, {
      actorUserId: requestedBy,
      action: 'fee_batch.issue_chunk',
      objectType: 'fee_batch',
      objectId: batch.id,
      buildingId: batch.building_id,
      after: { chunk: Number(job.payload.chunk), ...result },
    });
    return result;
  }

  /** Money side of one issued notice: receivables, Dư có offset, resident notice. Caller holds the period and unit locks. */
  private async post(
    tx: TxContext,
    notice: IssuedNotice,
    periodCode: string,
    by: string,
  ): Promise<Posted> {
    const lines = await tx.db
      .selectFrom('fee_notice_line')
      .select(['id', 'fee_type_id', 'amount_vnd'])
      .where('notice_id', '=', notice.id)
      .orderBy('id')
      .execute();
    let receivables = 0;
    for (const line of lines) {
      const posted = await this.ledger.postReceivable(tx, {
        unitId: notice.unit_id,
        buildingId: notice.building_id,
        periodId: notice.period_id,
        feeTypeId: line.fee_type_id,
        noticeLineId: line.id,
        amountVnd: Number(line.amount_vnd),
        dueDate: notice.due_date,
        postedBy: by,
      });
      if (posted.created) receivables += 1;
    }
    const credit = await this.ledger.applyCredit(tx, {
      unitId: notice.unit_id,
      buildingId: notice.building_id,
      periodId: notice.period_id,
      postedBy: by,
    });
    await this.notifications.announce(tx, {
      kind: KIND_FEE,
      scope: noticeScope.unit(notice.unit_id),
      title: `Thông báo phí kỳ ${periodCode}`,
      body: `Tổng số tiền ${Number(notice.total_vnd).toLocaleString('vi-VN')} đồng, hạn thanh toán ${notice.due_date}. Đây không phải hóa đơn thuế.`,
      createdBy: by,
      feeNoticeId: notice.id,
    });
    return { receivables, creditAppliedVnd: credit.appliedVnd };
  }

  /**
   * L-14 (FR-FEE-09, EX-301): issues the one notice that policy `hold` left behind in an `issued` batch, or returns
   * null when the notice is not such a notice. Lines and amounts stay as approved with the batch (no water for the
   * missing period, BR-206). The due date is the later of the approved one and today + `fee.due_days` (the version in
   * force at the period's cutoff, as the draft used), so a late release is never born overdue.
   * Caller holds the period (shared), unit and notice locks and has checked that the period is open.
   */
  async releaseHeld(
    tx: TxContext,
    noticeId: string,
    by: string,
  ): Promise<(Posted & { dueDate: string; approvedDueDate: string | null }) | null> {
    const notice = await tx.db
      .selectFrom('fee_notice as n')
      .innerJoin('fee_batch as b', 'b.id', 'n.batch_id')
      .select([
        'n.id',
        'n.unit_id',
        'n.building_id',
        'n.period_id',
        'n.total_vnd',
        'n.status',
        'n.missing_reading',
        dateText('n.due_date').as('due_date'),
        'b.status as batch_status',
      ])
      .where('n.id', '=', noticeId)
      .executeTakeFirst();
    if (
      !notice ||
      notice.batch_status !== 'issued' ||
      !notice.missing_reading ||
      (notice.status !== 'pending_review' && notice.status !== 'pending_bqt')
    ) {
      return null;
    }
    const period = await this.periods.get(tx, notice.period_id);
    if (!period) return null;
    const days = await this.config.int(tx, DUE_DAYS_KEY, period.cutoffDate, notice.building_id);
    const approvedDueDate = notice.due_date === null ? null : String(notice.due_date);
    const fromToday = addDays(this.clock.today(), days);
    const dueDate =
      approvedDueDate !== null && approvedDueDate > fromToday ? approvedDueDate : fromToday;
    await tx.db
      .updateTable('fee_notice')
      .set({ status: 'issued', issued_at: this.clock.now(), issued_by: by, due_date: dueDate })
      .where('id', '=', notice.id)
      .execute();
    const posted = await this.post(tx, { ...notice, due_date: dueDate }, period.code, by);
    return { ...posted, dueDate, approvedDueDate };
  }

  async finalize(tx: TxContext, job: ClaimedJob): Promise<JobResult> {
    const parentId = String(job.payload.parent_id);
    const batch = await this.current(tx, job, { update: true, parentId });
    if (!batch) return { stale: 1 };
    const status = await this.queue.getStatus(tx, parentId);
    if (status && (status.status === 'queued' || status.status === 'running')) {
      const n = Number(job.payload.chunk) + 1;
      await this.queue.enqueue(tx, {
        kind: JOB_ISSUE_DONE,
        payload: { ...job.payload, chunk: n },
        dedupeKey: issueDoneKey(parentId, n),
        runAt: new Date(this.clock.now().getTime() + doneBackoffMs(n)),
        maxAttempts: 20,
      });
      return { waiting: 1 };
    }
    const period = await this.periods.get(tx, batch.period_id);
    const policy = await this.policy(
      tx,
      period?.cutoffDate ?? this.clock.today(),
      batch.building_id,
    );
    let q = tx.db
      .selectFrom('fee_notice')
      .select(tx.db.fn.countAll<string>().as('n'))
      .where('batch_id', '=', batch.id)
      .where('status', 'in', ['pending_review', 'pending_bqt']);
    if (policy === 'hold') q = q.where('missing_reading', '=', false);
    const left = Number((await q.executeTakeFirstOrThrow()).n);
    const complete = left === 0 && status?.status === 'done';
    await tx.db
      .updateTable('fee_batch')
      .set(
        complete
          ? { status: 'issued', issue_state: 'issued', issued_at: this.clock.now() }
          : { issue_state: 'partially_failed' },
      )
      .where('id', '=', batch.id)
      .execute();
    await this.audit.record(tx, {
      actorUserId: String(job.payload.requested_by ?? '') || null,
      action: complete ? 'fee_batch.issue_done' : 'fee_batch.issue_partially_failed',
      objectType: 'fee_batch',
      objectId: batch.id,
      buildingId: batch.building_id,
      after: { left, job_status: status?.status ?? 'unknown' },
    });
    return { finished: 1, complete: complete ? 1 : 0 };
  }
}
