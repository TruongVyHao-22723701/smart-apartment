import { FILL, SWATCH, formatNumber, type ChartTone } from './tones';

export interface StackSegment {
  id: string;
  label: string;
  value: number;
  tone: ChartTone;
}

export interface StackBar {
  label: string;
  segments: readonly StackSegment[];
}

export interface StackedBarProps {
  bars: readonly StackBar[];
  /** `horizontal`: one bar per row (a single bar for a KPI). `vertical`: one column per bar (per period). */
  orientation?: 'horizontal' | 'vertical';
  /** Unit written after numbers in the table under the chart. */
  unit: string;
  ariaLabel: string;
  /** Format a value in the text list; defaults to a vi-VN number. */
  format?: (value: number) => string;
  /** When set, the value table under the chart starts closed behind this summary text (it repeats the chart). */
  collapseTable?: string;
}

const total = (b: StackBar) => b.segments.reduce((s, x) => s + x.value, 0);

/**
 * Stacked bars. The figures are repeated as text under the chart, so reading them never depends on
 * colour or on seeing the bar. Static SVG.
 */
export function StackedBar({
  bars,
  orientation = 'horizontal',
  unit,
  ariaLabel,
  format = formatNumber,
  collapseTable,
}: StackedBarProps) {
  const max = Math.max(...bars.map(total), 1);
  const legend = new Map<string, StackSegment>();
  for (const b of bars) for (const s of b.segments) if (!legend.has(s.id)) legend.set(s.id, s);

  const horizontal = orientation === 'horizontal';
  const W = 520;
  const rowH = 22;
  const H = horizontal ? bars.length * (rowH + 8) + 4 : 190;
  const labelW = horizontal ? 70 : 0;
  const colW = horizontal ? 0 : Math.min(40, (W - 20) / Math.max(1, bars.length) - 6);

  const valueTable = (
    <table className="w-full text-sm">
      <caption className="sr-only">{ariaLabel}</caption>
      <thead className="sr-only">
        <tr>
          <th scope="col">Nhóm</th>
          {[...legend.values()].map((s) => (
            <th key={s.id} scope="col">
              {s.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {bars.map((bar, i) => (
          <tr key={`${bar.label}:${i}`} className="border-t border-line">
            <th scope="row" className="py-1 pr-3 text-left font-medium">
              {bar.label}
            </th>
            {[...legend.values()].map((l) => {
              const seg = bar.segments.find((s) => s.id === l.id);
              return (
                <td key={l.id} className="py-1 pr-3 text-right tabular-nums">
                  {seg ? `${format(seg.value)} ${unit}` : '—'}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );

  return (
    <figure className="space-y-2">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={ariaLabel}
        className="h-auto w-full"
        preserveAspectRatio="xMidYMid meet"
      >
        {bars.map((bar, bi) => {
          let acc = 0;
          return (
            <g key={`${bar.label}:${bi}`}>
              {horizontal ? (
                <text x={0} y={bi * (rowH + 8) + rowH / 2 + 4} className="fill-muted text-[11px]">
                  {bar.label}
                </text>
              ) : (
                <text
                  x={10 + bi * ((W - 20) / bars.length) + (W - 20) / bars.length / 2}
                  y={H - 4}
                  textAnchor="middle"
                  className="fill-muted text-[10px]"
                >
                  {bar.label}
                </text>
              )}
              {bar.segments.map((s) => {
                if (s.value <= 0) return null;
                const share = s.value / max;
                const start = acc / max;
                acc += s.value;
                if (horizontal) {
                  const x = labelW + start * (W - labelW - 4);
                  const w = share * (W - labelW - 4);
                  const y = bi * (rowH + 8);
                  return (
                    <rect
                      key={s.id}
                      x={x}
                      y={y}
                      width={w}
                      height={rowH}
                      className={FILL[s.tone]}
                      stroke="white"
                      strokeWidth="1"
                    >
                      <title>{`${s.label}: ${format(s.value)} ${unit}`}</title>
                    </rect>
                  );
                }
                const plotH = H - 24;
                const cx = 10 + bi * ((W - 20) / bars.length) + ((W - 20) / bars.length - colW) / 2;
                const h = share * plotH;
                const y = plotH - start * plotH - h;
                return (
                  <rect
                    key={s.id}
                    x={cx}
                    y={y}
                    width={colW}
                    height={h}
                    className={FILL[s.tone]}
                    stroke="white"
                    strokeWidth="1"
                  >
                    <title>{`${bar.label} · ${s.label}: ${format(s.value)} ${unit}`}</title>
                  </rect>
                );
              })}
            </g>
          );
        })}
      </svg>
      <figcaption className="space-y-2">
        <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
          {[...legend.values()].map((s) => (
            <li key={s.id} className="inline-flex items-center gap-2">
              <span
                aria-hidden="true"
                className={`inline-block h-3 w-3 rounded-sm ${SWATCH[s.tone]}`}
              />
              {s.label}
            </li>
          ))}
        </ul>
        {collapseTable ? (
          <details className="text-sm">
            <summary className="inline-flex min-h-12 cursor-pointer items-center font-semibold">
              {collapseTable}
            </summary>
            {valueTable}
          </details>
        ) : (
          valueTable
        )}
      </figcaption>
    </figure>
  );
}
