import { useEffect, useState, type FormEvent } from 'react';
import type { components } from '../../api/schema';
import { problemOf, type UiProblem } from '../../app/problems';
import {
  Button,
  DataRegion,
  LoadMore,
  StatusBadge,
  TextArea,
  TextField,
  formatVnd,
} from '../../ui';
import {
  EVIDENCE_ACCEPT,
  EVIDENCE_HINT,
  Notices,
  day,
  parseVnd,
  todayVn,
  useAction,
  useUpload,
  type Api,
} from '../pay/pay-common';

export type Claim = components['schemas']['PaymentClaimDto'];

export const CLAIM_STATUS: Record<
  Claim['status'],
  [string, 'neutral' | 'warning' | 'success' | 'danger']
> = {
  submitted: ['Chờ Kế toán xác nhận', 'warning'],
  confirmed: ['Đã xác nhận, đã ghi thu', 'success'],
  rejected: ['Bị từ chối', 'danger'],
  withdrawn: ['Đã rút', 'neutral'],
};

/**
 * P0-5 (D-171): "Tôi đã chuyển khoản" with proof. Nothing is booked here: the accountant compares the bank
 * statement and confirms (a receipt) or rejects with a reason; the resident sees the outcome in the history.
 */
export function ClaimForm({
  api,
  unitId,
  intent,
  onSubmitted,
  onCancel,
}: {
  api: Api;
  unitId: string;
  /** The QR request the transfer was made for (prefills the amount and links the code). */
  intent?: { id: string; amount_vnd: number; code: string };
  onSubmitted: (claim: Claim) => void;
  onCancel?: () => void;
}) {
  const files = useUpload(api);
  const { busy, problem, message, run } = useAction();
  const [amount, setAmount] = useState(intent ? String(intent.amount_vnd) : '');
  const [date, setDate] = useState(todayVn());
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  function submit(e: FormEvent) {
    e.preventDefault();
    const amountVnd = parseVnd(amount);
    const found: Record<string, string> = {};
    if (amountVnd === null || amountVnd <= 0)
      found.amount = 'Nhập số tiền đã chuyển (số nguyên đồng).';
    if (!date) found.date = 'Chọn ngày chuyển khoản.';
    else if (date > todayVn()) found.date = 'Ngày chuyển khoản không được ở tương lai.';
    if (!file) found.file = 'Đính kèm ảnh chụp hoặc PDF biên lai chuyển khoản.';
    setErrors(found);
    if (Object.keys(found).length > 0 || amountVnd === null || !file) return;
    void run(async () => {
      const evidence = await files.upload(file, 'evidence', null);
      const { data } = await api.client.POST('/units/{id}/payment-claims', {
        params: { path: { id: unitId } },
        body: {
          amount_vnd: amountVnd,
          transferred_on: date,
          evidence_file_id: evidence,
          ...(intent ? { intent_id: intent.id } : {}),
          ...(reference.trim() ? { bank_reference: reference.trim() } : {}),
          ...(note.trim() ? { note: note.trim() } : {}),
        },
      });
      files.done();
      if (data) onSubmitted(data);
      return 'Đã gửi báo chuyển khoản. Kế toán sẽ đối chiếu sao kê và xác nhận; bạn sẽ nhận thông báo.';
    });
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4 rounded-control border border-line p-4">
      <h3 className="text-xl">Báo đã chuyển khoản{intent ? ` (mã ${intent.code})` : ''}</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="Số tiền đã chuyển (đồng)"
          inputMode="numeric"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          error={errors.amount}
          required
        />
        <TextField
          label="Ngày chuyển khoản"
          type="date"
          max={todayVn()}
          value={date}
          onChange={(e) => setDate(e.target.value)}
          error={errors.date}
          required
        />
        <TextField
          label="Mã giao dịch ngân hàng (nếu có)"
          value={reference}
          maxLength={100}
          onChange={(e) => setReference(e.target.value)}
        />
        <TextField
          label="Minh chứng chuyển khoản"
          type="file"
          accept={EVIDENCE_ACCEPT}
          hint={EVIDENCE_HINT}
          error={errors.file}
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          required
        />
      </div>
      <TextArea
        label="Ghi chú cho Kế toán (tùy chọn)"
        value={note}
        maxLength={500}
        onChange={(e) => setNote(e.target.value)}
      />
      <Notices problem={problem} message={message} />
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={busy}>
          {busy ? 'Đang gửi…' : 'Gửi báo chuyển khoản'}
        </Button>
        {onCancel && (
          <Button variant="secondary" disabled={busy} onClick={onCancel}>
            Hủy
          </Button>
        )}
      </div>
    </form>
  );
}

/** The unit's reports with their outcome (reason of a rejection, receipt of a confirmation). */
export function MyClaims({ api, unitId }: { api: Api; unitId: string }) {
  const [items, setItems] = useState<Claim[]>();
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [open, setOpen] = useState(false);
  const [version, setVersion] = useState(0);

  async function load(cursor?: string) {
    setLoading(true);
    setProblem(null);
    try {
      const { data } = await api.client.GET('/units/{id}/payment-claims', {
        params: { path: { id: unitId }, query: { limit: 10, cursor } },
      });
      setItems((old) => [...(cursor ? (old ?? []) : []), ...(data?.items ?? [])]);
      setNext(data?.next_cursor ?? null);
    } catch (e) {
      setProblem(problemOf(e, 'GET'));
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void load();
    // reloads after a new report; the parent remounts per unit
  }, [version]);

  return (
    <section aria-labelledby="claims-h" className="space-y-3">
      <h2 id="claims-h" className="text-2xl">
        Báo chuyển khoản
      </h2>
      <p className="text-muted">
        Đã chuyển khoản mà không dùng mã QR, hoặc chuyển xong chưa thấy ghi nhận? Gửi minh chứng để
        Kế toán xác nhận.
      </p>
      {open ? (
        <ClaimForm
          api={api}
          unitId={unitId}
          onSubmitted={() => {
            setOpen(false);
            setVersion((v) => v + 1);
          }}
          onCancel={() => setOpen(false)}
        />
      ) : (
        <Button variant="secondary" onClick={() => setOpen(true)}>
          Báo đã chuyển khoản
        </Button>
      )}
      <DataRegion
        state={
          !items
            ? problem
              ? { kind: 'error', message: problem.message, onRetry: () => void load() }
              : { kind: 'loading' }
            : items.length === 0
              ? { kind: 'empty', message: 'Chưa có báo chuyển khoản nào.' }
              : { kind: 'ready' }
        }
      >
        <ul className="space-y-3">
          {(items ?? []).map((c) => (
            <li key={c.id} className="space-y-1 rounded-control border border-line p-3">
              <p className="flex flex-wrap items-center gap-2">
                <StatusBadge tone={CLAIM_STATUS[c.status][1]}>
                  {CLAIM_STATUS[c.status][0]}
                </StatusBadge>
                <span className="font-semibold">{formatVnd(c.amount_vnd)}</span>
                <span>chuyển ngày {day(c.transferred_on)}</span>
                {c.intent_code && <span className="font-mono">mã {c.intent_code}</span>}
              </p>
              {c.bank_reference && <p className="text-muted">Mã giao dịch: {c.bank_reference}</p>}
              {c.status === 'confirmed' && (
                <p>
                  Đã ghi thu {formatVnd(c.receipt_amount_vnd ?? c.amount_vnd)}, biên nhận{' '}
                  {c.receipt_no}.
                </p>
              )}
              {c.status === 'rejected' && (
                <p className="text-danger-text">Lý do từ chối: {c.decision_note}</p>
              )}
              {c.status === 'confirmed' && c.decision_note && (
                <p className="text-muted">Ghi chú của Kế toán: {c.decision_note}</p>
              )}
            </li>
          ))}
        </ul>
        <LoadMore
          nextCursor={next}
          loading={loading}
          error={problem?.message}
          onLoad={(cur) => void load(cur)}
        />
      </DataRegion>
    </section>
  );
}
