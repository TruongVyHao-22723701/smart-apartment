import { Injectable } from '@nestjs/common';
import { type Actor, PolicyEnforcer, PolicyPort } from '../../auth';
import { AttachmentPort } from '../../files';
import { AuditService, Clock, IdempotencyService, TxRunner, type TxContext } from '../../platform';
import { TicketService, WorkOrderService, type MaintenanceWorkOrder } from '../tkt';
import { MANUAL_PHOTO_ROLE } from './asset-qr.service';
import {
  DEFAULT_LIMIT,
  ID,
  type RequestInfo,
  buildingResource,
  claim,
  conflict,
  dateText,
  decodeCursor,
  encodeCursor,
  finish,
  isRealDate,
  notFound,
  unprocessable,
  visibleBuildings,
  WO_TYPE,
  TICKET_TYPE,
  CONTRACTOR_TYPE,
  act,
} from './mnt.common';
import type {
  ChecklistResultDto,
  ContractorRecordInputDto,
  ContractorRecordViewDto,
  ListTasksQuery,
  MaintenanceReportDto,
  MaintenanceReportQuery,
  SubmitChecklistDto,
  TaskDto,
  TaskListDto,
  TaskStatus,
  WorkOrderDetailDto,
} from './mnt.dto';

const A = {
  read: act(WO_TYPE, 'read'),
  submit: 'checklist.submit',
  confirm: act(TICKET_TYPE, 'confirm_handover'),
  contractor: act(CONTRACTOR_TYPE, 'write'),
} as const;

interface TaskRow {
  id: string;
  plan_id: string;
  asset_id: string;
  asset_code: string;
  asset_name: string;
  asset_area: string | null;
  building_id: string;
  due_date: string;
  shift: string | null;
  status: TaskStatus;
  assignee_id: string | null;
}

/**
 * MNT / tasks and their work orders (FR-MNT-03…05, 07…09). The Kỹ thuật assigned to a work order hands in
 * the checklist: a photo is required where the item says so, and each failed item opens a ticket linked to
 * the result (FR-MNT-08). The BQL then confirms (FR-MNT-05); until then the task stays `submitted`. The BQL
 * also records a contractor's report, since the contractor has no account (FR-MNT-09). `work_order` and
 * `contractor_record` are TKT tables, written through `WorkOrderService`.
 */
@Injectable()
export class TaskService {
  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly policy: PolicyPort,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
    private readonly attachments: AttachmentPort,
    private readonly workOrders: WorkOrderService,
    private readonly tickets: TicketService,
    private readonly clock: Clock,
  ) {}

  // ------------------------------------------------------------------ list

  async list(actor: Actor, query: ListTasksQuery, requestId?: string): Promise<TaskListDto> {
    await this.enforcer.authorizeAction(actor, A.read, requestId);
    const visible = await visibleBuildings(this.enforcer, actor, [A.read]);
    const managers = await visibleBuildings(this.enforcer, actor, [A.confirm]);
    if (visible !== 'all' && visible.length === 0) return { items: [], next_cursor: null };
    const limit = query.limit ?? DEFAULT_LIMIT;
    const today = this.clock.today();
    const rows = await this.tx.run((tx) => {
      let q = this.baseQuery(tx)
        .orderBy('t.id', 'desc')
        .limit(limit + 1);
      if (visible !== 'all') q = q.where('t.building_id', 'in', visible);
      // A Kỹ thuật sees their own tasks; the BQL sees every task of their buildings.
      if (managers !== 'all') {
        q = q.where((eb) =>
          managers.length === 0
            ? eb('t.assignee_id', '=', actor.userId)
            : eb.or([eb('t.building_id', 'in', managers), eb('t.assignee_id', '=', actor.userId)]),
        );
      }
      if (query.building_id !== undefined) q = q.where('t.building_id', '=', query.building_id);
      if (query.status !== undefined) q = q.where('t.status', '=', query.status);
      if (query.from !== undefined) q = q.where('t.due_date', '>=', query.from as never);
      if (query.to !== undefined) q = q.where('t.due_date', '<=', query.to as never);
      if (query.overdue === true) {
        q = q
          .where('t.due_date', '<', today as never)
          .where('t.status', 'in', ['due', 'assigned', 'overdue']);
      }
      if (query.cursor !== undefined) q = q.where('t.id', '<', decodeCursor(query.cursor));
      return q.execute();
    });
    const page = rows.slice(0, limit);
    const wos = await this.tx.run((tx) =>
      this.workOrders.idsByTask(
        tx,
        page.map((r) => r.id),
      ),
    );
    return {
      items: page.map((r) => this.taskDto(r, wos.get(r.id) ?? null, today)),
      next_cursor: rows.length > limit ? encodeCursor(page[page.length - 1]!.id) : null,
    };
  }

  // ---------------------------------------------------------------- detail

  /** `GET /work-orders/{id}`: a Kỹ thuật who is not on the work order gets the same 404 as for a missing one. */
  async get(actor: Actor, id: string, requestId?: string): Promise<WorkOrderDetailDto> {
    await this.accessible(actor, A.read, id, requestId);
    return this.tx.run((tx) => this.detail(tx, id));
  }

  // -------------------------------------------------------------- checklist

  /** `POST /work-orders/{id}/checklist` (FR-MNT-04, 08); only after the equipment was scanned (D-081, FR-QR-02). */
  async submit(
    actor: Actor,
    id: string,
    input: SubmitChecklistDto,
    req: RequestInfo,
  ): Promise<WorkOrderDetailDto> {
    const ref = await this.accessible(actor, A.submit, id, req.requestId);
    await this.tx.run(async (tx) => {
      const replay = await claim(this.idempotency, tx, actor, req, { id, ...input });
      if (replay !== undefined) return;
      const wo = await this.lock(tx, id);
      // Only the assigned Kỹ thuật hands in, whoever else may read the work order.
      if (wo.assignee_id !== actor.userId) throw notFound();
      // Every maintenance task has equipment: only the scan (or typed code and photo) leaves `assigned`.
      if (wo.status === 'assigned')
        throw conflict('QR_SCAN_REQUIRED', 'Cần quét QR thiết bị trước khi nộp checklist');
      if (wo.status !== 'in_progress')
        throw conflict('WO_NOT_OPEN', 'Work order đã nộp hoặc đã xác nhận');
      const task = await this.taskOf(tx, wo);
      const items = await tx.db
        .selectFrom('checklist_item')
        .select(['id', 'seq', 'text', 'photo_required'])
        .where('template_id', '=', (eb) =>
          eb.selectFrom('maintenance_plan').select('template_id').where('id', '=', task.plan_id),
        )
        .orderBy('seq')
        .execute();
      const answers = new Map<string, SubmitChecklistDto['results'][number]>();
      for (const a of input.results) {
        if (answers.has(a.item_id))
          throw unprocessable('ITEM_DUPLICATE', 'Một mục được trả lời hai lần', 'results');
        answers.set(a.item_id, a);
      }
      const known = new Set(items.map((i) => i.id));
      if ([...answers.keys()].some((k) => !known.has(k)))
        throw unprocessable(
          'ITEM_UNKNOWN',
          'Có mục không thuộc checklist của công việc',
          'results',
        );
      const missing = items.filter((i) => !answers.has(i.id));
      if (missing.length > 0)
        throw unprocessable(
          'CHECKLIST_INCOMPLETE',
          'Chưa trả lời hết các mục của checklist',
          'results',
        );
      const noPhoto = items.filter((i) => i.photo_required && !answers.get(i.id)?.photo_file_id);
      if (noPhoto.length > 0)
        throw unprocessable('PHOTO_REQUIRED', 'Mục bắt buộc ảnh chưa có ảnh', 'results');
      for (const item of items) {
        const a = answers.get(item.id) as SubmitChecklistDto['results'][number];
        if (a.photo_file_id !== undefined) {
          await this.attachments.attach(tx, {
            ownerType: WO_TYPE,
            ownerId: wo.id,
            callerId: actor.userId,
            purpose: 'checklist_photo',
            buildingId: wo.building_id,
            fileIds: [a.photo_file_id],
            role: `item_${item.seq}`,
          });
        }
        let ticketId: string | null = null;
        if (!a.passed) {
          ticketId = await this.tickets.openFromMaintenance(tx, {
            buildingId: wo.building_id,
            description:
              `Bảo trì ${task.asset_name} (${task.asset_code}): mục ${item.seq} không đạt: ${item.text}`.slice(
                0,
                1000,
              ),
            locationText: (task.asset_area ?? task.asset_name).slice(0, 300),
            actorId: actor.userId,
          });
        }
        await tx.db
          .insertInto('checklist_result')
          .values({
            work_order_id: wo.id,
            item_id: item.id,
            passed: a.passed,
            photo_file_id: a.photo_file_id ?? null,
            linked_ticket_id: ticketId,
            note: a.note ?? null,
          })
          .execute();
      }
      await this.workOrders.submit(tx, wo, input.result ?? null);
      await tx.db
        .updateTable('maintenance_task')
        .set({ status: 'submitted' })
        .where('id', '=', task.id)
        .execute();
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'checklist.submit',
        objectType: WO_TYPE,
        objectId: wo.id,
        buildingId: ref.buildingId,
        after: {
          task_id: task.id,
          items: items.length,
          failed: input.results.filter((r) => !r.passed).length,
        },
        correlationId: req.requestId,
      });
      await finish(this.idempotency, tx, req, 200, wo.id);
    });
    return this.tx.run((tx) => this.detail(tx, id));
  }

  // --------------------------------------------------------------- confirm

  /** `POST /work-orders/{id}/confirm` (FR-MNT-05): the BQL accepts the result; the task is done. */
  async confirm(actor: Actor, id: string, req: RequestInfo): Promise<WorkOrderDetailDto> {
    const ref = await this.accessible(actor, A.confirm, id, req.requestId);
    await this.tx.run(async (tx) => {
      const replay = await claim(this.idempotency, tx, actor, req, { id });
      if (replay !== undefined) return;
      const wo = await this.lock(tx, id);
      await this.workOrders.confirm(tx, wo, actor.userId);
      await tx.db
        .updateTable('maintenance_task')
        .set({ status: 'done' })
        .where('id', '=', wo.maintenance_task_id as string)
        .execute();
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: act(WO_TYPE, 'confirm'),
        objectType: WO_TYPE,
        objectId: wo.id,
        buildingId: ref.buildingId,
        ...(wo.qr_exception ? { after: { qr_exception_confirmed: true } } : {}),
        correlationId: req.requestId,
      });
      await finish(this.idempotency, tx, req, 200, wo.id);
    });
    return this.tx.run((tx) => this.detail(tx, id));
  }

  // ------------------------------------------------------------ contractor

  /** `POST /work-orders/{id}/contractor-records` (FR-MNT-09). */
  async addContractorRecord(
    actor: Actor,
    id: string,
    input: ContractorRecordInputDto,
    req: RequestInfo,
  ): Promise<ContractorRecordViewDto> {
    const ref = await this.accessible(actor, A.contractor, id, req.requestId);
    return this.tx.run(async (tx) => {
      const wo = await this.lock(tx, id);
      const rec = await this.workOrders.addContractorRecord(tx, wo, {
        contractorName: input.contractor_name,
        reportFileId: input.report_file_id,
        enteredBy: actor.userId,
      });
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: A.contractor,
        objectType: WO_TYPE,
        objectId: wo.id,
        buildingId: ref.buildingId,
        // The contractor's name is business personal data: not in the audit trail.
        after: { record_id: rec.id },
        correlationId: req.requestId,
      });
      return {
        id: rec.id,
        work_order_id: wo.id,
        contractor_name: input.contractor_name,
        report_file_id: input.report_file_id,
        entered_at: rec.enteredAt.toISOString(),
      };
    });
  }

  // ---------------------------------------------------------------- report

  /**
   * `GET /reports/maintenance` (FR-MNT-07): of the tasks due in the range (and not after today), how many
   * were ever flagged overdue. PROPOSAL: the rate is `overdue / total_due`.
   */
  async report(
    actor: Actor,
    query: MaintenanceReportQuery,
    requestId?: string,
  ): Promise<MaintenanceReportDto> {
    let allowed = false;
    for (const action of ['report.read', 'report.read_technical']) {
      if ((await this.enforcer.scopeFor(actor, action)).kind !== 'none') allowed = true;
    }
    if (!allowed) await this.enforcer.authorizeAction(actor, 'report.read', requestId);
    if (!isRealDate(query.from) || !isRealDate(query.to) || query.from > query.to)
      throw unprocessable('RANGE_INVALID', 'Khoảng ngày không hợp lệ', 'from');
    const visible = await visibleBuildings(this.enforcer, actor, [
      'report.read',
      'report.read_technical',
    ]);
    const today = this.clock.today();
    const to = query.to < today ? query.to : today;
    const by_status: Record<string, number> = {};
    let overdue = 0;
    if (visible === 'all' || visible.length > 0) {
      const rows = await this.tx.run((tx) => {
        let q = tx.db
          .selectFrom('maintenance_task')
          .select([
            'status',
            (eb) => eb.fn.countAll<string>().as('n'),
            (eb) => eb.fn.count<string>('overdue_at').as('late'),
          ])
          .where('due_date', '>=', query.from as never)
          .where('due_date', '<=', to as never)
          .groupBy('status');
        if (visible !== 'all') q = q.where('building_id', 'in', visible);
        if (query.building_id !== undefined) q = q.where('building_id', '=', query.building_id);
        return q.execute();
      });
      for (const r of rows) {
        by_status[r.status] = Number(r.n);
        overdue += Number(r.late);
      }
    }
    const total = Object.values(by_status).reduce((a, b) => a + b, 0);
    return {
      from: query.from,
      to: query.to,
      total_due: total,
      overdue,
      overdue_rate: total === 0 ? 0 : Math.round((overdue / total) * 10_000) / 10_000,
      by_status,
    };
  }

  // --------------------------------------------------------------- helpers

  /**
   * Authorises `action` on the work order's building and, for a Kỹ thuật (anyone without the BQL
   * `confirm` right there), only on a work order assigned to them. All refusals are the same 404.
   */
  private async accessible(
    actor: Actor,
    action: string,
    id: string,
    requestId?: string,
  ): Promise<{ buildingId: string }> {
    const ref = await this.enforcer.authorizeObject(
      actor,
      action,
      async () => {
        if (!ID.test(id)) return undefined;
        const wo = await this.tx.run((tx) => this.workOrders.get(tx, id));
        return wo && buildingResource(WO_TYPE, wo.id, wo.building_id);
      },
      requestId,
    );
    if (action === A.read || action === A.submit) {
      const manager = await this.policy.decide(actor, A.confirm, ref);
      if (manager.effect !== 'allow') {
        const wo = await this.tx.run((tx) => this.workOrders.get(tx, id));
        if (wo?.assignee_id !== actor.userId) throw notFound();
      }
    }
    return { buildingId: ref.buildingId as string };
  }

  private async lock(tx: TxContext, id: string): Promise<MaintenanceWorkOrder> {
    const wo = await this.workOrders.get(tx, id, true);
    if (!wo) throw notFound();
    return wo;
  }

  private baseQuery(tx: TxContext) {
    return tx.db
      .selectFrom('maintenance_task as t')
      .innerJoin('asset as a', 'a.id', 't.asset_id')
      .select([
        't.id',
        't.plan_id',
        't.asset_id',
        'a.code as asset_code',
        'a.name as asset_name',
        'a.area as asset_area',
        't.building_id',
        dateText('t.due_date').as('due_date'),
        't.shift',
        't.status',
        't.assignee_id',
      ]);
  }

  private async taskOf(tx: TxContext, wo: MaintenanceWorkOrder) {
    const row = await this.baseQuery(tx)
      .where('t.id', '=', wo.maintenance_task_id as string)
      .executeTakeFirst();
    if (!row) throw notFound();
    return row;
  }

  private taskDto(r: TaskRow, woId: string | null, today: string): TaskDto {
    return {
      ...r,
      work_order_id: woId,
      overdue: r.due_date < today && ['due', 'assigned', 'overdue'].includes(r.status),
    };
  }

  private async detail(tx: TxContext, id: string): Promise<WorkOrderDetailDto> {
    const wo = await this.workOrders.get(tx, id);
    if (!wo) throw notFound();
    const task = await this.taskOf(tx, wo);
    const items = await tx.db
      .selectFrom('checklist_item as i')
      .leftJoin('checklist_result as r', (j) =>
        j.onRef('r.item_id', '=', 'i.id').on('r.work_order_id', '=', wo.id),
      )
      .select([
        'i.id as item_id',
        'i.seq',
        'i.text',
        'i.photo_required',
        'r.passed',
        'r.photo_file_id',
        'r.linked_ticket_id',
        'r.note',
      ])
      .where('i.template_id', '=', (eb) =>
        eb.selectFrom('maintenance_plan').select('template_id').where('id', '=', task.plan_id),
      )
      .orderBy('i.seq')
      .execute();
    const records = await this.workOrders.contractorRecords(tx, wo.id);
    const files = await this.attachments.list(tx, WO_TYPE, wo.id);
    return {
      id: wo.id,
      building_id: wo.building_id,
      status: wo.status as WorkOrderDetailDto['status'],
      shift: wo.shift,
      assignee_id: wo.assignee_id,
      result: wo.result,
      confirmed_by: wo.confirmed_by,
      qr_exception: wo.qr_exception,
      qr_exception_confirmed_by: wo.qr_exception_confirmed_by,
      qr_photo_file_id: files.filter((f) => f.role === MANUAL_PHOTO_ROLE).at(-1)?.fileId ?? null,
      task: this.taskDto(task, wo.id, this.clock.today()),
      checklist: items as ChecklistResultDto[],
      contractor_records: records.map((r) => ({
        id: r.id,
        work_order_id: wo.id,
        contractor_name: r.contractorName,
        report_file_id: r.reportFileId,
        entered_at: r.enteredAt.toISOString(),
      })),
    };
  }
}
