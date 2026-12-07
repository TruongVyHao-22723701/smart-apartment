import { FILL, STROKE, type ChartTone } from './tones';

export interface SparklineProps {
  /** Oldest first. `null` is a missing period: the line breaks there. */
  values: readonly (number | null)[];
  /** What the numbers are, read by assistive technology: the chart has no visible text. */
  label: string;
  /** Tone of the last point (the current period). */
  tone?: ChartTone;
  width?: number;
  height?: number;
}

/** A tiny trend line with the current period marked. Static: no animation (motion direction §8). */
export function Sparkline({
  values,
  label,
  tone = 'ink',
  width = 96,
  height = 28,
}: SparklineProps) {
  const pts = values
    .map((v, i) => [i, v] as const)
    .filter((p): p is readonly [number, number] => p[1] !== null);
  if (pts.length < 2) return <span className="text-muted">—</span>;
  const lo = Math.min(...pts.map((p) => p[1]));
  const hi = Math.max(...pts.map((p) => p[1]));
  const span = hi - lo || 1;
  const x = (i: number) => (i / Math.max(1, values.length - 1)) * (width - 6) + 3;
  const y = (v: number) => height - 4 - ((v - lo) / span) * (height - 8);
  const last = pts[pts.length - 1]!;
  // A missing period breaks the line instead of being drawn as zero.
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
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={label}
      className="inline-block align-middle"
    >
      <path d={d} fill="none" strokeWidth="1.5" className={STROKE.muted} />
      <circle cx={x(last[0])} cy={y(last[1])} r="3" className={FILL[tone]} />
    </svg>
  );
}
