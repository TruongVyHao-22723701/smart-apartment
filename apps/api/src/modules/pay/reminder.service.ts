import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { sql } from 'kysely';
import { type Actor, PolicyEnforcer, type Resource, StaffDirectoryPort } from '../../auth';
import {
  AuditService,
  Clock,
  IdempotencyService,
  JobScheduler,
  JobWorker,
  type JobResult,
  TxRunner,
  type TxContext,
  normalizeEndpoint,
  requestHash,
} from '../../platform';
import { ConfigReader } from '../cfg';
import { KIND_GENERAL, NotificationPort, noticeScope } from '../ntf';
import type { DebtReminderRunDto, RunDebtRemindersDto } from './debt.dto';
import { ID, type RequestInfo, badField, notFound } from './pay.common';
import { PAYMENT_RECORD } from './payment.service';

export const REMINDER_JOB = 'pay.debt_reminder';
export const REMINDER_KEY = 'pay.reminder_days';
/** Used while no `pay.reminder_days` version is in force (PROPOSAL). */
export const DEFAULT_REMINDER_DAYS = [1, 7, 14] as const;
const MAX_STAGES = 10;
const MAX_STAGE_DAYS = 365;
const PAGE = 200;
/** Offset after midnight (business day) of the daily reminder run: after the NTF jobs. */
const REMINDER_OFFSET_MINUTES = 30;
const NOTICE_VALID_DAYS = 7;
/** Who sends a scheduled reminder: the first of these roles that has a holder in the building. */
const SENDER_ROLES = ['ACCOUNTANT', 'TREASURER', 'BQL_HEAD'] as const;

interface BuildingScope extends Resource {
  buildingId: string;
}

/** `'1,7,14'` → `[1, 7, 14]`; anything not a list of whole days is refused (the caller falls back). */
export function parseReminderDays(text: string): number[] | undefined {
  const parts = text.split(',').map((p) => p.trim());
  if (parts.length === 0 || parts.length > MAX_STAGES) return undefined;
  const days: number[] = [];
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return undefined;
    const n = Number(p);
    if (n < 1 || n > MAX_STAGE_DAYS) return undefined;
    days.push(n);
  }
  return [...new Set(days)].sort((a, b) => a - b);
}

/** The latest stage reached after `daysOverdue` days, or `undefined` before the first one. */
export function stageFor(stages: readonly number[], daysOverdue: number): number | undefined {
  let reached: number | undefined;
  for (const s of stages) if (s <= daysOverdue) reached = s;
  return reached;
}

const vnd = (n: number) => `${n.toLocaleString('vi-VN')} đ`;

interface Candidate {
  unit_id: string;
  building_id: string;
  anchor: string;
  days: number;
  outstanding: string;
  overdue: string;
  credit: string;
}

/**
 * Debt reminders (FR-PAY-09, BR-408): a resident notice goes to the unit when its oldest overdue receivable
 * reaches a configured number of days past due (`pay.reminder_days`, default 1, 7, 14), once per stage. It is only
 * a notice: nothing here blocks or cuts a service (C06). A unit whose Dư có covers the overdue amount is not
 * reminded. The same function backs the daily job and `POST /debt-reminders/run`; the log
 * (`debt_reminder`, unique per unit, anchor and stage) and a transaction-wide lock make a second run harmless.
 */
@Injectable()
export class ReminderService implements OnModuleInit {
  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
    private readonly config: ConfigReader,
    private readonly notify: NotificationPort,
    private readonly staff: StaffDirectoryPort,
    private readonly worker: JobWorker,
    private readonly scheduler: JobScheduler,
    @Inject(Clock) private readonly clock: Clock,
  ) {}

  onModuleInit(): void {
    this.worker.register(REMINDER_JOB, (tx) => this.scheduled(tx));
    this.scheduler.register({
      kind: REMINDER_JOB,
      every: 'day',
      offsetMinutes: REMINDER_OFFSET_MINUTES,
    });
  }

  /** The stages in force today. */
  async stages(tx: TxContext, today: string): Promise<number[]> {
    const entry = await this.config.find(tx, REMINDER_KEY, today);
    const parsed = entry === undefined ? undefined : parseReminderDays(entry.text);
    return parsed ?? [...DEFAULT_REMINDER_DAYS];
  }

  /** The daily job: every building, sent on behalf of the building's accountant (or treasurer, or head). */
  async scheduled(tx: TxContext): Promise<JobResult> {
    const result = await this.run(tx, { buildingIds: undefined, actorId: undefined });
    return { reminded: result.reminded, skipped: result.skipped };
  }

  /** `POST /debt-reminders/run`: the same run, limited to the buildings the caller may record payments in. */
  async runManually(
    actor: Actor,
    input: RunDebtRemindersDto,
    req: RequestInfo,
  ): Promise<DebtReminderRunDto> {
    if (req.idempotencyKey === undefined) throw badField('Idempotency-Key', 'required');
    const key = req.idempotencyKey;
    let buildingIds: string[] | undefined;
    if (input.building_id !== undefined) {
      const scope = await this.enforcer.authorizeObject(
        actor,
        PAYMENT_RECORD,
        async (): Promise<BuildingScope | undefined> =>
          ID.test(input.building_id as string)
            ? { type: 'reminder', buildingId: input.building_id as string }
            : undefined,
        req.requestId,
      );
      buildingIds = [scope.buildingId];
    } else {
      await this.enforcer.authorizeAction(actor, PAYMENT_RECORD, req.requestId);
      const scope = await this.enforcer.scopeFor(actor, PAYMENT_RECORD);
      if (scope.kind === 'buildings') buildingIds = scope.ids;
      else if (scope.kind !== 'all') throw notFound();
    }
    return this.tx.run(async (tx) => {
      const claim = await this.idempotency.claim(tx, {
        key,
        userId: actor.userId,
        endpoint: normalizeEndpoint(req.method, req.url),
        requestHash: requestHash({ ...input }),
      });
      if (claim.kind === 'replay') return claim.body as DebtReminderRunDto;
      const dto = await this.run(tx, { buildingIds, actorId: String(actor.userId) });
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'debt_reminder.run',
        objectType: 'debt_reminder',
        buildingId: input.building_id,
        after: { reminded: dto.reminded, skipped: dto.skipped },
        correlationId: req.requestId,
      });
      await this.idempotency.complete(tx, key, 200, dto);
      return dto;
    });
  }

  /**
   * One pass. `actorId` is the sender (manual run); without it each building's staff sender is looked up.
   * Runs under one transaction-wide lock, so a manual run and the daily job never both send.
   */
  async run(
    tx: TxContext,
    opts: { buildingIds: string[] | undefined; actorId: string | undefined },
  ): Promise<DebtReminderRunDto> {
    await sql`SELECT pg_advisory_xact_lock(hashtextextended('pay.debt_reminder', 0))`.execute(
      tx.db,
    );
    const today = this.clock.today();
    const stages = await this.stages(tx, today);
    const senders = new Map<string, string | null>();
    let reminded = 0;
    let skipped = 0;
    let after = '0';
    for (;;) {
      const page = await this.candidates(tx, today, opts.buildingIds, after);
      if (page.length === 0) break;
      for (const c of page) {
        after = c.unit_id;
        const stage = stageFor(stages, c.days);
        if (stage === undefined || Number(c.credit) >= Number(c.overdue)) {
          skipped += 1;
          continue;
        }
        const sent = await tx.db
          .selectFrom('debt_reminder')
          .select('id')
          .where('unit_id', '=', c.unit_id)
          .where('anchor_due_date', '=', sql<Date>`${c.anchor}::date`)
          .where('stage_days', '=', stage)
          .executeTakeFirst();
        if (sent) {
          skipped += 1;
          continue;
        }
        const sender = opts.actorId ?? (await this.senderOf(tx, c.building_id, senders));
        if (sender === null) {
          skipped += 1;
          continue;
        }
        const notice = await this.notify.announce(tx, {
          kind: KIND_GENERAL,
          pushTopic: 'debt',
          scope: noticeScope.unit(c.unit_id),
          title: 'Nhắc thanh toán công nợ',
          body:
            `Căn hộ của bạn còn khoản quá hạn ${vnd(Number(c.overdue))} ` +
            `(tổng còn nợ ${vnd(Number(c.outstanding))}); khoản cũ nhất đến hạn ngày ${c.anchor}. ` +
            'Vui lòng thanh toán hoặc liên hệ Ban quản lý nếu bạn thấy có sai sót.',
          createdBy: sender,
          validUntil: new Date(this.clock.now().getTime() + NOTICE_VALID_DAYS * 86_400_000),
        });
        const logged = await tx.db
          .insertInto('debt_reminder')
          .values({
            unit_id: c.unit_id,
            building_id: c.building_id,
            anchor_due_date: sql<Date>`${c.anchor}::date`,
            stage_days: stage,
            overdue_vnd: c.overdue,
            outstanding_vnd: c.outstanding,
            announcement_id: notice.announcementId,
            sent_on: sql<Date>`${today}::date`,
          })
          .onConflict((oc) => oc.constraint('debt_reminder_once_key').doNothing())
          .returning('id')
          .executeTakeFirst();
        // The lock and the check above make this unreachable; if it happens, roll back rather than notify twice.
        if (!logged) throw new Error('debt_reminder: reminder already logged after the check');
        await this.audit.record(tx, {
          // A scheduled run has no person behind it (QS-01): the audit actor is empty and the staff member the
          // notice goes out under is named in the payload.
          actorUserId: opts.actorId ?? null,
          action: 'debt_reminder.send',
          objectType: 'unit_debt',
          objectId: c.unit_id,
          buildingId: c.building_id,
          after: {
            trigger: opts.actorId === undefined ? 'schedule' : 'manual',
            on_behalf_of: sender,
            stage_days: stage,
            anchor_due_date: c.anchor,
            overdue_vnd: Number(c.overdue),
            recipients: notice.recipients,
          },
        });
        reminded += 1;
      }
    }
    return { as_of: today, reminded, skipped, stages };
  }

  /** Units with an overdue receivable, oldest due date, amounts and Dư có; paged by unit id. */
  private async candidates(
    tx: TxContext,
    today: string,
    buildingIds: string[] | undefined,
    after: string,
  ): Promise<Candidate[]> {
    if (buildingIds !== undefined && buildingIds.length === 0) return [];
    const scope =
      buildingIds === undefined
        ? sql``
        : sql`AND r.building_id = ANY(${sql.val(buildingIds)}::bigint[])`;
    const res = await sql<Candidate>`
      SELECT r.unit_id::text AS unit_id, r.building_id::text AS building_id,
             to_char(MIN(r.due_date) FILTER (WHERE r.due_date < ${today}::date), 'YYYY-MM-DD') AS anchor,
             (${today}::date - MIN(r.due_date) FILTER (WHERE r.due_date < ${today}::date))::int AS days,
             SUM(r.balance_vnd)::text AS outstanding,
             SUM(r.balance_vnd) FILTER (WHERE r.due_date < ${today}::date)::text AS overdue,
             COALESCE(MAX(b.credit_vnd), 0)::text AS credit
        FROM v_receivable_balance r
        LEFT JOIN v_unit_balance b ON b.unit_id = r.unit_id
       WHERE r.balance_vnd > 0 AND r.unit_id > ${after}::bigint ${scope}
       GROUP BY r.unit_id, r.building_id
      HAVING MIN(r.due_date) FILTER (WHERE r.due_date < ${today}::date) IS NOT NULL
       ORDER BY r.unit_id
       LIMIT ${PAGE}`.execute(tx.db);
    return res.rows;
  }

  private async senderOf(
    tx: TxContext,
    buildingId: string,
    cache: Map<string, string | null>,
  ): Promise<string | null> {
    if (cache.has(buildingId)) return cache.get(buildingId) ?? null;
    let found: string | null = null;
    for (const role of SENDER_ROLES) {
      const ids = await this.staff.userIdsWithRole(tx, [role], buildingId);
      if (ids[0] !== undefined) {
        found = ids[0];
        break;
      }
    }
    cache.set(buildingId, found);
    return found;
  }
}
