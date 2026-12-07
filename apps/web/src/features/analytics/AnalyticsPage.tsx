import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { Button, DataRegion, DataTable, SelectField, StatusBadge } from '../../ui';
import { HeatmapGrid, HeatmapLegend, LineChart, Sparkline, StackedBar } from '../../ui/charts';
import type { HeatCell } from '../../ui/charts';
import { useSession } from '../auth/session';
import { analytics, type AnalyticsApi } from './api';
import { CreateTicketDialog, type TicketTarget } from './CreateTicketDialog';
import {
  RULE_TEXT,
  UNIT_TEXT,
  UTILITY_TEXT,
  fmt0,
  fmt1,
  fmt2,
  longPeriod,
  pctChange,
  shortPeriod,
} from './format';
import {
  ElecNote,
  ProvisionalBadge,
  SimBadge,
  UtilityToggle,
  useApi,
  useBuildings,
} from './shared';
import type { AnomalyRowDto, OverviewDto, Utility } from './types';
import { useLoad } from './useLoad';

const READ_ROLES = ['BQL_HEAD', 'BQT_REP'];
const vnd = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 });
const millions = (v: number) =>
  `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(v / 1_000_000)} tr`;
const AGING_LABEL = {
  '0-30': '0–30 ngày',
  '31-60': '31–60 ngày',
  '61-90': '61–90 ngày',
  '90+': 'Trên 90 ngày',
} as const;
const AGING_TONE = {
  '0-30': 'success',
  '31-60': 'warning',
  '61-90': 'accent',
  '90+': 'danger',
} as const;

/** §5.1: one page for the head of the management board. Read-only for the owners' representative. */
export function AnalyticsPage() {
  const { user } = useSession();
  const roles = user?.roles.map((r) => r.role_code) ?? [];
  const allowed = roles.some((r) => READ_ROLES.includes(r));
  const canAct = roles.includes('BQL_HEAD');
  const api = useApi();
  const a = useMemo(() => analytics(api), [api]);
  const { buildings, failed } = useBuildings(api, allowed);
  const [buildingId, setBuildingId] = useState('');
  const [period, setPeriod] = useState('');
  const [utility, setUtility] = useState<Utility>('water');
  const [metric, setMetric] = useState<'u4' | 'u5'>('u5');

  useEffect(() => {
    if (buildings[0]) setBuildingId((cur) => cur || buildings[0]!.id);
  }, [buildings]);

  if (!allowed)
    return (
      <main className="mx-auto max-w-3xl p-4 lg:p-8">
        <p role="alert">Trang này dành cho Trưởng BQL và đại diện Ban quản trị.</p>
      </main>
    );

  return (
    <main className="mx-auto max-w-6xl space-y-8 p-4 lg:p-8">
      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-4xl">Tổng quan vận hành</h1>
          <SimBadge />
        </div>
        <p className="text-muted">
          Điện nước tháng này so với các kỳ trước, căn nào cần kiểm tra và việc nên làm trước.
          {!canAct && ' Bạn xem ở chế độ chỉ đọc.'}
        </p>
        <div className="grid gap-4 sm:grid-cols-2 lg:max-w-2xl">
          <SelectField
            label="Tòa"
            value={buildingId}
            onChange={(e) => {
              setBuildingId(e.target.value);
              setPeriod('');
            }}
          >
            {buildings.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </SelectField>
          <PeriodSelect api={a} buildingId={buildingId} value={period} onChange={setPeriod} />
        </div>
        {failed && <p role="alert">Không tải được danh sách tòa.</p>}
      </header>

      {buildingId && (
        <>
          <Kpis api={a} buildingId={buildingId} period={period} />
          {/* The API gives the owners' representative the overview only (S2 handoff §quyền). */}
          {canAct && (
            <>
              <div className="flex flex-wrap items-end gap-4">
                <UtilityToggle value={utility} onChange={setUtility} />
                {utility === 'elec' && <ElecNote />}
              </div>
              <TrendSection api={a} buildingId={buildingId} utility={utility} />
              <HeatSection
                api={a}
                buildingId={buildingId}
                period={period}
                utility={utility}
                metric={metric}
                onMetric={setMetric}
              />
              <AnomalySection api={a} buildingId={buildingId} period={period} canAct={canAct} />
            </>
          )}
        </>
      )}
    </main>
  );
}

/** The 24 periods the series endpoint knows, newest first; '' = the latest locked one. */
function PeriodSelect({
  api,
  buildingId,
  value,
  onChange,
}: {
  api: AnalyticsApi;
  buildingId: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const [codes, setCodes] = useState<string[]>([]);
  useEffect(() => {
    if (!buildingId) return;
    const abort = new AbortController();
    api
      .series({ building_id: buildingId, utility: 'water' }, abort.signal)
      .then((d) => !abort.signal.aborted && setCodes(d.items.map((i) => i.period_code).reverse()))
      .catch(() => undefined);
    return () => abort.abort();
  }, [api, buildingId]);
  return (
    <SelectField label="Kỳ" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Kỳ khóa mới nhất</option>
      {codes.map((c) => (
        <option key={c} value={c}>
          {longPeriod(c)}
        </option>
      ))}
    </SelectField>
  );
}

// ---- KPI cards ---------------------------------------------------------------------------------

interface KpiProps {
  label: string;
  value: string;
  delta?: { arrow: string; text: string; of: string } | null;
  spark?: (number | null)[];
  extra?: ReactNode;
  href?: string;
}

function Kpi({ label, value, delta, spark, extra, href }: KpiProps) {
  const body = (
    <>
      <p className="kicker">{label}</p>
      <p className="mt-1 font-display text-3xl font-semibold tabular-nums">{value}</p>
      {delta && (
        <p className="mt-1 text-sm">
          <span aria-hidden="true">{delta.arrow}</span> {delta.text}{' '}
          <span className="text-muted">{delta.of}</span>
        </p>
      )}
      {extra}
      {spark && spark.length > 1 && (
        <div className="mt-2">
          <Sparkline values={spark} label={`${label}, ${spark.length} kỳ gần nhất`} width={120} />
        </div>
      )}
    </>
  );
  return (
    <li className="rounded-control border border-line bg-surface p-4">
      {href ? (
        <a href={href} className="block underline-offset-4 hover:underline">
          {body}
        </a>
      ) : (
        body
      )}
    </li>
  );
}

const pt = (v: number | null | undefined) =>
  v == null
    ? null
    : {
        arrow: v > 0 ? '▲' : v < 0 ? '▼' : '→',
        text: `${v > 0 ? '+' : v < 0 ? '−' : ''}${fmt1(Math.abs(v))} điểm`,
      };

function Kpis({
  api,
  buildingId,
  period,
}: {
  api: AnalyticsApi;
  buildingId: string;
  period: string;
}) {
  const { state, data } = useLoad(
    (signal) =>
      api.overview({ building_id: buildingId, ...(period ? { period_code: period } : {}) }, signal),
    [api, buildingId, period],
  );
  return (
    <section aria-labelledby="kpi-h" className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="kpi-h" className="text-2xl">
          Chỉ số chính
          {data ? ` · kỳ ${longPeriod(data.period_code)}` : ''}
        </h2>
        {data?.is_provisional && <ProvisionalBadge />}
      </div>
      {data?.is_provisional && (
        <p className="text-sm text-muted">Kỳ này chưa khóa chỉ số: các số bên dưới là tạm tính.</p>
      )}
      <DataRegion state={state}>{data && <KpiGrid d={data} />}</DataRegion>
    </section>
  );
}

function KpiGrid({ d }: { d: OverviewDto }) {
  const water = pctChange(d.water_mom_pct);
  const elec = pctChange(d.elec_mom_pct);
  const yoy = pctChange(d.water_yoy_pct);
  const overdue = d.tickets_overdue_delta;
  return (
    <ul
      aria-label="Bảy chỉ số chính"
      className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
    >
      <Kpi
        label="Lấp đầy"
        value={d.occupancy_pct == null ? '—' : `${fmt1(d.occupancy_pct)}%`}
        delta={pt(d.occupancy_delta_pt) && { ...pt(d.occupancy_delta_pt)!, of: 'so kỳ trước' }}
        spark={d.sparkline.occupancy}
      />
      <Kpi
        label="Tỷ lệ thu"
        value={d.collection_pct == null ? '—' : `${fmt1(d.collection_pct)}%`}
        delta={pt(d.collection_delta_pt) && { ...pt(d.collection_delta_pt)!, of: 'so kỳ trước' }}
        spark={d.sparkline.collection}
      />
      <Kpi
        label="Tổng nợ"
        value={d.debt_total_vnd == null ? '—' : millions(d.debt_total_vnd)}
        extra={
          d.debt_aging && (
            <div className="mt-2">
              <StackedBar
                ariaLabel="Công nợ theo tuổi nợ, kỳ hiện tại"
                unit="đ"
                format={(v) => vnd.format(v)}
                bars={[
                  {
                    label: 'Tuổi nợ',
                    segments: d.debt_aging.map((b) => ({
                      id: b.bucket,
                      label: AGING_LABEL[b.bucket],
                      value: b.vnd,
                      tone: AGING_TONE[b.bucket],
                    })),
                  },
                ]}
              />
            </div>
          )
        }
      />
      <Kpi
        label="Phiếu quá hạn"
        value={fmt0(d.tickets_overdue)}
        delta={
          overdue == null
            ? null
            : {
                arrow: overdue > 0 ? '▲' : overdue < 0 ? '▼' : '→',
                text: `${overdue > 0 ? '+' : overdue < 0 ? '−' : ''}${Math.abs(overdue)}`,
                of: 'so kỳ trước',
              }
        }
      />
      <Kpi
        label="Nước tòa"
        value={d.water_m3 == null ? '—' : `${fmt0(d.water_m3)} m³`}
        delta={{ ...water, of: 'so kỳ trước' }}
        spark={d.sparkline.water}
        extra={
          <p className="text-sm">
            <span aria-hidden="true">{yoy.arrow}</span> {yoy.text}{' '}
            <span className="text-muted">so cùng kỳ</span>
          </p>
        }
      />
      <Kpi
        label="Điện tòa (giả lập)"
        value={d.elec_kwh == null ? '—' : `${fmt0(d.elec_kwh)} kWh`}
        delta={{ ...elec, of: 'so kỳ trước' }}
        spark={d.sparkline.elec}
      />
      <Kpi
        label="Cờ đang mở"
        value={fmt0(d.flags_open)}
        href="#bat-thuong"
        extra={
          <p className="mt-1 text-sm">
            {d.loss_pct != null && (
              <>
                <span aria-hidden="true">{d.loss_pct > 20 ? '⚑' : '→'}</span> Thất thoát{' '}
                {fmt1(d.loss_pct)}%{d.loss_pct > 20 ? ' · vượt ngưỡng 20%' : ''}
              </>
            )}
            <span className="block text-muted">Xem bảng bất thường</span>
          </p>
        }
      />
    </ul>
  );
}

// ---- 24-period chart and master/branch loss ----------------------------------------------------

function TrendSection({
  api,
  buildingId,
  utility,
}: {
  api: AnalyticsApi;
  buildingId: string;
  utility: Utility;
}) {
  const { state, data } = useLoad(
    (signal) => api.series({ building_id: buildingId, utility }, signal),
    [api, buildingId, utility],
    (d) => (d.items.length === 0 ? 'Chưa có số liệu theo kỳ cho tòa này.' : null),
  );
  const overview = useLoad(
    (signal) => api.overview({ building_id: buildingId }, signal),
    [api, buildingId],
  );
  const unit = UNIT_TEXT[utility];
  // A period without a master or branch reading cannot be split into the two parts.
  const lossPoints = (overview.data?.loss_series ?? []).filter(
    (p) => p.master_m3 != null && p.units_m3 != null,
  );
  return (
    <section aria-labelledby="trend-h" className="space-y-6">
      <div className="space-y-3">
        <h2 id="trend-h" className="text-2xl">
          {UTILITY_TEXT[utility]} tòa theo 24 kỳ
        </h2>
        <DataRegion state={state}>
          {data && (
            <LineChart
              ariaLabel={`${UTILITY_TEXT[utility]} tòa, ${data.items.length} kỳ, so với cùng kỳ năm trước và dự báo kỳ tới`}
              unit={unit}
              labels={data.items.map((i) => shortPeriod(i.period_code))}
              series={[
                {
                  id: 'now',
                  label: 'Kỳ này',
                  values: data.items.map((i) => i.total),
                  tone: 'ink',
                  style: 'solid',
                },
                {
                  id: 'yoy',
                  label: 'Cùng kỳ năm trước',
                  values: data.items.map((i) => i.same_period_last_year),
                  tone: 'info',
                  style: 'dashed',
                },
              ]}
              band={{
                label: 'Trung bình 6 kỳ ± 1 độ lệch chuẩn',
                low: data.items.map((i) =>
                  i.mean6 == null || i.sd6 == null ? null : Math.max(0, i.mean6 - i.sd6),
                ),
                high: data.items.map((i) =>
                  i.mean6 == null || i.sd6 == null ? null : i.mean6 + i.sd6,
                ),
              }}
              forecast={
                data.forecast_next
                  ? {
                      value: data.forecast_next.value,
                      low: data.forecast_next.low,
                      high: data.forecast_next.high,
                      label: `Dự báo kỳ ${longPeriod(data.forecast_next.period_code)}`,
                    }
                  : null
              }
              forecastTick={
                data.forecast_next ? shortPeriod(data.forecast_next.period_code) : undefined
              }
            />
          )}
        </DataRegion>
        {utility === 'elec' && <ElecNote />}
      </div>
      {utility === 'water' && lossPoints.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-2xl">Thất thoát đồng hồ tổng – đồng hồ nhánh</h2>
          <StackedBar
            orientation="vertical"
            unit="m³"
            ariaLabel="Nước đồng hồ tổng chia thành tổng các căn và phần thất thoát, 12 kỳ"
            bars={lossPoints.map((p) => ({
              label: shortPeriod(p.period_code),
              segments: [
                { id: 'units', label: 'Tổng các căn', value: p.units_m3 ?? 0, tone: 'info' },
                {
                  id: 'loss',
                  label: 'Thất thoát',
                  value: Math.max(0, (p.master_m3 ?? 0) - (p.units_m3 ?? 0)),
                  tone: 'danger',
                },
              ],
            }))}
          />
          <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
            {lossPoints.map((p) => (
              <li key={p.period_code} className="tabular-nums">
                {shortPeriod(p.period_code)}:{' '}
                {p.loss_pct == null ? (
                  'không tính được'
                ) : p.loss_pct > 20 ? (
                  <strong>⚑ {fmt1(p.loss_pct)}% · vượt 20%</strong>
                ) : p.loss_pct < 0 ? (
                  <strong>
                    ⚠ {fmt1(p.loss_pct)}% · âm: các căn cộng lại cao hơn đồng hồ tổng, cần kiểm tra
                    đồng hồ
                  </strong>
                ) : (
                  `${fmt1(p.loss_pct)}%`
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

// ---- heatmap -----------------------------------------------------------------------------------

function HeatSection({
  api,
  buildingId,
  period,
  utility,
  metric,
  onMetric,
}: {
  api: AnalyticsApi;
  buildingId: string;
  period: string;
  utility: Utility;
  metric: 'u4' | 'u5';
  onMetric: (m: 'u4' | 'u5') => void;
}) {
  const navigate = useNavigate();
  const { state, data } = useLoad(
    (signal) =>
      api.heatmap(
        { building_id: buildingId, ...(period ? { period_code: period } : {}), metric, utility },
        signal,
      ),
    [api, buildingId, period, metric, utility],
    (d) => (d.items.length === 0 ? 'Chưa có số liệu căn hộ cho kỳ này.' : null),
  );
  const grid = useMemo(() => {
    const items = data?.items ?? [];
    const floors = [...new Set(items.map((i) => i.floor))].sort((x, y) => y - x);
    const stacks = [...new Set(items.map((i) => i.stack))].sort((x, y) => x - y);
    const cells: HeatCell[] = items.map((i) => ({
      id: i.unit_id,
      row: floors.indexOf(i.floor),
      col: stacks.indexOf(i.stack),
      label: i.unit_code,
      text: i.value == null ? null : fmt2(i.value),
      band: i.band,
    }));
    return {
      cells,
      rowLabels: floors.map((f) => `Tầng ${f}`),
      colLabels: stacks.map((s) => `Căn ${String(s).padStart(2, '0')}`),
    };
  }, [data]);
  return (
    <section aria-labelledby="heat-h" className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="heat-h" className="text-2xl">
          Căn nào dùng {UTILITY_TEXT[utility].toLowerCase()} nhiều bất thường
        </h2>
        <div className="w-full max-w-xs sm:w-auto">
          <SelectField
            label="Chỉ số so sánh"
            value={metric}
            onChange={(e) => onMetric(e.target.value as 'u4' | 'u5')}
          >
            <option value="u5">U5: so căn tương tự</option>
            <option value="u4">U4: so trung bình 6 kỳ gần</option>
          </SelectField>
        </div>
      </div>
      <DataRegion state={state}>
        <HeatmapGrid
          ariaLabel={`Bản đồ nhiệt ${grid.cells.length} căn, tầng nhân số căn, chỉ số ${metric.toUpperCase()}`}
          cells={grid.cells}
          rowLabels={grid.rowLabels}
          colLabels={grid.colLabels}
          onSelect={(id) => navigate(`/analytics/units/${id}?utility=${utility}`)}
        />
        <HeatmapLegend />
        <p className="text-sm text-muted">Bấm vào một ô để xem chi tiết căn.</p>
      </DataRegion>
    </section>
  );
}

// ---- anomalies ---------------------------------------------------------------------------------

export function describeRow(r: AnomalyRowDto, unit: Utility = 'water'): string {
  const u = r.rule === 'master_loss' ? '%' : ` ${UNIT_TEXT[unit]}`;
  const val = r.value == null ? '' : `${fmt1(r.value)}${u}`;
  const ref = r.reference == null ? '' : ` (mức tham chiếu ${fmt1(r.reference)}${u})`;
  return `${val}${ref}`.trim();
}

function AnomalySection({
  api,
  buildingId,
  period,
  canAct,
}: {
  api: AnalyticsApi;
  buildingId: string;
  period: string;
  canAct: boolean;
}) {
  const { state, data, reload } = useLoad(
    (signal) =>
      api.anomalies(
        { building_id: buildingId, ...(period ? { period_code: period } : {}), status: 'open' },
        signal,
      ),
    [api, buildingId, period],
    (d) => (d.items.length === 0 ? 'Không có bất thường nào trong kỳ này.' : null),
  );
  const [confirm, setConfirm] = useState<TicketTarget | null>(null);
  const [message, setMessage] = useState('');

  return (
    <section id="bat-thuong" aria-labelledby="anom-h" className="scroll-mt-4 space-y-3">
      <h2 id="anom-h" className="text-2xl">
        Bảng bất thường
      </h2>
      <p className="text-muted">
        “Cờ” do hệ thống luật phát hiện; “Gợi ý” là dấu hiệu tham khảo, chưa thành cờ. Cả hai chỉ có
        nghĩa “cần kiểm tra”, không phải kết luận rò rỉ.
      </p>
      {message && (
        <p role="status" className="rounded-control bg-accent-soft p-3 text-accent-strong">
          {message}
        </p>
      )}
      <DataRegion state={state}>
        <DataTable<AnomalyRowDto>
          caption="Căn và tòa cần kiểm tra"
          rows={data?.items ?? []}
          rowKey={(r) => `${r.kind}:${r.flag_id ?? r.unit_id ?? 'b'}:${r.rule}:${r.period_code}`}
          columns={[
            { key: 'unit', header: 'Căn', render: (r) => r.unit_code ?? 'Cả tòa' },
            { key: 'rule', header: 'Dấu hiệu', render: (r) => RULE_TEXT[r.rule] ?? r.rule },
            {
              key: 'kind',
              header: 'Loại',
              render: (r) =>
                r.kind === 'flag' ? (
                  <StatusBadge tone="danger">⚑ Cờ</StatusBadge>
                ) : (
                  <StatusBadge tone="neutral">Gợi ý</StatusBadge>
                ),
            },
            { key: 'val', header: 'Số liệu', render: (r) => describeRow(r) || '—' },
            { key: 'period', header: 'Kỳ', render: (r) => longPeriod(r.period_code) },
            {
              key: 'ticket',
              header: 'Phiếu',
              render: (r) =>
                r.ticket_id ? (
                  <Link className="underline underline-offset-4" to={`/tickets/${r.ticket_id}`}>
                    Phiếu #{r.ticket_id}
                  </Link>
                ) : (
                  '—'
                ),
            },
            {
              key: 'act',
              header: 'Thao tác',
              render: (r) => (
                <div className="flex flex-wrap gap-2">
                  {r.unit_id && (
                    <Link
                      className="inline-flex min-h-12 items-center underline underline-offset-4"
                      to={`/analytics/units/${r.unit_id}`}
                    >
                      Xem căn
                    </Link>
                  )}
                  {canAct && r.kind === 'flag' && r.flag_id && !r.ticket_id && (
                    <Button
                      variant="secondary"
                      onClick={() =>
                        setConfirm({
                          flag_id: r.flag_id!,
                          unit_code: r.unit_code,
                          rule: r.rule,
                          figures: describeRow(r),
                        })
                      }
                    >
                      Tạo phiếu kiểm tra
                    </Button>
                  )}
                </div>
              ),
            },
          ]}
        />
      </DataRegion>
      <CreateTicketDialog
        api={api}
        target={confirm}
        onClose={() => setConfirm(null)}
        onCreated={(m) => {
          setMessage(m);
          reload();
        }}
      />
    </section>
  );
}
