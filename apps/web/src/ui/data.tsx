import { type ReactNode } from 'react';
import { Button } from './controls';

export function StatusBadge({
  children,
  tone = 'neutral',
}: {
  children: ReactNode;
  tone?: 'neutral' | 'warning' | 'success' | 'danger';
}) {
  const color = {
    neutral: 'border-line bg-wash text-ink',
    warning: 'border-warning/40 bg-warning-soft text-warning-text',
    success: 'border-success/40 bg-success-soft text-success-text',
    danger: 'border-danger/40 bg-danger-soft text-danger-text',
  }[tone];
  return (
    <span className={`inline-flex rounded-sm border px-2.5 py-0.5 text-sm font-medium ${color}`}>
      {children}
    </span>
  );
}

export type DataState =
  | { kind: 'loading' }
  | { kind: 'empty'; message: string; action?: ReactNode }
  | { kind: 'error'; message: string; requestId?: string; onRetry?: () => void }
  | { kind: 'ready' };
export function DataRegion({ state, children }: { state: DataState; children?: ReactNode }) {
  if (state.kind === 'ready') return <>{children}</>;
  if (state.kind === 'loading')
    return (
      <div
        role="status"
        className="space-y-3 rounded-control border border-line bg-surface p-5 text-muted"
      >
        <p>Đang tải dữ liệu…</p>
        <div aria-hidden="true" className="h-12 rounded-sm bg-wash motion-safe:animate-pulse" />
      </div>
    );
  if (state.kind === 'error')
    return (
      <div
        role="alert"
        className="space-y-3 rounded-control border border-danger/40 bg-danger-soft p-5 text-danger-text"
      >
        <p>{state.message}</p>
        {state.requestId && <p>Mã hỗ trợ: {state.requestId}</p>}
        {state.onRetry && (
          <Button variant="secondary" onClick={state.onRetry}>
            Thử lại
          </Button>
        )}
      </div>
    );
  return (
    <div className="space-y-3 rounded-control border border-dashed border-line-strong bg-surface p-5 text-muted">
      <p>{state.message}</p>
      {state.action}
    </div>
  );
}

export interface Column<T> {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
}
export function DataTable<T>({
  caption,
  columns,
  rows,
  rowKey,
  onRowClick,
}: {
  caption: string;
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  /** Pointer shortcut only: the row must also hold a link or button that does the same for the keyboard. */
  onRowClick?: (row: T) => void;
}) {
  return (
    <div
      tabIndex={0}
      role="region"
      aria-label={caption}
      className="overflow-x-auto rounded-control border border-line bg-surface"
    >
      <table className="w-full border-collapse text-left">
        <caption className="border-b border-line px-4 py-3 text-left font-display text-xl font-semibold">
          {caption}
        </caption>
        <thead className="bg-wash/60">
          <tr>
            {columns.map((c) => (
              <th
                key={c.key}
                scope="col"
                className="whitespace-nowrap px-4 py-3 text-xs font-semibold uppercase tracking-wider text-muted"
              >
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={rowKey(row)}
              className={`border-t border-line transition-colors duration-100 hover:bg-canvas ${onRowClick ? 'cursor-pointer' : ''}`}
              onClick={
                onRowClick &&
                ((e) => {
                  if (!(e.target as Element).closest('a, button, input, select, label'))
                    onRowClick(row);
                })
              }
            >
              {columns.map((c) => (
                <td key={c.key} className="px-4 py-4 align-top">
                  {c.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Cursor comes from the server; no fabricated page count or resident record total. */
export function LoadMore({
  nextCursor,
  loading = false,
  onLoad,
  error,
}: {
  nextCursor: string | null;
  loading?: boolean;
  onLoad: (cursor: string) => void;
  error?: string;
}) {
  return (
    <div className="space-y-3 pt-4 text-center">
      {error && (
        <p role="alert" className="text-danger-text">
          {error}
        </p>
      )}
      {nextCursor !== null ? (
        <Button variant="secondary" disabled={loading} onClick={() => onLoad(nextCursor)}>
          {loading ? 'Đang tải…' : error ? 'Thử tải thêm' : 'Tải thêm'}
        </Button>
      ) : (
        <p role="status" className="text-muted">
          Đã hiển thị hết danh sách.
        </p>
      )}
    </div>
  );
}
