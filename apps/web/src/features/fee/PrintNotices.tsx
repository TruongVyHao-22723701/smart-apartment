import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { problemOf } from '../../app/problems';
import { Button, formatVnd } from '../../ui';
import type { Notice } from './fee-common';
import type { createSessionApi } from '../auth/session-api';

type Api = ReturnType<typeof createSessionApi>;

/**
 * G11 (HomeID 8.II.D): printed fee notices for the units that do not use the app. Loads every issued notice of the batch
 * and lays each one on its own page; the label of FR-FEE-11 stays on every page.
 */
export function PrintNotices({
  api,
  batchId,
  unitCode,
}: {
  api: Api;
  batchId: string;
  unitCode: (unitId: string) => string;
}) {
  const [notices, setNotices] = useState<Notice[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (notices === null) return;
    document.body.classList.add('printing-notices');
    return () => document.body.classList.remove('printing-notices');
  }, [notices]);

  async function load() {
    setBusy(true);
    setError('');
    try {
      const list = await api.client.GET('/fee-notices', {
        params: { query: { batch_id: batchId, status: 'issued', limit: 100 } },
      });
      const ids = (list.data?.items ?? []).map((n) => n.id);
      const out: Notice[] = [];
      for (const id of ids) {
        const { data } = await api.client.GET('/fee-notices/{id}', { params: { path: { id } } });
        if (data) out.push(data);
      }
      out.sort((a, b) => unitCode(a.unit_id).localeCompare(unitCode(b.unit_id), 'vi'));
      setNotices(out);
    } catch (e) {
      setError(problemOf(e, 'GET').message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button variant="secondary" disabled={busy} onClick={() => void load()}>
        In thông báo phí của lô
      </Button>
      {error && (
        <p role="alert" className="text-danger-text">
          {error}
        </p>
      )}
      {notices !== null &&
        createPortal(
          <div
            role="dialog"
            aria-label="Bản in thông báo phí"
            className="fixed inset-0 z-50 overflow-auto bg-surface p-6 print:static print:overflow-visible print:p-0"
          >
            <div className="mb-4 flex gap-3 print:hidden">
              <Button onClick={() => window.print()}>In {notices.length} thông báo</Button>
              <Button variant="secondary" onClick={() => setNotices(null)}>
                Đóng bản in
              </Button>
            </div>
            {notices.length === 0 && <p>Lô chưa có thông báo đã phát hành.</p>}
            {notices.map((n) => (
              <article
                key={n.id}
                className="mb-8 space-y-2 border-b border-line pb-6 print:mb-0 print:break-after-page print:border-0"
              >
                <h2 className="text-xl font-semibold">
                  Thông báo phí kỳ {n.period_month} · Căn {unitCode(n.unit_id)}
                </h2>
                <p className="font-medium">{n.label}</p>
                <table className="w-full text-left">
                  <tbody>
                    {n.lines.map((l) => (
                      <tr key={l.id} className="border-b border-line">
                        <td className="py-1">{l.fee_type_name}</td>
                        <td className="py-1 text-right">{formatVnd(l.amount_vnd)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="font-semibold">Tổng: {formatVnd(n.total_vnd)}</p>
                {n.due_date && <p>Hạn thanh toán: {n.due_date}</p>}
              </article>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
