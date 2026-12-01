import { useEffect, useState } from 'react';
import type { components } from '../../api/schema';
import { problemOf } from '../../app/problems';
import {
  Button,
  DataRegion,
  DataTable,
  Dialog,
  SelectField,
  TextField,
  formatVietnamDate,
  formatVnd,
} from '../../ui';
import {
  EVIDENCE_ACCEPT,
  EVIDENCE_HINT,
  Notices,
  Screen,
  day,
  useAction,
  useApi,
  useIdemKey,
  useUpload,
} from './pay-common';

type S = components['schemas'];
type Finance = S['PeriodFinanceDto'];

const CHECKS: [keyof Finance['checklist'], string][] = [
  ['notices_issued', 'Mọi thông báo của kỳ đã phát hành'],
  ['no_pending_adjustments', 'Không còn điều chỉnh chờ duyệt ghi vào kỳ'],
  ['unidentified_reviewed', 'Đã xử lý hết giao dịch chưa định danh đến ngày chốt'],
  ['reconciliation_attached', 'Đã đính kèm báo cáo đối soát'],
];

/** UF-K6 (KE-11) reconciliation report and the financial close of a period (FR-PAY-18). */
export function PeriodClosePage() {
  return (
    <Screen title="Đối soát và đóng sổ kỳ" roles={['ACCOUNTANT', 'BQL_HEAD']}>
      {(can) => <PeriodClose can={can} />}
    </Screen>
  );
}

function PeriodClose({ can }: { can: (...r: string[]) => boolean }) {
  const api = useApi();
  const [periods, setPeriods] = useState<S['BillingPeriodDto'][]>();
  const [periodId, setPeriodId] = useState('');
  const [finance, setFinance] = useState<Finance>();
  const [file, setFile] = useState<File>();
  const [confirming, setConfirming] = useState(false);
  const [failed, setFailed] = useState('');
  const [revision, setRevision] = useState(0);
  const action = useAction();
  const idem = useIdemKey();
  const files = useUpload(api);

  useEffect(() => {
    let stop = false;
    api.client
      .GET('/billing-periods')
      .then(({ data }) => {
        if (stop) return;
        const items = data?.items ?? [];
        setPeriods(items);
        // The oldest open period is the one that can be closed (close order).
        setPeriodId(
          (cur) =>
            cur || ([...items].reverse().find((p) => !p.financial_closed_at) ?? items[0])?.id || '',
        );
      })
      .catch((e: unknown) => !stop && action.setProblem(problemOf(e, 'GET')));
    return () => {
      stop = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload after a close
  }, [api, revision]);

  const period = periods?.find((p) => p.id === periodId);
  const closed = !!period?.financial_closed_at;

  function attach() {
    if (!file) return setFailed('Chọn tệp báo cáo đối soát.');
    setFailed('');
    void action.run(async () => {
      // A project-wide report belongs to no building.
      const fileId = await files.upload(file, 'evidence', null);
      const body = { file_id: fileId };
      const { data } = await api.client.POST('/billing-periods/{id}/reconciliation', {
        params: {
          path: { id: periodId },
          header: { 'Idempotency-Key': idem.for({ periodId, ...body }) },
        },
        body,
      });
      idem.done();
      files.done();
      setFile(undefined);
      setFinance(data);
      return 'Đã đính kèm báo cáo đối soát.';
    });
  }

  function close() {
    setConfirming(false);
    void action.run(async () => {
      const { data } = await api.client.POST('/billing-periods/{id}/close', {
        params: {
          path: { id: periodId },
          header: { 'Idempotency-Key': idem.for({ close: periodId }) },
        },
      });
      idem.done();
      setFinance(data);
      setRevision((n) => n + 1);
      return 'Đã đóng sổ kỳ. Nợ còn mở vẫn thu được ở kỳ chưa đóng sớm nhất.';
    });
  }

  return (
    <>
      <Notices problem={action.problem} message={action.message} />
      <DataRegion
        state={
          !periods
            ? action.problem
              ? { kind: 'error', message: action.problem.message }
              : { kind: 'loading' }
            : periods.length === 0
              ? { kind: 'empty', message: 'Chưa có kỳ thanh toán nào.' }
              : { kind: 'ready' }
        }
      >
        <SelectField
          label="Kỳ thanh toán"
          value={periodId}
          onChange={(e) => {
            setPeriodId(e.target.value);
            setFinance(undefined);
            setFile(undefined);
            setFailed('');
            action.setProblem(null);
          }}
        >
          {periods?.map((p) => (
            <option key={p.id} value={p.id}>
              {p.code}
              {p.financial_closed_at ? ' (đã đóng sổ)' : ''}
            </option>
          ))}
        </SelectField>
        {period && (
          <p>
            Ngày chốt {day(period.cutoff_date)}.{' '}
            {period.financial_closed_at
              ? `Đã đóng sổ ngày ${formatVietnamDate(period.financial_closed_at)}.`
              : 'Chưa đóng sổ.'}
          </p>
        )}
        {!closed && can('ACCOUNTANT') && (
          <section aria-labelledby="rec-h" className="space-y-3">
            <h2 id="rec-h" className="text-xl font-semibold">
              Báo cáo đối soát
            </h2>
            <TextField
              key={`${periodId}-${finance?.reconciliation_file_id ?? ''}`}
              type="file"
              label="Tệp báo cáo đã ký"
              accept={EVIDENCE_ACCEPT}
              hint={EVIDENCE_HINT}
              error={failed || undefined}
              onChange={(e) => setFile(e.target.files?.[0])}
            />
            <Button disabled={action.busy} onClick={attach}>
              Đính kèm báo cáo
            </Button>
          </section>
        )}
        {!closed && can('BQL_HEAD') && (
          <section aria-labelledby="close-h" className="space-y-3">
            <h2 id="close-h" className="text-xl font-semibold">
              Đóng sổ
            </h2>
            <p>
              Máy chủ kiểm bốn điều kiện: thông báo đã phát hành, không còn điều chỉnh chờ duyệt, đã
              xử lý giao dịch chưa định danh và đã có báo cáo đối soát.
            </p>
            <Button variant="danger" disabled={action.busy} onClick={() => setConfirming(true)}>
              Đóng sổ kỳ {period?.code}
            </Button>
          </section>
        )}
      </DataRegion>
      {finance && finance.id === periodId && (
        <section aria-label="Kết quả đối soát" className="space-y-4">
          <h2 className="text-xl font-semibold">Kỳ {finance.code}</h2>
          <ul className="space-y-1">
            {CHECKS.map(([key, label]) => (
              <li key={key}>
                <strong>{finance.checklist[key] ? 'Đạt' : 'Chưa đạt'}</strong>: {label}
              </li>
            ))}
          </ul>
          <p>Nợ còn mở của kỳ: {formatVnd(finance.open_receivable_vnd)} (không chặn đóng sổ).</p>
          <DataTable
            caption="Tổng sổ cái của kỳ"
            rows={finance.totals}
            rowKey={(t) => `${t.entry_type}-${t.account}`}
            columns={[
              { key: 'type', header: 'Loại bút toán', render: (t) => t.entry_type },
              {
                key: 'account',
                header: 'Tài khoản',
                render: (t) => (t.account === 'receivable' ? 'Phải thu' : 'Dư có'),
              },
              { key: 'lines', header: 'Số dòng', render: (t) => t.lines },
              { key: 'sum', header: 'Số tiền', render: (t) => formatVnd(t.amount_vnd) },
            ]}
          />
        </section>
      )}
      <Dialog
        open={confirming}
        title={`Đóng sổ kỳ ${period?.code ?? ''}?`}
        onClose={() => setConfirming(false)}
      >
        <p className="mb-5">
          Sau khi đóng sổ không đổi được báo cáo đối soát; sai sót xử lý bằng điều chỉnh ở kỳ sau.
        </p>
        <div className="flex justify-end gap-3">
          <Button variant="secondary" onClick={() => setConfirming(false)}>
            Quay lại
          </Button>
          <Button variant="danger" onClick={close}>
            Xác nhận đóng sổ
          </Button>
        </div>
      </Dialog>
    </>
  );
}
