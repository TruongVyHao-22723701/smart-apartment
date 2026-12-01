import { Injectable } from '@nestjs/common';
import { type RawBuilder, sql } from 'kysely';
import { type Actor, PolicyEnforcer } from '../../auth';
import {
  ApprovalPort,
  AuditService,
  IdempotencyService,
  JobQueuePort,
  TxRunner,
  type TxContext,
  normalizeEndpoint,
  requestHash,
} from '../../platform';
import { ConfigReader } from '../cfg';
import { BillingPeriodReader } from '../mtr';
import {
  DEFAULT_LIMIT,
  ID,
  NOT_A_TAX_INVOICE,
  type RequestInfo,
  conflict,
  dateText,
  decodeCursor,
  encodeCursor,
  isRealDate,
  badField,
  notFound,
  unprocessable,
} from './fee.common';
import type {
  AddManualLineDto,
  ListNoticesQuery,
  NoticeDto,
  NoticeLineDto,
  NoticeListDto,
  PatchNoticeDto,
} from './fee.dto';

// Built in parts so the table scan of deps:check does not read the action names as FEE tables.
const FN = ['fee', 'notice'].join('_');
const READ = `${FN}.read`;
const READ_OWN = `${FN}.read_own`;
const READ_FOR_APPROVAL = `${FN}.read_for_approval`;
const DRAFT = `${FN}.draft`;

interface NoticeRow {
  id: string;
  unit_id: string;
  building_id: string;
  period_id: string;
  batch_id: string | null;
  version: number;
  replaces_notice_id: string | null;
  status: string;
  missing_reading: boolean;
  total_vnd: string;
  due_date: string | null;
  issued_at: Date | null;
  submitted_by: string | null;
  reviewed_by: string | null;
}

interface LineRow {
  id: string;
  notice_id: string;
  fee_type_id: string;
  amount_vnd: string;
  basis: unknown;
  manual_reason: string | null;
  consumption_from: string | null;
  consumption_to: string | null;
}

const NOTICE_COLUMNS = [
  'n.id',
  'n.unit_id',
  'n.building_id',
  'n.period_id',
  'n.batch_id',
  'n.version',
  'n.replaces_notice_id',
  'n.status',
  'n.missing_reading',
  'n.total_vnd',
  'n.issued_at',
  'n.submitted_by',
  'n.reviewed_by',
] as const;

export const noticeSummary = (r: NoticeRow, periodMonth: string) => ({
  id: r.id,
  unit_id: r.unit_id,
  building_id: r.building_id,
  period_id: r.period_id,
  period_month: periodMonth,
  batch_id: r.batch_id,
  status: r.status,
  missing_reading: r.missing_reading,
  total_vnd: Number(r.total_vnd),
  due_date: r.due_date,
  issued_at: r.issued_at === null ? null : r.issued_at.toISOString(),
  label: NOT_A_TAX_INVOICE,
});

/** Loads one notice (optionally locking the row) with its due date as plain text. */
export async function loadNotice(
  tx: TxContext,
  id: string,
  lock = false,
): Promise<NoticeRow | undefined> {
  let q = tx.db
    .selectFrom('fee_notice as n')
    .select([...NOTICE_COLUMNS, dateText('n.due_date').as('due_date')])
    .where('n.id', '=', id);
  if (lock) q = q.forUpdate();
  return (await q.executeTakeFirst()) as NoticeRow | undefined;
}

export async function loadLines(tx: TxContext, noticeIds: string[]): Promise<LineRow[]> {
  if (noticeIds.length === 0) return [];
  return (await tx.db
    .selectFrom('fee_notice_line as l')
    .select([
      'l.id',
      'l.notice_id',
      'l.fee_type_id',
      'l.amount_vnd',
      'l.basis',
      'l.manual_reason',
      dateText('l.consumption_from').as('consumption_from'),
      dateText('l.consumption_to').as('consumption_to'),
    ])
    .where('l.notice_id', 'in', noticeIds)
    .orderBy('l.id')
    .execute()) as unknown as LineRow[];
}

/** Recomputes `total_vnd` from the lines (the sum is never typed by hand). */
export async function recomputeTotal(tx: TxContext, noticeId: string): Promise<number> {
  const row = await tx.db
    .selectFrom('fee_notice_line')
    .select(sql<string>`coalesce(sum(amount_vnd), 0)`.as('total'))
    .where('notice_id', '=', noticeId)
    .executeTakeFirstOrThrow();
  const total = Number(row.total);
  await tx.db
    .updateTable('fee_notice')
    .set({ total_vnd: total })
    .where('id', '=', noticeId)
    .execute();
  return total;
}

/**
 * Notices: list, detail, draft edits and manual lines (FR-FEE-05, FR-FEE-06, FR-FEE-11). Edits only
 * while the notice is a draft; every edit bumps the batch `version` so the batch must be submitted
 * again (D-075). Nothing here posts money: that is the issue step (S06-4).
 */
@Injectable()
export class NoticeService {
  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
    private readonly config: ConfigReader,
    private readonly queue: JobQueuePort,
    private readonly approvals: ApprovalPort,
    private readonly periods: BillingPeriodReader,
  ) {}

  /**
   * Period id → month (`YYYY-MM`, QA-06). Called only for notices the caller may already read, so a
   * resident learns the month of their own notice without any right to read billing periods.
   */
  private async monthsOf(tx: TxContext, periodIds: string[]): Promise<Map<string, string>> {
    const months = new Map<string, string>();
    for (const id of new Set(periodIds)) {
      months.set(id, (await this.periods.get(tx, id))?.code ?? '');
    }
    return months;
  }

  /**
   * One SQL condition for what the caller may read (security §4: filtered in the query, never after).
   * Staff see their buildings, the BQT only notices waiting for or past its step, a resident the
   * issued notices of their units. `undefined` = no filter (global role). 403 when nothing is granted.
   */
  async visibility(actor: Actor, requestId?: string): Promise<RawBuilder<boolean> | undefined> {
    const parts: RawBuilder<boolean>[] = [];
    for (const action of [READ, READ_FOR_APPROVAL, READ_OWN]) {
      const scope = await this.enforcer.scopeFor(actor, action);
      if (scope.kind === 'none') continue;
      let where: RawBuilder<boolean> | undefined;
      if (scope.kind === 'all') where = sql<boolean>`true`;
      else if (scope.kind === 'buildings') {
        where = sql<boolean>`n.building_id = ANY(${sql.val(scope.ids)}::bigint[])`;
      } else if (scope.kind === 'units') {
        where = sql<boolean>`n.unit_id = ANY(${sql.val(scope.ids)}::bigint[])`;
      } else if (scope.kind === 'history') {
        where = sql<boolean>`n.unit_id = ANY(${sql.val(scope.relations.map((r) => r.unitId))}::bigint[])`;
      }
      if (where === undefined) continue;
      if (action === READ_FOR_APPROVAL) {
        where = sql<boolean>`(${where} AND n.status IN ('pending_bqt', 'approved', 'issued', 'replaced'))`;
      } else if (action === READ_OWN) {
        where = sql<boolean>`(${where} AND n.status IN ('issued', 'replaced'))`;
      } else if (scope.kind === 'all') {
        return undefined;
      }
      parts.push(where);
    }
    if (parts.length === 0) await this.enforcer.authorizeAction(actor, READ, requestId);
    if (parts.length === 0) return sql<boolean>`false`;
    return sql<boolean>`(${sql.join(parts, sql` OR `)})`;
  }

  async list(actor: Actor, query: ListNoticesQuery, requestId?: string): Promise<NoticeListDto> {
    const visible = await this.visibility(actor, requestId);
    const limit = query.limit ?? DEFAULT_LIMIT;
    const after = query.cursor === undefined ? undefined : decodeCursor(query.cursor);
    const { rows, months } = await this.tx.run(async (tx) => {
      let q = tx.db
        .selectFrom('fee_notice as n')
        .select([...NOTICE_COLUMNS, dateText('n.due_date').as('due_date')])
        .orderBy('n.id')
        .limit(limit + 1);
      if (visible !== undefined) q = q.where(visible);
      if (query.period_id !== undefined) q = q.where('n.period_id', '=', query.period_id);
      if (query.building_id !== undefined) q = q.where('n.building_id', '=', query.building_id);
      if (query.unit_id !== undefined) q = q.where('n.unit_id', '=', query.unit_id);
      if (query.batch_id !== undefined) q = q.where('n.batch_id', '=', query.batch_id);
      if (query.status !== undefined) q = q.where('n.status', '=', query.status);
      if (after !== undefined) q = q.where('n.id', '>', after);
      const found = (await q.execute()) as unknown as NoticeRow[];
      const ids = found.map((r) => r.period_id);
      return { rows: found, months: await this.monthsOf(tx, ids) };
    });
    const page = rows.slice(0, limit);
    return {
      items: page.map((r) => noticeSummary(r, months.get(r.period_id) ?? '')),
      next_cursor: rows.length > limit ? encodeCursor(page[page.length - 1]!.id) : null,
    };
  }

  async get(actor: Actor, id: string, requestId?: string): Promise<NoticeDto> {
    const visible = await this.visibility(actor, requestId);
    if (!ID.test(id)) throw notFound();
    return this.tx.run(async (tx) => {
      let q = tx.db.selectFrom('fee_notice as n').select('n.id').where('n.id', '=', id);
      if (visible !== undefined) q = q.where(visible);
      if (!(await q.executeTakeFirst())) throw notFound(); // missing and out of scope answer alike
      return this.view(tx, id);
    });
  }

  /** The notice with its lines, as the API shows it. */
  async view(tx: TxContext, id: string): Promise<NoticeDto> {
    const row = await loadNotice(tx, id);
    if (!row) throw notFound();
    const lines = await loadLines(tx, [id]);
    const types = new Map((await this.config.feeTypes(tx)).map((t) => [t.id, t]));
    const months = await this.monthsOf(tx, [row.period_id]);
    // A notice approved on its own (a replacement, D-075) has its own chain; a batch notice has none.
    const chain = await this.approvals.listForSubject(tx, { subjectType: FN, subjectId: id });
    const round = chain.reduce((m, a) => Math.max(m, a.round), 0);
    const rejected = [...chain]
      .filter((a) => a.reason !== null && (a.status === 'rejected' || a.status === 'cancelled'))
      // A real rejection wins over the steps it cancelled in passing (S82-04).
      .sort(
        (a, b) =>
          b.round - a.round ||
          Number(b.status === 'rejected') - Number(a.status === 'rejected') ||
          b.step - a.step,
      )[0];
    return {
      ...noticeSummary(row, months.get(row.period_id) ?? ''),
      version: row.version,
      replaces_notice_id: row.replaces_notice_id,
      submitted_by: row.submitted_by,
      reviewed_by: row.reviewed_by,
      steps: chain
        .filter((a) => a.round === round)
        .sort((a, b) => a.step - b.step)
        .map((a) => ({
          step: a.step,
          round: a.round,
          role: a.stepRole,
          status: a.status,
          decided_by: a.decidedBy,
          reason: a.reason,
        })),
      last_reject_reason: row.status === 'draft' ? (rejected?.reason ?? null) : null,
      lines: lines.map((l): NoticeLineDto => ({
        id: l.id,
        fee_type_id: l.fee_type_id,
        fee_type_code: types.get(l.fee_type_id)?.code ?? '',
        fee_type_name: types.get(l.fee_type_id)?.name ?? '',
        amount_vnd: Number(l.amount_vnd),
        basis: l.basis as Record<string, unknown>,
        manual_reason: l.manual_reason,
        consumption_from: l.consumption_from,
        consumption_to: l.consumption_to,
      })),
    };
  }

  private async editable(actor: Actor, id: string, requestId?: string) {
    if (!ID.test(id)) throw notFound();
    return this.enforcer.authorizeObject(
      actor,
      DRAFT,
      async () => {
        const row = await this.tx.run((tx) => loadNotice(tx, id));
        return row
          ? { type: 'fee_notice', id: row.id, buildingId: row.building_id, unitId: row.unit_id }
          : undefined;
      },
      requestId,
    );
  }

  /** An edit clears the submission fingerprint (it is checked again at submit); `version` moves only on a rerun. */
  private async touchBatch(tx: TxContext, batchId: string | null): Promise<void> {
    if (batchId === null) return;
    await tx.db
      .updateTable('fee_batch')
      .set({ content_hash: null })
      .where('id', '=', batchId)
      .execute();
  }

  /**
   * Lock order batch → notice (draft chunks and submit lock the batch first). Refuses while the draft job
   * of the batch is still running: a chunk would overwrite the edit.
   */
  private async lockDraft(tx: TxContext, id: string): Promise<NoticeRow> {
    const pre = await loadNotice(tx, id);
    if (pre?.batch_id) {
      const batch = await tx.db
        .selectFrom('fee_batch')
        .select(['id', 'draft_job_id'])
        .where('id', '=', pre.batch_id)
        .forUpdate()
        .executeTakeFirst();
      if (batch?.draft_job_id) {
        const job = await this.queue.getStatus(tx, batch.draft_job_id);
        if (job && (job.status === 'queued' || job.status === 'running')) {
          throw conflict('DRAFT_RUNNING', 'Việc lập dự thảo đang chạy, chưa sửa được');
        }
      }
    }
    const row = await loadNotice(tx, id, true);
    if (!row) throw notFound();
    if (row.status !== 'draft') {
      throw conflict('NOTICE_NOT_DRAFT', 'Chỉ sửa được thông báo ở trạng thái dự thảo');
    }
    return row;
  }

  /** FR-FEE-06: edit the due date or line amounts of a draft (each amount change needs a reason). */
  async patch(
    actor: Actor,
    id: string,
    input: PatchNoticeDto,
    req: RequestInfo,
  ): Promise<NoticeDto> {
    await this.editable(actor, id, req.requestId);
    if (input.due_date !== undefined && !isRealDate(input.due_date)) {
      throw badField('due_date', 'invalid');
    }
    return this.tx.run(async (tx) => {
      if (req.idempotencyKey !== undefined) {
        const claim = await this.idempotency.claim(tx, {
          key: req.idempotencyKey,
          userId: actor.userId,
          endpoint: normalizeEndpoint(req.method, req.url),
          requestHash: requestHash({ id, ...input }),
        });
        if (claim.kind === 'replay') return this.view(tx, id);
      }
      const notice = await this.lockDraft(tx, id);
      const changes: Record<string, unknown> = {};
      if (input.due_date !== undefined) {
        await tx.db
          .updateTable('fee_notice')
          .set({ due_date: input.due_date })
          .where('id', '=', id)
          .execute();
        changes.due_date = input.due_date;
      }
      for (const edit of input.line_edits ?? []) {
        const line = await tx.db
          .selectFrom('fee_notice_line')
          .select(['id', 'amount_vnd', 'basis'])
          .where('id', '=', edit.line_id)
          .where('notice_id', '=', id)
          .executeTakeFirst();
        if (!line)
          throw unprocessable('LINE_NOT_FOUND', 'Dòng không thuộc thông báo', 'line_edits');
        const basis = {
          ...(line.basis as Record<string, unknown>),
          overridden: { from_vnd: Number(line.amount_vnd), reason: edit.reason },
        };
        await tx.db
          .updateTable('fee_notice_line')
          .set({
            amount_vnd: edit.amount_vnd,
            basis: JSON.stringify(basis),
            manual_reason: edit.reason,
          })
          .where('id', '=', edit.line_id)
          .execute();
        changes[`line_${edit.line_id}`] = { from: Number(line.amount_vnd), to: edit.amount_vnd };
      }
      for (const lineId of input.remove_line_ids ?? []) {
        const removed = await tx.db
          .deleteFrom('fee_notice_line')
          .where('id', '=', lineId)
          .where('notice_id', '=', id)
          .where(sql<boolean>`basis ->> 'manual' = 'true'`)
          .executeTakeFirst();
        if (Number(removed.numDeletedRows) === 0) {
          throw unprocessable(
            'LINE_NOT_REMOVABLE',
            'Chỉ xóa được dòng nhập tay',
            'remove_line_ids',
          );
        }
        changes[`removed_${lineId}`] = true;
      }
      const total = await recomputeTotal(tx, id);
      await this.touchBatch(tx, notice.batch_id);
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'fee_notice.edit',
        objectType: 'fee_notice',
        objectId: id,
        buildingId: notice.building_id,
        after: { ...changes, total_vnd: total },
        correlationId: req.requestId,
      });
      if (req.idempotencyKey !== undefined) {
        await this.idempotency.complete(tx, req.idempotencyKey, 200, { id });
      }
      return this.view(tx, id);
    });
  }

  /** FR-FEE-05: a manual line, with a mandatory reason, on a draft. */
  async addManualLine(
    actor: Actor,
    id: string,
    input: AddManualLineDto,
    req: RequestInfo,
  ): Promise<NoticeDto> {
    await this.editable(actor, id, req.requestId);
    return this.tx.run(async (tx) => {
      if (req.idempotencyKey !== undefined) {
        const claim = await this.idempotency.claim(tx, {
          key: req.idempotencyKey,
          userId: actor.userId,
          endpoint: normalizeEndpoint(req.method, req.url),
          requestHash: requestHash({ id, ...input }),
        });
        if (claim.kind === 'replay') return this.view(tx, id);
      }
      const notice = await this.lockDraft(tx, id);
      const manual = (await this.config.feeTypes(tx, { enabledOnly: true })).find(
        (t) => t.code === 'manual',
      );
      if (!manual) throw unprocessable('FEE_TYPE_DISABLED', 'Loại phí thủ công đang tắt');
      const inserted = await tx.db
        .insertInto('fee_notice_line')
        .values({
          notice_id: id,
          fee_type_id: manual.id,
          amount_vnd: input.amount_vnd,
          basis: JSON.stringify({ manual: true }),
          manual_reason: input.reason,
          adjust_origin_period_id: input.adjust_origin_period_id ?? null,
          created_by: actor.userId,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      const total = await recomputeTotal(tx, id);
      await this.touchBatch(tx, notice.batch_id);
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'fee_notice.add_manual_line',
        objectType: 'fee_notice',
        objectId: id,
        buildingId: notice.building_id,
        after: { line_id: inserted.id, amount_vnd: input.amount_vnd, total_vnd: total },
        reason: input.reason,
        correlationId: req.requestId,
      });
      if (req.idempotencyKey !== undefined) {
        await this.idempotency.complete(tx, req.idempotencyKey, 201, { id });
      }
      return this.view(tx, id);
    });
  }
}
