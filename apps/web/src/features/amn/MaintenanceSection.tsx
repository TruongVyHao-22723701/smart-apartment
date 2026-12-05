import { useEffect, useRef, useState } from 'react';
import { ApiProblem, ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import { Button, Dialog, StatusBadge, TextArea } from '../../ui';
import type { createSessionApi } from '../auth/session-api';
import { vietnamToday, type Amenity } from './labels';

type Api = ReturnType<typeof createSessionApi>;

/** BL-15 / FR-AMN-08: BQL closes an amenity (future bookings are cancelled and units told) or reopens it. */
export function MaintenanceSection({
  api,
  amenities,
  buildings,
  onChanged,
}: {
  api: Api;
  amenities: Amenity[];
  /** Buildings the head manages; `'all'` for a project-wide assignment. */
  buildings: 'all' | string[];
  onChanged: () => void;
}) {
  const [asked, setAsked] = useState<Amenity | null>(null);
  const attempt = useRef<{ body: string; key: string } | null>(null);
  const [preview, setPreview] = useState('');
  const [reason, setReason] = useState('');
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [message, setMessage] = useState('');
  // An amenity of another building (seen as a resident there) is not listed. A shared one (no building) is
  // listed, but only a project-wide head may close or reopen it; the API decides either way.
  const rows = amenities.filter(
    (a) => buildings === 'all' || a.building_id === null || buildings.includes(a.building_id),
  );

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

  const send = async (amenity: Amenity, closed: boolean, reason?: string) => {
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
      <h2 id="maintain-h" className="text-2xl">
        Đóng và mở tiện ích
      </h2>
      {!asked && <ProblemNotice problem={problem} />}
      {message && (
        <p role="status" className="rounded-control bg-accent-soft p-3 text-accent-strong">
          {message}
        </p>
      )}
      <ul className="divide-y divide-line rounded-control border border-line bg-surface">
        {rows.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <span className="font-medium">{a.name}</span>
            <StatusBadge tone={a.open_state === 'open' ? 'success' : 'warning'}>
              {a.open_state === 'open' ? 'Đang mở' : 'Đang bảo trì'}
            </StatusBadge>
            {buildings !== 'all' && a.building_id === null ? (
              <span className="text-muted">Tiện ích chung: chỉ Trưởng BQL toàn dự án đóng, mở</span>
            ) : (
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
            )}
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
            <p role="status" className="rounded-control bg-warning-soft p-3 text-warning-text">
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
