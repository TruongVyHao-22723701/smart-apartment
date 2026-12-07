import { Injectable } from '@nestjs/common';
import { type Actor, PolicyEnforcer, type ScopeFilter } from '../../../auth';
import {
  AppError,
  AuditService,
  Clock,
  IdempotencyService,
  requestHash,
  TxRunner,
  type TxContext,
} from '../../../platform';
import { ConfigReader } from '../../cfg';
import { WaterSeriesReader, type WaterSeriesPeriod } from '../../mtr';
import { AiRunGate } from '../control';
import { AiUsageLogger } from '../gateway';
import type {
  AnomalyFlagDto,
  CloseFlagDto,
  FlagListDto,
  ListFlagsQuery,
  RunA3Dto,
  RunA3ResultDto,
} from './anomaly.dto';
import { FLAG_LABEL } from './anomaly.common';
import {
  type A3Config,
  type RuleCode,
  type SeriesPoint,
  evaluatePoint,
  lossExceeds,
  lossPct,
} from './rules';

const RUN = 'config.system';
const READ = 'anomaly_flag.read';
const SUMMARY = 'anomaly_summary.read';
const CLOSE = 'anomaly_flag.close';
const MODEL = { name: 'a3-rules-stats', version: '1' };
const LIST_LIMIT = 200;

export interface RequestInfo {
  requestId?: string;
  idempotencyKey?: string;
}

type Visible = { kind: 'all' } | { kind: 'buildings'; ids: string[] };
function visibleOf(scopes: ScopeFilter[]): Visible | undefined {
  const ids = new Set<string>();
  for (const s of scopes) {
    if (s.kind === 'all') return { kind: 'all' };
    if (s.kind === 'buildings') for (const id of s.ids) ids.add(id);
  }
  return ids.size === 0 ? undefined : { kind: 'buildings', ids: [...ids] };
}

const toPoints = (periods: WaterSeriesPeriod[], unitId: string): SeriesPoint[] =>
  periods.map((p) => ({
    value: p.units.find((u) => u.unitId === unitId)?.consumptionM3x1000 ?? null,
    irregular: p.irregular,
  }));

/**
 * A3 (FR-AI-12…15): rules + statistics on locked water readings. No model is called (D-022: nothing leaves the
 * server); the run still passes the AI controls like every AI feature: Policy first, then the Kill Switch
 * (`AI_STOPPED`, logged), then the A3 feature flag (off => nothing runs), and each run is logged as usage.
 */
@Injectable()
export class AnomalyService {
  constructor(
    private readonly tx: TxRunner,
    private readonly policy: PolicyEnforcer,
    private readonly gate: AiRunGate,
    private readonly usage: AiUsageLogger,
    private readonly series: WaterSeriesReader,
    private readonly config: ConfigReader,
    private readonly audit: AuditService,
    private readonly clock: Clock,
    private readonly idem: IdempotencyService,
  ) {}

  async run(actor: Actor, body: RunA3Dto, req: RequestInfo): Promise<RunA3ResultDto> {
    await this.policy.authorizeAction(actor, RUN, req.requestId);
    const requestedBy = String(actor.userId);
    try {
      await this.gate.assertCanRun('a3');
    } catch (e) {
      if (e instanceof AppError && e.code === 'AI_STOPPED') {
        await this.usage.record({
          feature: 'a3',
          branch: 'local',
          status: 'refused_kill_switch',
          requestedBy,
        });
        throw e;
      }
      if (e instanceof AppError && e.code === 'AI_DISABLED')
        return {
          status: 'skipped',
          units_checked: 0,
          units_skipped: 0,
          flags_created: 0,
          by_rule: {},
        };
      throw e;
    }
    const t0 = performance.now();
    const result = await this.tx.run(async (tx) => {
      if (req.idempotencyKey !== undefined) {
        const claim = await this.idem.claim(tx, {
          key: req.idempotencyKey,
          userId: actor.userId,
          endpoint: 'POST /ai/a3/run',
          requestHash: requestHash(body),
        });
        if (claim.kind === 'replay') return claim.body as RunA3ResultDto;
      }
      const out = await this.execute(tx, actor.userId, body);
      if (req.idempotencyKey !== undefined)
        await this.idem.complete(tx, req.idempotencyKey, 200, out);
      return out;
    });
    await this.usage.record({
      feature: 'a3',
      branch: 'local',
      status: 'ok',
      requestedBy,
      modelName: MODEL.name,
      modelVersion: MODEL.version,
      latencyMs: performance.now() - t0,
    });
    return result;
  }

  private async loadConfig(tx: TxContext, date: string): Promise<A3Config> {
    const c = this.config;
    return {
      minPeriods: await c.int(tx, 'ai.a3.min_periods', date),
      windowPeriods: await c.int(tx, 'ai.a3.window_periods', date),
      zeroPeriods: await c.int(tx, 'ai.a3.zero_periods', date),
      jumpFactor: await c.decimal(tx, 'ai.a3.jump_factor', date),
      zscore: await c.decimal(tx, 'ai.a3.zscore', date),
      lossPct: await c.decimal(tx, 'ai.a3.loss_pct', date),
    };
  }

  /**
   * DATA-2: the rules on one locked period of every building, called by the job queued when the BQL head
   * approves the lock. Same rules and thresholds as `run`; flags dedupe on the unique index, so a second
   * call creates nothing. The caller has already passed the AI gate. Audited as the system (no actor).
   */
  async runForPeriod(tx: TxContext, periodCode: string): Promise<RunA3ResultDto> {
    return this.execute(tx, null, { period_code: periodCode }, 'period_lock');
  }

  private async execute(
    tx: TxContext,
    actorUserId: string | null,
    body: RunA3Dto,
    trigger: 'manual' | 'period_lock' = 'manual',
  ): Promise<RunA3ResultDto> {
    const cfg = await this.loadConfig(tx, this.clock.today());
    const buildings = body.building_id ? [body.building_id] : await this.series.buildings(tx);
    const byRule: Record<string, number> = {};
    let checked = 0;
    let skipped = 0;
    let created = 0;
    let periodCode = body.period_code;
    const add = async (
      buildingId: string,
      unitId: string | null,
      readingId: string | null,
      rule: RuleCode,
      origin: string,
      snapshot: Record<string, unknown>,
    ) => {
      const rows = await tx.db
        .insertInto('anomaly_flag')
        .values({
          building_id: buildingId,
          unit_id: unitId,
          reading_id: readingId,
          rule_code: rule,
          params_snapshot: JSON.stringify(snapshot),
          data_origin: origin as 'real' | 'synthetic' | 'simulated',
          created_at: this.clock.now(),
        })
        .onConflict((oc) => oc.doNothing())
        .returning('id')
        .execute();
      if (rows.length > 0) {
        created += rows.length;
        byRule[rule] = (byRule[rule] ?? 0) + rows.length;
      }
    };
    for (const buildingId of buildings) {
      const periods = await this.series.series(tx, buildingId);
      const at = body.period_code
        ? periods.findIndex((p) => p.code === body.period_code)
        : periods.length - 1;
      if (at < 0) {
        if (body.period_code && body.building_id)
          throw new AppError(422, 'PERIOD_NOT_LOCKED', 'Kỳ chưa khóa chỉ số hoặc chưa có chỉ số');
        continue;
      }
      const target = periods[at]!;
      periodCode ??= target.code;
      const prior = periods.slice(0, at);
      for (const unit of target.units) {
        const history = toPoints(prior, unit.unitId);
        const current: SeriesPoint = {
          value: unit.consumptionM3x1000,
          irregular: target.irregular,
        };
        const usable = history.filter((p) => !p.irregular && p.value !== null).length;
        if (current.irregular || current.value === null) {
          skipped++;
          continue;
        }
        checked++;
        const fired = evaluatePoint(history, current, cfg);
        if (fired.length === 0 && usable < cfg.minPeriods) skipped++;
        for (const rule of fired)
          await add(buildingId, unit.unitId, unit.readingId, rule, target.dataOrigin, {
            period_code: target.code,
            consumption_m3_x1000: current.value,
            history_periods: usable,
            thresholds: cfg,
          });
      }
      const pct = lossPct({
        masterM3x1000: target.masterM3x1000,
        unitsM3x1000: target.units.reduce((s, u) => s + (u.consumptionM3x1000 ?? 0), 0),
        unitsWithoutValue: target.units.filter((u) => u.consumptionM3x1000 === null).length,
      });
      if (lossExceeds(pct, cfg))
        await add(buildingId, null, null, 'master_loss', target.dataOrigin, {
          period_code: target.code,
          master_m3_x1000: target.masterM3x1000,
          loss_pct: pct,
          thresholds: cfg,
        });
    }
    await this.audit.record(tx, {
      actorUserId,
      action: 'ai.a3_run',
      objectType: 'anomaly_flag',
      after: {
        trigger,
        period_code: periodCode ?? null,
        units_checked: checked,
        flags_created: created,
        by_rule: byRule,
      },
    });
    return {
      status: 'done',
      period_code: periodCode,
      units_checked: checked,
      units_skipped: skipped,
      flags_created: created,
      by_rule: byRule,
    };
  }

  /** FR-AI-12/14. `anomaly_flag.read` sees detail; `anomaly_summary.read` (BQT) sees rule and status per building only. */
  async list(actor: Actor, query: ListFlagsQuery, requestId?: string): Promise<FlagListDto> {
    const detail = visibleOf([await this.policy.scopeFor(actor, READ)]);
    const summary = detail ? undefined : visibleOf([await this.policy.scopeFor(actor, SUMMARY)]);
    const visible = detail ?? summary;
    if (!visible) {
      await this.policy.authorizeAction(actor, READ, requestId);
      return { detail: 'full', items: [] };
    }
    const full = detail !== undefined;
    if (
      query.building_id !== undefined &&
      visible.kind === 'buildings' &&
      !visible.ids.includes(query.building_id)
    )
      return { detail: full ? 'full' : 'summary', items: [] };
    return this.tx.run(async (tx) => {
      let q = tx.db.selectFrom('anomaly_flag').selectAll();
      if (query.building_id !== undefined) q = q.where('building_id', '=', query.building_id);
      else if (visible.kind === 'buildings') q = q.where('building_id', 'in', visible.ids);
      if (query.status !== undefined) q = q.where('status', '=', query.status);
      const rows = await q.orderBy('id', 'desc').limit(LIST_LIMIT).execute();
      return {
        detail: full ? ('full' as const) : ('summary' as const),
        items: rows.map((r): AnomalyFlagDto => ({
          id: String(r.id),
          building_id: String(r.building_id),
          unit_id: full && r.unit_id !== null ? String(r.unit_id) : null,
          reading_id: full && r.reading_id !== null ? String(r.reading_id) : null,
          rule_code: r.rule_code,
          label: FLAG_LABEL,
          params_snapshot: full ? (r.params_snapshot as Record<string, unknown>) : {},
          data_origin: r.data_origin,
          status: r.status,
          conclusion: r.conclusion,
          closed_at: r.closed_at ? r.closed_at.toISOString() : null,
          created_at: r.created_at.toISOString(),
        })),
      };
    });
  }

  /** FR-AI-13: close with a conclusion; scope comes from the stored flag, never from the request (NT-B5). */
  async close(
    actor: Actor,
    id: string,
    body: CloseFlagDto,
    req: RequestInfo,
  ): Promise<AnomalyFlagDto> {
    await this.policy.authorizeObject(
      actor,
      CLOSE,
      () =>
        this.tx.run(async (tx) => {
          const row = await tx.db
            .selectFrom('anomaly_flag')
            .select(['id', 'building_id'])
            .where('id', '=', id)
            .executeTakeFirst();
          return row && { type: 'anomaly_flag', id, buildingId: String(row.building_id) };
        }),
      req.requestId,
    );
    return this.tx.run(async (tx) => {
      if (req.idempotencyKey !== undefined) {
        const claim = await this.idem.claim(tx, {
          key: req.idempotencyKey,
          userId: actor.userId,
          endpoint: `POST /anomaly-flags/${id}/close`,
          requestHash: requestHash({ id, ...body }),
        });
        if (claim.kind === 'replay') return claim.body as AnomalyFlagDto;
      }
      const flag = await tx.db
        .selectFrom('anomaly_flag')
        .selectAll()
        .where('id', '=', id)
        .forUpdate()
        .executeTakeFirstOrThrow();
      if (flag.status === 'closed') throw new AppError(409, 'FLAG_CLOSED', 'Cờ đã được đóng');
      const at = this.clock.now();
      await tx.db
        .updateTable('anomaly_flag')
        .set({
          status: 'closed',
          conclusion: body.conclusion,
          closed_by: actor.userId,
          closed_at: at,
        })
        .where('id', '=', id)
        .execute();
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'anomaly_flag.close',
        objectType: 'anomaly_flag',
        objectId: id,
        buildingId: String(flag.building_id),
        before: { status: 'open' },
        after: { status: 'closed', conclusion: body.conclusion },
        correlationId: req.requestId,
      });
      const out: AnomalyFlagDto = {
        id,
        building_id: String(flag.building_id),
        unit_id: flag.unit_id === null ? null : String(flag.unit_id),
        reading_id: flag.reading_id === null ? null : String(flag.reading_id),
        rule_code: flag.rule_code,
        label: FLAG_LABEL,
        params_snapshot: flag.params_snapshot as Record<string, unknown>,
        data_origin: flag.data_origin,
        status: 'closed',
        conclusion: body.conclusion,
        closed_at: at.toISOString(),
        created_at: flag.created_at.toISOString(),
      };
      if (req.idempotencyKey !== undefined)
        await this.idem.complete(tx, req.idempotencyKey, 200, out);
      return out;
    });
  }
}
