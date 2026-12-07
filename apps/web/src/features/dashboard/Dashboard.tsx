import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import type { ShellRole } from '../../app/roles';
import { problemOf } from '../../app/problems';
import { DataRegion, type DataState } from '../../ui';
import { DASHBOARDS, type Bar, type Chart, type Client, type Tile } from './data';

/** One figure or chart loads on its own: a refused or failed one never blanks the rest. */
function useLoad<T>(
  client: Client,
  load: (client: Client, signal: AbortSignal) => Promise<T>,
): { value: T | undefined; state: DataState } {
  const [value, setValue] = useState<T>();
  const [state, setState] = useState<DataState>({ kind: 'loading' });
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    setState({ kind: 'loading' });
    load(client, abort.signal)
      .then((result) => {
        if (abort.signal.aborted) return;
        setValue(() => result);
        setState({ kind: 'ready' });
      })
      .catch((error: unknown) => {
        if (abort.signal.aborted) return;
        const p = problemOf(error, 'GET');
        setState({
          kind: 'error',
          message: p.message,
          requestId: p.requestId,
          onRetry: () => setRevision((n) => n + 1),
        });
      });
    return () => abort.abort();
  }, [client, load, revision]);
  return { value, state };
}

const TONE = {
  warning: 'border-l-warning text-warning-text',
  danger: 'border-l-danger text-danger-text',
  none: 'border-l-line-strong text-ink',
};

function StatTile({ client, tile }: { client: Client; tile: Tile }) {
  const { value, state } = useLoad(client, tile.load);
  const frame = (tone: string, body: ReactNode) => (
    <div className={`h-full rounded-control border border-l-4 border-line bg-surface p-4 ${tone}`}>
      {body}
    </div>
  );
  if (state.kind !== 'ready' || !value)
    return frame(
      TONE.none,
      <>
        <p className="mb-2 text-sm text-muted">{tile.label}</p>
        <DataRegion state={state} />
      </>,
    );
  const content = frame(
    TONE[value.tone ?? 'none'],
    <>
      <p className="text-sm text-muted">{tile.label}</p>
      <p className="mt-1 break-words text-3xl font-semibold tabular-nums">{value.value}</p>
      {/* Words, not colour alone, say that something needs attention. */}
      {value.tone && (
        <p className="text-sm font-semibold">
          {value.tone === 'danger' ? 'Cần xử lý ngay' : 'Cần chú ý'}
        </p>
      )}
      {value.hint && <p className="text-sm text-muted">{value.hint}</p>}
    </>,
  );
  return tile.to ? (
    <Link
      to={tile.to}
      className="block h-full no-underline transition-shadow duration-100 hover:shadow-md"
    >
      {content}
    </Link>
  ) : (
    content
  );
}

/** Horizontal bars, one hue, every value written out, so the list is also the table view. */
function BarList({ title, bars }: { title: string; bars: Bar[] }) {
  const max = Math.max(...bars.map((b) => b.value), 1);
  return (
    <ul aria-label={title} className="space-y-3">
      {bars.map((b) => (
        <li key={b.label}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span>{b.label}</span>
            <span className="font-semibold tabular-nums">{b.text}</span>
          </div>
          <div aria-hidden="true" className="mt-1 h-3 bg-wash">
            <div
              className="h-full rounded-r-[4px] bg-accent"
              style={{ width: `${(b.value / max) * 100}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

function ChartCard({ client, chart }: { client: Client; chart: Chart }) {
  const { value, state } = useLoad(client, chart.load);
  return (
    <section
      aria-label={chart.title}
      className="space-y-3 rounded-control border border-line bg-surface p-4"
    >
      <h3 className="font-display text-xl font-semibold">{chart.title}</h3>
      <DataRegion
        state={
          state.kind === 'ready' && !value?.length ? { kind: 'empty', message: chart.empty } : state
        }
      >
        {value && <BarList title={chart.title} bars={value} />}
      </DataRegion>
      {chart.to && (
        <Link
          to={chart.to}
          className="inline-block min-h-12 py-3 text-accent-strong underline underline-offset-4"
        >
          Xem chi tiết
        </Link>
      )}
    </section>
  );
}

/** Remount with `key={role}` so a role switch never shows the previous role's figures. */
export function Dashboard({ client, role }: { client: Client; role: ShellRole['code'] }) {
  const { tiles, charts, overview } = DASHBOARDS[role];
  return (
    <section aria-labelledby="overview-h" className="space-y-4">
      <h2 id="overview-h" className="text-2xl">
        Tổng quan
      </h2>
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {tiles.map((tile) => (
          <li key={tile.label}>
            <StatTile client={client} tile={tile} />
          </li>
        ))}
      </ul>
      {overview && (
        <p className="rounded-control border border-line bg-surface p-4">
          Biểu đồ và xu hướng của tòa nhà nằm ở một nơi:{' '}
          <Link
            to="/analytics"
            className="inline-block min-h-12 py-3 font-semibold text-accent-strong underline underline-offset-4"
          >
            Xem Tổng quan vận hành →
          </Link>
        </p>
      )}
      {charts.length > 0 && (
        <div className="grid gap-3 lg:grid-cols-2">
          {charts.map((chart) => (
            <ChartCard key={chart.title} client={client} chart={chart} />
          ))}
        </div>
      )}
    </section>
  );
}
