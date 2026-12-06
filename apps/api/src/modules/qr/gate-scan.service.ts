import { Injectable } from '@nestjs/common';
import { type Selectable, sql } from 'kysely';
import { type Actor, PolicyEnforcer } from '../../auth';
import { NotificationPort } from '../ntf';
import {
  AppError,
  AuditService,
  Clock,
  IdempotencyService,
  TxRunner,
  type DB,
  type TxContext,
} from '../../platform';
import { ResidencyHistoryReader, UnitCodeReader } from '../res';
import {
  type RequestInfo,
  addHours,
  conflict,
  featureOff,
  hashToken,
  invalid,
  isEffectiveResidency,
  notFound,
} from './qr.common';
import type { GateBackfillDto, GateBackfillOutcomeDto } from './gate-log.dto';
import {
  ID,
  type ScanCheckDto,
  type ScanCheckResultDto,
  type ScanDecisionDto,
  type ScanDirectionValue,
  type ScanOutcomeDto,
  type ScanReason,
} from './qr.dto';
import { idempotent } from './qr.idempotency';
import { QrSettings } from './qr.settings';

type PassRow = Selectable<DB['access_pass']>;
type GateRow = Pick<Selectable<DB['gate']>, 'id' | 'building_id' | 'active'>;
type ScanResultValue = Selectable<DB['gate_scan_log']>['result'];

/** What a refusal writes to `gate_scan_log.result` (api-contract §9.2). */
const DENIED: Record<Exclude<ScanReason, 'ok' | 'guard'>, ScanResultValue> = {
  expired: 'denied_expired',
  no_uses: 'denied_no_uses',
  gate: 'denied_gate',
  revoked: 'denied_revoked',
  unknown: 'denied_unknown',
};

/** The pass as the guard may see it: only for a pass of the gate's own building. */
interface Seen {
  pass: PassRow | undefined;
  /** `false` when a pass with this code exists but belongs to another building (never shown, never linked). */
  sameBuilding: boolean;
}

/**
 * Why `pass` cannot be used for entry now, or `ok`. Precedence: unknown (no such pass, or none in this building's
 * reach), revoked (also when the creating relation no longer gives rights, closing the 00:00 gap of the
 * `ResidencyEnded` sweep), outside the validity window, wrong gate, no uses left. `Clock` supplies `now`, never SQL.
 */
export function entryReason(
  pass: PassRow | undefined,
  gateId: string,
  now: Date,
  creatorEffective: boolean,
): ScanReason {
  if (!pass) return 'unknown';
  if (pass.status !== 'active' || !creatorEffective) return 'revoked';
  if (pass.valid_from.getTime() > now.getTime() || pass.valid_until.getTime() <= now.getTime()) {
    return 'expired';
  }
  if (pass.gate_id !== null && pass.gate_id !== gateId) return 'gate';
  if (pass.remaining_uses <= 0) return 'no_uses';
  return 'ok';
}

/**
 * Guard scan (FR-QR-07/08/09/11, api-contract §9.2). Two steps: `check` has no side effect; `decide` writes exactly
 * one `gate_scan_log` row per call and, for an admitted entry, takes one use with a single conditional UPDATE in the
 * same transaction (READ COMMITTED: two guards on the last use ⇒ the second UPDATE re-reads the row after the first
 * commits and matches nothing). Exit is only recorded (BR-742). No door or device is called (D-010). The code is
 * never stored: the log keeps the pass id, or SHA-256 of the presented code when no pass of this building matches.
 */
@Injectable()
export class GateScanService {
  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly idempotency: IdempotencyService,
    private readonly audit: AuditService,
    private readonly residencies: ResidencyHistoryReader,
    private readonly unitCodes: UnitCodeReader,
    private readonly settings: QrSettings,
    private readonly clock: Clock,
    private readonly notify: NotificationPort,
  ) {}

  // ---------------------------------------------------------------- step 1: check

  async check(actor: Actor, input: ScanCheckDto, requestId?: string): Promise<ScanCheckResultDto> {
    const gate = await this.authorizeAtGate(actor, 'gate.scan', input.gate_id, requestId);
    return this.tx.run(async (tx) => {
      await this.requireEnabled(tx, gate);
      const seen = await this.find(tx, gate, hashToken(input.token));
      const entry = await this.entryReasonOf(tx, seen, gate, this.clock.now());
      const labels = await this.labels(tx, seen);
      // Exit never blocks (FR-QR-08): `reason` only tells what an entry would meet.
      const wouldAllow = input.direction === 'out' || entry === 'ok';
      return { would_allow: wouldAllow, reason: entry, ...labels };
    });
  }

  // ---------------------------------------------------------------- step 2: decide

  async decide(actor: Actor, input: ScanDecisionDto, req: RequestInfo): Promise<ScanOutcomeDto> {
    const deny = input.decision === 'deny';
    const gate = await this.authorizeAtGate(actor, 'gate.scan', input.gate_id, req.requestId);
    if (deny) {
      await this.enforcer.authorizeAction(actor, 'gate.deny', req.requestId);
      await this.enforcer.authorize(
        actor,
        'gate.deny',
        { type: 'gate', id: gate.id, buildingId: gate.building_id },
        req.requestId,
      );
    }
    const reason = input.deny_reason?.trim() ?? '';
    if (deny && reason === '') {
      throw new AppError(422, 'REASON_REQUIRED', 'Cần ghi lý do từ chối', undefined, [
        { field: 'deny_reason', code: 'required' },
      ]);
    }
    if (deny && input.direction === 'out') {
      // FR-QR-08: exit is recorded, never blocked.
      throw new AppError(422, 'VALIDATION', 'Chiều ra chỉ ghi nhận, không từ chối', undefined, [
        { field: 'direction', code: 'out_not_deniable' },
      ]);
    }
    const hash = hashToken(input.token);
    // The stored response and the request fingerprint carry the hash, never the code (backlog: no raw code at rest).
    const bound = { ...input, token: hash };
    return this.tx.run((tx) =>
      idempotent(
        this.idempotency,
        tx,
        actor,
        req,
        bound,
        200,
        () => this.decideIn(tx, actor, input, gate, hash, deny ? reason : null),
        true,
      ),
    );
  }

  private async decideIn(
    tx: TxContext,
    actor: Actor,
    input: ScanDecisionDto,
    gate: GateRow,
    hash: string,
    denyReason: string | null,
  ): Promise<ScanOutcomeDto> {
    await this.requireEnabled(tx, gate);
    const now = this.clock.now();
    const seen = await this.find(tx, gate, hash);
    const log = (result: ScanResultValue, passId: string | null, presented: string | null) =>
      this.writeLog(tx, {
        passId,
        gate,
        guard: actor.userId,
        direction: input.direction,
        result,
        denyReason,
        presented,
        occurredAt: now,
        recordedAt: now,
        backfill: false,
      });
    const known = seen.pass !== undefined && seen.sameBuilding;
    const passId = known ? (seen.pass as PassRow).id : null;
    const presented = known ? null : hash;

    if (denyReason !== null) {
      // The guard refuses even a valid code: no use is taken (api-contract §9.2).
      const logId = await log('denied_by_guard', passId, presented);
      return this.outcome(
        'denied',
        'denied_by_guard',
        'guard',
        logId,
        await this.labels(tx, seen),
        null,
      );
    }
    if (input.direction === 'out') {
      const logId = await log('recorded_out', passId, presented);
      const labels = await this.labels(tx, seen);
      return this.outcome('recorded', 'recorded_out', 'ok', logId, labels, labels.remaining_uses);
    }

    // Entry: re-check inside this transaction, then take the use atomically. Everything that only reads is done
    // before the UPDATE, so the row lock a parallel scan waits on is held for the UPDATE, the log insert and commit.
    let reason = await this.entryReasonOf(tx, seen, gate, now);
    const labels = await this.labels(tx, seen);
    if (reason === 'ok') {
      const taken = await tx.db
        .updateTable('access_pass')
        .set({ remaining_uses: sql<number>`remaining_uses - 1` })
        .where('token_hash', '=', hash)
        .where('building_id', '=', gate.building_id)
        .where('status', '=', 'active')
        .where('remaining_uses', '>', 0)
        .where('valid_from', '<=', now)
        .where('valid_until', '>', now)
        .where((eb) => eb.or([eb('gate_id', 'is', null), eb('gate_id', '=', gate.id)]))
        .returning('remaining_uses')
        .executeTakeFirst();
      if (taken) {
        const logId = await log('allowed', passId, null);
        // D-171: tell whoever made the code that it was used. Generic text, no guest name (D-022).
        if (seen.pass !== undefined)
          await this.notify.notifyUser(tx, {
            residencyId: String(seen.pass.creator_residency_id),
            kind: 'qr_scanned',
            title: 'Mã QR đã được sử dụng',
            body: 'Mã QR bạn tạo vừa được quét tại cổng.',
            link: '/access-passes',
            actorUserId: actor.userId,
          });
        return this.outcome('allowed', 'allowed', 'ok', logId, labels, taken.remaining_uses);
      }
      // Lost the race (another scan took the last use, or the pass was revoked meanwhile): read the new state.
      const fresh = await this.find(tx, gate, hash);
      reason = await this.entryReasonOf(tx, fresh, gate, now);
      if (reason === 'ok') reason = 'no_uses';
      labels.remaining_uses = fresh.pass?.remaining_uses ?? null;
    }
    const result = DENIED[reason as Exclude<ScanReason, 'ok' | 'guard'>];
    const logId = await log(result, passId, presented);
    return this.outcome('denied', result, reason, logId, labels, labels.remaining_uses);
  }

  // ---------------------------------------------------------------- backfill (FR-QR-10, ui-flows §8)

  /**
   * Types in an event that happened while the gate was offline. It writes one marked log row with the real time and
   * nothing else: no use is taken and the pass is not re-judged, because the guard already decided at the time. The
   * server cannot link it to a lost scan request (UI-16), so the screen makes the guard reconcile first.
   */
  async backfill(
    actor: Actor,
    input: GateBackfillDto,
    req: RequestInfo,
  ): Promise<GateBackfillOutcomeDto> {
    const deny = input.decision === 'deny';
    const gate = await this.authorizeAtGate(actor, 'gate.scan', input.gate_id, req.requestId);
    if (deny) {
      await this.enforcer.authorize(
        actor,
        'gate.deny',
        { type: 'gate', id: gate.id, buildingId: gate.building_id },
        req.requestId,
      );
    }
    const reason = input.deny_reason?.trim() ?? '';
    if (deny && reason === '') {
      throw new AppError(422, 'REASON_REQUIRED', 'Cần ghi lý do từ chối', undefined, [
        { field: 'deny_reason', code: 'required' },
      ]);
    }
    if (deny && input.direction === 'out') {
      throw invalid('direction', 'out_not_deniable', 'Chiều ra chỉ ghi nhận, không từ chối');
    }
    const hash = input.token === undefined ? null : hashToken(input.token);
    // The fingerprint carries the hash, never the code.
    const bound = { ...input, token: hash };
    return this.tx.run((tx) =>
      idempotent(
        this.idempotency,
        tx,
        actor,
        req,
        bound,
        200,
        async () => {
          await this.requireEnabled(tx, gate);
          const now = this.clock.now();
          const occurred = new Date(input.occurred_at);
          if (Number.isNaN(occurred.getTime())) throw invalid('occurred_at', 'invalid');
          if (occurred.getTime() > now.getTime()) throw invalid('occurred_at', 'in_future');
          const maxHours = await this.settings.backfillMaxAgeHours(
            tx,
            this.clock.today(),
            gate.building_id,
          );
          if (occurred.getTime() < addHours(now, -maxHours).getTime()) {
            throw invalid('occurred_at', 'too_old');
          }
          const seen = hash === null ? undefined : await this.find(tx, gate, hash);
          const known = seen?.pass !== undefined && seen.sameBuilding;
          const result: ScanResultValue = deny
            ? 'denied_by_guard'
            : input.direction === 'out'
              ? 'recorded_out'
              : 'allowed';
          const logId = await this.writeLog(tx, {
            passId: known ? (seen.pass as PassRow).id : null,
            gate,
            guard: actor.userId,
            direction: input.direction,
            result,
            denyReason: deny ? reason : null,
            presented: known ? null : hash,
            occurredAt: occurred,
            recordedAt: now,
            backfill: true,
          });
          // No code and no free text (it may name a person) in the audit row.
          await this.audit.record(tx, {
            actorUserId: actor.userId,
            action: 'qr.backfill',
            objectType: 'gate',
            objectId: gate.id,
            buildingId: gate.building_id,
            after: {
              log_id: logId,
              direction: input.direction,
              result,
              occurred_at: occurred.toISOString(),
            },
            correlationId: req.requestId,
          });
          return {
            log_id: logId,
            result,
            is_backfill: true,
            pass_matched: known,
            occurred_at: occurred.toISOString(),
            recorded_at: now.toISOString(),
          };
        },
        true,
      ),
    );
  }

  // ---------------------------------------------------------------- helpers

  private async authorizeAtGate(
    actor: Actor,
    action: string,
    gateId: string,
    requestId?: string,
  ): Promise<GateRow> {
    await this.enforcer.authorizeAction(actor, action, requestId);
    if (!ID.test(gateId)) throw notFound();
    const gate = await this.tx.run((tx) =>
      tx.db
        .selectFrom('gate')
        .select(['id', 'building_id', 'active'])
        .where('id', '=', gateId)
        .executeTakeFirst(),
    );
    if (!gate) throw notFound();
    await this.enforcer.authorize(
      actor,
      action,
      { type: 'gate', id: gate.id, buildingId: gate.building_id },
      requestId,
    );
    if (!gate.active) throw conflict('Cổng đã ngừng hoạt động');
    return gate;
  }

  private async requireEnabled(tx: TxContext, gate: GateRow): Promise<void> {
    if (!(await this.settings.enabled(tx, this.clock.today(), gate.building_id)))
      throw featureOff();
  }

  private async find(tx: TxContext, gate: GateRow, hash: string): Promise<Seen> {
    const pass = await tx.db
      .selectFrom('access_pass')
      .selectAll()
      .where('token_hash', '=', hash)
      .executeTakeFirst();
    return { pass, sameBuilding: pass !== undefined && pass.building_id === gate.building_id };
  }

  /** The reason for an entry, including a creator whose relation no longer gives rights. */
  private async entryReasonOf(
    tx: TxContext,
    seen: Seen,
    gate: GateRow,
    now: Date,
  ): Promise<ScanReason> {
    const pass = seen.pass;
    if (!pass) return 'unknown';
    // Another building's code: reason `gate`, and its details are never shown to this gate.
    if (!seen.sameBuilding) return 'gate';
    const items = await this.residencies.forUnit(tx, pass.unit_id);
    const today = this.clock.today();
    const creator = items.find((r) => r.id === pass.creator_residency_id);
    const effective =
      creator !== undefined &&
      isEffectiveResidency(
        { status: creator.status, validFrom: creator.validFrom, validTo: creator.validTo },
        today,
      );
    return entryReason(pass, gate.id, now, effective);
  }

  private async labels(
    tx: TxContext,
    seen: Seen,
  ): Promise<Omit<ScanCheckResultDto, 'would_allow' | 'reason'>> {
    const pass = seen.pass;
    if (!pass || !seen.sameBuilding) {
      return {
        guest_label: null,
        guest_count: null,
        guest_plate: null,
        visit_purpose: null,
        unit_label: null,
        kind: null,
        remaining_uses: null,
      };
    }
    const codes = await this.unitCodes.codesOf(tx, [pass.unit_id]);
    return {
      guest_label: pass.guest_label,
      guest_count: pass.guest_count,
      guest_plate: pass.guest_plate,
      visit_purpose: pass.visit_purpose,
      unit_label: codes.get(pass.unit_id) ?? null,
      kind: pass.kind,
      remaining_uses: pass.remaining_uses,
    };
  }

  private outcome(
    decision: ScanOutcomeDto['decision'],
    result: ScanResultValue,
    reason: ScanReason,
    logId: string,
    labels: Omit<ScanCheckResultDto, 'would_allow' | 'reason'>,
    remaining: number | null,
  ): ScanOutcomeDto {
    return {
      decision,
      result,
      reason,
      log_id: logId,
      remaining_uses: remaining,
      guest_label: labels.guest_label,
      guest_count: labels.guest_count,
      guest_plate: labels.guest_plate,
      visit_purpose: labels.visit_purpose,
      unit_label: labels.unit_label,
      kind: labels.kind,
    };
  }

  private async writeLog(
    tx: TxContext,
    row: {
      passId: string | null;
      gate: GateRow;
      guard: string;
      direction: ScanDirectionValue;
      result: ScanResultValue;
      denyReason: string | null;
      presented: string | null;
      occurredAt: Date;
      recordedAt: Date;
      backfill: boolean;
    },
  ): Promise<string> {
    const inserted = await tx.db
      .insertInto('gate_scan_log')
      .values({
        pass_id: row.passId,
        gate_id: row.gate.id,
        building_id: row.gate.building_id,
        guard_user_id: row.guard,
        direction: row.direction,
        result: row.result,
        deny_reason: row.denyReason,
        presented_hash: row.presented,
        occurred_at: row.occurredAt,
        recorded_at: row.recordedAt,
        is_backfill: row.backfill,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    return inserted.id;
  }
}
