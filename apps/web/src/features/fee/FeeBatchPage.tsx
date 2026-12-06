import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import type { components } from '../../api/schema';
import { ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import {
  Button,
  DataRegion,
  ReasonDialog,
  SelectField,
  StatusBadge,
  TextArea,
  TextField,
  formatVnd,
} from '../../ui';
import { useSession } from '../auth/session';
import { createSessionApi } from '../auth/session-api';
import { useUnits } from '../pay/pay-common';
import { PrintNotices } from './PrintNotices';
import {
  BATCH_STATUS,
  NOTICE_LABEL,
  NOTICE_STATUS,
  type Batch,
  type Notice,
  type NoticeSummary,
} from './fee-common';

type Period = components['schemas']['BillingPeriodDto'];
type Building = components['schemas']['BuildingDto'];
type Job = components['schemas']['JobResponseDto'];
type Api = ReturnType<typeof createSessionApi>;
type Run = (label: string, work: () => Promise<unknown>) => Promise<void>;

const STAFF = ['ACCOUNTANT', 'BQL_HEAD', 'BQT_REP'];
const POLL_MS = 1500;
const newKey = () => crypto.randomUUID();
const wholeVnd = (v: string) => /^\d+$/.test(v.trim()) && Number.isSafeInteger(Number(v));

/** UF-K1 (draft, edit, submit) and UF-B2 (review, approve, reject). The server decides authorization (D-100). */
export function FeeBatchPage() {
  const { user } = useSession();
  const roles = useMemo(() => user?.roles.map((r) => r.role_code) ?? [], [user]);
  if (!roles.some((r) => STAFF.includes(r))) {
    return (
      <main className="p-6">
        <h1 className="text-4xl">Không có quyền xem thông báo phí</h1>
        <Link
          to="/"
          className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
        >
          Về trang chủ
        </Link>
      </main>
    );
  }
  return <Batches key={user?.id} roles={roles} />;
}

function Batches({ roles }: { roles: string[] }) {
  const api = useMemo(() => createSessionApi(() => window.location.assign('/login')), []);
  const can = (...wanted: string[]) => roles.some((r) => wanted.includes(r));
  // The BQT may not read billing periods or buildings: it gets its batches without that filter.
  const scoped = can('ACCOUNTANT', 'BQL_HEAD');
  const [hasMore, setHasMore] = useState(false);
  const [periods, setPeriods] = useState<Period[]>([]);
  const [buildings, setBuildings] = useState<Building[]>([]);
  const [periodId, setPeriodId] = useState('');
  const [buildingId, setBuildingId] = useState('');
  const [batches, setBatches] = useState<Batch[]>([]);
  // The period × building the list belongs to. "Loaded" is derived from it, never reset by hand: a
  // change event that repeats the current value starts no new request, so a reset flag would stick.
  const scopeKey = `${periodId}:${buildingId}`;
  const [loadedKey, setLoadedKey] = useState<string>();
  const loaded = loadedKey === scopeKey;
  // A failed read replaces the spinner (RV-05); it is cleared when the next list request starts.
  const [listProblem, setListProblem] = useState<UiProblem | null>(null);
  const [selected, setSelected] = useState('');
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [jobId, setJobId] = useState('');
  const draftKey = useRef(newKey());

  const run = useCallback<Run>(async (label, work) => {
    setBusy(true);
    setProblem(null);
    setMessage('');
    try {
      await work();
      setMessage(label);
      setRevision((n) => n + 1);
    } catch (error) {
      setProblem(problemOf(error, 'POST'));
    } finally {
      setBusy(false);
    }
  }, []);
  const refresh = useCallback(() => setRevision((n) => n + 1), []);

  useEffect(() => {
    if (!scoped) return;
    const abort = new AbortController();
    (async () => {
      try {
        const [p, b] = await Promise.all([
          api.client.GET('/billing-periods', { signal: abort.signal }),
          api.client.GET('/buildings', { signal: abort.signal }),
        ]);
        if (abort.signal.aborted) return;
        setPeriods(p.data?.items ?? []);
        setBuildings(b.data?.items ?? []);
        setPeriodId((cur) => cur || p.data?.items[0]?.id || '');
        setBuildingId((cur) => cur || b.data?.items[0]?.id || '');
      } catch (error) {
        if (!abort.signal.aborted) setListProblem(problemOf(error, 'GET'));
      }
    })();
    return () => abort.abort();
  }, [api, scoped]);

  useEffect(() => {
    if (scoped && (!periodId || !buildingId)) return;
    const abort = new AbortController();
    setListProblem(null);
    api.client
      .GET('/fee-batches', {
        params: {
          query: {
            ...(scoped ? { period_id: periodId, building_id: buildingId } : {}),
            limit: 50,
          },
        },
        signal: abort.signal,
      })
      .then(({ data }) => {
        if (abort.signal.aborted) return;
        setBatches(data?.items ?? []);
        setHasMore(Boolean(data?.next_cursor));
        setLoadedKey(scopeKey);
      })
      .catch((error: unknown) => {
        if (!abort.signal.aborted) setListProblem(problemOf(error, 'GET'));
      });
    return () => abort.abort();
  }, [api, scoped, periodId, buildingId, scopeKey, revision]);

  function startDraft() {
    void run('Đã bắt đầu lập dự thảo. Theo dõi tiến độ bên dưới.', async () => {
      const { data } = await api.client.POST('/fee-notices/draft-batch', {
        body: { period_id: periodId, building_id: buildingId },
        headers: { 'Idempotency-Key': draftKey.current },
      });
      draftKey.current = newKey();
      if (data) {
        setJobId(data.job_id);
        setSelected(data.batch_id);
      }
    });
  }

  return (
    <main className="mx-auto max-w-5xl space-y-8 p-4 lg:p-8">
      <header>
        <Link
          to="/"
          className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
        >
          Về trang chủ
        </Link>
        <h1 className="mt-2 text-4xl">Thông báo phí</h1>
        <p className="text-muted">Thông báo phí {NOTICE_LABEL}.</p>
      </header>
      <ProblemNotice problem={problem} />
      {message && (
        <p role="status" className="rounded-control bg-accent-soft p-3 text-accent-strong">
          {message}
        </p>
      )}
      {scoped && (
        <section aria-labelledby="scope-h" className="space-y-3">
          <h2 id="scope-h" className="text-2xl">
            Kỳ và tòa
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <SelectField
              label="Kỳ thanh toán"
              value={periodId}
              onChange={(e) => {
                setPeriodId(e.target.value);
                setSelected('');
              }}
            >
              {periods.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code}
                </option>
              ))}
            </SelectField>
            <SelectField
              label="Tòa nhà"
              value={buildingId}
              onChange={(e) => {
                setBuildingId(e.target.value);
                setSelected('');
              }}
            >
              {buildings.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </SelectField>
          </div>
          {can('ACCOUNTANT') && (
            <Button disabled={busy || !periodId || !buildingId} onClick={startDraft}>
              Lập dự thảo thông báo phí
            </Button>
          )}
          {jobId && <JobProgress api={api} jobId={jobId} onDone={refresh} />}
        </section>
      )}

      <section aria-labelledby="list-h" className="space-y-3">
        <h2 id="list-h" className="text-2xl">
          Lô thông báo
        </h2>
        {!scoped && (
          <p className="text-muted">
            Gồm các lô đang chờ Ban quản trị duyệt, đã duyệt hoặc đã phát hành.
            {hasMore ? ' Chỉ hiện 50 lô mới nhất.' : ''}
          </p>
        )}
        {loaded && <ProblemNotice problem={listProblem} />}
        <DataRegion
          state={
            !loaded
              ? listProblem
                ? {
                    kind: 'error',
                    message: listProblem.message,
                    requestId: listProblem.requestId,
                    // Without a period and building there is no list request to repeat.
                    onRetry: !scoped || (periodId && buildingId) ? refresh : undefined,
                  }
                : { kind: 'loading' }
              : batches.length === 0
                ? {
                    kind: 'empty',
                    message: scoped
                      ? 'Chưa có lô thông báo cho kỳ và tòa này.'
                      : 'Chưa có lô thông báo nào cho Ban quản trị.',
                  }
                : { kind: 'ready' }
          }
        >
          <ul className="divide-y divide-line rounded-control border border-line">
            {batches.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
                <div>
                  <p className="font-medium">
                    Lô #{b.id} · phiên bản {b.version}
                    {scoped ? '' : ` · mã kỳ ${b.period_id} · mã tòa ${b.building_id}`}
                  </p>
                  <p className="text-sm text-muted">
                    {b.notice_count} thông báo · tổng {formatVnd(b.total_vnd)}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <StatusBadge>{BATCH_STATUS[b.status]}</StatusBadge>
                  <Button
                    variant="secondary"
                    aria-pressed={selected === b.id}
                    onClick={() => setSelected(b.id)}
                  >
                    Xem lô #{b.id}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </DataRegion>
      </section>

      {selected && (
        <BatchDetail
          key={selected}
          api={api}
          id={selected}
          can={can}
          busy={busy}
          run={run}
          revision={revision}
          onChanged={refresh}
        />
      )}
    </main>
  );
}

function JobProgress({ api, jobId, onDone }: { api: Api; jobId: string; onDone: () => void }) {
  const [job, setJob] = useState<Job>();
  const [failed, setFailed] = useState(false);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setJob(undefined);
    setFailed(false);
    const tick = async () => {
      try {
        const { data } = await api.client.GET('/jobs/{id}', { params: { path: { id: jobId } } });
        if (stop) return;
        if (data) {
          setJob(data);
          if (data.status === 'done') return done.current();
          if (data.status === 'failed' || data.status === 'dead') return setFailed(true);
        }
      } catch {
        if (!stop) return setFailed(true);
      }
      timer = setTimeout(() => void tick(), POLL_MS);
    };
    void tick();
    return () => {
      stop = true;
      if (timer) clearTimeout(timer);
    };
  }, [api, jobId]);
  if (failed)
    return (
      <p role="alert" className="text-danger-text">
        Việc lập dự thảo gặp lỗi. Vui lòng thử lại hoặc liên hệ quản trị.
      </p>
    );
  const c = job?.children;
  return (
    <p role="status">
      {job?.status === 'done'
        ? 'Đã lập xong dự thảo.'
        : `Đang lập dự thảo…${c && c.total > 0 ? ` ${c.done}/${c.total} tác vụ con` : ''}`}
    </p>
  );
}

const STEP_STATUS = {
  pending: 'đang chờ',
  approved: 'đã duyệt',
  rejected: 'đã trả về',
  cancelled: 'đã hủy',
} as const;

function BatchDetail({
  api,
  id,
  can,
  busy,
  run,
  revision,
  onChanged,
}: {
  api: Api;
  id: string;
  can: (...r: string[]) => boolean;
  busy: boolean;
  run: Run;
  revision: number;
  onChanged: () => void;
}) {
  const [batch, setBatch] = useState<Batch>();
  const [notices, setNotices] = useState<NoticeSummary[]>([]);
  const [held, setHeld] = useState<NoticeSummary[]>([]);
  const [blocked, setBlocked] = useState<string[]>([]);
  const [error, setError] = useState<UiProblem | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [rejectError, setRejectError] = useState('');
  const [editing, setEditing] = useState('');

  useEffect(() => {
    const abort = new AbortController();
    const signal = abort.signal;
    (async () => {
      try {
        const [b, n, u] = await Promise.all([
          api.client.GET('/fee-batches/{id}', { params: { path: { id } }, signal }),
          api.client.GET('/fee-notices', {
            params: { query: { batch_id: id, limit: 100 } },
            signal,
          }),
          api.client.GET('/fee-batches/{id}/blocked-units', { params: { path: { id } }, signal }),
        ]);
        // L-14: notices policy `hold` left behind, read apart so that a long batch cannot hide them.
        const left =
          b.data?.status === 'issued' && b.data.missing_reading_count > 0
            ? await Promise.all(
                (['pending_review', 'pending_bqt'] as const).map((status) =>
                  api.client.GET('/fee-notices', {
                    params: { query: { batch_id: id, status, limit: 100 } },
                    signal,
                  }),
                ),
              )
            : [];
        if (signal.aborted) return;
        setBatch(b.data);
        setNotices(n.data?.items ?? []);
        setHeld(left.flatMap((r) => r.data?.items ?? []).filter((x) => x.missing_reading));
        setBlocked(u.data?.unit_ids ?? []);
      } catch (e) {
        if (!signal.aborted) setError(problemOf(e, 'GET'));
      }
    })();
    return () => abort.abort();
  }, [api, id, revision]);

  // Flat codes for the labels; a role that cannot read them keeps the id.
  const { units } = useUnits(api, batch?.building_id ?? '');
  const unitCode = (unitId: string) => units.find((u) => u.id === unitId)?.label ?? unitId;

  const issuing = batch?.issue_state === 'issuing';
  useEffect(() => {
    if (!issuing) return;
    const timer = setTimeout(onChanged, POLL_MS);
    return () => clearTimeout(timer);
  }, [issuing, onChanged, revision]);

  if (!batch)
    return (
      <DataRegion state={error ? { kind: 'error', message: error.message } : { kind: 'loading' }} />
    );

  const issue = () =>
    run('Đã bắt đầu phát hành lô', async () => {
      await api.client.POST('/fee-batches/{id}/issue', {
        params: { path: { id }, header: { 'Idempotency-Key': newKey() } },
      });
    });

  const release = (noticeId: string) =>
    run('Đã phát hành thông báo đang giữ', async () => {
      await api.client.POST('/fee-notices/{id}/issue', {
        params: { path: { id: noticeId }, header: { 'Idempotency-Key': newKey() } },
      });
    });

  const act = (label: string, path: 'submit' | 'review' | 'approve' | 'approve-bqt') =>
    run(label, async () => {
      const opts = { params: { path: { id } }, headers: { 'Idempotency-Key': newKey() } };
      if (path === 'submit') await api.client.POST('/fee-batches/{id}/submit', opts);
      else if (path === 'review') await api.client.POST('/fee-batches/{id}/review', opts);
      else if (path === 'approve') await api.client.POST('/fee-batches/{id}/approve', opts);
      else await api.client.POST('/fee-batches/{id}/approve-bqt', opts);
    });

  async function reject(reason: string) {
    setRejectError('');
    try {
      await api.client.POST('/fee-batches/{id}/reject', {
        params: { path: { id } },
        body: { reason },
        headers: { 'Idempotency-Key': newKey() },
      });
      setRejecting(false);
      onChanged();
    } catch (e) {
      setRejectError(problemOf(e).message);
    }
  }

  const status = batch.status;
  const editable = status === 'draft' && can('ACCOUNTANT');
  return (
    <section aria-labelledby="detail-h" className="space-y-5">
      <h2 id="detail-h" className="text-2xl">
        Chi tiết lô #{batch.id}
      </h2>
      <p>
        Trạng thái: <StatusBadge>{BATCH_STATUS[status]}</StatusBadge>
      </p>
      {issuing && <p role="status">Đang phát hành lô…</p>}
      {batch.issue_state === 'partially_failed' && (
        <p role="alert" className="rounded-control bg-danger-soft p-3 text-danger-text">
          Phát hành chưa hoàn tất. Bấm &quot;Phát hành lại&quot; để xử lý phần còn lại.
        </p>
      )}
      <p>
        {batch.notice_count} thông báo · tổng {formatVnd(batch.total_vnd)} · thông báo phí{' '}
        {NOTICE_LABEL}.
      </p>
      {(batch.missing_reading_count > 0 || blocked.length > 0) && (
        <div
          role="alert"
          className="space-y-1 rounded-control border border-warning/50 bg-warning-soft p-3"
        >
          {batch.missing_reading_count > 0 && (
            <p>
              {batch.missing_reading_count} căn thiếu chỉ số nước: chưa tính tiền nước cho các căn
              này.
            </p>
          )}
          {blocked.length > 0 && (
            <p>
              {blocked.length} căn thiếu diện tích nên chưa có thông báo (mã căn:{' '}
              {blocked.map(unitCode).join(', ')}). Bổ sung hồ sơ căn rồi lập lại dự thảo.
            </p>
          )}
        </div>
      )}
      {held.length > 0 && (
        <section aria-labelledby="held-h" className="space-y-2">
          <h3 id="held-h" className="text-lg font-semibold">
            Đang giữ vì thiếu chỉ số
          </h3>
          <p className="text-sm text-muted">
            Phát hành riêng thu các khoản đã duyệt, không gồm tiền nước; hạn thanh toán được lùi nếu
            đã quá gần. Còn thông báo đang giữ thì chưa đóng sổ được kỳ.
          </p>
          <ul className="divide-y divide-line rounded-control border border-line">
            {held.map((n) => (
              <li key={n.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
                <p>
                  Căn {unitCode(n.unit_id)} · {formatVnd(n.total_vnd)}
                </p>
                {can('BQL_HEAD') && (
                  <Button disabled={busy} onClick={() => void release(n.id)}>
                    Phát hành riêng căn {unitCode(n.unit_id)}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {batch.last_reject_reason && (
        <p className="rounded-control bg-danger-soft p-3 text-danger-text">
          Lý do trả về: {batch.last_reject_reason}
        </p>
      )}
      {batch.steps.length > 0 && (
        <ol aria-label="Các bước duyệt" className="space-y-1">
          {batch.steps.map((s) => (
            <li key={`${s.round}-${s.step}`}>
              Vòng {s.round} · bước {s.step} ({s.role}): {STEP_STATUS[s.status]}
              {s.reason ? ` — ${s.reason}` : ''}
            </li>
          ))}
        </ol>
      )}
      <div className="flex flex-wrap gap-3">
        {status === 'draft' && can('ACCOUNTANT') && (
          <Button disabled={busy} onClick={() => void act('Đã trình lô', 'submit')}>
            Trình lô
          </Button>
        )}
        {status === 'pending_review' && (
          <>
            {!batch.reviewed_by && (
              <Button disabled={busy} onClick={() => void act('Đã kiểm lô', 'review')}>
                Xác nhận đã kiểm
              </Button>
            )}
            <Button disabled={busy} onClick={() => void act('Đã duyệt lô', 'approve')}>
              Duyệt lô
            </Button>
          </>
        )}
        {status === 'pending_bqt' && (
          <Button disabled={busy} onClick={() => void act('Ban quản trị đã duyệt', 'approve-bqt')}>
            Ban quản trị duyệt
          </Button>
        )}
        {(status === 'pending_review' || status === 'pending_bqt') && (
          <Button variant="danger" disabled={busy} onClick={() => setRejecting(true)}>
            Trả về
          </Button>
        )}
        {status === 'issued' && <PrintNotices api={api} batchId={batch.id} unitCode={unitCode} />}
        {status === 'approved' && can('BQL_HEAD') && (
          <Button disabled={busy || issuing} onClick={() => void issue()}>
            {batch.issue_state === 'partially_failed' ? 'Phát hành lại' : 'Phát hành'}
          </Button>
        )}
      </div>
      <ReasonDialog
        open={rejecting}
        title="Trả lô về dự thảo"
        onClose={() => setRejecting(false)}
        onConfirm={(r) => void reject(r)}
        error={rejectError}
      />
      <p className="text-sm text-muted">
        Lý do trả về không được chứa dữ liệu cá nhân (tên, số điện thoại, CCCD).
      </p>

      <h3 className="text-lg font-semibold">Thông báo trong lô</h3>
      {notices.length === 0 ? (
        <p className="text-muted">Chưa có thông báo trong lô.</p>
      ) : (
        <ul className="divide-y divide-line rounded-control border border-line">
          {notices.map((n) => (
            <li key={n.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
              <div>
                <p className="font-medium">Căn {unitCode(n.unit_id)}</p>
                <p className="text-sm text-muted">
                  {formatVnd(n.total_vnd)}
                  {n.due_date ? ` · hạn ${n.due_date}` : ''}
                  {n.missing_reading ? ' · thiếu chỉ số nước' : ''}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <StatusBadge>{NOTICE_STATUS[n.status]}</StatusBadge>
                <Button
                  variant="secondary"
                  aria-pressed={editing === n.id}
                  onClick={() => setEditing(editing === n.id ? '' : n.id)}
                >
                  {editable ? 'Sửa' : 'Xem'} căn {unitCode(n.unit_id)}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <NoticePanel
          key={editing}
          api={api}
          id={editing}
          unitCode={unitCode}
          editable={editable}
          busy={busy}
          run={run}
          onSaved={onChanged}
        />
      )}
    </section>
  );
}

function NoticePanel({
  api,
  id,
  editable,
  busy,
  run,
  onSaved,
  unitCode,
}: {
  api: Api;
  id: string;
  unitCode: (unitId: string) => string;
  editable: boolean;
  busy: boolean;
  run: Run;
  onSaved: () => void;
}) {
  const [notice, setNotice] = useState<Notice>();
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [rev, setRev] = useState(0);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [due, setDue] = useState('');
  const [newAmount, setNewAmount] = useState('');
  const [newReason, setNewReason] = useState('');
  const [invalid, setInvalid] = useState('');

  useEffect(() => {
    const abort = new AbortController();
    api.client
      .GET('/fee-notices/{id}', { params: { path: { id } }, signal: abort.signal })
      .then(({ data }) => {
        if (abort.signal.aborted || !data) return;
        setNotice(data);
        setDue(data.due_date ?? '');
        setAmounts({});
        setReasons({});
      })
      .catch((e: unknown) => {
        if (!abort.signal.aborted) setProblem(problemOf(e, 'GET'));
      });
    return () => abort.abort();
  }, [api, id, rev]);

  if (!notice)
    return (
      <DataRegion
        state={problem ? { kind: 'error', message: problem.message } : { kind: 'loading' }}
      />
    );

  const after = () => {
    setRev((n) => n + 1);
    onSaved();
  };

  function save(e: FormEvent) {
    e.preventDefault();
    setInvalid('');
    const edits = Object.entries(amounts)
      .filter(
        ([lineId, v]) =>
          v.trim() !== '' && Number(v) !== notice?.lines.find((l) => l.id === lineId)?.amount_vnd,
      )
      .map(([line_id, v]) => ({ line_id, v, reason: (reasons[line_id] ?? '').trim() }));
    if (edits.some((x) => !wholeVnd(x.v))) return setInvalid('Số tiền phải là số nguyên đồng.');
    if (edits.some((x) => !x.reason)) return setInvalid('Mỗi khoản sửa cần lý do.');
    const dueChanged = !!due && due !== notice?.due_date;
    if (edits.length === 0 && !dueChanged) return setInvalid('Chưa có thay đổi để lưu.');
    void run('Đã lưu chỉnh sửa dự thảo', async () => {
      await api.client.PATCH('/fee-notices/{id}', {
        params: { path: { id } },
        body: {
          ...(dueChanged ? { due_date: due } : {}),
          line_edits: edits.map((x) => ({
            line_id: x.line_id,
            amount_vnd: Number(x.v),
            reason: x.reason,
          })),
        },
      });
      after();
    });
  }

  function addLine(e: FormEvent) {
    e.preventDefault();
    setInvalid('');
    if (!wholeVnd(newAmount)) return setInvalid('Số tiền phải là số nguyên đồng.');
    if (!newReason.trim()) return setInvalid('Khoản thủ công cần lý do.');
    void run('Đã thêm khoản thủ công', async () => {
      await api.client.POST('/fee-notices/{id}/lines', {
        params: { path: { id } },
        body: { amount_vnd: Number(newAmount), reason: newReason.trim() },
        headers: { 'Idempotency-Key': newKey() },
      });
      setNewAmount('');
      setNewReason('');
      after();
    });
  }

  return (
    <section
      aria-label={`Thông báo căn ${unitCode(notice.unit_id)}`}
      className="space-y-4 rounded-control border border-line p-4"
    >
      <h3 className="text-lg font-semibold">Thông báo phí căn {unitCode(notice.unit_id)}</h3>
      <p className="font-medium">{notice.label || `Thông báo phí ${NOTICE_LABEL}`}</p>
      <ProblemNotice problem={problem} />
      <form onSubmit={save} className="space-y-4">
        <ul className="space-y-3">
          {notice.lines.map((l) => (
            <li key={l.id} className="space-y-2 border-b border-line pb-3">
              <p className="font-medium">
                {l.fee_type_name}: {formatVnd(l.amount_vnd)}
                {l.manual_reason ? ` (thủ công: ${l.manual_reason})` : ''}
              </p>
              {editable && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <TextField
                    label={`Số tiền mới: ${l.fee_type_name} (đồng)`}
                    inputMode="numeric"
                    value={amounts[l.id] ?? ''}
                    onChange={(e) => setAmounts({ ...amounts, [l.id]: e.target.value })}
                  />
                  <TextField
                    label={`Lý do sửa: ${l.fee_type_name}`}
                    value={reasons[l.id] ?? ''}
                    onChange={(e) => setReasons({ ...reasons, [l.id]: e.target.value })}
                  />
                </div>
              )}
              {editable && l.manual_reason && (
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() =>
                    void run('Đã xóa khoản thủ công', async () => {
                      await api.client.PATCH('/fee-notices/{id}', {
                        params: { path: { id } },
                        body: { remove_line_ids: [l.id] },
                      });
                      after();
                    })
                  }
                >
                  Xóa khoản thủ công {l.fee_type_name}
                </Button>
              )}
            </li>
          ))}
        </ul>
        <p className="font-semibold">Tổng: {formatVnd(notice.total_vnd)}</p>
        {editable && (
          <>
            <TextField
              label="Hạn thanh toán"
              type="date"
              value={due}
              onChange={(e) => setDue(e.target.value)}
            />
            <Button type="submit" disabled={busy}>
              Lưu chỉnh sửa
            </Button>
          </>
        )}
      </form>
      {editable && (
        <form onSubmit={addLine} className="space-y-3">
          <h4 className="font-semibold">Thêm khoản thủ công</h4>
          <TextField
            label="Số tiền khoản thủ công (đồng)"
            inputMode="numeric"
            value={newAmount}
            onChange={(e) => setNewAmount(e.target.value)}
          />
          <TextArea
            label="Lý do khoản thủ công (bắt buộc, không ghi dữ liệu cá nhân)"
            value={newReason}
            onChange={(e) => setNewReason(e.target.value)}
          />
          <Button type="submit" variant="secondary" disabled={busy}>
            Thêm khoản
          </Button>
        </form>
      )}
      {invalid && (
        <p role="alert" className="text-danger-text">
          {invalid}
        </p>
      )}
    </section>
  );
}
