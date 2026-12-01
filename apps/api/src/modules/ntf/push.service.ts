import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import type { Actor } from '../../auth';
import {
  AppError,
  AuditService,
  Clock,
  EventBus,
  JobQueuePort,
  JobWorker,
  TxRunner,
  type ClaimedJob,
  type JobResult,
  type ResidencyEndedPayload,
  type TxContext,
} from '../../platform';
import { AudiencePort } from '../res';
import {
  MAX_DELIVERY_ATTEMPTS,
  RETRY_BACKOFF_MINUTES,
  badField,
  type RequestInfo,
} from './ntf.common';
import type { CreatePushSubscriptionDto, PushConfigDto, PushStateDto } from './push.dto';
import {
  PUSH_CONFIG,
  PushSender,
  base64urlLength,
  isPushEndpoint,
  type PushPayload,
  type PushSettings,
  type PushTarget,
} from './push.sender';

export const PUSH_JOB = 'ntf.push';
/** Devices one person keeps; the oldest goes when another one is added. */
export const MAX_SUBSCRIPTIONS = 5;
const SUBSCRIPTION_OBJECT = 'push_subscription';

export type PushTopic = 'report' | 'debt' | 'urgent';

/**
 * Fixed texts (D-022, D-135): no name, unit, amount or notice text leaves the system. The detail is read
 * in the application after signing in.
 */
export function pushPayload(topic: PushTopic, objectId: string): PushPayload {
  const text: Record<PushTopic, [string, string]> = {
    report: ['Cập nhật phản ánh', 'Phản ánh của bạn có cập nhật mới. Mở ứng dụng để xem.'],
    debt: ['Nhắc phí', 'Bạn có thông báo về phí. Mở ứng dụng để xem chi tiết.'],
    urgent: ['Cảnh báo khẩn', 'Ban quản lý vừa gửi cảnh báo khẩn. Mở ứng dụng để xem ngay.'],
  };
  const [title, body] = text[topic];
  return {
    title,
    body,
    url: topic === 'report' ? `/tickets/${objectId}` : '/notifications',
    tag: `${topic}-${objectId}`,
    urgent: topic === 'urgent',
  };
}

/** The topic a notice is pushed under, or `undefined` when it is not one of the three (D-135). */
export function noticeTopic(kind: string, pushTopic: string | null): PushTopic | undefined {
  if (kind === 'urgent') return 'urgent';
  if (kind === 'fee' || pushTopic === 'debt') return 'debt';
  return undefined;
}

export interface Subscription extends PushTarget {
  id: string;
  userId: string;
}

/**
 * Web Push (D-135), the opt-in external channel of FR-NTF-05: subscriptions of the caller, sending to a
 * person's devices, the outbox of ticket updates and revocation when the person's last residency ends.
 * Only a person with a residency in force may subscribe. A failed send is recorded as failed and
 * retried; nothing is marked sent unless a push service accepted it.
 */
@Injectable()
export class PushService implements OnModuleInit {
  constructor(
    private readonly tx: TxRunner,
    private readonly queue: JobQueuePort,
    private readonly worker: JobWorker,
    private readonly events: EventBus,
    private readonly audit: AuditService,
    private readonly audience: AudiencePort,
    private readonly sender: PushSender,
    @Inject(PUSH_CONFIG) private readonly settings: PushSettings,
    @Inject(Clock) private readonly clock: Clock,
  ) {}

  onModuleInit(): void {
    this.worker.register(PUSH_JOB, (tx, job) => this.sendMessage(tx, job));
    this.events.subscribe('ResidencyEnded', (tx, payload) => this.revokeIfLeft(tx, payload));
  }

  get enabled(): boolean {
    return this.settings !== 'disabled';
  }

  // ------------------------------------------------------- my subscriptions

  async config(actor: Actor): Promise<PushConfigDto> {
    const eligible = await this.tx.run((tx) => this.eligible(tx, actor));
    return {
      enabled: this.enabled,
      eligible,
      public_key: this.settings === 'disabled' || !eligible ? null : this.settings.publicKey,
    };
  }

  async subscribe(
    actor: Actor,
    input: CreatePushSubscriptionDto,
    req: RequestInfo,
  ): Promise<PushStateDto> {
    if (!this.enabled) {
      throw new AppError(409, 'STATE_CONFLICT', 'Thông báo đẩy đang tắt');
    }
    if (!isPushEndpoint(input.endpoint)) throw badField('endpoint', 'unsupported_push_service');
    if (base64urlLength(input.keys.p256dh) !== 65) throw badField('keys.p256dh', 'invalid');
    if (base64urlLength(input.keys.auth) !== 16) throw badField('keys.auth', 'invalid');
    return this.tx.run(async (tx) => {
      if (actor.personId === undefined || !(await this.eligible(tx, actor))) {
        throw new AppError(
          403,
          'FORBIDDEN',
          'Chỉ cư dân có quan hệ cư trú hiệu lực được bật thông báo đẩy',
        );
      }
      const values = {
        user_id: actor.userId,
        person_id: actor.personId,
        p256dh: input.keys.p256dh,
        auth: input.keys.auth,
        created_at: this.clock.now(),
        revoked_at: null,
      };
      // One row per device: a browser that signs in as someone else moves to that account.
      const row = await tx.db
        .insertInto('push_subscription')
        .values({ ...values, endpoint: input.endpoint })
        .onConflict((oc) => oc.column('endpoint').doUpdateSet(values))
        .returning('id')
        .executeTakeFirstOrThrow();
      const old = await tx.db
        .selectFrom('push_subscription')
        .select('id')
        .where('user_id', '=', actor.userId)
        .where('revoked_at', 'is', null)
        .orderBy('created_at', 'desc')
        .orderBy('id', 'desc')
        .offset(MAX_SUBSCRIPTIONS)
        .execute();
      await this.revoke(
        tx,
        old.map((r) => String(r.id)),
      );
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'push_subscription.create',
        objectType: SUBSCRIPTION_OBJECT,
        objectId: row.id,
        correlationId: req.requestId,
      });
      return { subscribed: true };
    });
  }

  /** Whether this device is registered for the caller. */
  async check(actor: Actor, endpoint: string): Promise<PushStateDto> {
    const row = await this.tx.run((tx) =>
      tx.db
        .selectFrom('push_subscription')
        .select('id')
        .where('endpoint', '=', endpoint)
        .where('user_id', '=', actor.userId)
        .where('revoked_at', 'is', null)
        .executeTakeFirst(),
    );
    return { subscribed: this.enabled && row !== undefined };
  }

  /** Turns this device of the caller off; someone else's or an unknown one changes nothing. */
  async unsubscribe(actor: Actor, endpoint: string, req: RequestInfo): Promise<PushStateDto> {
    await this.tx.run(async (tx) => {
      const row = await tx.db
        .updateTable('push_subscription')
        .set({ revoked_at: this.clock.now() })
        .where('endpoint', '=', endpoint)
        .where('user_id', '=', actor.userId)
        .where('revoked_at', 'is', null)
        .returning('id')
        .executeTakeFirst();
      if (!row) return;
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'push_subscription.delete',
        objectType: SUBSCRIPTION_OBJECT,
        objectId: row.id,
        correlationId: req.requestId,
      });
    });
    return { subscribed: false };
  }

  private async eligible(tx: TxContext, actor: Actor): Promise<boolean> {
    return actor.personId !== undefined && this.audience.hasEffectiveResidency(tx, actor.personId);
  }

  // ---------------------------------------------------------------- sending

  async subscriptionsOf(tx: TxContext, personId: string): Promise<Subscription[]> {
    const rows = await tx.db
      .selectFrom('push_subscription')
      .select(['id', 'user_id', 'endpoint', 'p256dh', 'auth'])
      .where('person_id', '=', personId)
      .where('revoked_at', 'is', null)
      .orderBy('id')
      .execute();
    return rows.map((r) => ({
      id: String(r.id),
      userId: String(r.user_id),
      endpoint: r.endpoint,
      p256dh: r.p256dh,
      auth: r.auth,
    }));
  }

  /**
   * Sends one message to each device. It counts as sent when at least one push service accepted it.
   * Subscriptions the service reports as gone are revoked.
   */
  async deliver(
    tx: TxContext,
    subscriptions: readonly Subscription[],
    payload: PushPayload,
  ): Promise<{ ok: true } | { ok: false; error: string }> {
    const settings = this.settings;
    if (settings === 'disabled') return { ok: false, error: 'PUSH_DISABLED' };
    const outcomes = await Promise.all(
      subscriptions.map(async (s) => ({
        id: s.id,
        outcome: await this.sender.send(settings, s, payload),
      })),
    );
    await this.revoke(
      tx,
      outcomes.filter((o) => !o.outcome.ok && o.outcome.gone).map((o) => o.id),
    );
    if (outcomes.some((o) => o.outcome.ok)) return { ok: true };
    const first = outcomes[0]?.outcome;
    return { ok: false, error: first && !first.ok ? first.error : 'PUSH_NO_SUBSCRIPTION' };
  }

  /** Soft revoke: the row stays (no DELETE, data-model §7) and receives nothing. */
  private async revoke(tx: TxContext, ids: readonly string[]): Promise<void> {
    if (ids.length === 0) return;
    await tx.db
      .updateTable('push_subscription')
      .set({ revoked_at: this.clock.now() })
      .where('id', 'in', [...ids])
      .execute();
  }

  // --------------------------------------------------------- ticket updates

  /**
   * Queues a push about a ticket to its reporter, in the caller's transaction. Nothing is queued when
   * push is off, the reporter's residency is not in force, they have no device registered, or they made
   * the change themselves.
   */
  async queueTicketUpdate(
    tx: TxContext,
    request: { residencyId: string; actorUserId: string | null; ticketId: string },
  ): Promise<void> {
    if (!this.enabled) return;
    const personId = await this.audience.effectivePersonOf(tx, request.residencyId);
    if (personId === undefined) return;
    const subscriptions = await this.subscriptionsOf(tx, personId);
    if (!subscriptions.some((s) => s.userId !== request.actorUserId)) return;
    const row = await tx.db
      .insertInto('push_message')
      .values({ person_id: personId, ticket_id: request.ticketId })
      .returning('id')
      .executeTakeFirstOrThrow();
    await this.enqueue(tx, String(row.id), 0);
  }

  private async enqueue(
    tx: TxContext,
    messageId: string,
    attempt: number,
    runAt?: Date,
  ): Promise<void> {
    await this.queue.enqueue(tx, {
      kind: PUSH_JOB,
      payload: { push_message_id: messageId },
      dedupeKey: `${PUSH_JOB}:${messageId}:a${attempt}`,
      runAt,
    });
  }

  /** Handler of `ntf.push`: sends one queued or failed ticket message and queues the next try. */
  async sendMessage(tx: TxContext, job: ClaimedJob): Promise<JobResult> {
    const id = String(job.payload.push_message_id);
    const message = await tx.db
      .selectFrom('push_message')
      .select(['person_id', 'ticket_id', 'status', 'attempts'])
      .where('id', '=', id)
      .forUpdate()
      .executeTakeFirst();
    if (!message || message.status === 'sent' || message.attempts >= MAX_DELIVERY_ATTEMPTS) {
      return { noop: 1 };
    }
    const personId = String(message.person_id);
    const subscriptions = (await this.audience.hasEffectiveResidency(tx, personId))
      ? await this.subscriptionsOf(tx, personId)
      : [];
    const outcome =
      subscriptions.length === 0
        ? { ok: false as const, error: 'PUSH_NO_SUBSCRIPTION' }
        : await this.deliver(tx, subscriptions, pushPayload('report', String(message.ticket_id)));
    const attempts = message.attempts + 1;
    await tx.db
      .updateTable('push_message')
      .set(
        outcome.ok
          ? { status: 'sent', attempts, sent_at: this.clock.now(), last_error: null }
          : { status: 'failed', attempts, last_error: outcome.error },
      )
      .where('id', '=', id)
      .execute();
    if (outcome.ok) return { sent: 1 };
    if (attempts < MAX_DELIVERY_ATTEMPTS) {
      const wait =
        RETRY_BACKOFF_MINUTES[Math.min(attempts - 1, RETRY_BACKOFF_MINUTES.length - 1)] ?? 120;
      await this.enqueue(tx, id, attempts, new Date(this.clock.now().getTime() + wait * 60_000));
    }
    return { failed: 1 };
  }

  // ------------------------------------------------------------- revocation

  /** `ResidencyEnded`: a person with no residency left in force has every device revoked. */
  async revokeIfLeft(tx: TxContext, ended: ResidencyEndedPayload): Promise<void> {
    if (await this.audience.hasEffectiveResidency(tx, ended.personId)) return;
    const rows = await tx.db
      .updateTable('push_subscription')
      .set({ revoked_at: this.clock.now() })
      .where('person_id', '=', ended.personId)
      .where('revoked_at', 'is', null)
      .returning('id')
      .execute();
    for (const row of rows) {
      await this.audit.record(tx, {
        actorUserId: null,
        action: 'push_subscription.revoke',
        objectType: SUBSCRIPTION_OBJECT,
        objectId: row.id,
        reason: 'residency_ended',
      });
    }
  }
}
