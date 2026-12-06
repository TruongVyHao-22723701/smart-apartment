import { useEffect, useState } from 'react';
import { ApiProblem, problemOf, type UiProblem } from '../../app/problems';
import {
  Button,
  DataRegion,
  DataTable,
  LoadMore,
  ReasonDialog,
  SelectField,
  StatusBadge,
  TextField,
  formatVnd,
} from '../../ui';
import { CLAIM_STATUS, type Claim } from '../debt/TransferClaim';
import {
  Notices,
  Screen,
  day,
  parseVnd,
  todayVn,
  useAction,
  useApi,
  useIdemKey,
  type Api,
} from './pay-common';

const STATUSES = ['submitted', 'confirmed', 'rejected', 'all'] as const;
const STATUS_LABEL: Record<(typeof STATUSES)[number], string> = {
  submitted: 'Chờ xác nhận',
  confirmed: 'Đã xác nhận',
  rejected: 'Đã từ chối',
  all: 'Tất cả',
};

/**
 * P0-5 (D-171): the accountant/treasurer queue of transfers residents reported. Confirming books a normal receipt
 * (same path as "Ghi thu": duplicate warning, oldest debt first); rejecting needs a reason the resident sees.
 */
export function ClaimsPage() {
  return (
    <Screen title="Chờ xác nhận chuyển khoản" roles={['ACCOUNTANT', 'TREASURER']}>
      {() => <Claims />}
    </Screen>
  );
}

function Claims() {
  const api = useApi();
  const [status, setStatus] = useState<(typeof STATUSES)[number]>('submitted');
  const [unitCode, setUnitCode] = useState('');
  const [applied, setApplied] = useState('');
  const [items, setItems] = useState<Claim[]>();
  const [total, setTotal] = useState(0);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [selected, setSelected] = useState<Claim | null>(null);

  async function load(cursor?: string) {
    setLoading(true);
    setProblem(null);
    try {
      const { data } = await api.client.GET('/payment-claims', {
        params: {
          query: { status, limit: 20, cursor, ...(applied ? { unit_code: applied } : {}) },
        },
      });
      setItems((old) => [...(cursor ? (old ?? []) : []), ...(data?.items ?? [])]);
      setNext(data?.next_cursor ?? null);
      setTotal(data?.submitted_total ?? 0);
    } catch (e) {
      setProblem(problemOf(e, 'GET'));
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    setItems(undefined);
    void load();
  }, [status, applied]);

  const updated = (c: Claim) => {
    setSelected(c);
    setItems((old) => old?.map((i) => (i.id === c.id ? c : i)));
    if (c.status !== 'submitted') setTotal((n) => Math.max(0, n - 1));
  };

  return (
    <div className="space-y-6">
      <p>
        Đang chờ xác nhận: <strong>{total}</strong> báo chuyển khoản. Đối chiếu với sao kê ngân hàng
        trước khi xác nhận.
      </p>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          setApplied(unitCode.trim());
        }}
      >
        <SelectField
          label="Trạng thái"
          value={status}
          onChange={(e) => setStatus(e.target.value as (typeof STATUSES)[number])}
        >
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </SelectField>
        <TextField label="Mã căn" value={unitCode} onChange={(e) => setUnitCode(e.target.value)} />
        <Button type="submit" variant="secondary">
          Lọc
        </Button>
      </form>
      <DataRegion
        state={
          !items
            ? problem
              ? { kind: 'error', message: problem.message, onRetry: () => void load() }
              : { kind: 'loading' }
            : items.length === 0
              ? { kind: 'empty', message: 'Không có báo chuyển khoản nào khớp bộ lọc.' }
              : { kind: 'ready' }
        }
      >
        <DataTable
          caption="Báo chuyển khoản của cư dân"
          rows={items ?? []}
          rowKey={(c) => c.id}
          columns={[
            {
              key: 'unit',
              header: 'Căn',
              render: (c) => (
                <button
                  type="button"
                  className="min-h-12 text-left font-semibold text-accent-strong underline underline-offset-4"
                  onClick={() => setSelected(c)}
                  aria-label={`Xem chi tiết báo chuyển khoản căn ${c.unit_code}, ${formatVnd(c.amount_vnd)}`}
                >
                  {c.unit_code}
                </button>
              ),
            },
            { key: 'amount', header: 'Số tiền báo', render: (c) => formatVnd(c.amount_vnd) },
            { key: 'date', header: 'Ngày chuyển', render: (c) => day(c.transferred_on) },
            {
              key: 'ref',
              header: 'Mã giao dịch',
              render: (c) => c.bank_reference ?? c.intent_code ?? '—',
            },
            {
              key: 'status',
              header: 'Trạng thái',
              render: (c) => (
                <StatusBadge tone={CLAIM_STATUS[c.status][1]}>
                  {CLAIM_STATUS[c.status][0]}
                </StatusBadge>
              ),
            },
            {
              key: 'act',
              header: 'Xử lý',
              render: (c) => (
                <Button variant="secondary" onClick={() => setSelected(c)}>
                  Chi tiết
                </Button>
              ),
            },
          ]}
        />
        <LoadMore
          nextCursor={next}
          loading={loading}
          error={problem?.message}
          onLoad={(cur) => void load(cur)}
        />
      </DataRegion>
      {selected && (
        <ClaimDetail
          key={selected.id}
          api={api}
          claim={selected}
          onChange={updated}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}

function ClaimDetail({
  api,
  claim,
  onChange,
  onClose,
}: {
  api: Api;
  claim: Claim;
  onChange: (c: Claim) => void;
  onClose: () => void;
}) {
  const { busy, problem, message, run, setProblem } = useAction();
  const idem = useIdemKey();
  const [amount, setAmount] = useState(String(claim.amount_vnd));
  const [date, setDate] = useState(claim.transferred_on);
  const [reference, setReference] = useState(claim.bank_reference ?? '');
  const [note, setNote] = useState('');
  const [duplicate, setDuplicate] = useState<string | null>(null);
  const [dupReason, setDupReason] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const fileUrl = `/api/v1/files/${claim.evidence_file_id}`;
  const open = claim.status === 'submitted';

  function confirm() {
    const amountVnd = parseVnd(amount);
    if (amountVnd === null || amountVnd <= 0) {
      setProblem({ message: 'Nhập số tiền thực nhận theo sao kê (số nguyên đồng).' });
      return;
    }
    if (duplicate && dupReason.trim() === '') {
      setProblem({ message: 'Cần lý do khi ghi dù cảnh báo trùng.' });
      return;
    }
    const body = {
      amount_vnd: amountVnd,
      received_date: date,
      ...(reference.trim() ? { reference_no: reference.trim() } : {}),
      ...(note.trim() ? { note: note.trim() } : {}),
      ...(duplicate ? { confirm_duplicate: true, duplicate_reason: dupReason.trim() } : {}),
    };
    void run(async () => {
      try {
        const { data } = await api.client.POST('/payment-claims/{id}/confirm', {
          params: { path: { id: claim.id }, header: { 'Idempotency-Key': idem.for(body) } },
          body,
        });
        idem.done();
        if (data) onChange(data);
        return `Đã xác nhận và ghi biên nhận ${data?.receipt_no ?? ''}.`;
      } catch (error) {
        if (error instanceof ApiProblem && error.code === 'PAYMENT_DUPLICATE_WARNING') {
          setDuplicate(error.problem.message);
          return;
        }
        throw error;
      }
    });
  }

  function reject(reason: string) {
    void run(async () => {
      const { data } = await api.client.POST('/payment-claims/{id}/reject', {
        params: { path: { id: claim.id } },
        body: { reason },
      });
      setRejecting(false);
      if (data) onChange(data);
      return 'Đã từ chối; cư dân nhận được lý do.';
    });
  }

  return (
    <section
      aria-labelledby="claim-detail-h"
      className="space-y-4 rounded-control border border-line p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="claim-detail-h" className="text-2xl">
          Báo chuyển khoản căn {claim.unit_code}
        </h2>
        <Button variant="secondary" onClick={onClose}>
          Đóng
        </Button>
      </div>
      <dl className="grid gap-2 sm:grid-cols-2">
        <div>
          <dt className="text-muted">Trạng thái</dt>
          <dd>
            <StatusBadge tone={CLAIM_STATUS[claim.status][1]}>
              {CLAIM_STATUS[claim.status][0]}
            </StatusBadge>
          </dd>
        </div>
        <div>
          <dt className="text-muted">Số tiền cư dân báo</dt>
          <dd className="text-xl font-semibold">{formatVnd(claim.amount_vnd)}</dd>
        </div>
        <div>
          <dt className="text-muted">Ngày chuyển</dt>
          <dd>{day(claim.transferred_on)}</dd>
        </div>
        <div>
          <dt className="text-muted">Mã giao dịch / mã QR</dt>
          <dd className="font-mono">
            {[claim.bank_reference, claim.intent_code].filter(Boolean).join(' · ') || '—'}
          </dd>
        </div>
        {claim.note && (
          <div className="sm:col-span-2">
            <dt className="text-muted">Ghi chú của cư dân</dt>
            <dd>{claim.note}</dd>
          </div>
        )}
        {claim.receipt_no && (
          <div>
            <dt className="text-muted">Biên nhận</dt>
            <dd>
              {claim.receipt_no} · {formatVnd(claim.receipt_amount_vnd ?? 0)}
            </dd>
          </div>
        )}
        {claim.decision_note && (
          <div>
            <dt className="text-muted">
              {claim.status === 'rejected' ? 'Lý do từ chối' : 'Ghi chú xử lý'}
            </dt>
            <dd>{claim.decision_note}</dd>
          </div>
        )}
      </dl>
      <div className="space-y-2">
        <h3 className="text-xl">Minh chứng</h3>
        {imageFailed ? (
          <p>Tệp không phải ảnh (có thể là PDF).</p>
        ) : (
          <img
            src={fileUrl}
            alt={`Minh chứng chuyển khoản căn ${claim.unit_code}`}
            className="max-h-96 rounded-control border border-line"
            onError={() => setImageFailed(true)}
          />
        )}
        <a
          className="text-accent-strong underline decoration-1 underline-offset-4 hover:decoration-2"
          href={fileUrl}
          target="_blank"
          rel="noreferrer"
        >
          Mở minh chứng trong tab mới
        </a>
      </div>
      {claim.intent_paid && (
        <p role="alert" className="text-danger-text">
          Mã QR này đã được ghi thu tự động khi ngân hàng báo tiền vào. Không xác nhận lần nữa; hãy
          từ chối với lý do "đã ghi thu".
        </p>
      )}
      {open && (
        <div className="space-y-4">
          <h3 className="text-xl">Xác nhận theo sao kê</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="Số tiền thực nhận (đồng)"
              inputMode="numeric"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
            <TextField
              label="Ngày tiền vào tài khoản"
              type="date"
              max={todayVn()}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
            <TextField
              label="Chứng từ / mã giao dịch sao kê"
              value={reference}
              maxLength={100}
              onChange={(e) => setReference(e.target.value)}
              hint="Để trống: dùng mã cư dân khai hoặc mã báo."
            />
            <TextField
              label="Ghi chú (tùy chọn)"
              value={note}
              maxLength={500}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
          {duplicate && (
            <div className="space-y-2 rounded-control border border-danger p-3">
              <p role="alert" className="text-danger-text">
                Cảnh báo trùng: {duplicate}
              </p>
              <TextField
                label="Lý do vẫn ghi thu"
                value={dupReason}
                maxLength={500}
                onChange={(e) => setDupReason(e.target.value)}
              />
            </div>
          )}
          <div className="flex flex-wrap gap-3">
            <Button disabled={busy} onClick={confirm}>
              {duplicate ? 'Vẫn xác nhận và ghi thu' : 'Xác nhận và ghi thu'}
            </Button>
            <Button variant="danger" disabled={busy} onClick={() => setRejecting(true)}>
              Từ chối
            </Button>
          </div>
        </div>
      )}
      <Notices problem={problem} message={message} />
      <ReasonDialog
        open={rejecting}
        title="Từ chối báo chuyển khoản"
        onClose={() => setRejecting(false)}
        onConfirm={reject}
        pending={busy}
        error={problem?.message}
        maxLength={500}
      />
    </section>
  );
}
