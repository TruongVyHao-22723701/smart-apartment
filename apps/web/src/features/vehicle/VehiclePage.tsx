import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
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
  SuggestField,
  TextField,
  type DataState,
} from '../../ui';
import { useSession } from '../auth/session';
import { createSessionApi } from '../auth/session-api';
import { useUnitCodes } from '../res/shared';

type Vehicle = components['schemas']['VehicleDto'];
type Card = NonNullable<Vehicle['cards']>[number];
type Api = ReturnType<typeof createSessionApi>;

const STATUS_LABEL: Record<string, string> = {
  pending: 'Chờ duyệt',
  active: 'Đang hiệu lực',
  ended: 'Đã ngừng',
  rejected: 'Từ chối',
};
const STATUS_TONE: Record<string, 'neutral' | 'warning' | 'success' | 'danger'> = {
  pending: 'warning',
  active: 'success',
  ended: 'neutral',
  rejected: 'danger',
};
const CARD_LABEL: Record<string, string> = {
  issued: 'Đang cấp',
  locked: 'Đã khóa',
  lost: 'Đã mất',
  expired: 'Hết hiệu lực',
};
const TYPE_LABEL: Record<string, string> = {
  car: 'Ô tô',
  motorbike: 'Xe máy',
  bicycle: 'Xe đạp',
};

/** Common values for the optional vehicle fields: tap one instead of typing (the field stays free text). */
const BRANDS: Record<string, string[]> = {
  motorbike: ['Honda', 'Yamaha', 'Suzuki', 'SYM', 'Piaggio', 'VinFast'],
  car: ['Toyota', 'Hyundai', 'Kia', 'Mazda', 'VinFast', 'Honda'],
  bicycle: [],
};
const COLORS = ['Đen', 'Trắng', 'Đỏ', 'Xanh', 'Xám', 'Bạc'];

/**
 * UF-R8 (resident), UF-H2 (Hành chính, BQL head), UF-G4 (guard lookup, read only). The API stays the authority:
 * the roles only choose which controls are shown, a refused request shows its problem.
 */
export function VehiclePage() {
  const { user } = useSession();
  const roles = useMemo(() => user?.roles.map((r) => r.role_code) ?? [], [user]);
  const units = useMemo(
    () =>
      (user?.roles ?? [])
        .filter((r) => r.role_code === 'RESIDENT' && r.unit_id !== null)
        .map((r) => r.unit_id as string),
    [user],
  );
  const known = roles.some((r) =>
    ['RESIDENT', 'ADMIN_CSKH', 'BQL_HEAD', 'ACCOUNTANT', 'GUARD'].includes(r),
  );
  if (!known) {
    return (
      <main className="p-6">
        <h1 className="text-4xl">Không có quyền xem xe và thẻ</h1>
        <Link
          to="/"
          className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
        >
          Về trang chủ
        </Link>
      </main>
    );
  }
  return <Vehicles key={user?.id} roles={roles} units={units} />;
}

function Vehicles({ roles, units }: { roles: string[]; units: string[] }) {
  const api = useMemo(() => createSessionApi(() => window.location.assign('/login')), []);
  const can = (...wanted: string[]) => roles.some((r) => wanted.includes(r));
  const resident = can('RESIDENT');
  const decider = can('ADMIN_CSKH', 'BQL_HEAD');
  const lookup = can('GUARD') && !decider && !resident;
  const [items, setItems] = useState<Vehicle[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [state, setState] = useState<DataState>({ kind: 'loading' });
  const [status, setStatus] = useState(decider ? 'pending' : '');
  const [plate, setPlate] = useState('');
  const [query, setQuery] = useState({ status: decider ? 'pending' : '', plate: '' });
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [refusing, setRefusing] = useState<Vehicle | null>(null);
  const [registering, setRegistering] = useState(false);
  const reload = () => setRevision((n) => n + 1);

  /** True when the work succeeded; a refusal stays on screen as `problem`. */
  const run = useCallback(async (label: string, work: () => Promise<unknown>) => {
    setBusy(true);
    setProblem(null);
    setMessage('');
    try {
      await work();
      setMessage(label);
      setRevision((n) => n + 1);
      return true;
    } catch (error) {
      setProblem(problemOf(error, 'POST'));
      return false;
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    const abort = new AbortController();
    setState({ kind: 'loading' });
    api.client
      .GET('/vehicles', {
        params: {
          query: {
            limit: 25,
            ...(query.status ? { status: query.status as Vehicle['status'] } : {}),
            ...(query.plate ? { plate: query.plate } : {}),
          },
        },
        signal: abort.signal,
      })
      .then(({ data }) => {
        if (abort.signal.aborted) return;
        setItems(data?.items ?? []);
        setNext(data?.next_cursor ?? null);
        setState(
          data?.items.length
            ? { kind: 'ready' }
            : {
                kind: 'empty',
                message: lookup
                  ? 'Không tìm thấy xe đang hiệu lực khớp tìm kiếm.'
                  : 'Chưa có xe nào trong danh sách này.',
              },
        );
      })
      .catch((error: unknown) => {
        if (abort.signal.aborted) return;
        const p = problemOf(error, 'GET');
        setState({
          kind: 'error',
          message: p.message,
          requestId: p.requestId,
          onRetry: reload,
        });
      });
    return () => abort.abort();
  }, [api, query, revision, lookup]);

  const loadMore = async (cursor: string) => {
    try {
      const { data } = await api.client.GET('/vehicles', {
        params: {
          query: {
            limit: 25,
            cursor,
            ...(query.status ? { status: query.status as Vehicle['status'] } : {}),
            ...(query.plate ? { plate: query.plate } : {}),
          },
        },
      });
      setItems((cur) => [...cur, ...(data?.items ?? [])]);
      setNext(data?.next_cursor ?? null);
    } catch (error) {
      setProblem(problemOf(error, 'GET'));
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
        <h1 className="mt-2 text-4xl">{lookup ? 'Tra cứu xe và thẻ' : 'Xe và thẻ'}</h1>
        {lookup && <p className="text-muted">Chỉ xem: không có chức năng sửa hoặc xóa.</p>}
      </header>
      {/* While the form is open the refusal shows inside it, not behind it. */}
      <ProblemNotice problem={registering ? null : problem} />
      {message && (
        <p role="status" className="rounded-control bg-accent-soft p-3 text-accent-strong">
          {message}
        </p>
      )}

      {resident && (
        <Dialog
          open={registering}
          title="Đăng ký xe"
          busy={busy}
          onClose={() => {
            setProblem(null);
            setRegistering(false);
          }}
        >
          {registering && (
            <>
              <ProblemNotice problem={problem} />
              <RegisterForm
                api={api}
                units={units}
                busy={busy}
                run={run}
                onDone={() => setRegistering(false)}
                onCancel={() => {
                  setProblem(null);
                  setRegistering(false);
                }}
              />
            </>
          )}
        </Dialog>
      )}

      <section aria-labelledby="list-h" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="list-h" className="text-2xl">
            {lookup ? 'Kết quả' : 'Danh sách xe'}
          </h2>
          {resident && (
            <Button onClick={() => setRegistering(true)} disabled={registering}>
              Đăng ký xe
            </Button>
          )}
        </div>
        <form
          className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            setQuery({ status, plate: plate.trim() });
          }}
        >
          <TextField
            label="Biển số"
            value={plate}
            onChange={(e) => setPlate(e.target.value)}
            hint="Không phân biệt dấu cách, chấm, gạch"
          />
          {!lookup && (
            <SelectField
              label="Trạng thái"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="">Tất cả</option>
              {Object.entries(STATUS_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </SelectField>
          )}
          <Button type="submit" variant="secondary">
            Tìm
          </Button>
        </form>
        <DataRegion state={state}>
          <DataTable<Vehicle>
            caption="Xe đã đăng ký"
            rows={items}
            rowKey={(v) => v.id}
            columns={[
              { key: 'unit', header: 'Căn', render: (v) => v.unit_code ?? v.unit_id },
              {
                key: 'plate',
                header: 'Biển số',
                render: (v) => v.plate_no ?? <span className="text-muted">Ẩn theo vai trò</span>,
              },
              {
                key: 'look',
                header: 'Hãng / màu',
                render: (v: Vehicle) =>
                  [v.brand, v.color].filter(Boolean).join(' · ') || (
                    <span className="text-muted">—</span>
                  ),
              },
              ...(lookup
                ? []
                : [
                    {
                      key: 'type',
                      header: 'Loại',
                      render: (v: Vehicle) =>
                        TYPE_LABEL[v.vehicle_type ?? ''] ?? v.vehicle_type ?? '—',
                    },
                  ]),
              {
                key: 'status',
                header: 'Trạng thái',
                render: (v) => (
                  <div className="space-y-2">
                    <StatusBadge tone={STATUS_TONE[v.status] ?? 'neutral'}>
                      {STATUS_LABEL[v.status] ?? v.status}
                    </StatusBadge>
                    {v.warning_note && !lookup && (
                      <p role="note" className="text-warning-text">
                        Cảnh báo: {v.warning_note}
                      </p>
                    )}
                  </div>
                ),
              },
              {
                key: 'cards',
                header: 'Thẻ',
                render: (v) =>
                  lookup ? (
                    v.card_status ? (
                      <StatusBadge>{CARD_LABEL[v.card_status] ?? v.card_status}</StatusBadge>
                    ) : (
                      '—'
                    )
                  ) : (
                    <Cards
                      vehicle={v}
                      api={api}
                      decider={decider}
                      resident={resident}
                      busy={busy}
                      run={run}
                    />
                  ),
              },
              ...(decider
                ? [
                    {
                      key: 'act',
                      header: 'Thao tác',
                      render: (v: Vehicle) => (
                        <div className="flex flex-wrap gap-2">
                          {v.status === 'pending' && (
                            <>
                              <Button
                                disabled={busy}
                                onClick={() =>
                                  run('Đã duyệt xe', () =>
                                    api.client.POST('/vehicles/{id}/approve', {
                                      params: { path: { id: v.id } },
                                    }),
                                  )
                                }
                              >
                                Duyệt
                              </Button>
                              <Button
                                variant="secondary"
                                disabled={busy}
                                onClick={() => setRefusing(v)}
                              >
                                Từ chối
                              </Button>
                            </>
                          )}
                          {v.status === 'active' && (
                            <Button
                              variant="danger"
                              disabled={busy}
                              onClick={() =>
                                run('Đã ngừng xe', () =>
                                  api.client.POST('/vehicles/{id}/end', {
                                    params: { path: { id: v.id } },
                                    body: {},
                                  }),
                                )
                              }
                            >
                              Ngừng xe
                            </Button>
                          )}
                        </div>
                      ),
                    },
                  ]
                : []),
            ]}
          />
          <LoadMore nextCursor={next} onLoad={loadMore} />
        </DataRegion>
      </section>

      {decider && <Counts api={api} />}

      <ReasonDialog
        open={refusing !== null}
        title="Từ chối đăng ký xe"
        pending={busy}
        onClose={() => setRefusing(null)}
        onConfirm={(reason) => {
          const target = refusing;
          setRefusing(null);
          if (!target) return;
          void run('Đã từ chối đăng ký xe', () =>
            api.client.POST('/vehicles/{id}/end', {
              params: { path: { id: target.id } },
              body: { reason },
            }),
          );
        }}
      />
    </main>
  );
}

function RegisterForm({
  api,
  units,
  busy,
  run,
  onDone,
  onCancel,
}: {
  api: Api;
  units: string[];
  busy: boolean;
  run: (label: string, work: () => Promise<unknown>) => Promise<boolean>;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [unit, setUnit] = useState(units[0] ?? '');
  const codes = useUnitCodes(api.client, units.length > 1 ? units : []);
  const [type, setType] = useState<'car' | 'motorbike' | 'bicycle'>('motorbike');
  const [plate, setPlate] = useState('');
  const [brand, setBrand] = useState('');
  const [color, setColor] = useState('');
  const [missing, setMissing] = useState(false);
  return (
    <form
      noValidate
      className="grid gap-3 sm:grid-cols-2"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        if (!plate.trim() || !unit) {
          setMissing(true);
          return;
        }
        setMissing(false);
        void run('Đã gửi đăng ký xe, chờ duyệt', async () => {
          await api.client.POST('/vehicles', {
            body: {
              unit_id: unit,
              vehicle_type: type,
              plate_no: plate.trim(),
              ...(brand.trim() ? { brand: brand.trim() } : {}),
              ...(color.trim() ? { color: color.trim() } : {}),
            },
          });
        }).then((ok) => {
          if (ok) onDone();
        });
      }}
    >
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
        label="Loại xe"
        value={type}
        onChange={(e) => setType(e.target.value as typeof type)}
      >
        {Object.entries(TYPE_LABEL).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </SelectField>
      <TextField
        label="Biển số"
        value={plate}
        required
        onChange={(e) => setPlate(e.target.value)}
        error={missing ? 'Vui lòng nhập biển số.' : undefined}
      />
      <SuggestField
        label="Hãng xe (tùy chọn)"
        value={brand}
        maxLength={40}
        onValueChange={setBrand}
        suggestions={BRANDS[type] ?? []}
        suggestionsLabel="Chọn nhanh"
      />
      <SuggestField
        label="Màu xe (tùy chọn)"
        value={color}
        maxLength={30}
        onValueChange={setColor}
        suggestions={COLORS}
        suggestionsLabel="Chọn nhanh"
      />
      <div className="flex flex-wrap items-end justify-end gap-3 sm:col-span-2">
        <Button variant="secondary" disabled={busy} onClick={onCancel}>
          Quay lại
        </Button>
        <Button type="submit" disabled={busy}>
          Gửi đăng ký
        </Button>
      </div>
    </form>
  );
}

function Cards({
  vehicle,
  api,
  decider,
  resident,
  busy,
  run,
}: {
  vehicle: Vehicle;
  api: Api;
  decider: boolean;
  resident: boolean;
  busy: boolean;
  run: (label: string, work: () => Promise<unknown>) => Promise<boolean>;
}) {
  const [cardNo, setCardNo] = useState('');
  const cards = vehicle.cards ?? [];
  const live = cards.filter((c) => c.status === 'issued' || c.status === 'locked').at(-1);
  const patch = (card: Card, action: 'lock' | 'lost' | 'reissue', label: string) =>
    run(label, () =>
      api.client.PATCH('/cards/{id}', {
        params: { path: { id: card.id } },
        body: { action, ...(cardNo.trim() ? { new_card_no: cardNo.trim() } : {}) },
      }),
    );
  return (
    <div className="space-y-2">
      {cards.length === 0 && <p className="text-muted">Chưa có thẻ</p>}
      <ul className="space-y-1">
        {cards.map((c) => (
          <li key={c.id}>
            {c.card_no} <StatusBadge>{CARD_LABEL[c.status] ?? c.status}</StatusBadge>
          </li>
        ))}
      </ul>
      {resident && vehicle.status === 'active' && (
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() =>
            run('Đã gửi yêu cầu thẻ cho Hành chính', () =>
              api.client.POST('/cards', {
                body: { kind: 'vehicle_card', unit_id: vehicle.unit_id, vehicle_id: vehicle.id },
              }),
            )
          }
        >
          Yêu cầu thẻ
        </Button>
      )}
      {decider && vehicle.status === 'active' && (
        <div className="space-y-2">
          <TextField
            label="Số thẻ"
            value={cardNo}
            onChange={(e) => setCardNo(e.target.value)}
            hint="Dùng cho cấp mới, báo mất có cấp lại và cấp lại"
          />
          <div className="flex flex-wrap gap-2">
            {!live && (
              <Button
                disabled={busy || !cardNo.trim()}
                onClick={() =>
                  run('Đã cấp thẻ', () =>
                    api.client.POST('/cards', {
                      body: {
                        kind: 'vehicle_card',
                        vehicle_id: vehicle.id,
                        card_no: cardNo.trim(),
                      },
                    }),
                  )
                }
              >
                Cấp thẻ
              </Button>
            )}
            {live?.status === 'issued' && (
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => patch(live, 'lock', 'Đã khóa thẻ')}
              >
                Khóa
              </Button>
            )}
            {live && (
              <Button
                variant="danger"
                disabled={busy}
                onClick={() => patch(live, 'lost', 'Đã ghi thẻ mất')}
              >
                Báo mất
              </Button>
            )}
            {cards.some((c) => c.status === 'lost') && !live && (
              <Button
                variant="secondary"
                disabled={busy || !cardNo.trim()}
                onClick={() => {
                  const lost = [...cards].reverse().find((c) => c.status === 'lost');
                  if (lost) void patch(lost, 'reissue', 'Đã cấp lại thẻ');
                }}
              >
                Cấp lại
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Counts({ api }: { api: Api }) {
  const [unit, setUnit] = useState('');
  const [cutoff, setCutoff] = useState('');
  const [result, setResult] = useState<Record<string, number> | null>(null);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  return (
    <section aria-labelledby="cnt-h" className="space-y-3">
      <h2 id="cnt-h" className="text-2xl">
        Số xe theo loại tại ngày chốt
      </h2>
      <form
        className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
        onSubmit={async (e: FormEvent) => {
          e.preventDefault();
          setProblem(null);
          try {
            const { data } = await api.client.GET('/units/{id}/vehicle-counts', {
              params: { path: { id: unit.trim() }, query: cutoff ? { cutoff } : {} },
            });
            setResult(data?.counts ?? {});
          } catch (error) {
            setResult(null);
            setProblem(problemOf(error, 'GET'));
          }
        }}
      >
        <TextField label="Mã căn" value={unit} onChange={(e) => setUnit(e.target.value)} required />
        <TextField
          label="Ngày chốt (YYYY-MM-DD)"
          value={cutoff}
          onChange={(e) => setCutoff(e.target.value)}
        />
        <Button type="submit" variant="secondary" disabled={!unit.trim()}>
          Xem
        </Button>
      </form>
      <ProblemNotice problem={problem} />
      {result && (
        <p role="status">
          {Object.keys(result).length === 0
            ? 'Không có xe tại ngày này.'
            : Object.entries(result)
                .map(([k, n]) => `${TYPE_LABEL[k] ?? k}: ${n}`)
                .join(' · ')}
        </p>
      )}
    </section>
  );
}
