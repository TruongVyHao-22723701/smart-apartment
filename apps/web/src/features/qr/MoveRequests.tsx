import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { components } from '../../api/schema';
import { ApiProblem, ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import {
  Button,
  DataRegion,
  DataTable,
  LoadMore,
  ChipGroup,
  QuantityField,
  ReasonDialog,
  SelectField,
  StatusBadge,
  SuggestField,
  TextField,
  formatVietnamDate,
  joinChoices,
  recent,
  type DataState,
} from '../../ui';
import { createSessionApi } from '../auth/session-api';
import { useUnitCodes as useUnitCodesById } from '../res/shared';
import { QrActions } from './QrActions';
import { QrImage } from './QrImage';

type Api = ReturnType<typeof createSessionApi>;
type MoveRequest = components['schemas']['MoveRequestDto'];
type Gate = components['schemas']['GateDto'];

const KIND_LABEL: Record<string, string> = { move: 'Chuyển đồ', construction: 'Thi công' };
const SHIFT_LABEL: Record<string, string> = {
  morning: 'Ca sáng',
  afternoon: 'Ca chiều',
  all_day: 'Cả ngày',
};
const STATUS_LABEL: Record<string, string> = {
  pending: 'Chờ duyệt',
  approved: 'Đã duyệt',
  rejected: 'Từ chối',
  cancelled: 'Đã hủy',
};
const STATUS_TONE: Record<string, 'neutral' | 'warning' | 'success' | 'danger'> = {
  pending: 'warning',
  approved: 'success',
  rejected: 'danger',
  cancelled: 'neutral',
};
/** Ready-made choices for the list of goods or works, so the resident taps instead of types. */
const GOODS: Record<'move' | 'construction', string[]> = {
  move: [
    'Đồ nội thất',
    'Đồ điện gia dụng',
    'Thùng carton',
    'Quần áo, đồ cá nhân',
    'Đồ cồng kềnh (tủ, giường)',
  ],
  construction: [
    'Sơn, sửa tường',
    'Lát sàn, ốp gạch',
    'Điện, nước',
    'Lắp điều hòa',
    'Đồ nội thất gắn cố định',
  ],
};
const SELF_MOVE = 'Tự chuyển';
/** `YYYY-MM-DD` as `DD/MM/YYYY` without going through a time zone. */
const day = (d: string) => d.split('-').reverse().join('/');

/**
 * Unit codes of the buildings that appear in the list (`GET /units`: staff read their buildings, a resident their
 * own units). A unit that cannot be read keeps its number.
 */
function useUnitCodes(api: Api, items: MoveRequest[]) {
  const [codes, setCodes] = useState<ReadonlyMap<string, string>>(new Map());
  const buildings = [...new Set(items.map((m) => m.building_id))].sort().join(',');
  useEffect(() => {
    if (!buildings) return;
    const abort = new AbortController();
    const load = async () => {
      const found = new Map<string, string>();
      for (const building of buildings.split(',')) {
        let cursor: string | undefined;
        do {
          const { data } = await api.client.GET('/units', {
            params: { query: { building_id: building, limit: 100, cursor } },
            signal: abort.signal,
          });
          for (const u of data?.items ?? []) found.set(u.id, u.code);
          cursor = data?.next_cursor ?? undefined;
        } while (cursor && !abort.signal.aborted);
      }
      if (!abort.signal.aborted) setCodes(found);
    };
    load().catch(() => undefined);
    return () => abort.abort();
  }, [api, buildings]);
  return (id: string) => codes.get(id) ?? `mã ${id}`;
}

/**
 * UF-R6 (resident: ask, then receive the QR once approved) and UF-H5 (Hành chính, BQL: approve a request, which
 * issues the pass, or reject it with a reason the resident reads). Roles only choose what is shown; the API decides. The QR code comes from the API only for
 * residents of the unit while the pass lives.
 */
export function MoveRequests({
  api,
  resident,
  staff,
  units,
  enabled,
}: {
  api: Api;
  resident: boolean;
  staff: boolean;
  units: string[];
  enabled: boolean;
}) {
  const [items, setItems] = useState<MoveRequest[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [state, setState] = useState<DataState>({ kind: 'loading' });
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const reload = () => setRevision((n) => n + 1);
  const unitCode = useUnitCodes(api, items);
  const [rejecting, setRejecting] = useState<{ request: MoveRequest } | null>(null);
  const [rejectError, setRejectError] = useState<string | undefined>(undefined);
  /** The reason sent with the current key: an unchanged retry reuses it, an edited reason gets a new one. */
  const rejectAttempt = useRef<{ body: string; key: string } | null>(null);

  useEffect(() => {
    const abort = new AbortController();
    setState({ kind: 'loading' });
    api.client
      .GET('/move-requests', { params: { query: { limit: 25 } }, signal: abort.signal })
      .then(({ data }) => {
        if (abort.signal.aborted) return;
        setItems(data?.items ?? []);
        setNext(data?.next_cursor ?? null);
        setState(
          data?.items.length
            ? { kind: 'ready' }
            : { kind: 'empty', message: 'Chưa có yêu cầu nào.' },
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
      const { data } = await api.client.GET('/move-requests', {
        params: { query: { limit: 25, cursor } },
      });
      setItems((cur) => [...cur, ...(data?.items ?? [])]);
      setNext(data?.next_cursor ?? null);
    } catch (error) {
      setProblem(problemOf(error, 'GET'));
    }
  };

  const approve = async (m: MoveRequest) => {
    setBusy(true);
    setProblem(null);
    setMessage('');
    try {
      await api.client.POST('/move-requests/{id}/approve', {
        params: { path: { id: m.id }, header: { 'Idempotency-Key': crypto.randomUUID() } },
        body: {},
      });
      setMessage('Đã duyệt và cấp QR cho cư dân.');
      reload();
    } catch (error) {
      setProblem(problemOf(error));
    } finally {
      setBusy(false);
    }
  };

  const reject = async (reason: string) => {
    if (!rejecting) return;
    const { request } = rejecting;
    const signature = JSON.stringify([request.id, reason]);
    if (rejectAttempt.current?.body !== signature) {
      rejectAttempt.current = { body: signature, key: crypto.randomUUID() };
    }
    setBusy(true);
    setProblem(null);
    setMessage('');
    setRejectError(undefined);
    try {
      await api.client.POST('/move-requests/{id}/reject', {
        params: {
          path: { id: request.id },
          header: { 'Idempotency-Key': rejectAttempt.current.key },
        },
        body: { reason },
      });
      rejectAttempt.current = null;
      setMessage('Đã từ chối yêu cầu. Cư dân xem được lý do.');
      setRejecting(null);
      reload();
    } catch (error) {
      const p = problemOf(error);
      // A clear refusal closes the dialog; an unknown result (network, 5xx) keeps it for a retry.
      if (error instanceof ApiProblem && error.status < 500) {
        rejectAttempt.current = null;
        setRejecting(null);
        setProblem(p);
        reload();
      } else {
        setRejectError(p.message);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="move-h" className="space-y-4">
      <h2 id="move-h" className="text-2xl">
        Chuyển đồ và thi công
      </h2>
      <p className="text-muted">
        {resident
          ? 'Gửi yêu cầu theo ngày, ca và cổng. Chỉ khi Ban quản lý duyệt, QR mới được cấp.'
          : 'Duyệt yêu cầu để cấp QR theo ngày, ca và cổng, hoặc từ chối kèm lý do.'}
      </p>
      <ProblemNotice problem={problem} />
      {message && (
        <p role="status" className="rounded-control bg-accent-soft p-3 text-accent-strong">
          {message}
        </p>
      )}
      {resident && enabled && (
        <RequestForm
          api={api}
          units={units}
          history={items}
          busy={busy}
          setBusy={setBusy}
          setProblem={setProblem}
          onCreated={() => {
            setMessage('Đã gửi yêu cầu, đang chờ Ban quản lý duyệt.');
            reload();
          }}
        />
      )}
      <DataRegion state={state}>
        <DataTable<MoveRequest>
          caption="Yêu cầu chuyển đồ và thi công"
          rows={items}
          rowKey={(m) => m.id}
          columns={[
            { key: 'unit', header: 'Căn', render: (m) => unitCode(m.unit_id) },
            { key: 'kind', header: 'Loại', render: (m) => KIND_LABEL[m.kind] ?? m.kind },
            {
              key: 'date',
              header: 'Ngày',
              render: (m) =>
                m.end_date && m.end_date !== m.planned_date
                  ? `${day(m.planned_date)} – ${day(m.end_date)}`
                  : day(m.planned_date),
            },
            { key: 'shift', header: 'Ca', render: (m) => SHIFT_LABEL[m.shift] ?? m.shift },
            { key: 'gate', header: 'Cổng', render: (m) => m.gate_name ?? 'Mọi cổng của tòa' },
            {
              key: 'note',
              header: 'Nội dung',
              render: (m) => {
                const lines = [
                  m.contractor_name && `Đơn vị: ${m.contractor_name}`,
                  m.contact_phone && `Liên hệ: ${m.contact_phone}`,
                  m.people_count && `${m.people_count} người`,
                  m.cargo_plate && `Xe: ${m.cargo_plate}`,
                  m.items_note,
                  m.note,
                ].filter(Boolean);
                return lines.length > 0 ? (
                  <span className="break-words">{lines.join(' · ')}</span>
                ) : (
                  <span className="text-muted">Không ghi</span>
                );
              },
            },
            {
              key: 'status',
              header: 'Trạng thái',
              render: (m) => (
                <div className="space-y-1">
                  <StatusBadge tone={STATUS_TONE[m.status] ?? 'neutral'}>
                    {STATUS_LABEL[m.status] ?? m.status}
                  </StatusBadge>
                  {m.reject_reason && <p className="break-words">Lý do: {m.reject_reason}</p>}
                </div>
              ),
            },
            {
              key: 'qr',
              header: 'QR',
              render: (m) =>
                m.token && m.pass ? (
                  <div className="space-y-1">
                    <QrImage value={m.token} label={`Mã QR ${KIND_LABEL[m.kind] ?? ''}`} />
                    <p>
                      Hiệu lực đến {formatVietnamDate(m.pass.valid_until, true)}, {m.pass.max_uses}{' '}
                      lượt. Mã nhập tay: <code className="break-all font-mono">{m.token}</code>
                    </p>
                    <QrActions value={m.token} filename={`qr-ra-vao-${m.pass.id}.png`} />
                  </div>
                ) : m.pass ? (
                  `QR ${m.pass.status === 'revoked' ? 'đã thu hồi' : 'không còn hiệu lực'}`
                ) : (
                  <span className="text-muted">Chưa có QR</span>
                ),
            },
            {
              key: 'act',
              header: 'Thao tác',
              render: (m) =>
                staff && m.status === 'pending' ? (
                  <div className="flex flex-wrap gap-2">
                    <Button disabled={busy} onClick={() => void approve(m)}>
                      Duyệt và cấp QR
                    </Button>
                    <Button
                      variant="secondary"
                      disabled={busy}
                      onClick={() => {
                        setProblem(null);
                        setRejectError(undefined);
                        setRejecting({ request: m });
                      }}
                    >
                      Từ chối
                    </Button>
                  </div>
                ) : null,
            },
          ]}
        />
        <LoadMore nextCursor={next} onLoad={loadMore} />
      </DataRegion>
      {/* Mounted only while open: a closed dialog stays in the DOM and would repeat the reason field. */}
      {rejecting && (
        <ReasonDialog
          open
          title="Từ chối yêu cầu chuyển đồ, thi công"
          pending={busy}
          error={rejectError}
          maxLength={300}
          onClose={() => setRejecting(null)}
          onConfirm={(reason) => void reject(reason)}
        />
      )}
    </section>
  );
}

function RequestForm({
  api,
  units,
  history,
  busy,
  setBusy,
  setProblem,
  onCreated,
}: {
  api: Api;
  units: string[];
  /** The resident's earlier requests: their phone, carrier and plates are offered again. */
  history: MoveRequest[];
  busy: boolean;
  setBusy: (b: boolean) => void;
  setProblem: (p: UiProblem | null) => void;
  onCreated: () => void;
}) {
  const [unit, setUnit] = useState(units[0] ?? '');
  const codes = useUnitCodesById(api.client, units.length > 1 ? units : []);
  const [kind, setKind] = useState<'move' | 'construction'>('move');
  const [date, setDate] = useState('');
  const [shift, setShift] = useState<'morning' | 'afternoon' | 'all_day'>('all_day');
  const [gate, setGate] = useState('');
  const [note, setNote] = useState('');
  const [contractor, setContractor] = useState('');
  const [phone, setPhone] = useState('');
  const [people, setPeople] = useState('');
  const [cargoPlate, setCargoPlate] = useState('');
  const [items, setItems] = useState('');
  const [goods, setGoods] = useState<string[]>([]);
  const [registered, setRegistered] = useState<{ unit: string; plate: string }[]>([]);
  const phoneFilled = useRef(false);
  const [endDate, setEndDate] = useState('');
  const [rules, setRules] = useState(false);
  const [gates, setGates] = useState<Gate[]>([]);
  const [formError, setFormError] = useState('');
  const attempt = useRef<{ body: string; key: string } | null>(null);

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

  // The vehicles registered for the resident's flats (`GET /vehicles`, own scope): plates to tap.
  useEffect(() => {
    const abort = new AbortController();
    api.client
      .GET('/vehicles', { params: { query: { limit: 25 } }, signal: abort.signal })
      .then(({ data }) => {
        if (abort.signal.aborted) return;
        setRegistered(
          (data?.items ?? [])
            .filter(
              (v) =>
                v.plate_no &&
                (v.status === 'active' || v.status === 'pending') &&
                v.vehicle_type !== 'bicycle',
            )
            .map((v) => ({ unit: v.unit_id, plate: v.plate_no as string })),
        );
      })
      .catch(() => undefined);
    return () => abort.abort();
  }, [api]);

  // The contact phone is a stable value: start from the one used last time (still editable).
  const past = useMemo(
    () => [...history].sort((a, b) => b.created_at.localeCompare(a.created_at)),
    [history],
  );
  useEffect(() => {
    if (phoneFilled.current || past.length === 0) return;
    phoneFilled.current = true;
    const last = past.find((h) => h.contact_phone)?.contact_phone;
    if (last) setPhone((cur) => cur || last);
  }, [past]);
  const phones = recent(
    past.map((h) => h.contact_phone),
    3,
  );
  const carriers = recent(
    [
      ...past.filter((h) => h.kind === kind).map((h) => h.contractor_name),
      ...(kind === 'move' ? [SELF_MOVE] : []),
    ],
    4,
  );
  const plates = recent(
    [
      ...past.map((h) => h.cargo_plate),
      ...registered.filter((r) => r.unit === unit).map((r) => r.plate),
    ],
    5,
  );
  const goodsExtraMax = Math.max(0, 300 - goods.join(', ').length - 2);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !unit) return;
    if (!date) {
      setFormError('Chọn ngày dự kiến.');
      return;
    }
    if (!rules) {
      setFormError('Cần xác nhận đã đọc nội quy.');
      return;
    }
    if (kind === 'construction' && endDate && endDate < date) {
      setFormError('Ngày kết thúc không được trước ngày bắt đầu.');
      return;
    }
    setFormError('');
    const body = {
      unit_id: unit,
      kind,
      planned_date: date,
      shift,
      ...(gate ? { gate_id: gate } : {}),
      ...(note.trim() ? { note: note.trim() } : {}),
      ...(contractor.trim() ? { contractor_name: contractor.trim() } : {}),
      ...(phone.trim() ? { contact_phone: phone.trim() } : {}),
      ...(people.trim() ? { people_count: Number(people) } : {}),
      ...(cargoPlate.trim() ? { cargo_plate: cargoPlate.trim() } : {}),
      ...(joinChoices(goods, items) ? { items_note: joinChoices(goods, items) } : {}),
      ...(kind === 'construction' && endDate ? { end_date: endDate } : {}),
      rules_accepted: true,
    };
    const signature = JSON.stringify(body);
    if (attempt.current?.body !== signature) {
      attempt.current = { body: signature, key: crypto.randomUUID() };
    }
    setBusy(true);
    setProblem(null);
    try {
      const { data } = await api.client.POST('/move-requests', {
        body,
        params: { header: { 'Idempotency-Key': attempt.current.key } },
      });
      if (data) {
        attempt.current = null;
        setNote('');
        setContractor('');
        setPeople('');
        setCargoPlate('');
        setItems('');
        setGoods([]);
        setEndDate('');
        setRules(false);
        onCreated();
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
        label="Loại yêu cầu"
        value={kind}
        onChange={(e) => {
          setKind(e.target.value as 'move' | 'construction');
          setGoods([]);
        }}
      >
        <option value="move">Chuyển đồ</option>
        <option value="construction">Thi công</option>
      </SelectField>
      <TextField
        label="Ngày dự kiến"
        type="date"
        value={date}
        onChange={(e) => setDate(e.target.value)}
      />
      <SelectField
        label="Ca"
        value={shift}
        onChange={(e) => setShift(e.target.value as 'morning' | 'afternoon' | 'all_day')}
      >
        <option value="all_day">Cả ngày</option>
        <option value="morning">Ca sáng</option>
        <option value="afternoon">Ca chiều</option>
      </SelectField>
      <SelectField label="Cổng" value={gate} onChange={(e) => setGate(e.target.value)}>
        <option value="">Mọi cổng của tòa</option>
        {gates.map((g) => (
          <option key={g.id} value={g.id}>
            {g.name}
          </option>
        ))}
      </SelectField>
      {kind === 'construction' && (
        <TextField
          label="Ngày kết thúc thi công (nếu nhiều ngày)"
          type="date"
          value={endDate}
          min={date || undefined}
          onChange={(e) => setEndDate(e.target.value)}
        />
      )}
      <SuggestField
        label={kind === 'construction' ? 'Đơn vị thi công' : 'Đơn vị vận chuyển'}
        value={contractor}
        maxLength={120}
        onValueChange={setContractor}
        suggestions={carriers}
        suggestionsLabel="Đã dùng trước đây"
        autoComplete="organization"
      />
      <SuggestField
        label="Số điện thoại người phụ trách"
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        value={phone}
        onValueChange={setPhone}
        suggestions={phones}
        suggestionsLabel="Số đã dùng"
      />
      <QuantityField
        label="Số người vào làm việc"
        min={1}
        max={100}
        presets={[2, 3, 4, 6]}
        value={people}
        onValueChange={setPeople}
      />
      <SuggestField
        label="Biển số xe chở hàng"
        value={cargoPlate}
        maxLength={15}
        autoCapitalize="characters"
        onValueChange={setCargoPlate}
        suggestions={plates}
        suggestionsLabel="Xe đã dùng hoặc đã đăng ký"
      />
      <div className="space-y-3 sm:col-span-2">
        <ChipGroup
          legend={kind === 'construction' ? 'Hạng mục thi công' : 'Danh mục đồ chuyển'}
          options={GOODS[kind]}
          value={goods}
          onChange={setGoods}
        />
        <TextField
          label={
            kind === 'construction'
              ? 'Hạng mục khác (không bắt buộc)'
              : 'Đồ khác cần ghi rõ (không bắt buộc)'
          }
          value={items}
          maxLength={goodsExtraMax}
          onChange={(e) => setItems(e.target.value)}
        />
      </div>
      <TextField
        label="Nội dung (không bắt buộc)"
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <label className="flex items-start gap-2 sm:col-span-2">
        <input
          type="checkbox"
          className="mt-1"
          checked={rules}
          onChange={(e) => setRules(e.target.checked)}
        />
        <span>Tôi đã đọc và đồng ý nội quy chuyển đồ, thi công của tòa nhà.</span>
      </label>
      {formError && (
        <p role="alert" className="text-danger-text sm:col-span-2">
          {formError}
        </p>
      )}
      <div className="flex items-end">
        <Button type="submit" disabled={busy}>
          Gửi yêu cầu
        </Button>
      </div>
    </form>
  );
}
