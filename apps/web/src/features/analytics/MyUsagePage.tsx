import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import { Button, DataRegion, SelectField, formatVnd } from '../../ui';
import { LineChart } from '../../ui/charts';
import { useSession } from '../auth/session';
import { analytics } from './api';
import {
  BADGE_TEXT,
  UNIT_TEXT,
  UTILITY_TEXT,
  fmt1,
  lastYear,
  dateOnly,
  longPeriod,
  pctChange,
  previousPeriod,
  shortPeriod,
} from './format';
import { ProvisionalBadge, SimBadge, UtilityToggle, useApi } from './shared';
import type { MyUsageDto, Utility } from './types';
import { useLoad } from './useLoad';

const BADGES = ['low', 'mid', 'high'] as const;

/** §5.4: “Điện nước của tôi”: this flat against itself and against similar flats, never against a name. */
export function MyUsagePage() {
  const { user } = useSession();
  const units = [
    ...new Set(
      (user?.roles ?? [])
        .filter((r) => r.role_code === 'RESIDENT' && r.unit_id)
        .map((r) => String(r.unit_id)),
    ),
  ];
  const api = useApi();
  const a = useMemo(() => analytics(api), [api]);
  const [utility, setUtility] = useState<Utility>('water');
  const [unitId, setUnitId] = useState(units[0] ?? '');
  const { state, data } = useLoad(
    (signal) => a.myUsage({ utility, ...(unitId ? { unit_id: unitId } : {}) }, signal),
    [a, utility, unitId],
  );

  if (units.length === 0)
    return (
      <main className="mx-auto max-w-3xl p-4 lg:p-8">
        <p role="alert">Trang này dành cho cư dân có căn hộ trong hệ thống.</p>
      </main>
    );

  return (
    <main className="mx-auto max-w-4xl space-y-6 p-4 lg:p-8">
      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-4xl">Điện nước của tôi{data ? ` · ${data.unit_code}` : ''}</h1>
          <SimBadge />
        </div>
        <p className="text-muted">
          So với tháng trước, cùng kỳ năm ngoái và các căn tương tự. Không hiện tên hay số liệu của
          căn khác.
        </p>
        {units.length > 1 && (
          <div className="max-w-xs">
            <SelectField label="Căn hộ" value={unitId} onChange={(e) => setUnitId(e.target.value)}>
              {units.map((u) => (
                <option key={u} value={u}>
                  Căn #{u}
                </option>
              ))}
            </SelectField>
          </div>
        )}
        <UtilityToggle value={utility} onChange={setUtility} />
      </header>
      <DataRegion state={state}>{data && <Usage d={data} api={a} />}</DataRegion>
    </main>
  );
}

function Usage({ d, api }: { d: MyUsageDto; api: ReturnType<typeof analytics> }) {
  const unit = UNIT_TEXT[d.utility];
  const mom = pctChange(d.u2);
  const yoy = pctChange(d.u3);
  const high = d.u5b === 'high';
  const [reported, setReported] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const key = useRef(crypto.randomUUID());

  const report = async () => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    const figures = `${UTILITY_TEXT[d.utility]} kỳ ${longPeriod(d.period_code)} dùng ${fmt1(d.c)} ${unit}`;
    try {
      const res = await api.reportLeak({
        unit_id: d.unit_id,
        description:
          `Cư dân báo nghi rò rỉ nước, nhờ Ban quản lý kiểm tra. ${figures}` +
          `${d.u2 != null ? `, ${mom.text} so với kỳ ${longPeriod(previousPeriod(d.period_code))}` : ''}` +
          `${d.u3 != null ? `, ${yoy.text} so với kỳ ${longPeriod(lastYear(d.period_code))}` : ''}.`,
        key: key.current,
      });
      key.current = crypto.randomUUID();
      setReported(
        res?.id ? `Đã gửi phản ánh #${res.id}. Ban quản lý sẽ liên hệ.` : 'Đã gửi phản ánh.',
      );
    } catch (error) {
      setProblem(problemOf(error, 'POST'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <section aria-labelledby="mu-now" className="grid gap-4 md:grid-cols-2">
        <div className="rounded-control border border-line bg-surface p-5">
          <h2 id="mu-now" className="kicker">
            Tháng {longPeriod(d.period_code)} {d.is_provisional && <ProvisionalBadge />}
          </h2>
          <p className="mt-1 font-display text-5xl font-semibold tabular-nums">
            {d.c == null ? '—' : fmt1(d.c)} <span className="text-2xl">{unit}</span>
          </p>
          <ul className="mt-3 space-y-1">
            <li>
              <span aria-hidden="true">{mom.arrow}</span> {mom.text} so với T
              {previousPeriod(d.period_code).split('-')[1]}
            </li>
            <li>
              <span aria-hidden="true">{yoy.arrow}</span> {yoy.text} so với cùng kỳ{' '}
              {longPeriod(lastYear(d.period_code))}
            </li>
          </ul>
        </div>
        <div className="rounded-control border border-line bg-surface p-5">
          <h2 className="kicker">Nhóm tương tự{d.peer_group ? `: ${d.peer_group}` : ''}</h2>
          <ol
            aria-label="Mức dùng so với nhóm tương tự"
            className="mt-3 grid grid-cols-3 overflow-hidden rounded-control border border-line-strong text-center"
          >
            {BADGES.map((b) => (
              <li
                key={b}
                aria-current={d.u5b === b ? 'true' : undefined}
                className={`px-2 py-3 font-semibold ${d.u5b === b ? 'bg-ink text-canvas' : 'bg-surface text-muted'}`}
              >
                {d.u5b === b ? '● ' : ''}
                {BADGE_TEXT[b]}
              </li>
            ))}
          </ol>
          <p className="mt-3">
            {d.u5b ? (
              <>
                Mức dùng của bạn: <strong>{BADGE_TEXT[d.u5b].toLowerCase()}</strong>
                {d.u5 != null && ` (${fmt1(d.u5)} lần so với căn tương tự)`}.
              </>
            ) : (
              'Chưa đủ căn tương tự để so sánh.'
            )}
          </p>
        </div>
      </section>

      <section
        aria-label="Giải thích"
        className={`space-y-3 rounded-control border p-4 ${high ? 'border-warning/40 bg-warning-soft' : 'border-line bg-surface'}`}
      >
        <p>
          {high && <span aria-hidden="true">⚠ </span>}
          {d.explanation}
        </p>
        {d.utility === 'water' && (
          <div className="space-y-2">
            {reported ? (
              <p role="status" className="font-medium text-success-text">
                ✓ {reported}
              </p>
            ) : (
              <Button
                variant={high ? 'primary' : 'secondary'}
                disabled={busy}
                onClick={() => void report()}
              >
                {busy ? 'Đang gửi…' : 'Báo rò rỉ (tạo phản ánh)'}
              </Button>
            )}
            <ProblemNotice problem={problem} />
          </div>
        )}
      </section>

      <section aria-labelledby="mu-chart" className="space-y-3">
        <h2 id="mu-chart" className="text-2xl">
          {d.series.length} kỳ gần nhất
        </h2>
        <LineChart
          ariaLabel={`${UTILITY_TEXT[d.utility]} căn ${d.unit_code}, ${d.series.length} kỳ, so với trung vị nhóm tương tự`}
          unit={unit}
          labels={d.series.map((s) => shortPeriod(s.period_code))}
          series={[
            {
              id: 'me',
              label: 'Căn của bạn',
              values: d.series.map((s) => s.c),
              tone: 'ink',
              style: 'solid',
            },
            {
              id: 'peer',
              label: 'Trung vị nhóm tương tự',
              values: d.series.map((s) => s.peer_median),
              tone: 'muted',
              style: 'dashed',
            },
          ]}
        />
      </section>

      <section
        aria-labelledby="mu-fee"
        className="rounded-control border border-line bg-surface p-4"
      >
        <h2 id="mu-fee" className="kicker">
          Phí kỳ này
        </h2>
        {d.utility === 'elec' ? (
          <p className="mt-1">Điện: số liệu giả lập, không tính phí.</p>
        ) : d.fee_due ? (
          <p className="mt-1 flex flex-wrap items-center gap-3">
            <strong className="font-display text-2xl tabular-nums">
              {formatVnd(d.fee_due.amount_vnd)}
            </strong>
            {(d.is_provisional || d.fee_due.is_provisional) && <ProvisionalBadge />}
            <span>hạn {dateOnly(d.fee_due.due_date)}</span>
            <Link className="font-semibold underline underline-offset-4" to="/my-fees">
              Xem thông báo phí
            </Link>
          </p>
        ) : (
          <p className="mt-1 text-muted">Chưa có thông báo phí cho kỳ này.</p>
        )}
      </section>
    </div>
  );
}
