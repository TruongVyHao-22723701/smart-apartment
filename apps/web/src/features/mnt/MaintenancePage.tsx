import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import {
  Button,
  DataRegion,
  DataTable,
  LoadMore,
  SelectField,
  StatusBadge,
  type DataState,
} from '../../ui';
import { useSession } from '../auth/session';
import { createSessionApi } from '../auth/session-api';
import { ApprovalQueue, MaintenanceReport } from './Approvals';
import { AssetQrPanel } from './AssetQrPanel';
import { APPROVAL_LABEL, TASK_LABEL, TASK_TONE, type Plan, type Task } from './labels';
import { AssetChangeForm, PlanForm } from './TechForms';
import { WorkOrderDetail } from './WorkOrderDetail';

const MNT_ROLES = ['TECH', 'BQL_HEAD', 'BQT_REP'];

/** UF-Y1, UF-Y5, UF-B8, UF-B10, UF-T2: scheduled maintenance (S11). */
export function MaintenancePage() {
  const { user } = useSession();
  const roles = useMemo(() => user?.roles.map((r) => r.role_code) ?? [], [user]);
  const buildingId = useMemo(
    () => user?.roles.find((r) => MNT_ROLES.includes(r.role_code))?.building_id ?? '',
    [user],
  );
  if (!roles.some((r) => MNT_ROLES.includes(r))) {
    return (
      <main className="p-6">
        <h1 className="text-2xl font-semibold">Không có quyền xem bảo trì định kỳ</h1>
        <Link to="/" className="text-teal-800 underline">
          Về trang chủ
        </Link>
      </main>
    );
  }
  return <Maintenance key={user?.id} roles={roles} buildingId={String(buildingId ?? '')} />;
}

function Maintenance({ roles, buildingId }: { roles: string[]; buildingId: string }) {
  const api = useMemo(() => createSessionApi(() => window.location.assign('/login')), []);
  const { id: selected } = useParams();
  const tech = roles.includes('TECH');
  const head = roles.includes('BQL_HEAD');
  const rep = roles.includes('BQT_REP');
  const [tasks, setTasks] = useState<Task[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [state, setState] = useState<DataState>({ kind: 'loading' });
  const [status, setStatus] = useState('');
  const [overdue, setOverdue] = useState(false);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [revision, setRevision] = useState(0);
  const [form, setForm] = useState<'plan' | 'change' | null>(null);
  const reload = useCallback(() => setRevision((n) => n + 1), []);
  const showTasks = tech || head;

  const query = useCallback(
    (cursor?: string) =>
      api.client.GET('/maintenance-tasks', {
        params: {
          query: {
            limit: 25,
            ...(status ? { status: status as Task['status'] } : {}),
            ...(overdue ? { overdue: true } : {}),
            ...(cursor ? { cursor } : {}),
          },
        },
      }),
    [api, status, overdue],
  );

  useEffect(() => {
    if (!showTasks) return;
    let active = true;
    setState({ kind: 'loading' });
    query()
      .then(({ data }) => {
        if (!active) return;
        setTasks(data?.items ?? []);
        setNext(data?.next_cursor ?? null);
        setState(
          data?.items.length
            ? { kind: 'ready' }
            : { kind: 'empty', message: 'Chưa có việc bảo trì nào trong danh sách này.' },
        );
      })
      .catch((error: unknown) => {
        if (!active) return;
        const p = problemOf(error, 'GET');
        setState({ kind: 'error', message: p.message, requestId: p.requestId, onRetry: reload });
      });
    return () => {
      active = false;
    };
  }, [query, revision, reload, showTasks]);

  async function more() {
    if (!next || loadingMore) return;
    setLoadingMore(true);
    setProblem(null);
    try {
      const { data } = await query(next);
      setTasks((old) => [...old, ...(data?.items ?? [])]);
      setNext(data?.next_cursor ?? null);
    } catch (error) {
      setProblem(problemOf(error, 'GET'));
    } finally {
      setLoadingMore(false);
    }
  }

  if (selected)
    return (
      <main className="mx-auto max-w-3xl space-y-6 p-4 lg:p-8">
        <WorkOrderDetail key={selected} api={api} id={selected} roles={roles} onChanged={reload} />
      </main>
    );
  return (
    <main className="mx-auto max-w-5xl space-y-6 p-4 lg:p-8">
      <Link to="/" className="inline-block min-h-12 py-3 text-teal-800 underline">
        Về trang chủ
      </Link>
      <h1 className="text-2xl font-semibold">
        {tech && !head ? 'Việc bảo trì của tôi' : 'Bảo trì định kỳ'}
      </h1>
      <ProblemNotice problem={problem} />
      {tech && (
        <div className="flex flex-wrap gap-3">
          <Button variant="secondary" onClick={() => setForm(form === 'plan' ? null : 'plan')}>
            {form === 'plan' ? 'Đóng biểu mẫu' : 'Lập kế hoạch bảo trì'}
          </Button>
          <Button variant="secondary" onClick={() => setForm(form === 'change' ? null : 'change')}>
            {form === 'change' ? 'Đóng biểu mẫu' : 'Đề nghị thay đổi thiết bị'}
          </Button>
        </div>
      )}
      {tech && form === 'plan' && (
        <PlanForm
          api={api}
          buildingId={buildingId}
          onDone={() => {
            setForm(null);
            reload();
          }}
        />
      )}
      {tech && form === 'change' && (
        <AssetChangeForm api={api} buildingId={buildingId} onDone={() => setForm(null)} />
      )}
      {tech && (
        <Link to="/maintenance/scan" className="inline-block min-h-12 py-3 text-teal-800 underline">
          Quét QR thiết bị
        </Link>
      )}
      {showTasks && (
        <section aria-labelledby="mnt-list-h" className="space-y-3">
          <h2 id="mnt-list-h" className="text-xl font-semibold">
            {head && !tech ? 'Việc bảo trì trong tòa' : 'Danh sách việc'}
          </h2>
          <div className="flex flex-wrap items-end gap-3">
            <SelectField
              label="Trạng thái"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="">Tất cả</option>
              {Object.entries(TASK_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </SelectField>
            <label className="flex min-h-12 items-center gap-3">
              <input
                type="checkbox"
                className="size-6"
                checked={overdue}
                onChange={(e) => setOverdue(e.target.checked)}
              />
              Chỉ việc quá hạn
            </label>
          </div>
          <DataRegion state={state}>
            <DataTable
              caption="Danh sách việc bảo trì"
              rows={tasks}
              rowKey={(t) => t.id}
              columns={[
                {
                  key: 'asset',
                  header: 'Thiết bị',
                  render: (t) =>
                    t.work_order_id ? (
                      <Link
                        className="inline-block min-h-12 py-3 text-teal-800 underline"
                        to={`/maintenance/work-orders/${t.work_order_id}`}
                        aria-label={`Mở việc ${t.asset_code}`}
                      >
                        {t.asset_code} · {t.asset_name}
                      </Link>
                    ) : (
                      `${t.asset_code} · ${t.asset_name}`
                    ),
                },
                {
                  key: 'due',
                  header: 'Hạn',
                  render: (t) => t.due_date.split('-').reverse().join('/'),
                },
                { key: 'shift', header: 'Ca', render: (t) => t.shift ?? '—' },
                {
                  key: 'status',
                  header: 'Trạng thái',
                  render: (t) => (
                    <span className="flex flex-wrap gap-2">
                      <StatusBadge tone={TASK_TONE[t.status]}>{TASK_LABEL[t.status]}</StatusBadge>
                      {t.overdue && t.status !== 'overdue' && (
                        <StatusBadge tone="danger">Quá hạn</StatusBadge>
                      )}
                    </span>
                  ),
                },
              ]}
            />
            <LoadMore nextCursor={next} loading={loadingMore} onLoad={() => void more()} />
          </DataRegion>
        </section>
      )}
      {(head || rep) && <ApprovalQueue api={api} roles={roles} reloadKey={revision} />}
      {rep && !head && <PlansList api={api} />}
      {head && <MaintenanceReport api={api} />}
      {showTasks && <AssetQrPanel api={api} />}
    </main>
  );
}

/** BQT_REP: plans visible to the board (those with a BQT step). */
function PlansList({ api }: { api: ReturnType<typeof createSessionApi> }) {
  const [state, setState] = useState<DataState>({ kind: 'loading' });
  const [plans, setPlans] = useState<Plan[]>([]);
  useEffect(() => {
    let active = true;
    api.client
      .GET('/maintenance-plans', { params: { query: { limit: 50 } } })
      .then(({ data }) => {
        if (!active) return;
        setPlans(data?.items ?? []);
        setState(
          data?.items.length
            ? { kind: 'ready' }
            : { kind: 'empty', message: 'Chưa có kế hoạch nào.' },
        );
      })
      .catch((error: unknown) => {
        if (!active) return;
        const p = problemOf(error, 'GET');
        setState({ kind: 'error', message: p.message, requestId: p.requestId });
      });
    return () => {
      active = false;
    };
  }, [api]);
  return (
    <section aria-labelledby="mnt-plans-h" className="space-y-3">
      <h2 id="mnt-plans-h" className="text-xl font-semibold">
        Kế hoạch bảo trì
      </h2>
      <DataRegion state={state}>
        <DataTable
          caption="Kế hoạch bảo trì"
          rows={plans}
          rowKey={(p) => p.id}
          columns={[
            {
              key: 'asset',
              header: 'Thiết bị',
              render: (p) => `${p.asset_code} · ${p.asset_name}`,
            },
            { key: 'cycle', header: 'Chu kỳ', render: (p) => `${p.interval_days} ngày` },
            { key: 'status', header: 'Trạng thái', render: (p) => APPROVAL_LABEL[p.status] },
          ]}
        />
      </DataRegion>
    </section>
  );
}
