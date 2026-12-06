import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import type { components } from '../../api/schema';
import { ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import { Button, DataRegion, SelectField, StatusBadge, SuggestField, TextField } from '../../ui';
import { useSession } from '../auth/session';
import { createSessionApi } from '../auth/session-api';
import { useUnits } from '../pay/pay-common';

type Parcel = components['schemas']['ParcelDto'];
const STAFF = ['GUARD', 'ADMIN_CSKH'];
/** What the guard usually receives: tap one, or type something else. */
const PARCEL_KINDS = [
  'Gói hàng nhỏ',
  'Thùng hàng',
  'Thư, giấy tờ',
  'Đồ ăn, thức uống',
  'Hàng cồng kềnh',
];

/**
 * G8: parcels at the lobby. Guard and Hành chính record and hand over; BQL reads; a resident sees the parcels of their
 * unit with the pickup code to give the guard.
 */
export function ParcelsPage() {
  const { user } = useSession();
  const api = useMemo(() => createSessionApi(() => window.location.assign('/login')), []);
  const roles = user?.roles.map((r) => r.role_code) ?? [];
  const resident = roles.includes('RESIDENT');
  const handles = roles.some((r) => STAFF.includes(r));
  const buildingId =
    user?.roles.find((r) => STAFF.includes(r.role_code) && r.building_id)?.building_id ?? '';
  const [items, setItems] = useState<Parcel[]>();
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision((n) => n + 1), []);

  useEffect(() => {
    const abort = new AbortController();
    api.client
      .GET('/parcels', { params: { query: { limit: 50 } }, signal: abort.signal })
      .then(({ data }) => {
        if (!abort.signal.aborted) setItems(data?.items ?? []);
      })
      .catch((e: unknown) => {
        if (!abort.signal.aborted) setProblem(problemOf(e, 'GET'));
      });
    return () => abort.abort();
  }, [api, revision]);

  if (!resident && !handles && !roles.includes('BQL_HEAD')) {
    return (
      <main className="p-6">
        <h1 className="text-4xl">Không có quyền xem bưu phẩm</h1>
      </main>
    );
  }
  return (
    <main className="space-y-6 p-6">
      <h1 className="text-4xl">Bưu phẩm tại sảnh</h1>
      <ProblemNotice problem={problem} />
      {handles && <RecordForm api={api} buildingId={buildingId} onDone={reload} />}
      {!items ? (
        <DataRegion state={{ kind: 'loading' }} />
      ) : items.length === 0 ? (
        <p className="text-muted">Chưa có bưu phẩm.</p>
      ) : (
        <ul className="divide-y divide-line rounded-control border border-line">
          {items.map((p) => (
            <ParcelRow key={p.id} api={api} parcel={p} canDeliver={handles} onDone={reload} />
          ))}
        </ul>
      )}
    </main>
  );
}

function RecordForm({
  api,
  buildingId,
  onDone,
}: {
  api: ReturnType<typeof createSessionApi>;
  buildingId: string;
  onDone: () => void;
}) {
  const { units } = useUnits(api, buildingId);
  const [unit, setUnit] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<UiProblem | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || !unit || text.trim().length < 2) return;
    setBusy(true);
    setProblem(null);
    try {
      await api.client.POST('/parcels', { body: { unit_id: unit, description: text.trim() } });
      setText('');
      onDone();
    } catch (error) {
      setProblem(problemOf(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="grid max-w-xl gap-3" aria-label="Ghi nhận bưu phẩm">
      <h2 className="text-xl font-semibold">Ghi nhận bưu phẩm mới</h2>
      <SelectField label="Căn" value={unit} onChange={(e) => setUnit(e.target.value)}>
        <option value="">Chọn căn</option>
        {units.map((u) => (
          <option key={u.id} value={u.id}>
            {u.label}
          </option>
        ))}
      </SelectField>
      <SuggestField
        label="Hàng gì"
        value={text}
        onValueChange={setText}
        suggestions={PARCEL_KINDS}
        suggestionsLabel="Chọn nhanh"
        hint="Không ghi tên người gửi."
      />
      <ProblemNotice problem={problem} />
      <div>
        <Button type="submit" disabled={busy || !unit}>
          Ghi nhận và báo cư dân
        </Button>
      </div>
    </form>
  );
}

function ParcelRow({
  api,
  parcel,
  canDeliver,
  onDone,
}: {
  api: ReturnType<typeof createSessionApi>;
  parcel: Parcel;
  canDeliver: boolean;
  onDone: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<UiProblem | null>(null);

  async function hand(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      await api.client.POST('/parcels/{id}/deliver', {
        params: { path: { id: parcel.id } },
        body: { pickup_code: code.trim(), receiver_name: name.trim() },
      });
      setOpen(false);
      onDone();
    } catch (error) {
      setProblem(problemOf(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <li className="space-y-2 p-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-medium">
            {parcel.unit_label ? `Căn ${parcel.unit_label}: ` : ''}
            {parcel.description}
          </p>
          <p className="text-sm text-muted">
            Đến lúc {new Date(parcel.received_at).toLocaleString('vi-VN')}
            {parcel.receiver_name ? ` · người nhận ${parcel.receiver_name}` : ''}
          </p>
          {parcel.pickup_code && (
            <p className="text-lg font-semibold">Mã nhận: {parcel.pickup_code}</p>
          )}
        </div>
        <div className="flex items-center gap-3">
          <StatusBadge>{parcel.status === 'waiting' ? 'Chờ nhận' : 'Đã giao'}</StatusBadge>
          {canDeliver && parcel.status === 'waiting' && (
            <Button variant="secondary" aria-expanded={open} onClick={() => setOpen(!open)}>
              Giao bưu phẩm
            </Button>
          )}
        </div>
      </div>
      {open && (
        <form onSubmit={hand} className="grid max-w-md gap-3">
          <TextField
            label="Mã nhận (cư dân đọc)"
            inputMode="numeric"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
          <TextField
            label="Tên người đến nhận"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <ProblemNotice problem={problem} />
          <div>
            <Button type="submit" disabled={busy}>
              Xác nhận đã giao
            </Button>
          </div>
        </form>
      )}
    </li>
  );
}
