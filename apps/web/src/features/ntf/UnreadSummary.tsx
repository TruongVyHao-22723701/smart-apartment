import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import type { components } from '../../api/schema';
import { problemOf } from '../../app/problems';
import { DataRegion, StatusBadge, type DataState } from '../../ui';
import type { createSessionApi } from '../auth/session-api';

type Api = ReturnType<typeof createSessionApi>;
type Mine = components['schemas']['NotificationListDto'];

/**
 * Resident home: how many notices are unread, with the newest titles. Reading this list is also
 * what records the notices as delivered (FR-NTF-05); marking them read stays on the inbox.
 */
export function UnreadSummary({ api }: { api: Api }) {
  const [mine, setMine] = useState<Mine>();
  const [state, setState] = useState<DataState>({ kind: 'loading' });
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    setState({ kind: 'loading' });
    api.client
      .GET('/me/notifications', { signal: abort.signal })
      .then(({ data }) => {
        if (abort.signal.aborted) return;
        if (typeof data?.unread_count !== 'number') throw new Error('Missing notifications');
        setMine(data);
        // The block is about building notices; personal ones are on the bell.
        setState(
          data.items.length > 0
            ? { kind: 'ready' }
            : { kind: 'empty', message: 'Không có thông báo chưa đọc.' },
        );
      })
      .catch((error: unknown) => {
        if (abort.signal.aborted) return;
        const p = problemOf(error, 'GET');
        setState({
          kind: 'error',
          message: p.message,
          requestId: p.requestId,
          onRetry: () => setRevision((n) => n + 1),
        });
      });
    return () => abort.abort();
  }, [api, revision]);
  return (
    <section aria-labelledby="unread-h" className="space-y-3">
      <h2 id="unread-h" className="text-2xl">
        Thông báo chưa đọc
      </h2>
      <DataRegion state={state}>
        {mine && (
          <div className="space-y-2 rounded-control border border-accent-strong bg-surface p-4">
            <p className="font-semibold">{mine.items.length} thông báo chưa đọc</p>
            <ul className="space-y-2">
              {mine.items.slice(0, 3).map((n) => (
                <li key={n.id} className="flex flex-wrap items-center gap-2 break-words">
                  {n.kind === 'urgent' && <StatusBadge tone="danger">Khẩn</StatusBadge>}
                  {n.title}
                </li>
              ))}
            </ul>
          </div>
        )}
      </DataRegion>
      <Link
        to="/notices"
        className="inline-block min-h-12 py-3 text-accent-strong underline decoration-1 underline-offset-4 hover:decoration-2"
      >
        Xem tất cả thông báo
      </Link>
    </section>
  );
}
