import { useEffect, useRef, useState } from 'react';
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
  formatVnd,
} from '../../ui';
import {
  BuildingSelect,
  Notices,
  Screen,
  parseVnd,
  useAction,
  useApi,
  useBuildings,
  useIdemKey,
  useUnits,
  type Api,
} from '../pay/pay-common';
import { NOTICE_LABEL, NOTICE_STATUS, type Notice, type NoticeSummary } from './fee-common';

type S = components['schemas'];
type Can = (...r: string[]) => boolean;
type Step = 'submit' | 'review' | 'approve' | 'approve-bqt' | 'issue';
const DRAFTERS = ['ACCOUNTANT', 'TREASURER'];

/**
 * DEMO-06, first branch (FR-PAY-12): an issued notice with no collection is replaced by a draft that
 * goes through its own approval chain. A collected notice is refused by the server: use an adjustment.
 */
export function ReplacementPage() {
  return (
    <Screen title="Thay thế thông báo phí" roles={[...DRAFTERS, 'BQL_HEAD', 'BQT_REP']}>
      {(can) => <Replacements can={can} />}
    </Screen>
  );
}

function Replacements({ can }: { can: Can }) {
  const api = useApi();
  const scope = useBuildings(api);
  const units = useUnits(api, scope.buildingId);
  const [periods, setPeriods] = useState<S['BillingPeriodDto'][]>();
  const [periodId, setPeriodId] = useState('');
  const [items, setItems] = useState<NoticeSummary[]>();
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [readProblem, setReadProblem] = useState<UiProblem | null>(null);
  const [selected, setSelected] = useState('');
  const [revision, setRevision] = useState(0);
  const action = useAction();
  const idem = useIdemKey();
  const generation = useRef(0);
  // A role that cannot name any building (BQT) lists every building it may see.
  const noBuildings = scope.buildings?.length === 0;

  useEffect(() => {
    let stop = false;
    api.client
      .GET('/billing-periods')
      .then(({ data }) => {
        if (stop) return;
        setPeriods(data?.items ?? []);
        setPeriodId((cur) => cur || data?.items[0]?.id || '');
      })
      .catch((e: unknown) => !stop && setReadProblem(problemOf(e, 'GET')));
    return () => {
      stop = true;
    };
  }, [api]);

  async function load(cursor?: string) {
    const mine = cursor ? generation.current : ++generation.current;
    setLoading(true);
    setReadProblem(null);
    try {
      const { data } = await api.client.GET('/fee-notices', {
        params: {
          query: {
            period_id: periodId,
            building_id: scope.buildingId || undefined,
            limit: 50,
            cursor,
          },
        },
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
    if (periodId && (scope.buildingId || noBuildings)) void load();
    // load reads the current scope
  }, [api, periodId, scope.buildingId, noBuildings, revision]);

  function replace(id: string) {
    void action.run(async () => {
      const { data } = await api.client.POST('/fee-notices/{id}/replacement', {
        params: { path: { id }, header: { 'Idempotency-Key': idem.for({ replace: id }) } },
      });
      idem.done();
      if (data) setSelected(data.id);
      setRevision((n) => n + 1);
      return 'Đã lập bản dự thảo thay thế. Thông báo cũ vẫn hiệu lực đến khi phát hành bản mới.';
    });
  }

  return (
    <>
      <p>Thông báo phí {NOTICE_LABEL}. Thông báo đã có thu thì dùng điều chỉnh.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          label="Kỳ thanh toán"
          value={periodId}
          onChange={(e) => {
            setPeriodId(e.target.value);
            setSelected('');
          }}
        >
          {periods?.map((p) => (
            <option key={p.id} value={p.id}>
              {p.code}
            </option>
          ))}
        </SelectField>
        {!noBuildings && <BuildingSelect scope={scope} onChange={() => setSelected('')} />}
      </div>
      <Notices problem={action.problem ?? readProblem} message={action.message} />
      <DataRegion
        state={
          periods?.length === 0
            ? { kind: 'empty', message: 'Chưa có kỳ thanh toán nào.' }
            : !items
              ? readProblem
                ? { kind: 'error', message: readProblem.message }
                : { kind: 'loading' }
              : items.length === 0 && !next
                ? { kind: 'empty', message: 'Chưa có thông báo phí cho kỳ và tòa này.' }
                : { kind: 'ready' }
        }
      >
        <ul className="divide-y divide-slate-200 rounded-control border border-slate-300">
          {items?.map((n) => (
            <li key={n.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
              <div>
                <p className="font-medium">
                  #{n.id} · căn {units.codeOf(n.unit_id)}
                  {n.batch_id === null ? ' · bản thay thế' : ''}
                </p>
                <p className="text-sm text-slate-600">{formatVnd(n.total_vnd)}</p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <StatusBadge>{NOTICE_STATUS[n.status]}</StatusBadge>
                {n.status === 'issued' && can(...DRAFTERS) && (
                  <Button variant="secondary" disabled={action.busy} onClick={() => replace(n.id)}>
                    Lập thay thế #{n.id}
                  </Button>
                )}
                {n.batch_id === null && (
                  <Button
                    variant="secondary"
                    aria-pressed={selected === n.id}
                    onClick={() => setSelected(n.id)}
                  >
                    Mở bản #{n.id}
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
        <LoadMore nextCursor={next} loading={loading} onLoad={(c) => void load(c)} />
      </DataRegion>
      {selected && (
        <Draft
          key={selected}
          api={api}
          id={selected}
          can={can}
          onChanged={() => setRevision((n) => n + 1)}
        />
      )}
    </>
  );
}

function Draft({
  api,
  id,
  can,
  onChanged,
}: {
  api: Api;
  id: string;
  can: Can;
  onChanged: () => void;
}) {
  const [notice, setNotice] = useState<Notice>();
  const [rev, setRev] = useState(0);
  const [lineId, setLineId] = useState('');
  const [amountText, setAmountText] = useState('');
  const [reason, setReason] = useState('');
  const [invalid, setInvalid] = useState('');
  const [dialog, setDialog] = useState<'reject' | 'cancel' | null>(null);
  const action = useAction();
  const idem = useIdemKey();

  useEffect(() => {
    let stop = false;
    api.client
      .GET('/fee-notices/{id}', { params: { path: { id } } })
      .then(({ data }) => !stop && setNotice(data))
      .catch((e: unknown) => !stop && action.setProblem(problemOf(e, 'GET')));
    return () => {
      stop = true;
    };
    // reload after every write
  }, [api, id, rev]);

  if (!notice)
    return (
      <DataRegion
        state={
          action.problem ? { kind: 'error', message: action.problem.message } : { kind: 'loading' }
        }
      />
    );

  function write(label: string, work: () => Promise<unknown>) {
    void action.run(async () => {
      try {
        await work();
        idem.done();
        setDialog(null);
      } finally {
        setRev((n) => n + 1);
        onChanged();
      }
      return label;
    });
  }

  const opts = (what: unknown) => ({
    params: { path: { id }, header: { 'Idempotency-Key': idem.for({ id, what }) } },
  });

  const step = (label: string, path: Step) =>
    write(label, async () => {
      const o = opts(path);
      if (path === 'submit') await api.client.POST('/fee-notices/{id}/submit', o);
      else if (path === 'review') await api.client.POST('/fee-notices/{id}/review', o);
      else if (path === 'approve') await api.client.POST('/fee-notices/{id}/approve', o);
      else if (path === 'approve-bqt') await api.client.POST('/fee-notices/{id}/approve-bqt', o);
      else await api.client.POST('/fee-notices/{id}/issue', o);
    });

  function saveLine() {
    setInvalid('');
    const amount = parseVnd(amountText);
    if (!lineId) return setInvalid('Chọn khoản cần sửa.');
    if (amount === null || amount < 0) return setInvalid('Số tiền phải là số nguyên đồng.');
    if (!reason.trim()) return setInvalid('Mỗi khoản sửa cần lý do.');
    const body = { line_edits: [{ line_id: lineId, amount_vnd: amount, reason: reason.trim() }] };
    write('Đã lưu số tiền mới.', async () => {
      await api.client.PATCH('/fee-notices/{id}', { params: { path: { id } }, body });
      setAmountText('');
      setReason('');
    });
  }

  const status = notice.status;
  const open = ['draft', 'pending_review', 'pending_bqt', 'approved'].includes(status);
  const button = (label: string, path: Step, done: string) => (
    <Button disabled={action.busy} onClick={() => step(done, path)}>
      {label}
    </Button>
  );

  return (
    <section
      aria-label={`Bản thay thế #${notice.id}`}
      className="space-y-4 rounded-control border border-slate-300 p-4"
    >
      <h2 className="text-xl font-semibold">
        Bản #{notice.id} · phiên bản {notice.version}
        {notice.replaces_notice_id ? ` thay cho #${notice.replaces_notice_id}` : ''}
      </h2>
      <p>
        Trạng thái: <StatusBadge>{NOTICE_STATUS[status]}</StatusBadge>
      </p>
      <Notices problem={action.problem} message={action.message} />
      {notice.last_reject_reason && <p>Lý do trả về: {notice.last_reject_reason}</p>}
      <ul className="divide-y divide-slate-200">
        {notice.lines.map((l) => (
          <li key={l.id} className="flex justify-between gap-3 py-2">
            <span>{l.fee_type_name}</span>
            <span>{formatVnd(l.amount_vnd)}</span>
          </li>
        ))}
      </ul>
      <p className="font-semibold">Tổng: {formatVnd(notice.total_vnd)}</p>
      {status === 'draft' && can(...DRAFTERS) && (
        <div className="space-y-3">
          <SelectField
            label="Khoản cần sửa"
            value={lineId}
            onChange={(e) => setLineId(e.target.value)}
          >
            <option value="">Chọn khoản</option>
            {notice.lines.map((l) => (
              <option key={l.id} value={l.id}>
                {l.fee_type_name}
              </option>
            ))}
          </SelectField>
          <TextField
            label="Số tiền đúng (đồng)"
            inputMode="numeric"
            value={amountText}
            onChange={(e) => setAmountText(e.target.value)}
          />
          <TextArea
            label="Lý do sửa (không ghi dữ liệu cá nhân)"
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          {invalid && (
            <p role="alert" className="text-red-800">
              {invalid}
            </p>
          )}
          <Button variant="secondary" disabled={action.busy} onClick={saveLine}>
            Lưu số tiền
          </Button>
        </div>
      )}
      <div className="flex flex-wrap gap-3">
        {status === 'draft' && can(...DRAFTERS) && button('Trình duyệt', 'submit', 'Đã trình.')}
        {status === 'pending_review' &&
          !notice.reviewed_by &&
          can('ACCOUNTANT', 'BQL_HEAD') &&
          button('Xác nhận đã kiểm', 'review', 'Đã kiểm.')}
        {status === 'pending_review' && can('BQL_HEAD') && button('Duyệt', 'approve', 'Đã duyệt.')}
        {status === 'pending_bqt' &&
          can('BQT_REP') &&
          button('Ban quản trị duyệt', 'approve-bqt', 'Ban quản trị đã duyệt.')}
        {status === 'approved' &&
          can('BQL_HEAD') &&
          button('Phát hành', 'issue', 'Đã phát hành bản thay thế.')}
        {(status === 'pending_review' || status === 'pending_bqt') && (
          <Button variant="secondary" disabled={action.busy} onClick={() => setDialog('reject')}>
            Trả về
          </Button>
        )}
        {open && can(...DRAFTERS, 'BQL_HEAD') && (
          <Button variant="danger" disabled={action.busy} onClick={() => setDialog('cancel')}>
            Hủy bản này
          </Button>
        )}
      </div>
      <ReasonDialog
        open={!!dialog}
        title={dialog === 'cancel' ? 'Hủy bản thay thế' : 'Trả bản về dự thảo'}
        pending={action.busy}
        error={action.problem?.message}
        onClose={() => setDialog(null)}
        onConfirm={(why) => {
          const kind = dialog;
          write(kind === 'cancel' ? 'Đã hủy bản thay thế.' : 'Đã trả về.', async () => {
            const o = { ...opts({ kind, why }), body: { reason: why } };
            if (kind === 'cancel') await api.client.POST('/fee-notices/{id}/cancel', o);
            else await api.client.POST('/fee-notices/{id}/reject', o);
          });
        }}
      />
    </section>
  );
}
