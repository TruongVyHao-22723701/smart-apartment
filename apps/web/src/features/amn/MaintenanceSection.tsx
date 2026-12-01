import { useEffect, useState } from 'react';
import { ApiProblem, ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import { Button, Dialog, StatusBadge, TextArea } from '../../ui';
import type { createSessionApi } from '../auth/session-api';
import { vietnamToday, type Amenity } from './labels';

type Api = ReturnType<typeof createSessionApi>;

/** BL-15 / FR-AMN-08: BQL closes an amenity (future bookings are cancelled and units told) or reopens it. */
export function MaintenanceSection({
  api,
  amenities,
  onChanged,
}: {
  api: Api;
  amenities: Amenity[];
  onChanged: () => void;
}) {
  const [asked, setAsked] = useState<{ amenity: Amenity; key: string } | null>(null);
  const [preview, setPreview] = useState('');
  const [reason, setReason] = useState('');
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [message, setMessage] = useState('');
  const closing = asked?.amenity.open_state === 'open';

  // Preview of what closing will cancel. The server decides; this only warns before the click.
  useEffect(() => {
    if (!asked || !closing) return;
    const abort = new AbortController();
    setPreview('Đang đếm lượt đặt sắp tới…');
    api.client
      .GET('/amenity-bookings', {
        params: { query: { amenity_id: asked.amenity.id, from: vietnamToday(), limit: 100 } },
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
  }, [api, asked, closing]);

  const send = async (amenity: Amenity, key: string, closed: boolean, reason?: string) => {
    setBusy(true);
    setProblem(null);
    setMessage('');
    try {
      const { data } = await api.client.POST('/amenities/{id}/maintenance-close', {
        params: { path: { id: amenity.id }, header: { 'Idempotency-Key': key } },
        body: reason ? { closed, reason } : { closed },
      });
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
      <ul className="divide-y divide-slate-200 rounded-control border border-slate-300 bg-surface">
        {amenities.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <span className="font-medium">{a.name}</span>
            <StatusBadge tone={a.open_state === 'open' ? 'success' : 'warning'}>
              {a.open_state === 'open' ? 'Đang mở' : 'Đang bảo trì'}
            </StatusBadge>
            <Button
              variant="secondary"
              disabled={busy}
              aria-label={`${a.open_state === 'open' ? 'Đóng để bảo trì' : 'Mở lại'}: ${a.name}`}
              onClick={() => {
                const key = crypto.randomUUID();
                setProblem(null);
                if (a.open_state !== 'open') {
                  void send(a, key, false);
                  return;
                }
                setReason('');
                setMissing(false);
                setAsked({ amenity: a, key });
              }}
            >
              {a.open_state === 'open' ? 'Đóng để bảo trì' : 'Mở lại'}
            </Button>
          </li>
        ))}
      </ul>
      <Dialog
        open={asked !== null}
        title={asked ? `Đóng ${asked.amenity.name} để bảo trì` : ''}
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
              void send(asked.amenity, asked.key, true, reason.trim());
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
