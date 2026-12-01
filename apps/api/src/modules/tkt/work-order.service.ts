import { Injectable } from '@nestjs/common';
import type { Selectable } from 'kysely';
import { AttachmentPort } from '../../files';
import type { DB, TxContext } from '../../platform';
import { conflict, notFound } from './tkt.common';

export type MaintenanceWorkOrder = Selectable<DB['work_order']>;

export interface NewMaintenanceWorkOrder {
  buildingId: string;
  maintenanceTaskId: string;
  assigneeId: string;
  shift: string | null;
}

export interface NewContractorRecord {
  contractorName: string;
  reportFileId: string;
  enteredBy: string;
}

/**
 * Work orders of scheduled maintenance, for MNT (S11; MNT → TKT is the one sideways edge of data-model
 * §6A). `work_order` and `contractor_record` stay TKT tables: MNT decides when, TKT writes the rows.
 * Every method runs in the caller's transaction. Statuses stay inside the approved set
 * (`assigned → in_progress → submitted → confirmed`; `on_hold`/`cancelled` wait for CR-002).
 */
@Injectable()
export class WorkOrderService {
  constructor(private readonly attachments: AttachmentPort) {}

  async createForTask(tx: TxContext, input: NewMaintenanceWorkOrder): Promise<string> {
    const row = await tx.db
      .insertInto('work_order')
      .values({
        building_id: input.buildingId,
        maintenance_task_id: input.maintenanceTaskId,
        assignee_id: input.assigneeId,
        shift: input.shift,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    return row.id;
  }

  /** A maintenance work order (one that belongs to a task); a repair work order of a ticket is not one. */
  async get(
    tx: TxContext,
    id: string,
    forUpdate = false,
  ): Promise<MaintenanceWorkOrder | undefined> {
    let q = tx.db
      .selectFrom('work_order')
      .selectAll()
      .where('id', '=', id)
      .where('maintenance_task_id', 'is not', null);
    if (forUpdate) q = q.forUpdate();
    return q.executeTakeFirst();
  }

  async getByTask(tx: TxContext, taskId: string): Promise<MaintenanceWorkOrder | undefined> {
    return tx.db
      .selectFrom('work_order')
      .selectAll()
      .where('maintenance_task_id', '=', taskId)
      .executeTakeFirst();
  }

  /** Work order id per maintenance task (at most one each, `work_order_task_uq`). */
  async idsByTask(tx: TxContext, taskIds: readonly string[]): Promise<Map<string, string>> {
    if (taskIds.length === 0) return new Map();
    const rows = await tx.db
      .selectFrom('work_order')
      .select(['id', 'maintenance_task_id'])
      .where('maintenance_task_id', 'in', [...taskIds])
      .execute();
    return new Map(rows.map((r) => [r.maintenance_task_id as string, r.id]));
  }

  /** Whether the user is the assignee of a work order of one of these tasks that is not handed in yet. */
  async holdsOpen(tx: TxContext, taskIds: readonly string[], userId: string): Promise<boolean> {
    if (taskIds.length === 0) return false;
    const row = await tx.db
      .selectFrom('work_order')
      .select('id')
      .where('maintenance_task_id', 'in', [...taskIds])
      .where('assignee_id', '=', userId)
      .where('status', 'in', ['assigned', 'in_progress'])
      .limit(1)
      .executeTakeFirst();
    return row !== undefined;
  }

  /** Work orders still open per assignee in a building, for the least-loaded pick (all kinds count). */
  async openCounts(
    tx: TxContext,
    buildingId: string,
    userIds: readonly string[],
  ): Promise<Map<string, number>> {
    const counts = new Map(userIds.map((id) => [id, 0]));
    if (userIds.length === 0) return counts;
    const rows = await tx.db
      .selectFrom('work_order')
      .select(['assignee_id', (eb) => eb.fn.countAll<string>().as('n')])
      .where('building_id', '=', buildingId)
      .where('assignee_id', 'in', [...userIds])
      .where('status', 'in', ['assigned', 'in_progress'])
      .groupBy('assignee_id')
      .execute();
    for (const r of rows) counts.set(r.assignee_id, Number(r.n));
    return counts;
  }

  /**
   * SD-08: the assignee proved presence at the equipment: `assigned → in_progress`; any later status stays.
   * The caller holds the row lock (`get(tx, id, true)`).
   */
  async start(tx: TxContext, wo: MaintenanceWorkOrder): Promise<void> {
    if (wo.status !== 'assigned') return;
    await tx.db
      .updateTable('work_order')
      .set({ status: 'in_progress' })
      .where('id', '=', wo.id)
      .execute();
  }

  /**
   * The assignee hands in the checklist: `assigned`/`in_progress → submitted`. Whether a scan had to come first
   * is MNT's rule (D-081), checked there.
   */
  async submit(tx: TxContext, wo: MaintenanceWorkOrder, result: string | null): Promise<void> {
    if (wo.status !== 'assigned' && wo.status !== 'in_progress') {
      throw conflict('Work order đã nộp hoặc đã xác nhận', `trạng thái ${wo.status}`);
    }
    await tx.db
      .updateTable('work_order')
      .set({ status: 'submitted', result })
      .where('id', '=', wo.id)
      .execute();
  }

  /** FR-QR-03: the checklist was opened by typed code and photo; waits for the BQL confirmation. */
  async flagQrException(tx: TxContext, wo: MaintenanceWorkOrder): Promise<void> {
    await tx.db
      .updateTable('work_order')
      .set({ qr_exception: true })
      .where('id', '=', wo.id)
      .execute();
  }

  /** BQL confirms the submitted result: `submitted → confirmed` (and accepts a QR exception, FR-QR-03). */
  async confirm(tx: TxContext, wo: MaintenanceWorkOrder, actorId: string): Promise<void> {
    if (wo.status !== 'submitted') {
      throw conflict('Work order chưa được nộp để xác nhận', `trạng thái ${wo.status}`);
    }
    await tx.db
      .updateTable('work_order')
      .set({
        status: 'confirmed',
        confirmed_by: actorId,
        ...(wo.qr_exception ? { qr_exception_confirmed_by: actorId } : {}),
      })
      .where('id', '=', wo.id)
      .execute();
  }

  /** FR-MNT-09: the BQL records the contractor's report for them; the contractor has no account. */
  async addContractorRecord(
    tx: TxContext,
    wo: MaintenanceWorkOrder,
    input: NewContractorRecord,
  ): Promise<{ id: string; enteredAt: Date }> {
    // Claim first: once a record points at the file, FILES counts it as taken (AF-014).
    await this.attachments.attach(tx, {
      ownerType: 'work_order',
      ownerId: wo.id,
      callerId: input.enteredBy,
      purpose: 'contractor_report',
      buildingId: wo.building_id,
      fileIds: [input.reportFileId],
      role: 'contractor_report',
    });
    const row = await tx.db
      .insertInto('contractor_record')
      .values({
        work_order_id: wo.id,
        contractor_name: input.contractorName,
        report_file_id: input.reportFileId,
        entered_by: input.enteredBy,
      })
      .returning(['id', 'entered_at'])
      .executeTakeFirstOrThrow();
    return { id: row.id, enteredAt: row.entered_at };
  }

  async contractorRecords(
    tx: TxContext,
    woId: string,
  ): Promise<{ id: string; contractorName: string; reportFileId: string; enteredAt: Date }[]> {
    const rows = await tx.db
      .selectFrom('contractor_record')
      .select(['id', 'contractor_name', 'report_file_id', 'entered_at'])
      .where('work_order_id', '=', woId)
      .orderBy('id')
      .execute();
    return rows.map((r) => ({
      id: r.id,
      contractorName: r.contractor_name,
      reportFileId: r.report_file_id,
      enteredAt: r.entered_at,
    }));
  }

  required<T>(value: T | undefined): T {
    if (value === undefined) throw notFound();
    return value;
  }
}
