import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import type { components } from '../../../api/schema';
import { ProblemNotice, problemOf, type UiProblem } from '../../../app/problems';
import {
  Button,
  DataRegion,
  ImagePicker,
  LoadMore,
  SelectField,
  TextField,
  type DataState,
} from '../../../ui';
import { useSession } from '../../auth/session';
import { createSessionApi } from '../../auth/session-api';
import { uploadPhoto } from '../../tkt/upload';
import {
  GENDER_LABEL,
  REGISTRATION_LABEL,
  RELATION_LABEL,
  RequestSummary,
  StatusPill,
  type HouseholdRequest,
} from './shared';

type Input = components['schemas']['HouseholdMemberInput'];
const MAX_MEMBERS = 12;
const ID_CARD_AGE = 14;
const MAX_IMAGE = 5 * 1024 * 1024;

interface Draft {
  key: number;
  relation: Input['relation'];
  full_name: string;
  birth_date: string;
  gender: Input['gender'] | '';
  national_id: string;
  hometown: string;
  registration_type: Input['registration_type'];
  valid_from: string;
  valid_to: string;
  front: File | null;
  back: File | null;
}
type Errors = Partial<Record<keyof Draft | 'form', string>>;

const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });
let nextKey = 1;
const blank = (relation: Input['relation']): Draft => ({
  key: nextKey++,
  relation,
  full_name: '',
  birth_date: '',
  gender: '',
  national_id: '',
  hometown: '',
  registration_type: 'permanent',
  valid_from: today(),
  valid_to: '',
  front: null,
  back: null,
});

/** Whole years on `on` (both `yyyy-mm-dd`). */
function ageOn(birth: string, on: string): number {
  const [by = 0, bm = 0, bd = 0] = birth.split('-').map(Number);
  const [y = 0, m = 0, d = 0] = on.split('-').map(Number);
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}

/** Same rules as the API so most mistakes show before upload; the server stays the authority. */
export function validateDrafts(rows: Draft[]): Errors[] {
  const now = today();
  const seen = new Set<string>();
  return rows.map((r, i) => {
    const e: Errors = {};
    if (!r.full_name.trim()) e.full_name = 'Nhập họ tên.';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.birth_date) || r.birth_date > now)
      e.birth_date = 'Ngày sinh không hợp lệ.';
    if (!r.gender) e.gender = 'Chọn giới tính.';
    if (!/^\d{12}$/.test(r.national_id.trim())) e.national_id = 'Số định danh gồm đúng 12 chữ số.';
    else if (seen.has(r.national_id.trim())) e.national_id = 'Trùng số định danh với dòng khác.';
    seen.add(r.national_id.trim());
    if (!r.hometown.trim()) e.hometown = 'Nhập quê quán.';
    if (!r.valid_from) e.valid_from = 'Chọn ngày bắt đầu.';
    if (r.registration_type === 'temporary') {
      if (!r.valid_to) e.valid_to = 'Tạm trú cần ngày kết thúc.';
      else if (r.valid_to < r.valid_from) e.valid_to = 'Ngày kết thúc phải sau ngày bắt đầu.';
      else if (r.valid_to < now) e.valid_to = 'Ngày kết thúc đã qua.';
    }
    if (!e.birth_date && ageOn(r.birth_date, now) >= ID_CARD_AGE && (!r.front || !r.back))
      e.front = 'Từ 14 tuổi cần ảnh CCCD hai mặt.';
    if (r.relation === 'self' && rows.findIndex((x) => x.relation === 'self') !== i)
      e.relation = 'Chỉ một dòng là chủ hộ.';
    return e;
  });
}

export function HouseholdPage() {
  const { user } = useSession();
  return <Household key={user?.id} />;
}

function Household() {
  const api = useMemo(() => createSessionApi(() => window.location.assign('/login')), []);
  const [units, setUnits] = useState<{ unit_id: string; unit_code: string }[] | null>(null);
  const [items, setItems] = useState<HouseholdRequest[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [state, setState] = useState<DataState>({ kind: 'loading' });
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [message, setMessage] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const abort = new AbortController();
    setState({ kind: 'loading' });
    Promise.all([
      api.client.GET('/me/household-units', { signal: abort.signal }),
      api.client.GET('/household-requests', {
        params: { query: { limit: 25 } },
        signal: abort.signal,
      }),
    ])
      .then(([u, r]) => {
        if (abort.signal.aborted) return;
        setUnits(u.data?.items ?? []);
        setItems(r.data?.items ?? []);
        setNext(r.data?.next_cursor ?? null);
        setState(
          r.data?.items.length
            ? { kind: 'ready' }
            : { kind: 'empty', message: 'Chưa có hồ sơ khai báo nào.' },
        );
      })
      .catch((error: unknown) => {
        if (abort.signal.aborted) return;
        const p = problemOf(error, 'GET');
        setState({
          kind: 'error',
          message: p.message,
          requestId: p.requestId,
          onRetry: () => setRevision((n) => n + 1),
        });
      });
    return () => abort.abort();
  }, [api, revision]);

  const loadMore = async (cursor: string) => {
    try {
      const { data } = await api.client.GET('/household-requests', {
        params: { query: { limit: 25, cursor } },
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
        <h1 className="mt-2 text-4xl">Khai báo cư trú của hộ</h1>
        <p className="text-muted">
          Chủ hộ khai báo cả hộ; CSKH kiểm hồ sơ, BQL duyệt. Chỉ nhập dữ liệu tổng hợp trong bản
          thử.
        </p>
      </header>
      <ProblemNotice problem={problem} />
      {message && (
        <p role="status" className="rounded-control bg-accent-soft p-3 text-accent-strong">
          {message}
        </p>
      )}
      {units && units.length > 0 && (
        <DeclareForm
          api={api}
          units={units}
          onDone={(text) => {
            setMessage(text);
            setRevision((n) => n + 1);
          }}
        />
      )}
      {units && units.length === 0 && state.kind !== 'error' && (
        <p className="rounded-control border border-line bg-surface p-4 text-muted">
          Chỉ chủ hộ mới được khai báo. Bạn xem được trạng thái hồ sơ có tên mình bên dưới.
        </p>
      )}
      <section aria-labelledby="req-h" className="space-y-4">
        <h2 id="req-h" className="text-2xl">
          Hồ sơ đã gửi
        </h2>
        <DataRegion state={state}>
          <ul className="space-y-6">
            {items.map((r) => (
              <li
                key={r.id}
                className="space-y-3 rounded-control border border-line bg-surface p-4"
              >
                <div className="flex flex-wrap items-center gap-3">
                  <h3 className="text-xl">Hồ sơ #{r.id}</h3>
                  <StatusPill status={r.status} />
                </div>
                <RequestSummary request={r} />
              </li>
            ))}
          </ul>
          <LoadMore nextCursor={next} onLoad={(c) => void loadMore(c)} />
        </DataRegion>
      </section>
    </main>
  );
}

type Api = ReturnType<typeof createSessionApi>;

function DeclareForm({
  api,
  units,
  onDone,
}: {
  api: Api;
  units: { unit_id: string; unit_code: string }[];
  onDone: (message: string) => void;
}) {
  const [unitId, setUnitId] = useState(units[0]?.unit_id ?? '');
  const [rows, setRows] = useState<Draft[]>(() => [blank('self')]);
  const [errors, setErrors] = useState<Errors[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const key = useRef<string>(crypto.randomUUID());

  const patch = useCallback(
    (k: number, change: Partial<Draft>) =>
      setRows((cur) => cur.map((r) => (r.key === k ? { ...r, ...change } : r))),
    [],
  );

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const found = validateDrafts(rows);
    setErrors(found);
    if (found.some((x) => Object.keys(x).length > 0)) {
      setProblem({ message: 'Còn thông tin chưa hợp lệ. Xem các ô báo lỗi bên dưới.' });
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const members: Input[] = [];
      for (const r of rows) {
        const front = r.front ? await uploadPhoto(api, r.front, 'identity_document') : null;
        const back = r.back ? await uploadPhoto(api, r.back, 'identity_document') : null;
        members.push({
          relation: r.relation,
          full_name: r.full_name.trim(),
          birth_date: r.birth_date,
          gender: r.gender as Input['gender'],
          national_id: r.national_id.trim(),
          hometown: r.hometown.trim(),
          registration_type: r.registration_type,
          valid_from: r.valid_from,
          valid_to: r.registration_type === 'temporary' ? r.valid_to : null,
          id_front_file_id: front,
          id_back_file_id: back,
        });
      }
      await api.client.POST('/household-requests', {
        body: { unit_id: unitId, members },
        headers: { 'Idempotency-Key': key.current },
      });
      key.current = crypto.randomUUID();
      setRows([blank('self')]);
      setErrors([]);
      onDone('Đã gửi hồ sơ. CSKH sẽ kiểm tra, sau đó BQL duyệt.');
    } catch (error) {
      setProblem(problemOf(error, 'POST'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="form-h" className="space-y-4">
      <h2 id="form-h" className="text-2xl">
        Khai báo mới
      </h2>
      <form noValidate onSubmit={(e) => void submit(e)} className="space-y-6">
        <ProblemNotice problem={problem} />
        {units.length > 1 ? (
          <SelectField
            label="Căn"
            value={unitId}
            onChange={(e) => setUnitId(e.target.value)}
            disabled={busy}
          >
            {units.map((u) => (
              <option key={u.unit_id} value={u.unit_id}>
                {u.unit_code}
              </option>
            ))}
          </SelectField>
        ) : (
          <p>Căn {units[0]?.unit_code}</p>
        )}
        {rows.map((r, i) => {
          const err = errors[i] ?? {};
          return (
            <fieldset
              key={r.key}
              disabled={busy}
              className="space-y-4 rounded-control border border-line bg-surface p-4"
            >
              <legend className="px-2 text-lg font-semibold">
                Thành viên {i + 1}
                {r.relation === 'self' ? ' (chủ hộ)' : ''}
              </legend>
              <div className="grid gap-4 sm:grid-cols-2">
                <SelectField
                  label="Quan hệ với chủ hộ"
                  value={r.relation}
                  error={err.relation}
                  onChange={(e) => patch(r.key, { relation: e.target.value as Draft['relation'] })}
                >
                  {Object.entries(RELATION_LABEL).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </SelectField>
                <TextField
                  label="Họ tên"
                  value={r.full_name}
                  maxLength={200}
                  error={err.full_name}
                  onChange={(e) => patch(r.key, { full_name: e.target.value })}
                />
                <TextField
                  label="Ngày sinh"
                  type="date"
                  value={r.birth_date}
                  error={err.birth_date}
                  onChange={(e) => patch(r.key, { birth_date: e.target.value })}
                />
                <SelectField
                  label="Giới tính"
                  value={r.gender}
                  error={err.gender}
                  onChange={(e) => patch(r.key, { gender: e.target.value as Draft['gender'] })}
                >
                  <option value="">Chọn…</option>
                  {Object.entries(GENDER_LABEL).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </SelectField>
                <TextField
                  label="Số định danh (12 chữ số)"
                  inputMode="numeric"
                  maxLength={12}
                  value={r.national_id}
                  error={err.national_id}
                  onChange={(e) => patch(r.key, { national_id: e.target.value })}
                />
                <TextField
                  label="Quê quán"
                  value={r.hometown}
                  maxLength={200}
                  error={err.hometown}
                  onChange={(e) => patch(r.key, { hometown: e.target.value })}
                />
                <SelectField
                  label="Hình thức cư trú"
                  value={r.registration_type}
                  onChange={(e) =>
                    patch(r.key, {
                      registration_type: e.target.value as Draft['registration_type'],
                    })
                  }
                >
                  {Object.entries(REGISTRATION_LABEL).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </SelectField>
                <TextField
                  label="Từ ngày"
                  type="date"
                  value={r.valid_from}
                  error={err.valid_from}
                  onChange={(e) => patch(r.key, { valid_from: e.target.value })}
                />
                {r.registration_type === 'temporary' && (
                  <TextField
                    label="Đến hết ngày"
                    type="date"
                    value={r.valid_to}
                    error={err.valid_to}
                    onChange={(e) => patch(r.key, { valid_to: e.target.value })}
                  />
                )}
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <ImagePicker
                  label="Ảnh CCCD mặt trước"
                  maxBytes={MAX_IMAGE}
                  disabled={busy}
                  onChange={(f) => patch(r.key, { front: f })}
                />
                <ImagePicker
                  label="Ảnh CCCD mặt sau"
                  maxBytes={MAX_IMAGE}
                  disabled={busy}
                  onChange={(f) => patch(r.key, { back: f })}
                />
              </div>
              {err.front && (
                <p role="alert" className="font-medium text-danger-text">
                  {err.front}
                </p>
              )}
              {i > 0 && (
                <Button
                  variant="secondary"
                  onClick={() => setRows((cur) => cur.filter((x) => x.key !== r.key))}
                >
                  Bỏ thành viên này
                </Button>
              )}
            </fieldset>
          );
        })}
        <div className="flex flex-wrap gap-3">
          <Button
            variant="secondary"
            disabled={busy || rows.length >= MAX_MEMBERS}
            onClick={() => setRows((cur) => [...cur, blank('spouse')])}
          >
            Thêm thành viên
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? 'Đang gửi…' : 'Gửi hồ sơ'}
          </Button>
        </div>
      </form>
    </section>
  );
}
