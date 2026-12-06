import { useEffect, useState } from 'react';
import type { components } from '../../api/schema';
import { problemOf, type UiProblem } from '../../app/problems';
import { DataRegion, DataTable, LoadMore, StatusBadge, formatVnd } from '../../ui';
import { day, type Api } from '../pay/pay-common';

type S = components['schemas'];

export function UnitSummary({ api, unitId }: { api: Api; unitId: string }) {
  const [credit, setCredit] = useState<S['UnitCreditDto']>();
  const [problem, setProblem] = useState<UiProblem | null>(null);
  useEffect(() => {
    let stop = false;
    api.client
      .GET('/units/{id}/credit', { params: { path: { id: unitId } } })
      .then(({ data }) => !stop && setCredit(data))
      .catch((e: unknown) => !stop && setProblem(problemOf(e, 'GET')));
    return () => {
      stop = true;
    };
  }, [api, unitId]);
  if (!credit)
    return (
      <DataRegion
        state={problem ? { kind: 'error', message: problem.message } : { kind: 'loading' }}
      />
    );
  const prior = credit.prior_vnd ?? 0;
  return (
    <>
      <dl className="grid gap-3 sm:grid-cols-3">
        {(
          [
            ['Còn nợ', credit.receivable_vnd],
            ['Trong đó quá hạn', credit.overdue_vnd],
            ['Dư có', credit.credit_vnd],
          ] as const
        ).map(([label, value]) => (
          <div key={label}>
            <dt className="text-muted">{label}</dt>
            <dd className="text-xl font-semibold">{formatVnd(value)}</dd>
          </div>
        ))}
      </dl>
      {prior > 0 && (
        <p className="mt-3 text-muted">
          Nợ của căn trước thời gian bạn ở: <strong>{formatVnd(prior)}</strong>. Tiền thanh toán của
          căn được trừ vào khoản nợ cũ nhất trước; liên hệ Ban quản lý nếu cần đối chiếu.
        </p>
      )}
    </>
  );
}

/** Open receivables of one unit (the server limits a resident to their own units). */
export function ReceivableTable({ api, unitId }: { api: Api; unitId: string }) {
  const [items, setItems] = useState<S['ReceivableDto'][]>();
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  async function load(cursor?: string) {
    setLoading(true);
    setProblem(null);
    try {
      const { data } = await api.client.GET('/receivables', {
        params: { query: { unit_id: unitId, status: 'open', limit: 50, cursor } },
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
    <DataRegion
      state={
        !items
          ? problem
            ? { kind: 'error', message: problem.message, onRetry: () => void load() }
            : { kind: 'loading' }
          : items.length === 0
            ? { kind: 'empty', message: 'Không còn khoản nợ nào.' }
            : { kind: 'ready' }
      }
    >
      <DataTable
        caption="Khoản còn nợ"
        rows={items ?? []}
        rowKey={(r) => r.id}
        columns={[
          { key: 'fee', header: 'Khoản phí', render: (r) => r.fee_type_name },
          {
            key: 'due',
            header: 'Hạn',
            render: (r) => (
              <>
                {day(r.due_date)} {r.overdue && <StatusBadge tone="danger">Quá hạn</StatusBadge>}
              </>
            ),
          },
          { key: 'original', header: 'Phải thu', render: (r) => formatVnd(r.original_vnd) },
          { key: 'balance', header: 'Còn nợ', render: (r) => formatVnd(r.balance_vnd) },
        ]}
      />
      <LoadMore
        nextCursor={next}
        loading={loading}
        error={problem?.message}
        onLoad={(c) => void load(c)}
      />
    </DataRegion>
  );
}
