import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { Link } from 'react-router';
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

/**
 * “Số liệu này là gì?”: the five answers, closed by default so the page stays calm, one click to read.
 * `extra` adds lines that did not fit under the figure (a second comparison, for example).
 */
export function Explainer({
  explain,
  label = 'Số liệu này là gì?',
  extra,
}: {
  explain: Explain;
  label?: string;
  extra?: readonly string[];
}) {
  return (
    <details data-explain className="mt-1 text-sm">
      <summary className="inline-flex min-h-12 cursor-pointer items-center font-medium text-muted underline-offset-4 hover:text-ink hover:underline">
        {label}
      </summary>
      <dl className="mt-1 space-y-1.5 border-l-2 border-line pl-3">
        {EXPLAIN_LABELS.map(([key, title]) => (
          <div key={key}>
            <dt className="font-semibold">{title}</dt>
            <dd className="text-muted">{explain[key]}</dd>
          </div>
        ))}
        {extra && extra.length > 0 && (
          <div>
            <dt className="font-semibold">So sánh thêm</dt>
            {extra.map((t) => (
              <dd key={t} className="text-muted">
                {t}
              </dd>
            ))}
          </div>
        )}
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
  /** What the change means for the building: `bad` and `good` take the warning and the good colour, never alone (the text says it too). */
  meaning?: 'good' | 'bad';
}

/** Gives a comparison its meaning: `upIs` says whether a rise is good (collection rate) or bad (debt, overdue tickets). */
export function judge(line: { arrow: string; text: string }, upIs: 'good' | 'bad'): Compare {
  if (line.arrow === '▲') return { ...line, meaning: upIs };
  if (line.arrow === '▼') return { ...line, meaning: upIs === 'good' ? 'bad' : 'good' };
  return line;
}

const TONE_CLASS = { good: 'text-success-text', bad: 'text-danger-text' } as const;

/** Card size: the four main figures are large, the others smaller (UX-11). */
export type CardSize = 'main' | 'minor';

/**
 * A figure card: plain title, the big number with its small unit, one comparison sentence, and the five answers.
 * `more` holds further comparisons, which are written inside the answers. `children` takes a small chart.
 * `href` jumps to a part of this page, `to` opens another page.
 */
export function StatCard({
  title,
  value,
  unit,
  size = 'minor',
  compare,
  more,
  note,
  explain,
  href,
  to,
  children,
}: {
  title: string;
  value: string;
  unit?: string;
  size?: CardSize;
  /** One comparison line (several are still drawn, for the flat's page). */
  compare?: Compare | readonly Compare[] | null;
  more?: readonly string[];
  note?: ReactNode;
  explain: Explain;
  href?: string;
  to?: string;
  children?: ReactNode;
}) {
  const link = 'underline underline-offset-4 hover:text-accent-strong';
  const heading = to ? (
    <Link to={to} className={link}>
      {title}
    </Link>
  ) : href ? (
    <AnchorLink hash={href} className={link}>
      {title}
    </AnchorLink>
  ) : (
    title
  );
  const main = size === 'main';
  const lines = compare == null ? [] : 'arrow' in compare ? [compare] : compare;
  return (
    <li className="flex flex-col rounded-control border border-line bg-surface p-4">
      <h3 className="text-base font-semibold">{heading}</h3>
      <p
        className={`mt-1 font-display font-semibold tabular-nums ${main ? 'text-5xl' : 'text-3xl'}`}
      >
        {value}
        {unit && value !== '—' && (
          <span
            className={`ml-1.5 font-sans font-normal text-muted ${main ? 'text-base' : 'text-sm'}`}
          >
            {unit}
          </span>
        )}
      </p>
      {lines.map((c) => (
        <p
          key={c.text}
          className={`mt-1 text-sm ${c.meaning ? `font-medium ${TONE_CLASS[c.meaning]}` : ''}`}
        >
          <span aria-hidden="true">{c.arrow}</span> {c.text}
        </p>
      ))}
      {note && <div className="mt-1 text-sm text-muted">{note}</div>}
      {children}
      <Explainer explain={explain} extra={more} />
    </li>
  );
}

// ---- jumping between the tabs of the page ------------------------------------------------------------

/** What a link to `#section` does on a page with tabs: show the tab that holds it, then scroll there. */
export interface Jump {
  /** True when the section is in a tab this viewer has. */
  has: (hash: string) => boolean;
  go: (hash: string) => void;
}
export const JumpContext = createContext<Jump>({ has: () => true, go: () => {} });

/** A link to a section of the page; it first opens the tab the section is in. Left out when the viewer has no such tab. */
export function AnchorLink({
  hash,
  className,
  children,
}: {
  hash: string;
  className?: string;
  children: ReactNode;
}) {
  const jump = useContext(JumpContext);
  if (!jump.has(hash)) return <>{children}</>;
  return (
    <a
      href={hash}
      className={className}
      onClick={(e) => {
        e.preventDefault();
        jump.go(hash);
      }}
    >
      {children}
    </a>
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
    <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-20 space-y-3">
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
