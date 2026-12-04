import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { components } from '../../api/schema';
import { problemOf, type UiProblem } from '../../app/problems';
import {
  Button,
  DataRegion,
  LoadMore,
  ReasonDialog,
  SelectField,
  StatusBadge,
  TextArea,
  TextField,
  formatVietnamDate,
  formatVnd,
} from '../../ui';
import {
  BuildingSelect,
  EVIDENCE_ACCEPT,
  EVIDENCE_HINT,
  Notices,
  Screen,
  UnitSelect,
  day,
  parseVnd,
  useAction,
  useApi,
  useBuildings,
  useIdemKey,
  useUnits,
  useUpload,
  type Api,
} from './pay-common';

type S = components['schemas'];
type Adjustment = S['AdjustmentDto'];
type Kind = 'adjust_notice' | 'reverse_payment' | 'move_payment' | 'refund';

const KIND: Record<string, string> = {
  adjust_notice: 'Điều chỉnh thông báo phí đã phát hành',
  reverse_payment: 'Đảo giao dịch thu',
  move_payment: 'Chuyển giao dịch sang căn đúng',
  refund: 'Hoàn tiền từ Dư có',
  negative_to_credit: 'Chuyển công nợ âm thành Dư có',
};
const STATUS: Record<string, string> = {
  pending: 'Chờ BQL duyệt',
  pending_bqt: 'Chờ Ban quản trị duyệt',
  approved: 'Đã duyệt và ghi sổ',
  rejected: 'Từ chối',
  cancelled: 'Đã hủy',
};
const REQUESTERS = ['ACCOUNTANT', 'TREASURER'];

/** UF-K5 (KE-09) request and refund; BL-06 / BT-02 decision. The maker never approves (server rule). */
export function AdjustmentPage() {
  return (
    <Screen title="Điều chỉnh và hoàn tiền" roles={[...REQUESTERS, 'BQL_HEAD', 'BQT_REP']}>
      {(can) => <Adjustments can={can} />}
    </Screen>
  );
}

function Adjustments({ can }: { can: (...r: string[]) => boolean }) {
  const api = useApi();
  const [revision, setRevision] = useState(0);
  return (
    <>
      {can(...REQUESTERS) && <RequestForm api={api} onCreated={() => setRevision((n) => n + 1)} />}
      <AdjustmentList api={api} can={can} revision={revision} />
    </>
  );
}

function RequestForm({ api, onCreated }: { api: Api; onCreated: () => void }) {
  const scope = useBuildings(api);
  const units = useUnits(api, scope.buildingId);
  const [kind, setKind] = useState<Kind>('adjust_notice');
  const [unitId, setUnitId] = useState('');
  const [targetUnit, setTargetUnit] = useState('');
  const [notices, setNotices] = useState<S['NoticeSummaryDto'][]>([]);
  const [noticeId, setNoticeId] = useState('');
  const [lines, setLines] = useState<S['NoticeLineDto'][]>([]);
  const [receivables, setReceivables] = useState<S['ReceivableDto'][]>([]);
  const [receivableId, setReceivableId] = useState('');
  const [payments, setPayments] = useState<S['PaymentListItemDto'][]>([]);
  const [txnId, setTxnId] = useState('');
  const [credit, setCredit] = useState<S['UnitCreditDto']>();
  const [direction, setDirection] = useState<'down' | 'up'>('down');
  const [amountText, setAmountText] = useState('');
  const [reason, setReason] = useState('');
  const [file, setFile] = useState<File>();
  const [invalid, setInvalid] = useState('');
  const [formKey, setFormKey] = useState(0);
  const action = useAction();
  const idem = useIdemKey();
  const files = useUpload(api);

  // Targets of the chosen unit; every dependent choice is cleared first.
  useEffect(() => {
    setNotices([]);
    setNoticeId('');
    setReceivables([]);
    setPayments([]);
    setTxnId('');
    setCredit(undefined);
    if (!unitId) return;
    let stop = false;
    const fail = (e: unknown) => !stop && action.setProblem(problemOf(e, 'GET'));
    if (kind === 'adjust_notice') {
      Promise.all([
        api.client.GET('/fee-notices', {
          params: { query: { unit_id: unitId, status: 'issued', limit: 100 } },
        }),
        api.client.GET('/receivables', {
          params: { query: { unit_id: unitId, status: 'all', limit: 100 } },
        }),
      ])
        .then(([n, r]) => {
          if (stop) return;
          setNotices(n.data?.items ?? []);
          setReceivables(r.data?.items ?? []);
        })
        .catch(fail);
    } else if (kind === 'refund') {
      api.client
        .GET('/units/{id}/credit', { params: { path: { id: unitId } } })
        .then(({ data }) => !stop && setCredit(data))
        .catch(fail);
    } else {
      api.client
        .GET('/payments', { params: { query: { building_id: scope.buildingId, limit: 100 } } })
        .then(({ data }) => {
          if (!stop) setPayments(data?.items.filter((p) => p.unit_id === unitId) ?? []);
        })
        .catch(fail);
    }
    return () => {
      stop = true;
    };
    // reload only when the target changes
  }, [api, kind, unitId, formKey]);

  useEffect(() => {
    setLines([]);
    setReceivableId('');
    if (!noticeId) return;
    let stop = false;
    api.client
      .GET('/fee-notices/{id}', { params: { path: { id: noticeId } } })
      .then(({ data }) => !stop && setLines(data?.lines ?? []))
      .catch((e: unknown) => !stop && action.setProblem(problemOf(e, 'GET')));
    return () => {
      stop = true;
    };
    // reload only when the notice changes
  }, [api, noticeId]);

  /*
   * A notice line maps to the receivable of the same period and fee type. When a period holds two
   * receivables of one fee type (a replaced notice), only the one with the line's amount is offered.
   */
  const period = notices.find((n) => n.id === noticeId)?.period_id;
  const options = receivables.filter(
    (r) =>
      r.period_id === period &&
      lines.some((l) => l.fee_type_id === r.fee_type_id && l.amount_vnd === r.original_vnd),
  );

  function submit(e: FormEvent) {
    e.preventDefault();
    setInvalid('');
    const needsAmount = kind === 'adjust_notice' || kind === 'refund';
    const amount = parseVnd(amountText);
    if (!unitId) return setInvalid('Chọn căn.');
    if (kind === 'adjust_notice' && !noticeId) return setInvalid('Chọn thông báo phí.');
    if (kind === 'adjust_notice' && lines.length > 1 && !receivableId)
      return setInvalid('Chọn khoản cần điều chỉnh.');
    if ((kind === 'reverse_payment' || kind === 'move_payment') && !txnId)
      return setInvalid('Chọn giao dịch thu.');
    if (kind === 'move_payment' && !targetUnit) return setInvalid('Chọn căn đúng.');
    if (needsAmount && (amount === null || amount < 0))
      return setInvalid('Nhập số tiền nguyên đồng lớn hơn 0.');
    if (!reason.trim()) return setInvalid('Vui lòng nhập lý do.');
    if (!file) return setInvalid('Vui lòng đính kèm chứng cứ.');
    void action.run(async () => {
      const evidence = await files.upload(file, 'evidence', scope.buildingId);
      const base = { reason: reason.trim(), evidence_file_id: evidence };
      if (kind === 'refund') {
        const body = { ...base, amount_vnd: amount as number };
        await api.client.POST('/units/{id}/refund-requests', {
          params: {
            path: { id: unitId },
            header: { 'Idempotency-Key': idem.for({ unitId, ...body }) },
          },
          body,
        });
      } else {
        const body: S['CreateAdjustmentDto'] =
          kind === 'adjust_notice'
            ? {
                ...base,
                kind,
                unit_id: unitId,
                target_notice_id: noticeId,
                ...(receivableId ? { target_receivable_id: receivableId } : {}),
                amount_vnd: (direction === 'down' ? -1 : 1) * (amount as number),
              }
            : {
                ...base,
                kind,
                target_txn_id: txnId,
                unit_id: kind === 'move_payment' ? targetUnit : unitId,
              };
        await api.client.POST('/adjustments', {
          params: { header: { 'Idempotency-Key': idem.for(body) } },
          body,
        });
      }
      idem.done();
      files.done();
      setAmountText('');
      setReason('');
      setFile(undefined);
      setFormKey((n) => n + 1);
      onCreated();
      return 'Đã gửi đề nghị, chờ người khác duyệt. Số dư chưa thay đổi.';
    });
  }

  return (
    <section aria-labelledby="new-h" className="space-y-4">
      <h2 id="new-h" className="text-2xl">
        Lập đề nghị
      </h2>
      <Notices problem={action.problem} message={action.message} />
      <form noValidate onSubmit={submit} aria-label="Lập đề nghị" className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            label="Loại đề nghị"
            value={kind}
            onChange={(e) => {
              setKind(e.target.value as Kind);
              setAmountText('');
              setInvalid('');
            }}
          >
            {(['adjust_notice', 'reverse_payment', 'move_payment', 'refund'] as const).map((k) => (
              <option key={k} value={k}>
                {KIND[k]}
              </option>
            ))}
          </SelectField>
          <BuildingSelect
            scope={scope}
            onChange={() => {
              setUnitId('');
              setTargetUnit('');
            }}
          />
          <UnitSelect
            units={units}
            value={unitId}
            label={kind === 'move_payment' ? 'Căn đang ghi giao dịch' : 'Căn'}
            onChange={setUnitId}
          />
          {kind === 'adjust_notice' && (
            <>
              <SelectField
                label="Thông báo phí đã phát hành"
                value={noticeId}
                onChange={(e) => setNoticeId(e.target.value)}
              >
                <option value="">Chọn thông báo</option>
                {notices.map((n) => (
                  <option key={n.id} value={n.id}>
                    Thông báo #{n.id} · {formatVnd(n.total_vnd)}
                    {n.due_date ? ` · hạn ${day(n.due_date)}` : ''}
                  </option>
                ))}
              </SelectField>
              {lines.length > 1 && (
                <SelectField
                  label="Khoản cần điều chỉnh"
                  value={receivableId}
                  onChange={(e) => setReceivableId(e.target.value)}
                >
                  <option value="">Chọn khoản</option>
                  {options.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.fee_type_name} · {formatVnd(r.original_vnd)} · còn nợ{' '}
                      {formatVnd(r.balance_vnd)}
                    </option>
                  ))}
                </SelectField>
              )}
              <SelectField
                label="Hướng điều chỉnh"
                value={direction}
                onChange={(e) => setDirection(e.target.value as 'down' | 'up')}
              >
                <option value="down">Giảm nợ</option>
                <option value="up">Tăng nợ</option>
              </SelectField>
            </>
          )}
          {(kind === 'reverse_payment' || kind === 'move_payment') && (
            <SelectField
              label="Giao dịch thu"
              value={txnId}
              hint="Trong 100 giao dịch gần nhất của tòa."
              onChange={(e) => setTxnId(e.target.value)}
            >
              <option value="">Chọn giao dịch</option>
              {payments.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.receipt_no} · {formatVnd(p.amount_vnd)} · {day(p.received_date)}
                </option>
              ))}
            </SelectField>
          )}
          {kind === 'move_payment' && (
            <UnitSelect
              units={units}
              value={targetUnit}
              label="Căn đúng"
              onChange={setTargetUnit}
            />
          )}
          {(kind === 'adjust_notice' || kind === 'refund') && (
            <TextField
              label={kind === 'refund' ? 'Số tiền hoàn (đồng)' : 'Số tiền điều chỉnh (đồng)'}
              inputMode="numeric"
              value={amountText}
              onChange={(e) => setAmountText(e.target.value)}
            />
          )}
        </div>
        {kind === 'refund' && credit && (
          <p>
            Dư có: {formatVnd(credit.credit_vnd)} · Còn nợ: {formatVnd(credit.receivable_vnd)}. Dư
            có bù vào nợ trước, chỉ hoàn phần còn lại.
          </p>
        )}
        <TextArea
          label="Lý do (bắt buộc, không ghi dữ liệu cá nhân)"
          maxLength={1000}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
        <TextField
          key={formKey}
          type="file"
          label={kind === 'refund' ? 'Chứng từ chi (bắt buộc)' : 'Chứng cứ (bắt buộc)'}
          accept={EVIDENCE_ACCEPT}
          hint={EVIDENCE_HINT}
          onChange={(e) => setFile(e.target.files?.[0])}
        />
        {invalid && (
          <p role="alert" className="text-danger-text">
            {invalid}
          </p>
        )}
        <Button type="submit" disabled={action.busy}>
          {action.busy ? 'Đang gửi…' : 'Gửi đề nghị'}
        </Button>
      </form>
    </section>
  );
}

function AdjustmentList({
  api,
  can,
  revision,
}: {
  api: Api;
  can: (...r: string[]) => boolean;
  revision: number;
}) {
  const [status, setStatus] = useState<'all' | Adjustment['status']>('all');
  const [items, setItems] = useState<Adjustment[]>();
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [readProblem, setReadProblem] = useState<UiProblem | null>(null);
  const [rejecting, setRejecting] = useState('');
  const [reload, setReload] = useState(0);
  const action = useAction();
  const idem = useIdemKey();
  const generation = useRef(0);

  async function load(cursor?: string) {
    const mine = cursor ? generation.current : ++generation.current;
    setLoading(true);
    setReadProblem(null);
    try {
      const { data } = await api.client.GET('/adjustments', {
        params: { query: { status: status as 'all', limit: 20, cursor } },
      });
      if (mine !== generation.current) return;
      setItems((old) => [...(cursor ? (old ?? []) : []), ...(data?.items ?? [])]);
      setNext(data?.next_cursor ?? null);
    } catch (e) {
      if (mine === generation.current) setReadProblem(problemOf(e, 'GET'));
    } finally {
      if (mine === generation.current) setLoading(false);
    }
  }
  useEffect(() => {
    setItems(undefined);
    void load();
    // load reads the current filter
  }, [api, status, revision, reload]);

  const mayDecide = (a: Adjustment) =>
    (a.status === 'pending' && can('BQL_HEAD')) || (a.status === 'pending_bqt' && can('BQT_REP'));

  function decide(id: string, reason?: string) {
    void action.run(async () => {
      const header = { 'Idempotency-Key': idem.for({ id, reason }) };
      try {
        if (reason === undefined)
          await api.client.POST('/adjustments/{id}/approve', {
            params: { path: { id }, header },
          });
        else
          await api.client.POST('/adjustments/{id}/reject', {
            params: { path: { id }, header },
            body: { reason },
          });
        idem.done();
        setRejecting('');
      } finally {
        // A conflict means someone else moved the request: show the current state either way.
        setReload((n) => n + 1);
      }
      return reason === undefined ? 'Đã duyệt bước hiện tại.' : 'Đã từ chối đề nghị.';
    });
  }

  return (
    <section aria-labelledby="list-h" className="space-y-3">
      <h2 id="list-h" className="text-2xl">
        Danh sách đề nghị
      </h2>
      <SelectField
        label="Trạng thái"
        value={status}
        onChange={(e) => setStatus(e.target.value as typeof status)}
      >
        <option value="all">Tất cả</option>
        {Object.entries(STATUS).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </SelectField>
      <Notices problem={action.problem ?? readProblem} message={action.message} />
      <DataRegion
        state={
          !items
            ? readProblem
              ? { kind: 'error', message: readProblem.message, onRetry: () => void load() }
              : { kind: 'loading' }
            : // The server filters after paging, so an empty page can still have a next one.
              items.length === 0 && !next
              ? { kind: 'empty', message: 'Không có đề nghị nào ở trạng thái này.' }
              : { kind: 'ready' }
        }
      >
        <ul className="divide-y divide-line rounded-control border border-line">
          {items?.map((a) => (
            <li key={a.id} className="space-y-2 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="font-medium">
                  #{a.id} · {KIND[a.kind] ?? a.kind}
                </p>
                <StatusBadge tone={a.status === 'approved' ? 'success' : 'neutral'}>
                  {STATUS[a.status] ?? a.status}
                </StatusBadge>
              </div>
              <p>
                Căn mã {a.unit_id}
                {a.amount_vnd === null ? '' : ` · ${formatVnd(a.amount_vnd)}`}
                {a.target_notice_id ? ` · thông báo #${a.target_notice_id}` : ''}
                {a.target_txn_id ? ` · giao dịch mã ${a.target_txn_id}` : ''}
                {' · lập ngày '}
                {formatVietnamDate(a.created_at)}
              </p>
              <p>Lý do: {a.reason}</p>
              <p>
                <a
                  className="text-accent-strong underline decoration-1 underline-offset-4 hover:decoration-2"
                  href={`/api/v1/files/${a.evidence_file_id}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Xem chứng cứ đề nghị #{a.id}
                </a>
              </p>
              {a.credit_in_vnd > 0 && <p>Chuyển thành Dư có: {formatVnd(a.credit_in_vnd)}</p>}
              {mayDecide(a) && (
                <div className="flex flex-wrap gap-3">
                  <Button disabled={action.busy} onClick={() => decide(a.id)}>
                    Duyệt đề nghị #{a.id}
                  </Button>
                  <Button
                    variant="danger"
                    disabled={action.busy}
                    onClick={() => setRejecting(a.id)}
                  >
                    Từ chối đề nghị #{a.id}
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
        <LoadMore nextCursor={next} loading={loading} onLoad={(c) => void load(c)} />
      </DataRegion>
      <ReasonDialog
        open={!!rejecting}
        title={`Từ chối đề nghị #${rejecting}`}
        pending={action.busy}
        error={action.problem?.message}
        onClose={() => setRejecting('')}
        onConfirm={(reason) => decide(rejecting, reason)}
      />
    </section>
  );
}
