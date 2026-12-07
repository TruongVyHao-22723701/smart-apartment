import { useEffect, useMemo, useState, type ReactNode, type RefObject } from 'react';
import { createSessionApi } from '../auth/session-api';
import { StatusBadge } from '../../ui';
import { UTILITY_TEXT } from './format';
import { EXPLAIN_LABELS, PROVISIONAL_SENTENCE, SIM_SENTENCE, type Explain } from './help';
import type { Utility } from './types';

export type Api = ReturnType<typeof createSessionApi>;

export function useApi(): Api {
  return useMemo(() => createSessionApi(() => window.location.assign('/login')), []);
}

/** Every analytics screen shows this: the figures come from the synthetic data set (D-116). */
export function SimBadge() {
  return <StatusBadge tone="neutral">Dữ liệu giả lập</StatusBadge>;
}

export function ProvisionalBadge() {
  return <StatusBadge tone="warning">Tạm tính</StatusBadge>;
}

/** The two badges of a screen, each with the sentence that says what it means. */
export function DataNotice({ provisional = false }: { provisional?: boolean }) {
  return (
    <div className="space-y-1 text-sm text-muted">
      <p className="flex flex-wrap items-center gap-2">
        <SimBadge />
        <span>{SIM_SENTENCE}</span>
      </p>
      {provisional && (
        <p className="flex flex-wrap items-center gap-2">
          <ProvisionalBadge />
          <span>{PROVISIONAL_SENTENCE}</span>
        </p>
      )}
    </div>
  );
}

/** “Số liệu này là gì?”: the five answers, closed by default so the page stays calm, one click to read. */
export function Explainer({
  explain,
  label = 'Số liệu này là gì?',
}: {
  explain: Explain;
  label?: string;
}) {
  return (
    <details data-explain className="mt-3 text-sm">
      <summary className="inline-flex min-h-12 cursor-pointer items-center font-semibold underline-offset-4 hover:underline">
        {label}
      </summary>
      <dl className="mt-1 space-y-2 border-l-2 border-line pl-3">
        {EXPLAIN_LABELS.map(([key, title]) => (
          <div key={key}>
            <dt className="font-semibold">{title}</dt>
            <dd className="text-muted">{explain[key]}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

/** Opens or closes every “Số liệu này là gì?” under `root`, for the presenter who wants all answers at once. */
export function ExplainAllToggle({ root }: { root: RefObject<HTMLElement | null> }) {
  const [open, setOpen] = useState(false);
  return (
    <button
      type="button"
      aria-pressed={open}
      className="min-h-12 rounded-control border border-line-strong px-4 font-semibold hover:bg-wash"
      onClick={() => {
        const next = !open;
        root.current
          ?.querySelectorAll<HTMLDetailsElement>('details[data-explain]')
          .forEach((el) => (el.open = next));
        setOpen(next);
      }}
    >
      {open ? 'Đóng mọi phần giải thích' : 'Mở mọi phần giải thích'}
    </button>
  );
}

export interface Compare {
  arrow: string;
  text: string;
}

/**
 * A figure card: plain title, the big number with its unit, one comparison sentence, and the five answers.
 * `children` takes a small chart or the extra lines of a card.
 */
export function StatCard({
  title,
  value,
  unit,
  compare,
  note,
  explain,
  href,
  children,
}: {
  title: string;
  value: string;
  unit?: string;
  compare?: Compare[];
  note?: ReactNode;
  explain: Explain;
  href?: string;
  children?: ReactNode;
}) {
  const heading = href ? (
    <a href={href} className="underline-offset-4 hover:underline">
      {title}
    </a>
  ) : (
    title
  );
  return (
    <li className="flex flex-col rounded-control border border-line bg-surface p-4">
      <h3 className="text-base font-semibold">{heading}</h3>
      <p className="mt-1 font-display text-3xl font-semibold tabular-nums">
        {value}
        {unit && value !== '—' && (
          <span className="ml-1 text-lg font-medium text-muted">{unit}</span>
        )}
      </p>
      {compare?.map((c) => (
        <p key={c.text} className="mt-1 text-sm">
          <span aria-hidden="true">{c.arrow}</span> {c.text}
        </p>
      ))}
      {note && <div className="mt-1 text-sm text-muted">{note}</div>}
      {children}
      <Explainer explain={explain} />
    </li>
  );
}

/** A titled section of the page: the question it answers, the chart, one generated reading, the five answers. */
export function Panel({
  id,
  title,
  lead,
  reading,
  explain,
  children,
}: {
  id: string;
  title: string;
  lead?: string;
  reading?: ReactNode;
  explain: Explain;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-4 space-y-3">
      <h2 id={`${id}-h`} className="text-2xl">
        {title}
      </h2>
      {lead && <p className="text-muted">{lead}</p>}
      {children}
      {reading && <p className="rounded-control bg-wash p-3">{reading}</p>}
      <Explainer explain={explain} />
    </section>
  );
}

export function useBuildings(api: Api, enabled: boolean) {
  const [buildings, setBuildings] = useState<{ id: string; name: string }[]>([]);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    const abort = new AbortController();
    api.client
      .GET('/buildings', { signal: abort.signal })
      .then(({ data }) => {
        if (!abort.signal.aborted)
          setBuildings((data?.items ?? []).map((b) => ({ id: b.id, name: b.name })));
      })
      .catch(() => !abort.signal.aborted && setFailed(true));
    return () => abort.abort();
  }, [api, enabled]);
  return { buildings, failed };
}

export function UtilityToggle({
  value,
  onChange,
  label = 'Loại số liệu',
}: {
  value: Utility;
  onChange: (u: Utility) => void;
  label?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex overflow-hidden rounded-control border border-line-strong"
    >
      {(['water', 'elec'] as const).map((u) => (
        <button
          key={u}
          type="button"
          aria-pressed={value === u}
          onClick={() => onChange(u)}
          className={`min-h-12 px-5 text-base font-semibold ${
            value === u ? 'bg-ink text-canvas' : 'bg-surface text-ink hover:bg-wash'
          }`}
        >
          {value === u ? '✓ ' : ''}
          {UTILITY_TEXT[u]}
        </button>
      ))}
    </div>
  );
}

export function ElecNote() {
  return (
    <p className="text-sm text-muted">
      Điện: số liệu mô phỏng, chỉ để phân tích xu hướng, không dùng để tính phí.
    </p>
  );
}
