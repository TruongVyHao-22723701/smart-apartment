import type { KeyboardEvent } from 'react';

export type HeatBand = 'low' | 'normal' | 'high' | 'flag' | 'missing';

export interface HeatCell {
  id: string;
  /** Index into `rowLabels` (0 = first row drawn, the top one). */
  row: number;
  /** Index into `colLabels`. */
  col: number;
  /** Plain name of the cell, e.g. a unit code. Read aloud with the value. */
  label: string;
  /** Value shown inside the cell; `null` when missing. */
  text: string | null;
  band: HeatBand;
}

export interface HeatmapGridProps {
  cells: readonly HeatCell[];
  rowLabels: readonly string[];
  colLabels: readonly string[];
  onSelect?: (id: string) => void;
  ariaLabel: string;
  /** Read after the value by assistive technology, e.g. `lần` (“1,71 lần”). */
  valueUnit?: string;
}

/** Colour, glyph and words for each band: the glyph and the words are what carry the meaning. */
export const BAND: Record<HeatBand, { glyph: string; word: string; rect: string; text: string }> = {
  low: {
    glyph: '▼',
    word: 'thấp',
    rect: 'fill-success-soft stroke-success',
    text: 'fill-success-text',
  },
  normal: { glyph: '', word: 'bình thường', rect: 'fill-wash stroke-line', text: 'fill-ink' },
  high: {
    glyph: '▲',
    word: 'cao',
    rect: 'fill-warning-soft stroke-warning',
    text: 'fill-warning-text',
  },
  flag: { glyph: '⚑', word: 'cảnh báo', rect: 'fill-danger stroke-danger', text: 'fill-white' },
  missing: {
    glyph: '✕',
    word: 'thiếu số liệu',
    rect: 'fill-surface stroke-line-strong',
    text: 'fill-muted',
  },
};

const CW = 74;
const CH = 34;
const GAP = 4;
const LABEL_W = 44;
const HEAD_H = 20;

/** A grid of clickable cells (floor × stack). SVG, keyboard operable, never colour alone. */
export function HeatmapGrid({
  cells,
  rowLabels,
  colLabels,
  onSelect,
  ariaLabel,
  valueUnit,
}: HeatmapGridProps) {
  const width = LABEL_W + colLabels.length * (CW + GAP);
  const height = HEAD_H + rowLabels.length * (CH + GAP);
  const onKey = (e: KeyboardEvent<SVGGElement>, id: string) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelect?.(id);
    }
  };
  return (
    <div className="overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="group"
        aria-label={ariaLabel}
        className="h-auto w-full min-w-[26rem]"
      >
        {colLabels.map((c, i) => (
          <text
            key={c}
            x={LABEL_W + i * (CW + GAP) + CW / 2}
            y={13}
            textAnchor="middle"
            className="fill-muted text-[11px]"
          >
            {c}
          </text>
        ))}
        {rowLabels.map((r, i) => (
          <text
            key={r}
            x={LABEL_W - 8}
            y={HEAD_H + i * (CH + GAP) + CH / 2 + 4}
            textAnchor="end"
            className="fill-muted text-[11px]"
          >
            {r}
          </text>
        ))}
        {cells.map((cell) => {
          const b = BAND[cell.band];
          const cx = LABEL_W + cell.col * (CW + GAP);
          const cy = HEAD_H + cell.row * (CH + GAP);
          const spoken = `${cell.label}: ${cell.text == null ? 'thiếu số liệu' : `${cell.text}${valueUnit ? ` ${valueUnit}` : ''}`}, ${b.word}`;
          return (
            <g
              key={cell.id}
              role="button"
              tabIndex={0}
              aria-label={spoken}
              className="group cursor-pointer outline-none"
              onClick={() => onSelect?.(cell.id)}
              onKeyDown={(e) => onKey(e, cell.id)}
            >
              <rect
                x={cx}
                y={cy}
                width={CW}
                height={CH}
                rx="4"
                strokeWidth="1"
                className={`${b.rect} group-hover:stroke-ink group-focus-visible:stroke-ink group-focus-visible:stroke-[3]`}
              />
              <text
                x={cx + CW / 2}
                y={cy + 14}
                textAnchor="middle"
                className={`${b.text} text-[10px]`}
              >
                {cell.label}
              </text>
              <text
                x={cx + CW / 2}
                y={cy + 28}
                textAnchor="middle"
                className={`${b.text} text-[12px] font-semibold`}
              >
                {`${b.glyph} ${cell.text ?? ''}`.trim()}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/** What each cell state means, in words (the thresholds are the ones the API uses for the colour bands). */
const LEGEND: Record<HeatBand, string> = {
  low: 'thấp: dưới 0,7 lần mốc so sánh',
  normal: 'bình thường: từ 0,7 đến 1,3 lần',
  high: 'cao: trên 1,3 lần',
  flag: 'có cảnh báo của hệ thống',
  missing: 'thiếu số liệu',
};

/** The legend as text with glyphs; render it next to the grid. */
export function HeatmapLegend({
  note = 'Số trong ô: căn dùng gấp bao nhiêu lần mốc so sánh.',
}: {
  note?: string;
}) {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted" aria-label="Chú giải bản đồ">
      {(['low', 'normal', 'high', 'flag', 'missing'] as const).map((k) => (
        <li key={k} className="inline-flex items-center gap-2">
          <span aria-hidden="true" className="w-4 text-center font-semibold text-ink">
            {BAND[k].glyph || '·'}
          </span>
          {LEGEND[k]}
        </li>
      ))}
      <li className="text-muted">{note}</li>
    </ul>
  );
}
