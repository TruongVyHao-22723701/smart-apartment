import { useId, type InputHTMLAttributes } from 'react';
import { TextField } from './controls';

/** Tap target at least 44 px (WCAG 2.5.8), colours from tokens, no motion beyond a colour change. */
const chipClass = (on: boolean) =>
  `min-h-11 rounded-control border px-3 py-1 text-base transition-colors duration-100 ${
    on
      ? 'border-accent-strong bg-accent-soft font-semibold text-accent-strong'
      : 'border-line-strong bg-surface text-ink hover:border-ink'
  }`;

export function Chip({
  selected,
  onClick,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <button type="button" aria-pressed={selected} className={chipClass(selected)} onClick={onClick}>
      {children}
    </button>
  );
}

/** The distinct, non-empty values of `values`, most recent first, at most `limit`. */
export function recent(values: ReadonlyArray<string | null | undefined>, limit = 5): string[] {
  const seen = new Set<string>();
  for (const v of values) {
    const t = v?.trim();
    if (t) seen.add(t);
    if (seen.size >= limit) break;
  }
  return [...seen];
}

/**
 * A text field with saved values to pick from: tap a chip to fill it (tap again to clear), or type
 * and let the browser complete from the same list. The field stays free text, so a new value is
 * still allowed; the chips only save typing.
 */
export function SuggestField({
  label,
  value,
  onValueChange,
  suggestions,
  suggestionsLabel,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'list'> & {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  suggestions: string[];
  /** Heading of the chip row, e.g. "Xe đã đăng ký". */
  suggestionsLabel?: string;
  hint?: string;
  error?: string;
}) {
  const listId = useId();
  return (
    <div className="space-y-2">
      <TextField
        {...props}
        label={label}
        value={value}
        list={suggestions.length > 0 ? listId : undefined}
        onChange={(e) => onValueChange(e.target.value)}
      />
      {suggestions.length > 0 && (
        <>
          <datalist id={listId}>
            {suggestions.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
          <div
            role="group"
            aria-label={`${suggestionsLabel ?? 'Đã dùng trước đây'} (${label})`}
            className="flex flex-wrap items-center gap-2"
          >
            <span className="text-muted">{suggestionsLabel ?? 'Đã dùng trước đây'}:</span>
            {suggestions.map((s) => (
              <Chip
                key={s}
                selected={value.trim() === s}
                onClick={() => onValueChange(value.trim() === s ? '' : s)}
              >
                {s}
              </Chip>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Several ready-made choices (any number, or none) for a free-text list. The caller joins them with
 * `joinChoices` and keeps one optional text field for what the choices do not cover.
 */
export function ChipGroup({
  legend,
  options,
  value,
  onChange,
}: {
  legend: string;
  options: readonly string[];
  value: readonly string[];
  onChange: (next: string[]) => void;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 block font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => {
          const on = value.includes(o);
          return (
            <Chip
              key={o}
              selected={on}
              onClick={() => onChange(on ? value.filter((v) => v !== o) : [...value, o])}
            >
              {o}
            </Chip>
          );
        })}
      </div>
    </fieldset>
  );
}

/** `chips` then the free text, as one line: "Đồ nội thất, Thùng carton; tủ lạnh 2 cánh". */
export function joinChoices(chips: readonly string[], extra: string): string {
  const head = chips.join(', ');
  const tail = extra.trim();
  return head && tail ? `${head}; ${tail}` : head || tail;
}

/**
 * A whole number with minus and plus buttons and optional quick values. Empty means "not given":
 * plus starts at `min`, minus at `min` clears it. The input is still typable.
 */
export function QuantityField({
  label,
  value,
  onValueChange,
  min = 1,
  max = 100,
  presets = [],
  hint,
}: {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  min?: number;
  max?: number;
  presets?: readonly number[];
  hint?: string;
}) {
  const id = useId();
  const n = value.trim() === '' ? null : Number(value);
  const step = (delta: 1 | -1) => {
    if (n === null || Number.isNaN(n)) return onValueChange(delta > 0 ? String(min) : '');
    const next = n + delta;
    onValueChange(next < min ? '' : String(Math.min(next, max)));
  };
  const button = 'min-h-12 min-w-12 rounded-control border border-line-strong bg-surface text-xl';
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block font-medium">
        {label}
      </label>
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-label={`Giảm: ${label}`}
          className={`${button} hover:border-ink disabled:cursor-not-allowed disabled:opacity-60`}
          disabled={n === null || Number.isNaN(n)}
          onClick={() => step(-1)}
        >
          −
        </button>
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          value={value}
          aria-describedby={hint ? `${id}-hint` : undefined}
          onChange={(e) => onValueChange(e.target.value)}
          className="min-h-12 w-24 rounded-control border border-line-strong bg-surface px-3 py-2 text-center text-base text-ink hover:border-ink"
        />
        <button
          type="button"
          aria-label={`Tăng: ${label}`}
          className={`${button} hover:border-ink disabled:cursor-not-allowed disabled:opacity-60`}
          disabled={n !== null && n >= max}
          onClick={() => step(1)}
        >
          +
        </button>
      </div>
      {presets.length > 0 && (
        <div role="group" aria-label={`Chọn nhanh (${label})`} className="flex flex-wrap gap-2">
          {presets.map((p) => (
            <Chip
              key={p}
              selected={n === p}
              onClick={() => onValueChange(n === p ? '' : String(p))}
            >
              {String(p)}
            </Chip>
          ))}
        </div>
      )}
      {hint && (
        <p id={`${id}-hint`} className="text-muted">
          {hint}
        </p>
      )}
    </div>
  );
}
