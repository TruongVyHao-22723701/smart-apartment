import { useMemo, useState } from 'react';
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
  fmt1,
  fmt2,
  longPeriod,
  pctChange,
  shortPeriod,
} from './format';
import { ElecNote, SimBadge, UtilityToggle, useApi } from './shared';
import type { Utility } from './types';
import { useLoad } from './useLoad';

const ROLES = ['BQL_HEAD', 'TECH'];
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
const TENURE: Record<string, string> = { owner: 'chủ ở', tenant: 'thuê', vacant: 'trống' };

/** §5.2: one flat, 24 periods against last year and its peer group, with every figure the rules use. */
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

  if (!allowed)
    return (
      <main className="mx-auto max-w-3xl p-4 lg:p-8">
        <p role="alert">Trang này dành cho Trưởng BQL và Kỹ thuật.</p>
      </main>
    );
  const unit = UNIT_TEXT[utility];
  const p = data?.profile;

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-4 lg:p-8">
      <header className="space-y-3">
        <Link
          to="/analytics"
          className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
        >
          Về tổng quan vận hành
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-4xl">Căn {p?.unit_code ?? ''}</h1>
          <SimBadge />
        </div>
        {p && (
          <p className="text-muted">
            Tòa {p.building_code} · tầng {p.floor} · {p.unit_type ?? '—'} · {fmt1(p.area_m2)} m² ·
            hướng {text(ORIENTATION, p.orientation)} · {p.corner ? 'căn góc' : 'căn giữa'} ·{' '}
            {p.household_size ?? '—'} người · {text(TENURE, p.tenure)}
          </p>
        )}
        {p && (
          <p className="text-muted">
            Thuộc tính: {p.bathrooms ?? '—'} WC · view {text(VIEW, p.view)} ·{' '}
            {text(FURNISHED, p.furnished)} · {p.parking_slots ?? '—'} chỗ xe · thú cưng:{' '}
            {p.pets_allowed == null ? '—' : p.pets_allowed ? 'có' : 'không'}
          </p>
        )}
        <div className="flex flex-wrap items-end gap-4">
          <UtilityToggle
            value={utility}
            onChange={(u) => setSearch({ utility: u }, { replace: true })}
          />
          {utility === 'elec' && <ElecNote />}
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
            <section aria-labelledby="u-chart" className="space-y-3">
              <h2 id="u-chart" className="text-2xl">
                {UTILITY_TEXT[utility]} 24 kỳ
              </h2>
              <LineChart
                ariaLabel={`${UTILITY_TEXT[utility]} căn ${data.profile.unit_code}, ${data.series.length} kỳ, so với cùng kỳ năm trước và trung vị nhóm tương tự`}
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
                    label: 'Cùng kỳ năm trước',
                    values: data.series.map((s) => s.same_period_last_year),
                    tone: 'info',
                    style: 'dashed',
                  },
                  {
                    id: 'peer',
                    label: 'Trung vị nhóm tương tự',
                    values: data.series.map((s) => s.peer_median),
                    tone: 'muted',
                    style: 'dotted',
                  },
                ]}
                flags={data.series.flatMap((s, i) => (s.flagged ? [i] : []))}
              />
            </section>

            <section aria-labelledby="u-metrics" className="space-y-3">
              <h2 id="u-metrics" className="text-2xl">
                Kỳ {longPeriod(data.period_code)}
              </h2>
              <dl className="grid grid-cols-2 gap-3 lg:grid-cols-3">
                <Metric label="So kỳ trước" value={pctChange(data.u2)} />
                <Metric label="So cùng kỳ năm trước" value={pctChange(data.u3)} />
                <Metric
                  label="So trung bình 6 kỳ gần"
                  text={data.u4 == null ? '—' : `${fmt2(data.u4)} lần`}
                />
                <Metric
                  label="So căn tương tự"
                  text={
                    data.u5 == null
                      ? '—'
                      : `${fmt2(data.u5)} lần${data.u5b ? ` · ${BADGE_TEXT[data.u5b].toLowerCase()}` : ''}`
                  }
                />
                <Metric
                  label={utility === 'water' ? 'Mỗi người' : 'Mỗi m²'}
                  text={
                    data.u6 == null
                      ? '—'
                      : `${fmt1(data.u6)} ${utility === 'water' ? 'm³/người' : 'kWh/m²'}`
                  }
                />
                <Metric
                  label="Điểm lệch so với 12 kỳ (z)"
                  text={
                    data.z == null
                      ? '—'
                      : `${fmt2(data.z)}${data.window_mean != null ? ` · TB ${fmt1(data.window_mean)} ${unit}` : ''}`
                  }
                />
              </dl>
              {data.hints.length > 0 && (
                <ul className="list-disc space-y-1 pl-5" aria-label="Gợi ý kiểm tra">
                  {data.hints.map((h) => (
                    <li key={h}>Gợi ý: {h}</li>
                  ))}
                </ul>
              )}
            </section>

            <section aria-labelledby="u-flags" className="space-y-3">
              <h2 id="u-flags" className="text-2xl">
                Lịch sử cờ
              </h2>
              {data.flags.length === 0 ? (
                <p className="text-muted">Căn này chưa có cờ nào.</p>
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
                        {longPeriod(f.period_code)} · {RULE_TEXT[f.rule_code] ?? f.rule_code}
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
                                figures: `${UTILITY_TEXT[utility]} kỳ ${longPeriod(f.period_code)}`,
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

function Metric({
  label,
  value,
  text,
}: {
  label: string;
  value?: { arrow: string; text: string };
  text?: string;
}) {
  return (
    <div className="rounded-control border border-line bg-surface p-4">
      <dt className="kicker">{label}</dt>
      <dd className="mt-1 font-display text-2xl font-semibold tabular-nums">
        {value ? (
          <>
            <span aria-hidden="true">{value.arrow}</span> {value.text}
          </>
        ) : (
          text
        )}
      </dd>
    </div>
  );
}
