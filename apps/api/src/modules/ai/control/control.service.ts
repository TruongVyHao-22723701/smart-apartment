import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { type Actor, PolicyEnforcer, PolicyPort } from '../../../auth';
import {
  AppError,
  AuditService,
  Clock,
  IdempotencyService,
  requestHash,
  TxRunner,
  type TxContext,
} from '../../../platform';
import { type AiStatusDto, type FlagKey } from './control.dto';

const [ACTIVATE, RELEASE, FLAGS, CONFIGURE] =
  'ai.control.killswitch_activate ai.control.killswitch_release ai.control.flags_write ai.faq.configure'.split(
    ' ',
  ) as [string, string, string, string];
const DEFAULTS: Readonly<Record<string, string>> = {
  kill_switch: 'off',
  local_ai: 'on',
  // D-178: the external LLM (Gemini) is on by default; L0 is the system admin's emergency off switch.
  external_llm: 'L1',
  feature_a1: 'on',
  feature_a2: 'on',
  feature_a3: 'on',
  feature_ocr: 'off',
};

@Injectable()
export class AiControlService {
  constructor(
    private readonly tx: TxRunner,
    private readonly policy: PolicyEnforcer,
    private readonly decider: PolicyPort,
    private readonly audit: AuditService,
    private readonly clock: Clock,
    private readonly idem: IdempotencyService,
  ) {}

  async status(actor: Actor): Promise<AiStatusDto> {
    // The API grants read access through either catalogue action, without changing Policy.
    const configure = await this.decider.decide(actor, CONFIGURE);
    await this.policy.authorizeAction(actor, configure.effect === 'allow' ? CONFIGURE : ACTIVATE);
    return this.tx.run((tx) => this.snapshot(tx));
  }

  async snapshot(tx: TxContext): Promise<AiStatusDto> {
    const rows = await tx.db
      .selectFrom('v_ai_control_state')
      .select(['control_key', 'value'])
      .execute();
    const values: Record<string, string> = { ...DEFAULTS };
    for (const row of rows)
      if (row.control_key && row.value !== null) values[row.control_key] = row.value;
    // Corrupt/unknown stored state must never silently enable AI (including external AI).
    for (const key of Object.keys(DEFAULTS)) {
      if (
        key === 'external_llm'
          ? !['L0', 'L1'].includes(values[key]!)
          : !['on', 'off'].includes(values[key]!)
      ) {
        throw new AppError(503, 'AI_STATE_INVALID', 'Không đọc được trạng thái AI an toàn');
      }
    }
    const history = await tx.db
      .selectFrom('ai_control_event')
      .selectAll()
      .orderBy('at', 'desc')
      .orderBy('id', 'desc')
      .limit(50)
      .execute();
    return {
      kill_switch: values.kill_switch === 'on',
      local_ai: values.local_ai === 'on',
      external_llm: values.external_llm as 'L0' | 'L1',
      features: {
        a1: values.feature_a1 === 'on',
        a2: values.feature_a2 === 'on',
        a3: values.feature_a3 === 'on',
        ocr: values.feature_ocr === 'on',
      },
      history: history.map((e) => ({ ...e, at: e.at.toISOString() })),
    };
  }

  async change(
    actor: Actor,
    key: 'kill_switch' | FlagKey,
    value: string,
    reason: string,
    idempotencyKey: string,
    endpoint: string,
  ): Promise<AiStatusDto> {
    const action = key === 'kill_switch' ? (value === 'on' ? ACTIVATE : RELEASE) : FLAGS;
    await this.policy.authorizeAction(actor, action);
    if (
      !(key in DEFAULTS) ||
      (key === 'external_llm' ? !['L0', 'L1'].includes(value) : !['on', 'off'].includes(value)) ||
      !reason.trim() ||
      reason.length > 1000
    )
      throw new AppError(400, 'BAD_REQUEST', 'Cờ hoặc lý do không hợp lệ');
    return this.tx.run(async (tx) => {
      const claim = await this.idem.claim(tx, {
        key: idempotencyKey,
        userId: actor.userId,
        endpoint,
        requestHash: requestHash({ key, value, reason }),
      });
      if (claim.kind === 'replay') return claim.body as AiStatusDto;
      // One lock for all keys: old_value, the event, audit and response describe one ordered change.
      await sql`select pg_advisory_xact_lock(7608006)`.execute(tx.db);
      const previous = await tx.db
        .selectFrom('v_ai_control_state')
        .selectAll()
        .where('control_key', '=', key)
        .executeTakeFirst();
      const at = this.clock.now();
      if (previous?.at && previous.at.getTime() > at.getTime())
        throw new AppError(503, 'CLOCK_SKEW', 'Đồng hồ chưa sẵn sàng cho thay đổi AI');
      const old = previous?.value ?? DEFAULTS[key]!;
      const event = await tx.db
        .insertInto('ai_control_event')
        .values({
          control_key: key,
          new_value: value,
          old_value: old,
          changed_by: actor.userId,
          reason: reason.trim(),
          at,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'ai.control_change',
        objectType: 'ai_control_event',
        objectId: event.id,
        before: { key, value: old },
        after: { key, value },
        reason: reason.trim(),
      });
      const result = await this.snapshot(tx);
      await this.idem.complete(tx, idempotencyKey, 200, result);
      return result;
    });
  }
}

export type AiRunKind = 'a1' | 'a2' | 'a3' | 'ocr';
/** S16 must call this after its user-action Policy check, immediately before running AI.
 * AI_STOPPED maps to ai_usage_log.status=refused_kill_switch in S16; never apply this to control routes.
 * No cached flags: a new invocation reads committed DB state, even in another process.
 */
@Injectable()
export class AiRunGate {
  constructor(
    private readonly controls: AiControlService,
    private readonly tx: TxRunner,
  ) {}
  /**
   * D-173/D-178: the external LLM may run unless the Kill Switch is on or the system admin switched it off (L0). It is
   * on by default (L1). The key, the daily cap and the PII masking are checked by the caller.
   */
  async externalLlmOn(): Promise<boolean> {
    const state = await this.tx.run((tx) => this.controls.snapshot(tx));
    return !state.kill_switch && state.external_llm === 'L1';
  }
  async assertCanRun(kind: AiRunKind): Promise<void> {
    const state = await this.tx.run((tx) => this.controls.snapshot(tx));
    if (state.kill_switch) throw new AppError(403, 'AI_STOPPED', 'Trợ lý AI đang tạm dừng');
    if (!state.local_ai || state.features[kind] !== true)
      throw new AppError(403, 'AI_DISABLED', 'Tính năng AI đang tắt');
  }
}
