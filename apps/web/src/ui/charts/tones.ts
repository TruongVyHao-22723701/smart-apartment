/**
 * Chart colours come from the design tokens (`tokens.css`) through literal Tailwind classes, so the
 * scanner sees them. Colour never carries meaning alone: every chart pairs it with a glyph or text.
 */
export type ChartTone = 'ink' | 'muted' | 'accent' | 'danger' | 'success' | 'warning' | 'info';

export const STROKE: Record<ChartTone, string> = {
  ink: 'stroke-ink',
  muted: 'stroke-muted',
  accent: 'stroke-accent',
  danger: 'stroke-danger',
  success: 'stroke-success',
  warning: 'stroke-warning',
  info: 'stroke-info',
};

export const FILL: Record<ChartTone, string> = {
  ink: 'fill-ink',
  muted: 'fill-muted',
  accent: 'fill-accent',
  danger: 'fill-danger',
  success: 'fill-success',
  warning: 'fill-warning',
  info: 'fill-info',
};

export const SWATCH: Record<ChartTone, string> = {
  ink: 'bg-ink',
  muted: 'bg-muted',
  accent: 'bg-accent',
  danger: 'bg-danger',
  success: 'bg-success',
  warning: 'bg-warning',
  info: 'bg-info',
};

export type LineStyle = 'solid' | 'dashed' | 'dotted';
export const DASH: Record<LineStyle, string | undefined> = {
  solid: undefined,
  dashed: '7 4',
  dotted: '2 4',
};

const vn = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
export const formatNumber = (value: number): string => vn.format(value);

/** A round upper bound for an axis, so ticks land on readable numbers. */
export function niceMax(max: number): number {
  if (!Number.isFinite(max) || max <= 0) return 1;
  const exp = 10 ** Math.floor(Math.log10(max));
  const f = max / exp;
  const step = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return step * exp;
}

export function axisTicks(max: number, count = 4): number[] {
  return Array.from({ length: count + 1 }, (_, i) => (max / count) * i);
}
