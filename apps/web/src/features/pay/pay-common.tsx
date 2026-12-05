import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import type { components } from '../../api/schema';
import { ApiProblem, ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import { SelectField } from '../../ui';
import { useSession } from '../auth/session';
import { createSessionApi } from '../auth/session-api';

type S = components['schemas'];
export type Api = ReturnType<typeof createSessionApi>;
export type Payment = S['PaymentDto'];
export type Method = Payment['method'];

export const METHOD: Record<Method, string> = {
  cash: 'Tiền mặt',
  bank_transfer: 'Chuyển khoản',
  bank_qr: 'QR ngân hàng',
};
export const methodLabel = (m: string) => METHOD[m as Method] ?? m;

/** Only a refused role takes a fallback list; every other failure is shown to the user. */
const forbidden = (error: unknown) => error instanceof ApiProblem && error.status === 403;

export function useApi(): Api {
  return useMemo(() => createSessionApi(() => window.location.assign('/login')), []);
}

/** Whole đồng; dots or spaces as thousands separators are accepted. `signed` allows a leading minus. */
export function parseVnd(text: string, signed = false): number | null {
  const raw = text.replace(/[.\s]/g, '');
  if (!(signed ? /^-?\d+$/ : /^\d+$/).test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n !== 0 ? n : null;
}

/** Today in Vietnam as yyyy-mm-dd (the server rejects a receipt date in the future). */
export const todayVn = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());

/** A business date (yyyy-mm-dd) shown as dd/mm/yyyy, without any timezone conversion. */
export const day = (iso: string) => iso.split('-').reverse().join('/');

/**
 * Same payload ⇒ same Idempotency-Key, so a retry after an unknown outcome cannot write twice;
 * a changed payload gets a new key. Call `done()` once the server confirmed the write.
 */
export function useIdemKey() {
  const last = useRef<{ body: string; key: string } | null>(null);
  return useMemo(
    () => ({
      for(body: unknown): string {
        const text = JSON.stringify(body);
        if (last.current?.body !== text) last.current = { body: text, key: crypto.randomUUID() };
        return last.current.key;
      },
      done() {
        last.current = null;
      },
    }),
    [],
  );
}

/** One write at a time, with the shared problem and status notices. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [message, setMessage] = useState('');
  const running = useRef(false);
  async function run(work: () => Promise<string | void>) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setProblem(null);
    setMessage('');
    try {
      setMessage((await work()) || '');
    } catch (error) {
      setProblem(problemOf(error));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  return { busy, problem, message, run, setProblem };
}

/**
 * Upload first (api-contract: files before the business call). The id is remembered per file and
 * building, so a retried request carries the same body and therefore the same key.
 */
export function useUpload(api: Api) {
  const cache = useRef<{ file: File; building: string; id: string } | null>(null);
  return useMemo(
    () => ({
      async upload(file: File, purpose: 'evidence', buildingId: string | null): Promise<string> {
        const building = buildingId ?? '';
        if (cache.current?.file === file && cache.current.building === building)
          return cache.current.id;
        const form = new FormData();
        form.set('file', file);
        form.set('purpose', purpose);
        if (buildingId) form.set('building_id', buildingId);
        const { data } = await api.client.POST('/files', {
          body: form as unknown as { file: string; purpose: string },
          bodySerializer: (b) => b as unknown as FormData,
        });
        if (!data) throw new Error('upload failed');
        cache.current = { file, building, id: data.id };
        return data.id;
      },
      done() {
        cache.current = null;
      },
    }),
    [api],
  );
}

export const EVIDENCE_ACCEPT = 'image/jpeg,image/png,image/webp,application/pdf';
export const EVIDENCE_HINT = 'JPG, PNG, WebP hoặc PDF, tối đa 10 MB. Dùng dữ liệu tổng hợp.';

export interface Option {
  id: string;
  label: string;
}

/**
 * Buildings in the caller's scope. A role without `unit.read` (treasurer) gets 403 from
 * /buildings, so the ids of the role assignments are listed instead. A project-wide assignment
 * has none: the debt aging by tower (report.read) then names the buildings that have open debt.
 * An empty list means the role cannot name any building.
 */
export function useBuildings(api: Api) {
  const { user } = useSession();
  const [items, setItems] = useState<Option[]>();
  const fallback = useMemo(
    () =>
      [...new Set(user?.roles.map((r) => r.building_id).filter((id): id is string => !!id))].map(
        (id) => ({ id, label: `Tòa mã ${id}` }),
      ),
    [user],
  );
  const [buildingId, setBuildingId] = useState('');
  const [problem, setProblem] = useState<UiProblem | null>(null);
  useEffect(() => {
    let stop = false;
    const done = (list: Option[]) => {
      if (stop) return;
      setItems(list);
      setBuildingId((cur) => cur || list[0]?.id || '');
    };
    const owing = async (): Promise<Option[]> => {
      const { data } = await api.client.GET('/reports/debt-aging', {
        params: { query: { group_by: 'tower' } },
      });
      return data?.rows.map((r) => ({ id: r.key, label: r.label ?? `Tòa mã ${r.key}` })) ?? [];
    };
    api.client
      .GET('/buildings')
      .then(({ data }) => done(data?.items.map((b) => ({ id: b.id, label: b.name })) ?? []))
      .catch(async (error: unknown) => {
        if (!forbidden(error)) throw error;
        if (fallback.length > 0) return done(fallback);
        // A role that may read neither list (BQT) ends with no building at all.
        done(
          await owing().catch((e: unknown) => {
            if (!forbidden(e)) throw e;
            return [];
          }),
        );
      })
      .catch((e: unknown) => !stop && setProblem(problemOf(e, 'GET')));
    return () => {
      stop = true;
    };
  }, [api, fallback]);
  return { buildings: items, buildingId, setBuildingId, problem };
}

/**
 * Units of one building with their codes. Without `unit.read` the debt aging report (report.read)
 * still names the units that owe money.
 */
export function useUnits(api: Api, buildingId: string) {
  const [state, setState] = useState<{ units: Option[]; owingOnly: boolean; loading: boolean }>({
    units: [],
    owingOnly: false,
    loading: false,
  });
  const [problem, setProblem] = useState<UiProblem | null>(null);
  useEffect(() => {
    setProblem(null);
    if (!buildingId) return setState({ units: [], owingOnly: false, loading: false });
    let stop = false;
    setState({ units: [], owingOnly: false, loading: true });
    const all = async () => {
      const units: Option[] = [];
      let cursor: string | undefined;
      do {
        const { data } = await api.client.GET('/units', {
          params: { query: { building_id: buildingId, limit: 100, cursor } },
        });
        units.push(...(data?.items.map((u) => ({ id: u.id, label: u.code })) ?? []));
        cursor = data?.next_cursor ?? undefined;
      } while (cursor && !stop);
      return { units, owingOnly: false };
    };
    const owing = async () => {
      const units: Option[] = [];
      let cursor: string | undefined;
      do {
        const { data } = await api.client.GET('/reports/debt-aging', {
          params: { query: { group_by: 'apartment', building_id: buildingId, limit: 100, cursor } },
        });
        units.push(...(data?.rows.map((r) => ({ id: r.key, label: r.label ?? r.key })) ?? []));
        cursor = data?.next_cursor ?? undefined;
      } while (cursor && !stop);
      return { units, owingOnly: true };
    };
    all()
      .catch((e: unknown) => {
        if (!forbidden(e)) throw e;
        return owing();
      })
      .then((r) => !stop && setState({ ...r, loading: false }))
      .catch((e: unknown) => {
        if (stop) return;
        setState({ units: [], owingOnly: false, loading: false });
        setProblem(problemOf(e, 'GET'));
      });
    return () => {
      stop = true;
    };
  }, [api, buildingId]);
  const codeOf = (id: string | null) =>
    id === null ? 'chưa định danh' : (state.units.find((u) => u.id === id)?.label ?? `mã ${id}`);
  return { ...state, problem, codeOf };
}

export function BuildingSelect({
  scope,
  onChange,
}: {
  scope: ReturnType<typeof useBuildings>;
  onChange?: () => void;
}) {
  return (
    <SelectField
      label="Tòa nhà"
      value={scope.buildingId}
      error={scope.problem?.message}
      onChange={(e) => {
        scope.setBuildingId(e.target.value);
        onChange?.();
      }}
    >
      {scope.buildings?.map((b) => (
        <option key={b.id} value={b.id}>
          {b.label}
        </option>
      ))}
    </SelectField>
  );
}

export function UnitSelect({
  units,
  value,
  onChange,
  label = 'Căn',
  emptyLabel = 'Chọn căn',
}: {
  units: ReturnType<typeof useUnits>;
  value: string;
  onChange: (id: string) => void;
  label?: string;
  emptyLabel?: string;
}) {
  return (
    <>
      <SelectField
        label={label}
        value={value}
        disabled={units.loading}
        hint={units.owingOnly ? 'Vai trò của bạn chỉ liệt kê được các căn còn nợ.' : undefined}
        error={units.problem?.message}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">{units.loading ? 'Đang tải căn…' : emptyLabel}</option>
        {units.units.map((u) => (
          <option key={u.id} value={u.id}>
            {u.label}
          </option>
        ))}
      </SelectField>
    </>
  );
}

/** Role check for the screen (UI convenience only, D-100: the server decides every request). */
export function Screen({
  title,
  roles,
  children,
}: {
  title: string;
  roles: string[];
  children: (can: (...r: string[]) => boolean) => ReactNode;
}) {
  const { user } = useSession();
  const can = (...wanted: string[]) => !!user?.roles.some((r) => wanted.includes(r.role_code));
  const allowed = can(...roles);
  return (
    <main className="mx-auto max-w-5xl space-y-8 p-4 lg:p-8">
      <header>
        <Link
          to="/"
          className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
        >
          Về trang chủ
        </Link>
        <h1 className="mt-2 text-4xl">{allowed ? title : `Không có quyền xem: ${title}`}</h1>
      </header>
      {allowed && (
        <div key={user?.id} className="space-y-8">
          {children(can)}
        </div>
      )}
    </main>
  );
}

export function Notices({ problem, message }: { problem: UiProblem | null; message?: string }) {
  return (
    <>
      <ProblemNotice problem={problem} />
      {message && (
        <p role="status" className="rounded-control bg-accent-soft p-3 text-accent-strong">
          {message}
        </p>
      )}
    </>
  );
}
