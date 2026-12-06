import { createHash, randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { sql } from 'kysely';
import { type Actor, PolicyEnforcer, type Resource } from '../../auth';
import {
  AppError,
  AuditService,
  type ClaimedJob,
  Clock,
  JobFailedError,
  JobQueuePort,
  JobWorker,
  type JobResult,
  TxRunner,
  type TxContext,
} from '../../platform';
import { KIND_GENERAL, NotificationPort, noticeScope } from '../ntf';
import { UnitAreaReader } from '../res';
import { BookingLock } from './booking-lock';
import {
  GATEWAY_CONFIG,
  type GatewayConfig,
  type GatewayProvider,
  findPaymentCode,
  newPaymentCode,
  verifySepay,
  vietQr,
} from './gateway.config';
import type {
  GatewayStatusDto,
  PaymentExceptionDto,
  PaymentExceptionListDto,
  PaymentIntentDto,
  ResolveExceptionDto,
  SimulateTransferDto,
} from './gateway.dto';
import { LedgerService } from './ledger.service';
import {
  DEFAULT_LIMIT,
  ID,
  badField,
  conflict,
  decodeCursor,
  encodeCursor,
  isRealDate,
  notFound,
  pgConstraint,
  unprocessable,
} from './pay.common';

export const JOB_GATEWAY_MATCH = 'pay.gateway_match';
const RECEIVABLE_READ_OWN = 'receivable.read_own';
const PAYMENT_RECORD = 'payment.record';
const PAYMENT_ASSIGN = 'payment.assign';
const CONFIG_SYSTEM = 'config.system';

/** Why a transfer was not booked automatically (FR-PAY-22). */
export type ExceptionReason =
  | 'NO_CODE'
  | 'UNKNOWN_CODE'
  | 'DUPLICATE'
  | 'EXPIRED'
  | 'SUPERSEDED'
  | 'UNDERPAID'
  | 'OVERPAID'
  | 'BALANCE_CHANGED'
  | 'NO_PERIOD'
  | 'NO_SYSTEM_ACCOUNT'
  | 'PROVIDER_MISMATCH'
  | 'MATCH_FAILED';

/** A `received` event older than this was evidently not matched (job failed): a person may settle it. */
const STALE_RECEIVED_MS = 15 * 60_000;

/** The SePay webhook body (developer.sepay.vn/vi/sepay-webhooks/tich-hop-webhook, read 04/12/2026). */
export interface SepayPayload {
  id?: unknown;
  gateway?: unknown;
  transactionDate?: unknown;
  accountNumber?: unknown;
  subAccount?: unknown;
  code?: unknown;
  content?: unknown;
  transferType?: unknown;
  description?: unknown;
  transferAmount?: unknown;
  accumulated?: unknown;
  referenceCode?: unknown;
}

export interface WebhookRequest {
  authorization?: string;
  signature?: string;
  timestamp?: string;
  rawBody?: Buffer;
  body: unknown;
}

interface UnitResource extends Resource {
  buildingId: string;
  unitId: string;
}

type IntentRow = {
  id: string;
  unit_id: string;
  building_id: string;
  period_id: string;
  amount_vnd: string;
  code: string;
  provider: string;
  status: string;
  expires_at: Date;
  marked_sent_at: Date | null;
  paid_txn_id: string | null;
  created_at: Date;
};

const INTENT_COLUMNS = [
  'id',
  'unit_id',
  'building_id',
  'period_id',
  'amount_vnd',
  'code',
  'provider',
  'status',
  'expires_at',
  'marked_sent_at',
  'paid_txn_id',
  'created_at',
] as const;

const vnd = (n: number) => `${n.toLocaleString('vi-VN')} đ`;
const tail = (account: string) => account.slice(-4);

/**
 * PAY-01 (CR-006, FR-PAY-19…23; kickoff-review §C.5): VietQR payment intents, the SePay webhook, automatic booking
 * of an exact match and the exception queue for everything else. The webhook stores the raw event and answers at
 * once; matching runs as a job. A booked transfer goes through the same ledger gate as a manual receipt
 * (FR-PAY-02 oldest first), by the gateway's own account, with audit and a notice to the unit.
 */
@Injectable()
export class GatewayService implements OnModuleInit {
  private readonly log = new Logger('PayGateway');

  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly audit: AuditService,
    private readonly ledger: LedgerService,
    private readonly units: UnitAreaReader,
    private readonly booking: BookingLock,
    private readonly notify: NotificationPort,
    private readonly jobs: JobQueuePort,
    private readonly worker: JobWorker,
    @Inject(GATEWAY_CONFIG) private readonly config: GatewayConfig,
    @Inject(Clock) private readonly clock: Clock,
  ) {}

  onModuleInit(): void {
    this.worker.register(JOB_GATEWAY_MATCH, (tx, job) => this.matchJob(tx, job));
  }

  /**
   * The match job. On the last attempt (or a failure that is never retried) the transfer goes to the exception
   * queue as MATCH_FAILED instead of staying in `received` unseen (FR-PAY-22): the match is undone back to a
   * savepoint and the job completes. Earlier attempts throw, so the worker retries with backoff.
   */
  async matchJob(tx: TxContext, job: ClaimedJob): Promise<JobResult> {
    const eventId = String(job.payload.event_id);
    await sql`SAVEPOINT gw_match`.execute(tx.db);
    try {
      const result = await this.match(tx, eventId);
      await sql`RELEASE SAVEPOINT gw_match`.execute(tx.db);
      return result;
    } catch (err) {
      const retryable = !(
        err instanceof JobFailedError ||
        (err instanceof AppError && err.status < 500)
      );
      if (retryable && job.attempts < job.maxAttempts) throw err;
      await sql`ROLLBACK TO SAVEPOINT gw_match`.execute(tx.db);
      this.log.error(
        `match of provider_event ${eventId} failed on its last attempt: ${err instanceof Error ? err.name : 'error'}`,
      );
      return this.matchFailed(tx, eventId);
    }
  }

  /** Puts a transfer still in `received` into the queue as MATCH_FAILED, with the intent and building its code names. */
  private async matchFailed(tx: TxContext, eventId: string): Promise<JobResult> {
    const ev = await tx.db
      .selectFrom('provider_event')
      .select(['status', 'code'])
      .where('id', '=', eventId)
      .forUpdate()
      .executeTakeFirst();
    if (!ev || ev.status !== 'received') return { skipped: 1 };
    const intent =
      ev.code === null
        ? undefined
        : await tx.db
            .selectFrom('payment_intent')
            .select(['id', 'building_id'])
            .where('code', '=', ev.code)
            .executeTakeFirst();
    return this.toException(
      tx,
      eventId,
      'MATCH_FAILED',
      intent ? { id: String(intent.id), building_id: String(intent.building_id) } : undefined,
    );
  }

  // --- Live switch (D-166)

  /** The disabled account automatic receipts are recorded as (made by the seed, FR-PAY-21); null if missing. */
  private async systemUser(tx: TxContext): Promise<string | null> {
    const row = await tx.db
      .selectFrom('payment_gateway_setting')
      .select('system_user_id')
      .where('id', '=', 1)
      .executeTakeFirst();
    return row?.system_user_id == null ? null : String(row.system_user_id);
  }

  private async liveEnabled(tx: TxContext): Promise<boolean> {
    const row = await tx.db
      .selectFrom('payment_gateway_setting')
      .select('live_enabled')
      .where('id', '=', 1)
      .executeTakeFirst();
    return row?.live_enabled === true;
  }

  private statusOf(live: boolean): GatewayStatusDto {
    const c = this.config;
    return {
      provider: c.provider,
      live_enabled: live,
      qr_enabled: c.provider !== 'sepay_live' || live,
      live_cap_vnd: c.liveCapVnd,
      simulation_allowed: c.provider !== 'sepay_live',
      webhook_auth: [
        ...(c.webhookApiKey !== '' ? ['api_key' as const] : []),
        ...(c.webhookHmacSecret !== '' ? ['hmac' as const] : []),
      ],
      bank_name: c.bankName,
      account_tail: tail(c.bankAccount),
      code_prefix: c.codePrefix,
    };
  }

  async status(actor: Actor, requestId?: string): Promise<GatewayStatusDto> {
    await this.enforcer.authorizeAction(actor, CONFIG_SYSTEM, requestId);
    return this.statusOf(await this.tx.run((tx) => this.liveEnabled(tx)));
  }

  async setLive(
    actor: Actor,
    enabled: boolean,
    reason: string,
    requestId?: string,
  ): Promise<GatewayStatusDto> {
    await this.enforcer.authorizeAction(actor, CONFIG_SYSTEM, requestId);
    if (reason.trim() === '') throw unprocessable('REASON_REQUIRED', 'Cần lý do', 'reason');
    return this.tx.run(async (tx) => {
      const before = await tx.db
        .selectFrom('payment_gateway_setting')
        .select('live_enabled')
        .where('id', '=', 1)
        .forUpdate()
        .executeTakeFirstOrThrow();
      await tx.db
        .updateTable('payment_gateway_setting')
        .set({ live_enabled: enabled, updated_by: actor.userId, updated_at: this.clock.now() })
        .where('id', '=', 1)
        .execute();
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: enabled ? 'payment_gateway.live_enable' : 'payment_gateway.live_disable',
        objectType: 'payment_gateway_setting',
        objectId: '1',
        before: { live_enabled: before.live_enabled },
        after: { live_enabled: enabled, provider: this.config.provider },
        reason: reason.trim(),
        correlationId: requestId,
      });
      return this.statusOf(enabled);
    });
  }

  // --- Intents (resident, FR-PAY-19)

  private async ownUnit(actor: Actor, unitId: string, requestId?: string): Promise<UnitResource> {
    return this.enforcer.authorizeObject(
      actor,
      RECEIVABLE_READ_OWN,
      async (): Promise<UnitResource | undefined> => {
        if (!ID.test(unitId)) return undefined;
        const unit = await this.tx.run((tx) => this.units.get(tx, unitId));
        return unit
          ? {
              type: 'payment_unit',
              id: unit.unitId,
              unitId: unit.unitId,
              buildingId: unit.buildingId,
            }
          : undefined;
      },
      requestId,
    );
  }

  /** What the unit owes up to and including the period's latest due date: what FR-PAY-02 pays first. */
  private async dueThrough(tx: TxContext, unitId: string, periodId: string): Promise<number> {
    const r = await sql<{ due: string }>`
      SELECT COALESCE(SUM(b.balance_vnd), 0)::text AS due
        FROM v_receivable_balance b
       WHERE b.unit_id = ${unitId}::bigint AND b.balance_vnd > 0
         AND b.due_date <= (SELECT max(p.due_date) FROM v_receivable_balance p
                             WHERE p.unit_id = ${unitId}::bigint AND p.period_id = ${periodId}::bigint
                               AND p.balance_vnd > 0)`.execute(tx.db);
    return Number(r.rows[0]?.due ?? 0);
  }

  private async openReceivable(tx: TxContext, unitId: string): Promise<number> {
    const r = await sql<{ open: string }>`
      SELECT COALESCE(SUM(balance_vnd), 0)::text AS open
        FROM v_receivable_balance WHERE unit_id = ${unitId}::bigint AND balance_vnd > 0`.execute(
      tx.db,
    );
    return Number(r.rows[0]?.open ?? 0);
  }

  private intentView(row: IntentRow, live: boolean, receiptNo: string | null): PaymentIntentDto {
    const now = this.clock.now();
    const amount = Number(row.amount_vnd);
    const status =
      row.status === 'paid'
        ? 'paid'
        : row.status === 'superseded'
          ? 'superseded'
          : row.expires_at <= now
            ? 'expired'
            : row.marked_sent_at !== null
              ? 'awaiting_confirmation'
              : 'pending';
    const showQr = status === 'pending' || status === 'awaiting_confirmation';
    return {
      id: String(row.id),
      unit_id: String(row.unit_id),
      period_id: String(row.period_id),
      amount_vnd: amount,
      code: row.code,
      status,
      provider: row.provider as GatewayProvider,
      live: row.provider === 'sepay_live',
      expires_at: row.expires_at.toISOString(),
      bank_name: this.config.bankName,
      bank_bin: this.config.bankBin,
      account_number: this.config.bankAccount,
      account_name: this.config.accountName,
      qr_payload: showQr
        ? vietQr(this.config.bankBin, this.config.bankAccount, amount, row.code)
        : null,
      receipt_txn_id: row.paid_txn_id === null ? null : String(row.paid_txn_id),
      receipt_no: receiptNo,
      simulation_allowed: this.config.provider !== 'sepay_live' && !live,
    };
  }

  private async receiptNo(tx: TxContext, txnId: string | null): Promise<string | null> {
    if (txnId === null) return null;
    const r = await tx.db
      .selectFrom('payment_txn')
      .select('receipt_no')
      .where('id', '=', txnId)
      .executeTakeFirst();
    return r?.receipt_no ?? null;
  }

  /**
   * Returns the open intent of the unit and period when its amount still matches, else supersedes it and opens a new
   * one with a fresh code (a code someone already scanned for another amount must not book the new amount).
   */
  async createIntent(
    actor: Actor,
    unitId: string,
    periodId: string,
    requestId?: string,
  ): Promise<PaymentIntentDto> {
    const unit = await this.ownUnit(actor, unitId, requestId);
    if (!ID.test(periodId)) throw badField('period_id', 'invalid');
    return this.tx
      .run(async (tx) => {
        const live = await this.liveEnabled(tx);
        if (this.config.provider === 'sepay_live' && !live) {
          throw conflict(
            'PAYMENT_QR_DISABLED',
            'Thanh toán QR đang tạm tắt, vui lòng liên hệ Ban quản lý',
          );
        }
        // Serialises two clicks of the same resident; the partial unique index is the backstop.
        await sql`SELECT pg_advisory_xact_lock(hashtextextended(${`pay.intent:${unit.unitId}:${periodId}`}, 0))`.execute(
          tx.db,
        );
        const amount = await this.dueThrough(tx, unit.unitId, periodId);
        if (amount <= 0)
          throw unprocessable('NOTHING_DUE', 'Kỳ này không còn khoản phải nộp', 'period_id');
        if (this.config.provider === 'sepay_live' && amount > this.config.liveCapVnd) {
          throw unprocessable(
            'LIVE_AMOUNT_OVER_CAP',
            `Chế độ thanh toán thật (demo) chỉ nhận tối đa ${vnd(this.config.liveCapVnd)} mỗi lần`,
          );
        }
        const now = this.clock.now();
        const open = (await tx.db
          .selectFrom('payment_intent')
          .select(INTENT_COLUMNS)
          .where('unit_id', '=', unit.unitId)
          .where('period_id', '=', periodId)
          .where('status', '=', 'pending')
          .forUpdate()
          .executeTakeFirst()) as IntentRow | undefined;
        if (
          open &&
          Number(open.amount_vnd) === amount &&
          open.expires_at > now &&
          open.provider === this.config.provider
        ) {
          return this.intentView(open, live, null);
        }
        if (open) {
          await tx.db
            .updateTable('payment_intent')
            .set({ status: 'superseded' })
            .where('id', '=', open.id)
            .execute();
        }
        for (let attempt = 0; ; attempt += 1) {
          const code = newPaymentCode(this.config.codePrefix);
          const clash = await tx.db
            .selectFrom('payment_intent')
            .select('id')
            .where('code', '=', code)
            .executeTakeFirst();
          if (clash) {
            if (attempt >= 5) throw new AppError(500, 'INTERNAL', 'Không tạo được mã thanh toán');
            continue;
          }
          const row = (await tx.db
            .insertInto('payment_intent')
            .values({
              unit_id: unit.unitId,
              building_id: unit.buildingId,
              period_id: periodId,
              amount_vnd: amount,
              code,
              provider: this.config.provider,
              expires_at: new Date(now.getTime() + this.config.intentTtlMs),
              created_by: actor.userId,
              created_at: now,
            })
            .returning(INTENT_COLUMNS)
            .executeTakeFirstOrThrow()) as IntentRow;
          await this.audit.record(tx, {
            actorUserId: actor.userId,
            action: 'payment_intent.create',
            objectType: 'payment_intent',
            objectId: row.id,
            buildingId: unit.buildingId,
            after: {
              unit_id: unit.unitId,
              period_id: periodId,
              amount_vnd: amount,
              provider: row.provider,
            },
            correlationId: requestId,
          });
          return this.intentView(row, live, null);
        }
      })
      .catch((err: unknown) => {
        if (pgConstraint(err) === 'payment_intent_period_id_fkey') throw notFound();
        throw err;
      });
  }

  private async loadOwnIntent(actor: Actor, id: string, requestId?: string): Promise<IntentRow> {
    if (!ID.test(id)) throw notFound();
    const row = (await this.tx.run((tx) =>
      tx.db
        .selectFrom('payment_intent')
        .select(INTENT_COLUMNS)
        .where('id', '=', id)
        .executeTakeFirst(),
    )) as IntentRow | undefined;
    if (!row) throw notFound();
    await this.ownUnit(actor, String(row.unit_id), requestId);
    return row;
  }

  async getIntent(actor: Actor, id: string, requestId?: string): Promise<PaymentIntentDto> {
    const row = await this.loadOwnIntent(actor, id, requestId);
    return this.tx.run(async (tx) =>
      this.intentView(row, await this.liveEnabled(tx), await this.receiptNo(tx, row.paid_txn_id)),
    );
  }

  /** "Tôi đã chuyển": display only (FR-PAY-19 AC); nothing is booked on the client's word. */
  async markSent(actor: Actor, id: string, requestId?: string): Promise<PaymentIntentDto> {
    await this.loadOwnIntent(actor, id, requestId);
    return this.tx.run(async (tx) => {
      const row = (await tx.db
        .updateTable('payment_intent')
        .set({ marked_sent_at: this.clock.now() })
        .where('id', '=', id)
        .where('status', '=', 'pending')
        .where('marked_sent_at', 'is', null)
        .returning(INTENT_COLUMNS)
        .executeTakeFirst()) as IntentRow | undefined;
      const current =
        row ??
        ((await tx.db
          .selectFrom('payment_intent')
          .select(INTENT_COLUMNS)
          .where('id', '=', id)
          .executeTakeFirstOrThrow()) as IntentRow);
      return this.intentView(
        current,
        await this.liveEnabled(tx),
        await this.receiptNo(tx, current.paid_txn_id),
      );
    });
  }

  // --- Webhook (FR-PAY-20)

  /**
   * Authenticates, keeps only money in to the configured account, stores the event once and queues the match.
   * Returns false when authentication fails (the controller answers 401 and nothing is written).
   */
  async receiveSepay(req: WebhookRequest): Promise<{ accepted: boolean; stored: boolean }> {
    const nowSeconds = Math.floor(this.clock.now().getTime() / 1000);
    if (!verifySepay(this.config, req, req.rawBody, nowSeconds))
      return { accepted: false, stored: false };
    if (this.config.provider === 'mock') {
      // Authenticated, but this deployment takes no provider events: answer success so SePay stops retrying.
      this.log.warn('SePay webhook received while PAYMENT_PROVIDER=mock; ignored');
      return { accepted: true, stored: false };
    }
    const body = (req.body ?? {}) as SepayPayload;
    const id = typeof body.id === 'number' || typeof body.id === 'string' ? String(body.id) : '';
    const amount = body.transferAmount;
    if (
      !/^\d{1,30}$/.test(id) ||
      typeof amount !== 'number' ||
      !Number.isSafeInteger(amount) ||
      amount <= 0
    ) {
      throw badField('body', 'invalid');
    }
    if (body.transferType !== 'in') return { accepted: true, stored: false };
    if (
      typeof body.accountNumber !== 'string' ||
      body.accountNumber.trim() !== this.config.bankAccount
    ) {
      this.log.warn(
        `SePay webhook for another account (…${tail(String(body.accountNumber ?? ''))}); ignored`,
      );
      return { accepted: true, stored: false };
    }
    const code = findPaymentCode(this.config.codePrefix, body.code, body.content);
    return this.tx.run(async (tx) => {
      const stored = await this.storeEvent(tx, {
        provider: this.config.provider,
        providerTxnId: id,
        amount,
        code,
        referenceCode:
          typeof body.referenceCode === 'string' ? body.referenceCode.slice(0, 100) : null,
        transactionDate:
          typeof body.transactionDate === 'string' ? body.transactionDate.slice(0, 30) : null,
        payload: {
          id,
          gateway: typeof body.gateway === 'string' ? body.gateway.slice(0, 50) : null,
          transactionDate:
            typeof body.transactionDate === 'string' ? body.transactionDate.slice(0, 30) : null,
          code: typeof body.code === 'string' ? body.code.slice(0, 40) : null,
          // The content holds the sender's name on many banks: kept only when it carries our payment code.
          content:
            code !== null && typeof body.content === 'string' ? body.content.slice(0, 500) : null,
          transferType: 'in',
          transferAmount: amount,
          referenceCode:
            typeof body.referenceCode === 'string' ? body.referenceCode.slice(0, 100) : null,
        },
      });
      return { accepted: true, stored };
    });
  }

  private async storeEvent(
    tx: TxContext,
    e: {
      provider: GatewayProvider;
      providerTxnId: string;
      amount: number;
      code: string | null;
      referenceCode: string | null;
      transactionDate: string | null;
      payload: Record<string, string | number | null>;
    },
  ): Promise<boolean> {
    const row = await tx.db
      .insertInto('provider_event')
      .values({
        provider: e.provider,
        provider_txn_id: e.providerTxnId,
        amount_vnd: e.amount,
        account_tail: tail(this.config.bankAccount),
        code: e.code,
        reference_code: e.referenceCode,
        transaction_date: e.transactionDate,
        payload: JSON.stringify(e.payload),
        received_at: this.clock.now(),
      })
      .onConflict((oc) => oc.constraint('provider_event_txn_key').doNothing())
      .returning('id')
      .executeTakeFirst();
    if (!row) return false; // the same provider transaction again: nothing to do
    await this.jobs.enqueue(tx, {
      kind: JOB_GATEWAY_MATCH,
      payload: { event_id: String(row.id) },
      dedupeKey: `pay.gateway_match:${row.id}`,
    });
    return true;
  }

  /** "Giả lập ngân hàng báo tiền vào": a mock provider event (system admin, never in Live). */
  async simulate(
    actor: Actor,
    input: SimulateTransferDto,
    requestId?: string,
  ): Promise<{ event_id: string }> {
    await this.enforcer.authorizeAction(actor, CONFIG_SYSTEM, requestId);
    if (this.config.provider === 'sepay_live') {
      throw conflict('SIMULATION_DISABLED', 'Không giả lập khi đang dùng thanh toán thật');
    }
    const content = (input.content ?? input.code ?? '').slice(0, 200);
    const code = findPaymentCode(this.config.codePrefix, input.code ?? null, content);
    return this.tx.run(async (tx) => {
      const providerTxnId = `mock-${randomUUID()}`;
      await this.storeEvent(tx, {
        provider: 'mock',
        providerTxnId,
        amount: input.amount_vnd,
        code,
        referenceCode: null,
        transactionDate: null,
        payload: {
          id: providerTxnId,
          content: code !== null ? content : null,
          transferAmount: input.amount_vnd,
        },
      });
      const ev = await tx.db
        .selectFrom('provider_event')
        .select('id')
        .where('provider', '=', 'mock')
        .where('provider_txn_id', '=', providerTxnId)
        .executeTakeFirstOrThrow();
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'payment_gateway.simulate',
        objectType: 'provider_event',
        objectId: ev.id,
        after: { amount_vnd: input.amount_vnd, code },
        correlationId: requestId,
      });
      return { event_id: String(ev.id) };
    });
  }

  // --- Matching (FR-PAY-21/22), run by the job worker

  private async toException(
    tx: TxContext,
    eventId: string,
    reason: ExceptionReason,
    intent?: { id: string; building_id: string },
  ): Promise<JobResult> {
    await tx.db
      .updateTable('provider_event')
      .set({
        status: 'exception',
        exception_reason: reason,
        intent_id: intent?.id ?? null,
        building_id: intent?.building_id ?? null,
      })
      .where('id', '=', eventId)
      .execute();
    return { exception: 1 };
  }

  /** A confirmed resident report (payment_claim) already booked a receipt for this QR code. */
  private async claimBooked(tx: TxContext, intentId: string): Promise<boolean> {
    const row = await tx.db
      .selectFrom('payment_claim')
      .select('id')
      .where('intent_id', '=', intentId)
      .where('status', '=', 'confirmed')
      .executeTakeFirst();
    return row !== undefined;
  }

  async match(tx: TxContext, eventId: string): Promise<JobResult> {
    const ev = await tx.db
      .selectFrom('provider_event')
      .select([
        'id',
        'status',
        'code',
        'amount_vnd',
        'provider',
        'provider_txn_id',
        'reference_code',
        'transaction_date',
        'received_at',
      ])
      .where('id', '=', eventId)
      .forUpdate()
      .executeTakeFirst();
    if (!ev || ev.status !== 'received') return { skipped: 1 };
    if (ev.code === null) return this.toException(tx, eventId, 'NO_CODE');
    const intent = (await tx.db
      .selectFrom('payment_intent')
      .select(INTENT_COLUMNS)
      .where('code', '=', ev.code)
      .forUpdate()
      .executeTakeFirst()) as IntentRow | undefined;
    if (!intent) return this.toException(tx, eventId, 'UNKNOWN_CODE');
    const ref = { id: String(intent.id), building_id: String(intent.building_id) };
    if (intent.status === 'paid') return this.toException(tx, eventId, 'DUPLICATE', ref);
    // P0-5 review: an accountant already booked this code from the resident's report, possibly for another amount
    // (the intent then stays pending): the bank's own event is the same money, a person decides (DUPLICATE).
    if (await this.claimBooked(tx, ref.id)) return this.toException(tx, eventId, 'DUPLICATE', ref);
    if (intent.status === 'superseded') return this.toException(tx, eventId, 'SUPERSEDED', ref);
    // Real and test money never pay each other's codes (a Live code after a switch back to mock/sandbox).
    if ((ev.provider === 'sepay_live') !== (intent.provider === 'sepay_live')) {
      return this.toException(tx, eventId, 'PROVIDER_MISMATCH', ref);
    }
    if (intent.expires_at <= ev.received_at) return this.toException(tx, eventId, 'EXPIRED', ref);
    const amount = Number(ev.amount_vnd);
    const expected = Number(intent.amount_vnd);
    if (amount < expected) return this.toException(tx, eventId, 'UNDERPAID', ref);
    if (amount > expected) return this.toException(tx, eventId, 'OVERPAID', ref);

    // Period (shared) before unit, as every money path does (data-model §6).
    let periodId: string;
    try {
      periodId = (await this.booking.forToday(tx, ref.building_id, this.clock.today())).id;
    } catch (err) {
      if (err instanceof AppError) return this.toException(tx, eventId, 'NO_PERIOD', ref);
      throw err;
    }
    await this.ledger.lockUnits(tx, [String(intent.unit_id)]);
    // Paid in the meantime (cash, another transfer): booking now would push money into Dư có. A person decides.
    if ((await this.openReceivable(tx, String(intent.unit_id))) < amount) {
      return this.toException(tx, eventId, 'BALANCE_CHANGED', ref);
    }
    const system = await this.systemUser(tx);
    if (system === null) return this.toException(tx, eventId, 'NO_SYSTEM_ACCOUNT', ref);
    const txn = await this.post(tx, {
      eventId,
      provider: ev.provider,
      providerTxnId: ev.provider_txn_id,
      transactionDate: ev.transaction_date,
      unitId: String(intent.unit_id),
      buildingId: ref.building_id,
      periodId,
      amount,
      actorUserId: system,
      action: 'payment.gateway_record',
      reason: undefined,
    });
    await tx.db
      .updateTable('payment_intent')
      .set({ status: 'paid', paid_txn_id: txn.id, paid_at: this.clock.now() })
      .where('id', '=', ref.id)
      .execute();
    await tx.db
      .updateTable('provider_event')
      .set({ status: 'matched', intent_id: ref.id, building_id: ref.building_id, txn_id: txn.id })
      .where('id', '=', eventId)
      .execute();
    // The notice is a courtesy: its failure is undone to a savepoint and logged, the receipt stays (FR-PAY-21).
    await sql`SAVEPOINT gw_notify`.execute(tx.db);
    try {
      await this.notify.announce(tx, {
        kind: KIND_GENERAL,
        scope: noticeScope.unit(String(intent.unit_id)),
        title: 'Đã nhận thanh toán',
        body:
          `Ban quản lý đã nhận ${vnd(amount)} chuyển khoản (mã ${intent.code}) và ghi biên nhận ${txn.receiptNo}. ` +
          'Bạn có thể xem biên nhận trong mục Phí và công nợ.',
        createdBy: system,
        validUntil: new Date(this.clock.now().getTime() + 30 * 86_400_000),
      });
      await sql`RELEASE SAVEPOINT gw_notify`.execute(tx.db);
    } catch (err) {
      await sql`ROLLBACK TO SAVEPOINT gw_notify`.execute(tx.db);
      this.log.warn(
        `receipt ${txn.receiptNo} booked, notice not sent: ${err instanceof Error ? err.name : 'error'}`,
      );
    }
    return { matched: 1 };
  }

  /**
   * Books one provider transfer on a unit: `payment_txn` (method bank_qr, the provider id as reference and as the
   * idempotency backstop), the FR-PAY-02 allocation, audit. The caller holds the period and unit locks.
   */
  private async post(
    tx: TxContext,
    p: {
      eventId: string;
      provider: string;
      providerTxnId: string;
      transactionDate: string | null;
      unitId: string;
      buildingId: string;
      periodId: string;
      amount: number;
      actorUserId: string;
      action: string;
      reason: string | undefined;
    },
  ): Promise<{ id: string; receiptNo: string }> {
    const today = this.clock.today();
    const day = p.transactionDate?.slice(0, 10) ?? '';
    const received = isRealDate(day) && day <= today ? day : today;
    const reference = `${p.provider === 'mock' ? 'MOCK' : 'SEPAY'}-${p.providerTxnId}`.slice(
      0,
      100,
    );
    const seq = await sql<{ n: string }>`SELECT nextval('payment_receipt_seq')::text AS n`.execute(
      tx.db,
    );
    const receiptNo = `BN-${today.slice(0, 4)}-${(seq.rows[0] as { n: string }).n.padStart(6, '0')}`;
    const txn = await tx.db
      .insertInto('payment_txn')
      .values({
        kind: 'receipt',
        unit_id: p.unitId,
        building_id: p.buildingId,
        amount_vnd: p.amount,
        method: 'bank_qr',
        reference_no: reference,
        received_date: received,
        payer_name: null,
        receipt_no: receiptNo,
        dup_fingerprint: createHash('sha256')
          .update(`${p.unitId}|${p.amount}|${reference.toLowerCase()}|${received}`)
          .digest('hex'),
        idempotency_key: `gw:${p.provider}:${p.providerTxnId}`.slice(0, 80),
        recorded_by: p.actorUserId,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    const posted = await this.ledger.postPayment(tx, {
      unitId: p.unitId,
      buildingId: p.buildingId,
      periodId: p.periodId,
      txnId: String(txn.id),
      amountVnd: p.amount,
      postedBy: p.actorUserId,
    });
    await this.audit.record(tx, {
      actorUserId: p.actorUserId,
      action: p.action,
      objectType: 'payment_txn',
      objectId: String(txn.id),
      buildingId: p.buildingId,
      after: {
        receipt_no: receiptNo,
        unit_id: p.unitId,
        amount_vnd: p.amount,
        method: 'bank_qr',
        reference_no: reference,
        provider_event_id: p.eventId,
        allocations: posted.allocations.map((a) => ({
          receivable_id: a.receivableId,
          amount_vnd: a.amountVnd,
        })),
        credit_in_vnd: posted.creditInVnd,
      },
      reason: p.reason,
    });
    return { id: String(txn.id), receiptNo };
  }

  // --- Exception queue (Kế toán, FR-PAY-22)

  async listExceptions(
    actor: Actor,
    query: { status?: string; cursor?: string; limit?: number },
    requestId?: string,
  ): Promise<PaymentExceptionListDto> {
    await this.enforcer.authorizeAction(actor, PAYMENT_RECORD, requestId);
    const scope = await this.enforcer.scopeFor(actor, PAYMENT_RECORD);
    const limit = query.limit ?? DEFAULT_LIMIT;
    const after = query.cursor === undefined ? undefined : decodeCursor(query.cursor);
    const status = query.status ?? 'exception';
    const rows = await this.tx.run(async ({ db }) => {
      let q = db
        .selectFrom('provider_event as e')
        .leftJoin('payment_intent as i', 'i.id', 'e.intent_id')
        .leftJoin('payment_txn as t', 't.id', 'e.txn_id')
        .select([
          'e.id',
          'e.provider',
          'e.amount_vnd',
          'e.code',
          'e.reference_code',
          'e.transaction_date',
          'e.status',
          'e.exception_reason',
          'e.building_id',
          'e.received_at',
          'e.resolve_note',
          'e.resolved_at',
          'i.unit_id as intent_unit_id',
          'i.amount_vnd as intent_amount_vnd',
          't.receipt_no',
          't.unit_id as txn_unit_id',
        ])
        .orderBy('e.id', 'desc')
        .limit(limit + 1);
      if (status === 'exception') {
        // A stale `received` row (match job failed) belongs in the queue too, with no reason.
        const stale = new Date(this.clock.now().getTime() - STALE_RECEIVED_MS);
        q = q.where((eb) =>
          eb.or([
            eb('e.status', '=', 'exception'),
            eb.and([eb('e.status', '=', 'received'), eb('e.received_at', '<', stale)]),
          ]),
        );
      } else if (status !== 'all') q = q.where('e.status', '=', status);
      if (scope.kind === 'buildings') {
        // A transfer without a known code has no building yet: every accountant may see it (no PII is stored).
        q = q.where((eb) =>
          eb.or([eb('e.building_id', 'in', scope.ids), eb('e.building_id', 'is', null)]),
        );
      } else if (scope.kind !== 'all') q = q.where('e.id', '=', '0');
      if (after !== undefined) q = q.where('e.id', '<', after);
      return q.execute();
    });
    const page = rows.slice(0, limit);
    return {
      items: page.map((r): PaymentExceptionDto => ({
        id: String(r.id),
        provider: r.provider as GatewayProvider,
        amount_vnd: Number(r.amount_vnd),
        code: r.code,
        reference_code: r.reference_code,
        transaction_date: r.transaction_date,
        status: r.status as PaymentExceptionDto['status'],
        reason: r.exception_reason as ExceptionReason | null,
        building_id: r.building_id === null ? null : String(r.building_id),
        intent_unit_id: r.intent_unit_id === null ? null : String(r.intent_unit_id),
        intent_amount_vnd: r.intent_amount_vnd === null ? null : Number(r.intent_amount_vnd),
        receipt_no: r.receipt_no,
        txn_unit_id: r.txn_unit_id === null ? null : String(r.txn_unit_id),
        received_at: r.received_at.toISOString(),
        resolve_note: r.resolve_note,
        resolved_at: r.resolved_at === null ? null : r.resolved_at.toISOString(),
      })),
      next_cursor: rows.length > limit ? encodeCursor(String(page[page.length - 1]?.id)) : null,
    };
  }

  /**
   * A person settles an exception: book the transfer on a unit (the whole amount, FR-PAY-02, a surplus becomes Dư có
   * by the existing rule) or dismiss it (not a fee payment). Once only: the event row lock and its status decide.
   */
  async resolve(
    actor: Actor,
    id: string,
    input: ResolveExceptionDto,
    requestId?: string,
  ): Promise<PaymentExceptionDto> {
    if (!ID.test(id)) throw notFound();
    const reason = input.reason.trim();
    if (reason === '') throw unprocessable('REASON_REQUIRED', 'Cần lý do', 'reason');
    if (input.action === 'record' && (input.unit_id === undefined || !ID.test(input.unit_id)))
      throw badField('unit_id', 'required');
    const ev = await this.tx.run(async (tx) => {
      const row = await tx.db
        .selectFrom('provider_event')
        .select(['building_id', 'intent_id', 'code'])
        .where('id', '=', id)
        .executeTakeFirst();
      if (!row) return undefined;
      // Not matched yet (a `received` row left by a dead job, RC-01): the code still names its intent and building.
      const byCode =
        row.intent_id === null && row.code !== null
          ? await tx.db
              .selectFrom('payment_intent')
              .select(['id', 'building_id'])
              .where('code', '=', row.code)
              .executeTakeFirst()
          : undefined;
      return { ...row, byCode };
    });
    if (!ev) throw notFound();
    const rawBuilding = ev.building_id === null ? null : String(ev.building_id);
    const rawIntent = ev.intent_id === null ? null : String(ev.intent_id);
    const evBuilding = rawBuilding ?? (ev.byCode ? String(ev.byCode.building_id) : null);
    const evIntent = rawIntent ?? (ev.byCode ? String(ev.byCode.id) : null);
    // The event's own scope first, for both actions: a transfer of another building answers 404 (FR-PAY-22, S3).
    // A transfer without a building is project level: only a global role may dismiss it (AF-013).
    if (evBuilding !== null || input.action === 'dismiss') {
      await this.enforcer.authorizeObject(
        actor,
        PAYMENT_ASSIGN,
        async (): Promise<Resource> => ({
          type: 'provider_event',
          id,
          ...(evBuilding === null ? {} : { buildingId: evBuilding }),
        }),
        requestId,
      );
    }
    let target: { unitId: string; buildingId: string } | undefined;
    if (input.action === 'record') {
      const unitId = input.unit_id as string;
      const unit = await this.enforcer.authorizeObject(
        actor,
        PAYMENT_ASSIGN,
        async (): Promise<UnitResource | undefined> => {
          const u = await this.tx.run((tx) => this.units.get(tx, unitId));
          return u
            ? { type: 'payment_unit', id: u.unitId, unitId: u.unitId, buildingId: u.buildingId }
            : undefined;
        },
        requestId,
      );
      if (evBuilding !== null && evBuilding !== unit.buildingId) {
        throw unprocessable(
          'UNIT_BUILDING_MISMATCH',
          'Căn không thuộc tòa của giao dịch',
          'unit_id',
        );
      }
      target = { unitId: unit.unitId, buildingId: unit.buildingId };
    }
    await this.tx.run(async (tx) => {
      // Lock order as in match (data-model §6): event → intent → period (shared) → unit.
      const row = await tx.db
        .selectFrom('provider_event')
        .select([
          'status',
          'provider',
          'provider_txn_id',
          'transaction_date',
          'amount_vnd',
          'building_id',
          'intent_id',
          'received_at',
        ])
        .where('id', '=', id)
        .forUpdate()
        .executeTakeFirstOrThrow();
      const stale =
        row.status === 'received' &&
        row.received_at.getTime() <= this.clock.now().getTime() - STALE_RECEIVED_MS;
      if (row.status !== 'exception' && !stale) {
        throw conflict('EXCEPTION_NOT_OPEN', 'Giao dịch này không còn trong hàng ngoại lệ');
      }
      // The checks above ran on an unlocked read: a match that committed since may have set the building.
      const rowBuilding = row.building_id === null ? null : String(row.building_id);
      if (
        rowBuilding !== rawBuilding ||
        (row.intent_id === null ? null : String(row.intent_id)) !== rawIntent
      ) {
        throw conflict('EXCEPTION_CHANGED', 'Giao dịch vừa thay đổi, hãy tải lại');
      }
      const rowIntent = evIntent;
      let txnId: string | null = null;
      if (target) {
        if (rowIntent !== null) {
          await tx.db
            .selectFrom('payment_intent')
            .select('id')
            .where('id', '=', rowIntent)
            .forUpdate()
            .execute();
          // P0-5 review: the same transfer already booked from the resident's report (payment_claim, whatever amount
          // was confirmed) must not be booked again from the bank's event; the accountant dismisses this event.
          if (await this.claimBooked(tx, rowIntent)) {
            throw conflict(
              'INTENT_PAID_BY_CLAIM',
              'Mã QR này đã được ghi thu theo báo chuyển khoản của cư dân; hãy bỏ qua giao dịch này (không ghi thu lần nữa)',
            );
          }
        }
        const periodId = (await this.booking.forToday(tx, target.buildingId, this.clock.today()))
          .id;
        await this.ledger.lockUnits(tx, [target.unitId]);
        const txn = await this.post(tx, {
          eventId: id,
          provider: row.provider,
          providerTxnId: row.provider_txn_id,
          transactionDate: row.transaction_date,
          unitId: target.unitId,
          buildingId: target.buildingId,
          periodId,
          amount: Number(row.amount_vnd),
          actorUserId: actor.userId,
          action: 'payment.gateway_resolve',
          reason,
        });
        txnId = txn.id;
        // The exact amount of a still-open intent (late, or booked by hand after a period problem): close it too.
        if (rowIntent !== null) {
          await tx.db
            .updateTable('payment_intent')
            .set({ status: 'paid', paid_txn_id: txn.id, paid_at: this.clock.now() })
            .where('id', '=', rowIntent)
            .where('status', '=', 'pending')
            .where('unit_id', '=', target.unitId)
            .where('amount_vnd', '=', row.amount_vnd)
            .execute();
        }
      } else {
        await this.audit.record(tx, {
          actorUserId: actor.userId,
          action: 'payment.gateway_dismiss',
          objectType: 'provider_event',
          objectId: id,
          buildingId: evBuilding ?? undefined,
          reason,
          correlationId: requestId,
        });
      }
      await tx.db
        .updateTable('provider_event')
        .set({
          status: target ? 'resolved' : 'dismissed',
          txn_id: txnId,
          building_id: target?.buildingId ?? evBuilding,
          resolved_by: actor.userId,
          resolved_at: this.clock.now(),
          resolve_note: reason,
        })
        .where('id', '=', id)
        .execute();
    });
    const list = await this.listExceptions(
      actor,
      { status: 'all', limit: 1, cursor: encodeCursor(String(BigInt(id) + 1n)) },
      requestId,
    );
    const item = list.items[0];
    if (!item || item.id !== id) throw notFound();
    return item;
  }
}
