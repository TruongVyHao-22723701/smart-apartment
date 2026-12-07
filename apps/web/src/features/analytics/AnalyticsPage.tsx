import {
  Fragment,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import {
  Button,
  DataRegion,
  DataTable,
  SelectField,
  StatusBadge,
  TabPanel,
  Tabs,
  type DataState,
} from '../../ui';
import { HeatmapGrid, HeatmapLegend, LineChart, Sparkline, StackedBar } from '../../ui/charts';
import type { HeatCell } from '../../ui/charts';
import { useSession } from '../auth/session';
import { vietnamToday } from '../dashboard/data';
import { analytics, type AnalyticsApi } from './api';
import { CreateTicketDialog, type TicketTarget } from './CreateTicketDialog';
import {
  RULE_SHORT,
  RULE_TEXT,
  UNIT_TEXT,
  UTILITY_TEXT,
  changeLine,
  fmt0,
  fmt2,
  fmtMillions,
  fmtPct,
  longPeriod,
  monthText,
  rateChangeLine,
  shortPeriod,
} from './format';
import {
  anomalyTableHelp,
  attentionHelp,
  collectionHelp,
  debtHelp,
  heatmapHelp,
  prevRef,
  ticketTrendHelp,
  yearRefOf,
  lossHelp,
  occupancyHelp,
  oldDebtHelp,
  overdueHelp,
  trendHelp,
  utilityHelp,
  type Explain,
} from './help';
import {
  buildInsights,
  describeRow,
  heatSentence,
  lossLineSentence,
  trendSentence,
  type Insight,
} from './insights';
import { TicketByBuilding } from './TicketByBuilding';
import {
  AnchorLink,
  DataNotice,
  ElecNote,
  ExplainAllToggle,
  Explainer,
  JumpContext,
  Panel,
  StatCard,
  UtilityToggle,
  judge,
  useApi,
  useBuildings,
  type CardSize,
  type Jump,
} from './shared';
import type { AnomalyRowDto, OverviewDto, Utility } from './types';
import { useLoad } from './useLoad';

/** Roles that open this page. `FULL` also read the per-flat sections and the anomaly table. */
const READ_ROLES = ['BQL_HEAD', 'BQT_REP', 'ACCOUNTANT', 'ADMIN_CSKH'];
const FULL_ROLES = ['BQL_HEAD', 'ACCOUNTANT'];
/** Roles whose menu has the debt list and the ticket list, so a card only links where the viewer can go. */
const DEBT_ROLES = ['ADMIN_CSKH', 'BQL_HEAD', 'ACCOUNTANT', 'TREASURER'];
const TICKET_ROLES = ['ADMIN_CSKH', 'BQL_HEAD'];

// UX-2 (D-190): the page is three tabs, chosen by the `?tab=` query so a link opens the same part.
const TABS = [
  { id: 'tong-quan', label: 'Tổng quan' },
  { id: 'tung-can', label: 'Từng căn' },
  { id: 'xu-huong', label: 'Xu hướng' },
] as const;
type TabId = (typeof TABS)[number]['id'];
/** The tab that holds each section; a link to a section opens its tab first. */
function tabOf(sectionId: string, full: boolean): TabId | null {
  switch (sectionId) {
    case 'dieu-dang-chu-y':
    case 'chi-so-chinh':
    case 'tai-chinh':
    case 'bat-thuong':
      return 'tong-quan';
    case 'ban-do-cac-can':
      return 'tung-can';
    case 'bieu-do-nuoc':
    case 'bieu-do-that-thoat':
      return 'xu-huong';
    case 'xu-huong-phan-anh':
      return full ? 'xu-huong' : 'tong-quan';
    default:
      return null;
  }
}
const AGING_LABEL = {
  '0-30': 'Quá hạn 0–30 ngày',
  '31-60': 'Quá hạn 31–60 ngày',
  '61-90': 'Quá hạn 61–90 ngày',
  '90+': 'Quá hạn trên 90 ngày',
} as const;
const AGING_TONE = {
  '0-30': 'success',
  '31-60': 'warning',
  '61-90': 'accent',
  '90+': 'danger',
} as const;

const insightsHelp: Explain = {
  what: 'Ba đến năm câu tóm tắt những điều đáng để ý nhất của tháng đang xem, việc cần kiểm tra xếp trước.',
  source: 'Chính các con số và bảng cảnh báo trên trang này (dữ liệu giả lập).',
  calc: 'Mỗi câu là một mẫu viết sẵn có chỗ trống, được điền bằng số thật của tháng. Không dùng trí tuệ nhân tạo để viết, nên cùng số liệu luôn cho cùng câu.',
  read: 'Câu có biểu tượng ⚠ là việc cần kiểm tra, câu có biểu tượng ℹ là thông tin. Bấm đường dẫn cuối câu để xem căn hoặc biểu đồ liên quan.',
  shows: 'Nên bắt đầu kiểm tra từ đâu trước.',
};

/** §5.1: one page for the head of the management board. Read-only for the owners' representative. */
export function AnalyticsPage() {
  const { user } = useSession();
  const roles = user?.roles.map((r) => r.role_code) ?? [];
  const allowed = roles.some((r) => READ_ROLES.includes(r));
  const full = roles.some((r) => FULL_ROLES.includes(r));
  const canAct = roles.includes('BQL_HEAD');
  const accountant = roles.includes('ACCOUNTANT') && !roles.includes('BQL_HEAD');
  const cskh =
    roles.includes('ADMIN_CSKH') &&
    !roles.some((r) => r !== 'ADMIN_CSKH' && READ_ROLES.includes(r));
  const api = useApi();
  const a = useMemo(() => analytics(api), [api]);
  const { buildings, failed } = useBuildings(api, allowed);
  const [buildingId, setBuildingId] = useState('');
  const [period, setPeriod] = useState('');
  const [utility, setUtility] = useState<Utility>('water');
  const [metric, setMetric] = useState<'u4' | 'u5'>('u5');
  const root = useRef<HTMLElement>(null);
  const [params, setParams] = useSearchParams();
  const [scrollTo, setScrollTo] = useState<string | null>(null);
  // The owners' representative and the customer-care role have one part only, so they get no tab row.
  const tabs = full ? TABS : TABS.slice(0, 1);
  const tab: TabId = tabs.find((t) => t.id === params.get('tab'))?.id ?? 'tong-quan';
  const selectTab = (id: TabId) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (id === 'tong-quan') next.delete('tab');
        else next.set('tab', id);
        return next;
      },
      { replace: false },
    );
  // A click on a tab while the row is stuck under the top of the screen starts the new part at its top.
  const onTab = (id: string) => {
    const bar = root.current?.querySelector('[role="tablist"]');
    const stuck = !!bar && bar.getBoundingClientRect().top <= 1;
    selectTab(id as TabId);
    if (stuck)
      requestAnimationFrame(() =>
        document.getElementById(`an-panel-${id}`)?.scrollIntoView?.({ block: 'start' }),
      );
  };
  const jump: Jump = {
    has: (hash) => {
      const t = tabOf(hash.slice(1), full);
      return t != null && tabs.some((x) => x.id === t);
    },
    go: (hash) => {
      const id = hash.slice(1);
      const t = tabOf(id, full);
      if (!t) return;
      if (t !== tab) selectTab(t);
      setScrollTo(id);
    },
  };
  // Runs after the chosen tab has been drawn, so the section to scroll to exists.
  useEffect(() => {
    if (!scrollTo) return;
    const target = document.getElementById(scrollTo);
    if (target) target.scrollIntoView?.({ block: 'start' });
    // Keep waiting only while the tab of the section is not yet the open one.
    if (target || tabOf(scrollTo, full) === tab) setScrollTo(null);
  }, [scrollTo, tab, full]);

  useEffect(() => {
    if (buildings[0]) setBuildingId((cur) => cur || buildings[0]!.id);
  }, [buildings]);

  // The overview and the anomaly list feed the cards, the summary sentences and the table: load them once here.
  const ov = useLoad(
    (signal) =>
      buildingId
        ? a.overview(
            { building_id: buildingId, ...(period ? { period_code: period } : {}) },
            signal,
          )
        : Promise.resolve(null),
    [a, buildingId, period],
  );
  const an = useLoad(
    (signal) =>
      buildingId && full
        ? a.anomalies(
            { building_id: buildingId, ...(period ? { period_code: period } : {}), status: 'open' },
            signal,
          )
        : Promise.resolve(null),
    [a, buildingId, period, full],
    (d) => (d && d.items.length === 0 ? 'Không có bất thường nào trong tháng này.' : null),
  );

  if (!allowed)
    return (
      <main className="mx-auto max-w-3xl p-4 lg:p-8">
        <p role="alert">
          Trang này dành cho Trưởng BQL, Kế toán, Chăm sóc khách hàng và đại diện Ban quản trị.
        </p>
      </main>
    );

  const d = ov.data;
  return (
    <main ref={root} className="mx-auto max-w-6xl space-y-8 p-4 lg:p-8">
      <header className="space-y-3">
        <h1 className="text-4xl">Tổng quan vận hành</h1>
        <p className="text-muted">
          {cskh
            ? 'Phiếu phản ánh của cư dân: bao nhiêu phiếu mới, bao nhiêu đã đóng và bao nhiêu đang quá hạn.'
            : accountant
              ? 'Tiền thu, tiền còn nợ và điện nước của tòa tháng này so với các tháng trước.'
              : 'Điện nước tháng này so với các tháng trước, căn nào cần kiểm tra và việc nên làm trước.'}
          {!canAct && ' Bạn xem ở chế độ chỉ đọc.'}
        </p>
        <DataNotice provisional={d?.is_provisional} />
        {d && <Freshness d={d} />}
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
          <PeriodSelect
            codes={d?.periods ?? []}
            provisional={d?.provisional_periods ?? []}
            value={period}
            onChange={setPeriod}
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <ExplainAllToggle root={root} />
          <Link
            to="/analytics/guide"
            className="inline-flex min-h-12 items-center font-semibold underline underline-offset-4"
          >
            Cách đọc các số liệu
          </Link>
        </div>
        {failed && <p role="alert">Không tải được danh sách tòa.</p>}
      </header>

      {buildingId && (
        <JumpContext.Provider value={jump}>
          {tabs.length > 1 && (
            <Tabs prefix="an" label="Các phần của trang" tabs={tabs} value={tab} onChange={onTab} />
          )}
          <PanelFor tab={tab} multi={tabs.length > 1}>
            {tab === 'tong-quan' && (
              <>
                <DataRegion state={ov.state}>
                  {d && (
                    <>
                      <InsightsSection
                        insights={buildInsights(d, an.data?.items ?? [], {
                          financeFirst: accountant,
                          groupUnits: full,
                        })}
                        period={d.period_code}
                      />
                      <Kpis
                        d={d}
                        financeFirst={accountant}
                        canOpenDebts={roles.some((r) => DEBT_ROLES.includes(r))}
                        canOpenTickets={roles.some((r) => TICKET_ROLES.includes(r))}
                      />
                      {accountant && d.access.finance && <FinanceSection d={d} />}
                    </>
                  )}
                </DataRegion>
                {/* The work list comes right after the figures (UX-1, D-189). */}
                {full && (
                  <AnomalySection
                    state={an.state}
                    rows={an.data?.items ?? []}
                    reload={an.reload}
                    api={a}
                    canAct={canAct}
                  />
                )}
                {/* Those who have no trend tab read the ticket trend here. */}
                {!full && d && d.access.tickets && (
                  <>
                    <TicketTrendSection d={d} />
                    <TicketByBuilding data={d} />
                  </>
                )}
              </>
            )}
            {/* The API gives the owners' representative the overview only (S2 handoff §quyền). */}
            {full && tab === 'tung-can' && (
              <>
                <div className="flex flex-wrap items-end gap-4">
                  <UtilityToggle value={utility} onChange={setUtility} label="Xem nước hay điện" />
                  {utility === 'elec' && <ElecNote />}
                </div>
                <HeatSection
                  api={a}
                  buildingId={buildingId}
                  period={period}
                  utility={utility}
                  metric={metric}
                  onMetric={setMetric}
                />
              </>
            )}
            {full && tab === 'xu-huong' && (
              <>
                <UtilityToggle value={utility} onChange={setUtility} label="Xem nước hay điện" />
                <TrendSection api={a} buildingId={buildingId} utility={utility} overview={d} />
                {d && d.access.tickets && (
                  <>
                    <TicketTrendSection d={d} />
                    <TicketByBuilding data={d} />
                  </>
                )}
              </>
            )}
          </PanelFor>
        </JumpContext.Provider>
      )}
    </main>
  );
}

/** The chosen tab's content; without a tab row it is a plain block. */
function PanelFor({ tab, multi, children }: { tab: TabId; multi: boolean; children: ReactNode }) {
  return multi ? (
    <TabPanel prefix="an" id={tab}>
      {children}
    </TabPanel>
  ) : (
    <div className="space-y-8">{children}</div>
  );
}

/** Months from `from` to `to`, both `YYYY-MM`. */
const monthsBetween = (from: string, to: string) =>
  (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 +
  (Number(to.slice(5, 7)) - Number(from.slice(5, 7)));

/**
 * DATA-1 (D-189): how fresh the figures are. A month is billed early the next month, so a gap of one or two
 * months is normal; from three on, readings have stopped and the page says so instead of looking current.
 */
export function Freshness({ d, today = vietnamToday() }: { d: OverviewDto; today?: string }) {
  const locked = d.periods.filter((c) => !d.provisional_periods.includes(c)).sort();
  const latest = locked.at(-1);
  if (!latest) return null;
  const gap = monthsBetween(latest, today.slice(0, 7));
  return (
    <div className="space-y-2">
      <p className="text-sm">
        <span className="font-semibold">Số liệu mới nhất đã khóa sổ: {monthText(latest)}.</span>
        {d.period_code !== latest && ` Đang xem ${monthText(d.period_code)}.`}
      </p>
      {gap >= 3 && (
        <p role="note" className="rounded-control border border-warning/40 bg-warning-soft p-3">
          <span aria-hidden="true">⚠</span> Đã {gap} tháng chưa có tháng mới được khóa sổ. Các số
          dưới đây là của {monthText(latest)}, không phải tháng này: cần kiểm tra việc nhập và khóa
          chỉ số nước.
        </p>
      )}
    </div>
  );
}

/** The months the overview knows, newest first; '' = the latest locked one. A month without a locked reading says so. */
function PeriodSelect({
  codes,
  provisional,
  value,
  onChange,
}: {
  codes: string[];
  provisional: string[];
  value: string;
  onChange: (v: string) => void;
}) {
  // Keep the last list while a new month loads, so the select does not empty and refill.
  const [known, setKnown] = useState<string[]>([]);
  useEffect(() => {
    if (codes.length > 0) setKnown([...codes].sort().reverse());
  }, [codes]);
  return (
    <SelectField label="Tháng xem số liệu" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Tháng đã chốt mới nhất</option>
      {known.map((c) => (
        <option key={c} value={c}>
          Tháng {longPeriod(c)}
          {provisional.includes(c) ? ' (tạm tính)' : ''}
        </option>
      ))}
    </SelectField>
  );
}

// ---- summary sentences ---------------------------------------------------------------------------

function InsightsSection({ insights, period }: { insights: Insight[]; period: string }) {
  const jump = useContext(JumpContext);
  return (
    <section id="dieu-dang-chu-y" aria-labelledby="insight-h" className="scroll-mt-20 space-y-3">
      <h2 id="insight-h" className="text-2xl">
        Điều đáng chú ý tháng này
      </h2>
      <p className="text-muted">Số liệu của {monthText(period)}.</p>
      {insights.length === 0 ? (
        <p>Chưa có điều gì cần chú ý: các số liệu đều trong mức bình thường.</p>
      ) : (
        <ol className="space-y-2">
          {insights.map((i) => (
            <li
              key={i.id}
              className="flex flex-wrap items-start gap-x-3 gap-y-1 rounded-control border border-line bg-surface p-3"
            >
              <span className="font-semibold">
                <span aria-hidden="true">{i.kind === 'alert' ? '⚠' : 'ℹ'}</span>{' '}
                {i.kind === 'alert' ? 'Cần kiểm tra' : 'Thông tin'}
              </span>
              <span className="min-w-0 flex-1 basis-64">{i.text}</span>
              {i.to.startsWith('#') ? (
                jump.has(i.to) && (
                  <AnchorLink
                    hash={i.to}
                    className="inline-flex min-h-12 items-center font-semibold underline underline-offset-4"
                  >
                    Xem chi tiết
                  </AnchorLink>
                )
              ) : (
                <Link
                  to={i.to}
                  className="inline-flex min-h-12 items-center font-semibold underline underline-offset-4"
                >
                  Xem căn
                </Link>
              )}
            </li>
          ))}
        </ol>
      )}
      <Explainer explain={insightsHelp} />
    </section>
  );
}

// ---- cards ---------------------------------------------------------------------------------------

type Card = readonly [key: string, make: (size: CardSize) => ReactElement];

function Kpis({
  d,
  financeFirst,
  canOpenDebts,
  canOpenTickets,
}: {
  d: OverviewDto;
  financeFirst: boolean;
  canOpenDebts: boolean;
  canOpenTickets: boolean;
}) {
  const { operations, finance, tickets } = d.access;
  const code = d.period_code;
  const prev = prevRef(d.meta.water_mom_pct, code);
  const water = changeLine(d.water_mom_pct, prev);
  const waterYear = changeLine(d.water_yoy_pct, yearRefOf(d.meta.water_yoy_pct, code));
  const elec = changeLine(d.elec_mom_pct, prevRef(d.meta.elec_mom_pct, code));
  const colRef = prevRef(d.meta.collection_pct, code);
  const occ =
    d.occupancy_delta_pt == null
      ? null
      : rateChangeLine(d.occupancy_pct, d.occupancy_delta_pt, prevRef(d.meta.occupancy_pct, code));
  const col = rateChangeLine(d.collection_pct, d.collection_delta_pt, colRef);
  const overdue = d.tickets_overdue_delta;
  const old = d.debt_aging?.find((b) => b.bucket === '90+')?.vnd ?? null;
  // A card whose block the viewer may not read is left out, not shown empty. Each card shows one comparison
  // under the figure (UX-11): the second one, if any, is written inside “Số liệu này là gì?”.
  const cards: Card[] = [];
  if (operations)
    cards.push([
      'occ',
      (size) => (
        <StatCard
          title="Tỷ lệ căn có người ở"
          value={d.occupancy_pct == null ? '—' : fmtPct(d.occupancy_pct)}
          unit="%"
          size={size}
          compare={occ ? judge(occ, 'good') : null}
          note={occ ? null : 'Chưa có lịch sử nên chưa so với tháng trước.'}
          explain={occupancyHelp(d)}
        >
          <Spark values={d.sparkline.occupancy} label="Tỷ lệ căn có người ở" />
        </StatCard>
      ),
    ]);
  if (finance)
    cards.push([
      'col',
      (size) => (
        <StatCard
          title="Tỷ lệ tiền đã thu"
          value={d.collection_pct == null ? '—' : fmtPct(d.collection_pct)}
          unit="%"
          size={size}
          compare={d.collection_pct == null ? null : judge(col, 'good')}
          note={d.collection_pct == null ? 'Tháng này chưa có thông báo phí.' : null}
          explain={collectionHelp(d)}
        >
          <Spark values={d.sparkline.collection} label="Tỷ lệ tiền đã thu" />
        </StatCard>
      ),
    ]);
  if (finance)
    cards.push([
      'debt',
      (size) => (
        <StatCard
          title="Tổng tiền còn nợ"
          value={d.debt_total_vnd == null ? '—' : fmtMillions(d.debt_total_vnd)}
          unit="triệu đồng"
          size={size}
          to={canOpenDebts ? '/debts' : undefined}
          note="Tính đến hôm nay, không đổi theo tháng chọn."
          explain={debtHelp(d)}
        />
      ),
    ]);
  // The accountant's own figure: the money that has been owed longest (UX-3).
  if (finance && financeFirst)
    cards.push([
      'old',
      (size) => (
        <StatCard
          title="Nợ trên 90 ngày"
          value={old == null ? '—' : fmtMillions(old)}
          unit="triệu đồng"
          size={size}
          to={canOpenDebts ? '/debts' : undefined}
          note={
            old == null ? (
              'Chưa có số liệu tuổi nợ.'
            ) : old === 0 ? (
              'Không có khoản nợ nào quá hạn trên 90 ngày.'
            ) : d.debt_total_vnd ? (
              <>
                <span aria-hidden="true">⚑</span> Chiếm {fmtPct((old / d.debt_total_vnd) * 100)}%
                tổng tiền còn nợ, khó thu nhất.
              </>
            ) : null
          }
          explain={oldDebtHelp(d)}
        />
      ),
    ]);
  if (tickets)
    cards.push([
      'overdue',
      (size) => (
        <StatCard
          title="Phiếu quá hạn xử lý"
          value={fmt0(d.tickets_overdue)}
          unit="phiếu"
          size={size}
          to={canOpenTickets ? '/tickets' : undefined}
          compare={
            overdue == null
              ? null
              : judge(
                  {
                    arrow: overdue > 0 ? '▲' : overdue < 0 ? '▼' : '→',
                    text:
                      overdue === 0
                        ? `Không đổi so với ${prev}`
                        : `${overdue > 0 ? 'Tăng' : 'Giảm'} ${Math.abs(overdue)} phiếu so với ${prev}`,
                  },
                  'bad',
                )
          }
          note={overdue == null ? 'Chưa có lịch sử phiếu nên chưa so với tháng trước.' : null}
          explain={overdueHelp(d)}
        />
      ),
    ]);
  if (operations)
    cards.push([
      'water',
      (size) => (
        <StatCard
          title="Nước cả tòa dùng"
          value={d.water_m3 == null ? '—' : fmt0(d.water_m3)}
          unit="m³"
          size={size}
          compare={water}
          more={[`${waterYear.arrow} ${waterYear.text}`]}
          explain={utilityHelp(d, 'water')}
        >
          <Spark values={d.sparkline.water} label="Nước cả tòa dùng" />
        </StatCard>
      ),
    ]);
  if (operations)
    cards.push([
      'elec',
      (size) => (
        <StatCard
          title="Điện cả tòa dùng (mô phỏng)"
          value={d.elec_kwh == null ? '—' : fmt0(d.elec_kwh)}
          unit="kWh"
          size={size}
          compare={elec}
          explain={utilityHelp(d, 'elec')}
        >
          <Spark values={d.sparkline.elec} label="Điện cả tòa dùng" />
        </StatCard>
      ),
    ]);
  if (operations)
    cards.push([
      'flags',
      (size) => (
        <StatCard
          title="Cảnh báo đang mở"
          value={fmt0(d.flags_open)}
          unit="cảnh báo"
          size={size}
          href="#bat-thuong"
          explain={attentionHelp(d)}
        />
      ),
    ]);
  if (operations)
    cards.push([
      'loss',
      (size) => (
        <StatCard
          title="Nước thất thoát của tòa"
          value={d.loss_pct == null ? '—' : fmtPct(d.loss_pct)}
          unit="%"
          size={size}
          href="#bieu-do-that-thoat"
          note={<LossNote pct={d.loss_pct} />}
          explain={lossHelp(d)}
        />
      ),
    ]);
  // UX-1 (D-189), UX-3: four figures first, the ones a viewer acts on this month; the rest below, smaller.
  const order = financeFirst
    ? ['col', 'debt', 'old', 'overdue', 'loss', 'flags']
    : ['flags', 'loss', 'col', 'overdue', 'debt'];
  const main = order
    .map((k) => cards.find((c) => c[0] === k))
    .filter((c): c is Card => Boolean(c))
    .slice(0, 4);
  const rest = cards.filter((c) => !main.includes(c));
  return (
    <section id="chi-so-chinh" aria-labelledby="kpi-h" className="scroll-mt-20 space-y-3">
      <h2 id="kpi-h" className="text-2xl">
        Số liệu chính · {monthText(code)}
      </h2>
      <ul
        aria-label={main.length === 4 ? 'Bốn số liệu chính' : 'Số liệu chính'}
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
      >
        {main.map(([k, make]) => (
          <Fragment key={k}>{make('main')}</Fragment>
        ))}
      </ul>
      {rest.length > 0 && (
        <>
          <h3 id="kpi-more-h" className="pt-2 text-lg">
            Số liệu khác
          </h3>
          <ul
            aria-labelledby="kpi-more-h"
            className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
          >
            {rest.map(([k, make]) => (
              <Fragment key={k}>{make('minor')}</Fragment>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/** Phiếu mới và phiếu đã đóng theo tháng: the one block the customer-care role reads. */
function TicketTrendSection({ d }: { d: OverviewDto }) {
  const rows = d.ticket_trend;
  if (rows.length < 2) return null;
  const now = rows.find((p) => p.period_code === d.period_code) ?? rows[rows.length - 1]!;
  const behind = rows.filter((p) => p.closed < p.created).length;
  return (
    <Panel
      id="xu-huong-phan-anh"
      title="Phiếu phản ánh mỗi tháng"
      lead="Đường liền là phiếu mới cư dân gửi; nét đứt là phiếu Ban quản lý đã đóng trong tháng."
      reading={`${monthText(now.period_code).replace(/^./, (c) => c.toUpperCase())} có ${fmt0(now.created)} phiếu mới và ${fmt0(now.closed)} phiếu đã đóng; ${rows.length} tháng gần nhất có ${behind} tháng đóng ít phiếu hơn số phiếu mới.`}
      explain={ticketTrendHelp(d)}
    >
      <LineChart
        ariaLabel={`Phiếu phản ánh mới và đã đóng, ${rows.length} tháng gần nhất`}
        unit="phiếu"
        labels={rows.map((p) => shortPeriod(p.period_code))}
        series={[
          {
            id: 'created',
            label: 'Phiếu mới',
            values: rows.map((p) => p.created),
            tone: 'ink',
            style: 'solid',
          },
          {
            id: 'closed',
            label: 'Phiếu đã đóng',
            values: rows.map((p) => p.closed),
            tone: 'info',
            style: 'dashed',
          },
        ]}
      />
    </Panel>
  );
}

function Spark({ values, label }: { values: (number | null)[] | undefined; label: string }) {
  if (!values || values.filter((v) => v != null).length < 2) return null;
  return (
    <div className="mt-2">
      <Sparkline values={values} label={`${label}, ${values.length} tháng gần nhất`} width={120} />
      <p className="text-xs text-muted">{values.length} tháng gần nhất</p>
    </div>
  );
}

/** The master-meter loss under the flags card; a negative figure is explained, not just signed. */
function LossNote({ pct }: { pct: number | null }) {
  if (pct == null) return <>Chưa đủ chỉ số để tính thất thoát nước.</>;
  if (pct < 0)
    return (
      <>
        <span aria-hidden="true">⚠</span> Thất thoát nước −{fmtPct(Math.abs(pct))}%: số âm vì các
        căn cộng lại cao hơn đồng hồ tổng, có thể ghi sai chỉ số.{' '}
        <AnchorLink hash="#bieu-do-that-thoat" className="underline underline-offset-4">
          Vì sao?
        </AnchorLink>
      </>
    );
  return (
    <>
      <span aria-hidden="true">{pct > 20 ? '⚑' : '→'}</span> Đồng hồ tổng lệch {fmtPct(pct)}% so với
      tổng các căn{pct > 20 ? ' · vượt mức 20%' : ''}
    </>
  );
}

function DebtBar({ aging }: { aging: NonNullable<OverviewDto['debt_aging']> }) {
  return (
    <div className="mt-2">
      <StackedBar
        ariaLabel="Tiền còn nợ chia theo số ngày quá hạn, tính đến hôm nay"
        unit="triệu đồng"
        format={(v) => fmtMillions(v)}
        bars={[
          {
            label: 'Nợ quá hạn',
            segments: aging.map((b) => ({
              id: b.bucket,
              label: AGING_LABEL[b.bucket],
              value: b.vnd,
              tone: AGING_TONE[b.bucket],
            })),
          },
        ]}
      />
    </div>
  );
}

// ---- finance block for the accountant --------------------------------------------------------------

function FinanceSection({ d }: { d: OverviewDto }) {
  const idx = d.periods.indexOf(d.period_code);
  const from = Math.max(0, idx - 11);
  const codes = d.periods.slice(from, idx + 1);
  const series = d.sparkline.collection ?? [];
  const usable = series.filter((v) => v != null).length >= 2 && series.length === codes.length;
  const old = d.debt_aging?.find((b) => b.bucket === '90+')?.vnd ?? 0;
  const noMoney = d.collection_pct == null && d.debt_total_vnd == null;
  return (
    <section id="tai-chinh" aria-labelledby="fin-h" className="scroll-mt-20 space-y-3">
      <h2 id="fin-h" className="text-2xl">
        Thu phí và công nợ
      </h2>
      {noMoney ? (
        <p className="text-muted">Chưa có thông báo phí nào cho tòa này.</p>
      ) : (
        <>
          <p className="text-muted">
            Đã thu {d.collection_pct == null ? '—' : `${fmtPct(d.collection_pct)}%`} số tiền thông
            báo của {monthText(d.period_code)}
            {d.debt_total_vnd == null
              ? '.'
              : `. Hiện còn nợ ${fmtMillions(d.debt_total_vnd)} triệu đồng${
                  old > 0 ? `, trong đó ${fmtMillions(old)} triệu đồng đã quá hạn trên 90 ngày` : ''
                }.`}
          </p>
          {usable && (
            <LineChart
              ariaLabel={`Tỷ lệ tiền đã thu của ${codes.length} tháng gần nhất`}
              unit="%"
              labels={codes.map(shortPeriod)}
              series={[
                { id: 'col', label: 'Tỷ lệ đã thu', values: series, tone: 'ink', style: 'solid' },
              ]}
            />
          )}
          {/* The one chart of the debt by age; the debt card above keeps the total and a link to the list. */}
          {d.debt_aging && <DebtBar aging={d.debt_aging} />}
        </>
      )}
      <Explainer explain={debtHelp(d)} label="Tuổi nợ: số liệu này là gì?" />
    </section>
  );
}

// ---- 24-month chart and master/branch loss -------------------------------------------------------

function TrendSection({
  api,
  buildingId,
  utility,
  overview,
}: {
  api: AnalyticsApi;
  buildingId: string;
  utility: Utility;
  overview: OverviewDto | null;
}) {
  const { state, data } = useLoad(
    (signal) => api.series({ building_id: buildingId, utility }, signal),
    [api, buildingId, utility],
    (d) => (d.items.length === 0 ? 'Chưa có số liệu theo tháng cho tòa này.' : null),
  );
  const unit = UNIT_TEXT[utility];
  // A period without a master or branch reading cannot be split into the two parts.
  const lossPoints = (overview?.loss_series ?? []).filter(
    (p) => p.master_m3 != null && p.units_m3 != null,
  );
  const current =
    lossPoints.find((p) => p.period_code === overview?.period_code) ?? lossPoints.at(-1);
  const hasNegative = lossPoints.some((p) => (p.loss_pct ?? 0) < 0);
  return (
    <div className="space-y-8">
      <Panel
        id="bieu-do-nuoc"
        title={`${UTILITY_TEXT[utility]} cả tòa dùng trong 24 tháng`}
        lead="Đường liền là tháng này, nét đứt là cùng tháng năm ngoái, dải xám là mức dao động bình thường."
        reading={data ? trendSentence(data, unit) : null}
        explain={trendHelp({ unit, utility, forecast: !!data?.forecast_next })}
      >
        <DataRegion state={state}>
          {data && (
            <LineChart
              ariaLabel={`${UTILITY_TEXT[utility]} cả tòa, ${data.items.length} tháng, so với cùng tháng năm ngoái và dự báo tháng tới`}
              unit={unit}
              labels={data.items.map((i) => shortPeriod(i.period_code))}
              series={[
                {
                  id: 'now',
                  label: `${UTILITY_TEXT[utility]} cả tòa dùng`,
                  values: data.items.map((i) => i.total),
                  tone: 'ink',
                  style: 'solid',
                },
                {
                  id: 'yoy',
                  label: 'Cùng tháng năm ngoái',
                  values: data.items.map((i) => i.same_period_last_year),
                  tone: 'info',
                  style: 'dashed',
                },
              ]}
              band={{
                label:
                  'Mức dao động bình thường (trung bình 6 tháng trước, cộng trừ độ lệch thường thấy)',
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
                      label: `Dự báo ${monthText(data.forecast_next.period_code)}: khoảng ${fmt0(data.forecast_next.value)} ${unit}`,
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
      </Panel>
      {utility === 'water' && overview && lossPoints.length > 0 && (
        <Panel
          id="bieu-do-that-thoat"
          title="Nước thất thoát của tòa theo tháng"
          lead="Mỗi điểm là phần trăm nước đồng hồ tổng đo được mà các căn không thấy; vạch đỏ nét đứt là mức 20% cần kiểm tra."
          reading={current ? lossLineSentence(current) : null}
          explain={lossHelp(overview)}
        >
          <LineChart
            ariaLabel={`Phần trăm nước thất thoát của tòa, ${lossPoints.length} tháng gần nhất, so với mức 20%`}
            unit="%"
            labels={lossPoints.map((p) => shortPeriod(p.period_code))}
            series={[
              {
                id: 'loss',
                label: 'Thất thoát (%)',
                values: lossPoints.map((p) => p.loss_pct),
                tone: 'ink',
                style: 'solid',
              },
            ]}
            threshold={{ value: 20, label: 'Mức cần kiểm tra: 20%' }}
            flags={lossPoints.flatMap((p, i) => ((p.loss_pct ?? 0) > 20 ? [i] : []))}
            flagLabel="Tháng vượt 20%"
          />
          {hasNegative && (
            <div
              role="note"
              className="rounded-control border border-warning/40 bg-warning-soft p-3"
            >
              <p className="font-semibold">
                <span aria-hidden="true">⚠</span> Vì sao thất thoát có số âm?
              </p>
              <p>
                Thất thoát âm nghĩa là cộng đồng hồ các căn lại cao hơn đồng hồ tổng. Nước không thể
                “thừa” ra, nên chắc chắn có sai sót: thường là một căn bị ghi thừa chỉ số (ví dụ
                16,5 m³ ghi thành 165 m³). Cần rà lại chỉ số các căn tăng vọt trong tháng đó.
              </p>
            </div>
          )}
          <details className="text-sm">
            <summary className="inline-flex min-h-12 cursor-pointer items-center font-semibold">
              Xem số thất thoát từng tháng
            </summary>
            <ul className="space-y-1">
              {lossPoints.map((p) => (
                <li key={p.period_code} className="tabular-nums">
                  {(p.loss_pct ?? 0) > 20 && <span aria-hidden="true">⚑ </span>}
                  {(p.loss_pct ?? 0) < 0 && <span aria-hidden="true">⚠ </span>}
                  {lossLineSentence(p)}
                </li>
              ))}
            </ul>
          </details>
        </Panel>
      )}
    </div>
  );
}

// ---- heat map ------------------------------------------------------------------------------------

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
    (d) => (d.items.length === 0 ? 'Chưa có số liệu căn hộ cho tháng này.' : null),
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
  const name = UTILITY_TEXT[utility].toLowerCase();
  return (
    <Panel
      id="ban-do-cac-can"
      title={`Căn nào dùng ${name} nhiều hơn bình thường`}
      lead="Mỗi ô là một căn; số trong ô cho biết căn dùng gấp bao nhiêu lần mốc so sánh. Bấm vào ô để xem chi tiết căn."
      reading={data ? heatSentence(data.items, name) : null}
      explain={heatmapHelp(metric, utility, data ? `${data.items.length} căn` : 'các căn của tòa')}
    >
      <div className="w-full max-w-sm">
        <SelectField
          label="So sánh với"
          value={metric}
          onChange={(e) => onMetric(e.target.value as 'u4' | 'u5')}
        >
          <option value="u5">Các căn giống mình (cùng loại căn, cùng số người)</option>
          <option value="u4">Chính căn đó trong 6 tháng trước</option>
        </SelectField>
      </div>
      <DataRegion state={state}>
        <HeatmapGrid
          ariaLabel={`Bản đồ ${grid.cells.length} căn theo tầng và vị trí, so với ${metric === 'u5' ? 'các căn giống mình' : 'chính căn đó 6 tháng trước'}`}
          cells={grid.cells}
          rowLabels={grid.rowLabels}
          colLabels={grid.colLabels}
          valueUnit="lần"
          onSelect={(id) => navigate(`/analytics/units/${id}?utility=${utility}`)}
        />
        <HeatmapLegend />
      </DataRegion>
    </Panel>
  );
}

// ---- anomalies -----------------------------------------------------------------------------------

function AnomalySection({
  state,
  rows,
  reload,
  api,
  canAct,
}: {
  state: DataState;
  rows: AnomalyRowDto[];
  reload: () => void;
  api: AnalyticsApi;
  canAct: boolean;
}) {
  const [confirm, setConfirm] = useState<TicketTarget | null>(null);
  const [message, setMessage] = useState('');

  return (
    <Panel
      id="bat-thuong"
      title="Căn cần kiểm tra"
      lead="“Cảnh báo” do hệ thống phát hiện; “Gợi ý” là dấu hiệu tham khảo, chưa thành cảnh báo. Cả hai chỉ có nghĩa “cần kiểm tra”, không phải kết luận rò rỉ."
      explain={anomalyTableHelp()}
    >
      {message && (
        <p role="status" className="rounded-control bg-accent-soft p-3 text-accent-strong">
          {message}
        </p>
      )}
      <DataRegion state={state}>
        <DataTable<AnomalyRowDto>
          caption="Căn và tòa cần kiểm tra"
          rows={rows}
          rowKey={(r) => `${r.kind}:${r.flag_id ?? r.unit_id ?? 'b'}:${r.rule}:${r.period_code}`}
          columns={[
            {
              key: 'unit',
              header: 'Căn',
              render: (r) => <span className="whitespace-nowrap">{r.unit_code ?? 'Cả tòa'}</span>,
            },
            {
              key: 'rule',
              header: 'Vì sao cần kiểm tra',
              render: (r) => RULE_TEXT[r.rule] ?? RULE_SHORT[r.rule] ?? r.rule,
            },
            {
              key: 'kind',
              header: 'Mức',
              render: (r) =>
                r.kind === 'flag' ? (
                  <StatusBadge tone="danger">⚑ Cảnh báo</StatusBadge>
                ) : (
                  <StatusBadge tone="neutral">Gợi ý</StatusBadge>
                ),
            },
            { key: 'val', header: 'Số đo được', render: (r) => describeRow(r) || '—' },
            { key: 'period', header: 'Tháng', render: (r) => longPeriod(r.period_code) },
            {
              key: 'ticket',
              header: 'Phiếu kiểm tra',
              render: (r) =>
                r.ticket_id ? (
                  <Link className="underline underline-offset-4" to={`/tickets/${r.ticket_id}`}>
                    Phiếu #{r.ticket_id}
                  </Link>
                ) : (
                  'Chưa có'
                ),
            },
            {
              key: 'act',
              header: 'Thao tác',
              render: (r) => (
                <div className="flex flex-wrap gap-2 whitespace-nowrap">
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
    </Panel>
  );
}
