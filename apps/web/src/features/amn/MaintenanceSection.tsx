import { useEffect, useRef, useState } from 'react';
import { ApiProblem, ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import { Button, Dialog, StatusBadge, TextArea } from '../../ui';
import type { createSessionApi } from '../auth/session-api';
import { vietnamToday, type Amenity } from './labels';

type Api = ReturnType<typeof createSessionApi>;
/** `open_state: null`: the caller may not read the catalogue, so only bookings tell which amenities exist. */
type Row = { id: string; name: string; open_state: Amenity['open_state'] | null };

/** BL-15 / FR-AMN-08: BQL closes an amenity (future bookings are cancelled and units told) or reopens it. */
export function MaintenanceSection({
  api,
  amenities,
  revision,
  onChanged,
}: {
  api: Api;
  /** `null` when the caller has no right to `GET /amenities`. */
  amenities: Amenity[] | null;
  revision: number;
  onChanged: () => void;
}) {
  const [asked, setAsked] = useState<Row | null>(null);
  const [derived, setDerived] = useState<Row[]>([]);
  const attempt = useRef<{ body: string; key: string } | null>(null);
  const [preview, setPreview] = useState('');
  const [reason, setReason] = useState('');
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [message, setMessage] = useState('');
  const rows: Row[] = amenities ?? derived;

  useEffect(() => {
    if (amenities !== null) return;
    const abort = new AbortController();
    api.client
      .GET('/amenity-bookings', { params: { query: { limit: 100 } }, signal: abort.signal })
      .then(({ data }) => {
        if (abort.signal.aborted || !data) return;
        const ids = [...new Set(data.items.map((b) => b.amenity_id))];
        setDerived(ids.map((id) => ({ id, name: `Tiện ích ${id}`, open_state: null })));
      })
      .catch((error: unknown) => {
        if (!abort.signal.aborted) setProblem(problemOf(error, 'GET'));
      });
    return () => abort.abort();
  }, [api, amenities, revision]);

  // Preview of what closing will cancel. The server decides; this only warns before the click.
  useEffect(() => {
    if (!asked) return;
    const abort = new AbortController();
    setPreview('Đang đếm lượt đặt sắp tới…');
    api.client
      .GET('/amenity-bookings', {
        params: { query: { amenity_id: asked.id, from: vietnamToday(), limit: 100 } },
        signal: abort.signal,
      })
      .then(({ data }) => {
        if (abort.signal.aborted || !data) return;
        const count = data.items.filter(
          (b) =>
            (b.status === 'requested' || b.status === 'confirmed') &&
            new Date(b.start_at).getTime() > Date.now(),
        ).length;
        setPreview(
          `Đóng sẽ hủy ${data.next_cursor ? 'ít nhất ' : ''}${count} lượt đặt sắp tới và thông báo cho căn bị ảnh hưởng.`,
        );
      })
      .catch(() => {
        if (!abort.signal.aborted)
          setPreview('Chưa đếm được lượt bị hủy. Đóng sẽ hủy mọi lượt đặt sắp tới.');
      });
    return () => abort.abort();
  }, [api, asked]);

  const send = async (amenity: Row, closed: boolean, reason?: string) => {
    const body = reason ? { closed, reason } : { closed };
    // Same content reuses the key (unknown result); an edited reason is a new request.
    const signature = JSON.stringify([amenity.id, body]);
    if (attempt.current?.body !== signature)
      attempt.current = { body: signature, key: crypto.randomUUID() };
    setBusy(true);
    setProblem(null);
    setMessage('');
    try {
      const { data } = await api.client.POST('/amenities/{id}/maintenance-close', {
        params: { path: { id: amenity.id }, header: { 'Idempotency-Key': attempt.current.key } },
        body,
      });
      attempt.current = null;
      setMessage(
        closed
          ? `Đã đóng ${amenity.name}, hủy ${data?.cancelled_bookings ?? 0} lượt đặt.`
          : `Đã mở lại ${amenity.name}.`,
      );
      setAsked(null);
      onChanged();
    } catch (error) {
      setProblem(problemOf(error));
      if (error instanceof ApiProblem && error.status < 500) {
        attempt.current = null;
        setAsked(null);
        onChanged();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="maintain-h" className="space-y-3">
      <h2 id="maintain-h" className="text-xl font-semibold">
        Đóng và mở tiện ích
      </h2>
      {!asked && <ProblemNotice problem={problem} />}
      {message && (
        <p role="status" className="rounded-lg bg-teal-50 p-3 text-teal-900">
          {message}
        </p>
      )}
      {amenities === null && (
        <p className="text-muted">
          Chỉ liệt kê tiện ích đã có lượt đặt (100 lượt mới nhất); vai này chưa được xem danh mục và
          trạng thái đóng/mở.
        </p>
      )}
      <ul className="divide-y divide-slate-200 rounded-control border border-slate-300 bg-surface">
        {rows.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <span className="font-medium">{a.name}</span>
            {a.open_state && (
              <StatusBadge tone={a.open_state === 'open' ? 'success' : 'warning'}>
                {a.open_state === 'open' ? 'Đang mở' : 'Đang bảo trì'}
              </StatusBadge>
            )}
            <div className="flex flex-wrap gap-2">
              {a.open_state !== 'maintenance' && (
                <Button
                  variant="secondary"
                  disabled={busy}
                  aria-label={`Đóng để bảo trì: ${a.name}`}
                  onClick={() => {
                    setProblem(null);
                    setReason('');
                    setMissing(false);
                    setAsked(a);
                  }}
                >
                  Đóng để bảo trì
                </Button>
              )}
              {a.open_state !== 'open' && (
                <Button
                  variant="secondary"
                  disabled={busy}
                  aria-label={`Mở lại: ${a.name}`}
                  onClick={() => void send(a, false)}
                >
                  Mở lại
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
      <Dialog
        open={asked !== null}
        title={asked ? `Đóng ${asked.name} để bảo trì` : ''}
        busy={busy}
        onClose={() => setAsked(null)}
      >
        {asked && (
          <form
            noValidate
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (busy) return;
              if (!reason.trim()) {
                setMissing(true);
                return;
              }
              void send(asked, true, reason.trim());
            }}
          >
            <p role="status" className="rounded-lg bg-amber-50 p-3 text-amber-950">
              {preview}
            </p>
            <TextArea
              label="Lý do (hiện trong thông báo cho cư dân)"
              required
              maxLength={300}
              value={reason}
              disabled={busy}
              error={missing ? 'Vui lòng nhập lý do.' : undefined}
              onChange={(e) => {
                setReason(e.target.value);
                setMissing(false);
              }}
            />
            <ProblemNotice problem={problem} />
            <div className="flex flex-wrap justify-end gap-3">
              <Button variant="secondary" disabled={busy} onClick={() => setAsked(null)}>
                Quay lại
              </Button>
              <Button type="submit" variant="danger" disabled={busy}>
                {busy ? 'Đang gửi…' : 'Đóng tiện ích'}
              </Button>
            </div>
          </form>
        )}
      </Dialog>
    </section>
  );
}
