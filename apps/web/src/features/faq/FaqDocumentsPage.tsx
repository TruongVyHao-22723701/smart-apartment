import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import type { components } from '../../api/schema';
import { ApiProblem, ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import {
  Button,
  DataRegion,
  DataTable,
  Dialog,
  LoadMore,
  SelectField,
  StatusBadge,
  TextArea,
  TextField,
} from '../../ui';
import { useSession } from '../auth/session';
import { createSessionApi } from '../auth/session-api';

type Version = components['schemas']['KbVersionDto'];
type Create = components['schemas']['CreateKbDto'];
type Building = components['schemas']['BuildingDto'];
type Assignment = components['schemas']['RoleDto'];

const STATUS: Record<
  string,
  { label: string; tone: 'neutral' | 'warning' | 'success' | 'danger' }
> = {
  draft: { label: 'Chờ BQL duyệt', tone: 'warning' },
  approved: { label: 'Đã duyệt', tone: 'success' },
  expired: { label: 'Hết hiệu lực', tone: 'neutral' },
};
const PROJECT = 'project';
/** `YYYY-MM-DD` business dates are shown as written; no timezone conversion. */
const day = (value: string) => value.split('-').reverse().join('/');
const period = (v: Version) =>
  v.effective_to
    ? `${day(v.effective_from)} – ${day(v.effective_to)}`
    : `Từ ${day(v.effective_from)}`;
const covers = (assignments: Assignment[], buildingId: string | null) =>
  assignments.some(
    (a) => a.scope === 'global' || (a.scope === 'building' && a.building_id === buildingId),
  );

/**
 * HC-16 (UF-H6, FR-AI-10): the documents the FAQ assistant quotes. HC writes a version, which waits
 * for approval at once; BQL approves exactly the version it read. A saved version is never edited.
 * Buttons only mirror the kb.manage / kb.approve grants; the API decides (U1 / D-100).
 */
export function FaqDocumentsPage() {
  const { user } = useSession();
  const writers = (user?.roles ?? []).filter((r) => r.role_code === 'ADMIN_CSKH');
  const approvers = (user?.roles ?? []).filter((r) => r.role_code === 'BQL_HEAD');
  const api = useMemo(() => createSessionApi(() => window.location.assign('/login')), []);
  const [items, setItems] = useState<Version[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [page, setPage] = useState<{ after?: string; revision: number }>({ revision: 0 });
  const [loading, setLoading] = useState(true);
  const [loadProblem, setLoadProblem] = useState<UiProblem | null>(null);
  const [buildings, setBuildings] = useState<Building[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [message, setMessage] = useState('');
  const [composing, setComposing] = useState<{ from?: Version } | null>(null);
  const [viewing, setViewing] = useState<Version | null>(null);
  // Versions the server refused to let this user approve (their own, with separation on).
  const [ownVersions, setOwnVersions] = useState<string[]>([]);
  // One key per content, so a retry after a lost answer never writes a second version.
  const createKey = useRef<{ body: string; key: string } | null>(null);
  const approveKeys = useRef(new Map<string, string>());

  useEffect(() => {
    const abort = new AbortController();
    setLoading(true);
    setLoadProblem(null);
    api.client
      .GET('/kb/documents', { params: { query: { after: page.after } }, signal: abort.signal })
      .then(({ data }) => {
        if (abort.signal.aborted || !data) return;
        setItems((old) => (page.after ? [...old, ...data.items] : data.items));
        setNext(data.next_cursor);
      })
      .catch((error: unknown) => {
        if (!abort.signal.aborted) setLoadProblem(problemOf(error, 'GET'));
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false);
      });
    return () => abort.abort();
  }, [api, page]);

  useEffect(() => {
    const abort = new AbortController();
    api.client
      .GET('/buildings', { signal: abort.signal })
      .then(({ data }) => {
        if (!abort.signal.aborted) setBuildings(data?.items ?? []);
      })
      // Names are a convenience: without them a building is shown by its number.
      .catch(() => {
        if (!abort.signal.aborted) setBuildings([]);
      });
    return () => abort.abort();
  }, [api]);

  const scopeName = (id: string | null) =>
    id === null ? 'Toàn dự án' : (buildings?.find((b) => b.id === id)?.name ?? `Tòa #${id}`);
  const owner = (v: Version) =>
    v.owner_user_id === user?.id ? 'Bạn' : `Tài khoản #${v.owner_user_id}`;
  const canApprove = (v: Version) => v.status === 'draft' && covers(approvers, v.scope_building_id);
  // Not guessed from the owner: separation of duties is a server setting (FR-AUTH-04).
  const wroteIt = (v: Version) => ownVersions.includes(v.version_id);
  const reload = () => setPage((p) => ({ revision: p.revision + 1 }));

  function open(target: { compose: { from?: Version } } | { view: Version }) {
    setProblem(null);
    setMessage('');
    if ('compose' in target) setComposing(target.compose);
    else setViewing(target.view);
  }
  function close() {
    setProblem(null);
    setComposing(null);
    setViewing(null);
  }

  async function save(body: Create) {
    if (busy) return;
    const signature = JSON.stringify(body);
    if (createKey.current?.body !== signature)
      createKey.current = { body: signature, key: crypto.randomUUID() };
    setBusy(true);
    setProblem(null);
    try {
      const { data } = await api.client.POST('/kb/documents', {
        body,
        params: { header: { 'idempotency-key': createKey.current.key } },
      });
      createKey.current = null;
      setComposing(null);
      if (!data) return reload();
      setMessage(
        `Đã lưu ${data.code} phiên bản ${data.version_no}, đang chờ Trưởng/phó BQL duyệt.`,
      );
      if (loadProblem) reload();
      // With more pages left, the new version (highest id) arrives with the last one.
      else if (next === null) setItems((old) => [...old, data]);
    } catch (error) {
      setProblem(problemOf(error));
    } finally {
      setBusy(false);
    }
  }

  async function approve(v: Version) {
    if (busy) return;
    const key = approveKeys.current.get(v.version_id) ?? crypto.randomUUID();
    approveKeys.current.set(v.version_id, key);
    setBusy(true);
    setProblem(null);
    try {
      const { data } = await api.client.POST('/kb/documents/{id}/approve', {
        params: { path: { id: v.document_id }, header: { 'idempotency-key': key } },
        body: { version_id: v.version_id },
      });
      setViewing(null);
      if (!data) return reload();
      setItems((old) => old.map((row) => (row.version_id === data.version_id ? data : row)));
      setMessage(`Đã duyệt ${data.code} phiên bản ${data.version_no}.`);
    } catch (error) {
      if (error instanceof ApiProblem && error.code === 'SEPARATION_OF_DUTIES')
        setOwnVersions((old) => [...old, v.version_id]);
      if (error instanceof ApiProblem && error.status === 409) {
        setViewing(null);
        reload();
      }
      setProblem(problemOf(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="space-y-5 p-4 lg:p-10">
      <header className="space-y-2">
        <Link
          to="/"
          className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
        >
          Về trang chủ
        </Link>
        <h1 className="text-4xl">Tài liệu hỏi đáp</h1>
        <p className="max-w-2xl text-muted">
          Trợ lý hỏi đáp chỉ trích tài liệu đã duyệt và còn hiệu lực. Phiên bản đã lưu không sửa tại
          chỗ; muốn đổi nội dung thì soạn phiên bản mới.
        </p>
        {writers.length > 0 && <Button onClick={() => open({ compose: {} })}>Soạn tài liệu</Button>}
      </header>
      {!composing && !viewing && <ProblemNotice problem={problem} />}
      {message && (
        <p role="status" className="font-medium text-accent-strong">
          {message}
        </p>
      )}
      {loadProblem && items.length > 0 && next === null && (
        <div className="space-y-3">
          <ProblemNotice problem={loadProblem} />
          <Button variant="secondary" disabled={loading} onClick={reload}>
            Tải lại danh sách
          </Button>
        </div>
      )}
      <DataRegion
        state={
          items.length > 0
            ? { kind: 'ready' }
            : loading
              ? { kind: 'loading' }
              : loadProblem
                ? {
                    kind: 'error',
                    message: loadProblem.message,
                    requestId: loadProblem.requestId,
                    onRetry: reload,
                  }
                : { kind: 'empty', message: 'Chưa có tài liệu nào trong phạm vi của bạn.' }
        }
      >
        <DataTable
          caption="Phiên bản tài liệu"
          rows={items}
          rowKey={(v) => v.version_id}
          columns={[
            {
              key: 'document',
              header: 'Tài liệu',
              render: (v) => (
                <div className="space-y-1">
                  <p className="font-semibold">{v.title}</p>
                  <p className="text-muted">
                    {v.code} · Phiên bản {v.version_no} · {scopeName(v.scope_building_id)}
                  </p>
                </div>
              ),
            },
            { key: 'owner', header: 'Chủ nội dung', render: owner },
            { key: 'period', header: 'Hiệu lực', render: period },
            {
              key: 'status',
              header: 'Trạng thái',
              render: (v) => (
                <StatusBadge tone={STATUS[v.status]?.tone}>
                  {STATUS[v.status]?.label ?? v.status}
                </StatusBadge>
              ),
            },
            {
              key: 'actions',
              header: 'Thao tác',
              render: (v) => (
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    aria-label={`${canApprove(v) ? 'Xem và duyệt' : 'Xem'} ${v.code} phiên bản ${v.version_no}`}
                    onClick={() => open({ view: v })}
                  >
                    {canApprove(v) ? 'Xem và duyệt' : 'Xem'}
                  </Button>
                  {covers(writers, v.scope_building_id) && (
                    <Button
                      variant="secondary"
                      aria-label={`Soạn phiên bản mới từ ${v.code} phiên bản ${v.version_no}`}
                      onClick={() => open({ compose: { from: v } })}
                    >
                      Soạn phiên bản mới
                    </Button>
                  )}
                </div>
              ),
            },
          ]}
        />
        <LoadMore
          nextCursor={next}
          loading={loading}
          error={next === null ? undefined : loadProblem?.message}
          onLoad={(after) => setPage((p) => ({ after, revision: p.revision + 1 }))}
        />
      </DataRegion>

      <Dialog
        open={composing !== null}
        title={composing?.from ? 'Soạn phiên bản mới' : 'Soạn tài liệu'}
        onClose={close}
        busy={busy}
      >
        {composing && (
          <div className="space-y-4">
            <ProblemNotice problem={problem} />
            <ComposeForm
              from={composing.from}
              writers={writers}
              buildings={buildings}
              scopeName={scopeName}
              busy={busy}
              onSubmit={(body) => void save(body)}
              onCancel={close}
            />
          </div>
        )}
      </Dialog>
      <Dialog
        open={viewing !== null}
        title={viewing?.title ?? 'Tài liệu'}
        onClose={close}
        busy={busy}
      >
        {viewing && (
          <div className="space-y-4">
            <ProblemNotice problem={problem} />
            <p className="text-muted">
              {viewing.code} · Phiên bản {viewing.version_no} ·{' '}
              {scopeName(viewing.scope_building_id)} · {period(viewing)} ·{' '}
              {STATUS[viewing.status]?.label ?? viewing.status}
            </p>
            <p className="text-muted">Chủ nội dung: {owner(viewing)}</p>
            {/* Plain text only: document bodies are never rendered as markup. */}
            <div
              tabIndex={0}
              role="region"
              aria-label="Nội dung tài liệu"
              className="max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-control border border-line p-4"
            >
              {viewing.body}
            </div>
            {canApprove(viewing) && (
              <p className="text-muted">
                {wroteIt(viewing)
                  ? 'Bạn là người lập, cần người khác duyệt.'
                  : 'Duyệt đúng phiên bản đang xem. Sau khi duyệt, nội dung không sửa được.'}
              </p>
            )}
            <div className="flex flex-wrap gap-3">
              {canApprove(viewing) && (
                <Button disabled={busy || wroteIt(viewing)} onClick={() => void approve(viewing)}>
                  {busy ? 'Đang duyệt…' : 'Duyệt phiên bản này'}
                </Button>
              )}
              <Button variant="secondary" onClick={close} disabled={busy}>
                Đóng
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </main>
  );
}

function ComposeForm({
  from,
  writers,
  buildings,
  scopeName,
  busy,
  onSubmit,
  onCancel,
}: {
  from?: Version;
  writers: Assignment[];
  buildings: Building[] | null;
  scopeName: (id: string | null) => string;
  busy: boolean;
  onSubmit: (body: Create) => void;
  onCancel: () => void;
}) {
  const global = writers.some((a) => a.scope === 'global');
  // Only a project-wide assignment may write a document for the whole project.
  const scopes = global
    ? [PROJECT, ...(buildings ?? []).map((b) => b.id)]
    : [
        ...new Set(
          writers.flatMap((a) => (a.scope === 'building' && a.building_id ? [a.building_id] : [])),
        ),
      ];
  const [scope, setScope] = useState<string>();
  // Nothing is preselected among several choices: the empty placeholder makes `required` refuse.
  const selected = scope ?? (!global && scopes.length === 1 ? scopes[0] : '');
  const [effectiveFrom, setEffectiveFrom] = useState('');

  return (
    <form
      className="space-y-4"
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const f = new FormData(event.currentTarget);
        const chosen = selected === PROJECT ? null : selected;
        const building = from ? from.scope_building_id : chosen;
        const until = String(f.get('effective_to'));
        onSubmit({
          ...(from ? { document_id: from.document_id } : {}),
          code: from?.code ?? String(f.get('code')),
          title: from?.title ?? String(f.get('title')),
          ...(building ? { scope_building_id: building } : {}),
          body: String(f.get('body')),
          effective_from: String(f.get('effective_from')),
          ...(until ? { effective_to: until } : {}),
        });
      }}
    >
      {from ? (
        <p className="text-muted">
          {from.title} ({from.code}) · {scopeName(from.scope_building_id)}. Mã, tiêu đề và phạm vi
          giữ nguyên.
        </p>
      ) : (
        <>
          <TextField
            label="Mã tài liệu"
            name="code"
            pattern="[A-Za-z0-9_\-]{1,40}"
            maxLength={40}
            required
            hint="Không trùng mã đã có. Chữ không dấu, số, gạch ngang hoặc gạch dưới."
          />
          <TextField label="Tiêu đề" name="title" maxLength={200} required />
          <SelectField
            label="Phạm vi"
            required
            value={selected}
            onChange={(e) => setScope(e.target.value)}
            hint={global && buildings?.length === 0 ? 'Không tải được danh sách tòa.' : undefined}
          >
            <option value="" disabled>
              Chọn phạm vi
            </option>
            {scopes.map((id) => (
              <option key={id} value={id}>
                {scopeName(id === PROJECT ? null : id)}
              </option>
            ))}
          </SelectField>
        </>
      )}
      <TextArea
        label="Nội dung"
        name="body"
        rows={10}
        maxLength={50000}
        defaultValue={from?.body}
        required
        hint="Cách nhau một dòng trống giữa các đoạn, nên mở đầu đoạn bằng “## Tiêu đề”. Trợ lý bỏ qua đoạn dài quá 3000 ký tự hoặc có mã căn, số điện thoại, CCCD, email. Không ghi dữ liệu cá nhân."
      />
      <TextField
        label="Hiệu lực từ"
        name="effective_from"
        type="date"
        value={effectiveFrom}
        onChange={(e) => setEffectiveFrom(e.target.value)}
        required
      />
      <TextField
        label="Hiệu lực đến (không bắt buộc)"
        name="effective_to"
        type="date"
        min={effectiveFrom || undefined}
      />
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={busy}>
          {busy ? 'Đang lưu…' : 'Lưu và gửi duyệt'}
        </Button>
        <Button variant="secondary" onClick={onCancel} disabled={busy}>
          Hủy
        </Button>
      </div>
    </form>
  );
}
