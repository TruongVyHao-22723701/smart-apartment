import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import type { components } from '../../api/schema';
import { ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import { Button, DataRegion, LoadMore, StatusBadge, formatVietnamDate } from '../../ui';
import { createSessionApi } from '../auth/session-api';
import { NOTIFICATIONS_CHANGED } from './NotificationBell';
import { PushOptIn } from './PushOptIn';

type Announcement = components['schemas']['AnnouncementDto'];

const KIND: Record<string, string> = {
  general: 'Thông báo chung',
  urgent: 'Khẩn',
  fee: 'Phí',
  adjustment: 'Điều chỉnh',
  correction: 'Đính chính',
};

/** RS-21 (UF-R9): the resident's notice board. Read state is per person; the API decides what is shown. */
export function ResidentInboxPage() {
  const api = useMemo(() => createSessionApi(() => window.location.assign('/login')), []);
  const [items, setItems] = useState<Announcement[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [cursor, setCursor] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string>();
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const abort = new AbortController();
    api.client
      .GET('/announcements', { params: { query: { cursor, limit: 25 } }, signal: abort.signal })
      .then(({ data }) => {
        if (abort.signal.aborted || !data) return;
        setItems((old) => (cursor ? [...old, ...data.items] : data.items));
        setNext(data.next_cursor);
      })
      .catch((error: unknown) => {
        if (!abort.signal.aborted) setProblem(problemOf(error, 'GET'));
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false);
      });
    return () => abort.abort();
  }, [api, cursor, revision]);

  const markRead = useCallback(
    async (id: string) => {
      if (busyId) return;
      setBusyId(id);
      setProblem(null);
      try {
        const { data } = await api.client.POST('/announcements/{id}/read', {
          params: { path: { id } },
        });
        if (data) {
          setItems((old) => old.map((n) => (n.id === id ? { ...n, read_at: data.read_at } : n)));
          window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED));
        }
      } catch (error) {
        setProblem(problemOf(error));
      } finally {
        setBusyId(undefined);
      }
    },
    [api, busyId],
  );

  const unread = items.filter((n) => n.read_at === null && n.status === 'published').length;
  return (
    <main className="mx-auto max-w-2xl space-y-5 p-4">
      <header className="space-y-1">
        <Link
          to="/"
          className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
        >
          Về trang chủ
        </Link>
        <h1 className="text-4xl">Thông báo của tôi</h1>
        <p role="status" className="text-muted">
          {loading
            ? 'Đang tải…'
            : unread > 0
              ? `${unread} thông báo chưa đọc`
              : 'Bạn đã đọc hết thông báo.'}
        </p>
      </header>
      <PushOptIn api={api} />
      <ProblemNotice problem={problem} />
      <DataRegion
        state={
          loading && items.length === 0
            ? { kind: 'loading' }
            : items.length === 0
              ? { kind: 'empty', message: 'Chưa có thông báo nào gửi cho căn hộ của bạn.' }
              : { kind: 'ready' }
        }
      >
        <ul className="space-y-4">
          {items.map((n) => (
            <li
              key={n.id}
              className={`space-y-3 rounded-control border p-4 ${n.read_at === null && n.status === 'published' ? 'border-accent-strong bg-surface' : 'border-line bg-canvas'}`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge tone={n.kind === 'urgent' ? 'danger' : 'neutral'}>
                  {KIND[n.kind] ?? n.kind}
                </StatusBadge>
                {n.status === 'expired' && <StatusBadge>Đã hết hiệu lực</StatusBadge>}
                {n.read_at === null && n.status === 'published' && (
                  <StatusBadge tone="warning">Chưa đọc</StatusBadge>
                )}
              </div>
              <h2 className="text-2xl">{n.title}</h2>
              <p className="whitespace-pre-wrap">{n.body}</p>
              {n.attachments.length > 0 && (
                <ul className="space-y-1">
                  {n.attachments.map((a, i) => (
                    <li key={a.file_id}>
                      <a
                        className="text-accent-strong underline decoration-1 underline-offset-4 hover:decoration-2"
                        href={`/api/v1/files/${a.file_id}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Tệp đính kèm {i + 1}
                      </a>
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-muted">
                {n.published_at ? formatVietnamDate(n.published_at, true) : ''}
                {n.valid_until ? ` · hiệu lực đến ${formatVietnamDate(n.valid_until, true)}` : ''}
              </p>
              {n.read_at === null && n.status === 'published' && (
                <Button
                  variant="secondary"
                  disabled={busyId !== undefined}
                  onClick={() => void markRead(n.id)}
                >
                  {busyId === n.id ? 'Đang ghi nhận…' : 'Đánh dấu đã đọc'}
                </Button>
              )}
            </li>
          ))}
        </ul>
        <LoadMore
          nextCursor={next}
          loading={loading}
          onLoad={(c) => {
            setLoading(true);
            setCursor(c);
          }}
        />
      </DataRegion>
      <Button
        variant="secondary"
        onClick={() => {
          setCursor(undefined);
          setLoading(true);
          setRevision((n) => n + 1);
        }}
      >
        Tải lại
      </Button>
    </main>
  );
}
