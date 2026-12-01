import { useEffect, useRef, useState } from 'react';
import type { components } from '../../api/schema';
import { problemOf, type UiProblem } from '../../app/problems';
import { Button, DataRegion, DataTable, LoadMore, SelectField, formatVnd } from '../../ui';
import {
  BuildingSelect,
  Notices,
  Screen,
  UnitSelect,
  day,
  useAction,
  useApi,
  useBuildings,
  useIdemKey,
  useUnits,
  type Api,
} from '../pay/pay-common';
import { TYPES } from '../res/shared';
import { ReceivableTable, UnitSummary } from './debt-common';

type S = components['schemas'];
type Group = 'tower' | 'period' | 'apartment';

const BUCKETS: [keyof S['AgingBucketsDto'], string][] = [
  ['current', 'Chưa đến hạn'],
  ['d1_30', '1–30 ngày'],
  ['d31_60', '31–60 ngày'],
  ['d61_90', '61–90 ngày'],
  ['d90_plus', 'Trên 90 ngày'],
];
const STAFF = ['ADMIN_CSKH', 'BQL_HEAD', 'ACCOUNTANT', 'TREASURER'];
const REPORTERS = ['BQL_HEAD', 'ACCOUNTANT', 'TREASURER'];

/** UF-K4 (KE-08): aging, debt of one unit, reminder run. There is deliberately no service cut-off. */
export function DebtPage() {
  return (
    <Screen title="Công nợ" roles={STAFF}>
      {(can) => <Debts can={can} />}
    </Screen>
  );
}

function Debts({ can }: { can: (...r: string[]) => boolean }) {
  const api = useApi();
  const scope = useBuildings(api);
  const units = useUnits(api, scope.buildingId);
  const [unitId, setUnitId] = useState('');
  const [revision, setRevision] = useState(0);
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <BuildingSelect scope={scope} onChange={() => setUnitId('')} />
        <UnitSelect units={units} value={unitId} label="Xem công nợ của căn" onChange={setUnitId} />
      </div>
      {unitId && <UnitDebt key={`${unitId}-${revision}`} api={api} unitId={unitId} />}
      {can(...REPORTERS) && scope.buildingId && (
        <Aging key={`${scope.buildingId}-${revision}`} api={api} buildingId={scope.buildingId} />
      )}
      {can('ACCOUNTANT', 'TREASURER') && scope.buildingId && (
        <Reminders
          key={scope.buildingId}
          api={api}
          buildingId={scope.buildingId}
          onRun={() => setRevision((n) => n + 1)}
        />
      )}
    </>
  );
}

function UnitDebt({ api, unitId }: { api: Api; unitId: string }) {
  const [history, setHistory] = useState<S['UnitDebtHistoryDto']>();
  const [problem, setProblem] = useState<UiProblem | null>(null);
  useEffect(() => {
    let stop = false;
    api.client
      .GET('/units/{id}/debt-history', { params: { path: { id: unitId } } })
      .then(({ data }) => !stop && setHistory(data))
      .catch((e: unknown) => !stop && setProblem(problemOf(e, 'GET')));
    return () => {
      stop = true;
    };
  }, [api, unitId]);
  return (
    <section aria-label="Công nợ của căn" className="space-y-4">
      <h2 className="text-xl font-semibold">Công nợ của căn</h2>
      <UnitSummary api={api} unitId={unitId} />
      <ReceivableTable api={api} unitId={unitId} />
      <h3 className="text-lg font-semibold">Lịch sử nợ theo kỳ (gắn với căn)</h3>
      <DataRegion
        state={
          !history
            ? problem
              ? { kind: 'error', message: problem.message }
              : { kind: 'loading' }
            : history.periods.length === 0
              ? { kind: 'empty', message: 'Căn chưa có khoản phải thu nào.' }
              : { kind: 'ready' }
        }
      >
        <DataTable
          caption="Lịch sử nợ của căn"
          rows={history?.periods ?? []}
          rowKey={(p) => p.period_id}
          columns={[
            { key: 'due', header: 'Hạn đầu tiên', render: (p) => day(p.first_due_date) },
            { key: 'original', header: 'Phải thu', render: (p) => formatVnd(p.original_vnd) },
            { key: 'balance', header: 'Còn nợ', render: (p) => formatVnd(p.balance_vnd) },
            {
              key: 'rel',
              header: 'Quan hệ cư trú lúc đó',
              render: (p) =>
                history?.residencies
                  .filter((r) => p.residency_ids.includes(r.id))
                  .map(
                    (r) =>
                      `${TYPES[r.type as keyof typeof TYPES] ?? r.type} từ ${day(r.valid_from)}${r.valid_to ? ` đến ${day(r.valid_to)}` : ''}`,
                  )
                  .join('; ') || '—',
            },
          ]}
        />
      </DataRegion>
    </section>
  );
}

function Aging({ api, buildingId }: { api: Api; buildingId: string }) {
  const [group, setGroup] = useState<Group>('apartment');
  const [report, setReport] = useState<S['DebtAgingDto']>();
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState<UiProblem | null>(null);

  const generation = useRef(0);

  async function load(cursor?: string) {
    const mine = cursor ? generation.current : ++generation.current;
    setLoading(true);
    setProblem(null);
    try {
      const { data } = await api.client.GET('/reports/debt-aging', {
        params: { query: { group_by: group, building_id: buildingId, limit: 50, cursor } },
      });
      if (!data || mine !== generation.current) return;
      setReport((old) => (cursor && old ? { ...data, rows: [...old.rows, ...data.rows] } : data));
    } catch (e) {
      if (mine === generation.current) setProblem(problemOf(e, 'GET'));
    } finally {
      if (mine === generation.current) setLoading(false);
    }
  }
  useEffect(() => {
    setReport(undefined);
    void load();
    // load reads the current grouping
  }, [group]);

  return (
    <section aria-labelledby="aging-h" className="space-y-3">
      <h2 id="aging-h" className="text-xl font-semibold">
        Báo cáo tuổi nợ
      </h2>
      <SelectField
        label="Nhóm theo"
        value={group}
        onChange={(e) => setGroup(e.target.value as Group)}
      >
        <option value="apartment">Căn</option>
        <option value="period">Kỳ</option>
        <option value="tower">Tòa</option>
      </SelectField>
      <DataRegion
        state={
          !report
            ? problem
              ? { kind: 'error', message: problem.message, onRetry: () => void load() }
              : { kind: 'loading' }
            : report.rows.length === 0
              ? { kind: 'empty', message: 'Không còn khoản nợ nào.' }
              : { kind: 'ready' }
        }
      >
        {report && (
          <>
            <p className="font-semibold">
              Tổng còn nợ đến ngày {day(report.as_of)}: {formatVnd(report.total_vnd)}
            </p>
            <DataTable
              caption="Tuổi nợ"
              rows={report.rows}
              rowKey={(r) => r.key}
              columns={[
                {
                  key: 'name',
                  header: group === 'apartment' ? 'Căn' : group === 'period' ? 'Mã kỳ' : 'Mã tòa',
                  render: (r) => r.label ?? r.key,
                },
                ...BUCKETS.map(([k, header]) => ({
                  key: k,
                  header,
                  render: (r: S['DebtAgingRowDto']) => formatVnd(r.buckets[k]),
                })),
                { key: 'total', header: 'Tổng', render: (r) => formatVnd(r.total_vnd) },
              ]}
            />
            {group === 'apartment' && (
              <LoadMore
                nextCursor={report.next_cursor}
                loading={loading}
                error={problem?.message}
                onLoad={(c) => void load(c)}
              />
            )}
          </>
        )}
      </DataRegion>
    </section>
  );
}

function Reminders({
  api,
  buildingId,
  onRun,
}: {
  api: Api;
  buildingId: string;
  onRun: () => void;
}) {
  const action = useAction();
  const idem = useIdemKey();
  function run() {
    void action.run(async () => {
      const body = { building_id: buildingId };
      const { data } = await api.client.POST('/debt-reminders/run', {
        params: { header: { 'Idempotency-Key': idem.for(body) } },
        body,
      });
      idem.done();
      onRun();
      if (!data) return;
      return `Đã nhắc ${data.reminded} căn; ${data.skipped} căn quá hạn chưa tới mốc nhắc mới (mốc: ${data.stages.join(', ')} ngày).`;
    });
  }
  return (
    <section aria-labelledby="remind-h" className="space-y-3">
      <h2 id="remind-h" className="text-xl font-semibold">
        Nhắc nợ
      </h2>
      <p>Hệ thống nhắc theo lịch hằng ngày; nút này chạy ngay cho tòa đang chọn.</p>
      <Notices problem={action.problem} message={action.message} />
      <Button disabled={action.busy} onClick={run}>
        {action.busy ? 'Đang chạy…' : 'Chạy nhắc nợ'}
      </Button>
    </section>
  );
}
