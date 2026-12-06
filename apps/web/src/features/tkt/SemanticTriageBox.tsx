import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Button, formatVietnamDate } from '../../ui';
import type { createSessionApi } from '../auth/session-api';
import { CATEGORY_LABEL, STATUS_LABEL, type TicketSemanticTriage } from './labels';

type Api = ReturnType<typeof createSessionApi>;
type Load =
  { kind: 'loading' } | { kind: 'ready'; data: TicketSemanticTriage } | { kind: 'hidden' };

/** P1-2: category guess + possible duplicates of one ticket. Any failure hides the box; triage stays manual. */
function useSemanticTriage(api: Api, ticketId: string): Load {
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  useEffect(() => {
    const abort = new AbortController();
    setLoad({ kind: 'loading' });
    api.client
      .GET('/tickets/{id}/ai-triage', { params: { path: { id: ticketId } }, signal: abort.signal })
      .then(({ data }) => {
        if (abort.signal.aborted) return;
        setLoad(data && data.state === 'ready' ? { kind: 'ready', data } : { kind: 'hidden' });
      })
      .catch(() => {
        if (!abort.signal.aborted) setLoad({ kind: 'hidden' });
      });
    return () => abort.abort();
  }, [api, ticketId]);
  return load;
}

const pct = (n: number) => `${Math.round(n * 100)}%`;

export function SemanticTriageBox({
  api,
  ticketId,
  busy,
  canMerge,
  onUseCategory,
  onMerge,
}: {
  api: Api;
  ticketId: string;
  busy: boolean;
  /** Merge is allowed only while the ticket is new or triaged. */
  canMerge: boolean;
  onUseCategory: (category: string) => void;
  onMerge: (parentId: string) => void;
}) {
  const load = useSemanticTriage(api, ticketId);
  const [confirming, setConfirming] = useState<string | null>(null);
  if (load.kind === 'hidden') return null;
  if (load.kind === 'loading')
    return (
      <p role="status" className="text-sm text-muted">
        Đang so khớp nội dung với các phản ánh đang mở…
      </p>
    );
  const { data } = load;
  const cat = data.category;
  return (
    <div
      role="group"
      aria-label="Gợi ý phân loại và phản ánh trùng"
      className="space-y-3 rounded-control border border-line bg-canvas p-3 text-sm"
    >
      <div className="space-y-2">
        <p className="font-medium">Gợi ý nhóm sự cố (mô hình cục bộ)</p>
        {cat ? (
          <>
            <p>
              {CATEGORY_LABEL[cat] ?? cat}
              {data.confidence == null ? '' : ` (${pct(data.confidence)})`}
              {data.source === 'lr_knn' && data.neighbour_ticket_id
                ? `, tham khảo phản ánh #${data.neighbour_ticket_id} mà CSKH đã sửa trước đó`
                : ''}
            </p>
            <Button type="button" variant="secondary" onClick={() => onUseCategory(cat)}>
              Dùng nhóm này
            </Button>
          </>
        ) : (
          <p>Chưa đủ chắc để gợi ý nhóm. Hãy chọn thủ công.</p>
        )}
      </div>
      <div className="space-y-2">
        <p className="font-medium">Phản ánh có thể trùng</p>
        {data.duplicates.length === 0 ? (
          <p>Không thấy phản ánh đang mở nào giống (45 ngày gần nhất, cùng tòa).</p>
        ) : (
          <ul className="space-y-2">
            {data.duplicates.map((d) => (
              <li key={d.ticket_id} className="space-y-1 rounded-control border border-line p-2">
                <p>
                  <Link
                    className="font-medium text-accent-strong underline underline-offset-4"
                    to={`/tickets/${d.ticket_id}`}
                  >
                    Có thể trùng #{d.ticket_id}
                  </Link>{' '}
                  (giống {pct(d.similarity)},{' '}
                  {STATUS_LABEL[d.status as keyof typeof STATUS_LABEL] ?? d.status},{' '}
                  {formatVietnamDate(d.created_at, true)})
                </p>
                <p className="line-clamp-2 text-muted">{d.excerpt}</p>
                {canMerge &&
                  (confirming === d.ticket_id ? (
                    <div className="flex flex-wrap items-center gap-3">
                      <span>
                        Gộp phản ánh này vào #{d.ticket_id}? Phản ánh này sẽ thành phản ánh phụ.
                      </span>
                      <Button
                        type="button"
                        variant="danger"
                        disabled={busy}
                        onClick={() => onMerge(d.ticket_id)}
                      >
                        Xác nhận gộp
                      </Button>
                      <Button type="button" variant="secondary" onClick={() => setConfirming(null)}>
                        Hủy
                      </Button>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => setConfirming(d.ticket_id)}
                    >
                      Gộp vào #{d.ticket_id}
                    </Button>
                  ))}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
