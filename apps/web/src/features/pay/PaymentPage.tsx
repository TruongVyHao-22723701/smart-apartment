import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import type { components } from '../../api/schema';
import { ApiProblem, problemOf, type UiProblem } from '../../app/problems';
import {
  Button,
  DataRegion,
  DataTable,
  LoadMore,
  SelectField,
  TextArea,
  TextField,
  formatVnd,
} from '../../ui';
import {
  BuildingSelect,
  METHOD,
  Notices,
  Screen,
  UnitSelect,
  day,
  methodLabel,
  parseVnd,
  todayVn,
  useAction,
  useApi,
  useBuildings,
  useIdemKey,
  useUnits,
  type Api,
  type Method,
  type Payment,
} from './pay-common';

type S = components['schemas'];
type Item = S['PaymentListItemDto'];
type Receivable = S['ReceivableDto'];

/** UF-K2 (KE-04, KE-05): record a receipt and show its allocation. No edit or delete of a receipt. */
export function PaymentPage() {
  return (
    <Screen title="Ghi thu" roles={['ACCOUNTANT', 'TREASURER']}>
      {() => <Payments />}
    </Screen>
  );
}

const EMPTY = { amount: '', method: 'cash' as Method, reference: '', payer: '' };

function Payments() {
  const api = useApi();
  const scope = useBuildings(api);
  const units = useUnits(api, scope.buildingId);
  const [unitId, setUnitId] = useState('');
  const [form, setForm] = useState({ ...EMPTY, received: todayVn() });
  const [invalid, setInvalid] = useState<Record<string, string>>({});
  const [duplicate, setDuplicate] = useState('');
  const [reason, setReason] = useState('');
  const [result, setResult] = useState<Payment>();
  const [revision, setRevision] = useState(0);
  const action = useAction();
  const idem = useIdemKey();

  const set = (patch: Partial<typeof form>) => {
    setForm((f) => ({ ...f, ...patch }));
    setDuplicate('');
  };
  const amount = parseVnd(form.amount);

  function submit(confirm: boolean) {
    const errors: Record<string, string> = {};
    if (!scope.buildingId) errors.building = 'Chưa có tòa nhà.';
    if (amount === null) errors.amount = 'Nhập số tiền nguyên đồng lớn hơn 0.';
    if (!form.reference.trim()) errors.reference = 'Vui lòng nhập số tham chiếu.';
    if (!form.received || form.received > todayVn())
      errors.received = 'Ngày nhận không được ở tương lai.';
    if (confirm && !reason.trim()) errors.reason = 'Vui lòng nhập lý do.';
    setInvalid(errors);
    if (Object.keys(errors).length > 0 || amount === null) return;
    const body: S['RecordPaymentDto'] = {
      ...(unitId ? { unit_id: unitId } : {}),
      building_id: scope.buildingId,
      amount_vnd: amount,
      method: form.method,
      reference_no: form.reference.trim(),
      received_date: form.received,
      ...(form.payer.trim() ? { payer_name: form.payer.trim() } : {}),
      ...(confirm ? { confirm_duplicate: true, duplicate_reason: reason.trim() } : {}),
    };
    void action.run(async () => {
      try {
        const { data } = await api.client.POST('/payments', {
          body,
          params: { header: { 'Idempotency-Key': idem.for(body) } },
        });
        idem.done();
        setResult(data);
        setDuplicate('');
        setReason('');
        setRevision((n) => n + 1);
      } catch (error) {
        if (error instanceof ApiProblem && error.code === 'PAYMENT_DUPLICATE_WARNING') {
          setDuplicate(error.problem.message);
          return;
        }
        throw error;
      }
    });
  }

  return (
    <>
      <Notices problem={action.problem} />
      {result ? (
        <Receipt
          api={api}
          payment={result}
          unitCode={units.codeOf(result.unit_id)}
          onNext={() => {
            setResult(undefined);
            setForm({ ...EMPTY, received: todayVn() });
            setUnitId('');
          }}
        />
      ) : (
        <form
          noValidate
          aria-label="Ghi thu"
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            submit(false);
          }}
        >
          <BuildingSelect
            scope={scope}
            onChange={() => {
              setUnitId('');
              setDuplicate('');
            }}
          />
          <UnitSelect
            units={units}
            value={unitId}
            emptyLabel="Chưa định danh (không chọn căn)"
            onChange={(id) => {
              setUnitId(id);
              setDuplicate('');
            }}
          />
          <TextField
            label="Số tiền (đồng)"
            inputMode="numeric"
            value={form.amount}
            hint={amount !== null && amount > 0 ? formatVnd(amount) : undefined}
            error={invalid.amount}
            onChange={(e) => set({ amount: e.target.value })}
          />
          <SelectField
            label="Hình thức"
            value={form.method}
            onChange={(e) => set({ method: e.target.value as Method })}
          >
            {Object.entries(METHOD).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </SelectField>
          <TextField
            label="Số tham chiếu (bắt buộc)"
            maxLength={100}
            value={form.reference}
            error={invalid.reference}
            onChange={(e) => set({ reference: e.target.value })}
          />
          <TextField
            label="Ngày nhận"
            type="date"
            max={todayVn()}
            value={form.received}
            error={invalid.received}
            onChange={(e) => set({ received: e.target.value })}
          />
          <TextField
            label="Người nộp (tùy chọn)"
            maxLength={200}
            value={form.payer}
            onChange={(e) => set({ payer: e.target.value })}
          />
          <div className="space-y-3 sm:col-span-2">
            {invalid.building && (
              <p role="alert" className="text-danger-text">
                {invalid.building}
              </p>
            )}
            {duplicate ? (
              <div className="space-y-3 rounded-control border border-warning/50 bg-warning-soft p-4">
                <p role="alert" className="font-medium">
                  Cảnh báo trùng: {duplicate}
                </p>
                <TextArea
                  label="Lý do vẫn ghi"
                  maxLength={500}
                  value={reason}
                  error={invalid.reason}
                  onChange={(e) => setReason(e.target.value)}
                />
                <div className="flex flex-wrap gap-3">
                  <Button variant="secondary" onClick={() => setDuplicate('')}>
                    Hủy
                  </Button>
                  <Button variant="danger" disabled={action.busy} onClick={() => submit(true)}>
                    Vẫn ghi
                  </Button>
                </div>
              </div>
            ) : (
              <Button type="submit" disabled={action.busy}>
                {action.busy ? 'Đang ghi…' : 'Ghi thu'}
              </Button>
            )}
          </div>
        </form>
      )}
      {scope.buildingId && (
        <Recent
          key={`${scope.buildingId}-${revision}`}
          api={api}
          buildingId={scope.buildingId}
          codeOf={units.codeOf}
        />
      )}
    </>
  );
}

function Receipt({
  api,
  payment,
  unitCode,
  onNext,
  nextLabel = 'Ghi tiếp',
}: {
  api: Api;
  payment: Payment;
  unitCode: string;
  onNext: () => void;
  nextLabel?: string;
}) {
  const [names, setNames] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!payment.unit_id) return;
    let stop = false;
    api.client
      .GET('/receivables', {
        params: { query: { unit_id: payment.unit_id, status: 'all', limit: 100 } },
      })
      .then(({ data }) => {
        if (stop) return;
        setNames(
          Object.fromEntries(
            data?.items.map((r: Receivable) => [
              r.id,
              `${r.fee_type_name} · hạn ${day(r.due_date)}`,
            ]) ?? [],
          ),
        );
      })
      // The receipt stays complete without the fee names; the amounts come from the write itself.
      .catch(() => undefined);
    return () => {
      stop = true;
    };
  }, [api, payment]);
  return (
    <section aria-label="Biên nhận" className="space-y-3 rounded-control border border-line p-5">
      <h2 className="text-2xl" role="status">
        Đã ghi thu · Biên nhận {payment.receipt_no}
      </h2>
      <p>
        {formatVnd(payment.amount_vnd)} · {methodLabel(payment.method)} · tham chiếu{' '}
        {payment.reference_no} · ngày {day(payment.received_date)}
      </p>
      {payment.unit_id === null ? (
        <p>Giao dịch chưa định danh: chưa gạch khoản nợ nào, chờ gán vào căn.</p>
      ) : (
        <>
          <p>Căn {unitCode}. Phân bổ theo nợ cũ nhất trước:</p>
          <ul className="list-disc pl-6">
            {payment.allocations.map((a) => (
              <li key={a.receivable_id}>
                {names[a.receivable_id] ?? `Khoản mã ${a.receivable_id}`}: {formatVnd(a.amount_vnd)}
              </li>
            ))}
            {payment.credit_in_vnd > 0 && <li>Dư có +{formatVnd(payment.credit_in_vnd)}</li>}
          </ul>
          <p className="font-semibold">
            Còn nợ: {formatVnd(payment.unit_balance_vnd)} · Dư có:{' '}
            {formatVnd(payment.unit_credit_vnd)}
          </p>
        </>
      )}
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <Button onClick={onNext}>{nextLabel}</Button>
        <Button variant="secondary" onClick={() => window.print()}>
          In biên nhận
        </Button>
        <Link
          to="/adjustments"
          className="py-3 text-accent-strong underline decoration-1 underline-offset-4 hover:decoration-2"
        >
          Đề nghị đảo hoặc điều chỉnh
        </Link>
      </div>
    </section>
  );
}

function Recent({
  api,
  buildingId,
  codeOf,
}: {
  api: Api;
  buildingId: string;
  codeOf: (id: string | null) => string;
}) {
  const [items, setItems] = useState<Item[]>();
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [open, setOpen] = useState<Payment>();

  async function load(cursor?: string) {
    setLoading(true);
    setProblem(null);
    try {
      const { data } = await api.client.GET('/payments', {
        params: { query: { building_id: buildingId, limit: 20, cursor } },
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
    // the parent remounts per building
  }, []);

  async function view(id: string) {
    setProblem(null);
    try {
      const { data } = await api.client.GET('/payments/{id}/receipt', {
        params: { path: { id } },
      });
      setOpen(data);
    } catch (e) {
      setProblem(problemOf(e, 'GET'));
    }
  }

  return (
    <section aria-labelledby="recent-h" className="space-y-3">
      <h2 id="recent-h" className="text-2xl">
        Giao dịch thu gần đây
      </h2>
      <Notices problem={problem} />
      <DataRegion
        state={
          !items
            ? problem
              ? { kind: 'error', message: problem.message, onRetry: () => void load() }
              : { kind: 'loading' }
            : items.length === 0
              ? { kind: 'empty', message: 'Chưa có giao dịch thu ở tòa này.' }
              : { kind: 'ready' }
        }
      >
        <DataTable
          caption="Giao dịch thu"
          rows={items ?? []}
          rowKey={(p) => p.id}
          columns={[
            { key: 'no', header: 'Biên nhận', render: (p) => p.receipt_no },
            { key: 'unit', header: 'Căn', render: (p) => codeOf(p.unit_id) },
            { key: 'amount', header: 'Số tiền', render: (p) => formatVnd(p.amount_vnd) },
            { key: 'date', header: 'Ngày nhận', render: (p) => day(p.received_date) },
            { key: 'ref', header: 'Tham chiếu', render: (p) => p.reference_no },
            {
              key: 'view',
              header: 'Chi tiết',
              render: (p) => (
                <Button variant="secondary" onClick={() => void view(p.id)}>
                  Xem {p.receipt_no}
                </Button>
              ),
            },
          ]}
        />
        <LoadMore nextCursor={next} loading={loading} onLoad={(c) => void load(c)} />
      </DataRegion>
      {open && (
        <Receipt
          api={api}
          payment={open}
          unitCode={codeOf(open.unit_id)}
          onNext={() => setOpen(undefined)}
          nextLabel="Đóng biên nhận"
        />
      )}
    </section>
  );
}
