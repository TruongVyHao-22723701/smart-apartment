import { useCallback, useEffect, useState } from 'react';
import type { components } from '../../api/schema';
import { problemOf, type UiProblem } from '../../app/problems';
import { DataRegion, DataTable, LoadMore, SelectField, formatVnd } from '../../ui';
import { useSession } from '../auth/session';
import { Screen, day, methodLabel, useApi, type Api } from '../pay/pay-common';
import { ReceivableTable, UnitSummary } from './debt-common';
import { QrPayment } from './QrPayment';
import { MyClaims } from './TransferClaim';

type Receipt = components['schemas']['UnitReceiptDto'];

/** RS "Phí & nợ" (AF-022): the resident's own debt and receipts, without payer or staff names. */
export function MyDebtPage() {
  return (
    <Screen title="Công nợ và biên nhận của tôi" roles={['RESIDENT']}>
      {() => <MyDebt />}
    </Screen>
  );
}

function MyDebt() {
  const api = useApi();
  const { user } = useSession();
  const unitIds = [
    ...new Set(
      user?.roles
        .filter((r) => r.role_code === 'RESIDENT')
        .map((r) => r.unit_id)
        .filter((id): id is string => !!id),
    ),
  ];
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [unitId, setUnitId] = useState(unitIds[0] ?? '');
  // A booked QR transfer reloads the figures and receipts (PAY-01). Sibling keys must differ, or React keeps
  // the stale figures next to the fresh ones.
  const [version, setVersion] = useState(0);
  const onPaid = useCallback(() => setVersion((v) => v + 1), []);
  useEffect(() => {
    let stop = false;
    api.client
      .GET('/units', { params: { query: { limit: 100 } } })
      .then(({ data }) => {
        if (!stop) setCodes(Object.fromEntries(data?.items.map((u) => [u.id, u.code]) ?? []));
      })
      // Only the label is lost; the figures below carry their own errors.
      .catch(() => undefined);
    return () => {
      stop = true;
    };
  }, [api]);
  if (!unitId) return <p>Bạn chưa có quan hệ cư trú đang hiệu lực với căn nào.</p>;
  return (
    <>
      <SelectField label="Căn" value={unitId} onChange={(e) => setUnitId(e.target.value)}>
        {unitIds.map((id) => (
          <option key={id} value={id}>
            {codes[id] ?? `Căn mã ${id}`}
          </option>
        ))}
      </SelectField>
      <div key={`figures:${unitId}:${version}`} className="space-y-6">
        <UnitSummary api={api} unitId={unitId} />
        <ReceivableTable api={api} unitId={unitId} />
      </div>
      <QrPayment key={unitId} api={api} unitId={unitId} onPaid={onPaid} />
      <MyClaims key={`claims:${unitId}:${version}`} api={api} unitId={unitId} />
      <Receipts key={`receipts:${unitId}:${version}`} api={api} unitId={unitId} />
    </>
  );
}

function Receipts({ api, unitId }: { api: Api; unitId: string }) {
  const [items, setItems] = useState<Receipt[]>();
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  async function load(cursor?: string) {
    setLoading(true);
    setProblem(null);
    try {
      const { data } = await api.client.GET('/units/{id}/receipts', {
        params: { path: { id: unitId }, query: { limit: 20, cursor } },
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
    // the parent remounts per unit
  }, []);
  return (
    <section aria-labelledby="receipts-h" className="space-y-3">
      <h2 id="receipts-h" className="text-2xl">
        Biên nhận
      </h2>
      <DataRegion
        state={
          !items
            ? problem
              ? { kind: 'error', message: problem.message, onRetry: () => void load() }
              : { kind: 'loading' }
            : items.length === 0
              ? { kind: 'empty', message: 'Chưa có biên nhận nào.' }
              : { kind: 'ready' }
        }
      >
        <DataTable
          caption="Biên nhận của căn"
          rows={items ?? []}
          rowKey={(r) => r.id}
          columns={[
            { key: 'no', header: 'Số', render: (r) => r.receipt_no },
            { key: 'date', header: 'Ngày nhận', render: (r) => day(r.received_date) },
            { key: 'amount', header: 'Số tiền', render: (r) => formatVnd(r.amount_vnd) },
            { key: 'method', header: 'Hình thức', render: (r) => methodLabel(r.method) },
            { key: 'credit', header: 'Vào Dư có', render: (r) => formatVnd(r.credit_in_vnd) },
          ]}
        />
        <LoadMore
          nextCursor={next}
          loading={loading}
          error={problem?.message}
          onLoad={(c) => void load(c)}
        />
      </DataRegion>
    </section>
  );
}
