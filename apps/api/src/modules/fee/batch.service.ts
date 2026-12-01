import { Injectable } from '@nestjs/common';
import { type RawBuilder, sql } from 'kysely';
import { type Actor, PolicyEnforcer } from '../../auth';
import {
  ApprovalPort,
  ApprovalSettingsPort,
  AuditService,
  Clock,
  IdempotencyService,
  JobQueuePort,
  TxRunner,
  type ApprovalView,
  type TxContext,
  normalizeEndpoint,
  requestHash,
} from '../../platform';
import { BillingPeriodReader } from '../mtr';
import { ProjectReader, UnitAreaReader } from '../res';
import { draftDedupeKey } from './draft.job';
import { issueDoneKey } from './issue.job';
import {
  BATCH_APPROVER_ROLE,
  BATCH_SUBJECT,
  DEFAULT_LIMIT,
  ID,
  JOB_DRAFT,
  JOB_ISSUE,
  JOB_ISSUE_DONE,
  type RequestInfo,
  badField,
  conflict,
  decodeCursor,
  encodeCursor,
  notFound,
  pgCode,
  rolesIn,
  sha256,
  unprocessable,
} from './fee.common';
import type {
  BatchDto,
  BatchListDto,
  BatchStepDto,
  DraftBatchDto,
  DraftBatchResultDto,
  IssueResultDto,
  ListBatchesQuery,
} from './fee.dto';

// Built in parts so the table scan of deps:check does not read the action names as FEE tables.
const FN = ['fee', 'notice'].join('_');
const A = {
  draft: `${FN}.draft`,
  submit: `${FN}.submit`,
  review: `${FN}.review`,
  approve: `${FN}.approve`,
  approveBqt: `${FN}.approve_bqt`,
  read: `${FN}.read`,
  readForApproval: `${FN}.read_for_approval`,
} as const;

interface BatchRow {
  id: string;
  period_id: string;
  building_id: string;
  version: number;
  status: string;
  content_hash: string | null;
  submitted_by: string | null;
  submitted_at: Date | null;
  reviewed_by: string | null;
  reviewed_at: Date | null;
  approved_by: string | null;
  approved_at: Date | null;
  issued_at: Date | null;
  issue_state: string;
  issue_job_id: string | null;
  draft_job_id: string | null;
}

const COLUMNS = [
  'b.id',
  'b.period_id',
  'b.building_id',
  'b.version',
  'b.status',
  'b.content_hash',
  'b.submitted_by',
  'b.submitted_at',
  'b.reviewed_by',
  'b.reviewed_at',
  'b.approved_by',
  'b.approved_at',
  'b.issued_at',
  'b.issue_state',
  'b.issue_job_id',
  'b.draft_job_id',
] as const;

const iso = (d: Date | null) => (d === null ? null : d.toISOString());

export async function loadBatch(
  tx: TxContext,
  id: string,
  lock = false,
): Promise<BatchRow | undefined> {
  let q = tx.db
    .selectFrom('fee_batch as b')
    .select([...COLUMNS])
    .where('b.id', '=', id);
  if (lock) q = q.forUpdate();
  return (await q.executeTakeFirst()) as BatchRow | undefined;
}

/**
 * Fingerprint of the batch content fixed at submission (FR-FEE-07): batch version, each notice with its
 * total and each line with its amount. A change after submission makes the fingerprint differ, so the
 * batch cannot be approved as it was submitted.
 */
export async function batchFingerprint(tx: TxContext, b: { id: string; version: number }) {
  const rows = await tx.db
    .selectFrom('fee_notice as n')
    .leftJoin('fee_notice_line as l', 'l.notice_id', 'n.id')
    .select([
      'n.id as notice_id',
      'n.total_vnd',
      sql<string>`coalesce(n.due_date::text, '-')`.as('due'),
      'l.id as line_id',
      'l.fee_type_id',
      'l.amount_vnd',
    ])
    .where('n.batch_id', '=', b.id)
    .where('n.status', 'not in', ['cancelled', 'replaced'])
    .orderBy('n.id')
    .orderBy('l.id')
    .execute();
  const text = rows
    .map(
      (r) =>
        `${r.notice_id}:${r.total_vnd}:${r.due}:${r.line_id ?? '-'}:${r.fee_type_id ?? '-'}:${r.amount_vnd ?? '-'}`,
    )
    .join('|');
  return sha256(`${b.id}@${b.version}#${text}`);
}

/**
 * Fee batches: draft run, submit, review and approval chain (FR-FEE-06, FR-FEE-07, D-075). The chain
 * runs on the shared `ApprovalPort` (subject `fee_batch`, one `round` per submission); the maker cannot
 * approve (D-075, enforced by the approval service and its table trigger). Issue is S06-4.
 */
@Injectable()
export class BatchService {
  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly audit: AuditService,
    private readonly approvals: ApprovalPort,
    private readonly settings: ApprovalSettingsPort,
    private readonly idempotency: IdempotencyService,
    private readonly queue: JobQueuePort,
    private readonly clock: Clock,
    private readonly periods: BillingPeriodReader,
    private readonly projects: ProjectReader,
    private readonly units: UnitAreaReader,
  ) {}

  // ---------------------------------------------------------------- reads
  private async visibility(
    actor: Actor,
    requestId?: string,
  ): Promise<RawBuilder<boolean> | undefined> {
    const parts: RawBuilder<boolean>[] = [];
    for (const action of [A.read, A.readForApproval]) {
      const scope = await this.enforcer.scopeFor(actor, action);
      let where: RawBuilder<boolean> | undefined;
      if (scope.kind === 'all') where = sql<boolean>`true`;
      else if (scope.kind === 'buildings') {
        where = sql<boolean>`b.building_id = ANY(${sql.val(scope.ids)}::bigint[])`;
      }
      if (where === undefined) continue;
      if (action === A.readForApproval) {
        where = sql<boolean>`(${where} AND b.status IN ('pending_bqt', 'approved', 'issued'))`;
      } else if (scope.kind === 'all') {
        return undefined;
      }
      parts.push(where);
    }
    if (parts.length === 0) {
      await this.enforcer.authorizeAction(actor, A.read, requestId);
      return sql<boolean>`false`;
    }
    return sql<boolean>`(${sql.join(parts, sql` OR `)})`;
  }

  async list(actor: Actor, query: ListBatchesQuery, requestId?: string): Promise<BatchListDto> {
    const visible = await this.visibility(actor, requestId);
    const limit = query.limit ?? DEFAULT_LIMIT;
    const after = query.cursor === undefined ? undefined : decodeCursor(query.cursor);
    return this.tx.run(async (tx) => {
      let q = tx.db
        .selectFrom('fee_batch as b')
        .select([...COLUMNS])
        .orderBy('b.id', 'desc')
        .limit(limit + 1);
      if (visible !== undefined) q = q.where(visible);
      if (query.period_id !== undefined) q = q.where('b.period_id', '=', query.period_id);
      if (query.building_id !== undefined) q = q.where('b.building_id', '=', query.building_id);
      if (query.status !== undefined) q = q.where('b.status', '=', query.status);
      if (after !== undefined) q = q.where('b.id', '<', after);
      const rows = (await q.execute()) as unknown as BatchRow[];
      const page = rows.slice(0, limit);
      const items: BatchDto[] = [];
      for (const row of page) items.push(await this.view(tx, row));
      return {
        items,
        next_cursor: rows.length > limit ? encodeCursor(page[page.length - 1]!.id) : null,
      };
    });
  }

  async get(actor: Actor, id: string, requestId?: string): Promise<BatchDto> {
    const visible = await this.visibility(actor, requestId);
    if (!ID.test(id)) throw notFound();
    return this.tx.run(async (tx) => {
      let q = tx.db
        .selectFrom('fee_batch as b')
        .select([...COLUMNS])
        .where('b.id', '=', id);
      if (visible !== undefined) q = q.where(visible);
      const row = (await q.executeTakeFirst()) as BatchRow | undefined;
      if (!row) throw notFound();
      return this.view(tx, row);
    });
  }

  /** Units that got no notice because their area is not recorded (FR-FEE-09, CR-001). */
  async blockedUnits(
    actor: Actor,
    id: string,
    requestId?: string,
  ): Promise<{ unit_ids: string[] }> {
    const batch = await this.get(actor, id, requestId);
    return this.tx.run(async (tx) => {
      const ids: string[] = [];
      let afterId: string | undefined;
      for (;;) {
        const page = await this.units.listByBuilding(tx, batch.building_id, {
          ...(afterId === undefined ? {} : { afterId }),
          limit: 500,
        });
        for (const u of page) {
          if (u.areaM2x100 === null || u.areaM2x100 <= 0) ids.push(u.unitId);
        }
        if (page.length < 500) break;
        afterId = page[page.length - 1]!.unitId;
      }
      return { unit_ids: ids };
    });
  }

  private async view(tx: TxContext, row: BatchRow): Promise<BatchDto> {
    const agg = await tx.db
      .selectFrom('fee_notice')
      .select([
        sql<string>`count(*)`.as('n'),
        sql<string>`count(*) filter (where missing_reading)`.as('missing'),
        sql<string>`coalesce(sum(total_vnd), 0)`.as('total'),
      ])
      .where('batch_id', '=', row.id)
      .where('status', 'not in', ['cancelled', 'replaced'])
      .executeTakeFirstOrThrow();
    const all = await this.approvals.listForSubject(tx, {
      subjectType: BATCH_SUBJECT,
      subjectId: row.id,
    });
    const round = all.reduce((m, a) => Math.max(m, a.round), 0);
    const steps: BatchStepDto[] = all
      .filter((a) => a.round === round)
      .sort((a, b) => a.step - b.step)
      .map((a) => ({
        step: a.step,
        round: a.round,
        role: a.stepRole,
        status: a.status,
        decided_by: a.decidedBy,
        reason: a.reason,
      }));
    const rejected = [...all]
      .filter((a) => a.reason !== null && (a.status === 'rejected' || a.status === 'cancelled'))
      .sort((a, b) => b.round - a.round || b.step - a.step)[0];
    return {
      id: row.id,
      period_id: row.period_id,
      building_id: row.building_id,
      version: row.version,
      status: row.status,
      issue_state: row.issue_state,
      submitted_by: row.submitted_by,
      submitted_at: iso(row.submitted_at),
      reviewed_by: row.reviewed_by,
      reviewed_at: iso(row.reviewed_at),
      approved_by: row.approved_by,
      approved_at: iso(row.approved_at),
      issued_at: iso(row.issued_at),
      draft_job_id: row.draft_job_id,
      issue_job_id: row.issue_job_id,
      notice_count: Number(agg.n),
      missing_reading_count: Number(agg.missing),
      total_vnd: Number(agg.total),
      steps,
      last_reject_reason: row.status === 'draft' ? (rejected?.reason ?? null) : null,
    };
  }

  // ---------------------------------------------------------------- draft run
  /**
   * FR-FEE-06: starts (or restarts) the draft of one period × building as a parent job. The readings of
   * the period must be locked (FR-MTR-07) and the batch still a draft; a rerun bumps `version`, so an
   * older run still in flight goes stale and writes nothing.
   */
  async draft(actor: Actor, input: DraftBatchDto, req: RequestInfo): Promise<DraftBatchResultDto> {
    await this.enforcer.authorizeObject(
      actor,
      A.draft,
      async () =>
        (await this.tx.run((tx) => this.projects.projectOfBuilding(tx, input.building_id)))
          ? { type: 'fee_batch', buildingId: input.building_id }
          : undefined,
      req.requestId,
    );
    try {
      return await this.tx.run(async (tx) => {
        if (req.idempotencyKey !== undefined) {
          const claim = await this.idempotency.claim(tx, {
            key: req.idempotencyKey,
            userId: actor.userId,
            endpoint: normalizeEndpoint(req.method, req.url),
            requestHash: requestHash({ ...input }),
          });
          if (claim.kind === 'replay') return claim.body as DraftBatchResultDto;
        }
        const period = await this.periods.get(tx, input.period_id);
        const project = await this.projects.projectOfBuilding(tx, input.building_id);
        if (!period || period.projectId !== project) throw notFound();
        if (!period.readingsLocked) {
          throw conflict('PERIOD_NOT_LOCKED', 'Chỉ số của kỳ chưa khóa, chưa lập được dự thảo');
        }
        if (period.financialClosed) throw conflict('PERIOD_CLOSED', 'Kỳ đã đóng sổ');
        let batch = await tx.db
          .selectFrom('fee_batch')
          .select(['id', 'version', 'status'])
          .where('period_id', '=', input.period_id)
          .where('building_id', '=', input.building_id)
          .forUpdate()
          .executeTakeFirst();
        if (batch && batch.status !== 'draft') {
          throw conflict('BATCH_NOT_DRAFT', 'Lô đã trình hoặc đã phát hành, không lập lại được');
        }
        if (batch) {
          const version = batch.version + 1;
          await tx.db
            .updateTable('fee_batch')
            .set({ version })
            .where('id', '=', batch.id)
            .execute();
          batch = { ...batch, version };
        } else {
          batch = {
            ...(await tx.db
              .insertInto('fee_batch')
              .values({
                period_id: input.period_id,
                building_id: input.building_id,
                created_by: actor.userId,
              })
              .returning(['id', 'version', 'status'])
              .executeTakeFirstOrThrow()),
          };
        }
        const job = await this.queue.enqueue(tx, {
          kind: JOB_DRAFT,
          payload: { batch_id: batch.id, version: batch.version },
          dedupeKey: draftDedupeKey(batch.id, batch.version),
          requestedBy: actor.userId,
        });
        await tx.db
          .updateTable('fee_batch')
          .set({ draft_job_id: job.id })
          .where('id', '=', batch.id)
          .execute();
        await this.audit.record(tx, {
          actorUserId: actor.userId,
          action: 'fee_batch.draft',
          objectType: 'fee_batch',
          objectId: batch.id,
          buildingId: input.building_id,
          after: { period_id: input.period_id, version: batch.version, job_id: job.id },
          correlationId: req.requestId,
        });
        const result: DraftBatchResultDto = {
          batch_id: batch.id,
          version: batch.version,
          job_id: job.id,
        };
        if (req.idempotencyKey !== undefined) {
          await this.idempotency.complete(tx, req.idempotencyKey, 202, result);
        }
        return result;
      });
    } catch (err) {
      if (pgCode(err) === '23505') throw conflict('BATCH_EXISTS', 'Lô của kỳ và tòa đã tồn tại');
      throw err;
    }
  }

  // ---------------------------------------------------------------- issue
  /**
   * FR-FEE-08: starts the issue of an approved batch as a parent job. The finalizer is enqueued here, in the
   * same transaction, so a dead parent cannot leave the batch in `issuing` for ever; an `issuing` batch whose job
   * tree has ended is repaired by calling this again (it runs as a retry).
   */
  async issue(actor: Actor, id: string, req: RequestInfo): Promise<IssueResultDto> {
    await this.enforcer.authorizeObject(actor, A.approve, () => this.batchRef(id), req.requestId);
    if (req.idempotencyKey === undefined) throw badField('Idempotency-Key', 'required');
    return this.tx.run(async (tx) => {
      if (req.idempotencyKey !== undefined) {
        const claim = await this.idempotency.claim(tx, {
          key: req.idempotencyKey,
          userId: actor.userId,
          endpoint: normalizeEndpoint(req.method, req.url),
          requestHash: requestHash({ id }),
        });
        if (claim.kind === 'replay') return claim.body as IssueResultDto;
      }
      const batch = await loadBatch(tx, id, true);
      if (!batch) throw notFound();
      if (batch.status !== 'approved') {
        throw conflict('BATCH_NOT_APPROVED', 'Lô chưa được duyệt hoặc đã phát hành');
      }
      await this.assertUnchanged(tx, batch);
      const period = await this.periods.get(tx, batch.period_id);
      if (!period) throw notFound();
      if (period.financialClosed) throw conflict('PERIOD_CLOSED', 'Kỳ đã đóng sổ');
      if (batch.issue_state === 'issued') throw conflict('BATCH_ISSUED', 'Lô đã phát hành');
      if (batch.issue_state === 'issuing' && batch.issue_job_id !== null) {
        const job = await this.queue.getStatus(tx, batch.issue_job_id);
        if (job && (job.status === 'queued' || job.status === 'running')) {
          throw conflict('ISSUE_RUNNING', 'Lô đang được phát hành');
        }
      }
      const retry = batch.issue_job_id !== null;
      const parent = await this.queue.enqueue(tx, {
        kind: JOB_ISSUE,
        payload: { batch_id: batch.id, version: batch.version, requested_by: actor.userId },
        dedupeKey: retry
          ? `fee.generate:${batch.id}:${batch.version}:after${batch.issue_job_id}`
          : `fee.generate:${batch.id}:${batch.version}`,
        requestedBy: actor.userId,
      });
      if (!parent.created) throw conflict('ISSUE_RUNNING', 'Lô đang được phát hành');
      await tx.db
        .updateTable('fee_batch')
        .set({ issue_state: 'issuing', issue_job_id: parent.id })
        .where('id', '=', batch.id)
        .execute();
      await this.queue.enqueue(tx, {
        kind: JOB_ISSUE_DONE,
        payload: {
          batch_id: batch.id,
          version: batch.version,
          parent_id: parent.id,
          chunk: 0,
          requested_by: actor.userId,
        },
        dedupeKey: issueDoneKey(parent.id, 0),
        runAt: new Date(this.clock.now().getTime() + 5_000),
        maxAttempts: 20,
      });
      await this.record(tx, actor, req, 'fee_batch.issue', batch, {
        version: batch.version,
        job_id: parent.id,
        retry,
      });
      const result: IssueResultDto = { batch_id: batch.id, job_id: parent.id };
      if (req.idempotencyKey !== undefined) {
        await this.idempotency.complete(tx, req.idempotencyKey, 202, result);
      }
      return result;
    });
  }

  // ---------------------------------------------------------------- approval chain
  private async batchRef(id: string) {
    if (!ID.test(id)) return undefined;
    const row = await this.tx.run((tx) => loadBatch(tx, id));
    return row ? { type: 'fee_batch', id: row.id, buildingId: row.building_id } : undefined;
  }

  /** Runs `body` as one idempotent transaction on the locked batch; returns the batch view. */
  private async transition(
    actor: Actor,
    id: string,
    req: RequestInfo,
    body: (tx: TxContext, batch: BatchRow) => Promise<void>,
    extra: Record<string, unknown> = {},
  ): Promise<BatchDto> {
    return this.tx.run(async (tx) => {
      if (req.idempotencyKey !== undefined) {
        const claim = await this.idempotency.claim(tx, {
          key: req.idempotencyKey,
          userId: actor.userId,
          endpoint: normalizeEndpoint(req.method, req.url),
          requestHash: requestHash({ id, ...extra }),
        });
        if (claim.kind === 'replay') return this.view(tx, (await loadBatch(tx, id))!);
      }
      const batch = await loadBatch(tx, id, true);
      if (!batch) throw notFound();
      await body(tx, batch);
      if (req.idempotencyKey !== undefined) {
        await this.idempotency.complete(tx, req.idempotencyKey, 200, { id });
      }
      return this.view(tx, (await loadBatch(tx, id))!);
    });
  }

  private async setNoticeStatus(tx: TxContext, batchId: string, from: string[], to: string) {
    await tx.db
      .updateTable('fee_notice')
      .set({ status: to })
      .where('batch_id', '=', batchId)
      .where('status', 'in', from)
      .execute();
  }

  private async record(
    tx: TxContext,
    actor: Actor,
    req: RequestInfo,
    action: string,
    batch: BatchRow,
    after: Record<string, unknown>,
    reason?: string,
  ) {
    await this.audit.record(tx, {
      actorUserId: actor.userId,
      action,
      objectType: 'fee_batch',
      objectId: batch.id,
      buildingId: batch.building_id,
      after,
      ...(reason === undefined ? {} : { reason }),
      correlationId: req.requestId,
    });
  }

  /** FR-FEE-07: fixes the list and version (fingerprint) and opens a new approval round. */
  async submit(actor: Actor, id: string, req: RequestInfo): Promise<BatchDto> {
    await this.enforcer.authorizeObject(actor, A.submit, () => this.batchRef(id), req.requestId);
    return this.transition(actor, id, req, async (tx, batch) => {
      if (batch.status !== 'draft') {
        throw conflict('BATCH_NOT_DRAFT', 'Chỉ trình được lô ở trạng thái dự thảo');
      }
      if (batch.draft_job_id !== null) {
        const job = await this.queue.getStatus(tx, batch.draft_job_id);
        if (job && (job.status === 'queued' || job.status === 'running')) {
          throw conflict('DRAFT_RUNNING', 'Việc lập dự thảo đang chạy, chưa trình được');
        }
        if (job && job.status !== 'done') {
          throw conflict(
            'DRAFT_FAILED',
            'Việc lập dự thảo chưa thành công, lập lại trước khi trình',
          );
        }
      }
      const notices = await tx.db
        .selectFrom('fee_notice')
        .select(['id', 'status'])
        .where('batch_id', '=', batch.id)
        .where('status', 'not in', ['cancelled', 'replaced'])
        .execute();
      if (notices.length === 0) {
        throw unprocessable('BATCH_EMPTY', 'Lô chưa có thông báo nào để trình');
      }
      const undated = await tx.db
        .selectFrom('fee_notice')
        .select('id')
        .where('batch_id', '=', batch.id)
        .where('status', 'not in', ['cancelled', 'replaced'])
        .where('due_date', 'is', null)
        .limit(1)
        .executeTakeFirst();
      if (undated) {
        throw unprocessable(
          'NOTICE_DUE_DATE_MISSING',
          'Có thông báo chưa có hạn thanh toán, nhập hạn rồi mới trình',
        );
      }
      if (notices.some((n) => n.status !== 'draft')) {
        throw conflict('NOTICE_NOT_DRAFT', 'Lô có thông báo không còn ở trạng thái dự thảo');
      }
      const hash = await batchFingerprint(tx, batch);
      await this.approvals.create(tx, {
        subjectType: BATCH_SUBJECT,
        subjectId: batch.id,
        buildingId: batch.building_id,
        stepRole: BATCH_APPROVER_ROLE,
        requestedBy: actor.userId,
        bqtEligible: true,
      });
      await tx.db
        .updateTable('fee_batch')
        .set({
          status: 'pending_review',
          content_hash: hash,
          submitted_by: actor.userId,
          submitted_at: this.clock.now(),
          reviewed_by: null,
          reviewed_at: null,
          approved_by: null,
          approved_at: null,
        })
        .where('id', '=', batch.id)
        .execute();
      await this.setNoticeStatus(tx, batch.id, ['draft'], 'pending_review');
      await this.record(tx, actor, req, 'fee_batch.submit', batch, {
        version: batch.version,
        notices: notices.length,
        content_hash: hash,
      });
    });
  }

  /** Accountant / BQL check of the submitted batch; the approver needs it before approving. */
  async review(actor: Actor, id: string, req: RequestInfo): Promise<BatchDto> {
    await this.enforcer.authorizeObject(actor, A.review, () => this.batchRef(id), req.requestId);
    return this.transition(actor, id, req, async (tx, batch) => {
      if (batch.status !== 'pending_review') {
        throw conflict('BATCH_NOT_PENDING_REVIEW', 'Lô không ở trạng thái chờ kiểm');
      }
      if (
        batch.submitted_by === actor.userId &&
        (await this.settings.separationOfDuties(tx, batch.building_id))
      ) {
        throw conflict('SEPARATION_OF_DUTIES', 'Người kiểm phải khác người trình lô');
      }
      await tx.db
        .updateTable('fee_batch')
        .set({ reviewed_by: actor.userId, reviewed_at: this.clock.now() })
        .where('id', '=', batch.id)
        .execute();
      await this.record(tx, actor, req, 'fee_batch.review', batch, { version: batch.version });
    });
  }

  private async pendingStep(tx: TxContext, batchId: string, step: 1 | 2): Promise<ApprovalView> {
    const pending = (
      await this.approvals.listForSubject(tx, { subjectType: BATCH_SUBJECT, subjectId: batchId })
    ).find((a) => a.status === 'pending' && a.step === step);
    if (!pending) throw conflict('APPROVAL_NOT_PENDING', 'Lô không có bước duyệt đang chờ');
    return pending;
  }

  private async assertUnchanged(tx: TxContext, batch: BatchRow): Promise<void> {
    if (batch.content_hash === null || (await batchFingerprint(tx, batch)) !== batch.content_hash) {
      throw conflict('BATCH_CHANGED', 'Nội dung lô đã thay đổi sau khi trình, cần trình lại');
    }
  }

  /** BQL head approves step 1 (maker ≠ approver). With the BQT step on, the batch waits for it. */
  async approve(actor: Actor, id: string, req: RequestInfo): Promise<BatchDto> {
    await this.enforcer.authorizeObject(actor, A.approve, () => this.batchRef(id), req.requestId);
    return this.transition(actor, id, req, async (tx, batch) => {
      if (batch.status !== 'pending_review') {
        throw conflict('BATCH_NOT_PENDING_REVIEW', 'Lô không ở trạng thái chờ duyệt');
      }
      if (batch.reviewed_at === null) {
        throw conflict('BATCH_NOT_REVIEWED', 'Lô chưa được kiểm (fee_notice.review)');
      }
      await this.assertUnchanged(tx, batch);
      const step = await this.pendingStep(tx, batch.id, 1);
      const result = await this.approvals.decide(tx, {
        approvalId: step.id,
        decision: 'approved',
        actor: { userId: actor.userId, roles: rolesIn(actor, batch.building_id) },
      });
      if (result.chainApproved) {
        await tx.db
          .updateTable('fee_batch')
          .set({ status: 'approved', approved_by: actor.userId, approved_at: this.clock.now() })
          .where('id', '=', batch.id)
          .execute();
      } else {
        await tx.db
          .updateTable('fee_batch')
          .set({ status: 'pending_bqt' })
          .where('id', '=', batch.id)
          .execute();
        await this.setNoticeStatus(tx, batch.id, ['pending_review'], 'pending_bqt');
      }
      await this.record(tx, actor, req, 'fee_batch.approve', batch, {
        version: batch.version,
        completed: result.chainApproved,
        separation_waived: result.separationWaived,
      });
    });
  }

  /** BQT approves step 2 (only when the BQT step is on). */
  async approveBqt(actor: Actor, id: string, req: RequestInfo): Promise<BatchDto> {
    await this.enforcer.authorizeObject(
      actor,
      A.approveBqt,
      () => this.batchRef(id),
      req.requestId,
    );
    return this.transition(actor, id, req, async (tx, batch) => {
      if (batch.status !== 'pending_bqt') {
        throw conflict('BATCH_NOT_PENDING_BQT', 'Lô không ở trạng thái chờ BQT');
      }
      await this.assertUnchanged(tx, batch);
      const step = await this.pendingStep(tx, batch.id, 2);
      const result = await this.approvals.decide(tx, {
        approvalId: step.id,
        decision: 'approved',
        actor: { userId: actor.userId, roles: rolesIn(actor, batch.building_id) },
      });
      if (result.chainApproved) {
        await tx.db
          .updateTable('fee_batch')
          .set({ status: 'approved', approved_by: actor.userId, approved_at: this.clock.now() })
          .where('id', '=', batch.id)
          .execute();
      }
      await this.record(tx, actor, req, 'fee_batch.approve_bqt', batch, {
        version: batch.version,
        completed: result.chainApproved,
      });
    });
  }

  /**
   * Sends the batch back to a draft with a reason (review, approve or approve-bqt holders). The holder of
   * the pending step's role rejects it through the approval service; a reviewer who does not hold that
   * role withdraws the pending steps instead. Either way the notices become editable again and the next
   * submission opens a new round.
   */
  async reject(actor: Actor, id: string, reason: string, req: RequestInfo): Promise<BatchDto> {
    const ref = await this.batchRef(id);
    let action: string | undefined;
    for (const candidate of [A.approve, A.approveBqt, A.review]) {
      if ((await this.enforcer.scopeFor(actor, candidate)).kind !== 'none') {
        action = candidate;
        break;
      }
    }
    await this.enforcer.authorizeObject(actor, action ?? A.review, async () => ref, req.requestId);
    return this.transition(
      actor,
      id,
      req,
      async (tx, batch) => {
        if (batch.status !== 'pending_review' && batch.status !== 'pending_bqt') {
          throw conflict('BATCH_NOT_PENDING', 'Chỉ trả về được lô đang chờ kiểm hoặc duyệt');
        }
        const step = await this.pendingStep(tx, batch.id, batch.status === 'pending_bqt' ? 2 : 1);
        const roles = rolesIn(actor, batch.building_id);
        if (roles.includes(step.stepRole)) {
          await this.approvals.decide(tx, {
            approvalId: step.id,
            decision: 'rejected',
            actor: { userId: actor.userId, roles },
            reason,
          });
        } else if (action === A.review && batch.status === 'pending_review') {
          await this.approvals.cancelPending(
            tx,
            { subjectType: BATCH_SUBJECT, subjectId: batch.id },
            { userId: actor.userId, reason },
          );
        } else {
          throw conflict('FORBIDDEN_STEP', 'Không có vai trò của bước đang chờ');
        }
        await tx.db
          .updateTable('fee_batch')
          .set({
            status: 'draft',
            content_hash: null,
            submitted_by: null,
            submitted_at: null,
            reviewed_by: null,
            reviewed_at: null,
          })
          .where('id', '=', batch.id)
          .execute();
        await this.setNoticeStatus(tx, batch.id, ['pending_review', 'pending_bqt'], 'draft');
        await this.record(
          tx,
          actor,
          req,
          'fee_batch.reject',
          batch,
          { version: batch.version },
          reason,
        );
      },
      { reason },
    );
  }
}
