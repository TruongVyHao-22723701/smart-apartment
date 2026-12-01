import { createHash, createHmac, randomBytes } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { type Actor, PolicyEnforcer, PolicyPort } from '../../auth';
import { AttachmentPort } from '../../files';
import {
  AppError,
  AuditService,
  Clock,
  IdempotencyService,
  TxRunner,
  type TxContext,
  normalizeEndpoint,
  requestHash,
} from '../../platform';
import { WorkOrderService, type MaintenanceWorkOrder } from '../tkt';
import type {
  AssetManualScanDto,
  AssetQrDto,
  AssetScanDto,
  AssetScanResultDto,
} from './asset-qr.dto';
import { ShiftSettings } from './asset-qr.settings';
import {
  ID,
  type RequestInfo,
  WO_TYPE,
  buildingResource,
  claim,
  conflict,
  dateText,
  finish,
  notFound,
} from './mnt.common';

export const MNT_HASH_KEY = Symbol('MNT_HASH_KEY');
/** Attachment role of the photo taken instead of a scan (FR-QR-03). */
export const MANUAL_PHOTO_ROLE = 'qr_manual';

const SCAN = 'asset_qr.scan';
const ASSET_TYPE = 'asset';
/** Open tasks looked at when a scan does not name a work order (oldest due date first). */
const CANDIDATES = 100;

const hashToken = (token: string) => createHash('sha256').update(token, 'utf8').digest('hex');

type Refusal =
  | 'unknown_code'
  | 'replaced_code'
  | 'own_code'
  | 'work_order_unknown'
  | 'no_work_order'
  | 'no_scope'
  | 'not_assigned'
  | 'wrong_asset'
  | 'work_order_closed'
  | 'outside_shift';

/** Thrown inside the transaction, so nothing of the refused call is kept; audited after the rollback. */
class ScanRefused extends Error {
  constructor(
    readonly reason: Refusal,
    readonly context: { assetId?: string; buildingId?: string; workOrderId?: string } = {},
  ) {
    super(reason);
  }
}

interface Task {
  id: string;
  asset_id: string;
  asset_code: string;
  due_date: string;
  shift: string | null;
}

/** What the idempotency table keeps of an issued code: never the code itself. */
type StoredQr = Omit<AssetQrDto, 'token'>;

/**
 * Equipment QR (FR-QR-01…03). A scan opens a checklist only for the assignee of the work order, on the asset of its
 * task, inside the shift hours of its due day (or of a later day once overdue), and starts the work order
 * (SD-08: `assigned → in_progress`), without which the checklist cannot be handed in. Every refusal answers the
 * same error and is audited as `qr.asset_denied` with the real reason. A scan stands for presence at the equipment,
 * so the assignee of open work on an asset gets no code of it, and nobody scans a code they issued.
 */
@Injectable()
export class AssetQrService {
  private readonly log = new Logger('asset-qr');

  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly policy: PolicyPort,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
    private readonly attachments: AttachmentPort,
    private readonly workOrders: WorkOrderService,
    private readonly shifts: ShiftSettings,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(MNT_HASH_KEY) private readonly hashKey: Buffer,
  ) {}

  /** `POST /assets/{id}/qr` (FR-QR-01): a new code; the previous one stops working. */
  async issue(actor: Actor, assetId: string, req: RequestInfo): Promise<AssetQrDto> {
    await this.enforcer.authorizeObject(
      actor,
      'maintenance_plan.write',
      async () => {
        if (!ID.test(assetId)) return undefined;
        const a = await this.tx.run((tx) =>
          tx.db
            .selectFrom('asset')
            .select(['id', 'building_id'])
            .where('id', '=', assetId)
            .executeTakeFirst(),
        );
        return a && buildingResource(ASSET_TYPE, a.id, a.building_id);
      },
      req.requestId,
    );
    return this.tx.run(async (tx) => {
      // Before the replay: an issuer who has been given the work since does not get the code again.
      const open = await this.openTasks(tx, assetId).execute();
      const taskIds = open.map((t) => t.id);
      if (await this.workOrders.holdsOpen(tx, taskIds, actor.userId))
        throw new AppError(
          403,
          'QR_ISSUE_ASSIGNEE',
          'Bạn đang được giao việc trên thiết bị này nên không được tạo mã',
          'Nhờ Ban quản lý hoặc Kỹ thuật khác tạo mã.',
        );
      const key = req.idempotencyKey;
      if (key !== undefined) {
        const c = await this.idempotency.claim(tx, {
          key,
          userId: actor.userId,
          endpoint: normalizeEndpoint(req.method, req.url),
          requestHash: requestHash({ asset_id: assetId }),
        });
        if (c.kind === 'replay') {
          const kept = c.body as StoredQr;
          return { ...kept, token: this.derive(actor.userId, key, kept.created_at) };
        }
      }
      // The row lock orders two replacements of the same asset.
      const asset = await tx.db
        .selectFrom('asset')
        .select(['id', 'code', 'building_id', 'active'])
        .where('id', '=', assetId)
        .forUpdate()
        .executeTakeFirst();
      if (!asset) throw notFound();
      if (!asset.active) throw conflict('ASSET_ENDED', 'Thiết bị đã ngừng sử dụng');
      const now = this.clock.now();
      const createdAt = now.toISOString();
      const token =
        key === undefined
          ? randomBytes(16).toString('base64url')
          : this.derive(actor.userId, key, createdAt);
      const old = await tx.db
        .updateTable('asset_qr')
        .set({ active: false, deactivated_at: now })
        .where('asset_id', '=', asset.id)
        .where('active', '=', true)
        .returning('id')
        .execute();
      const row = await tx.db
        .insertInto('asset_qr')
        .values({
          asset_id: asset.id,
          token_hash: hashToken(token),
          created_by: actor.userId,
          created_at: now,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'asset_qr.generate',
        objectType: ASSET_TYPE,
        objectId: asset.id,
        buildingId: asset.building_id,
        after: { qr_id: row.id, replaced_qr_id: old[0]?.id ?? null },
        correlationId: req.requestId,
      });
      const stored: StoredQr = {
        id: row.id,
        asset_id: asset.id,
        asset_code: asset.code,
        created_at: createdAt,
      };
      if (key !== undefined) await this.idempotency.complete(tx, key, 201, stored);
      return { ...stored, token };
    });
  }

  /**
   * `POST /asset-scans` (FR-QR-02): starts the work order (a second scan changes nothing; audited) and answers its
   * reference.
   */
  async scan(actor: Actor, input: AssetScanDto, req: RequestInfo): Promise<AssetScanResultDto> {
    await this.enforcer.authorizeAction(actor, SCAN, req.requestId);
    return this.guarded(actor, req, false, async (tx) => {
      const asked = input.work_order_id;
      const code = await tx.db
        .selectFrom('asset_qr as q')
        .innerJoin('asset as a', 'a.id', 'q.asset_id')
        .select(['q.asset_id', 'q.active', 'q.created_by', 'a.building_id'])
        .where('q.token_hash', '=', hashToken(input.token))
        .executeTakeFirst();
      if (!code) throw new ScanRefused('unknown_code', { workOrderId: asked });
      const context = {
        assetId: code.asset_id,
        buildingId: code.building_id,
        workOrderId: asked,
      };
      if (!code.active) throw new ScanRefused('replaced_code', context);
      if (code.created_by === actor.userId) throw new ScanRefused('own_code', context);

      const ids = asked === undefined ? await this.openWorkOrders(tx, code.asset_id) : [asked];
      let refusal: Refusal = asked === undefined ? 'no_work_order' : 'work_order_unknown';
      for (const id of ids) {
        const wo = ID.test(id) ? await this.workOrders.get(tx, id) : undefined;
        if (!wo) continue;
        const task = await this.taskOf(tx, wo);
        const same = task.asset_id === code.asset_id;
        let held = wo;
        let why = await this.check(tx, actor, held, task, same);
        if (why === undefined) {
          // Lock before starting and look again: the checklist may have been handed in meanwhile.
          held = this.workOrders.required(await this.workOrders.get(tx, wo.id, true));
          why = await this.check(tx, actor, held, task, same);
        }
        if (why === undefined) {
          await this.workOrders.start(tx, held);
          await this.audit.record(tx, {
            actorUserId: actor.userId,
            action: 'qr.asset_scan',
            objectType: WO_TYPE,
            objectId: wo.id,
            buildingId: wo.building_id,
            after: { manual: false, asset_id: task.asset_id },
            correlationId: req.requestId,
          });
          return result(held, task, held.qr_exception);
        }
        // "Mine, but not now" says more than "somebody else's".
        if (refusal !== 'outside_shift') refusal = why;
      }
      throw new ScanRefused(refusal, context);
    });
  }

  /**
   * `POST /asset-scans/manual` (FR-QR-03): damaged code. Same conditions as a scan, with the typed asset code and a
   * photo; the work order is flagged and the BQL confirmation of the work order records who accepted the exception.
   */
  async manual(
    actor: Actor,
    input: AssetManualScanDto,
    req: RequestInfo,
  ): Promise<AssetScanResultDto> {
    await this.enforcer.authorizeAction(actor, SCAN, req.requestId);
    return this.guarded(actor, req, true, async (tx) => {
      const replay = await claim(this.idempotency, tx, actor, req, input);
      const wo = await this.workOrders.get(tx, replay ?? input.work_order_id, true);
      if (!wo) {
        throw new ScanRefused('work_order_unknown', { workOrderId: input.work_order_id });
      }
      const task = await this.taskOf(tx, wo);
      if (replay !== undefined) return result(wo, task, wo.qr_exception);
      const matches = task.asset_code.toLowerCase() === input.asset_code.toLowerCase();
      const why = await this.check(tx, actor, wo, task, matches);
      if (why !== undefined) {
        throw new ScanRefused(why, {
          assetId: task.asset_id,
          buildingId: wo.building_id,
          workOrderId: wo.id,
        });
      }
      await this.attachments.attach(tx, {
        ownerType: WO_TYPE,
        ownerId: wo.id,
        callerId: actor.userId,
        purpose: 'checklist_photo',
        buildingId: wo.building_id,
        fileIds: [input.photo_file_id],
        role: MANUAL_PHOTO_ROLE,
      });
      await this.workOrders.start(tx, wo);
      await this.workOrders.flagQrException(tx, wo);
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'qr.asset_scan',
        objectType: WO_TYPE,
        objectId: wo.id,
        buildingId: wo.building_id,
        after: { manual: true, asset_id: task.asset_id, photo_file_id: input.photo_file_id },
        correlationId: req.requestId,
      });
      await finish(this.idempotency, tx, req, 200, wo.id);
      return result(wo, task, true);
    });
  }

  // --------------------------------------------------------------- helpers

  private async check(
    tx: TxContext,
    actor: Actor,
    wo: MaintenanceWorkOrder,
    task: Task,
    sameAsset: boolean,
  ): Promise<Refusal | undefined> {
    const resource = buildingResource(WO_TYPE, wo.id, wo.building_id);
    if ((await this.policy.decide(actor, SCAN, resource)).effect !== 'allow') return 'no_scope';
    if (wo.assignee_id !== actor.userId) return 'not_assigned';
    if (!sameAsset) return 'wrong_asset';
    if (wo.status !== 'assigned' && wo.status !== 'in_progress') return 'work_order_closed';
    const inShift = await this.shifts.isInShift(
      tx,
      wo.shift ?? task.shift,
      task.due_date,
      wo.building_id,
      this.clock.now(),
    );
    return inShift ? undefined : 'outside_shift';
  }

  /** The asset's tasks that are not handed in yet. */
  private openTasks(tx: TxContext, assetId: string) {
    return tx.db
      .selectFrom('maintenance_task')
      .select('id')
      .where('asset_id', '=', assetId)
      .where('status', 'in', ['due', 'assigned', 'overdue']);
  }

  private async openWorkOrders(tx: TxContext, assetId: string): Promise<string[]> {
    const tasks = await this.openTasks(tx, assetId).orderBy('due_date').limit(CANDIDATES).execute();
    const byTask = await this.workOrders.idsByTask(
      tx,
      tasks.map((t) => t.id),
    );
    return tasks.flatMap((t) => byTask.get(t.id) ?? []);
  }

  private async taskOf(tx: TxContext, wo: MaintenanceWorkOrder): Promise<Task> {
    const row = await tx.db
      .selectFrom('maintenance_task as t')
      .innerJoin('asset as a', 'a.id', 't.asset_id')
      .select([
        't.id',
        't.asset_id',
        'a.code as asset_code',
        dateText('t.due_date').as('due_date'),
        't.shift',
      ])
      .where('t.id', '=', wo.maintenance_task_id as string)
      .executeTakeFirst();
    if (!row) throw notFound();
    return row;
  }

  private async guarded<T>(
    actor: Actor,
    req: RequestInfo,
    manual: boolean,
    work: (tx: TxContext) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.tx.run(work);
    } catch (err) {
      if (!(err instanceof ScanRefused)) throw err;
      const { assetId, buildingId, workOrderId } = err.context;
      try {
        await this.tx.run((tx) =>
          this.audit.record(tx, {
            actorUserId: actor.userId,
            action: 'qr.asset_denied',
            objectType: ASSET_TYPE,
            objectId: assetId,
            buildingId,
            // Never the scanned content.
            after: {
              reason: err.reason,
              manual,
              work_order_id: workOrderId ?? null,
            },
            correlationId: req.requestId,
          }),
        );
      } catch (auditErr) {
        // A broken audit write must not turn a refusal into a pass or a 500.
        this.log.error(`qr.asset_denied audit failed: ${(auditErr as Error).message}`);
      }
      throw new AppError(
        403,
        'QR_SCAN_DENIED',
        'Không mở được checklist',
        'Kiểm tra công việc được giao, đúng thiết bị và đúng ca.',
      );
    }
  }

  /** 128 bits of HMAC, so a replay of the same Idempotency-Key rebuilds the code without it ever being stored. */
  private derive(userId: string, idempotencyKey: string, createdAt: string): string {
    return createHmac('sha256', this.hashKey)
      .update(`mnt.asset-qr:${userId}:${createdAt}:${idempotencyKey}`)
      .digest()
      .subarray(0, 16)
      .toString('base64url');
  }
}

const result = (
  wo: MaintenanceWorkOrder,
  task: Task,
  qrException: boolean,
): AssetScanResultDto => ({
  work_order_id: wo.id,
  task_id: task.id,
  asset_id: task.asset_id,
  asset_code: task.asset_code,
  qr_exception: qrException,
});
