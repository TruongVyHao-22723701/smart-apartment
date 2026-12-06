import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import type { components } from '../../api/schema';
import { Button } from '../../ui';
import { AiExplain } from '../ai-explain/AiExplain';
import { useSession } from '../auth/session';
import { createSessionApi } from '../auth/session-api';
import { CATEGORY_LABEL } from '../tkt/labels';

// Flagship (D-176): bảng điều phối sự cố thông minh cho CSKH và Trưởng BQL. Không gọi LLM: mọi câu giải thích do backend
// sinh từ số liệu theo mẫu. Xem: Trưởng BQL và CSKH (ticket.read); thao tác: chỉ CSKH (ticket.triage).
type Board = components['schemas']['IncidentBoardDto'];
type Item = components['schemas']['BoardItemDto'];
type Ticket = components['schemas']['BoardTicketDto'];

const VIEW_ROLES = ['ADMIN_CSKH', 'BQL_HEAD'];
const label = (c: string | null | undefined) => (c ? (CATEGORY_LABEL[c] ?? c) : 'Chưa phân nhóm');
const pct = (n: number | null | undefined) => (n == null ? '—' : `${Math.round(n * 100)}%`);
const time = (iso: string) =>
  new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
  }).format(new Date(iso));
const idem = () => ({ 'Idempotency-Key': crypto.randomUUID() });

const MODE: Record<Board['mode'], string> = {
  ai: 'AI đang chạy: mô hình ngữ nghĩa e5 + bộ phân loại cặp, chạy trong máy chủ',
  rules: 'Thiếu mô hình ngữ nghĩa: gộp theo nhóm và độ giống từ khóa',
  off: 'Tính năng AI đang tắt: chỉ hiện các cụm đã lưu, xử lý thủ công như bình thường',
  stopped:
    'AI đang tạm dừng (Kill Switch): chỉ hiện các cụm đã lưu, xử lý thủ công như bình thường',
};
const PRIORITY: Record<Item['ai_priority'], { text: string; cls: string }> = {
  high: { text: 'Ưu tiên cao', cls: 'bg-danger-soft text-danger-text' },
  normal: { text: 'Bình thường', cls: 'bg-wash text-ink' },
};
const RISK: Record<Item['risk']['level'], { text: string; cls: string }> = {
  overdue: { text: 'Quá hạn', cls: 'bg-danger-soft text-danger-text' },
  high: { text: 'Nguy cơ trễ cao', cls: 'bg-warning-soft text-warning-text' },
  medium: { text: 'Nguy cơ trễ vừa', cls: 'bg-warning-soft text-warning-text' },
  low: { text: 'Còn trong hạn', cls: 'bg-success-soft text-success-text' },
};
const STATUS: Record<string, string> = {
  new: 'Mới',
  triaged: 'Đã tiếp nhận',
  assigned: 'Đã phân công',
  in_progress: 'Đang xử lý',
  waiting_confirm: 'Chờ xác nhận',
  reopened: 'Mở lại',
};

function Chip({ cls, children }: { cls: string; children: React.ReactNode }) {
  return <span className={`rounded-sm px-2 py-0.5 text-sm font-medium ${cls}`}>{children}</span>;
}

export function IncidentCenterPage() {
  const { user } = useSession();
  const roles = (user?.roles ?? []).map((r) => r.role_code);
  const allowed = roles.some((r) => VIEW_ROLES.includes(r));
  const canAct = roles.includes('ADMIN_CSKH');
  const api = useMemo(() => createSessionApi(() => window.location.assign('/login')), []);
  const [buildings, setBuildings] = useState<{ id: string; name: string }[]>([]);
  const [buildingId, setBuildingId] = useState('');
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!allowed) return;
    const abort = new AbortController();
    api.client
      .GET('/buildings', { signal: abort.signal })
      .then(({ data }) =>
        setBuildings((data?.items ?? []).map((b) => ({ id: b.id, name: b.name }))),
      )
      .catch(() => undefined);
    return () => abort.abort();
  }, [api, allowed]);

  useEffect(() => {
    if (!allowed) return;
    const abort = new AbortController();
    setError(null);
    api.client
      .GET('/ai/incident-center/board', {
        params: { query: buildingId ? { building_id: buildingId } : {} },
        signal: abort.signal,
      })
      .then(({ data, error: e }) => {
        if (abort.signal.aborted) return;
        if (e || !data) setError('Không tải được bảng điều phối.');
        else setBoard(data);
      })
      .catch(() => !abort.signal.aborted && setError('Không tải được bảng điều phối.'));
    return () => abort.abort();
  }, [api, allowed, buildingId, tick]);

  const run = useCallback(async (done: string, work: () => Promise<{ error?: unknown }[]>) => {
    setBusy(true);
    setNotice(null);
    setError(null);
    try {
      const results = await work();
      if (results.some((r) => r.error))
        setError('Một số thao tác không thành công. Tải lại để xem trạng thái mới.');
      else setNotice(done);
    } catch {
      setError('Thao tác không thành công. Tải lại để xem trạng thái mới.');
    } finally {
      setBusy(false);
      setTick((t) => t + 1);
    }
  }, []);

  const patchTicket = (id: string, body: { category?: string; priority?: 'high' | 'normal' }) =>
    api.client.PATCH('/tickets/{id}', {
      params: { path: { id } },
      body: { scope: 'internal', ...body },
      headers: idem(),
    });

  const accept = (item: Item) =>
    run(`Đã áp dụng gợi ý cho ${item.tickets.length} phản ánh`, () =>
      Promise.all(
        item.tickets
          .filter((t) => !t.emergency)
          .map((t) =>
            patchTicket(t.ticket_id, {
              ...(item.suggestion.category ? { category: item.suggestion.category } : {}),
              priority: item.suggestion.priority,
            }),
          ),
      ),
    );
  const relabel = (t: Ticket, category: string) =>
    run(`Đã sửa nhóm phản ánh #${t.ticket_id}: lần sửa được lưu để mô hình học`, async () => [
      await patchTicket(t.ticket_id, { category }),
    ]);
  const detach = (item: Item, t: Ticket) =>
    run(`Đã tách phản ánh #${t.ticket_id} khỏi cụm`, async () => [
      await api.client.POST('/ai/incident-center/clusters/{id}/detach', {
        params: { path: { id: item.cluster_id! } },
        body: { ticket_id: t.ticket_id },
      }),
    ]);
  const resolve = (item: Item) =>
    run('Đã đóng sự cố gộp: các phản ánh vẫn được xử lý riêng', async () => [
      await api.client.POST('/ai/incident-center/clusters/{id}/resolve', {
        params: { path: { id: item.cluster_id! } },
      }),
    ]);

  if (!allowed)
    return (
      <main className="p-4">
        <p>Trang này dành cho CSKH và Trưởng Ban quản lý.</p>
      </main>
    );

  return (
    <main className="mx-auto max-w-6xl space-y-5 p-4">
      <header className="space-y-1">
        <p className="kicker">Trung tâm điều phối sự cố</p>
        <h1 className="text-3xl font-semibold">Bảng điều phối thông minh</h1>
        <p className="text-muted">
          Phản ánh đang mở được gộp thành sự cố khi nhiều hộ cùng báo một việc, xếp theo ưu tiên AI
          và nguy cơ trễ hạn. Mỗi gợi ý kèm lý do bằng số liệu; người quyết định vẫn là CSKH.
        </p>
      </header>

      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col text-sm">
          Tòa
          <select
            className="min-h-12 rounded-control border border-line-strong bg-surface px-3"
            value={buildingId}
            onChange={(e) => setBuildingId(e.target.value)}
          >
            <option value="">Mọi tòa trong phạm vi</option>
            {buildings.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
        <Button variant="secondary" disabled={busy} onClick={() => setTick((t) => t + 1)}>
          Tải lại
        </Button>
      </div>

      {board && (
        <section aria-label="Tóm tắt" className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {[
            ['Phản ánh mở', board.summary.open_tickets],
            ['Sự cố gộp', board.summary.clusters],
            ['Phản ánh trong cụm', board.summary.grouped_tickets],
            ['Nguy cơ trễ cao', board.summary.at_risk],
          ].map(([k, v]) => (
            <div key={k} className="border-t border-line pt-2">
              <p className="text-sm text-muted">{k}</p>
              <p className="font-serif text-4xl">{v}</p>
            </div>
          ))}
        </section>
      )}
      {board && (
        <p role="status" className="text-sm text-muted">
          {MODE[board.mode]} · cập nhật {time(board.generated_at)}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-control bg-success-soft px-3 py-2 text-success-text">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-danger-text">
          {error}
        </p>
      )}
      {!board && !error && <p role="status">Đang phân tích phản ánh…</p>}
      {board && board.items.length === 0 && <p>Không có phản ánh nào đang mở.</p>}

      <ol className="space-y-4">
        {board?.items.map((item, rank) => (
          <li
            key={item.key}
            className={`border border-line bg-surface p-4 ${item.kind === 'cluster' ? 'border-l-4 border-l-accent' : ''}`}
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-1">
                <p className="text-sm text-muted">
                  #{rank + 1} · {item.kind === 'cluster' ? 'Sự cố gộp' : 'Phản ánh lẻ'} · mở từ{' '}
                  {time(item.opened_at)}
                </p>
                <h2 className="text-xl font-semibold">{item.title}</h2>
              </div>
              <div className="flex flex-wrap gap-2">
                {item.tickets.some((t) => t.emergency) ? (
                  <Chip cls="bg-danger-soft text-danger-text">Khẩn cấp</Chip>
                ) : (
                  <Chip cls={PRIORITY[item.ai_priority].cls}>
                    {PRIORITY[item.ai_priority].text}
                  </Chip>
                )}
                <Chip cls={RISK[item.risk.level].cls}>{RISK[item.risk.level].text}</Chip>
              </div>
            </div>
            {item.grouping && <p className="mt-2">{item.grouping}</p>}
            <ul className="mt-2 list-disc pl-5 text-sm text-muted">
              {item.reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
              <li>{item.risk.reason}</li>
            </ul>
            {item.kind === 'cluster' && item.cluster_id && (
              <AiExplain
                key={`${item.key}:${item.tickets.length}:${board?.generated_at ?? ''}`}
                load={() =>
                  api.client.GET('/ai/incident-center/clusters/{id}/summary', {
                    params: { path: { id: item.cluster_id! } },
                  })
                }
              />
            )}

            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-xs uppercase text-muted">
                    <th className="p-2">Phản ánh</th>
                    <th className="p-2">Nội dung</th>
                    <th className="p-2">Nhóm (AI đoán)</th>
                    <th className="p-2">Trạng thái</th>
                    {canAct && <th className="p-2">Thao tác</th>}
                  </tr>
                </thead>
                <tbody>
                  {item.tickets.map((t) => (
                    <tr key={t.ticket_id} className="border-b border-line align-top">
                      <td className="p-2">
                        <Link
                          className="font-medium text-accent-strong underline"
                          to={`/tickets/${t.ticket_id}`}
                        >
                          #{t.ticket_id}
                        </Link>
                        <div className="text-muted">{t.unit_code ?? 'Khu chung'}</div>
                        <div className="text-muted">{time(t.created_at)}</div>
                      </td>
                      <td className="p-2">
                        {t.excerpt}
                        {t.emergency && (
                          <div className="font-medium text-danger-text">
                            Báo khẩn: xử lý ngoài AI
                          </div>
                        )}
                      </td>
                      <td className="p-2">
                        <div>{label(t.category)}</div>
                        {t.ai_category && (
                          <div className="text-muted">
                            AI: {label(t.ai_category)} ({pct(t.ai_confidence)})
                          </div>
                        )}
                      </td>
                      <td className="p-2">{STATUS[t.status] ?? t.status}</td>
                      {canAct && (
                        <td className="space-y-2 p-2">
                          {t.emergency ? (
                            <Link
                              className="font-medium text-accent-strong underline"
                              to={`/tickets/${t.ticket_id}`}
                            >
                              Mở phản ánh để xử lý
                            </Link>
                          ) : (
                            <select
                              aria-label={`Sửa nhóm phản ánh #${t.ticket_id}`}
                              className="min-h-12 w-full rounded-control border border-line-strong bg-surface px-2"
                              disabled={busy}
                              value=""
                              onChange={(e) => e.target.value && void relabel(t, e.target.value)}
                            >
                              <option value="">Sửa nhóm…</option>
                              {Object.keys(CATEGORY_LABEL).map((c) => (
                                <option key={c} value={c}>
                                  {label(c)}
                                </option>
                              ))}
                            </select>
                          )}
                          {item.kind === 'cluster' && (
                            <Button
                              variant="secondary"
                              className="w-full"
                              disabled={busy}
                              onClick={() => void detach(item, t)}
                            >
                              Tách khỏi cụm
                            </Button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {canAct && (
              <div className="mt-3 flex flex-wrap items-center gap-3">
                {item.tickets.every((t) => t.emergency) ? (
                  <p className="text-sm text-danger-text">
                    Phản ánh khẩn được xử lý ngoài AI: mở phản ánh để tiếp nhận và phân công.
                  </p>
                ) : (
                  <Button disabled={busy} onClick={() => void accept(item)}>
                    Chấp nhận gợi ý: {label(item.suggestion.category)} ·{' '}
                    {PRIORITY[item.suggestion.priority].text.toLowerCase()}
                  </Button>
                )}
                {item.kind === 'cluster' && item.cluster_id && (
                  <Button variant="secondary" disabled={busy} onClick={() => void resolve(item)}>
                    Đóng sự cố gộp
                  </Button>
                )}
              </div>
            )}
          </li>
        ))}
      </ol>
    </main>
  );
}
