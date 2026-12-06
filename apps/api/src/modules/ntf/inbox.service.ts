import { Injectable } from '@nestjs/common';
import { type Actor, PolicyPort } from '../../auth';
import { TxRunner } from '../../platform';
import { AnnouncementService } from './announcement.service';
import type { ListMyNotificationsQuery, NotificationListDto, UnreadCountDto } from './ntf.dto';
import { UserNotificationService } from './user-notification.service';

/**
 * What the bell and the notification page show: building notices sent to a resident (FR-NTF-03/05,
 * only for a caller who may read them) plus the caller's personal notifications (D-171).
 */
@Injectable()
export class InboxService {
  constructor(
    private readonly tx: TxRunner,
    private readonly policy: PolicyPort,
    private readonly announcements: AnnouncementService,
    private readonly personal: UserNotificationService,
  ) {}

  private async readsNotices(actor: Actor): Promise<boolean> {
    if (actor.personId === undefined) return false;
    return (await this.policy.decide(actor, 'announcement.read_own')).effect === 'allow';
  }

  async mine(actor: Actor, query: ListMyNotificationsQuery): Promise<NotificationListDto> {
    const personal = await this.personal.page(actor, query);
    const notices = (await this.readsNotices(actor))
      ? await this.announcements.myNotices(actor)
      : { items: [], unread_count: 0 };
    const own = await this.tx.run((tx) => this.personal.unreadCount(tx, actor.userId));
    return { items: notices.items, personal, unread_count: notices.unread_count + own };
  }

  async unreadCount(actor: Actor): Promise<UnreadCountDto> {
    const notices = (await this.readsNotices(actor))
      ? await this.announcements.unreadNoticeCount(actor)
      : 0;
    const own = await this.tx.run((tx) => this.personal.unreadCount(tx, actor.userId));
    return { unread_count: notices + own };
  }

  markRead(actor: Actor, id: string) {
    return this.personal.markRead(actor, id);
  }

  markAllRead(actor: Actor) {
    return this.personal.markAllRead(actor);
  }
}
