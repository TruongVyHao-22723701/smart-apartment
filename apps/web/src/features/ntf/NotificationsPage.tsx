import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import type { components } from '../../api/schema';
import { ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import { Button, DataRegion, LoadMore, StatusBadge, formatVietnamDate } from '../../ui';
import { createSessionApi } from '../auth/session-api';
import { NOTIFICATIONS_CHANGED } from './NotificationBell';

type Item = components['schemas']['UserNotificationDto'];
type Notice = components['schemas']['AnnouncementDto'];

const changed = () => window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED));

/** D-171: every role's own notifications; unread building notices of a resident are linked on top. */
export function NotificationsPage() {
  const api = useMemo(() => createSessionApi(() => window.location.assign('/login')), []);
  const [items, setItems] = useState<Item[]>([]);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [cursor, setCursor] = useState<string>();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [done, setDone] = useState<string>();

  useEffect(() => {
    const abort = new AbortController();
    api.client
      .GET('/me/notifications', {
        params: { query: { cursor, limit: 20, unread_only: unreadOnly } },
        signal: abort.signal,
      })
      .then(({ data }) => {
        if (abort.signal.aborted || !data) return;
        setItems((old) => (cursor ? [...old, ...data.personal.items] : data.personal.items));
        setNext(data.personal.next_cursor);
        setNotices(data.items);
        changed();
      })
      .catch((error: unknown) => {
        if (!abort.signal.aborted) setProblem(problemOf(error, 'GET'));
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false);
      });
    return () => abort.abort();
  }, [api, cursor, unreadOnly]);

  async function markRead(id: string) {
    setProblem(null);
    try {
      const { data } = await api.client.POST('/me/notifications/{id}/read', {
        params: { path: { id } },
      });
      if (!data) return;
      setItems((old) =>
        unreadOnly
          ? old.filter((n) => n.id !== id)
          : old.map((n) => (n.id === id ? { ...n, read_at: data.read_at } : n)),
      );
      changed();
    } catch (error) {
      setProblem(problemOf(error));
    }
  }

  async function markAll() {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    setDone(undefined);
    try {
      const { data } = await api.client.POST('/me/notifications/read-all');
      if (!data) return;
      const now = new Date().toISOString();
      setItems((old) => (unreadOnly ? [] : old.map((n) => ({ ...n, read_at: n.read_at ?? now }))));
      setDone(`Đã đánh dấu ${data.updated} thông báo là đã đọc.`);
      changed();
    } catch (error) {
      setProblem(problemOf(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-2xl space-y-5 p-4">
      <header className="space-y-1">
        <Link
          to="/"
          className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
        >
          Về trang chủ
        </Link>
        <h1 className="text-4xl">Thông báo</h1>
        <p className="text-muted">Việc của bạn vừa đổi trạng thái được ghi ở đây.</p>
      </header>
      <ProblemNotice problem={problem} />
      {done && (
        <p role="status" className="rounded-control border border-line bg-surface p-3">
          {done}
        </p>
      )}
      {notices.length > 0 && (
        <section
          aria-labelledby="building-notices"
          className="space-y-2 rounded-control border border-accent-strong bg-surface p-4"
        >
          <h2 id="building-notices" className="text-xl">
            {notices.length} thông báo chung chưa đọc
          </h2>
          <ul className="space-y-1">
            {notices.slice(0, 3).map((n) => (
              <li key={n.id} className="break-words">
                {n.title}
              </li>
            ))}
          </ul>
          <Link
            to="/notices"
            className="inline-flex min-h-12 items-center text-accent-strong underline underline-offset-4"
          >
            Mở bảng thông báo chung
          </Link>
        </section>
      )}
      <div className="flex flex-wrap items-center gap-4">
        <label className="flex min-h-12 items-center gap-2">
          <input
            type="checkbox"
            className="size-5"
            checked={unreadOnly}
            onChange={(e) => {
              setUnreadOnly(e.target.checked);
              setCursor(undefined);
              setLoading(true);
              setDone(undefined);
            }}
          />
          Chỉ hiện chưa đọc
        </label>
        <Button
          variant="secondary"
          disabled={busy || !items.some((n) => n.read_at === null)}
          onClick={() => void markAll()}
        >
          {busy ? 'Đang ghi nhận…' : 'Đánh dấu tất cả đã đọc'}
        </Button>
      </div>
      <DataRegion
        state={
          loading && items.length === 0
            ? { kind: 'loading' }
            : items.length === 0
              ? {
                  kind: 'empty',
                  message: unreadOnly ? 'Không còn thông báo chưa đọc.' : 'Chưa có thông báo nào.',
                }
              : { kind: 'ready' }
        }
      >
        <ul className="space-y-3">
          {items.map((n) => (
            <li
              key={n.id}
              className={`space-y-2 rounded-control border p-4 ${n.read_at === null ? 'border-accent-strong bg-surface' : 'border-line bg-canvas'}`}
            >
              <div className="flex flex-wrap items-center gap-2">
                {n.read_at === null && <StatusBadge tone="warning">Chưa đọc</StatusBadge>}
                <span className="text-sm text-muted">{formatVietnamDate(n.created_at, true)}</span>
              </div>
              <h2 className="break-words text-xl">{n.title}</h2>
              <p className="whitespace-pre-wrap break-words">{n.body}</p>
              <div className="flex flex-wrap items-center gap-4">
                {n.link && (
                  <Link
                    to={n.link}
                    onClick={() => {
                      if (n.read_at === null) void markRead(n.id);
                    }}
                    className="inline-flex min-h-12 items-center text-accent-strong underline underline-offset-4"
                  >
                    Xem chi tiết
                  </Link>
                )}
                {n.read_at === null && (
                  <Button variant="secondary" onClick={() => void markRead(n.id)}>
                    Đánh dấu đã đọc
                  </Button>
                )}
              </div>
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
    </main>
  );
}
