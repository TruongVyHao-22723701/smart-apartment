import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import type { components } from '../../api/schema';
import { ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import {
  Button,
  DataRegion,
  DataTable,
  LoadMore,
  QuantityField,
  Dialog,
  ReasonDialog,
  SelectField,
  StatusBadge,
  SuggestField,
  formatVietnamDate,
  recent,
  type DataState,
} from '../../ui';
import { useSession } from '../auth/session';
import { createSessionApi } from '../auth/session-api';
import { useUnitCodes } from '../res/shared';
import { MoveRequests } from './MoveRequests';
import { QrActions } from './QrActions';
import { QrImage } from './QrImage';

type Pass = components['schemas']['AccessPassDto'];
type Created = components['schemas']['CreateAccessPassResultDto'];
type Gate = components['schemas']['GateDto'];

const STATUS_LABEL: Record<string, string> = {
  pending: 'Chờ cấp',
  active: 'Còn hiệu lực',
  exhausted: 'Hết lượt',
  revoked: 'Đã thu hồi',
  expired: 'Hết hạn',
};
const STATUS_TONE: Record<string, 'neutral' | 'warning' | 'success' | 'danger'> = {
  pending: 'warning',
  active: 'success',
  exhausted: 'neutral',
  revoked: 'danger',
  expired: 'neutral',
};
const KIND_LABEL: Record<string, string> = {
  guest: 'Khách',
  shipper: 'Shipper',
  move: 'Chuyển đồ',
  construction: 'Thi công',
};
const STAFF = ['ADMIN_CSKH', 'BQL_HEAD'];
/** Ready-made values for the optional fields of the pass form; the API keeps its own defaults and limits. */
const PURPOSES = ['Thăm người thân', 'Bạn bè đến chơi', 'Giao hàng', 'Sửa chữa, bảo trì'];
const HOURS = [2, 4, 8, 12, 24, 72];
const USES = [1, 2, 3, 5, 10];

/**
 * UF-R5 (resident: list, create, show once, revoke) and UF-B13 (BQL head: revoke with a reason). The API is the
 * authority; roles only choose what is shown. The code is shown once, right after creation, and is gone on reload.
 * FR-QR-06: only the creator or the BQL head revokes, so Hành chính gets no revoke button (QA-25).
 */
export function AccessPassPage() {
  const { user } = useSession();
  const roles = useMemo(() => user?.roles.map((r) => r.role_code) ?? [], [user]);
  const units = useMemo(
    () =>
      (user?.roles ?? [])
        .filter((r) => r.role_code === 'RESIDENT' && r.unit_id !== null)
        .map((r) => r.unit_id as string),
    [user],
  );
  if (!roles.some((r) => r === 'RESIDENT' || STAFF.includes(r))) {
    return (
      <main className="p-6">
        <h1 className="text-4xl">Không có quyền xem QR ra vào</h1>
        <Link
          to="/"
          className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
        >
          Về trang chủ
        </Link>
      </main>
    );
  }
  return <Passes key={user?.id} roles={roles} units={units} />;
}

function Passes({ roles, units }: { roles: string[]; units: string[] }) {
  const api = useMemo(() => createSessionApi(() => window.location.assign('/login')), []);
  const resident = roles.includes('RESIDENT');
  const head = roles.includes('BQL_HEAD');
  const staff = roles.some((r) => STAFF.includes(r));
  const [items, setItems] = useState<Pass[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [enabled, setEnabled] = useState(true);
  const [state, setState] = useState<DataState>({ kind: 'loading' });
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [shown, setShown] = useState<Created | null>(null);
  const [revoking, setRevoking] = useState<Pass | null>(null);
  const [creating, setCreating] = useState(false);
  const reload = () => setRevision((n) => n + 1);

  useEffect(() => {
    const abort = new AbortController();
    setState({ kind: 'loading' });
    api.client
      .GET('/access-passes', { params: { query: { limit: 25 } }, signal: abort.signal })
      .then(({ data }) => {
        if (abort.signal.aborted) return;
        setItems(data?.items ?? []);
        setNext(data?.next_cursor ?? null);
        setEnabled(data?.enabled ?? true);
        setState(
          data?.items.length ? { kind: 'ready' } : { kind: 'empty', message: 'Chưa có QR nào.' },
        );
      })
      .catch((error: unknown) => {
        if (abort.signal.aborted) return;
        const p = problemOf(error, 'GET');
        setState({ kind: 'error', message: p.message, requestId: p.requestId, onRetry: reload });
      });
    return () => abort.abort();
  }, [api, revision]);

  const loadMore = async (cursor: string) => {
    try {
      const { data } = await api.client.GET('/access-passes', {
        params: { query: { limit: 25, cursor } },
      });
      setItems((cur) => [...cur, ...(data?.items ?? [])]);
      setNext(data?.next_cursor ?? null);
    } catch (error) {
      setProblem(problemOf(error, 'GET'));
    }
  };

  const revoke = async (pass: Pass, reason?: string) => {
    setBusy(true);
    setProblem(null);
    setMessage('');
    try {
      await api.client.POST('/access-passes/{id}/revoke', {
        params: { path: { id: pass.id }, header: { 'Idempotency-Key': crypto.randomUUID() } },
        body: reason ? { reason } : {},
      });
      setMessage('Đã thu hồi QR. Lần quét tiếp theo sẽ bị từ chối.');
      reload();
    } catch (error) {
      setProblem(problemOf(error));
    } finally {
      setBusy(false);
      setRevoking(null);
    }
  };

  return (
    <main className="mx-auto max-w-5xl space-y-8 p-4 lg:p-8">
      <header>
        <Link
          to="/"
          className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
        >
          Về trang chủ
        </Link>
        <h1 className="mt-2 text-4xl">
          {resident ? 'QR khách và shipper' : 'QR ra vào trong tòa'}
        </h1>
        <p className="text-muted">
          {resident
            ? 'QR có hạn, số lượt và có thể thu hồi. Ảnh chụp lại QR vẫn dùng được trong thời hạn, nên hãy đặt hạn ngắn và thu hồi khi không cần.'
            : head
              ? 'Xem QR đã cấp, thu hồi khi cần (phải ghi lý do) và xử lý yêu cầu chuyển đồ, thi công.'
              : 'Xem QR đã cấp và xử lý yêu cầu chuyển đồ, thi công. Chỉ người tạo hoặc Trưởng Ban quản lý được thu hồi QR.'}
        </p>
      </header>
      {/* While the form is open a refusal shows inside it, not behind it. */}
      <ProblemNotice problem={creating ? null : problem} />
      {message && (
        <p role="status" className="rounded-control bg-accent-soft p-3 text-accent-strong">
          {message}
        </p>
      )}
      {!enabled && (
        <p role="status" className="rounded-control bg-warning-soft p-3 text-warning-text">
          Tính năng QR ra vào đang tắt: chưa tạo được QR mới. Các QR đã cấp vẫn thu hồi được.
        </p>
      )}
      {shown && <ShownPass pass={shown} onClose={() => setShown(null)} />}
      {resident && enabled && (
        <Dialog
          open={creating}
          title="Tạo QR mới"
          busy={busy}
          onClose={() => {
            setProblem(null);
            setCreating(false);
          }}
        >
          {creating && (
            <>
              <ProblemNotice problem={problem} />
              <CreateForm
                api={api}
                units={units}
                history={items}
                busy={busy}
                setBusy={setBusy}
                setProblem={setProblem}
                onCancel={() => {
                  setProblem(null);
                  setCreating(false);
                }}
                onCreated={(made) => {
                  setCreating(false);
                  setShown(made);
                  setMessage('');
                  reload();
                }}
              />
            </>
          )}
        </Dialog>
      )}
      <section aria-labelledby="pass-list-h" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="pass-list-h" className="text-2xl">
            {resident ? 'QR của căn' : 'QR trong tòa'}
          </h2>
          {resident && enabled && (
            <Button onClick={() => setCreating(true)} disabled={creating}>
              Tạo QR mới
            </Button>
          )}
        </div>
        <DataRegion state={state}>
          <DataTable<Pass>
            caption="Danh sách QR"
            rows={items}
            rowKey={(p) => p.id}
            columns={[
              { key: 'kind', header: 'Loại', render: (p) => KIND_LABEL[p.kind] ?? p.kind },
              {
                key: 'guest',
                header: 'Khách',
                render: (p) => p.guest_label ?? <span className="text-muted">Không ghi</span>,
              },
              {
                key: 'until',
                header: 'Hạn',
                render: (p) => formatVietnamDate(p.valid_until, true),
              },
              {
                key: 'uses',
                header: 'Lượt còn',
                render: (p) => `${p.remaining_uses}/${p.max_uses}`,
              },
              {
                key: 'status',
                header: 'Trạng thái',
                render: (p) => (
                  <StatusBadge tone={STATUS_TONE[p.status] ?? 'neutral'}>
                    {STATUS_LABEL[p.status] ?? p.status}
                  </StatusBadge>
                ),
              },
              {
                key: 'act',
                header: 'Thao tác',
                render: (p) => {
                  const own = units.includes(p.unit_id);
                  return (own || head) && (p.status === 'active' || p.status === 'pending') ? (
                    <Button
                      variant="secondary"
                      disabled={busy}
                      onClick={() => (own ? void revoke(p) : setRevoking(p))}
                    >
                      Thu hồi
                    </Button>
                  ) : null;
                },
              },
            ]}
          />
          <LoadMore nextCursor={next} onLoad={loadMore} />
        </DataRegion>
      </section>
      <MoveRequests api={api} resident={resident} staff={staff} units={units} enabled={enabled} />
      {revoking && (
        <ReasonDialog
          open
          title="Thu hồi QR của cư dân"
          pending={busy}
          onClose={() => setRevoking(null)}
          onConfirm={(reason) => void revoke(revoking, reason)}
        />
      )}
    </main>
  );
}

function ShownPass({ pass, onClose }: { pass: Created; onClose: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  // The form's dialog has just closed on success: bring the new code into view and into focus.
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    heading.current?.scrollIntoView?.({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
  }, [pass.id]);
  return (
    <section
      aria-labelledby="shown-h"
      className="space-y-3 rounded-control border border-accent-strong bg-surface p-5"
    >
      <h2 ref={heading} tabIndex={-1} id="shown-h" className="scroll-mt-20 text-2xl">
        QR vừa tạo
      </h2>
      <p role="note" className="rounded-control bg-warning-soft p-3 text-warning-text">
        <strong>Mã chỉ hiển thị một lần.</strong> Tải ảnh, chia sẻ hoặc chụp màn hình ngay để gửi
        cho khách. Đóng hoặc tải lại trang là không xem lại được; khi đó hãy thu hồi và tạo QR mới.
      </p>
      <QrImage value={pass.token} label={`Mã QR ${KIND_LABEL[pass.kind] ?? ''}`} />
      <p>
        Hiệu lực đến <strong>{formatVietnamDate(pass.valid_until, true)}</strong>, {pass.max_uses}{' '}
        lượt vào.
      </p>
      <p>
        Mã nhập tay tại chốt: <code className="break-all font-mono">{pass.token}</code>
      </p>
      <QrActions value={pass.token} filename={`qr-ra-vao-${pass.id}.png`} />
      <Button variant="secondary" onClick={onClose}>
        Đã lưu mã, đóng
      </Button>
    </section>
  );
}

function CreateForm({
  api,
  units,
  history,
  busy,
  setBusy,
  setProblem,
  onCreated,
  onCancel,
}: {
  api: ReturnType<typeof createSessionApi>;
  units: string[];
  /** The passes already listed: the guests, plates and purposes used before are offered again. */
  history: Pass[];
  busy: boolean;
  setBusy: (b: boolean) => void;
  setProblem: (p: UiProblem | null) => void;
  onCreated: (made: Created) => void;
  onCancel: () => void;
}) {
  const [unit, setUnit] = useState(units[0] ?? '');
  const codes = useUnitCodes(api.client, units.length > 1 ? units : []);
  const [kind, setKind] = useState<'guest' | 'shipper'>('guest');
  const [label, setLabel] = useState('');
  const [count, setCount] = useState('');
  const [plate, setPlate] = useState('');
  const [purpose, setPurpose] = useState('');
  const [hours, setHours] = useState('');
  const [uses, setUses] = useState('');
  const [gate, setGate] = useState('');
  const [gates, setGates] = useState<Gate[]>([]);
  const attempt = useRef<{ body: string; key: string } | null>(null);

  // D-130: the resident picks one of the gates of the building of the unit; no choice = every gate of the building.
  useEffect(() => {
    if (!unit) return;
    const abort = new AbortController();
    setGate('');
    api.client
      .GET('/gates', { params: { query: { unit_id: unit } }, signal: abort.signal })
      .then(({ data }) => {
        if (!abort.signal.aborted) setGates(data?.items ?? []);
      })
      .catch(() => {
        if (!abort.signal.aborted) setGates([]);
      });
    return () => abort.abort();
  }, [api, unit]);

  const past = useMemo(
    () => [...history].sort((a, b) => b.valid_from.localeCompare(a.valid_from)),
    [history],
  );
  const guests = recent(
    past.map((p) => p.guest_label),
    4,
  );
  const plates = recent(
    past.map((p) => p.guest_plate),
    4,
  );
  const purposes = recent([...past.map((p) => p.visit_purpose), ...PURPOSES], 6);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !unit) return;
    const body = {
      unit_id: unit,
      kind,
      ...(gate ? { gate_id: gate } : {}),
      ...(label.trim() ? { guest_label: label.trim() } : {}),
      ...(count.trim() ? { guest_count: Number(count) } : {}),
      ...(plate.trim() ? { guest_plate: plate.trim() } : {}),
      ...(purpose.trim() ? { visit_purpose: purpose.trim() } : {}),
      ...(hours.trim() ? { valid_hours: Number(hours) } : {}),
      ...(kind === 'guest' && uses.trim() ? { uses: Number(uses) } : {}),
    };
    // A retry of the same form reuses its key, a changed form gets a new one (ui-flows U4).
    const signature = JSON.stringify(body);
    if (attempt.current?.body !== signature) {
      attempt.current = { body: signature, key: crypto.randomUUID() };
    }
    setBusy(true);
    setProblem(null);
    try {
      const { data } = await api.client.POST('/access-passes', {
        body,
        params: { header: { 'Idempotency-Key': attempt.current.key } },
      });
      if (data) {
        attempt.current = null;
        setLabel('');
        setCount('');
        setPlate('');
        setPurpose('');
        onCreated(data);
      }
    } catch (error) {
      setProblem(problemOf(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form noValidate className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => void submit(e)}>
      {units.length > 1 && (
        <SelectField label="Căn" value={unit} onChange={(e) => setUnit(e.target.value)}>
          {units.map((u) => (
            <option key={u} value={u}>
              Căn {codes.get(u) ?? u}
            </option>
          ))}
        </SelectField>
      )}
      <SelectField
        label="Loại"
        value={kind}
        onChange={(e) => setKind(e.target.value as 'guest' | 'shipper')}
      >
        <option value="guest">Khách</option>
        <option value="shipper">Shipper (một lượt)</option>
      </SelectField>
      <SelectField label="Cổng" value={gate} onChange={(e) => setGate(e.target.value)}>
        <option value="">Mọi cổng của tòa</option>
        {gates.map((g) => (
          <option key={g.id} value={g.id}>
            {g.name}
          </option>
        ))}
      </SelectField>
      <SuggestField
        label="Tên khách (không bắt buộc)"
        value={label}
        onValueChange={setLabel}
        suggestions={guests}
        suggestionsLabel="Khách đã mời"
        autoComplete="off"
        hint="Dữ liệu cá nhân, chỉ Ban quản lý thấy khi cần."
      />
      <QuantityField
        label="Số người đi cùng (không bắt buộc)"
        min={1}
        max={50}
        presets={[1, 2, 3, 4]}
        value={count}
        onValueChange={setCount}
      />
      <SuggestField
        label="Biển số xe khách (không bắt buộc)"
        value={plate}
        onValueChange={setPlate}
        suggestions={plates}
        suggestionsLabel="Biển số đã nhập"
        autoCapitalize="characters"
        autoComplete="off"
        hint="Dữ liệu cá nhân, bảo vệ thấy khi quét để cho xe vào."
      />
      <SuggestField
        label="Mục đích (không bắt buộc)"
        value={purpose}
        onValueChange={setPurpose}
        suggestions={purposes}
        suggestionsLabel="Chọn nhanh"
        maxLength={120}
        hint="Không ghi dữ liệu cá nhân."
      />
      <SelectField label="Hạn (giờ)" value={hours} onChange={(e) => setHours(e.target.value)}>
        <option value="">Mặc định</option>
        {HOURS.map((h) => (
          <option key={h} value={String(h)}>
            {h < 24 || h % 24 !== 0 ? `${h} giờ` : `${h} giờ (${h / 24} ngày)`}
          </option>
        ))}
      </SelectField>
      {kind === 'guest' && (
        <SelectField label="Số lượt vào" value={uses} onChange={(e) => setUses(e.target.value)}>
          <option value="">Mặc định</option>
          {USES.map((u) => (
            <option key={u} value={String(u)}>
              {u} lượt
            </option>
          ))}
        </SelectField>
      )}
      <div className="flex flex-wrap items-end justify-end gap-3 sm:col-span-2">
        <Button variant="secondary" disabled={busy} onClick={onCancel}>
          Quay lại
        </Button>
        <Button type="submit" disabled={busy}>
          Tạo QR
        </Button>
      </div>
    </form>
  );
}
