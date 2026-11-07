import { Injectable } from '@nestjs/common';
import { type Actor, PolicyEnforcer } from '../../auth';
import {
  ApprovalPort,
  AuditService,
  Clock,
  IdempotencyService,
  MasterDataChangeService,
  type MasterDataChange,
  TxRunner,
  type TxContext,
} from '../../platform';
import {
  ASSET_CHANGE_SUBJECT,
  BQL_STEP_ROLE,
  DEFAULT_LIMIT,
  ID,
  type RequestInfo,
  badField,
  buildingResource,
  claim,
  conflict,
  dateText,
  decodeCursor,
  encodeCursor,
  finish,
  notFound,
  rolesIn,
  unprocessable,
  visibleBuildings,
  WO_TYPE,
  act,
} from './mnt.common';
import type {
  AssetChangeDto,
  AssetChangeListDto,
  AssetChangeRequestDto,
  AssetDto,
  AssetListDto,
  DecisionDto,
  ListAssetChangesQuery,
  ListAssetsQuery,
} from './mnt.dto';

const A = {
  request: 'asset.request',
  read: 'asset.change_read',
  approve: 'asset.approve',
} as const;
const CATALOGUE_READERS = [act(WO_TYPE, 'read'), 'maintenance_plan.write'] as const;

/**
 * MNT / asset catalogue (FR-MNT-01). An asset is added, edited or ended only through a change request
 * that the BQL head approves (CR-001, D-073, D-077): ending keeps the row (`active = false`, `ended_on`).
 * The request itself lives in `master_data_change` (platform) and is decided on the shared approval
 * service, subject `asset_change`.
 */
@Injectable()
export class AssetService {
  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly changes: MasterDataChangeService,
    private readonly approvals: ApprovalPort,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
    private readonly clock: Clock,
  ) {}

  // ------------------------------------------------------------------ read

  async list(actor: Actor, query: ListAssetsQuery, requestId?: string): Promise<AssetListDto> {
    await this.enforcerAny(actor, CATALOGUE_READERS, requestId);
    const visible = await visibleBuildings(this.enforcer, actor, CATALOGUE_READERS);
    const limit = query.limit ?? DEFAULT_LIMIT;
    if (visible !== 'all' && visible.length === 0) return { items: [], next_cursor: null };
    const rows = await this.tx.run((tx) => {
      let q = tx.db
        .selectFrom('asset')
        .select([
          'id',
          'building_id',
          'area',
          'code',
          'name',
          'active',
          dateText('ended_on').as('ended_on'),
        ])
        .orderBy('id')
        .limit(limit + 1);
      if (visible !== 'all') q = q.where('building_id', 'in', visible);
      if (query.building_id !== undefined) q = q.where('building_id', '=', query.building_id);
      if (query.active !== undefined) q = q.where('active', '=', query.active);
      if (query.cursor !== undefined) q = q.where('id', '>', decodeCursor(query.cursor));
      return q.execute();
    });
    const page = rows.slice(0, limit);
    const items: AssetDto[] = page.map((r) => ({ ...r, ended_on: r.ended_on }));
    return {
      items,
      next_cursor: rows.length > limit ? encodeCursor(page[page.length - 1]!.id) : null,
    };
  }

  /** The caller must hold at least one of `actions` (route-level check, 403 otherwise). */
  private async enforcerAny(
    actor: Actor,
    actions: readonly string[],
    requestId?: string,
  ): Promise<void> {
    let last: unknown;
    for (const action of actions) {
      try {
        await this.enforcer.authorizeAction(actor, action, requestId);
        return;
      } catch (e) {
        last = e;
      }
    }
    throw last;
  }

  // ---------------------------------------------------------------- request

  /** `POST /asset-changes` (asset.request): a Kỹ thuật proposes a new asset, a change or its end. */
  async request(
    actor: Actor,
    input: AssetChangeRequestDto,
    req: RequestInfo,
  ): Promise<AssetChangeDto> {
    await this.enforcer.authorizeAction(actor, A.request, req.requestId);
    let buildingId: string;
    let assetId: string | null = null;
    const proposed: Record<string, unknown> = {};
    if (input.action === 'create') {
      if (input.building_id === undefined) throw badField('building_id', 'required');
      if (input.code === undefined) throw badField('code', 'required');
      if (input.name === undefined) throw badField('name', 'required');
      buildingId = input.building_id;
      Object.assign(proposed, { code: input.code, name: input.name, area: input.area ?? null });
    } else {
      if (input.asset_id === undefined) throw badField('asset_id', 'required');
      const asset = await this.tx.run((tx) => this.loadAsset(tx, input.asset_id as string));
      if (!asset) throw notFound();
      buildingId = asset.building_id;
      assetId = asset.id;
      if (input.action === 'update') {
        if (input.name === undefined && input.area === undefined)
          throw badField('name', 'nothing_to_change');
        if (input.code !== undefined) throw badField('code', 'immutable');
        if (input.name !== undefined) proposed.name = input.name;
        if (input.area !== undefined) proposed.area = input.area;
      }
    }
    await this.enforcer.authorize(
      actor,
      A.request,
      buildingResource('asset', assetId ?? '0', buildingId),
      req.requestId,
    );
    const id = await this.tx.run(async (tx) => {
      const replay = await claim(this.idempotency, tx, actor, req, input);
      if (replay !== undefined) return replay;
      if (input.action === 'create') {
        const dup = await tx.db
          .selectFrom('asset')
          .select('id')
          .where('building_id', '=', buildingId)
          .where('code', '=', input.code as string)
          .executeTakeFirst();
        if (dup) throw conflict('ASSET_CODE_TAKEN', 'Mã thiết bị đã có trong tòa này');
      } else {
        const asset = await this.loadAsset(tx, assetId as string, true);
        if (!asset?.active) throw conflict('ASSET_ENDED', 'Thiết bị đã ngừng hiệu lực');
      }
      const change = await this.changes.create(tx, {
        objectType: 'asset',
        objectId: assetId,
        buildingId,
        action: input.action,
        proposed,
        requestedBy: actor.userId,
      });
      await this.approvals.create(tx, {
        subjectType: ASSET_CHANGE_SUBJECT,
        subjectId: change.id,
        buildingId,
        stepRole: BQL_STEP_ROLE,
        requestedBy: actor.userId,
      });
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'asset_change.request',
        objectType: ASSET_CHANGE_SUBJECT,
        objectId: change.id,
        buildingId,
        after: { action: input.action, asset_id: assetId },
        correlationId: req.requestId,
      });
      await finish(this.idempotency, tx, req, 201, change.id);
      return change.id;
    });
    return this.tx.run(async (tx) => this.dto(await this.mustGet(tx, id)));
  }

  // ------------------------------------------------------------------ queue

  /** The requester sees their own requests; the BQL head sees those of their buildings (`status` filters). */
  async listChanges(
    actor: Actor,
    query: ListAssetChangesQuery,
    requestId?: string,
  ): Promise<AssetChangeListDto> {
    await this.enforcer.authorizeAction(actor, A.read, requestId);
    const mayApprove = (await this.enforcer.scopeFor(actor, A.approve)).kind !== 'none';
    const visible = await visibleBuildings(this.enforcer, actor, [A.read]);
    const limit = query.limit ?? DEFAULT_LIMIT;
    const rows = await this.tx.run((tx) =>
      this.changes.list(tx, {
        objectType: 'asset',
        status: query.status,
        requestedBy: mayApprove ? undefined : actor.userId,
        buildingIds: visible === 'all' ? undefined : visible,
        afterId: query.cursor === undefined ? undefined : decodeCursor(query.cursor),
        limit: limit + 1,
      }),
    );
    const page = rows.slice(0, limit);
    return {
      items: page.map((r) => this.dto(r)),
      next_cursor: rows.length > limit ? encodeCursor(page[page.length - 1]!.id) : null,
    };
  }

  /** `POST /asset-changes/{id}/approve` (asset.approve): the BQL head decides; the maker cannot (D-075). */
  async decide(
    actor: Actor,
    id: string,
    input: DecisionDto,
    req: RequestInfo,
  ): Promise<AssetChangeDto> {
    const ref = await this.enforcer.authorizeObject(
      actor,
      A.approve,
      async () => {
        if (!ID.test(id)) return undefined;
        const c = await this.tx.run((tx) => this.changes.get(tx, id, 'asset'));
        return c && buildingResource(ASSET_CHANGE_SUBJECT, c.id, c.buildingId);
      },
      req.requestId,
    );
    const decision = input.decision ?? 'approved';
    if (decision === 'rejected' && !input.reason?.trim())
      throw unprocessable('REASON_REQUIRED', 'Từ chối cần nêu lý do', 'reason');
    await this.tx.run(async (tx) => {
      const replay = await claim(this.idempotency, tx, actor, req, { id, ...input });
      if (replay !== undefined) return;
      const change = await this.changes.get(tx, id, 'asset', true);
      if (!change) throw notFound();
      if (change.status !== 'pending')
        throw conflict('CHANGE_NOT_PENDING', 'Đề nghị không còn chờ duyệt');
      const step = (
        await this.approvals.listForSubject(tx, {
          subjectType: ASSET_CHANGE_SUBJECT,
          subjectId: change.id,
        })
      ).find((a) => a.status === 'pending' && a.step === 1);
      if (!step) throw conflict('APPROVAL_NOT_PENDING', 'Đề nghị không có bước duyệt đang chờ');
      const result = await this.approvals.decide(tx, {
        approvalId: step.id,
        decision,
        actor: { userId: actor.userId, roles: rolesIn(actor, ref.buildingId as string) },
        reason: input.reason,
      });
      if (decision === 'rejected') {
        await this.changes.setStatus(tx, change.id, 'rejected');
      } else {
        // The catalogue is decided by the BQL head alone (matrix: no asset approve_bqt): a BQT step the
        // switch added is withdrawn with a reason instead of leaving the request pending for good.
        if (!result.chainApproved) {
          await this.approvals.cancelPending(
            tx,
            { subjectType: ASSET_CHANGE_SUBJECT, subjectId: change.id },
            { userId: actor.userId, reason: 'Danh mục thiết bị do BQL duyệt, không qua BQT' },
          );
        }
        const assetId = await this.apply(tx, change);
        await this.changes.setStatus(tx, change.id, 'approved', assetId);
      }
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: `asset_change.${decision === 'approved' ? 'approve' : 'reject'}`,
        objectType: ASSET_CHANGE_SUBJECT,
        objectId: change.id,
        buildingId: change.buildingId,
        after: { action: change.action, separation_waived: result.separationWaived },
        correlationId: req.requestId,
      });
      await finish(this.idempotency, tx, req, 200, change.id);
    });
    return this.tx.run(async (tx) => this.dto(await this.mustGet(tx, id)));
  }

  /** Applies an approved change to `asset`; returns the asset id. */
  private async apply(tx: TxContext, c: MasterDataChange): Promise<string> {
    const p = c.proposed as { code?: string; name?: string; area?: string | null };
    if (c.action === 'create') {
      const dup = await tx.db
        .selectFrom('asset')
        .select('id')
        .where('building_id', '=', c.buildingId)
        .where('code', '=', p.code as string)
        .executeTakeFirst();
      if (dup) throw conflict('ASSET_CODE_TAKEN', 'Mã thiết bị đã có trong tòa này');
      const row = await tx.db
        .insertInto('asset')
        .values({
          building_id: c.buildingId,
          code: p.code as string,
          name: p.name as string,
          area: p.area ?? null,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      return row.id;
    }
    const asset = await this.loadAsset(tx, c.objectId as string, true);
    if (!asset?.active) throw conflict('ASSET_ENDED', 'Thiết bị đã ngừng hiệu lực');
    if (c.action === 'update') {
      await tx.db
        .updateTable('asset')
        .set({
          ...(p.name === undefined ? {} : { name: p.name }),
          ...(p.area === undefined ? {} : { area: p.area }),
        })
        .where('id', '=', asset.id)
        .execute();
    } else {
      await tx.db
        .updateTable('asset')
        .set({ active: false, ended_on: this.clock.today() })
        .where('id', '=', asset.id)
        .execute();
    }
    return asset.id;
  }

  async loadAsset(tx: TxContext, id: string, forUpdate = false) {
    if (!ID.test(id)) return undefined;
    let q = tx.db
      .selectFrom('asset')
      .select(['id', 'building_id', 'area', 'code', 'name', 'active'])
      .where('id', '=', id);
    if (forUpdate) q = q.forUpdate();
    return q.executeTakeFirst();
  }

  private async mustGet(tx: TxContext, id: string): Promise<MasterDataChange> {
    const c = await this.changes.get(tx, id, 'asset');
    if (!c) throw notFound();
    return c;
  }

  private dto(c: MasterDataChange): AssetChangeDto {
    return {
      id: c.id,
      asset_id: c.objectId,
      building_id: c.buildingId,
      action: c.action,
      proposed: c.proposed,
      status: c.status,
      requested_by: c.requestedBy,
      created_at: c.createdAt.toISOString(),
    };
  }
}
