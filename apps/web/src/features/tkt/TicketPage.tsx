import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import type { components } from '../../api/schema';
import { ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import {
  Button,
  DataRegion,
  DataTable,
  ImagePicker,
  LoadMore,
  SelectField,
  TextArea,
  TextField,
  formatVietnamDate,
  type DataState,
} from '../../ui';
import { useSession } from '../auth/session';
import { createSessionApi } from '../auth/session-api';
import { UnitPicker } from '../res/UnitPicker';
import { CategoryPredictor } from './CategoryPredictor';
import { useUnitCodes } from '../res/shared';
import { TicketBadges, TicketDetail } from './TicketDetail';
import { MAX_PHOTO, PRIORITY_LABEL, STATUS_LABEL, type Ticket } from './labels';
import { uploadPhoto } from './upload';

type Api = ReturnType<typeof createSessionApi>;
type Report = components['schemas']['TicketReportDto'];
const TKT_ROLES = ['RESIDENT', 'ADMIN_CSKH', 'BQL_HEAD', 'TECH'];
/** Value of the filter option that is not a single status. */
const INTAKE = 'intake';

/**
 * UF-R3 (resident), UF-H3 (Hành chính), UF-Y1 (Kỹ thuật), UF-B8 and UF-B10 (BQL head).
 * The API scopes the list by caller; the role only picks which controls are shown.
 */
export function TicketPage() {
  const { user } = useSession();
  const roles = useMemo(() => user?.roles.map((r) => r.role_code) ?? [], [user]);
  const units = useMemo(
    () =>
      (user?.roles ?? [])
        .filter((r) => r.role_code === 'RESIDENT' && r.unit_id !== null)
        .map((r) => r.unit_id as string),
    [user],
  );
  if (!roles.some((r) => TKT_ROLES.includes(r))) {
    return (
      <main className="p-6">
        <h1 className="text-4xl">Không có quyền xem phản ánh</h1>
        <Link
          to="/"
          className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
        >
          Về trang chủ
        </Link>
      </main>
    );
  }
  return <Tickets key={user?.id} roles={roles} units={units} />;
}

function Tickets({ roles, units }: { roles: string[]; units: string[] }) {
  const api = useMemo(() => createSessionApi(() => window.location.assign('/login')), []);
  const { id: selected } = useParams();
  const navigate = useNavigate();
  const can = (...wanted: string[]) => roles.some((r) => wanted.includes(r));
  const resident = can('RESIDENT');
  const head = can('BQL_HEAD');
  const desk = can('ADMIN_CSKH');
  const [items, setItems] = useState<Ticket[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [state, setState] = useState<DataState>({ kind: 'loading' });
  // QA-15: the desk queue holds new and reopened tickets; one status would hide the reopened ones.
  const deskQueue = !resident && desk;
  const [status, setStatus] = useState(deskQueue ? INTAKE : '');
  const [overdue, setOverdue] = useState(false);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [revision, setRevision] = useState(0);
  const [creating, setCreating] = useState(false);
  const reload = useCallback(() => setRevision((n) => n + 1), []);
  const canCreate = resident || desk;

  const query = useCallback(
    (cursor?: string) =>
      api.client.GET('/tickets', {
        params: {
          query: {
            limit: 25,
            ...(status === INTAKE
              ? { intake: true }
              : status
                ? { status: status as Ticket['status'] }
                : {}),
            ...(overdue ? { overdue: true } : {}),
            ...(cursor ? { cursor } : {}),
          },
        },
      }),
    [api, status, overdue],
  );

  useEffect(() => {
    let active = true;
    setState({ kind: 'loading' });
    query()
      .then(({ data }) => {
        if (!active) return;
        setItems(data?.items ?? []);
        setNext(data?.next_cursor ?? null);
        setState(
          data?.items.length
            ? { kind: 'ready' }
            : { kind: 'empty', message: 'Chưa có phản ánh nào trong danh sách này.' },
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
  }, [query, revision, reload]);

  async function more() {
    if (!next || loadingMore) return;
    setLoadingMore(true);
    setProblem(null);
    try {
      const { data } = await query(next);
      setItems((old) => [...old, ...(data?.items ?? [])]);
      setNext(data?.next_cursor ?? null);
    } catch (error) {
      setProblem(problemOf(error, 'GET'));
    } finally {
      setLoadingMore(false);
    }
  }

  const title = resident
    ? 'Phản ánh của tôi'
    : can('TECH') && !desk && !head
      ? 'Việc được giao'
      : 'Phản ánh sự cố';
  // One ticket has its own page: the detail is never hidden under the list (audit #6).
  if (selected) {
    return (
      <main className="mx-auto max-w-3xl space-y-6 p-4 lg:p-8">
        <Link
          to="/tickets"
          className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
        >
          Về danh sách
        </Link>
        <TicketDetail key={selected} api={api} id={selected} roles={roles} onChanged={reload} />
      </main>
    );
  }
  return (
    <main className="mx-auto max-w-5xl space-y-6 p-4 lg:p-8">
      <Link
        to="/"
        className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
      >
        Về trang chủ
      </Link>
      <h1 className="text-4xl">{title}</h1>
      <ProblemNotice problem={problem} />
      {canCreate && (
        <div>
          <Button variant="secondary" onClick={() => setCreating((v) => !v)}>
            {creating ? 'Đóng biểu mẫu' : 'Gửi phản ánh mới'}
          </Button>
          {creating && (
            <CreateForm
              api={api}
              units={units}
              resident={resident}
              onDone={() => {
                setCreating(false);
                reload();
              }}
            />
          )}
        </div>
      )}
      <section aria-labelledby="tkt-list-h" className="space-y-3">
        <h2 id="tkt-list-h" className="text-2xl">
          Danh sách
        </h2>
        <div className="flex flex-wrap items-end gap-3">
          <SelectField
            label="Trạng thái"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">Tất cả</option>
            {deskQueue && <option value={INTAKE}>Chờ tiếp nhận (Mới, Mở lại)</option>}
            {Object.entries(STATUS_LABEL).map(([k, v]) => (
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
            Chỉ phản ánh quá hạn
          </label>
        </div>
        <DataRegion state={state}>
          <DataTable
            caption="Danh sách phản ánh"
            rows={items}
            rowKey={(t) => t.id}
            onRowClick={(t) => void navigate(`/tickets/${t.id}`)}
            columns={[
              {
                key: 'id',
                header: 'Mã',
                render: (t) => (
                  <Link
                    className="inline-block min-h-12 py-3 text-accent-strong underline decoration-1 underline-offset-4 hover:decoration-2"
                    to={`/tickets/${t.id}`}
                    aria-label={`Mở phản ánh ${t.id}`}
                  >
                    #{t.id}
                  </Link>
                ),
              },
              {
                key: 'desc',
                header: 'Nội dung',
                render: (t) => <span className="line-clamp-2">{t.description}</span>,
              },
              { key: 'status', header: 'Trạng thái', render: (t) => <TicketBadges ticket={t} /> },
              {
                key: 'priority',
                header: 'Ưu tiên',
                render: (t) => (t.priority ? PRIORITY_LABEL[t.priority] : '—'),
              },
              {
                key: 'created',
                header: 'Gửi lúc',
                render: (t) => formatVietnamDate(t.created_at, true),
              },
            ]}
          />
          <LoadMore nextCursor={next} loading={loadingMore} onLoad={() => void more()} />
        </DataRegion>
      </section>
      {head && <ReportPanel api={api} />}
    </main>
  );
}

function CreateForm({
  api,
  units,
  resident,
  onDone,
}: {
  api: Api;
  units: string[];
  resident: boolean;
  onDone: () => void;
}) {
  const [unit, setUnit] = useState(units[0] ?? '');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [priority, setPriority] = useState('');
  const [category, setCategory] = useState('');
  const [photos, setPhotos] = useState<(File | null)[]>([null, null, null]);
  const [error, setError] = useState('');
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [busy, setBusy] = useState(false);
  const key = useRef(crypto.randomUUID());
  const codes = useUnitCodes(api.client, resident ? units : []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (description.trim().length < 5) {
      setError('Mô tả cần ít nhất 5 ký tự.');
      return;
    }
    if (!/^\d{1,18}$/.test(unit.trim())) {
      setError('Vui lòng chọn hoặc nhập căn hộ.');
      return;
    }
    setError('');
    setBusy(true);
    setProblem(null);
    try {
      const ids: string[] = [];
      for (const f of photos) if (f) ids.push(await uploadPhoto(api, f, 'ticket_photo'));
      await api.client.POST('/tickets', {
        body: {
          unit_id: unit.trim(),
          description: description.trim(),
          ...(location.trim() ? { location_text: location.trim() } : {}),
          ...(category ? { category } : {}),
          ...(priority ? { priority_selected: priority as 'normal' } : {}),
          ...(ids.length ? { attachment_file_ids: ids } : {}),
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
      aria-label="Gửi phản ánh"
      className="mt-3 space-y-4 rounded-control border border-line bg-surface p-4"
    >
      <ProblemNotice problem={problem} />
      {resident && units.length > 0 ? (
        <SelectField label="Căn hộ" value={unit} onChange={(e) => setUnit(e.target.value)}>
          {units.map((u) => (
            <option key={u} value={u}>
              Căn {codes.get(u) ?? `#${u}`}
            </option>
          ))}
        </SelectField>
      ) : resident ? (
        <TextField
          label="Mã căn hộ"
          hint="Nhập mã số căn hộ của bạn."
          inputMode="numeric"
          value={unit}
          onChange={(e) => setUnit(e.target.value)}
        />
      ) : (
        <UnitPicker api={api} value={unit} onChange={setUnit} disabled={busy} />
      )}
      <TextArea
        label="Mô tả sự cố"
        required
        maxLength={4000}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        error={error || undefined}
      />
      <CategoryPredictor api={api} text={description} value={category} onChange={setCategory} />
      <TextField
        label="Vị trí (tùy chọn)"
        maxLength={300}
        value={location}
        onChange={(e) => setLocation(e.target.value)}
      />
      <SelectField
        label="Mức khẩn cấp (tùy chọn)"
        value={priority}
        onChange={(e) => setPriority(e.target.value)}
      >
        <option value="">Để Hành chính đánh giá</option>
        {Object.entries(PRIORITY_LABEL).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </SelectField>
      {photos.map((_, i) => (
        <ImagePicker
          key={i}
          label={`Ảnh ${i + 1} (tùy chọn)`}
          maxBytes={MAX_PHOTO}
          onChange={(f) => setPhotos((old) => old.map((p, j) => (j === i ? f : p)))}
          disabled={busy}
        />
      ))}
      <Button type="submit" disabled={busy}>
        {busy ? 'Đang gửi…' : 'Gửi phản ánh'}
      </Button>
    </form>
  );
}

function ReportPanel({ api }: { api: Api }) {
  const [period, setPeriod] = useState<'week' | 'month'>('week');
  const [report, setReport] = useState<Report | null>(null);
  const [state, setState] = useState<DataState>({ kind: 'loading' });
  useEffect(() => {
    let active = true;
    setState({ kind: 'loading' });
    api.client
      .GET('/reports/tickets', { params: { query: { period } } })
      .then(({ data }) => {
        if (!active) return;
        setReport(data ?? null);
        setState(data ? { kind: 'ready' } : { kind: 'empty', message: 'Chưa có số liệu.' });
      })
      .catch((error: unknown) => {
        if (!active) return;
        const p = problemOf(error, 'GET');
        setState({ kind: 'error', message: p.message, requestId: p.requestId });
      });
    return () => {
      active = false;
    };
  }, [api, period]);
  const rows = report
    ? [
        { k: 'created', label: 'Phản ánh mới', v: String(report.created) },
        { k: 'closed', label: 'Đã đóng', v: String(report.closed) },
        {
          k: 'avg',
          label: 'Giờ xử lý trung bình',
          v: report.avg_resolution_hours === null ? '—' : String(report.avg_resolution_hours),
        },
        { k: 'overdue', label: 'Đang quá hạn', v: String(report.overdue_open) },
        { k: 'warranty', label: 'Bảo hành chủ đầu tư chưa đóng', v: String(report.warranty_open) },
        ...report.by_category.map((c) => ({
          k: `cat-${c.key}`,
          label: `Nhóm: ${c.key}`,
          v: String(c.count),
        })),
      ]
    : [];
  return (
    <section aria-labelledby="tkt-report-h" className="space-y-3">
      <h2 id="tkt-report-h" className="text-2xl">
        Báo cáo phản ánh
      </h2>
      <SelectField
        label="Kỳ báo cáo"
        value={period}
        onChange={(e) => setPeriod(e.target.value as 'week' | 'month')}
      >
        <option value="week">Tuần</option>
        <option value="month">Tháng</option>
      </SelectField>
      <DataRegion state={state}>
        <DataTable
          caption={report ? `Báo cáo ${report.from} đến ${report.to}` : 'Báo cáo'}
          rows={rows}
          rowKey={(r) => r.k}
          columns={[
            { key: 'label', header: 'Chỉ số', render: (r) => r.label },
            { key: 'v', header: 'Giá trị', render: (r) => r.v },
          ]}
        />
      </DataRegion>
    </section>
  );
}
