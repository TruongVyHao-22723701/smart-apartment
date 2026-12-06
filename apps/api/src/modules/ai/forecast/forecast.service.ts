import { Injectable } from '@nestjs/common';
import { type Actor, PolicyEnforcer } from '../../../auth';
import { AppError, Clock, TxRunner, type TxContext } from '../../../platform';
import { ConfigReader } from '../../cfg';
import { WaterSeriesReader } from '../../mtr';
import type { A3Config } from '../anomaly';
import { AiRunGate } from '../control';
import { AiUsageLogger } from '../gateway';
import type { WaterForecastDto, WaterForecastQuery } from './forecast.dto';
import { analyzeBuilding } from './insight';
import { WATER_MODEL } from './water-model';

/** Same reader set as the A3 flags (BQL_HEAD, ACCOUNTANT, TECH), so no new grant: residents do not see it (SRS §A3). */
const READ = 'anomaly_flag.read';
const LABEL = 'cần kiểm tra';

/**
 * STANDOUT-01: read-only forecast + residual score of one building's monthly water. Runs locally in Node
 * (nothing leaves the server, D-022), behind the same controls as A3: Policy first, Kill Switch, A3 feature flag.
 * It stores nothing: flags are still created by A3; this layer only explains and ranks.
 */
@Injectable()
export class WaterForecastService {
  constructor(
    private readonly tx: TxRunner,
    private readonly policy: PolicyEnforcer,
    private readonly gate: AiRunGate,
    private readonly usage: AiUsageLogger,
    private readonly series: WaterSeriesReader,
    private readonly config: ConfigReader,
    private readonly clock: Clock,
  ) {}

  async building(
    actor: Actor,
    query: WaterForecastQuery,
    requestId?: string,
  ): Promise<WaterForecastDto> {
    // Role check first (403 + authz.denied audit), then the building scope: out of scope answers like a missing
    // building (S3), so nothing is learnt about other buildings.
    await this.policy.authorizeAction(actor, READ, requestId);
    const scope = await this.policy.scopeFor(actor, READ);
    const allowed =
      scope.kind === 'all' || (scope.kind === 'buildings' && scope.ids.includes(query.building_id));
    if (!allowed) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy tòa');
    const base = {
      building_id: query.building_id,
      label: LABEL,
      model: {
        name: WATER_MODEL.name,
        version: WATER_MODEL.version,
        z_threshold: WATER_MODEL.z_threshold,
        trained_on: WATER_MODEL.trained_on,
        attribution: WATER_MODEL.attribution,
      },
    };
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
        return { ...base, status: 'stopped', period_code: null, items: [] };
      }
      if (e instanceof AppError && e.code === 'AI_DISABLED')
        return { ...base, status: 'disabled', period_code: null, items: [] };
      throw e;
    }
    const t0 = performance.now();
    const insight = await this.tx.run(async (tx) => {
      const periods = await this.series.series(tx, query.building_id);
      const model = { ...WATER_MODEL, z_threshold: await this.zThreshold(tx) };
      return analyzeBuilding(periods, model, await this.a3Config(tx), query.period_code);
    });
    await this.usage.record({
      feature: 'a3',
      branch: 'local',
      status: 'ok',
      requestedBy,
      modelName: WATER_MODEL.name,
      modelVersion: WATER_MODEL.version,
      latencyMs: performance.now() - t0,
    });
    return {
      ...base,
      status: 'ok',
      period_code: insight.periodCode,
      items: insight.units.map((u) => ({
        unit_id: u.unitId,
        actual_m3: u.actualM3,
        forecast_m3: u.forecastM3,
        low_m3: u.lowM3,
        high_m3: u.highM3,
        z: u.z,
        status: u.status,
        a3_rules: u.a3Rules,
        check: u.check,
        building_shift_pct: u.buildingShiftPct,
        next_forecast_m3: u.nextForecastM3,
        history: u.history,
        reasons: u.reasons,
      })),
    };
  }

  /** FR-AI-15: threshold is configuration; an unset key falls back to the value chosen at training time. */
  private async zThreshold(tx: TxContext): Promise<number> {
    try {
      return await this.config.decimal(tx, 'ai.forecast.z_threshold', this.clock.today());
    } catch {
      return WATER_MODEL.z_threshold;
    }
  }

  private async a3Config(tx: TxContext): Promise<A3Config> {
    const c = this.config;
    const date = this.clock.today();
    return {
      minPeriods: await c.int(tx, 'ai.a3.min_periods', date),
      windowPeriods: await c.int(tx, 'ai.a3.window_periods', date),
      zeroPeriods: await c.int(tx, 'ai.a3.zero_periods', date),
      jumpFactor: await c.decimal(tx, 'ai.a3.jump_factor', date),
      zscore: await c.decimal(tx, 'ai.a3.zscore', date),
      lossPct: await c.decimal(tx, 'ai.a3.loss_pct', date),
    };
  }
}
