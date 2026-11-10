import { Injectable, type OnModuleInit } from '@nestjs/common';
import { sql } from 'kysely';
import {
  AppError,
  JobFailedError,
  JobQueuePort,
  JobWorker,
  type ClaimedJob,
  type JobResult,
  type TxContext,
} from '../../platform';
import { ConfigReader } from '../cfg';
import { BillingPeriodReader } from '../mtr';
import { LedgerService } from '../pay';
import { UnitAreaReader } from '../res';
import { FeeCalculator } from './fee.calculator';
import { CHUNK_SIZE, JOB_DRAFT, JOB_DRAFT_CHUNK, addDays } from './fee.common';
import { recomputeTotal } from './notice.service';

const DUE_DAYS_KEY = 'fee.due_days';

/** Dedupe key of one draft run of a batch (SEQ-F5): a rerun bumps the batch version, so it gets a new key. */
export const draftDedupeKey = (batchId: string, version: number, chunk?: number): string =>
  chunk === undefined
    ? `fee.draft:${batchId}:${version}`
    : `fee.draft:${batchId}:${version}:${chunk}`;

interface BatchState {
  id: string;
  period_id: string;
  building_id: string;
  version: number;
  status: string;
  created_by: string;
}

/**
 * Draft job (FR-FEE-06, data-model §6 "Phát hành kỳ" for the draft side): the parent only splits the
 * building's units into chunks of ~50 by ascending id; each child prices its chunk in its own
 * transaction (a failed chunk retries alone). Writes drafts only, never money. Handlers are idempotent:
 * a rerun regenerates the calculated lines of draft notices and keeps the manual ones.
 */
@Injectable()
export class DraftJobs implements OnModuleInit {
  constructor(
    private readonly worker: JobWorker,
    private readonly queue: JobQueuePort,
    private readonly units: UnitAreaReader,
    private readonly periods: BillingPeriodReader,
    private readonly config: ConfigReader,
    private readonly calculator: FeeCalculator,
    private readonly ledger: LedgerService,
  ) {}

  onModuleInit(): void {
    this.worker.register(JOB_DRAFT, (tx, job) => this.parent(tx, job));
    this.worker.register(JOB_DRAFT_CHUNK, (tx, job) => this.chunk(tx, job));
  }

  /** The batch row if this run is still the current one (same version, still a draft). */
  private async current(
    tx: TxContext,
    job: ClaimedJob,
    share: boolean,
  ): Promise<BatchState | null> {
    const batchId = String(job.payload.batch_id);
    let q = tx.db
      .selectFrom('fee_batch')
      .select(['id', 'period_id', 'building_id', 'version', 'status', 'created_by'])
      .where('id', '=', batchId);
    if (share) q = q.forShare();
    const batch = (await q.executeTakeFirst()) as BatchState | undefined;
    if (!batch) throw new JobFailedError('batch not found');
    if (batch.version !== Number(job.payload.version) || batch.status !== 'draft') return null;
    return batch;
  }

  async parent(tx: TxContext, job: ClaimedJob): Promise<JobResult> {
    const batch = await this.current(tx, job, false);
    if (!batch) return { stale: 1 };
    let afterId: string | undefined;
    let chunk = 0;
    for (;;) {
      const page = await this.units.listByBuilding(tx, batch.building_id, {
        ...(afterId === undefined ? {} : { afterId }),
        limit: CHUNK_SIZE,
      });
      if (page.length === 0) break;
      const last = page[page.length - 1]!.unitId;
      await this.queue.enqueue(tx, {
        kind: JOB_DRAFT_CHUNK,
        payload: {
          batch_id: batch.id,
          version: batch.version,
          chunk,
          ...(afterId === undefined ? {} : { after_id: afterId }),
          last_id: last,
        },
        dedupeKey: draftDedupeKey(batch.id, batch.version, chunk),
        parentJobId: job.id,
      });
      chunk += 1;
      afterId = last;
      if (page.length < CHUNK_SIZE) break;
    }
    return { chunks: chunk };
  }

  async chunk(tx: TxContext, job: ClaimedJob): Promise<JobResult> {
    // Shared batch lock first (a concurrent submit holds the row), then units in ascending id order.
    const batch = await this.current(tx, job, true);
    if (!batch) return { stale: 1 };
    const period = await this.periods.get(tx, batch.period_id);
    if (!period) throw new JobFailedError('period not found');
    const lastId = String(job.payload.last_id);
    const afterId = job.payload.after_id === undefined ? undefined : String(job.payload.after_id);
    const page = await this.units.listByBuilding(tx, batch.building_id, {
      ...(afterId === undefined ? {} : { afterId }),
      limit: CHUNK_SIZE,
    });
    const units = page.filter((u) => BigInt(u.unitId) <= BigInt(lastId));
    let dueDate: string | null = null;
    try {
      const days = await this.config.int(tx, DUE_DAYS_KEY, period.cutoffDate, batch.building_id);
      dueDate = addDays(period.cutoffDate, days);
    } catch {
      dueDate = null; // issuing needs a due date (S06-4); the draft can be edited meanwhile
    }
    const result = { drafted: 0, blocked: 0, skipped: 0, missing_reading: 0 };
    for (const unit of units) {
      // The money lock of the unit (batch → unit order, data-model §6): a meter-reading correction approved
      // concurrently either sees this draft (and waits for its issue) or is seen by it (S08-4).
      await this.ledger.lockUnits(tx, [unit.unitId]);
      const live = await tx.db
        .selectFrom('fee_notice')
        .select(['id', 'batch_id', 'status'])
        .where('unit_id', '=', unit.unitId)
        .where('period_id', '=', batch.period_id)
        .where('status', 'in', ['draft', 'pending_review', 'pending_bqt', 'approved', 'issued'])
        .executeTakeFirst();
      if (live && (live.status !== 'draft' || String(live.batch_id) !== batch.id)) {
        result.skipped += 1; // issued, in review or belongs to another batch: never touched here
        continue;
      }
      let calculated;
      try {
        calculated = await this.calculator.calculateUnit(tx, {
          unitId: unit.unitId,
          buildingId: unit.buildingId,
          periodId: batch.period_id,
          cutoff: period.cutoffDate,
          areaM2x100: unit.areaM2x100,
        });
      } catch (err) {
        if (err instanceof AppError && err.code === 'UNIT_AREA_MISSING') {
          result.blocked += 1; // FR-FEE-09 / CR-001: listed by the batch detail, no notice
          continue;
        }
        if (err instanceof AppError && err.status >= 400 && err.status < 500) {
          throw new JobFailedError(`${err.code}`); // business failure: do not retry
        }
        throw err;
      }
      let noticeId: string;
      if (live) {
        noticeId = live.id;
        await tx.db
          .deleteFrom('fee_notice_line')
          .where('notice_id', '=', noticeId)
          .where(sql<boolean>`coalesce(basis ->> 'manual', 'false') <> 'true'`)
          .execute();
        await tx.db
          .updateTable('fee_notice')
          .set({ missing_reading: calculated.missingReading, due_date: dueDate })
          .where('id', '=', noticeId)
          .execute();
      } else {
        const inserted = await tx.db
          .insertInto('fee_notice')
          .values({
            unit_id: unit.unitId,
            building_id: unit.buildingId,
            period_id: batch.period_id,
            batch_id: batch.id,
            missing_reading: calculated.missingReading,
            due_date: dueDate,
            created_by: batch.created_by,
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        noticeId = inserted.id;
      }
      for (const line of calculated.lines) {
        await tx.db
          .insertInto('fee_notice_line')
          .values({
            notice_id: noticeId,
            fee_type_id: line.feeTypeId,
            amount_vnd: line.amountVnd,
            basis: JSON.stringify(line.basis),
            consumption_from: line.consumption?.from ?? null,
            consumption_to: line.consumption?.to ?? null,
            created_by: batch.created_by,
          })
          .execute();
      }
      await recomputeTotal(tx, noticeId);
      result.drafted += 1;
      if (calculated.missingReading) result.missing_reading += 1;
    }
    return result;
  }
}
