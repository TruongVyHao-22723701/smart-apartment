import { useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { DataRegion, StatusBadge } from '../../ui';
import { LineChart } from '../../ui/charts';
import { useSession } from '../auth/session';
import { analytics } from './api';
import { CreateTicketDialog, type TicketTarget } from './CreateTicketDialog';
import {
  BADGE_TEXT,
  RULE_TEXT,
  UNIT_TEXT,
  UTILITY_TEXT,
  changeLine,
  fmt1,
  fmt2,
  monthText,
  peerText,
  previousPeriod,
  yearRef,
  shortPeriod,
  signedNumber,
  timesText,
  unitTypeText,
} from './format';
import { unitChartHelp, unitMetricHelp } from './help';
import { unitSentence } from './insights';
import { PeerStrip } from './PeerStrip';
import {
  DataNotice,
  ElecNote,
  ExplainAllToggle,
  Panel,
  StatCard,
  UtilityToggle,
  useApi,
} from './shared';
import type { Utility } from './types';
import { useLoad } from './useLoad';

const ROLES = ['BQL_HEAD', 'TECH', 'ACCOUNTANT'];
const text = (map: Record<string, string>, key: string | null) => (key ? (map[key] ?? key) : '—');
const ORIENTATION: Record<string, string> = { Đ: 'Đông', T: 'Tây', N: 'Nam', B: 'Bắc' };
const VIEW: Record<string, string> = {
  song: 'sông',
  ho_boi: 'hồ bơi',
  noi_khu: 'nội khu',
  pho: 'phố',
};
const FURNISHED: Record<string, string> = {
  none: 'không nội thất',
  basic: 'nội thất cơ bản',
  full: 'đủ nội thất',
};
const TENURE: Record<string, string> = {
  owner: 'chủ nhà ở',
  tenant: 'đang cho thuê',
  vacant: 'đang trống',
};
const BADGE_MEANING = {
  low: 'một phần ba nhóm dùng ít nhất',
  mid: 'một phần ba nhóm ở giữa',
  high: 'một phần ba nhóm dùng nhiều nhất',
} as const;

/** §5.2: one flat, 24 months against last year and its peer group, with every figure the rules use. */
export function UnitDetailPage() {
  const { id = '' } = useParams();
  const [search, setSearch] = useSearchParams();
  const utility: Utility = search.get('utility') === 'elec' ? 'elec' : 'water';
  const { user } = useSession();
  const roles = user?.roles.map((r) => r.role_code) ?? [];
  const allowed = roles.some((r) => ROLES.includes(r));
  const canAct = roles.includes('BQL_HEAD');
  const api = useApi();
  const a = useMemo(() => analytics(api), [api]);
  const { state, data, reload } = useLoad(
    (signal) => a.unit(id, { utility }, signal),
    [a, id, utility],
  );
  const [target, setTarget] = useState<TicketTarget | null>(null);
  const [message, setMessage] = useState('');
  const root = useRef<HTMLElement>(null);

  if (!allowed)
    return (
      <main className="mx-auto max-w-3xl p-4 lg:p-8">
        <p role="alert">Trang này dành cho Trưởng BQL, Kế toán và Kỹ thuật.</p>
      </main>
    );
  const unit = UNIT_TEXT[utility];
  const p = data?.profile;
  const group = peerText(data?.peer_group);
  const prev = data ? monthText(previousPeriod(data.period_code)) : '';
  const year = data ? yearRef(data.period_code) : '';
  const last = data?.series.find((s) => s.period_code === data.period_code);

  return (
    <main ref={root} className="mx-auto max-w-6xl space-y-6 p-4 lg:p-8">
      <header className="space-y-3">
        <Link
          to="/analytics"
          className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
        >
          Về tổng quan vận hành
        </Link>
        <h1 className="text-4xl">Căn {p?.unit_code ?? ''}</h1>
        <DataNotice provisional={data?.is_provisional} />
        {p && (
          <p className="text-muted">
            Tòa {p.building_code} · tầng {p.floor} · {unitTypeText(p.unit_type)} · {fmt1(p.area_m2)}{' '}
            m² · hướng {text(ORIENTATION, p.orientation)} · {p.corner ? 'căn góc' : 'căn giữa'} ·{' '}
            {p.household_size ?? '—'} người ở · {text(TENURE, p.tenure)}
          </p>
        )}
        {p && (
          <p className="text-muted">
            {p.bathrooms ?? '—'} phòng tắm · hướng nhìn ra {text(VIEW, p.view)} ·{' '}
            {text(FURNISHED, p.furnished)} · {p.parking_slots ?? '—'} chỗ đỗ xe · thú cưng:{' '}
            {p.pets_allowed == null ? '—' : p.pets_allowed ? 'được nuôi' : 'không được nuôi'}
          </p>
        )}
        <div className="flex flex-wrap items-end gap-4">
          <UtilityToggle
            value={utility}
            label="Xem nước hay điện"
            onChange={(u) => setSearch({ utility: u }, { replace: true })}
          />
          {utility === 'elec' && <ElecNote />}
          <ExplainAllToggle root={root} />
        </div>
      </header>
      {message && (
        <p role="status" className="rounded-control bg-accent-soft p-3 text-accent-strong">
          {message}
        </p>
      )}
      <DataRegion state={state}>
        {data && (
          <>
            <p className="rounded-control bg-wash p-3 text-lg">
              {unitSentence(data, `căn ${data.profile.unit_code}`, unit)}
            </p>
            <Panel
              id="u-chart"
              title={`${UTILITY_TEXT[utility]} của căn trong 24 tháng`}
              lead="Đường liền là căn này; nét đứt là cùng tháng năm ngoái; đường chấm là mức ở giữa của các căn giống mình."
              explain={unitChartHelp(utility, group)}
            >
              <LineChart
                ariaLabel={`${UTILITY_TEXT[utility]} căn ${data.profile.unit_code}, ${data.series.length} tháng, so với cùng tháng năm ngoái và các căn giống mình`}
                unit={unit}
                labels={data.series.map((s) => shortPeriod(s.period_code))}
                series={[
                  {
                    id: 'c',
                    label: 'Căn này',
                    values: data.series.map((s) => s.c),
                    tone: 'ink',
                    style: 'solid',
                  },
                  {
                    id: 'yoy',
                    label: 'Cùng tháng năm ngoái',
                    values: data.series.map((s) => s.same_period_last_year),
                    tone: 'info',
                    style: 'dashed',
                  },
                  {
                    id: 'peer',
                    label: 'Mức ở giữa của các căn giống mình',
                    values: data.series.map((s) => s.peer_median),
                    tone: 'muted',
                    style: 'dotted',
                  },
                ]}
                flags={data.series.flatMap((s, i) => (s.flagged ? [i] : []))}
                flagLabel="Tháng có cảnh báo"
              />
            </Panel>

            <section id="u-metrics" aria-labelledby="u-metrics-h" className="space-y-3">
              <h2 id="u-metrics-h" className="text-2xl">
                {monthText(data.period_code)}: căn này so với đâu?
              </h2>
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <StatCard
                  title="So với tháng trước"
                  value={signedNumber(data.u2)}
                  unit="%"
                  compare={[changeLine(data.u2, prev)]}
                  note={last?.c == null ? null : `Tháng này ${fmt1(last.c)} ${unit}`}
                  explain={unitMetricHelp('u2', utility, ctx(data, group))}
                />
                <StatCard
                  title="So với cùng tháng năm ngoái"
                  value={signedNumber(data.u3)}
                  unit="%"
                  compare={[changeLine(data.u3, year)]}
                  note={
                    last?.same_period_last_year == null
                      ? null
                      : `${year}: ${fmt1(last.same_period_last_year)} ${unit}`
                  }
                  explain={unitMetricHelp('u3', utility, ctx(data, group))}
                />
                <StatCard
                  title="So với mức trung bình của chính căn"
                  value={fmt2(data.u4)}
                  unit="lần"
                  compare={[
                    {
                      arrow: '→',
                      text: timesText(data.u4, 'mức trung bình 6 tháng gần nhất của căn này'),
                    },
                  ]}
                  explain={unitMetricHelp('u4', utility, ctx(data, group))}
                />
                <StatCard
                  title="So với các căn giống mình"
                  value={fmt2(data.u5)}
                  unit="lần"
                  compare={[
                    { arrow: '→', text: timesText(data.u5, 'mức ở giữa của các căn giống mình') },
                  ]}
                  note={
                    <>
                      {group ? `Nhóm: ${group}. ` : ''}
                      {data.u5b
                        ? `Mức: ${BADGE_TEXT[data.u5b]} (${BADGE_MEANING[data.u5b]}).`
                        : 'Chưa đủ căn giống để so sánh.'}
                    </>
                  }
                  explain={unitMetricHelp('u5', utility, ctx(data, group))}
                />
                <StatCard
                  title={utility === 'water' ? 'Mỗi người dùng' : 'Mỗi mét vuông dùng'}
                  value={fmt1(data.u6)}
                  unit={utility === 'water' ? 'm³/người' : 'kWh/m²'}
                  explain={unitMetricHelp('u6', utility, ctx(data, group))}
                />
                <StatCard
                  title="Lệch bao nhiêu so với mức dao động bình thường"
                  value={fmt2(data.z)}
                  unit="lần"
                  compare={
                    data.z == null
                      ? []
                      : [
                          data.z >= 3
                            ? { arrow: '⚑', text: 'Từ 3 lần trở lên: hệ thống bật cảnh báo' }
                            : { arrow: '→', text: 'Dưới 3 lần: trong mức bình thường' },
                        ]
                  }
                  note={
                    data.window_mean == null
                      ? null
                      : `Trung bình 12 tháng trước: ${fmt1(data.window_mean)} ${unit}${
                          data.window_sd == null
                            ? ''
                            : `, dao động thường ngày ±${fmt2(data.window_sd)} ${unit}`
                        }`
                  }
                  explain={unitMetricHelp('z', utility, ctx(data, group))}
                />
              </ul>
              {data.hints.length > 0 && (
                <ul className="list-disc space-y-1 pl-5" aria-label="Gợi ý kiểm tra">
                  {data.hints.map((h) => (
                    <li key={h}>Gợi ý: {RULE_TEXT[h] ?? h}</li>
                  ))}
                </ul>
              )}
              <p className="text-sm text-muted">
                “Các căn giống mình” là những căn cùng loại, cùng tình trạng ở và cùng số người
                trong tòa (nếu có ít hơn 5 căn giống thì chỉ xét cùng loại căn).
              </p>
            </section>

            {data.peer_strip && (
              <PeerStrip
                strip={data.peer_strip}
                badge={data.u5b}
                utility={utility}
                unitCode={data.profile.unit_code}
                group={group}
              />
            )}

            <section aria-labelledby="u-flags" className="space-y-3">
              <h2 id="u-flags" className="text-2xl">
                Lịch sử cảnh báo của căn
              </h2>
              {data.flags.length === 0 ? (
                <p className="text-muted">Căn này chưa có cảnh báo nào.</p>
              ) : (
                <ul className="space-y-2">
                  {data.flags.map((f) => (
                    <li
                      key={f.flag_id}
                      className="flex flex-wrap items-center gap-3 rounded-control border border-line bg-surface p-3"
                    >
                      <StatusBadge tone={f.status === 'open' ? 'danger' : 'neutral'}>
                        {f.status === 'open' ? '⚑ Đang mở' : 'Đã đóng'}
                      </StatusBadge>
                      <span>
                        {monthText(f.period_code)} · {RULE_TEXT[f.rule_code] ?? f.rule_code}
                      </span>
                      {f.ticket_id ? (
                        <Link
                          className="underline underline-offset-4"
                          to={`/tickets/${f.ticket_id}`}
                        >
                          Phiếu #{f.ticket_id}
                        </Link>
                      ) : (
                        canAct &&
                        f.status === 'open' && (
                          <button
                            type="button"
                            className="min-h-12 rounded-control border border-ink/70 px-4 font-semibold hover:bg-wash"
                            onClick={() =>
                              setTarget({
                                flag_id: f.flag_id,
                                unit_code: data.profile.unit_code,
                                rule: f.rule_code,
                                figures: `${UTILITY_TEXT[utility]} ${monthText(f.period_code)}`,
                              })
                            }
                          >
                            Tạo phiếu kiểm tra
                          </button>
                        )
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </DataRegion>
      <CreateTicketDialog
        api={a}
        target={target}
        onClose={() => setTarget(null)}
        onCreated={(m) => {
          setMessage(m);
          reload();
        }}
      />
    </main>
  );
}

/** What the help text needs from the loaded flat. */
function ctx(
  d: {
    period_code: string;
    window_mean: number | null;
    window_sd: number | null;
    series: { period_code: string; c: number | null }[];
  },
  group: string | null,
) {
  return {
    period: d.period_code,
    peerGroup: group,
    mean: d.window_mean,
    sd: d.window_sd,
    c: d.series.find((s) => s.period_code === d.period_code)?.c ?? null,
    units: 0,
  };
}
