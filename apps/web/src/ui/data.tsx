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
    neutral: 'bg-slate-100 text-slate-800',
    warning: 'bg-amber-100 text-amber-950',
    success: 'bg-teal-100 text-teal-950',
    danger: 'bg-red-100 text-red-900',
  }[tone];
  return (
    <span className={`inline-flex rounded-full px-3 py-1 font-medium ${color}`}>{children}</span>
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
      <div role="status" className="space-y-3 rounded-control bg-canvas p-5">
        <p>Đang tải dữ liệu…</p>
        <div aria-hidden="true" className="h-12 rounded bg-slate-200 motion-safe:animate-pulse" />
      </div>
    );
  if (state.kind === 'error')
    return (
      <div
        role="alert"
        className="space-y-3 rounded-control border border-red-300 bg-red-50 p-5 text-red-950"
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
    <div className="space-y-3 rounded-control border border-dashed border-slate-400 p-5 text-muted">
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
}: {
  caption: string;
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
}) {
  return (
    <div
      tabIndex={0}
      role="region"
      aria-label={caption}
      className="overflow-x-auto rounded-control border border-slate-300"
    >
      <table className="w-full border-collapse text-left">
        <caption className="bg-canvas px-4 py-3 text-left font-semibold">{caption}</caption>
        <thead className="bg-slate-100">
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col" className="whitespace-nowrap px-4 py-3 font-semibold">
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)} className="border-t border-slate-200">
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
        <p role="alert" className="text-red-800">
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
