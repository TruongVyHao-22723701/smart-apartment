import { useEffect, useMemo, useState } from 'react';
import type { components } from '../../api/schema';
import { useSession } from '../auth/session';
import { createSessionApi } from '../auth/session-api';

type Run = components['schemas']['RetrainRunDto'];

const pct = (v: number | null) => (v === null ? '—' : `${(v * 100).toFixed(1)}%`);
const when = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' });

/**
 * F4 (flagship, D-176): "Học lại từ lần sửa" for the system admin. Reloads CSKH corrections as the kNN memory and
 * shows the leave-one-out accuracy before (regression only) and after (regression + memory). Local, audited.
 */
export function RetrainPanel() {
  const { user } = useSession();
  const admin = (user?.roles ?? []).some((r) => r.role_code === 'SYSADMIN');
  const api = useMemo(() => createSessionApi(() => window.location.assign('/login')), []);
  const [runs, setRuns] = useState<Run[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!admin) return;
    const abort = new AbortController();
    api.client
      .GET('/ai/triage/retrain-runs', { signal: abort.signal })
      .then(({ data }) => data && setRuns(data.items))
      .catch(() => undefined);
    return () => abort.abort();
  }, [api, admin]);

  if (!admin) return null;
  const last = runs[0];
  return (
    <section aria-labelledby="me-ticket-retrain" className="space-y-3">
      <h2 id="me-ticket-retrain" className="text-2xl">
        Học lại phân loại phản ánh từ lần sửa của CSKH
      </h2>
      <p className="text-muted">
        Mỗi lần CSKH sửa nhóm phản ánh được lưu (đã che thông tin cá nhân). Học lại = nạp lại các
        lần sửa làm bộ nhớ kNN và đo trên chính các lần sửa đó, giữ riêng từng phiếu
        (leave-one-out). Chạy trong máy chủ, có audit.
      </p>
      <button
        type="button"
        disabled={busy}
        className="min-h-12 rounded-control bg-accent px-4 font-semibold text-white disabled:opacity-60"
        onClick={() => {
          setBusy(true);
          setMessage('');
          void api.client
            .POST('/ai/triage/retrain')
            .then(({ data, error }) => {
              if (data) {
                setRuns((r) => [data, ...r].slice(0, 10));
                setMessage(`Đã học lại từ ${data.examples} lần sửa.`);
              } else
                setMessage(
                  (error as { detail?: string; title?: string } | undefined)?.title ??
                    'Không học lại được.',
                );
            })
            .catch(() => setMessage('Không học lại được.'))
            .finally(() => setBusy(false));
        }}
      >
        {busy ? 'Đang học lại…' : 'Học lại phân loại phản ánh'}
      </button>
      <p role="status">{message}</p>
      {last && (
        <p>
          Lần gần nhất ({when.format(new Date(last.run_at))}): {last.examples} lần sửa, chính xác{' '}
          <strong>{pct(last.accuracy_before)}</strong> → <strong>{pct(last.accuracy_after)}</strong>{' '}
          (sửa đúng thêm {last.fixed}, làm sai đi {last.broken}).
        </p>
      )}
      {runs.length > 1 && (
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Các lần học lại gần đây</caption>
          <thead>
            <tr>
              <th className="p-2">Thời điểm</th>
              <th className="p-2">Lần sửa</th>
              <th className="p-2">Trước</th>
              <th className="p-2">Sau</th>
            </tr>
          </thead>
          <tbody>
            {runs.map((r) => (
              <tr key={r.id}>
                <td className="p-2">{when.format(new Date(r.run_at))}</td>
                <td className="p-2">{r.examples}</td>
                <td className="p-2">{pct(r.accuracy_before)}</td>
                <td className="p-2">{pct(r.accuracy_after)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
