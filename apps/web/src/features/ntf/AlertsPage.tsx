import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import type { components } from '../../api/schema';
import { ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import { Button, DataRegion, LoadMore, StatusBadge, formatVietnamDate } from '../../ui';
import { createSessionApi } from '../auth/session-api';

type Alert = components['schemas']['StaffAlertDto'];

const KIND: Record<string, string> = {
  ticket_overdue: 'Phiếu yêu cầu quá hạn',
  urgent_report: 'Báo cáo khẩn',
  ai_urgent_hint: 'Gợi ý khẩn từ AI',
  maintenance_overdue: 'Bảo trì quá hạn',
  residency_review_due: 'Đến hạn rà soát danh sách cư dân',
  booking_debt_warning: 'Cảnh báo nợ khi đặt chỗ',
  amenity_noshow_threshold: 'Căn vắng mặt nhiều lần khi đặt tiện ích',
  notice_unread: 'Thông báo còn người chưa đọc',
};

/** Staff alerts (AF-011): ids and kind only; the list holds the caller's own rows. */
export function AlertsPage() {
  const api = useMemo(() => createSessionApi(() => window.location.assign('/login')), []);
  const [items, setItems] = useState<Alert[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [cursor, setCursor] = useState<string>();
  const [unreadOnly, setUnreadOnly] = useState(true);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string>();
  const [problem, setProblem] = useState<UiProblem | null>(null);

  useEffect(() => {
    const abort = new AbortController();
    api.client
      .GET('/me/alerts', {
        params: { query: { unread: unreadOnly, cursor, limit: 25 } },
        signal: abort.signal,
      })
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
  }, [api, cursor, unreadOnly]);

  async function markRead(id: string) {
    if (busyId) return;
    setBusyId(id);
    setProblem(null);
    try {
      const { data } = await api.client.POST('/me/alerts/{id}/read', { params: { path: { id } } });
      if (data) {
        setItems((old) =>
          unreadOnly
            ? old.filter((a) => a.id !== id)
            : old.map((a) => (a.id === id ? { ...a, read_at: data.read_at } : a)),
        );
      }
    } catch (error) {
      setProblem(problemOf(error));
    } finally {
      setBusyId(undefined);
    }
  }

  return (
    <main className="mx-auto max-w-3xl space-y-5 p-4 lg:p-8">
      <header className="space-y-1">
        <Link
          to="/"
          className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
        >
          Về trang chủ
        </Link>
        <h1 className="text-4xl">Cảnh báo của tôi</h1>
        <label className="flex min-h-12 items-center gap-3">
          <input
            type="checkbox"
            checked={unreadOnly}
            onChange={(e) => {
              setLoading(true);
              setCursor(undefined);
              setUnreadOnly(e.target.checked);
            }}
            className="size-5"
          />
          Chỉ cảnh báo chưa đọc
        </label>
      </header>
      <ProblemNotice problem={problem} />
      <DataRegion
        state={
          loading && items.length === 0
            ? { kind: 'loading' }
            : items.length === 0
              ? { kind: 'empty', message: 'Không có cảnh báo.' }
              : { kind: 'ready' }
        }
      >
        <ul className="space-y-3">
          {items.map((a) => (
            <li
              key={a.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-line bg-surface p-4"
            >
              <div className="space-y-1">
                <p className="font-semibold">{KIND[a.kind] ?? a.kind}</p>
                <p className="text-muted">
                  {a.object_type} #{a.object_id} · {formatVietnamDate(a.created_at, true)}
                </p>
              </div>
              {a.read_at === null ? (
                <Button
                  variant="secondary"
                  disabled={busyId !== undefined}
                  onClick={() => void markRead(a.id)}
                >
                  {busyId === a.id ? 'Đang ghi nhận…' : 'Đánh dấu đã đọc'}
                </Button>
              ) : (
                <StatusBadge>Đã đọc</StatusBadge>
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
    </main>
  );
}
