import { Injectable } from '@nestjs/common';
import { type Actor, PolicyEnforcer } from '../../auth';
import { AppError, TxRunner } from '../../platform';
import { RECEIVABLE_READ_OWN } from '../pay';
import { ResidencyHistoryReader } from '../res';
import { AnalyticsData, type Snapshot } from './analytics.data';
import type { MyUsageDto, MyUsageQuery, Utility } from './analytics.dto';
import { explain, peerGroupText } from './explain';
import { round, shiftPeriod } from './metrics';
import { peerHousehold, unitMetrics } from './unit-metrics';

/** A resident reads only the flat they live in (effective residency): the same scope as their own receivables. */
const OWN = RECEIVABLE_READ_OWN;
const UNIT_LABEL = { water: 'm³', elec: 'kWh' } as const;
const r2 = (n: number | null) => (n === null ? null : round(n, 2));

@Injectable()
export class UsageService {
  constructor(
    private readonly tx: TxRunner,
    private readonly policy: PolicyEnforcer,
    private readonly data: AnalyticsData,
    private readonly residencies: ResidencyHistoryReader,
  ) {}

  async mine(actor: Actor, q: MyUsageQuery, requestId?: string): Promise<MyUsageDto> {
    await this.policy.authorizeAction(actor, OWN, requestId);
    const scope = await this.policy.scopeFor(actor, OWN);
    const own = scope.kind === 'units' ? scope.ids : [];
    // Another resident's flat is refused outright (AC-14): the answer never depends on whether it exists.
    if (q.unit_id !== undefined && !own.includes(q.unit_id))
      throw new AppError(403, 'FORBIDDEN', 'Không có quyền xem căn này');
    const unitId = q.unit_id ?? [...own].sort((a, b) => Number(a) - Number(b))[0];
    if (unitId === undefined) throw new AppError(404, 'NOT_FOUND', 'Bạn chưa có căn đang ở');
    const utility = q.utility ?? 'water';
    const n = q.periods ?? 13;

    return this.tx.run(async (tx) => {
      const snap = await this.data.load(tx);
      const u = snap.byId.get(unitId);
      if (!u) throw new AppError(404, 'NOT_FOUND', 'Chưa có số liệu điện nước cho căn này');
      // LC-05 (D-177): only the months the person is related to the flat, never a previous household's.
      const spans =
        actor.personId === undefined
          ? []
          : await this.residencies.personWindows(tx, actor.personId, unitId);
      const inWindow = (period: string) =>
        spans.some(
          (w) =>
            `${period}-31` >= w.validFrom && (w.validTo === null || `${period}-01` <= w.validTo),
        );
      // Newest month with a value for this flat inside the window, open periods included (provisional), unless a
      // period is asked for; a month outside the window answers like a month without data.
      let k =
        q.period_code === undefined
          ? snap.latestIndexOfUnit(utility, unitId)
          : snap.indexOf(q.period_code);
      if (q.period_code === undefined)
        while (k >= 0 && !inWindow(snap.periods[k]!))
          k = this.previousWithValue(snap, utility, unitId, k);
      if (k < 0 || !inWindow(snap.periods[k]!))
        throw new AppError(404, 'NOT_FOUND', 'Chưa có số liệu điện nước cho căn này');
      const code = snap.periods[k]!;
      const pts = snap.pts(utility, unitId);
      const sameLast = (i: number) => {
        const j = snap.indexOf(shiftPeriod(snap.periods[i]!, -12));
        return j >= 0 && inWindow(snap.periods[j]!) ? r2(pts[j]?.value ?? null) : null;
      };
      const m = unitMetrics(snap, utility, unitId, k);
      const series = [];
      for (let i = Math.max(1, k - n + 1); i <= k; i++) {
        if (!inWindow(snap.periods[i]!)) continue;
        series.push({
          period_code: snap.periods[i]!,
          c: r2(pts[i]?.value ?? null),
          same_period_last_year: sameLast(i),
          peer_median: r2(unitMetrics(snap, utility, unitId, i).peer?.median ?? null),
        });
      }
      const flags =
        utility === 'water'
          ? await tx.db
              .selectFrom('v_analytics_flag')
              .select('rule_code')
              .where('unit_id', '=', unitId)
              .where('period_code', '=', code)
              .execute()
          : [];
      // A comparison with a month outside the window would reveal the previous household's use: left out.
      const yoy = snap.indexOf(shiftPeriod(code, -12));
      const u2 = m.u2From !== null && inWindow(snap.periods[m.u2From]!) ? m.u2 : null;
      const u3 = yoy >= 0 && inWindow(snap.periods[yoy]!) ? m.u3 : null;
      const prev =
        m.u2From === null || u2 === null
          ? null
          : { periodCode: snap.periods[m.u2From]!, value: pts[m.u2From]!.value! };
      const explanation =
        m.c === null
          ? 'Kỳ này chưa có chỉ số của căn bạn.'
          : explain({
              utility,
              periodCode: code,
              value: m.c,
              prev,
              u2,
              u3,
              u5: m.u5,
              rank: m.u5b,
              unitType: u.unitType,
              bedrooms: u.bedrooms,
              household: peerHousehold(snap, unitId, m.peer),
              rules: flags.map((f) => String(f.rule_code)),
            });

      // Fee of the newest period that has a bill for this flat.
      const fees = await tx.db
        .selectFrom('v_analytics_receivable_period')
        .select(['period_code', 'due_date', 'balance_vnd'])
        .where('unit_id', '=', unitId)
        .execute();
      const latest = fees
        .map((f) => String(f.period_code))
        .filter(inWindow)
        .sort()
        .at(-1);
      const cur = fees.filter((f) => f.period_code === latest);
      const fee =
        latest === undefined
          ? null
          : {
              period_code: latest,
              amount_vnd: cur.reduce((s, f) => s + Number(f.balance_vnd), 0),
              due_date: cur[0]!.due_date!.toISOString().slice(0, 10),
            };
      return {
        utility,
        unit_label: UNIT_LABEL[utility],
        unit_id: unitId,
        unit_code: u.code,
        period_code: code,
        data_label: 'Dữ liệu giả lập',
        is_provisional: !snap.isLocked(k),
        peer_group: peerGroupText(u.unitType, peerHousehold(snap, unitId, m.peer)),
        c: r2(m.c),
        series,
        u2,
        u3,
        u5: m.u5,
        u5b: m.u5b,
        u6: m.u6,
        explanation,
        fee_due: fee,
      };
    });
  }

  /** Index of the closest earlier period in which the flat has a value, or -1. */
  private previousWithValue(
    snap: Snapshot,
    utility: Utility,
    unitId: string,
    from: number,
  ): number {
    const v = snap.data(utility).units.get(unitId) ?? [];
    for (let i = from - 1; i >= 0; i--) if (v[i] != null) return i;
    return -1;
  }
}
