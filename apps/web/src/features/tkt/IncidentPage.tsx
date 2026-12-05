import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import type { components } from '../../api/schema';
import { ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import {
  Button,
  DataRegion,
  DataTable,
  SelectField,
  StatusBadge,
  TextArea,
  TextField,
  formatVietnamDate,
  type DataState,
} from '../../ui';
import { useSession } from '../auth/session';
import { createSessionApi } from '../auth/session-api';
import { uploadPhoto } from './upload';

type Api = ReturnType<typeof createSessionApi>;
type Incident = components['schemas']['IncidentDto'];
type Detail = components['schemas']['IncidentDetailDto'];
type IncidentType = components['schemas']['OpenIncidentDto']['incident_type'];

const STAFF = ['ADMIN_CSKH', 'BQL_HEAD', 'TECH', 'GUARD'];
const ALLOWED = [...STAFF, 'BQT_REP'];

export const STATUS_LABEL: Record<Incident['status'], string> = {
  open: 'Mới mở',
  in_progress: 'Đang xử lý',
  pending_downgrade: 'Chờ quyết định hạ mức',
  recovered: 'Đã xác nhận phục hồi',
  closed: 'Đã đóng',
  downgraded: 'Đã hạ mức thành ticket',
};
const TYPE_LABEL: Record<IncidentType, string> = {
  power_outage: 'Mất điện',
  water_outage: 'Mất nước',
  lift_failure: 'Sự cố thang máy',
  flood: 'Ngập nước',
  fire: 'Cháy nổ (PCCC)',
  rescue: 'Cứu nạn',
  serious_hazard: 'Nguy cơ nghiêm trọng',
  other: 'Khác',
};

/** Lets a `datetime-local` value (device clock, no zone) go out as an instant with an offset. */
const toInstant = (local: string) => new Date(local).toISOString();

/**
 * UF-X1…X3 (Bảo vệ, Kỹ thuật, Hành chính, BQL) and UF-R1/R4 (the duty phone). The API decides who may
 * do what; the role only picks the controls. An offline entry is typed in by hand after the network
 * is back and carries `is_backfill` + the real time (NFR-13): nothing is stored or sent by itself.
 */
export function IncidentPage() {
  const { user } = useSession();
  const roles = useMemo(() => user?.roles.map((r) => r.role_code) ?? [], [user]);
  if (!roles.some((r) => ALLOWED.includes(r))) {
    return (
      <main className="p-6">
        <h1 className="text-4xl">Không có quyền xem sự cố khẩn</h1>
        <Link
          to="/"
          className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
        >
          Về trang chủ
        </Link>
      </main>
    );
  }
  return (
    <Incidents
      key={user?.id}
      roles={roles}
      userId={user?.id ?? ''}
      buildings={buildingsOf(user)}
      projectWide={
        user?.roles.some((r) => STAFF.includes(r.role_code) && r.building_id === null) ?? false
      }
    />
  );
}

function buildingsOf(user: ReturnType<typeof useSession>['user']): string[] {
  return [
    ...new Set(
      (user?.roles ?? [])
        .filter((r) => ALLOWED.includes(r.role_code) && r.building_id !== null)
        .map((r) => r.building_id as string),
    ),
  ];
}

export function EmergencyContact({ api, buildingId }: { api: Api; buildingId?: string }) {
  const [info, setInfo] = useState<components['schemas']['EmergencyContactDto'] | null>(null);
  useEffect(() => {
    let active = true;
    api.client
      .GET('/emergency-contact', {
        params: { query: buildingId ? { building_id: buildingId } : {} },
      })
      .then(({ data }) => active && setInfo(data ?? null))
      .catch(() => active && setInfo(null));
    return () => {
      active = false;
    };
  }, [api, buildingId]);
  if (!info) return null;
  return (
    <aside
      aria-label="Kênh khẩn chính"
      className="rounded-control border-2 border-danger bg-danger-soft p-4"
    >
      <p className="font-semibold text-danger-text">
        Gặp sự cố khẩn: gọi điện thoại trực{' '}
        {info.phone ? <span className="text-xl">{info.phone}</span> : '(chưa cấu hình)'}
      </p>
      <p className="mt-1 text-sm text-danger-text">{info.notice}</p>
    </aside>
  );
}

/** UF-R1: a resident or staff member reports an emergency; it becomes an urgent ticket and alerts staff. */
export function UrgentReport({ api, units }: { api: Api; units: string[] }) {
  const [open, setOpen] = useState(false);
  const [unit, setUnit] = useState(units[0] ?? '');
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const key = useRef(crypto.randomUUID());
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || text.trim().length < 5) return;
    setBusy(true);
    setProblem(null);
    try {
      await api.client.POST('/incident-reports', {
        body: { unit_id: unit, description: text.trim() },
        headers: { 'Idempotency-Key': key.current },
      });
      key.current = crypto.randomUUID();
      setDone(true);
      setText('');
    } catch (err) {
      setProblem(problemOf(err, 'POST'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-3">
      <Button variant="danger" onClick={() => setOpen((v) => !v)}>
        {open ? 'Đóng' : 'Báo sự cố khẩn qua ứng dụng'}
      </Button>
      {open && (
        <form onSubmit={(e) => void submit(e)} aria-label="Báo sự cố khẩn" className="space-y-3">
          <ProblemNotice problem={problem} />
          {units.length > 1 && (
            <SelectField label="Căn hộ" value={unit} onChange={(e) => setUnit(e.target.value)}>
              {units.map((u) => (
                <option key={u} value={u}>
                  Căn #{u}
                </option>
              ))}
            </SelectField>
          )}
          <TextArea label="Mô tả ngắn" value={text} onChange={(e) => setText(e.target.value)} />
          {done && (
            <p role="status">Đã gửi. Nhân viên đã được cảnh báo; hãy gọi số trực nếu nguy cấp.</p>
          )}
          <Button type="submit" disabled={busy}>
            Gửi báo khẩn
          </Button>
        </form>
      )}
    </div>
  );
}

function Incidents({
  roles,
  userId,
  buildings,
  projectWide,
}: {
  roles: string[];
  userId: string;
  buildings: string[];
  projectWide: boolean;
}) {
  const api = useMemo(() => createSessionApi(() => window.location.assign('/login')), []);
  const { id: selected } = useParams();
  const can = (...wanted: string[]) => roles.some((r) => wanted.includes(r));
  const [items, setItems] = useState<Incident[]>([]);
  const [state, setState] = useState<DataState>({ kind: 'loading' });
  const [active, setActive] = useState(true);
  const [creating, setCreating] = useState(false);
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision((n) => n + 1), []);

  useEffect(() => {
    let live = true;
    setState({ kind: 'loading' });
    api.client
      .GET('/incidents', { params: { query: { limit: 50, ...(active ? { active: true } : {}) } } })
      .then(({ data }) => {
        if (!live) return;
        setItems(data?.items ?? []);
        setState(
          data?.items.length
            ? { kind: 'ready' }
            : { kind: 'empty', message: 'Không có hồ sơ sự cố nào trong danh sách này.' },
        );
      })
      .catch((error: unknown) => {
        if (!live) return;
        const p = problemOf(error, 'GET');
        setState({ kind: 'error', message: p.message, requestId: p.requestId, onRetry: reload });
      });
    return () => {
      live = false;
    };
  }, [api, active, revision, reload]);

  return (
    <main className="mx-auto max-w-5xl space-y-6 p-4 lg:p-8">
      <Link
        to="/"
        className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
      >
        Về trang chủ
      </Link>
      <h1 className="text-4xl">Sự cố khẩn</h1>
      <EmergencyContact api={api} buildingId={buildings[0]} />
      {can(...STAFF) && (
        <div>
          <Button variant="secondary" onClick={() => setCreating((v) => !v)}>
            {creating ? 'Đóng biểu mẫu' : 'Mở hồ sơ sự cố'}
          </Button>
          {creating && (
            <OpenForm
              api={api}
              userId={userId}
              buildings={buildings}
              projectWide={projectWide}
              readsNames={can('ADMIN_CSKH', 'BQL_HEAD')}
              board={can('BQL_HEAD')}
              onDone={() => {
                setCreating(false);
                reload();
              }}
            />
          )}
        </div>
      )}
      <section aria-labelledby="inc-list-h" className="space-y-3">
        <h2 id="inc-list-h" className="text-2xl">
          Hồ sơ sự cố
        </h2>
        <label className="flex min-h-12 items-center gap-3">
          <input
            type="checkbox"
            className="size-6"
            checked={active}
            onChange={(e) => setActive(e.target.checked)}
          />
          Chỉ hồ sơ chưa đóng
        </label>
        <DataRegion state={state}>
          <DataTable
            caption="Danh sách sự cố"
            rows={items}
            rowKey={(i) => i.id}
            columns={[
              {
                key: 'id',
                header: 'Mã',
                render: (i) => (
                  <Link
                    className="inline-block min-h-12 py-3 text-accent-strong underline decoration-1 underline-offset-4 hover:decoration-2"
                    to={`/incidents/${i.id}`}
                    aria-label={`Mở sự cố ${i.id}`}
                  >
                    #{i.id}
                  </Link>
                ),
              },
              {
                key: 'type',
                header: 'Loại',
                render: (i) => TYPE_LABEL[i.incident_type as IncidentType] ?? i.incident_type,
              },
              {
                key: 'status',
                header: 'Trạng thái',
                render: (i) => (
                  <StatusBadge tone={i.status === 'closed' ? 'success' : 'warning'}>
                    {STATUS_LABEL[i.status]}
                  </StatusBadge>
                ),
              },
              {
                key: 'opened',
                header: 'Mở lúc',
                render: (i) => formatVietnamDate(i.opened_at, true),
              },
            ]}
          />
        </DataRegion>
      </section>
      {selected && (
        <IncidentDetail
          key={selected}
          api={api}
          id={selected}
          roles={roles}
          userId={userId}
          onChanged={reload}
        />
      )}
    </main>
  );
}

/**
 * The buildings an incident may be opened in, by name (QA-13). Only Hành chính and BQL may read
 * `/buildings`; it is not called for Kỹ thuật and Bảo vệ (a refusal is audited), whose assigned
 * ids are listed as they are. `undefined` while the names are loading.
 */
function useBuildingOptions(api: Api, assigned: string[], projectWide: boolean, mayRead: boolean) {
  const [named, setNamed] = useState<components['schemas']['BuildingDto'][] | undefined>(
    mayRead ? undefined : [],
  );
  useEffect(() => {
    if (!mayRead) return;
    let live = true;
    api.client
      .GET('/buildings')
      .then(({ data }) => live && setNamed(data?.items ?? []))
      .catch(() => live && setNamed([]));
    return () => {
      live = false;
    };
  }, [api, mayRead]);
  if (!named) return undefined;
  const names = new Map(named.map((b) => [b.id, b.name]));
  const ids = new Set(projectWide ? [...assigned, ...names.keys()] : assigned);
  return [...ids].map((id) => ({ id, label: names.get(id) ?? `Tòa #${id}` }));
}

function OpenForm({
  api,
  userId,
  buildings,
  projectWide,
  readsNames,
  board,
  onDone,
}: {
  api: Api;
  userId: string;
  buildings: string[];
  projectWide: boolean;
  readsNames: boolean;
  board: boolean;
  onDone: () => void;
}) {
  const options = useBuildingOptions(api, buildings, projectWide, readsNames);
  const [chosen, setBuilding] = useState<string>();
  // An account with no building of its own must choose when there is more than one.
  const only = options?.length === 1 ? options[0]?.id : undefined;
  const building = chosen ?? buildings[0] ?? only ?? '';
  const [type, setType] = useState<IncidentType>('power_outage');
  const [location, setLocation] = useState('');
  const [lead, setLead] = useState(userId);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [busy, setBusy] = useState(false);
  const key = useRef(crypto.randomUUID());

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!/^\d{1,18}$/.test(building.trim()) || !/^\d{1,18}$/.test(lead.trim())) {
      setError('Cần chọn tòa nhà và nhập mã người phụ trách.');
      return;
    }
    if (!board && lead.trim() !== userId && reason.trim().length < 3) {
      setError('Giao cho người khác cần nêu lý do.');
      return;
    }
    setError('');
    setBusy(true);
    setProblem(null);
    try {
      await api.client.POST('/incidents', {
        body: {
          building_id: building.trim(),
          incident_type: type,
          lead_user_id: lead.trim(),
          ...(location.trim() ? { location_text: location.trim() } : {}),
          ...(reason.trim() ? { assign_reason: reason.trim() } : {}),
        },
        headers: { 'Idempotency-Key': key.current },
      });
      key.current = crypto.randomUUID();
      onDone();
    } catch (err) {
      setProblem(problemOf(err, 'POST'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      onSubmit={(e) => void submit(e)}
      aria-label="Mở hồ sơ sự cố"
      className="mt-3 space-y-4 rounded-control border border-line bg-surface p-4"
    >
      <ProblemNotice problem={problem} />
      {options?.length === 0 ? (
        // No list to choose from (names not readable and no assigned building): type the id.
        <TextField
          label="Mã tòa nhà"
          value={building}
          onChange={(e) => setBuilding(e.target.value)}
        />
      ) : (
        <SelectField
          label="Tòa nhà"
          value={building}
          disabled={!options}
          onChange={(e) => setBuilding(e.target.value)}
        >
          <option value="">{options ? 'Chọn tòa nhà' : 'Đang tải…'}</option>
          {options?.map((b) => (
            <option key={b.id} value={b.id}>
              {b.label}
            </option>
          ))}
        </SelectField>
      )}
      <SelectField
        label="Loại sự cố"
        value={type}
        onChange={(e) => setType(e.target.value as IncidentType)}
      >
        {Object.entries(TYPE_LABEL).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </SelectField>
      <TextField label="Vị trí" value={location} onChange={(e) => setLocation(e.target.value)} />
      <TextField
        label="Mã người phụ trách (mặc định là bạn)"
        value={lead}
        onChange={(e) => setLead(e.target.value)}
      />
      {lead.trim() !== userId && !board && (
        <TextField
          label="Lý do giao cho người này (bắt buộc)"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      )}
      {error && (
        <p role="alert" className="text-danger-text">
          {error}
        </p>
      )}
      <Button type="submit" disabled={busy}>
        {busy ? 'Đang mở…' : 'Mở hồ sơ'}
      </Button>
    </form>
  );
}

/** Adds something to an incident by its numeric id; the fields are kept when the API refuses. */
function IdForm({
  label,
  submit,
  reasonLabel,
  busy,
  onSubmit,
}: {
  label: string;
  submit: string;
  /** Present when the API requires a reason from this actor. */
  reasonLabel?: string;
  busy: boolean;
  onSubmit: (id: string, reason: string) => Promise<boolean>;
}) {
  const [value, setValue] = useState('');
  const [reason, setReason] = useState('');
  const ready = /^\d{1,18}$/.test(value.trim()) && (!reasonLabel || reason.trim().length >= 3);
  return (
    <form
      aria-label={submit}
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready) return;
        void onSubmit(value.trim(), reason.trim()).then((done) => {
          if (!done) return;
          setValue('');
          setReason('');
        });
      }}
    >
      <TextField
        label={label}
        inputMode="numeric"
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
      {reasonLabel && (
        <TextField label={reasonLabel} value={reason} onChange={(e) => setReason(e.target.value)} />
      )}
      <Button type="submit" variant="secondary" disabled={busy || !ready}>
        {submit}
      </Button>
    </form>
  );
}

/**
 * The accounts the board may designate to confirm recovery, by name (QA-13). Only mounted for
 * BQL: other roles have no grant, and a refusal is audited.
 */
function ConfirmerPicker({
  api,
  incidentId,
  busy,
  onPick,
}: {
  api: Api;
  incidentId: string;
  busy: boolean;
  onPick: (userId: string) => void;
}) {
  const [people, setPeople] = useState<components['schemas']['ConfirmerDto'][] | null>(null);
  const [chosen, setChosen] = useState('');
  const [loadProblem, setLoadProblem] = useState<UiProblem | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    setPeople(null);
    setChosen('');
    setLoadProblem(null);
    api.client
      .GET('/incidents/{id}/confirmers', {
        params: { path: { id: incidentId } },
        signal: abort.signal,
      })
      .then(({ data }) => {
        if (!abort.signal.aborted) setPeople(data?.items ?? []);
      })
      .catch((error: unknown) => {
        if (!abort.signal.aborted) setLoadProblem(problemOf(error, 'GET'));
      });
    return () => abort.abort();
  }, [api, incidentId, attempt]);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <SelectField
          label="Người xác nhận phục hồi"
          hint={
            people?.length === 0
              ? 'Tòa này chưa có tài khoản BQL hoặc Kỹ thuật đang hoạt động.'
              : people === null && !loadProblem
                ? 'Đang tải danh sách…'
                : undefined
          }
          value={chosen}
          onChange={(e) => setChosen(e.target.value)}
        >
          <option value="">— Chọn —</option>
          {people?.map((p) => (
            <option key={p.user_id} value={p.user_id}>
              {p.full_name ?? 'Chưa có họ tên'} (mã {p.user_id})
            </option>
          ))}
        </SelectField>
        <Button variant="secondary" disabled={busy || !chosen} onClick={() => onPick(chosen)}>
          Chỉ định
        </Button>
      </div>
      {loadProblem && (
        <>
          <ProblemNotice problem={loadProblem} />
          <Button type="button" onClick={() => setAttempt((n) => n + 1)}>
            Tải lại danh sách
          </Button>
        </>
      )}
    </div>
  );
}

function IncidentDetail({
  api,
  id,
  roles,
  userId,
  onChanged,
}: {
  api: Api;
  id: string;
  roles: string[];
  userId: string;
  onChanged: () => void;
}) {
  const can = (...wanted: string[]) => roles.some((r) => wanted.includes(r));
  const [inc, setInc] = useState<Detail | null>(null);
  const [state, setState] = useState<DataState>({ kind: 'loading' });
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [text, setText] = useState('');
  const [backfill, setBackfill] = useState(false);
  const [when, setWhen] = useState('');
  const [reason, setReason] = useState('');
  const [reopenReason, setReopenReason] = useState('');
  const [evidence, setEvidence] = useState<File | null>(null);
  const [clearance, setClearance] = useState(false);
  const [notice, setNotice] = useState('');
  const path = { path: { id } };

  useEffect(() => {
    const abort = new AbortController();
    setState({ kind: 'loading' });
    api.client
      .GET('/incidents/{id}', { params: path, signal: abort.signal })
      .then(({ data }) => {
        if (abort.signal.aborted) return;
        setInc(data ?? null);
        setState(data ? { kind: 'ready' } : { kind: 'empty', message: 'Không tìm thấy hồ sơ.' });
      })
      .catch((error: unknown) => {
        if (abort.signal.aborted) return;
        const p = problemOf(error, 'GET');
        setState({ kind: 'error', message: p.message, requestId: p.requestId });
      });
    return () => abort.abort();
  }, [api, id, revision]);

  async function act(label: string, work: () => Promise<unknown>) {
    if (busy) return false;
    setBusy(true);
    setProblem(null);
    setMessage('');
    try {
      await work();
      setMessage(label);
      setRevision((n) => n + 1);
      onChanged();
      return true;
    } catch (error) {
      setProblem(problemOf(error, 'POST'));
      return false;
    } finally {
      setBusy(false);
    }
  }
  const idem = () => ({ 'Idempotency-Key': crypto.randomUUID() });

  const i = inc;
  const open =
    i !== null && ['open', 'in_progress', 'pending_downgrade', 'recovered'].includes(i.status);
  const working = i !== null && ['open', 'in_progress'].includes(i.status);
  const staff = can(...STAFF);
  const board = can('BQL_HEAD');
  return (
    <section
      aria-labelledby="inc-detail-h"
      className="space-y-4 rounded-control border border-line bg-surface p-4"
    >
      <h2 id="inc-detail-h" className="text-2xl">
        Hồ sơ sự cố #{id}
      </h2>
      <ProblemNotice problem={problem} />
      {message && (
        <p role="status" className="text-accent-strong">
          {message}
        </p>
      )}
      <DataRegion state={state}>
        {i && (
          <>
            <p>
              <StatusBadge tone={i.status === 'closed' ? 'success' : 'warning'}>
                {STATUS_LABEL[i.status]}
              </StatusBadge>{' '}
              {TYPE_LABEL[i.incident_type as IncidentType] ?? i.incident_type}
              {i.requires_external_clearance && ' · cần xác nhận an toàn của bên ngoài'}
            </p>
            {i.requires_external_clearance && (
              <p className="text-sm text-muted">
                Hệ thống chỉ ghi nhận bằng chứng; không kết luận khu vực đã an toàn.{' '}
                {i.clearance_file_id
                  ? 'Đã có bằng chứng.'
                  : 'Chưa có bằng chứng: chưa thể đóng hoặc hạ mức.'}
                {i.clearance_file_id && i.clearance_set_by && (
                  <>
                    {' '}
                    Bằng chứng do #{i.clearance_set_by} gắn
                    {i.clearance_set_at
                      ? ` lúc ${formatVietnamDate(i.clearance_set_at, true)}`
                      : ''}
                    .
                  </>
                )}
              </p>
            )}
            {i.lead_user_id && <p>Người phụ trách: #{i.lead_user_id}</p>}
            {i.recovery_confirmer_id && <p>Người xác nhận phục hồi: #{i.recovery_confirmer_id}</p>}
            <h3 className="font-semibold">Người ứng cứu</h3>
            {i.responders.length === 0 ? (
              <p className="text-sm text-muted">Chưa phân công ai.</p>
            ) : (
              <ul className="space-y-1">
                {i.responders.map((r) => (
                  <li key={r.user_id}>
                    #{r.user_id}
                    {r.assigned_reason ? ` · lý do: ${r.assigned_reason}` : ''}
                  </li>
                ))}
              </ul>
            )}
            {open && (board || (staff && i.opened_by === userId)) && (
              <IdForm
                label="Mã tài khoản người ứng cứu"
                submit="Thêm người ứng cứu"
                busy={busy}
                reasonLabel={board ? undefined : 'Lý do phân công khi BQL vắng (bắt buộc)'}
                onSubmit={(responder, why) =>
                  act('Đã thêm người ứng cứu.', () =>
                    api.client.POST('/incidents/{id}/responders', {
                      params: path,
                      body: { user_id: responder, ...(why ? { reason: why } : {}) },
                      headers: idem(),
                    }),
                  )
                }
              />
            )}
            <h3 className="font-semibold">Ticket liên kết</h3>
            {i.linked_ticket_ids.length === 0 ? (
              <p className="text-sm text-muted">Chưa liên kết ticket nào.</p>
            ) : (
              <ul className="flex flex-wrap gap-3">
                {i.linked_ticket_ids.map((t) => (
                  <li key={t}>
                    <Link
                      className="inline-block min-h-12 py-3 text-accent-strong underline decoration-1 underline-offset-4 hover:decoration-2"
                      to={`/tickets/${t}`}
                    >
                      Ticket #{t}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {open && (board || i.responders.some((r) => r.user_id === userId)) && (
              <IdForm
                label="Mã ticket khẩn cùng tòa"
                submit="Liên kết ticket"
                busy={busy}
                onSubmit={(ticketId) =>
                  act('Đã liên kết ticket.', () =>
                    api.client.POST('/incidents/{id}/links', {
                      params: path,
                      body: { ticket_id: ticketId },
                      headers: idem(),
                    }),
                  )
                }
              />
            )}
            <h3 className="font-semibold">Diễn biến</h3>
            <ol className="space-y-2">
              {i.log.map((l) => (
                <li key={l.id} className="rounded-sm border border-line p-2">
                  <span className="text-sm text-muted">
                    {formatVietnamDate(l.actual_at, true)} · #{l.actor_id}
                  </span>{' '}
                  {l.is_backfill && <StatusBadge tone="warning">Nhập bù</StatusBadge>}
                  <p>{l.step_text}</p>
                </li>
              ))}
            </ol>
            {(staff || board) && open && (
              <form
                aria-label="Ghi diễn biến"
                className="space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (text.trim() === '' || (backfill && when === '')) return;
                  if (clearance && !evidence) return;
                  void act('Đã ghi diễn biến.', async () => {
                    const fileId = evidence
                      ? await uploadPhoto(api, evidence, 'incident_evidence', i.building_id)
                      : undefined;
                    await api.client.POST('/incidents/{id}/log', {
                      params: path,
                      body: {
                        step_text: text.trim(),
                        ...(backfill ? { is_backfill: true, occurred_at: toInstant(when) } : {}),
                        ...(fileId ? { evidence_file_id: fileId } : {}),
                        ...(fileId && clearance ? { external_clearance: true } : {}),
                        ...(board && notice.trim() ? { resident_notice: notice.trim() } : {}),
                      },
                      headers: idem(),
                    });
                    setText('');
                    setBackfill(false);
                    setWhen('');
                    setEvidence(null);
                    setClearance(false);
                    setNotice('');
                  });
                }}
              >
                <TextArea
                  label="Bước vừa làm"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                />
                <label className="flex min-h-12 items-center gap-3">
                  <input
                    type="checkbox"
                    className="size-6"
                    checked={backfill}
                    onChange={(e) => setBackfill(e.target.checked)}
                  />
                  Nhập bù (đã làm khi mất mạng)
                </label>
                {backfill && (
                  <TextField
                    label="Thời điểm thực tế"
                    type="datetime-local"
                    value={when}
                    onChange={(e) => setWhen(e.target.value)}
                  />
                )}
                <label className="block">
                  <span className="block">Tệp bằng chứng (PDF hoặc ảnh, tùy chọn)</span>
                  <input
                    type="file"
                    accept="application/pdf,image/jpeg,image/png"
                    onChange={(e) => setEvidence(e.target.files?.[0] ?? null)}
                  />
                </label>
                {i.requires_external_clearance && (
                  <label className="flex min-h-12 items-center gap-3">
                    <input
                      type="checkbox"
                      className="size-6"
                      checked={clearance}
                      disabled={!evidence}
                      onChange={(e) => setClearance(e.target.checked)}
                    />
                    Tệp này là xác nhận an toàn của bên ngoài (PCCC, cứu nạn…)
                  </label>
                )}
                {board && (
                  <TextArea
                    label="Thông báo cho cư dân của tòa (tùy chọn; không ghi dữ liệu cá nhân)"
                    value={notice}
                    onChange={(e) => setNotice(e.target.value)}
                  />
                )}
                <Button type="submit" disabled={busy}>
                  Ghi diễn biến
                </Button>
              </form>
            )}
            {board && working && (
              <ConfirmerPicker
                api={api}
                incidentId={id}
                busy={busy}
                onPick={(userId) =>
                  void act('Đã chỉ định người xác nhận.', () =>
                    api.client.POST('/incidents/{id}/recovery-confirmer', {
                      params: path,
                      body: { user_id: userId },
                      headers: idem(),
                    }),
                  )
                }
              />
            )}
            {working && i.recovery_confirmer_id === userId && (
              <Button
                disabled={busy}
                onClick={() =>
                  void act('Đã xác nhận phục hồi.', () =>
                    api.client.POST('/incidents/{id}/confirm-recovery', {
                      params: path,
                      headers: idem(),
                    }),
                  )
                }
              >
                Xác nhận đã phục hồi
              </Button>
            )}
            {board && i.status === 'recovered' && (
              <Button
                disabled={busy}
                onClick={() =>
                  void act('Đã đóng hồ sơ.', () =>
                    api.client.POST('/incidents/{id}/close', {
                      params: path,
                      body: i.clearance_file_id ? { clearance_file_id: i.clearance_file_id } : {},
                      headers: idem(),
                    }),
                  )
                }
              >
                Đóng hồ sơ
              </Button>
            )}
            {board && i.status === 'recovered' && (
              <div className="space-y-2">
                <TextField
                  label="Lý do mở lại xử lý"
                  value={reopenReason}
                  onChange={(e) => setReopenReason(e.target.value)}
                />
                <Button
                  variant="secondary"
                  disabled={busy || reopenReason.trim().length < 3}
                  onClick={() =>
                    void act('Đã mở lại xử lý.', async () => {
                      await api.client.POST('/incidents/{id}/reopen', {
                        params: path,
                        body: { reason: reopenReason.trim() },
                        headers: idem(),
                      });
                      setReopenReason('');
                    })
                  }
                >
                  Mở lại xử lý
                </Button>
              </div>
            )}
            {(can('ADMIN_CSKH') || board) && working && (
              <div className="space-y-2">
                <TextField
                  label="Lý do đề nghị hạ mức thành ticket"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
                <Button
                  variant="secondary"
                  disabled={busy || reason.trim().length < 3}
                  onClick={() =>
                    void act('Đã đề nghị hạ mức.', () =>
                      api.client.POST('/incidents/{id}/downgrade-request', {
                        params: path,
                        body: { reason: reason.trim() },
                        headers: idem(),
                      }),
                    )
                  }
                >
                  Đề nghị hạ mức
                </Button>
              </div>
            )}
            {board && i.status === 'pending_downgrade' && (
              <div className="space-y-2">
                <p>Đề nghị hạ mức: {i.downgrade_reason}</p>
                {i.downgrade_requested_by === userId && (
                  <p className="text-sm text-muted">
                    Bạn là người đề nghị: chỉ rút lại được (Từ chối); cần một Trưởng/phó BQL khác
                    duyệt.
                  </p>
                )}
                <TextField
                  label="Lý do quyết định"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
                {(['approve', 'reject'] as const).map((d) => (
                  <Button
                    key={d}
                    variant={d === 'approve' ? 'primary' : 'secondary'}
                    disabled={
                      busy ||
                      reason.trim().length < 3 ||
                      (d === 'approve' && i.downgrade_requested_by === userId)
                    }
                    onClick={() =>
                      void act(d === 'approve' ? 'Đã hạ mức.' : 'Đã từ chối hạ mức.', () =>
                        api.client.POST('/incidents/{id}/downgrade', {
                          params: path,
                          body: {
                            decision: d,
                            reason: reason.trim(),
                            ...(d === 'approve' && i.clearance_file_id
                              ? { clearance_file_id: i.clearance_file_id }
                              : {}),
                          },
                          headers: idem(),
                        }),
                      )
                    }
                  >
                    {d === 'approve' ? 'Duyệt hạ mức' : 'Từ chối'}
                  </Button>
                ))}
              </div>
            )}
          </>
        )}
      </DataRegion>
    </section>
  );
}
