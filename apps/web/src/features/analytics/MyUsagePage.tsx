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
  changeLine,
  dateOnly,
  fmt1,
  monthText,
  peerText,
  previousPeriod,
  shortPeriod,
  timesText,
  yearRef,
} from './format';
import { myUsageHelp, unitChartHelp } from './help';
import {
  DataNotice,
  ExplainAllToggle,
  Explainer,
  Panel,
  ProvisionalBadge,
  UtilityToggle,
  useApi,
} from './shared';
import type { MyUsageDto, Utility } from './types';
import { useLoad } from './useLoad';

const BADGES = ['low', 'mid', 'high'] as const;
const BADGE_MEANING = {
  low: 'bạn thuộc một phần ba các căn giống mình dùng ít nhất',
  mid: 'bạn ở khoảng giữa các căn giống mình',
  high: 'bạn thuộc một phần ba các căn giống mình dùng nhiều nhất',
} as const;
const lower = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);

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
  const root = useRef<HTMLElement>(null);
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
    <main ref={root} className="mx-auto max-w-4xl space-y-6 p-4 lg:p-8">
      <header className="space-y-3">
        <h1 className="text-4xl">Điện nước của tôi{data ? ` · ${data.unit_code}` : ''}</h1>
        <p className="text-muted">
          Nhà bạn dùng bao nhiêu, so với tháng trước, cùng tháng năm ngoái và các căn giống nhà bạn.
          Không hiện tên hay số liệu của căn khác.
        </p>
        <DataNotice provisional={data?.is_provisional} />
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
        <div className="flex flex-wrap items-end gap-3">
          <UtilityToggle value={utility} onChange={setUtility} label="Xem nước hay điện" />
          <ExplainAllToggle root={root} />
          <Link
            to="/analytics/guide"
            className="inline-flex min-h-12 items-center font-semibold underline underline-offset-4"
          >
            Cách đọc các số liệu
          </Link>
        </div>
      </header>
      <DataRegion state={state}>{data && <Usage d={data} api={a} />}</DataRegion>
    </main>
  );
}

function Usage({ d, api }: { d: MyUsageDto; api: ReturnType<typeof analytics> }) {
  const unit = UNIT_TEXT[d.utility];
  const prev = monthText(previousPeriod(d.period_code));
  const mom = changeLine(d.u2, prev);
  const yoy = changeLine(d.u3, yearRef(d.period_code));
  const group = peerText(d.peer_group);
  const high = d.u5b === 'high';
  const [reported, setReported] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const key = useRef(crypto.randomUUID());

  const report = async () => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    const figures = `${UTILITY_TEXT[d.utility]} ${monthText(d.period_code)} dùng ${fmt1(d.c)} ${unit}`;
    try {
      const res = await api.reportLeak({
        unit_id: d.unit_id,
        description:
          `Cư dân báo nghi rò rỉ nước, nhờ Ban quản lý kiểm tra. ${figures}` +
          `${d.u2 != null ? `, ${lower(mom.text)}` : ''}` +
          `${d.u3 != null ? `, ${lower(yoy.text)}` : ''}.`,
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
          <h2 id="mu-now" className="text-base font-semibold">
            {UTILITY_TEXT[d.utility]} căn bạn dùng trong {monthText(d.period_code)}{' '}
            {d.is_provisional && <ProvisionalBadge />}
          </h2>
          <p className="mt-1 font-display text-5xl font-semibold tabular-nums">
            {d.c == null ? '—' : fmt1(d.c)} <span className="text-2xl">{unit}</span>
          </p>
          <ul className="mt-3 space-y-1">
            <li>
              <span aria-hidden="true">{mom.arrow}</span> {mom.text}
            </li>
            <li>
              <span aria-hidden="true">{yoy.arrow}</span> {yoy.text}
            </li>
          </ul>
          <Explainer
            explain={myUsageHelp({
              utility: d.utility,
              period: d.period_code,
              group,
              c: d.c,
              u5: d.u5,
            })}
          />
        </div>
        <div className="rounded-control border border-line bg-surface p-5">
          <h2 className="text-base font-semibold">
            So với các căn giống nhà bạn{group ? ` (${group})` : ''}
          </h2>
          <ol
            aria-label="Mức dùng so với các căn giống nhà bạn"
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
                Mức dùng của bạn: <strong>{BADGE_TEXT[d.u5b].toLowerCase()}</strong>, nghĩa là{' '}
                {BADGE_MEANING[d.u5b]}.{' '}
                {d.u5 != null && <>{timesText(d.u5, 'mức ở giữa của các căn giống nhà bạn')}.</>}
              </>
            ) : (
              'Chưa đủ căn giống để so sánh.'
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

      <Panel
        id="mu-chart"
        title={`${d.series.length} tháng gần nhất`}
        lead="Đường liền là nhà bạn; nét đứt là mức ở giữa của các căn giống nhà bạn."
        explain={unitChartHelp(d.utility, group)}
      >
        <LineChart
          ariaLabel={`${UTILITY_TEXT[d.utility]} căn ${d.unit_code}, ${d.series.length} tháng, so với các căn giống nhà bạn`}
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
              label: 'Mức ở giữa của các căn giống nhà bạn',
              values: d.series.map((s) => s.peer_median),
              tone: 'muted',
              style: 'dashed',
            },
          ]}
        />
      </Panel>

      <section
        aria-labelledby="mu-fee"
        className="rounded-control border border-line bg-surface p-4"
      >
        <h2 id="mu-fee" className="text-base font-semibold">
          Tiền phí của tháng này
        </h2>
        {d.utility === 'elec' ? (
          <p className="mt-1">Điện: số liệu mô phỏng, không tính phí.</p>
        ) : d.fee_due ? (
          <p className="mt-1 flex flex-wrap items-center gap-3">
            <strong className="font-display text-2xl tabular-nums">
              {formatVnd(d.fee_due.amount_vnd)}
            </strong>
            {d.is_provisional && <ProvisionalBadge />}
            <span>hạn đóng {dateOnly(d.fee_due.due_date)}</span>
            <Link className="font-semibold underline underline-offset-4" to="/my-fees">
              Xem thông báo phí
            </Link>
          </p>
        ) : (
          <p className="mt-1 text-muted">Chưa có thông báo phí cho tháng này.</p>
        )}
      </section>
    </div>
  );
}
