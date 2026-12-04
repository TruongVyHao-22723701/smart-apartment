import { useEffect, useState } from 'react';
import type { components } from '../../api/schema';
import { problemOf, type UiProblem } from '../../app/problems';
import {
  Button,
  DataRegion,
  DataTable,
  Dialog,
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
  UnitSelect,
  parseVnd,
  useAction,
  useApi,
  useBuildings,
  useUnits,
  type Api,
} from './pay-common';

type S = components['schemas'];
type Item = S['PaymentExceptionDto'];

const REASON: Record<string, string> = {
  NO_CODE: 'Không có mã thanh toán',
  UNKNOWN_CODE: 'Mã không tồn tại',
  DUPLICATE: 'Mã đã được thanh toán',
  EXPIRED: 'Mã đã hết hạn',
  SUPERSEDED: 'Mã đã bị thay',
  UNDERPAID: 'Chuyển thiếu',
  OVERPAID: 'Chuyển thừa',
  BALANCE_CHANGED: 'Công nợ đã thay đổi',
  NO_PERIOD: 'Chưa có kỳ ghi sổ',
  NO_SYSTEM_ACCOUNT: 'Chưa có tài khoản cổng thanh toán',
  PROVIDER_MISMATCH: 'Sai kênh thanh toán',
  MATCH_FAILED: 'Tự khớp thất bại, cần xử lý tay',
};
const STATUS: Record<Item['status'], string> = {
  received: 'Đang xử lý',
  matched: 'Đã tự ghi thu',
  exception: 'Cần xử lý',
  resolved: 'Đã ghi thu tay',
  dismissed: 'Đã bỏ qua',
};
const time = (iso: string) =>
  new Date(iso).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });

/** PAY-01 (FR-PAY-22): the accountant's queue of QR transfers that were not booked automatically. */
export function PaymentExceptionsPage() {
  return (
    <Screen title="Ngoại lệ chuyển khoản QR" roles={['ACCOUNTANT', 'TREASURER']}>
      {() => <Exceptions />}
    </Screen>
  );
}

function Exceptions() {
  const api = useApi();
  const [status, setStatus] = useState<'exception' | 'resolved' | 'dismissed' | 'all'>('exception');
  const [items, setItems] = useState<Item[]>();
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [recording, setRecording] = useState<Item>();
  const [dismissing, setDismissing] = useState<Item>();
  const action = useAction();

  async function load(cursor?: string) {
    setLoading(true);
    setProblem(null);
    try {
      const { data } = await api.client.GET('/payment-exceptions', {
        params: { query: { status, limit: 20, cursor } },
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
    // reload on filter change only
  }, [status]);

  const dismiss = (item: Item, reason: string) =>
    action.run(async () => {
      await api.client.POST('/payment-exceptions/{id}/resolve', {
        params: { path: { id: item.id } },
        body: { action: 'dismiss', reason },
      });
      setDismissing(undefined);
      await load();
      return `Đã bỏ qua giao dịch ${formatVnd(item.amount_vnd)}.`;
    });

  return (
    <>
      <p>
        Giao dịch chuyển khoản không tự ghi thu được (thiếu, thừa, sai hoặc thiếu mã, hết hạn,
        trùng). Kiểm tra sao kê rồi ghi thu vào căn hoặc bỏ qua, luôn kèm lý do.
      </p>
      <SelectField
        label="Trạng thái"
        value={status}
        onChange={(e) => setStatus(e.target.value as typeof status)}
      >
        <option value="exception">Cần xử lý</option>
        <option value="resolved">Đã ghi thu tay</option>
        <option value="dismissed">Đã bỏ qua</option>
        <option value="all">Tất cả</option>
      </SelectField>
      <Notices problem={action.problem} message={action.message} />
      <DataRegion
        state={
          !items
            ? problem
              ? { kind: 'error', message: problem.message, onRetry: () => void load() }
              : { kind: 'loading' }
            : items.length === 0
              ? { kind: 'empty', message: 'Không có giao dịch nào.' }
              : { kind: 'ready' }
        }
      >
        <DataTable
          caption="Giao dịch chuyển khoản QR"
          rows={items ?? []}
          rowKey={(r) => r.id}
          columns={[
            { key: 'at', header: 'Nhận lúc', render: (r) => time(r.received_at) },
            { key: 'amount', header: 'Số tiền', render: (r) => formatVnd(r.amount_vnd) },
            { key: 'code', header: 'Mã', render: (r) => r.code ?? 'Không có' },
            {
              key: 'reason',
              header: 'Lý do',
              render: (r) => (
                <>
                  <StatusBadge tone={r.status === 'exception' ? 'warning' : 'neutral'}>
                    {STATUS[r.status]}
                  </StatusBadge>{' '}
                  {r.reason ? (REASON[r.reason] ?? r.reason) : ''}
                  {r.intent_amount_vnd !== null && ` (yêu cầu ${formatVnd(r.intent_amount_vnd)})`}
                  {r.receipt_no && ` · biên nhận ${r.receipt_no}`}
                  {r.resolve_note && ` · ${r.resolve_note}`}
                </>
              ),
            },
            {
              key: 'act',
              header: 'Xử lý',
              render: (r) =>
                r.status === 'exception' ? (
                  <span className="flex flex-wrap gap-2">
                    <Button onClick={() => setRecording(r)}>Ghi thu vào căn</Button>
                    <Button variant="secondary" onClick={() => setDismissing(r)}>
                      Bỏ qua
                    </Button>
                  </span>
                ) : null,
            },
          ]}
        />
        <LoadMore
          nextCursor={next}
          loading={loading}
          error={problem?.message}
          onLoad={(c) => void load(c)}
        />
      </DataRegion>
      {recording && (
        <RecordDialog
          api={api}
          item={recording}
          onClose={() => setRecording(undefined)}
          onDone={async (text) => {
            setRecording(undefined);
            await load();
            await action.run(async () => text);
          }}
        />
      )}
      <ReasonDialog
        open={dismissing !== undefined}
        title="Bỏ qua giao dịch (không phải tiền phí)"
        pending={action.busy}
        error={action.problem?.message}
        maxLength={500}
        onClose={() => setDismissing(undefined)}
        onConfirm={(reason) => dismissing && void dismiss(dismissing, reason)}
      />
    </>
  );
}

function RecordDialog({
  api,
  item,
  onClose,
  onDone,
}: {
  api: Api;
  item: Item;
  onClose: () => void;
  onDone: (message: string) => Promise<void>;
}) {
  const scope = useBuildings(api);
  const units = useUnits(api, item.building_id ?? scope.buildingId);
  const [unitId, setUnitId] = useState(item.intent_unit_id ?? '');
  const [reason, setReason] = useState('');
  const action = useAction();
  return (
    <Dialog open title="Ghi thu vào căn" busy={action.busy} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void action.run(async () => {
            const { data } = await api.client.POST('/payment-exceptions/{id}/resolve', {
              params: { path: { id: item.id } },
              body: { action: 'record', unit_id: unitId, reason },
            });
            await onDone(
              `Đã ghi thu ${formatVnd(item.amount_vnd)}, biên nhận ${data?.receipt_no ?? ''}.`,
            );
          });
        }}
      >
        <p>
          Ghi toàn bộ {formatVnd(item.amount_vnd)} vào căn, trừ nợ cũ trước; phần thừa thành Dư có.
        </p>
        {item.building_id === null && <BuildingSelect scope={scope} />}
        <UnitSelect units={units} value={unitId} onChange={setUnitId} />
        <TextArea
          label="Lý do"
          required
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
        <Notices problem={action.problem} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={action.busy || !unitId || reason.trim() === ''}>
            Ghi thu
          </Button>
          <Button variant="secondary" disabled={action.busy} onClick={onClose}>
            Hủy
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** PAY-01 (D-166): the system admin's view of the gateway, the Live switch and the bank simulator. */
export function PaymentGatewayPage() {
  return (
    <Screen title="Cổng thanh toán QR" roles={['SYSADMIN']}>
      {() => <Gateway />}
    </Screen>
  );
}

function Gateway() {
  const api = useApi();
  const [status, setStatus] = useState<S['GatewayStatusDto']>();
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [switching, setSwitching] = useState(false);
  const [code, setCode] = useState('');
  const [amount, setAmount] = useState('');
  const action = useAction();
  useEffect(() => {
    api.client
      .GET('/payment-gateway')
      .then(({ data }) => setStatus(data))
      .catch((e: unknown) => setProblem(problemOf(e, 'GET')));
  }, [api]);
  if (!status)
    return (
      <DataRegion
        state={problem ? { kind: 'error', message: problem.message } : { kind: 'loading' }}
      />
    );
  const toggle = (reason: string) =>
    action.run(async () => {
      const { data } = await api.client.PUT('/payment-gateway/live', {
        body: { enabled: !status.live_enabled, reason },
      });
      if (data) setStatus(data);
      setSwitching(false);
      return data?.live_enabled ? 'Đã bật thanh toán thật.' : 'Đã tắt thanh toán thật.';
    });
  const amountVnd = parseVnd(amount);
  return (
    <>
      <dl className="grid gap-3 sm:grid-cols-2">
        {(
          [
            ['Nhà cung cấp', status.provider],
            ['Thanh toán thật (Live)', status.live_enabled ? 'Đang bật' : 'Đang tắt'],
            ['Cư dân tạo được mã QR', status.qr_enabled ? 'Có' : 'Không'],
            ['Trần mỗi yêu cầu Live', formatVnd(status.live_cap_vnd)],
            ['Tài khoản nhận', `${status.bank_name} …${status.account_tail}`],
            ['Xác thực webhook', status.webhook_auth.join(', ') || 'Chưa cấu hình'],
          ] as const
        ).map(([label, value]) => (
          <div key={label}>
            <dt className="text-slate-600">{label}</dt>
            <dd className="font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      <Notices problem={action.problem} message={action.message} />
      {status.provider === 'sepay_live' && (
        <Button
          variant={status.live_enabled ? 'danger' : 'primary'}
          onClick={() => setSwitching(true)}
        >
          {status.live_enabled ? 'Tắt thanh toán thật' : 'Bật thanh toán thật (demo)'}
        </Button>
      )}
      <ReasonDialog
        open={switching}
        title={status.live_enabled ? 'Tắt thanh toán thật' : 'Bật thanh toán thật (demo)'}
        pending={action.busy}
        error={action.problem?.message}
        maxLength={500}
        onClose={() => setSwitching(false)}
        onConfirm={(reason) => void toggle(reason)}
      />
      {status.simulation_allowed && (
        <form
          className="space-y-4"
          aria-labelledby="sim-h"
          onSubmit={(e) => {
            e.preventDefault();
            if (amountVnd === null) return;
            void action.run(async () => {
              await api.client.POST('/payment-gateway/simulate', {
                body: { code: code.trim() || undefined, amount_vnd: amountVnd },
              });
              return 'Đã giả lập tiền vào; hệ thống đang khớp giao dịch.';
            });
          }}
        >
          <h2 id="sim-h" className="text-xl font-semibold">
            Giả lập ngân hàng báo tiền vào
          </h2>
          <TextField
            label="Mã thanh toán (nội dung chuyển khoản)"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
          <TextField
            label="Số tiền (đ)"
            inputMode="numeric"
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
          <Button type="submit" disabled={action.busy || amountVnd === null || amountVnd <= 0}>
            Giả lập
          </Button>
        </form>
      )}
    </>
  );
}
