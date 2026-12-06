import { type DynamicModule, Module, type OnModuleInit } from '@nestjs/common';
import { type Actor, PolicyPort } from '../../auth';
import { AttachmentPort, FileAccessRegistry } from '../../files';
import { AudienceModule } from '../res';
import { AlertService } from './alert.service';
import { AnnouncementService } from './announcement.service';
import { DeliveryService, SimChannel, SimulatedChannel } from './delivery.service';
import { InboxService } from './inbox.service';
import { NotificationPort, NotificationService } from './notification.port';
import {
  AlertController,
  AnnouncementController,
  UserNotificationController,
} from './ntf.controller';
import { PushChannel } from './push.channel';
import { PushController } from './push.controller';
import { PUSH_CONFIG, PushSender, WebPushSender, readPushSettings } from './push.sender';
import { PushService } from './push.service';
import { ResidencyNotices } from './residency-notices';
import { UserNotificationService } from './user-notification.service';

const OWNER = 'announcement';

/**
 * NTF (layer L2, data-model §6A): announcements, delivery, staff alerts, residency review reminder,
 * Web Push (D-135).
 * Other modules use `NotificationPort` only. `auth` and `files` are the app's module instances
 * (PolicyEnforcer and the file registries live there).
 */
@Module({})
export class NtfModule implements OnModuleInit {
  constructor(
    private readonly access: FileAccessRegistry,
    private readonly attachments: AttachmentPort,
    private readonly policy: PolicyPort,
  ) {}

  static register(auth: DynamicModule, files: DynamicModule): DynamicModule {
    return {
      module: NtfModule,
      imports: [auth, files, AudienceModule],
      controllers: [
        AnnouncementController,
        AlertController,
        PushController,
        UserNotificationController,
      ],
      providers: [
        AnnouncementService,
        AlertService,
        DeliveryService,
        SimulatedChannel,
        { provide: SimChannel, useClass: PushChannel },
        NotificationService,
        { provide: NotificationPort, useExisting: NotificationService },
        PushService,
        UserNotificationService,
        InboxService,
        ResidencyNotices,
        { provide: PushSender, useClass: WebPushSender },
        { provide: PUSH_CONFIG, useFactory: () => readPushSettings() },
      ],
      exports: [NotificationPort],
    };
  }

  /**
   * Who may download a `notice_attachment` file once it is attached: staff who may write notices of
   * its building, and a person a delivery was made to (FR-NTF-07). Anyone else gets the same 404.
   */
  onModuleInit(): void {
    this.access.register(['notice_attachment'], async ({ tx, caller, file }) => {
      const owner = await this.attachments.ownerOf(tx, file.id, OWNER);
      if (!owner) return false;
      const notice = await tx.db
        .selectFrom('announcement')
        .select(['building_id', 'status'])
        .where('id', '=', owner.ownerId)
        .executeTakeFirst();
      if (!notice) return false;
      const actor = caller.actor as Actor | undefined;
      if (!actor) return false;
      const staff = await this.policy.decide(actor, 'announcement.write', {
        type: OWNER,
        id: owner.ownerId,
        buildingId: notice.building_id === null ? undefined : String(notice.building_id),
      });
      if (staff.effect === 'allow') return true;
      if (actor.personId === undefined) return false;
      if (notice.status !== 'published' && notice.status !== 'expired') return false;
      const delivered = await tx.db
        .selectFrom('notice_delivery')
        .select('id')
        .where('announcement_id', '=', owner.ownerId)
        .where('person_id', '=', actor.personId)
        .where('channel', '=', 'in_app')
        .limit(1)
        .executeTakeFirst();
      return delivered !== undefined;
    });
  }
}
