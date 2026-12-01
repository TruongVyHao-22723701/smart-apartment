import { useCallback, useEffect, useState } from 'react';
import { ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import {
  Button,
  DataRegion,
  DataTable,
  ReasonDialog,
  StatusBadge,
  TextField,
  formatVietnamDate,
  type DataState,
} from '../../ui';
import type { createSessionApi } from '../auth/session-api';
import {
  ACTION_LABEL,
  APPROVAL_LABEL,
  TASK_LABEL,
  idem,
  type AssetChange,
  type Plan,
  type Task,
} from './labels';

type Api = ReturnType<typeof createSessionApi>;
type Target = { kind: 'plan' | 'change'; id: string };

/** Approve (omitted decision) or reject with a reason (FR-MNT-06). */
function useDecision(api: Api, onDone: () => void) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  async function decide(target: Target, reason?: string): Promise<boolean> {
    if (busy) return false;
    setBusy(true);
    setProblem(null);
    const body = reason ? { decision: 'rejected' as const, reason } : {};
    try {
      if (target.kind === 'plan')
        await api.client.POST('/maintenance-plans/{id}/approve', {
          params: { path: { id: target.id } },
          body,
          headers: idem(),
        });
      else
        await api.client.POST('/asset-changes/{id}/approve', {
          params: { path: { id: target.id } },
          body,
          headers: idem(),
        });
      onDone();
      return true;
    } catch (err) {
      setProblem(problemOf(err, 'POST'));
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, problem, decide };
}

/** UF-B8 (BQL_HEAD step 1 + asset changes) and BQT_REP step 2 of plans. */
export function ApprovalQueue({
  api,
  roles,
  reloadKey,
  buildingId,
}: {
  api: Api;
  roles: string[];
  reloadKey: number;
  buildingId: string;
}) {
  const head = roles.includes('BQL_HEAD');
  const rep = roles.includes('BQT_REP');
  const [plans, setPlans] = useState<Plan[]>([]);
  const [changes, setChanges] = useState<AssetChange[]>([]);
  const [state, setState] = useState<DataState>({ kind: 'loading' });
  const [revision, setRevision] = useState(0);
  const [rejecting, setRejecting] = useState<Target | null>(null);
  const reload = useCallback(() => setRevision((n) => n + 1), []);
  const { busy, problem, decide } = useDecision(api, reload);

  useEffect(() => {
    let active = true;
    setState({ kind: 'loading' });
    Promise.all([
      api.client.GET('/maintenance-plans', {
        params: {
          query: {
            status: 'pending',
            limit: 50,
            ...(buildingId ? { building_id: buildingId } : {}),
          },
        },
      }),
      head
        ? api.client.GET('/asset-changes', { params: { query: { status: 'pending', limit: 50 } } })
        : Promise.resolve({ data: undefined }),
    ])
      .then(([p, c]) => {
        if (!active) return;
        const pl = p.data?.items ?? [];
        const ch = c.data?.items ?? [];
        setPlans(pl);
        setChanges(ch);
        setState(
          pl.length + ch.length
            ? { kind: 'ready' }
            : { kind: 'empty', message: 'Không có mục nào chờ duyệt.' },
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
  }, [api, head, revision, reloadKey, reload, buildingId]);

  const canDecide = (p: Plan) => (head && p.pending_step === 1) || (rep && p.pending_step === 2);
  return (
    <section aria-labelledby="mnt-queue-h" className="space-y-3">
      <h2 id="mnt-queue-h" className="text-xl font-semibold">
        Hàng chờ duyệt
      </h2>
      <ProblemNotice problem={problem} />
      <DataRegion state={state}>
        {plans.length > 0 && (
          <DataTable
            caption="Kế hoạch bảo trì chờ duyệt"
            rows={plans}
            rowKey={(p) => p.id}
            columns={[
              {
                key: 'asset',
                header: 'Thiết bị',
                render: (p) => `${p.asset_code} · ${p.asset_name}`,
              },
              { key: 'cycle', header: 'Chu kỳ', render: (p) => `${p.interval_days} ngày` },
              {
                key: 'from',
                header: 'Hiệu lực',
                render: (p) => p.effective_from.split('-').reverse().join('/'),
              },
              {
                key: 'step',
                header: 'Trạng thái',
                render: (p) => (
                  <StatusBadge tone="warning">
                    {APPROVAL_LABEL[p.status]}
                    {p.pending_step ? ` · bước ${p.pending_step}` : ''}
                  </StatusBadge>
                ),
              },
              {
                key: 'act',
                header: 'Thao tác',
                render: (p) =>
                  canDecide(p) ? (
                    <span className="flex flex-wrap gap-2">
                      <Button
                        disabled={busy}
                        aria-label={`Duyệt kế hoạch ${p.asset_code}`}
                        onClick={() => void decide({ kind: 'plan', id: p.id })}
                      >
                        Duyệt{p.pending_step === 2 ? ' bước 2' : ''}
                      </Button>
                      <Button
                        variant="secondary"
                        disabled={busy}
                        aria-label={`Từ chối kế hoạch ${p.asset_code}`}
                        onClick={() => setRejecting({ kind: 'plan', id: p.id })}
                      >
                        Từ chối
                      </Button>
                    </span>
                  ) : (
                    '—'
                  ),
              },
            ]}
          />
        )}
        {changes.length > 0 && (
          <DataTable
            caption="Đề nghị thay đổi thiết bị chờ duyệt"
            rows={changes}
            rowKey={(c) => c.id}
            columns={[
              { key: 'action', header: 'Loại', render: (c) => ACTION_LABEL[c.action] },
              {
                key: 'what',
                header: 'Nội dung',
                render: (c) =>
                  [c.proposed.code, c.proposed.name, c.asset_id ? `thiết bị #${c.asset_id}` : '']
                    .filter((v) => typeof v === 'string' && v)
                    .join(' · ') || '—',
              },
              {
                key: 'at',
                header: 'Gửi lúc',
                render: (c) => formatVietnamDate(c.created_at, true),
              },
              {
                key: 'act',
                header: 'Thao tác',
                render: (c) => (
                  <span className="flex flex-wrap gap-2">
                    <Button
                      disabled={busy}
                      aria-label={`Duyệt đề nghị ${c.id}`}
                      onClick={() => void decide({ kind: 'change', id: c.id })}
                    >
                      Duyệt
                    </Button>
                    <Button
                      variant="secondary"
                      disabled={busy}
                      aria-label={`Từ chối đề nghị ${c.id}`}
                      onClick={() => setRejecting({ kind: 'change', id: c.id })}
                    >
                      Từ chối
                    </Button>
                  </span>
                ),
              },
            ]}
          />
        )}
      </DataRegion>
      <ReasonDialog
        open={rejecting !== null}
        title="Từ chối: nêu lý do"
        pending={busy}
        error={problem?.message}
        onClose={() => setRejecting(null)}
        onConfirm={(reason) => {
          if (rejecting) void decide(rejecting, reason).then((ok) => ok && setRejecting(null));
        }}
      />
    </section>
  );
}

/** UF-B10: overdue maintenance report for a date range (FR-MNT-07). */
export function MaintenanceReport({ api, buildingId }: { api: Api; buildingId: string }) {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [error, setError] = useState('');
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [report, setReport] = useState<{
    total_due: number;
    overdue: number;
    overdue_rate: number;
    by_status: Record<string, number>;
  } | null>(null);

  async function run(e: { preventDefault: () => void }) {
    e.preventDefault();
    if (!from || !to) return setError('Vui lòng chọn khoảng ngày.');
    if (from > to) return setError('Ngày bắt đầu phải trước ngày kết thúc.');
    setError('');
    setProblem(null);
    try {
      const { data } = await api.client.GET('/reports/maintenance', {
        params: { query: { from, to, ...(buildingId ? { building_id: buildingId } : {}) } },
      });
      setReport(data ?? null);
    } catch (err) {
      setProblem(problemOf(err, 'GET'));
    }
  }
  return (
    <section aria-labelledby="mnt-report-h" className="space-y-3">
      <h2 id="mnt-report-h" className="text-xl font-semibold">
        Báo cáo việc bảo trì quá hạn
      </h2>
      <form onSubmit={(e) => void run(e)} noValidate className="flex flex-wrap items-end gap-3">
        <TextField
          label="Từ ngày"
          type="date"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
        />
        <TextField
          label="Đến ngày"
          type="date"
          value={to}
          onChange={(e) => setTo(e.target.value)}
        />
        <Button type="submit">Xem báo cáo</Button>
      </form>
      {error && (
        <p role="alert" className="text-red-800">
          {error}
        </p>
      )}
      <ProblemNotice problem={problem} />
      {report && (
        <DataTable
          caption={`Báo cáo ${from} đến ${to}`}
          rows={[
            { k: 'due', label: 'Việc đã đến hạn', v: String(report.total_due) },
            { k: 'overdue', label: 'Việc từng quá hạn', v: String(report.overdue) },
            {
              k: 'rate',
              label: 'Tỷ lệ quá hạn',
              v: `${Math.round(report.overdue_rate * 1000) / 10}%`,
            },
            ...Object.entries(report.by_status).map(([k, v]) => ({
              k: `s-${k}`,
              label: `Trạng thái: ${TASK_LABEL[k as Task['status']] ?? k}`,
              v: String(v),
            })),
          ]}
          rowKey={(r) => r.k}
          columns={[
            { key: 'label', header: 'Chỉ số', render: (r) => r.label },
            { key: 'v', header: 'Giá trị', render: (r) => r.v },
          ]}
        />
      )}
    </section>
  );
}
