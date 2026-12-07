import type { ReactNode } from 'react';
import {
  DASH,
  FILL,
  STROKE,
  SWATCH,
  formatNumber,
  niceScale,
  type ChartTone,
  type LineStyle,
} from './tones';

export interface LineSeries {
  id: string;
  label: string;
  /** One value per label; `null` is a missing period (the line breaks). */
  values: readonly (number | null)[];
  tone?: ChartTone;
  /** Style differs per series so two lines never rely on colour alone. */
  style?: LineStyle;
}

export interface LineBand {
  label: string;
  low: readonly (number | null)[];
  high: readonly (number | null)[];
}

export interface LineForecast {
  /** Drawn one step after the last label. */
  value: number;
  low?: number | null;
  high?: number | null;
  label: string;
}

/** A horizontal reference line, for example the level above which a figure needs a check. */
export interface LineThreshold {
  value: number;
  label: string;
}

export interface LineChartProps {
  /** X axis, oldest first (for example `11/26`). */
  labels: readonly string[];
  series: readonly LineSeries[];
  band?: LineBand;
  forecast?: LineForecast | null;
  /** Dashed reference line with its label; the value range always includes it. */
  threshold?: LineThreshold;
  /** Indexes in `labels` to mark with “!” on the first series. */
  flags?: readonly number[];
  flagLabel?: string;
  /** Unit written after values in the tooltips and axis caption, e.g. `m³`. */
  unit: string;
  /** Names the chart and its message for assistive technology. */
  ariaLabel: string;
  /** Label of the forecast period on the axis, e.g. `12/26`. */
  forecastTick?: string;
}

const W = 720;
const H = 260;
const PAD = { l: 52, r: 18, t: 14, b: 34 };

/** Builds an SVG path that breaks at missing values. */
function pathOf(
  values: readonly (number | null)[],
  x: (i: number) => number,
  y: (v: number) => number,
) {
  let d = '';
  let open = false;
  values.forEach((v, i) => {
    if (v === null) {
      open = false;
      return;
    }
    d += `${open ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
    open = true;
  });
  return d;
}

/**
 * Several lines over time with an optional band, a forecast point and flagged periods.
 * Static SVG (no animation, ui-motion-direction §8); every encoding has a non-colour twin:
 * line style, `!` marker, ◆ forecast, and a legend in text.
 */
export function LineChart({
  labels,
  series,
  band,
  forecast,
  threshold,
  flags = [],
  flagLabel = 'Kỳ bị cảnh báo',
  unit,
  ariaLabel,
  forecastTick,
}: LineChartProps) {
  const steps = labels.length + (forecast ? 1 : 0);
  const all: number[] = [];
  for (const s of series) for (const v of s.values) if (v !== null) all.push(v);
  if (band) for (const v of band.high) if (v !== null) all.push(v);
  if (forecast) all.push(forecast.high ?? forecast.value, forecast.value);
  if (threshold) all.push(threshold.value);
  // A series that goes below zero (a negative loss) gets room under the zero line; otherwise the axis starts at 0.
  const { top, bottom, ticks } = niceScale(Math.max(...all, 0), Math.min(...all, 0));
  const plotW = W - PAD.l - PAD.r;
  const plotH = H - PAD.t - PAD.b;
  const x = (i: number) => PAD.l + (steps <= 1 ? plotW / 2 : (i / (steps - 1)) * plotW);
  const y = (v: number) => PAD.t + plotH - ((v - bottom) / (top - bottom)) * plotH;
  const every = Math.max(1, Math.ceil(steps / 8));
  const tickLabels = [...labels, ...(forecast ? [forecastTick ?? '→'] : [])];

  // The band is drawn run by run so a gap in the data is a gap in the band.
  const bandPaths: string[] = [];
  if (band) {
    let run: number[] = [];
    const flush = () => {
      if (run.length > 1) {
        const up = run.map((i) => `${x(i).toFixed(1)} ${y(band.high[i]!).toFixed(1)}`);
        const down = [...run]
          .reverse()
          .map((i) => `${x(i).toFixed(1)} ${y(band.low[i]!).toFixed(1)}`);
        bandPaths.push(`M${up.join('L')}L${down.join('L')}Z`);
      }
      run = [];
    };
    labels.forEach((_, i) => {
      if (band.low[i] != null && band.high[i] != null) run.push(i);
      else flush();
    });
    flush();
  }

  const first = series[0];
  const legend: { key: string; label: string; swatch: ReactNode }[] = series.map((s) => ({
    key: s.id,
    label: s.label,
    swatch: (
      <svg width="28" height="10" aria-hidden="true">
        <line
          x1="1"
          x2="27"
          y1="5"
          y2="5"
          strokeWidth="2"
          strokeDasharray={DASH[s.style ?? 'solid']}
          className={STROKE[s.tone ?? 'ink']}
        />
      </svg>
    ),
  }));
  if (threshold)
    legend.push({
      key: 'threshold',
      label: threshold.label,
      swatch: (
        <svg width="28" height="10" aria-hidden="true">
          <line
            x1="1"
            x2="27"
            y1="5"
            y2="5"
            strokeWidth="2"
            strokeDasharray="6 4"
            className={STROKE.danger}
          />
        </svg>
      ),
    });
  if (band)
    legend.push({
      key: 'band',
      label: band.label,
      swatch: <span className="inline-block h-2.5 w-7 rounded-sm bg-wash" aria-hidden="true" />,
    });
  if (forecast)
    legend.push({
      key: 'forecast',
      label: forecast.label,
      swatch: <span className="text-accent-strong">◆</span>,
    });
  if (flags.length > 0)
    legend.push({
      key: 'flags',
      label: flagLabel,
      swatch: (
        <span
          className={`inline-flex h-4 w-4 items-center justify-center rounded-full text-xs font-bold text-white ${SWATCH.danger}`}
        >
          !
        </span>
      ),
    });

  return (
    <figure className="space-y-2">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={ariaLabel}
        className="h-auto w-full"
        preserveAspectRatio="xMidYMid meet"
      >
        {ticks.map((t) => (
          <g key={t}>
            <line
              x1={PAD.l}
              x2={W - PAD.r}
              y1={y(t)}
              y2={y(t)}
              strokeWidth={t === 0 && bottom < 0 ? 2 : 1}
              className={t === 0 && bottom < 0 ? 'stroke-line-strong' : 'stroke-line'}
            />
            <text x={PAD.l - 8} y={y(t) + 4} textAnchor="end" className="fill-muted text-[11px]">
              {formatNumber(t)}
            </text>
          </g>
        ))}
        <text x={PAD.l - 8} y={10} textAnchor="end" className="fill-muted text-[11px]">
          {unit}
        </text>
        {tickLabels.map((l, i) =>
          i % every === 0 || i === steps - 1 ? (
            <text
              key={`${l}:${i}`}
              x={x(i)}
              y={H - 12}
              textAnchor="middle"
              className="fill-muted text-[11px]"
            >
              {l}
            </text>
          ) : null,
        )}
        {bandPaths.map((d) => (
          <path key={d} d={d} className="fill-wash" />
        ))}
        {threshold && (
          <g>
            <line
              x1={PAD.l}
              x2={W - PAD.r}
              y1={y(threshold.value)}
              y2={y(threshold.value)}
              strokeWidth="2"
              strokeDasharray="6 4"
              className={STROKE.danger}
            />
            <text
              x={W - PAD.r}
              y={y(threshold.value) - 5}
              textAnchor="end"
              className="fill-danger-text text-[11px] font-semibold"
            >
              {threshold.label}
            </text>
          </g>
        )}
        {series.map((s) => (
          <path
            key={s.id}
            d={pathOf(s.values, x, y)}
            fill="none"
            strokeWidth={s.style === 'solid' || !s.style ? 2.5 : 2}
            strokeDasharray={DASH[s.style ?? 'solid']}
            strokeLinejoin="round"
            className={STROKE[s.tone ?? 'ink']}
          />
        ))}
        {forecast && first && (
          <g>
            {forecast.low != null && forecast.high != null && (
              <line
                x1={x(steps - 1)}
                x2={x(steps - 1)}
                y1={y(forecast.low)}
                y2={y(forecast.high)}
                strokeWidth="2"
                className={STROKE.accent}
              />
            )}
            <rect
              x={x(steps - 1) - 5}
              y={y(forecast.value) - 5}
              width="10"
              height="10"
              transform={`rotate(45 ${x(steps - 1)} ${y(forecast.value)})`}
              className={FILL.accent}
            >
              <title>{`${forecast.label}: ${formatNumber(forecast.value)} ${unit}`}</title>
            </rect>
          </g>
        )}
        {first &&
          first.values.map((v, i) =>
            v === null ? null : (
              <circle key={i} cx={x(i)} cy={y(v)} r="7" fill="transparent">
                <title>{`${labels[i]}: ${formatNumber(v)} ${unit}`}</title>
              </circle>
            ),
          )}
        {first &&
          flags.map((i) => {
            const v = first.values[i];
            if (v == null) return null;
            return (
              <g key={`flag-${i}`}>
                <circle cx={x(i)} cy={y(v)} r="8" className={FILL.danger} />
                <text
                  x={x(i)}
                  y={y(v) + 4}
                  textAnchor="middle"
                  className="fill-white text-[12px] font-bold"
                >
                  !
                </text>
              </g>
            );
          })}
      </svg>
      <figcaption>
        <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
          {legend.map((item) => (
            <li key={item.key} className="inline-flex items-center gap-2">
              {item.swatch}
              <span>{item.label}</span>
            </li>
          ))}
        </ul>
      </figcaption>
    </figure>
  );
}
