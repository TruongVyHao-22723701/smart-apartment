import { Injectable } from '@nestjs/common';
import { type Actor, PolicyEnforcer } from '../../auth';
import {
  ApprovalPort,
  type ApprovalView,
  AuditService,
  Clock,
  IdempotencyService,
  TxRunner,
  type TxContext,
} from '../../platform';
import {
  BQL_STEP_ROLE,
  DEFAULT_LIMIT,
  ID,
  PLAN_SUBJECT,
  type RequestInfo,
  badField,
  buildingResource,
  claim,
  conflict,
  dateText,
  decodeCursor,
  encodeCursor,
  finish,
  isRealDate,
  notFound,
  rolesIn,
  unprocessable,
  visibleBuildings,
} from './mnt.common';
import { MntJobsService } from './mnt-jobs.service';
import type {
  ChecklistItemDto,
  CreatePlanDto,
  DecisionDto,
  ListPlansQuery,
  PlanDto,
  PlanListDto,
} from './mnt.dto';

const A = {
  write: 'maintenance_plan.write',
  approve: 'maintenance_plan.approve',
  approveBqt: 'maintenance_plan.approve_bqt',
  readForApproval: 'maintenance_plan.read_for_approval',
} as const;
const READERS = [A.write, A.approve, A.readForApproval] as const;

interface PlanRow {
  id: string;
  asset_id: string;
  asset_code: string;
  asset_name: string;
  building_id: string;
  template_id: string;
  checklist_name: string;
  interval_days: number;
  effective_from: string;
  shift: string | null;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  created_by: string;
}

/**
 * MNT / maintenance plans (FR-MNT-02, FR-MNT-06). Each `POST` writes a new checklist template with its
 * items and a plan version that is `pending` until the BQL head approves it and, when the BQT switch is
 * on, the BQT too (D-018). A rejection ends that version; the author files a new one. Lịch sử giữ nguyên:
 * a plan, its template and its items are never edited. Job `mnt.generate` reads only the version in force.
 */
@Injectable()
export class PlanService {
  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly approvals: ApprovalPort,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
    private readonly clock: Clock,
    private readonly jobs: MntJobsService,
  ) {}

  // ---------------------------------------------------------------- create

  async create(actor: Actor, input: CreatePlanDto, req: RequestInfo): Promise<PlanDto> {
    await this.enforcer.authorizeAction(actor, A.write, req.requestId);
    if (!isRealDate(input.effective_from)) throw badField('effective_from', 'invalid');
    if (input.effective_from < this.clock.today())
      throw unprocessable(
        'EFFECTIVE_IN_PAST',
        'Ngày hiệu lực không được trước hôm nay',
        'effective_from',
      );
    const asset = await this.tx.run((tx) =>
      tx.db
        .selectFrom('asset')
        .select(['id', 'building_id', 'name', 'active'])
        .where('id', '=', input.asset_id)
        .executeTakeFirst(),
    );
    if (!asset) throw notFound();
    await this.enforcer.authorize(
      actor,
      A.write,
      buildingResource('asset', asset.id, asset.building_id),
      req.requestId,
    );
    if (!asset.active) throw conflict('ASSET_ENDED', 'Thiết bị đã ngừng hiệu lực');
    const id = await this.tx.run(async (tx) => {
      const replay = await claim(this.idempotency, tx, actor, req, input);
      if (replay !== undefined) return replay;
      const template = await tx.db
        .insertInto('checklist_template')
        .values({
          asset_id: asset.id,
          name: input.checklist_name ?? `Checklist ${asset.name}`.slice(0, 200),
          effective_from: input.effective_from,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await tx.db
        .insertInto('checklist_item')
        .values(
          input.items.map((it, i) => ({
            template_id: template.id,
            seq: i + 1,
            text: it.text,
            photo_required: it.photo_required ?? false,
          })),
        )
        .execute();
      const plan = await tx.db
        .insertInto('maintenance_plan')
        .values({
          asset_id: asset.id,
          template_id: template.id,
          interval_days: input.interval_days,
          effective_from: input.effective_from,
          shift: input.shift ?? null,
          created_by: actor.userId,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await this.approvals.create(tx, {
        subjectType: PLAN_SUBJECT,
        subjectId: plan.id,
        buildingId: asset.building_id,
        stepRole: BQL_STEP_ROLE,
        requestedBy: actor.userId,
        bqtEligible: true,
      });
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'maintenance_plan.create',
        objectType: PLAN_SUBJECT,
        objectId: plan.id,
        buildingId: asset.building_id,
        after: {
          asset_id: asset.id,
          interval_days: input.interval_days,
          effective_from: input.effective_from,
          items: input.items.length,
        },
        correlationId: req.requestId,
      });
      await finish(this.idempotency, tx, req, 201, plan.id);
      return plan.id;
    });
    return this.tx.run(async (tx) => this.dto(tx, await this.mustLoad(tx, id)));
  }

  // ------------------------------------------------------------------ read

  /**
   * Writers (BQL, Kỹ thuật) and the BQL head see the plans of their buildings. The BQT sees only plans
   * that have a BQT step (`read_for_approval`, FR-MNT-06); that filter is applied after the page is
   * read, so a BQT page can hold fewer than `limit` rows while `next_cursor` is still set.
   */
  async list(actor: Actor, query: ListPlansQuery, requestId?: string): Promise<PlanListDto> {
    let allowed = false;
    for (const action of READERS) {
      if ((await this.enforcer.scopeFor(actor, action)).kind !== 'none') allowed = true;
    }
    if (!allowed) await this.enforcer.authorizeAction(actor, A.write, requestId);
    const visible = await visibleBuildings(this.enforcer, actor, READERS);
    const writers = await visibleBuildings(this.enforcer, actor, [A.write, A.approve]);
    const bqtOnly = writers !== 'all' && writers.length === 0;
    const limit = query.limit ?? DEFAULT_LIMIT;
    if (visible !== 'all' && visible.length === 0) return { items: [], next_cursor: null };
    const rows = await this.tx.run((tx) => {
      let q = this.baseQuery(tx)
        .orderBy('p.id', 'desc')
        .limit(limit + 1);
      if (visible !== 'all') q = q.where('a.building_id', 'in', visible);
      if (query.building_id !== undefined) q = q.where('a.building_id', '=', query.building_id);
      if (query.status !== undefined) q = q.where('p.status', '=', query.status);
      if (query.asset_id !== undefined) q = q.where('p.asset_id', '=', query.asset_id);
      if (query.cursor !== undefined) q = q.where('p.id', '<', decodeCursor(query.cursor));
      return q.execute();
    });
    const page = rows.slice(0, limit);
    const items = await this.tx.run(async (tx) => {
      const out: PlanDto[] = [];
      for (const r of page) {
        const dto = await this.dto(tx, r);
        if (bqtOnly && !(await this.hasBqtStep(tx, r.id))) continue;
        out.push(dto);
      }
      return out;
    });
    return {
      items,
      next_cursor: rows.length > limit ? encodeCursor(page[page.length - 1]!.id) : null,
    };
  }

  // --------------------------------------------------------------- approve

  /**
   * `POST /maintenance-plans/{id}/approve`: the next pending step is decided by whoever holds its action
   * (step 1 `maintenance_plan.approve`, step 2 `maintenance_plan.approve_bqt`). The maker cannot approve
   * (FR-AUTH-04). A rejection (with a reason) ends the version. The approval that completes the chain
   * also makes today's task when the version is in force today (FR-MNT-03).
   */
  async decide(actor: Actor, id: string, input: DecisionDto, req: RequestInfo): Promise<PlanDto> {
    if (!ID.test(id)) throw notFound();
    const decision = input.decision ?? 'approved';
    if (decision === 'rejected' && !input.reason?.trim())
      throw unprocessable('REASON_REQUIRED', 'Từ chối cần nêu lý do', 'reason');
    const buildingId = (await this.tx.run((tx) => this.loadBuilding(tx, id))) ?? undefined;
    if (buildingId === undefined) {
      await this.enforcer.authorizeAction(actor, A.approve, req.requestId);
      throw notFound();
    }
    const resource = buildingResource(PLAN_SUBJECT, id, buildingId);
    // Authorize before claiming the key or taking the lock (S11-03): a caller without the action learns
    // nothing from a replay and cannot block the row.
    const step = await this.tx.run(
      async (tx) =>
        (await this.approvals.listForSubject(tx, { subjectType: PLAN_SUBJECT, subjectId: id }))
          .filter((a) => a.status === 'pending')
          .sort((a, b) => a.step - b.step)[0]?.step,
    );
    await this.enforcer.authorize(
      actor,
      step === 2 ? A.approveBqt : A.approve,
      resource,
      req.requestId,
    );
    await this.tx.run(async (tx) => {
      const replay = await claim(this.idempotency, tx, actor, req, { id, ...input });
      if (replay !== undefined) return;
      await tx.db
        .selectFrom('maintenance_plan')
        .select('id')
        .where('id', '=', id)
        .forUpdate()
        .executeTakeFirstOrThrow();
      const plan = await this.mustLoad(tx, id);
      const pending = (
        await this.approvals.listForSubject(tx, { subjectType: PLAN_SUBJECT, subjectId: id })
      )
        .filter((a) => a.status === 'pending')
        .sort((a, b) => a.step - b.step)[0];
      const action = pending?.step === 2 ? A.approveBqt : A.approve;
      await this.enforcer.authorize(actor, action, resource, req.requestId);
      if (!pending || plan.status !== 'pending')
        throw conflict('PLAN_NOT_PENDING', 'Kế hoạch không còn chờ duyệt');
      // A version approved after its start day would back-fill late work and double up with the old one
      // (S11-02): refuse; the author files a new version. Rejecting is still allowed.
      if (decision === 'approved' && plan.effective_from < this.clock.today())
        throw conflict('EFFECTIVE_PASSED', 'Ngày hiệu lực đã qua, hãy lập phiên bản mới');
      const result = await this.approvals.decide(tx, {
        approvalId: pending.id,
        decision,
        actor: { userId: actor.userId, roles: rolesIn(actor, buildingId) },
        reason: input.reason,
      });
      let tasksCreated = 0;
      if (decision === 'rejected') {
        await tx.db
          .updateTable('maintenance_plan')
          .set({ status: 'rejected' })
          .where('id', '=', id)
          .execute();
      } else if (result.chainApproved) {
        await tx.db
          .updateTable('maintenance_plan')
          .set({ status: 'approved' })
          .where('id', '=', id)
          .execute();
        tasksCreated = await this.jobs.generateOnApproval(tx, plan.asset_id);
      }
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: `maintenance_plan.${decision === 'approved' ? 'approve' : 'reject'}`,
        objectType: PLAN_SUBJECT,
        objectId: id,
        buildingId,
        after: {
          step: pending.step,
          completed: result.chainApproved,
          separation_waived: result.separationWaived,
          tasks_created: tasksCreated,
        },
        correlationId: req.requestId,
      });
      await finish(this.idempotency, tx, req, 200, id);
    });
    return this.tx.run(async (tx) => this.dto(tx, await this.mustLoad(tx, id)));
  }

  // --------------------------------------------------------------- helpers

  private baseQuery(tx: TxContext) {
    return tx.db
      .selectFrom('maintenance_plan as p')
      .innerJoin('asset as a', 'a.id', 'p.asset_id')
      .innerJoin('checklist_template as t', 't.id', 'p.template_id')
      .select([
        'p.id',
        'p.asset_id',
        'a.code as asset_code',
        'a.name as asset_name',
        'a.building_id',
        'p.template_id',
        't.name as checklist_name',
        'p.interval_days',
        dateText('p.effective_from').as('effective_from'),
        'p.shift',
        'p.status',
        'p.created_by',
      ]);
  }

  private async mustLoad(tx: TxContext, id: string): Promise<PlanRow> {
    const row = await this.baseQuery(tx).where('p.id', '=', id).executeTakeFirst();
    if (!row) throw notFound();
    return row;
  }

  private async loadBuilding(tx: TxContext, id: string): Promise<string | null> {
    if (!ID.test(id)) return null;
    const row = await tx.db
      .selectFrom('maintenance_plan as p')
      .innerJoin('asset as a', 'a.id', 'p.asset_id')
      .select('a.building_id')
      .where('p.id', '=', id)
      .executeTakeFirst();
    return row?.building_id ?? null;
  }

  private async approvalsOf(tx: TxContext, id: string): Promise<ApprovalView[]> {
    return this.approvals.listForSubject(tx, { subjectType: PLAN_SUBJECT, subjectId: id });
  }

  private async hasBqtStep(tx: TxContext, id: string): Promise<boolean> {
    return (await this.approvalsOf(tx, id)).some((a) => a.step === 2);
  }

  private async dto(tx: TxContext, r: PlanRow): Promise<PlanDto> {
    const [items, approvals] = await Promise.all([
      tx.db
        .selectFrom('checklist_item')
        .select(['id', 'seq', 'text', 'photo_required'])
        .where('template_id', '=', r.template_id)
        .orderBy('seq')
        .execute(),
      this.approvalsOf(tx, r.id),
    ]);
    const lastRound = Math.max(0, ...approvals.map((a) => a.round));
    const round = approvals.filter((a) => a.round === lastRound);
    const pending = round.filter((a) => a.status === 'pending').sort((a, b) => a.step - b.step)[0];
    const rejected = round.find((a) => a.status === 'rejected');
    return {
      id: r.id,
      asset_id: r.asset_id,
      asset_code: r.asset_code,
      asset_name: r.asset_name,
      building_id: r.building_id,
      interval_days: r.interval_days,
      effective_from: r.effective_from,
      shift: r.shift,
      status: r.status,
      pending_step: r.status === 'pending' ? (pending?.step ?? null) : null,
      reject_reason: rejected?.reason ?? null,
      created_by: r.created_by,
      checklist_name: r.checklist_name,
      items: items as ChecklistItemDto[],
    };
  }
}
