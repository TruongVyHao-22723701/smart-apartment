import { useEffect, useState } from 'react';
import type { components } from '../../api/schema';
import { problemOf, type UiProblem } from '../../app/problems';
import { Button, StatusBadge, formatVnd } from '../../ui';
import { Notices, day, type Api } from '../pay/pay-common';
import { QrImage } from '../qr/QrImage';
import { ClaimForm } from './TransferClaim';

type Intent = components['schemas']['PaymentIntentDto'];
type Receivable = components['schemas']['ReceivableDto'];

const POLL_MS = 5_000;
const OPEN = new Set<Intent['status']>(['pending', 'awaiting_confirmation']);
const STATUS: Record<Intent['status'], [string, 'neutral' | 'warning' | 'success' | 'danger']> = {
  pending: ['Chờ chuyển khoản', 'neutral'],
  awaiting_confirmation: ['Đang chờ xác nhận', 'warning'],
  paid: ['Đã ghi nhận thanh toán', 'success'],
  expired: ['Mã đã hết hạn, hãy tạo mã mới', 'danger'],
  superseded: ['Mã đã được thay bằng mã mới', 'danger'],
};
const time = (iso: string) =>
  new Date(iso).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });

/**
 * PAY-01 (FR-PAY-19): "Thanh toán bằng QR" per period with debt. The VietQR string comes from the server and is drawn
 * here (D-167); "Tôi đã chuyển" opens the transfer report with proof (P0-5): the receipt appears when the bank's webhook
 * is booked or when the accountant confirms the report.
 */
export function QrPayment({
  api,
  unitId,
  onPaid,
}: {
  api: Api;
  unitId: string;
  onPaid: () => void;
}) {
  const [periods, setPeriods] = useState<{ id: string; due: string; amount: number }[]>();
  const [intent, setIntent] = useState<Intent>();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [message, setMessage] = useState('');
  const [reporting, setReporting] = useState(false);

  useEffect(() => {
    let stop = false;
    api.client
      .GET('/receivables', {
        params: { query: { unit_id: unitId, status: 'open', limit: 100 } },
      })
      .then(({ data }) => {
        if (stop) return;
        const by = new Map<string, { id: string; due: string; amount: number }>();
        for (const r of (data?.items ?? []) as Receivable[]) {
          const p = by.get(r.period_id) ?? { id: r.period_id, due: r.due_date, amount: 0 };
          p.amount += r.balance_vnd;
          if (r.due_date > p.due) p.due = r.due_date;
          by.set(r.period_id, p);
        }
        setPeriods([...by.values()].sort((a, b) => a.due.localeCompare(b.due)));
      })
      .catch((e: unknown) => !stop && setProblem(problemOf(e, 'GET')));
    return () => {
      stop = true;
    };
  }, [api, unitId]);

  // Polls while the transfer is open and the page is visible; stops on paid, expired or superseded.
  const intentId = intent?.id;
  const open = intent !== undefined && OPEN.has(intent.status);
  useEffect(() => {
    if (!intentId || !open) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      api.client
        .GET('/payment-intents/{id}', { params: { path: { id: intentId } } })
        .then(({ data }) => {
          if (!data) return;
          setIntent(data);
          if (data.status === 'paid') onPaid();
        })
        .catch(() => undefined); // the next tick tries again
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [api, intentId, open, onPaid]);

  async function act(work: () => Promise<Intent | undefined>) {
    setBusy(true);
    setProblem(null);
    setMessage('');
    try {
      const next = await work();
      if (next) setIntent(next);
    } catch (e) {
      setProblem(problemOf(e));
    } finally {
      setBusy(false);
    }
  }
  const create = (periodId: string) =>
    act(
      async () =>
        (
          await api.client.POST('/units/{id}/payment-intents', {
            params: { path: { id: unitId } },
            body: { period_id: periodId },
          })
        ).data,
    );
  const refresh = (id: string) =>
    act(
      async () =>
        (await api.client.GET('/payment-intents/{id}', { params: { path: { id } } })).data,
    );
  async function copy(label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setMessage(`Đã chép ${label}.`);
    } catch {
      setMessage(`Không chép được, hãy gõ ${label}: ${value}`);
    }
  }

  return (
    <section aria-labelledby="qr-pay-h" className="space-y-3">
      <h2 id="qr-pay-h" className="text-2xl">
        Thanh toán bằng QR
      </h2>
      {periods && periods.length === 0 && <p>Không có kỳ nào cần thanh toán.</p>}
      {periods && periods.length > 0 && !intent && (
        <ul className="space-y-2">
          {periods.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-3">
              <span>
                Kỳ có hạn {day(p.due)}: còn {formatVnd(p.amount)}
              </span>
              <Button variant="secondary" disabled={busy} onClick={() => void create(p.id)}>
                Thanh toán bằng QR
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Notices problem={problem} message={message} />
      {intent && (
        <div className="space-y-4 rounded-control border border-line p-4">
          <p className="flex flex-wrap gap-2">
            <StatusBadge tone={STATUS[intent.status][1]}>{STATUS[intent.status][0]}</StatusBadge>
            {intent.live && <StatusBadge tone="warning">Chế độ thanh toán thật (demo)</StatusBadge>}
          </p>
          {intent.qr_payload && (
            <div className="grid gap-4 sm:grid-cols-[auto_1fr]">
              <QrImage
                value={intent.qr_payload}
                level="L"
                label={`Mã VietQR chuyển ${formatVnd(intent.amount_vnd)}, nội dung ${intent.code}`}
              />
              <dl className="grid gap-2">
                <div>
                  <dt className="text-muted">Ngân hàng</dt>
                  <dd>{intent.bank_name}</dd>
                </div>
                <div>
                  <dt className="text-muted">Số tài khoản</dt>
                  <dd className="flex flex-wrap items-center gap-2">
                    <span className="font-mono">{intent.account_number}</span>
                    <Button
                      variant="secondary"
                      onClick={() => void copy('số tài khoản', intent.account_number)}
                    >
                      Chép
                    </Button>
                  </dd>
                </div>
                <div>
                  <dt className="text-muted">Chủ tài khoản</dt>
                  <dd>{intent.account_name}</dd>
                </div>
                <div>
                  <dt className="text-muted">Số tiền</dt>
                  <dd className="text-xl font-semibold">{formatVnd(intent.amount_vnd)}</dd>
                </div>
                <div>
                  <dt className="text-muted">Nội dung chuyển khoản (bắt buộc)</dt>
                  <dd className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-lg font-semibold">{intent.code}</span>
                    <Button
                      variant="secondary"
                      onClick={() => void copy('nội dung chuyển khoản', intent.code)}
                    >
                      Chép
                    </Button>
                  </dd>
                </div>
                <div>
                  <dt className="text-muted">Hạn dùng mã</dt>
                  <dd>{time(intent.expires_at)}</dd>
                </div>
              </dl>
            </div>
          )}
          {OPEN.has(intent.status) && !reporting && (
            <Button disabled={busy} onClick={() => setReporting(true)}>
              Tôi đã chuyển — gửi minh chứng
            </Button>
          )}
          {OPEN.has(intent.status) && reporting && (
            <ClaimForm
              api={api}
              unitId={unitId}
              intent={intent}
              onSubmitted={() => {
                setReporting(false);
                // refresh() clears the notices when it starts, so the confirmation is set after it.
                void refresh(intent.id).then(() =>
                  setMessage(
                    'Đã gửi báo chuyển khoản. Kế toán sẽ đối chiếu sao kê và xác nhận; bạn sẽ nhận thông báo.',
                  ),
                );
              }}
              onCancel={() => setReporting(false)}
            />
          )}
          {intent.status === 'awaiting_confirmation' && (
            <p role="status">
              Khoản chuyển đang chờ xác nhận: hệ thống tự ghi nhận khi ngân hàng báo tiền vào, hoặc
              Kế toán xác nhận theo minh chứng bạn gửi. Bạn có thể đóng trang này.
            </p>
          )}
          {intent.status === 'paid' && (
            <p role="status" className="font-semibold">
              Đã ghi nhận {formatVnd(intent.amount_vnd)}, biên nhận {intent.receipt_no}.
            </p>
          )}
          {!OPEN.has(intent.status) && (
            <Button variant="secondary" onClick={() => setIntent(undefined)}>
              {intent.status === 'paid' ? 'Xong' : 'Tạo mã mới'}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
