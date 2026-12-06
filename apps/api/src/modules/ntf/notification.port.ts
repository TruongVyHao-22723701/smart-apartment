import { Injectable } from '@nestjs/common';
import type { RoleCode } from '../../auth';
import type { TxContext } from '../../platform';
import { AlertService } from './alert.service';
import { AnnouncementService, type NoticeScope } from './announcement.service';
import type { AlertKind } from './ntf.dto';
import { PushService } from './push.service';
import {
  type NotifyRolesRequest,
  type NotifyUserRequest,
  UserNotificationService,
} from './user-notification.service';

export { noticeScope, type NoticeScope } from './announcement.service';

export interface AnnounceRequest {
  /** `fee` and `adjustment` come from FEE (S08), `urgent` from EMG/TKT, `general` from the rest. */
  /** `NOTICE_KIND.fee`, `.adjustment`, `.urgent` or `.general`. */
  kind: string;
  scope: NoticeScope;
  title: string;
  body: string;
  /** The user on whose behalf the notice goes out (audit actor). */
  createdBy: string;
  validFrom?: Date;
  validUntil?: Date | null;
  feeNoticeId?: string;
  /** Web Push topic of a notice whose kind does not say it: the debt reminder of PAY (D-135). */
  pushTopic?: 'debt';
}

export interface TicketUpdateRequest {
  ticketId: string;
  /** The residency the ticket was reported under. */
  residencyId: string;
  /** Who made the change; `null` = the system. Nobody is told about their own action. */
  actorUserId: string | null;
}

export interface RaiseAlertRequest {
  kind: AlertKind;
  /** What the alert is about, by id only (for example `ticket` + its id). */
  objectType: string;
  objectId: string;
  /** `null` = project level, only holders of a global role get it (AF-013). */
  buildingId: string | null;
  roles: readonly RoleCode[];
  /** Makes the alert once-only: use the date, the period or the due time of the event. */
  slot: string;
}

/**
 * The one door other modules use to tell people something (T08-S04-1/3). Both methods run in the
 * caller's transaction, so the notice or alert commits or rolls back with the business change.
 * Nothing is sent inside these calls: a job sends the external channel later (FR-NTF-05, D-135).
 */
export abstract class NotificationPort {
  /**
   * Publishes a notice to the effective residencies in `scope` now: snapshots the recipients, writes
   * one in-app and one simulated-external delivery row each, and queues `ntf.deliver`. Approval
   * (FR-FEE-07) is the caller's job and must already be done. `title` and `body` are shown to
   * residents: no personal data of others (D-022).
   */
  abstract announce(
    tx: TxContext,
    request: AnnounceRequest,
  ): Promise<{ announcementId: string; recipients: number }>;

  /**
   * Raises a staff alert (AF-011) for the people who hold `roles` in the building today. Idempotent per
   * (kind, object, slot, user). Returns the number of new alerts.
   */
  abstract raiseStaffAlert(tx: TxContext, request: RaiseAlertRequest): Promise<number>;

  /**
   * Tells the reporter of a ticket that it changed, by Web Push only and only if they turned it on
   * (D-135). The message holds no ticket text.
   */
  abstract pushTicketUpdate(tx: TxContext, request: TicketUpdateRequest): Promise<void>;

  /**
   * Personal in-app notification (D-171) to one account, or to the person of a residency in force today.
   * Returns the number of rows written (0 when there is no account, or it is the actor). `title`/`body`
   * are shown as is: no other person's PII, no ID numbers (D-022).
   */
  abstract notifyUser(tx: TxContext, request: NotifyUserRequest): Promise<number>;

  /** The same message to everybody holding one of `roles` in the building (a work queue got an item). */
  abstract notifyRoles(tx: TxContext, request: NotifyRolesRequest): Promise<number>;
}

@Injectable()
export class NotificationService extends NotificationPort {
  constructor(
    private readonly announcements: AnnouncementService,
    private readonly alerts: AlertService,
    private readonly push: PushService,
    private readonly personal: UserNotificationService,
  ) {
    super();
  }

  announce(tx: TxContext, request: AnnounceRequest) {
    return this.announcements.publishNew(tx, request);
  }

  raiseStaffAlert(tx: TxContext, request: RaiseAlertRequest): Promise<number> {
    return this.alerts.raise(tx, request);
  }

  pushTicketUpdate(tx: TxContext, request: TicketUpdateRequest): Promise<void> {
    return this.push.queueTicketUpdate(tx, request);
  }

  notifyUser(tx: TxContext, request: NotifyUserRequest): Promise<number> {
    return this.personal.notifyUser(tx, request);
  }

  notifyRoles(tx: TxContext, request: NotifyRolesRequest): Promise<number> {
    return this.personal.notifyRoles(tx, request);
  }
}
