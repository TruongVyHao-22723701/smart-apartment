import { useEffect, useRef, useState } from 'react';
import { SelectField } from '../../ui';
import type { createSessionApi } from '../auth/session-api';
import { CATEGORY_LABEL, type CategoryPreview } from './labels';

type Api = ReturnType<typeof createSessionApi>;

const MIN_CHARS = 10;
const DEBOUNCE_MS = 600;
const label = (c: string) => CATEGORY_LABEL[c] ?? c;
const pct = (n: number) => `${Math.round(n * 100)}%`;

/**
 * P1-2: while the resident types, the system guesses the incident category (e5 + LR, local, nothing stored).
 * F1 (flagship): the words that drove the guess and how many open reports of that group the building has had in
 * the last hours (count only), both computed from numbers, no language model.
 * The guess is advice: the resident can change it, and an unavailable model, a stopped AI or any error simply
 * hides the box, so sending a report never depends on it.
 */
export function CategoryPredictor({
  api,
  text,
  value,
  onChange,
}: {
  api: Api;
  text: string;
  /** Category that will be sent ('' = none). */
  value: string;
  onChange: (category: string) => void;
}) {
  const [preview, setPreview] = useState<CategoryPreview | null>(null);
  const [loading, setLoading] = useState(false);
  /** True once the resident picked a category themselves: a later guess never overwrites it. */
  const touched = useRef(false);
  const lastGuess = useRef('');
  const trimmed = text.trim();
  const enough = trimmed.length >= MIN_CHARS;

  useEffect(() => {
    if (!enough) {
      setPreview(null);
      setLoading(false);
      return;
    }
    const abort = new AbortController();
    setLoading(true);
    const timer = setTimeout(() => {
      api.client
        .POST('/ai/ticket-category-preview', { body: { text: trimmed }, signal: abort.signal })
        .then(({ data }) => {
          if (abort.signal.aborted) return;
          setPreview(data?.available ? data : null);
        })
        .catch(() => {
          if (!abort.signal.aborted) setPreview(null);
        })
        .finally(() => {
          if (!abort.signal.aborted) setLoading(false);
        });
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [api, trimmed, enough]);

  const guess = preview?.category ?? '';
  useEffect(() => {
    // Follow the guess only while the resident has not chosen: clearing the box resets that.
    if (touched.current || !guess) return;
    if (value === '' || value === lastGuess.current) {
      lastGuess.current = guess;
      onChange(guess);
    }
  }, [guess, value, onChange]);

  if (!enough || (!preview && !loading)) return null;
  const names = new Set<string>([
    ...(preview?.alternatives.map((a) => a.category) ?? []),
    ...Object.keys(CATEGORY_LABEL),
  ]);
  return (
    <div className="space-y-2 rounded-control border border-line bg-canvas p-3 text-sm">
      <p role="status" aria-live="polite" className="font-medium">
        {loading && !preview
          ? 'Đang đoán nhóm sự cố…'
          : guess
            ? `Hệ thống đoán: ${label(guess)} (${pct(preview?.confidence ?? 0)})`
            : 'Hệ thống chưa đủ chắc để đoán nhóm. Bạn có thể tự chọn.'}
      </p>
      {guess && preview && preview.reasons.length > 0 && (
        <p className="text-muted">
          Vì nội dung có: {preview.reasons.map((r) => `“${r}”`).join(', ')}
        </p>
      )}
      {guess && preview && (preview.similar_recent ?? 0) > 0 && (
        <p className="rounded-control bg-warning-soft px-2 py-1 text-warning-text">
          Có {preview.similar_recent} phản ánh cùng nhóm ở tòa của bạn trong{' '}
          {preview.similar_window_hours} giờ qua: Ban quản lý có thể đã biết sự cố này, bạn vẫn gửi
          được.
        </p>
      )}
      <SelectField
        label="Nhóm sự cố (có thể đổi)"
        value={value}
        onChange={(e) => {
          touched.current = true;
          onChange(e.target.value);
        }}
      >
        <option value="">Để Hành chính xác định</option>
        {[...names].map((c) => (
          <option key={c} value={c}>
            {label(c)}
            {c === guess ? ' (hệ thống đoán)' : ''}
          </option>
        ))}
      </SelectField>
    </div>
  );
}
