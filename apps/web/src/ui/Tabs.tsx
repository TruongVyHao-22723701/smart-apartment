import { useRef, type KeyboardEvent, type ReactNode } from 'react';

export interface TabItem {
  id: string;
  label: string;
}

/** DOM ids of one tab and its panel, so the two point at each other. */
const tabId = (prefix: string, id: string) => `${prefix}-tab-${id}`;
const panelId = (prefix: string, id: string) => `${prefix}-panel-${id}`;

/**
 * A row of tabs (WAI-ARIA tabs pattern, automatic activation): the arrow keys, Home and End move between
 * tabs, only the chosen tab is in the Tab order. The row stays under the top of the screen while the page
 * scrolls and scrolls sideways on a narrow screen; each tab is at least 48 px high.
 * The caller owns the chosen id (for example in the `?tab=` query) and renders `TabPanel` for it.
 */
export function Tabs({
  prefix,
  label,
  tabs,
  value,
  onChange,
}: {
  /** Makes the DOM ids unique when a page has more than one set of tabs. */
  prefix: string;
  /** Names the row for assistive technology, for example “Các phần của trang”. */
  label: string;
  tabs: readonly TabItem[];
  value: string;
  onChange: (id: string) => void;
}) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const move = (to: number) => {
    const next = tabs[(to + tabs.length) % tabs.length];
    if (!next) return;
    onChange(next.id);
    refs.current[next.id]?.focus();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const at = tabs.findIndex((t) => t.id === value);
    const key = e.key;
    if (key === 'ArrowRight') move(at + 1);
    else if (key === 'ArrowLeft') move(at - 1);
    else if (key === 'Home') move(0);
    else if (key === 'End') move(tabs.length - 1);
    else return;
    e.preventDefault();
  };
  return (
    <div
      role="tablist"
      aria-label={label}
      onKeyDown={onKeyDown}
      className="sticky top-0 z-40 -mx-4 flex overflow-x-auto border-b border-line bg-canvas px-4 lg:-mx-8 lg:px-8"
    >
      {tabs.map((t) => {
        const on = t.id === value;
        return (
          <button
            key={t.id}
            ref={(el) => {
              refs.current[t.id] = el;
            }}
            id={tabId(prefix, t.id)}
            type="button"
            role="tab"
            aria-selected={on}
            aria-controls={on ? panelId(prefix, t.id) : undefined}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(t.id)}
            className={`-mb-px min-h-12 shrink-0 whitespace-nowrap border-b-4 px-5 text-base ${
              on
                ? 'border-ink font-semibold text-ink'
                : 'border-transparent text-muted hover:bg-wash hover:text-ink'
            }`}
          >
            {t.label}
          </button>
        );
      })}
    </div>
  );
}

/** The content of the chosen tab. Render one per page: the other tabs' content is not mounted. */
export function TabPanel({
  prefix,
  id,
  children,
  className = 'scroll-mt-12 space-y-8',
}: {
  prefix: string;
  id: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      role="tabpanel"
      id={panelId(prefix, id)}
      aria-labelledby={tabId(prefix, id)}
      className={className}
    >
      {children}
    </div>
  );
}
