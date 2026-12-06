import { Injectable, type OnModuleInit } from '@nestjs/common';
import { StaffDirectoryPort } from '../../auth';
import {
  type CardChangedPayload,
  EventBus,
  type HouseholdRequestChangedPayload,
  type ResidencyDecidedPayload,
  type ResidencyRequestedPayload,
  type TxContext,
  type VehicleDecidedPayload,
} from '../../platform';
import { UserNotificationService } from './user-notification.service';

const STAFF_RESIDENCY_LINK = '/res';
const STAFF_HOUSEHOLD_LINK = '/households';
const RESIDENT_HOUSEHOLD_LINK = '/household';
const RESIDENT_VEHICLE_LINK = '/vehicles';
const RESIDENT_CARD_LINK = '/vehicles';

/**
 * Personal notifications of residency approvals and household declarations (D-171). RES publishes the
 * events in its own transaction (it may not import NTF), so a notification exists exactly when the
 * change was committed. Texts hold no names and no citizen ids (D-022).
 */
@Injectable()
export class ResidencyNotices implements OnModuleInit {
  constructor(
    private readonly events: EventBus,
    private readonly notifications: UserNotificationService,
    private readonly staff: StaffDirectoryPort,
  ) {}

  onModuleInit(): void {
    this.events.subscribe('ResidencyRequested', (tx, p) => this.requested(tx, p));
    this.events.subscribe('ResidencyDecided', (tx, p) => this.decided(tx, p));
    this.events.subscribe('HouseholdRequestChanged', (tx, p) => this.household(tx, p));
    this.events.subscribe('VehicleDecided', (tx, p) => this.vehicle(tx, p));
    this.events.subscribe('CardChanged', (tx, p) => this.card(tx, p));
  }

  private async requested(tx: TxContext, p: ResidencyRequestedPayload): Promise<void> {
    await this.notifications.notifyRoles(tx, {
      roles: ['BQL_HEAD'],
      buildingId: p.buildingId,
      kind: 'residency_pending',
      title: 'Có quan hệ cư trú chờ duyệt',
      body: 'Mở trang Cư trú, mục chờ duyệt.',
      link: STAFF_RESIDENCY_LINK,
      actorUserId: p.actorUserId,
    });
  }

  private async decided(tx: TxContext, p: ResidencyDecidedPayload): Promise<void> {
    const approved = p.status === 'active';
    const title = approved ? 'Quan hệ cư trú đã được duyệt' : 'Quan hệ cư trú bị từ chối';
    const body = approved ? 'Ban quản lý đã duyệt.' : `Lý do: ${p.reason ?? ''}`;
    for (const userId of await this.staff.accountIdsOfPerson(tx, p.personId)) {
      await this.notifications.notifyUser(tx, {
        userId,
        kind: 'residency_decision',
        title,
        body,
        link: RESIDENT_HOUSEHOLD_LINK,
        actorUserId: p.actorUserId,
      });
    }
    await this.notifications.notifyUser(tx, {
      userId: p.createdByUserId,
      kind: 'residency_decision',
      title,
      body,
      link: STAFF_RESIDENCY_LINK,
      actorUserId: p.actorUserId,
    });
  }

  private async household(tx: TxContext, p: HouseholdRequestChangedPayload): Promise<void> {
    const common = { kind: 'household_request', actorUserId: p.actorUserId };
    if (p.status === 'submitted' || p.status === 'verified') {
      await this.notifications.notifyRoles(tx, {
        ...common,
        roles: [p.status === 'submitted' ? 'ADMIN_CSKH' : 'BQL_HEAD'],
        buildingId: p.buildingId,
        title:
          p.status === 'submitted'
            ? 'Có hồ sơ khai báo cư trú chờ kiểm'
            : 'Có hồ sơ khai báo cư trú chờ duyệt',
        body: `Hồ sơ #${p.requestId}.`,
        link: STAFF_HOUSEHOLD_LINK,
      });
    }
    if (p.status === 'submitted') return;
    const message = {
      verified: ['Hồ sơ khai báo cư trú đã được kiểm', 'Đang chờ Ban quản lý duyệt.'],
      approved: ['Hồ sơ khai báo cư trú đã được duyệt', 'Thành viên hộ đã có quan hệ cư trú.'],
      rejected: ['Hồ sơ khai báo cư trú bị trả lại', 'Mở trang Hộ của tôi để xem lý do.'],
    }[p.status] as [string, string];
    await this.notifications.notifyUser(tx, {
      ...common,
      userId: p.requesterUserId,
      title: message[0],
      body: message[1],
      link: RESIDENT_HOUSEHOLD_LINK,
    });
  }

  /** G1: the resident who registered the vehicle. No plate in the text (D-022). */
  private async vehicle(tx: TxContext, p: VehicleDecidedPayload): Promise<void> {
    const text = {
      approved: ['Xe của bạn đã được duyệt', 'Ban quản lý đã duyệt đăng ký xe.'],
      rejected: ['Đăng ký xe bị từ chối', `Lý do: ${p.reason ?? ''}`],
      ended: [
        'Xe đã ngừng hiệu lực',
        'Ban quản lý đã ngừng đăng ký xe; thẻ gắn với xe cũng hết hạn.',
      ],
    }[p.status] as [string, string];
    await this.notifications.notifyUser(tx, {
      residencyId: p.residencyId,
      kind: 'vehicle_decision',
      title: text[0],
      body: text[1],
      link: RESIDENT_VEHICLE_LINK,
      actorUserId: p.actorUserId,
    });
  }

  /** LC-03: the resident of the relation; no card number in the text (D-022). */
  private async card(tx: TxContext, p: CardChangedPayload): Promise<void> {
    const what = p.kind === 'vehicle_card' ? 'Thẻ xe' : 'Thẻ cư dân';
    const text = {
      issued: [`${what} đã được cấp`, 'Nhận thẻ tại quầy Ban quản lý.'],
      locked: [`${what} đã bị khóa`, 'Liên hệ Ban quản lý nếu cần mở lại hoặc cấp lại.'],
      lost: [`${what} đã được báo mất`, 'Thẻ cũ không còn dùng được ở cổng.'],
    }[p.status] as [string, string];
    await this.notifications.notifyUser(tx, {
      residencyId: p.residencyId,
      kind: 'card_change',
      title: text[0],
      body: text[1],
      link: RESIDENT_CARD_LINK,
      actorUserId: p.actorUserId,
    });
  }
}
