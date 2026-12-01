import { type DynamicModule, Module, type OnModuleInit } from '@nestjs/common';
import { type Actor, PolicyPort } from '../../auth';
import { AttachmentPort, FileAccessRegistry } from '../../files';
import { WorkOrderService } from '../tkt';
import { CONTRACTOR_TYPE, TICKET_TYPE, WO_TYPE, act } from './mnt.common';
import { AssetQrController } from './asset-qr.controller';
import { AssetQrService, MNT_HASH_KEY } from './asset-qr.service';
import { ShiftSettings } from './asset-qr.settings';
import { AssetService } from './asset.service';
import { MntJobsService } from './mnt-jobs.service';
import { MntController } from './mnt.controller';
import { MaintenanceFileReferences } from './mnt.files';
import { PlanService } from './plan.service';
import { TaskService } from './task.service';

/**
 * MNT (layer L3, data-model §6A): assets, plans, tasks, checklist results; work orders go through TKT
 * (MNT → TKT, the one sideways edge), and equipment QR (S15, FR-QR-01…03). `auth`, `files`, `tkt`, `ntf` and `cfg`
 * (shift windows) are the app's module instances; `hashKey` is the app hash key (domain-separated HMAC, QR codes).
 */
@Module({})
export class MntModule implements OnModuleInit {
  constructor(
    private readonly access: FileAccessRegistry,
    private readonly attachments: AttachmentPort,
    private readonly policy: PolicyPort,
    private readonly workOrders: WorkOrderService,
  ) {}

  static register(
    auth: DynamicModule,
    files: DynamicModule,
    tkt: DynamicModule,
    ntf: DynamicModule,
    cfg: DynamicModule,
    hashKey: Buffer,
  ): DynamicModule {
    return {
      module: MntModule,
      imports: [auth, files, tkt, ntf, cfg],
      controllers: [MntController, AssetQrController],
      providers: [
        AssetService,
        PlanService,
        TaskService,
        MntJobsService,
        MaintenanceFileReferences,
        AssetQrService,
        ShiftSettings,
        { provide: MNT_HASH_KEY, useValue: hashKey },
      ],
    };
  }

  /**
   * Who may download a checklist photo or a contractor report of a work order: the BQL of its building
   * (those who may confirm it) and the Kỹ thuật it is assigned to. Anyone else gets the same 404 as for
   * a missing file.
   */
  onModuleInit(): void {
    const resolve =
      (purposeAction: string) =>
      async ({
        tx,
        caller,
        file,
      }: Parameters<Parameters<FileAccessRegistry['register']>[1]>[0]) => {
        const owner = await this.attachments.ownerOf(tx, file.id, WO_TYPE);
        const actor = caller.actor as Actor | undefined;
        if (!owner || !actor) return false;
        const wo = await this.workOrders.get(tx, owner.ownerId);
        if (!wo) return false;
        const res = { type: WO_TYPE, id: wo.id, buildingId: wo.building_id };
        if ((await this.policy.decide(actor, purposeAction, res)).effect !== 'allow') return false;
        if (
          (await this.policy.decide(actor, act(TICKET_TYPE, 'confirm_handover'), res)).effect ===
          'allow'
        )
          return true;
        return wo.assignee_id === actor.userId;
      };
    this.access.register(['checklist_photo'], resolve(act(WO_TYPE, 'read')));
    this.access.register(['contractor_report'], resolve(act(CONTRACTOR_TYPE, 'write')));
  }
}
