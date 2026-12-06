import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import type { components } from '../../api/schema';
import { ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import { Button, ImagePicker, SelectField, StatusBadge, TextArea, TextField } from '../../ui';
import { useSession } from '../auth/session';
import { createSessionApi } from '../auth/session-api';

type Period = components['schemas']['BillingPeriodDto'];
type Meter = components['schemas']['MeterDto'];
type Reading = components['schemas']['MeterReadingDto'];
type Replacement = components['schemas']['MeterReplacementDto'];
type Api = ReturnType<typeof createSessionApi>;

const ENTRY_ROLES = ['TECH', 'ACCOUNTANT', 'TREASURER'];
// QA-01/QA-07: only call what the role is granted (a refused call also writes authz.denied). The API decides.
const PERIOD_ROLES = [...ENTRY_ROLES, 'BQL_HEAD', 'ADMIN_CSKH'];
const REPLACEMENT_ROLES = [...ENTRY_ROLES, 'BQL_HEAD'];
const MAX_PHOTO = 5 * 1024 * 1024;
const STATE_LABEL: Record<string, string> = {
  open: 'Đang nhập',
  lock_requested: 'Chờ duyệt khóa',
  locked: 'Đã khóa',
};
const READING_LABEL: Record<string, string> = {
  recorded: 'Đã ghi',
  verified: 'Đã kiểm',
  missing: 'Thiếu chỉ số',
  locked: 'Đã khóa',
  rejected: 'Từ chối',
};
const REPLACEMENT_LABEL: Record<string, string> = {
  pending: 'Chờ duyệt',
  approved: 'Đã duyệt',
  rejected: 'Từ chối',
  cancelled: 'Đã hủy',
};
const meterName = (kind: string, serial: string | null, id: string) =>
  `${kind === 'master' ? 'Tổng' : 'Căn'} · ${serial ?? id}`;
const m3 = (v: number | null) => (v === null ? '—' : (v / 1000).toLocaleString('vi-VN'));

/** Follows `next_cursor`: the project has more meters (and readings) than one API page. */
async function allPages<T>(
  load: (cursor?: string) => Promise<{ data?: { items: T[]; next_cursor: string | null } }>,
): Promise<T[]> {
  const items: T[] = [];
  let cursor: string | undefined;
  do {
    const { data } = await load(cursor);
    items.push(...(data?.items ?? []));
    cursor = data?.next_cursor ?? undefined;
  } while (cursor);
  return items;
}

/** UF-Y3 (KY-05), UF-B4, UF-B8, UF-Q2 (QT-03). The API stays the authority; roles only pick what to show. */
export function MeterPage() {
  const { user } = useSession();
  const roles = useMemo(() => user?.roles.map((r) => r.role_code) ?? [], [user]);
  const staff = roles.some((r) =>
    ['TECH', 'ACCOUNTANT', 'TREASURER', 'BQL_HEAD', 'SYSADMIN', 'ADMIN_CSKH'].includes(r),
  );
  if (!staff) {
    return (
      <main className="p-6">
        <h1 className="text-4xl">Không có quyền xem chỉ số nước</h1>
        <Link
          to="/"
          className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
        >
          Về trang chủ
        </Link>
      </main>
    );
  }
  return <Meters key={user?.id} roles={roles} />;
}

function Meters({ roles }: { roles: string[] }) {
  const api = useMemo(() => createSessionApi(() => window.location.assign('/login')), []);
  const [periods, setPeriods] = useState<Period[]>([]);
  const [periodId, setPeriodId] = useState('');
  const [meters, setMeters] = useState<Meter[]>([]);
  const [readings, setReadings] = useState<Reading[]>([]);
  const [replacements, setReplacements] = useState<Replacement[]>([]);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const period = periods.find((p) => p.id === periodId);
  const can = (...wanted: string[]) => roles.some((r) => wanted.includes(r));
  const reload = () => setRevision((n) => n + 1);

  const run = useCallback(async (label: string, work: () => Promise<unknown>) => {
    setBusy(true);
    setProblem(null);
    setMessage('');
    try {
      await work();
      setMessage(label);
      reload();
    } catch (error) {
      setProblem(problemOf(error, 'POST'));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    const abort = new AbortController();
    const signal = abort.signal;
    (async () => {
      try {
        const [p, m, rp] = await Promise.all([
          can(...PERIOD_ROLES)
            ? api.client.GET('/billing-periods', { signal })
            : Promise.resolve({ data: undefined }),
          can(...ENTRY_ROLES)
            ? allPages<Meter>((cursor) =>
                api.client.GET('/meters', { params: { query: { limit: 100, cursor } }, signal }),
              )
            : Promise.resolve<Meter[]>([]),
          can(...REPLACEMENT_ROLES)
            ? api.client.GET('/meter-replacements', { signal }).catch(() => ({ data: undefined }))
            : Promise.resolve({ data: undefined }),
        ]);
        if (signal.aborted) return;
        setPeriods(p.data?.items ?? []);
        setPeriodId((cur) => cur || p.data?.items[0]?.id || '');
        setMeters(m);
        setReplacements(rp.data?.items ?? []);
      } catch (error) {
        if (!signal.aborted) setProblem(problemOf(error, 'GET'));
      }
    })();
    return () => abort.abort();
  }, [api, revision]);

  useEffect(() => {
    if (!periodId || !can(...ENTRY_ROLES)) return;
    const abort = new AbortController();
    allPages<Reading>((cursor) =>
      api.client.GET('/meter-readings', {
        params: { query: { period_id: periodId, limit: 100, cursor } },
        signal: abort.signal,
      }),
    )
      .then((items) => !abort.signal.aborted && setReadings(items))
      .catch((error: unknown) => {
        if (!abort.signal.aborted) setProblem(problemOf(error, 'GET'));
      });
    return () => abort.abort();
  }, [api, periodId, revision]);

  const meterLabel = (id: string) => {
    const m = meters.find((x) => x.id === id);
    return m ? meterName(m.kind, m.serial_no, m.id) : `#${id}`;
  };

  return (
    <main className="mx-auto max-w-4xl space-y-8 p-4 lg:p-8">
      <header>
        <Link
          to="/"
          className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
        >
          Về trang chủ
        </Link>
        <h1 className="mt-2 text-4xl">Chỉ số nước</h1>
      </header>
      <ProblemNotice problem={problem} />
      {message && (
        <p role="status" className="rounded-control bg-accent-soft p-3 text-accent-strong">
          {message}
        </p>
      )}
      <section aria-labelledby="period-h" className="space-y-3">
        <h2 id="period-h" className="text-2xl">
          Kỳ
        </h2>
        {can(...PERIOD_ROLES) ? (
          <SelectField
            label="Kỳ thanh toán"
            value={periodId}
            onChange={(e) => setPeriodId(e.target.value)}
          >
            {periods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} (chốt {p.cutoff_date})
              </option>
            ))}
          </SelectField>
        ) : (
          <p className="text-muted">
            Vai trò của bạn không có quyền xem danh sách kỳ, chỉ số và hồ sơ thay đồng hồ.
            {can('SYSADMIN') && ' Bạn vẫn mở được kỳ mới.'}
          </p>
        )}
        {period && (
          <p>
            Trạng thái chỉ số: <StatusBadge>{STATE_LABEL[period.readings_state] ?? ''}</StatusBadge>
          </p>
        )}
        <div className="flex flex-wrap gap-3">
          {period?.readings_state === 'open' && can('TECH', 'ACCOUNTANT', 'TREASURER') && (
            <Button
              disabled={busy}
              onClick={() =>
                run('Đã gửi đề nghị khóa chỉ số', () =>
                  api.client.POST('/billing-periods/{id}/lock-readings', {
                    params: { path: { id: period.id } },
                  }),
                )
              }
            >
              Đề nghị khóa chỉ số
            </Button>
          )}
          {period?.readings_state === 'lock_requested' && can('BQL_HEAD') && (
            <Button
              disabled={busy}
              onClick={() =>
                run('Đã duyệt khóa chỉ số', () =>
                  api.client.POST('/billing-periods/{id}/lock-readings/approve', {
                    params: { path: { id: period.id } },
                  }),
                )
              }
            >
              Duyệt khóa chỉ số
            </Button>
          )}
        </div>
        {can('SYSADMIN') && <OpenPeriod api={api} busy={busy} run={run} />}
      </section>

      {can(...ENTRY_ROLES) && period && period.readings_state !== 'locked' && (
        <ReadingForm api={api} meters={meters} period={period} busy={busy} run={run} />
      )}

      {can(...ENTRY_ROLES) ? (
        <section aria-labelledby="readings-h" className="space-y-3">
          <h2 id="readings-h" className="text-2xl">
            Chỉ số đã ghi
          </h2>
          {readings.length === 0 ? (
            <p className="text-muted">Chưa có chỉ số trong kỳ này.</p>
          ) : (
            <ul className="divide-y divide-line rounded-control border border-line">
              {readings.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
                  <div>
                    <p className="font-medium">{meterLabel(r.meter_id)}</p>
                    <p className="text-sm text-muted">
                      {r.measured_on} · số đọc {m3(r.value_m3_x1000)} m³ · tiêu thụ{' '}
                      {m3(r.consumption_m3_x1000)} m³
                      {r.reading_kind === 'mid_period' ? ' · giữa kỳ' : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <StatusBadge>{READING_LABEL[r.status] ?? r.status}</StatusBadge>
                    {r.status === 'recorded' && can('TECH') && (
                      <Button
                        variant="secondary"
                        disabled={busy}
                        onClick={() =>
                          run('Đã kiểm lần hai', () =>
                            api.client.POST('/meter-readings/{id}/verify', {
                              params: { path: { id: r.id } },
                            }),
                          )
                        }
                      >
                        Kiểm lần hai
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : (
        can(...PERIOD_ROLES) && (
          <p className="text-muted">Vai trò của bạn không có quyền xem danh sách chỉ số.</p>
        )
      )}

      {can(...REPLACEMENT_ROLES) && (
        <Replacements
          api={api}
          meters={meters}
          period={period}
          rows={replacements}
          can={can}
          busy={busy}
          run={run}
        />
      )}
    </main>
  );
}

type Run = (label: string, work: () => Promise<unknown>) => Promise<void>;

function OpenPeriod({ api, busy, run }: { api: Api; busy: boolean; run: Run }) {
  const [code, setCode] = useState('');
  const key = useRef(crypto.randomUUID());
  function submit(e: FormEvent) {
    e.preventDefault();
    void run('Đã mở kỳ mới', async () => {
      await api.client.POST('/billing-periods', {
        body: { code },
        headers: { 'Idempotency-Key': key.current },
      });
      key.current = crypto.randomUUID();
      setCode('');
    });
  }
  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
      <TextField
        label="Mở kỳ mới (YYYY-MM)"
        value={code}
        onChange={(e) => setCode(e.target.value)}
        pattern="\d{4}-(0[1-9]|1[0-2])"
        required
      />
      <Button type="submit" disabled={busy || !code}>
        Mở kỳ
      </Button>
    </form>
  );
}

function ReadingForm({
  api,
  meters,
  period,
  busy,
  run,
}: {
  api: Api;
  meters: Meter[];
  period: Period;
  busy: boolean;
  run: Run;
}) {
  const [meterId, setMeterId] = useState('');
  const [value, setValue] = useState('');
  const [on, setOn] = useState(period.cutoff_date);
  const [kind, setKind] = useState<'period_close' | 'mid_period'>('period_close');
  const [photo, setPhoto] = useState<File | null>(null);
  const [missingPhoto, setMissingPhoto] = useState(false);
  // The picker keeps its own preview: remount it after a save so the old photo is not left on screen.
  const [picker, setPicker] = useState(0);
  const key = useRef(crypto.randomUUID());
  useEffect(() => setOn(period.cutoff_date), [period.cutoff_date]);
  const chosen = meters.find((m) => m.id === meterId);

  // FR-OCR-01/02: OCR only suggests. The number is sent as `ocr` only while it is unchanged and the person
  // has ticked that they checked it; anything typed or edited is a manual entry.
  const [ocrOn, setOcrOn] = useState(false);
  const [suggestion, setSuggestion] = useState<number | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [ocrNote, setOcrNote] = useState('');
  const photoTurn = useRef(0);
  const typed = useRef(value);
  typed.current = value;
  const fromOcr = suggestion !== null && Number(value.replace(',', '.')) === suggestion;

  // `undefined` = no answer (offline, server error): not the same as switched off.
  const ocrEnabled = useCallback(
    () =>
      api.client
        .GET('/meter-readings/ocr-status')
        .then(({ data }) => data?.enabled)
        .catch(() => undefined),
    [api],
  );
  useEffect(() => {
    void ocrEnabled().then((enabled) => setOcrOn(enabled === true));
  }, [ocrEnabled]);

  function dropSuggestion() {
    photoTurn.current += 1;
    setSuggestion(null);
    setConfirmed(false);
    setOcrNote('');
  }

  async function choosePhoto(file: File | null) {
    setPhoto(file);
    setMissingPhoto(false);
    // A suggestion belongs to its photo.
    if (fromOcr) {
      setValue('');
      typed.current = '';
    }
    dropSuggestion();
    if (!file || !ocrOn) return;
    const turn = photoTurn.current;
    setOcrNote('Đang đọc số từ ảnh trên thiết bị…');
    let note: string;
    try {
      const { readMeterPhoto } = await import('./ocr/engine');
      const found = await readMeterPhoto(file);
      if (turn !== photoTurn.current) return;
      if (!found) {
        note = 'Không đọc được số từ ảnh. Vui lòng nhập tay.';
      } else if (typed.current !== '') {
        note = `Đọc từ ảnh: ${Number(found.digits)} m³. Ô số đọc đã có giá trị nên không ghi đè.`;
      } else {
        setValue(String(Number(found.digits)));
        setSuggestion(Number(found.digits));
        note = 'Gợi ý — kiểm tra lại. Chỉ đọc phần m³ nguyên, không đọc số đỏ.';
      }
    } catch {
      if (turn !== photoTurn.current) return;
      note = 'Không đọc được số từ ảnh trên thiết bị này. Vui lòng nhập tay.';
    }
    setOcrNote(note);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!photo) {
      setMissingPhoto(true);
      return;
    }
    const number = Number(value.replace(',', '.'));
    if (!chosen || !Number.isFinite(number) || number < 0) return;
    if (fromOcr && !confirmed) return;
    const source = fromOcr ? 'ocr' : 'manual';
    void run('Đã lưu chỉ số', async () => {
      const form = new FormData();
      form.set('file', photo);
      form.set('purpose', 'meter_photo');
      form.set('building_id', chosen.building_id);
      const { data: file } = await api.client.POST('/files', {
        body: form as unknown as { file: string; purpose: string },
        bodySerializer: (b) => b as unknown as FormData,
      });
      if (!file) throw new Error('upload failed');
      const saving = api.client.POST('/meter-readings', {
        body: {
          source,
          meter_id: chosen.id,
          period_id: period.id,
          value_m3_x1000: Math.round(number * 1000),
          photo_file_id: file.id,
          reading_kind: kind,
          measured_on: on,
        },
        headers: { 'Idempotency-Key': key.current },
      });
      try {
        await saving;
      } catch (error) {
        // Switched off while the form was open (kill switch): back to typing the number.
        if (source === 'ocr' && (await ocrEnabled()) === false) {
          setOcrOn(false);
          setValue('');
          dropSuggestion();
        }
        throw error;
      }
      key.current = crypto.randomUUID();
      setValue('');
      setPhoto(null);
      setPicker((n) => n + 1);
      dropSuggestion();
    });
  }

  return (
    <section aria-labelledby="entry-h">
      <h2 id="entry-h" className="text-2xl">
        Nhập chỉ số
      </h2>
      <form onSubmit={submit} className="mt-3 space-y-4">
        <SelectField
          label="Đồng hồ"
          value={meterId}
          onChange={(e) => {
            setMeterId(e.target.value);
            // The confirmation was given for the meter chosen then.
            setConfirmed(false);
          }}
          required
        >
          <option value="">Chọn đồng hồ</option>
          {meters.map((m) => (
            <option key={m.id} value={m.id}>
              {m.kind === 'master' ? 'Tổng' : 'Căn'} · {m.serial_no ?? m.id}
            </option>
          ))}
        </SelectField>
        <ImagePicker
          key={picker}
          label={ocrOn ? 'Chụp/Tải ảnh đồng hồ (bắt buộc)' : 'Ảnh đồng hồ (bắt buộc)'}
          maxBytes={MAX_PHOTO}
          onChange={(f) => void choosePhoto(f)}
          disabled={busy}
        />
        {missingPhoto && (
          <p role="alert" className="text-danger-text">
            Vui lòng bổ sung ảnh trước khi gửi.
          </p>
        )}
        {ocrNote && (
          <p role="status" className="rounded-control bg-warning-soft p-3 text-warning-text">
            {ocrNote}
          </p>
        )}
        <TextField
          label="Số đọc (m³)"
          inputMode="decimal"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setConfirmed(false);
          }}
          required
        />
        {fromOcr && (
          <label className="flex items-center gap-3">
            <input
              type="checkbox"
              className="size-5"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
              required
            />
            Tôi đã đối chiếu số này với ảnh
          </label>
        )}
        <TextField
          label="Ngày đo"
          type="date"
          value={on}
          min={period.period_start}
          max={period.cutoff_date}
          onChange={(e) => setOn(e.target.value)}
          required
        />
        <SelectField
          label="Loại điểm đọc"
          value={kind}
          onChange={(e) => setKind(e.target.value as typeof kind)}
        >
          <option value="period_close">Chốt kỳ</option>
          <option value="mid_period">Giữa kỳ (chuyển nhà)</option>
        </SelectField>
        <Button type="submit" disabled={busy}>
          Lưu chỉ số
        </Button>
      </form>
    </section>
  );
}

function Replacements({
  api,
  meters,
  period,
  rows,
  can,
  busy,
  run,
}: {
  api: Api;
  meters: Meter[];
  period?: Period;
  rows: Replacement[];
  can: (...r: string[]) => boolean;
  busy: boolean;
  run: Run;
}) {
  const [meterId, setMeterId] = useState('');
  const [oldFinal, setOldFinal] = useState('');
  const [newInitial, setNewInitial] = useState('0');
  const [reason, setReason] = useState('');
  const key = useRef(crypto.randomUUID());
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!period) return;
    void run('Đã gửi đề nghị thay đồng hồ', async () => {
      await api.client.POST('/meter-replacements', {
        body: {
          meter_id: meterId,
          period_id: period.id,
          old_final_value_x1000: Math.round(Number(oldFinal.replace(',', '.')) * 1000),
          new_initial_value_x1000: Math.round(Number(newInitial.replace(',', '.')) * 1000),
          reason,
        },
        headers: { 'Idempotency-Key': key.current },
      });
      key.current = crypto.randomUUID();
      setReason('');
    });
  }
  return (
    <section aria-labelledby="repl-h" className="space-y-3">
      <h2 id="repl-h" className="text-2xl">
        Thay / quay vòng đồng hồ
      </h2>
      {rows.length === 0 && <p className="text-muted">Chưa có hồ sơ thay đồng hồ.</p>}
      <ul className="divide-y divide-line rounded-control border border-line empty:hidden">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
            <div>
              <p className="font-medium">
                {meterName(r.meter_kind, r.meter_serial_no, r.meter_id)}
              </p>
              <p className="text-sm text-muted">
                Số cuối cũ {m3(r.old_final_value_x1000)} m³ · số đầu mới{' '}
                {m3(r.new_initial_value_x1000)} m³ · {r.reason}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <StatusBadge>{REPLACEMENT_LABEL[r.status] ?? r.status}</StatusBadge>
              {r.status === 'pending' && can('BQL_HEAD') && (
                <Button
                  disabled={busy}
                  onClick={() =>
                    run('Đã duyệt thay đồng hồ', () =>
                      api.client.POST('/meter-replacements/{id}/approve', {
                        params: { path: { id: r.id } },
                      }),
                    )
                  }
                >
                  Duyệt
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {can(...ENTRY_ROLES) && period && period.readings_state !== 'locked' && (
        <form onSubmit={submit} className="space-y-3">
          <SelectField
            label="Đồng hồ thay"
            value={meterId}
            onChange={(e) => setMeterId(e.target.value)}
            required
          >
            <option value="">Chọn đồng hồ</option>
            {meters.map((m) => (
              <option key={m.id} value={m.id}>
                {m.kind === 'master' ? 'Tổng' : 'Căn'} · {m.serial_no ?? m.id}
              </option>
            ))}
          </SelectField>
          <TextField
            label="Số cuối đồng hồ cũ (m³)"
            inputMode="decimal"
            value={oldFinal}
            onChange={(e) => setOldFinal(e.target.value)}
            required
          />
          <TextField
            label="Số đầu đồng hồ mới (m³)"
            inputMode="decimal"
            value={newInitial}
            onChange={(e) => setNewInitial(e.target.value)}
            required
          />
          <TextArea
            label="Lý do (không ghi dữ liệu cá nhân)"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            required
          />
          <Button type="submit" disabled={busy || !meterId}>
            Gửi đề nghị thay
          </Button>
        </form>
      )}
    </section>
  );
}
