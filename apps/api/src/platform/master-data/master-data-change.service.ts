import { Injectable } from '@nestjs/common';
import type { TxContext } from '../tx/tx-context';

// Unquoted keys: `deps:check` reads a quoted word as a table of another module.
export const MASTER_DATA_OBJECTS = { asset: true, meter: true, gate: true } as const;
export type MasterDataObject = keyof typeof MASTER_DATA_OBJECTS;
export type MasterDataAction = 'create' | 'update' | 'end';
export type MasterDataStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export interface MasterDataChange {
  id: string;
  objectType: MasterDataObject;
  objectId: string | null;
  buildingId: string;
  action: MasterDataAction;
  proposed: Record<string, unknown>;
  status: MasterDataStatus;
  requestedBy: string;
  createdAt: Date;
}

export interface NewMasterDataChange {
  objectType: MasterDataObject;
  objectId?: string | null;
  buildingId: string;
  action: MasterDataAction;
  proposed: Record<string, unknown>;
  requestedBy: string;
}

export interface ListMasterDataChanges {
  objectType: MasterDataObject;
  status?: MasterDataStatus;
  requestedBy?: string;
  /** Buildings the caller may see; `undefined` = all (global role). */
  buildingIds?: readonly string[];
  afterId?: string;
  limit: number;
}

/**
 * Change requests for the catalogues of assets, meters and gates (CR-001, D-077). The owning module
 * decides who may ask and approve and applies an approved change to its own table; this service only
 * stores the request and its state (table `master_data_change`, platform).
 */
@Injectable()
export class MasterDataChangeService {
  async create(tx: TxContext, input: NewMasterDataChange): Promise<MasterDataChange> {
    const row = await tx.db
      .insertInto('master_data_change')
      .values({
        object_type: input.objectType,
        object_id: input.objectId ?? null,
        building_id: input.buildingId,
        action: input.action,
        proposed: JSON.stringify(input.proposed),
        requested_by: input.requestedBy,
      })
      .returningAll()
      .executeTakeFirstOrThrow();
    return this.view(row);
  }

  async get(
    tx: TxContext,
    id: string,
    objectType: MasterDataObject,
    forUpdate = false,
  ): Promise<MasterDataChange | undefined> {
    let q = tx.db
      .selectFrom('master_data_change')
      .selectAll()
      .where('id', '=', id)
      .where('object_type', '=', objectType);
    if (forUpdate) q = q.forUpdate();
    const row = await q.executeTakeFirst();
    return row && this.view(row);
  }

  async list(tx: TxContext, query: ListMasterDataChanges): Promise<MasterDataChange[]> {
    if (query.buildingIds?.length === 0) return [];
    let q = tx.db
      .selectFrom('master_data_change')
      .selectAll()
      .where('object_type', '=', query.objectType)
      .orderBy('id', 'desc')
      .limit(query.limit);
    if (query.status !== undefined) q = q.where('status', '=', query.status);
    if (query.requestedBy !== undefined) q = q.where('requested_by', '=', query.requestedBy);
    if (query.buildingIds !== undefined) q = q.where('building_id', 'in', [...query.buildingIds]);
    if (query.afterId !== undefined) q = q.where('id', '<', query.afterId);
    return (await q.execute()).map((r) => this.view(r));
  }

  async setStatus(
    tx: TxContext,
    id: string,
    status: MasterDataStatus,
    objectId?: string,
  ): Promise<void> {
    await tx.db
      .updateTable('master_data_change')
      .set({ status, ...(objectId === undefined ? {} : { object_id: objectId }) })
      .where('id', '=', id)
      .execute();
  }

  private view(r: {
    id: string;
    object_type: string;
    object_id: string | null;
    building_id: string;
    action: string;
    proposed: unknown;
    status: MasterDataStatus;
    requested_by: string;
    created_at: Date;
  }): MasterDataChange {
    return {
      id: r.id,
      objectType: r.object_type as MasterDataObject,
      objectId: r.object_id,
      buildingId: r.building_id,
      action: r.action as MasterDataAction,
      proposed: (typeof r.proposed === 'string' ? JSON.parse(r.proposed) : r.proposed) as Record<
        string,
        unknown
      >,
      status: r.status,
      requestedBy: r.requested_by,
      createdAt: r.created_at,
    };
  }
}
