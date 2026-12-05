import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import type { components } from '../../api/schema';
import { ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import {
  Button,
  DataRegion,
  DataTable,
  Dialog,
  LoadMore,
  ReasonDialog,
  SelectField,
  StatusBadge,
  TextArea,
  TextField,
  formatVietnamDate,
} from '../../ui';
import { useSession } from '../auth/session';
import { createSessionApi } from '../auth/session-api';

type Announcement = components['schemas']['AnnouncementDto'];
type Delivery = components['schemas']['DeliveryDto'];
type Create = components['schemas']['CreateAnnouncementDto'];

const STATUS: Record<
  string,
  { label: string; tone: 'neutral' | 'warning' | 'success' | 'danger' }
> = {
  draft: { label: 'Nháp', tone: 'neutral' },
  pending_approval: { label: 'Chờ BQL duyệt', tone: 'warning' },
  published: { label: 'Đã phát hành', tone: 'success' },
  expired: { label: 'Hết hiệu lực', tone: 'neutral' },
  withdrawn: { label: 'Đã thu hồi', tone: 'danger' },
};
const SCOPE: Record<string, string> = {
  project: 'Toàn dự án',
  building: 'Theo tòa',
  floor: 'Theo tầng',
  unit: 'Theo căn',
};
const DELIVERY: Record<string, string> = {
  queued: 'Chờ gửi',
  sent: 'Đã gửi',
  delivered: 'Đã nhận',
  read: 'Đã đọc',
  failed: 'Gửi lỗi',
};

/**
 * HC-12 (compose, list), HC-13 (delivery state per recipient) and the BQL approval of general
 * notices (UF-H4). Buttons only mirror what the API allows; the API decides (U1 / D-100).
 */
export function StaffNoticesPage() {
  const { user } = useSession();
  const roles = new Set(user?.roles.map((r) => r.role_code));
  const canWrite = roles.has('ADMIN_CSKH');
  const canApprove = roles.has('BQL_HEAD');
  const api = useMemo(() => createSessionApi(() => window.location.assign('/login')), []);
  const [items, setItems] = useState<Announcement[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [cursor, setCursor] = useState<string>();
  const [status, setStatus] = useState('');
  const [revision, setRevision] = useState(0);
  // The request the page last got an answer for. "Loading" is derived from it, never set by hand: a
  // change event that repeats the current value starts no new request, so a flag would stick.
  const requestKey = `${status}:${cursor ?? ''}:${revision}`;
  const [loadedKey, setLoadedKey] = useState<string>();
  const loading = loadedKey !== requestKey;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [message, setMessage] = useState('');
  const [composing, setComposing] = useState(false);
  const [rejecting, setRejecting] = useState<Announcement | null>(null);
  const [correcting, setCorrecting] = useState<Announcement | null>(null);
  const [viewing, setViewing] = useState<Announcement | null>(null);
  const composeKey = useRef<{ body: string; key: string } | null>(null);

  useEffect(() => {
    const abort = new AbortController();
    api.client
      .GET('/announcements', {
        params: {
          query: {
            status: (status || undefined) as Announcement['status'] | undefined,
            cursor,
            limit: 25,
          },
        },
        signal: abort.signal,
      })
      .then(({ data }) => {
        if (abort.signal.aborted || !data) return;
        setItems((old) => (cursor ? [...old, ...data.items] : data.items));
        setNext(data.next_cursor);
      })
      .catch((error: unknown) => {
        if (!abort.signal.aborted) setProblem(problemOf(error, 'GET'));
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoadedKey(requestKey);
      });
    return () => abort.abort();
  }, [api, status, cursor, revision, requestKey]);

  function refresh() {
    setCursor(undefined);
    setRevision((n) => n + 1);
  }
  async function act(run: () => Promise<unknown>, done: string) {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    setMessage('');
    try {
      await run();
      setMessage(done);
      refresh();
    } catch (error) {
      setProblem(problemOf(error));
    } finally {
      setBusy(false);
    }
  }
  const path = (n: Announcement) => ({ params: { path: { id: n.id } } });
  const keyed = (n: Announcement, action: string) => ({
    headers: { 'Idempotency-Key': `${action}-${n.id}-${crypto.randomUUID()}` },
  });

  async function compose(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    const scope = String(f.get('scope')) as Create['scope'];
    const body: Create = {
      kind: String(f.get('kind')) as Create['kind'],
      scope,
      title: String(f.get('title')),
      body: String(f.get('body')),
      ...(scope !== 'project' && f.get('building_id')
        ? { building_id: String(f.get('building_id')) }
        : {}),
      ...(scope === 'floor' && f.get('floor') ? { floor: Number(f.get('floor')) } : {}),
      ...(scope === 'unit' && f.get('unit_id') ? { unit_id: String(f.get('unit_id')) } : {}),
      ...(f.get('valid_until')
        ? { valid_until: new Date(String(f.get('valid_until'))).toISOString() }
        : {}),
    };
    const signature = JSON.stringify(body);
    if (composeKey.current?.body !== signature) {
      composeKey.current = { body: signature, key: crypto.randomUUID() };
    }
    const key = composeKey.current.key;
    await act(async () => {
      await api.client.POST('/announcements', { body, headers: { 'Idempotency-Key': key } });
      setComposing(false);
    }, 'Đã lưu thông báo.');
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
        <h1 className="text-4xl">Thông báo cư dân</h1>
        <div className="flex flex-wrap items-end gap-4">
          <div className="w-60">
            <SelectField
              label="Lọc theo trạng thái"
              value={status}
              onChange={(e) => {
                setCursor(undefined);
                setStatus(e.target.value);
              }}
            >
              <option value="">Tất cả</option>
              {Object.entries(STATUS).map(([value, s]) => (
                <option key={value} value={value}>
                  {s.label}
                </option>
              ))}
            </SelectField>
          </div>
          {canWrite && <Button onClick={() => setComposing(true)}>Soạn thông báo</Button>}
        </div>
      </header>
      <ProblemNotice problem={problem} />
      {message && (
        <p role="status" className="font-medium text-accent-strong">
          {message}
        </p>
      )}
      <DataRegion
        state={
          loading && items.length === 0
            ? { kind: 'loading' }
            : items.length === 0
              ? { kind: 'empty', message: 'Chưa có thông báo nào.' }
              : { kind: 'ready' }
        }
      >
        <DataTable
          caption="Danh sách thông báo"
          rows={items}
          rowKey={(n) => n.id}
          columns={[
            {
              key: 'title',
              header: 'Thông báo',
              render: (n) => (
                <div className="space-y-1">
                  <p className="font-semibold">{n.title}</p>
                  <p className="text-muted">
                    {n.kind === 'urgent'
                      ? 'Khẩn'
                      : n.kind === 'correction'
                        ? 'Đính chính'
                        : 'Chung'}{' '}
                    · {SCOPE[n.scope]}
                    {n.floor !== null ? ` ${n.floor}` : ''}
                  </p>
                </div>
              ),
            },
            {
              key: 'status',
              header: 'Trạng thái',
              render: (n) => (
                <div className="space-y-1">
                  <StatusBadge tone={STATUS[n.status]?.tone}>{STATUS[n.status]?.label}</StatusBadge>
                  {n.paper_posted_at && <p className="text-muted">Đã dán giấy</p>}
                </div>
              ),
            },
            {
              key: 'when',
              header: 'Phát hành',
              render: (n) => (n.published_at ? formatVietnamDate(n.published_at, true) : '—'),
            },
            {
              key: 'actions',
              header: 'Thao tác',
              render: (n) => (
                <div className="flex flex-wrap gap-2">
                  {canApprove && n.status === 'pending_approval' && (
                    <>
                      <Button
                        disabled={busy}
                        onClick={() =>
                          void act(
                            () =>
                              api.client.POST('/announcements/{id}/approve', {
                                ...path(n),
                                ...keyed(n, 'approve'),
                              }),
                            'Đã duyệt thông báo.',
                          )
                        }
                      >
                        Duyệt
                      </Button>
                      <Button variant="danger" disabled={busy} onClick={() => setRejecting(n)}>
                        Từ chối
                      </Button>
                    </>
                  )}
                  {canWrite && (n.status === 'draft' || n.status === 'pending_approval') && (
                    <Button
                      variant="secondary"
                      disabled={busy}
                      onClick={() =>
                        void act(
                          () =>
                            api.client.POST('/announcements/{id}/publish', {
                              ...path(n),
                              ...keyed(n, 'publish'),
                            }),
                          'Đã phát hành thông báo.',
                        )
                      }
                    >
                      Phát hành
                    </Button>
                  )}
                  {canWrite && n.status === 'published' && (
                    <>
                      <Button variant="secondary" disabled={busy} onClick={() => setViewing(n)}>
                        Trạng thái gửi
                      </Button>
                      <Button variant="secondary" disabled={busy} onClick={() => setCorrecting(n)}>
                        Thu hồi / đính chính
                      </Button>
                      {!n.paper_posted_at && (
                        <Button
                          variant="secondary"
                          disabled={busy}
                          onClick={() =>
                            void act(
                              () =>
                                api.client.POST('/announcements/{id}/paper-posted', {
                                  ...path(n),
                                  ...keyed(n, 'paper'),
                                }),
                              'Đã ghi nhận dán giấy tại sảnh.',
                            )
                          }
                        >
                          Đã dán giấy
                        </Button>
                      )}
                    </>
                  )}
                </div>
              ),
            },
          ]}
        />
        <LoadMore
          nextCursor={next}
          loading={loading}
          onLoad={(c) => {
            // The same cursor again is a retry of a failed page: it needs a new request.
            if (c === cursor) setRevision((n) => n + 1);
            else setCursor(c);
          }}
        />
      </DataRegion>

      <Dialog
        open={composing}
        title="Soạn thông báo"
        onClose={() => setComposing(false)}
        busy={busy}
      >
        <ComposeForm busy={busy} onSubmit={compose} onCancel={() => setComposing(false)} />
      </Dialog>
      <ReasonDialog
        open={rejecting !== null}
        title="Từ chối thông báo"
        pending={busy}
        onClose={() => setRejecting(null)}
        onConfirm={(reason) => {
          const n = rejecting;
          if (!n) return;
          void act(async () => {
            await api.client.POST('/announcements/{id}/reject', {
              ...path(n),
              ...keyed(n, 'reject'),
              body: { reason },
            });
            setRejecting(null);
          }, 'Đã từ chối thông báo.');
        }}
      />
      <CorrectDialog
        notice={correcting}
        busy={busy}
        onClose={() => setCorrecting(null)}
        onSubmit={(body) => {
          const n = correcting;
          if (!n) return;
          void act(
            async () => {
              await api.client.POST('/announcements/{id}/correct', {
                ...path(n),
                ...keyed(n, 'correct'),
                body,
              });
              setCorrecting(null);
            },
            body.action === 'withdraw' ? 'Đã thu hồi thông báo.' : 'Đã đính chính thông báo.',
          );
        }}
      />
      <DeliveriesDialog api={api} notice={viewing} onClose={() => setViewing(null)} />
    </main>
  );
}

function ComposeForm({
  busy,
  onSubmit,
  onCancel,
}: {
  busy: boolean;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
}) {
  const [scope, setScope] = useState('building');
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <SelectField
        label="Loại"
        name="kind"
        defaultValue="general"
        hint="Thông báo chung cần BQL duyệt; thông báo khẩn phát hành ngay."
      >
        <option value="general">Thông báo chung</option>
        <option value="urgent">Thông báo khẩn</option>
      </SelectField>
      <SelectField
        label="Phạm vi"
        name="scope"
        value={scope}
        onChange={(e) => setScope(e.target.value)}
      >
        {Object.entries(SCOPE).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </SelectField>
      {scope !== 'project' && scope !== 'unit' && (
        <TextField
          label="Mã tòa (số)"
          name="building_id"
          inputMode="numeric"
          pattern="\d{1,18}"
          required
        />
      )}
      {scope === 'floor' && <TextField label="Tầng" name="floor" type="number" required />}
      {scope === 'unit' && (
        <TextField
          label="Mã căn (số)"
          name="unit_id"
          inputMode="numeric"
          pattern="\d{1,18}"
          required
        />
      )}
      <TextField label="Tiêu đề" name="title" maxLength={200} required />
      <TextArea
        label="Nội dung"
        name="body"
        maxLength={8000}
        required
        hint="Không ghi dữ liệu cá nhân của cư dân."
      />
      <TextField label="Hiệu lực đến (không bắt buộc)" name="valid_until" type="datetime-local" />
      <div className="flex gap-3">
        <Button type="submit" disabled={busy}>
          {busy ? 'Đang lưu…' : 'Lưu'}
        </Button>
        <Button variant="secondary" onClick={onCancel} disabled={busy}>
          Hủy
        </Button>
      </div>
    </form>
  );
}

function CorrectDialog({
  notice,
  busy,
  onClose,
  onSubmit,
}: {
  notice: Announcement | null;
  busy: boolean;
  onClose: () => void;
  onSubmit: (body: components['schemas']['CorrectAnnouncementDto']) => void;
}) {
  const [action, setAction] = useState<'withdraw' | 'correct'>('correct');
  return (
    <Dialog open={notice !== null} title="Thu hồi hoặc đính chính" onClose={onClose} busy={busy}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          onSubmit({
            action,
            reason: String(f.get('reason')),
            ...(action === 'correct'
              ? { title: String(f.get('title')), body: String(f.get('body')) }
              : {}),
          });
        }}
      >
        <SelectField
          label="Hành động"
          value={action}
          onChange={(e) => setAction(e.target.value as 'withdraw' | 'correct')}
        >
          <option value="correct">Đính chính (gửi lại cho đúng những người đã nhận)</option>
          <option value="withdraw">Thu hồi</option>
        </SelectField>
        <TextField
          label="Lý do"
          name="reason"
          maxLength={500}
          required
          hint="Không ghi dữ liệu cá nhân."
        />
        {action === 'correct' && (
          <>
            <TextField
              label="Tiêu đề mới"
              name="title"
              defaultValue={notice?.title}
              maxLength={200}
              required
            />
            <TextArea
              label="Nội dung mới"
              name="body"
              defaultValue={notice?.body}
              maxLength={8000}
              required
            />
          </>
        )}
        <div className="flex gap-3">
          <Button type="submit" disabled={busy}>
            Xác nhận
          </Button>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Hủy
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function DeliveriesDialog({
  api,
  notice,
  onClose,
}: {
  api: ReturnType<typeof createSessionApi>;
  notice: Announcement | null;
  onClose: () => void;
}) {
  const [rows, setRows] = useState<Delivery[]>([]);
  const [totals, setTotals] = useState<Record<string, number>>({});
  const [unread, setUnread] = useState(false);
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  useEffect(() => {
    if (!notice) return;
    const abort = new AbortController();
    setLoading(true);
    setProblem(null);
    api.client
      .GET('/announcements/{id}/deliveries', {
        params: { path: { id: notice.id }, query: { unread: unread || undefined, limit: 100 } },
        signal: abort.signal,
      })
      .then(({ data }) => {
        if (abort.signal.aborted || !data) return;
        setRows(data.items);
        setTotals(data.totals);
      })
      .catch((error: unknown) => {
        if (!abort.signal.aborted) setProblem(problemOf(error, 'GET'));
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false);
      });
    return () => abort.abort();
  }, [api, notice, unread]);
  return (
    <Dialog open={notice !== null} title="Trạng thái gửi, nhận, đọc" onClose={onClose}>
      <div className="space-y-4">
        <ProblemNotice problem={problem} />
        <p className="text-muted">
          Ứng dụng: {totals['in_app.read'] ?? 0} đã đọc · {totals['in_app.delivered'] ?? 0} đã nhận
          · {totals['in_app.sent'] ?? 0} đã gửi. Kênh ngoài (mô phỏng):{' '}
          {totals['sim_external.sent'] ?? 0} đã gửi · {totals['sim_external.failed'] ?? 0} gửi lỗi.
        </p>
        <label className="flex min-h-12 items-center gap-3">
          <input
            type="checkbox"
            className="size-5"
            checked={unread}
            onChange={(e) => setUnread(e.target.checked)}
          />
          Chỉ người chưa đọc
        </label>
        <DataRegion
          state={
            loading
              ? { kind: 'loading' }
              : rows.length === 0
                ? { kind: 'empty', message: 'Không có dòng nào.' }
                : { kind: 'ready' }
          }
        >
          <DataTable
            caption="Người nhận"
            rows={rows}
            rowKey={(d) => d.id}
            columns={[
              { key: 'unit', header: 'Căn', render: (d) => d.unit_code ?? '—' },
              {
                key: 'channel',
                header: 'Kênh',
                render: (d) => (d.channel === 'in_app' ? 'Ứng dụng' : 'Ngoài (mô phỏng)'),
              },
              {
                key: 'status',
                header: 'Trạng thái',
                render: (d) => (
                  <StatusBadge
                    tone={
                      d.status === 'failed' ? 'danger' : d.status === 'read' ? 'success' : 'neutral'
                    }
                  >
                    {DELIVERY[d.status]}
                  </StatusBadge>
                ),
              },
              { key: 'attempts', header: 'Lần thử', render: (d) => d.attempts },
            ]}
          />
        </DataRegion>
      </div>
    </Dialog>
  );
}
