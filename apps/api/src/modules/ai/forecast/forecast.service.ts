import { Injectable } from '@nestjs/common';
import { type Actor, PolicyEnforcer } from '../../../auth';
import { AppError, Clock, TxRunner, type TxContext } from '../../../platform';
import { ConfigReader } from '../../cfg';
import { WaterSeriesReader } from '../../mtr';
import { UnitCodeReader } from '../../res';
import type { A3Config } from '../anomaly';
import { type AiExplanationDto, LlmExplainer } from '../assistant';
import { AiRunGate } from '../control';
import { AiUsageLogger } from '../gateway';
import type {
  WaterExplainBody,
  WaterForecastDto,
  WaterForecastQuery,
  WaterForecastUnitDto,
} from './forecast.dto';
import { analyzeBuilding } from './insight';
import { WATER_MODEL } from './water-model';

/** Same reader set as the A3 flags (BQL_HEAD, ACCOUNTANT, TECH), so no new grant: residents do not see it (SRS §A3). */
const READ = 'anomaly_flag.read';
const EMPTY = { period_code: null, periods: [], pending_period_code: null, items: [] };
const LABEL = 'cần kiểm tra';
const STATUS_TEXT: Record<WaterForecastUnitDto['status'], string> = {
  high: 'cao hơn hẳn mức thường',
  low: 'thấp hơn hẳn mức thường',
  normal: 'trong mức thường, nhưng có dấu hiệu khác cần xem',
  insufficient_history: 'chưa đủ lịch sử để dự báo',
  no_reading: 'kỳ này chưa có chỉ số',
  irregular: 'kỳ không thường lệ',
};
const RULE_LABEL: Record<string, string> = {
  zero_streak: 'bằng 0 nhiều kỳ liền',
  jump: 'tăng đột biến so với trung bình',
  zscore: 'lệch xa mức thường dùng',
  master_loss: 'chênh đồng hồ tổng',
};

/** D-182: the only data sent to the LLM for a water explanation: figures and fixed labels, no unit or building id. */
export function waterExplainFacts(
  u: WaterForecastUnitDto,
): Array<readonly [string, string | number]> {
  const n = (v: number | null) => (v === null ? 'không có' : Math.round(v * 10) / 10);
  return [
    ['Loại', 'tiêu thụ nước một kỳ của một căn hộ, so với mức thường dùng của chính căn đó'],
    ['Nhận định', STATUS_TEXT[u.status]],
    ['Tiêu thụ kỳ này (m³)', n(u.actual_m3)],
    ['Mức dự kiến (m³)', n(u.forecast_m3)],
    ['Mức thường (m³)', `${n(u.low_m3)} đến ${n(u.high_m3)}`],
    ['Cả tòa kỳ này so với thường lệ (%)', n(u.building_shift_pct)],
    ['Dấu hiệu khác', u.a3_rules.map((r) => RULE_LABEL[r] ?? 'bất thường').join('; ') || 'không'],
    ['Cách viết', 'tiếng Việt đơn giản cho nhân viên quản lý, không dùng thuật ngữ thống kê'],
    ['12 kỳ gần nhất (m³, cũ đến mới)', u.history.map((h) => n(h)).join(' ; ')],
    ['Nhãn hệ thống', `"${LABEL}" (chưa phải kết luận rò rỉ)`],
  ];
}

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
    private readonly explainer: LlmExplainer,
    private readonly unitCodes: UnitCodeReader,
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
        return { ...base, ...EMPTY, status: 'stopped' };
      }
      if (e instanceof AppError && e.code === 'AI_DISABLED')
        return { ...base, ...EMPTY, status: 'disabled' };
      throw e;
    }
    const t0 = performance.now();
    const { insight, codes } = await this.tx.run(async (tx) => {
      const periods = await this.series.series(tx, query.building_id);
      const ids = [...new Set(periods.flatMap((p) => p.units.map((u) => u.unitId)))];
      const codes = await this.unitCodes.codesOf(tx, ids);
      const model = { ...WATER_MODEL, z_threshold: await this.zThreshold(tx) };
      const insight = analyzeBuilding(
        periods,
        model,
        await this.a3Config(tx),
        query.period_code,
        (id) => codes.get(id) ?? id,
      );
      return { insight, codes };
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
      periods: insight.periods,
      pending_period_code: insight.pendingPeriodCode,
      items: insight.units.map((u) => ({
        unit_id: u.unitId,
        unit_code: codes.get(u.unitId) ?? null,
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

  /**
   * D-182: plain-language explanation of one unit marked "cần kiểm tra". Same Policy, scope and AI controls as the
   * forecast (it reuses `building`). Only figures go out: m³, the usual range, the building-wide shift and plain
   * labels; never the unit id/code, the building or a name (D-022).
   */
  async explain(
    actor: Actor,
    body: WaterExplainBody,
    requestId?: string,
  ): Promise<AiExplanationDto> {
    const forecast = await this.building(
      actor,
      { building_id: body.building_id, period_code: body.period_code },
      requestId,
    );
    if (forecast.status !== 'ok')
      return {
        text: 'Tính năng phân tích nước đang tạm dừng hoặc đang tắt.',
        explanation_source: 'local',
        local_reason: 'off',
      };
    const u = forecast.items.find((i) => i.unit_id === body.unit_id);
    if (!u || !u.check)
      throw new AppError(404, 'NOT_FOUND', 'Căn này không bị đánh dấu cần kiểm tra trong kỳ');
    const facts = waterExplainFacts(u);
    const e = await this.explainer.explain({
      feature: 'a3',
      requestedBy: String(actor.userId),
      facts,
      local: u.reasons.join(' '),
    });
    return { text: e.text, explanation_source: e.source, local_reason: e.localReason };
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
