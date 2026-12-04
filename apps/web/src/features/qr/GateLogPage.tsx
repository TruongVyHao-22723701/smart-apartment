import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import type { components } from '../../api/schema';
import { ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import { Button, SelectField, StatusBadge, TextField, formatVietnamDate } from '../../ui';
import { useSession } from '../auth/session';
import { createSessionApi } from '../auth/session-api';

type Gate = components['schemas']['GateDto'];
type Log = components['schemas']['ScanLogDto'];
type Api = ReturnType<typeof createSessionApi>;

const READERS = ['GUARD', 'BQL_HEAD', 'ADMIN_CSKH', 'SYSADMIN'];
const RESULT: Record<Log['result'], string> = {
  allowed: 'Cho vào',
  denied_expired: 'Từ chối: hết hạn',
  denied_no_uses: 'Từ chối: hết lượt',
  denied_gate: 'Từ chối: sai cổng',
  denied_revoked: 'Từ chối: đã thu hồi',
  denied_unknown: 'Từ chối: mã không hợp lệ',
  denied_by_guard: 'Bảo vệ từ chối',
  recorded_out: 'Ghi nhận ra',
};
/** Window of the "is it already recorded?" check around the typed time (ui-flows §8). */
const NEAR_MS = 15 * 60_000;
/** `datetime-local` text is Vietnam wall time (UTC+7, no daylight saving). */
const vietnamInstant = (local: string) => `${local}:00+07:00`;

/** UF-G3 (GD-06) and the gate log: who passed, and typing in what happened while the gate was offline. */
export function GateLogPage() {
  const { user } = useSession();
  const roles = user?.roles.map((r) => r.role_code) ?? [];
  if (!roles.some((r) => READERS.includes(r))) {
    return (
      <main className="p-6">
        <h1 className="text-4xl">Bạn không có quyền xem nhật ký chốt</h1>
        <Link
          to="/"
          className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
        >
          Về trang chủ
        </Link>
      </main>
    );
  }
  return <Logs key={user?.id} guard={roles.includes('GUARD')} />;
}

function Logs({ guard }: { guard: boolean }) {
  const api = useMemo(() => createSessionApi(() => window.location.assign('/login')), []);
  const [items, setItems] = useState<Log[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [onlyBackfill, setOnlyBackfill] = useState(false);
  const [day, setDay] = useState('');
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [revision, setRevision] = useState(0);

  // Only answers for the current filter count: a new first page makes older requests stale.
  const turn = useRef(0);
  const load = async (after?: string) => {
    const mine = after ? turn.current : ++turn.current;
    try {
      const { data } = await api.client.GET('/gate/scan-logs', {
        params: {
          query: {
            ...(onlyBackfill ? { is_backfill: 'true' as const } : {}),
            ...(day ? { from: `${day}T00:00:00+07:00`, to: `${day}T23:59:59.999+07:00` } : {}),
            ...(after ? { cursor: after } : {}),
          },
        },
      });
      if (mine !== turn.current) return;
      setProblem(null);
      setItems((current) => [...(after ? (current ?? []) : []), ...(data?.items ?? [])]);
      setCursor(data?.next_cursor ?? null);
    } catch (error) {
      if (mine === turn.current) setProblem(problemOf(error, 'GET'));
    }
  };
  useEffect(() => {
    setItems(null);
    setCursor(null);
    void load();
  }, [api, onlyBackfill, day, revision]);

  return (
    <main className="mx-auto max-w-2xl space-y-6 p-4">
      <header>
        <h1 className="text-4xl">Nhật ký chốt</h1>
        <Link
          to="/"
          className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
        >
          Về trang chủ
        </Link>
      </header>
      {guard && <Backfill api={api} onSaved={() => setRevision((n) => n + 1)} />}
      <section aria-label="Nhật ký ra vào" className="space-y-3">
        <TextField
          label="Xem theo ngày"
          type="date"
          value={day}
          onChange={(e) => setDay(e.target.value)}
        />
        <label className="flex min-h-11 items-center gap-2">
          <input
            type="checkbox"
            checked={onlyBackfill}
            onChange={(e) => setOnlyBackfill(e.target.checked)}
          />
          Chỉ bản ghi nhập bù
        </label>
        {problem && <ProblemNotice problem={problem} />}
        {items === null && !problem && <p role="status">Đang tải…</p>}
        {items?.length === 0 && <p role="status">Chưa có lượt quét nào.</p>}
        {items && items.length > 0 && <LogList items={items} />}
        {cursor && (
          <Button variant="secondary" onClick={() => void load(cursor)}>
            Xem thêm
          </Button>
        )}
      </section>
    </main>
  );
}

function LogList({ items }: { items: Log[] }) {
  return (
    <ul className="divide-y divide-line rounded-control border border-line">
      {items.map((l) => (
        <li key={l.id} className="space-y-1 p-3">
          <p className="font-semibold">
            {RESULT[l.result]} · {l.gate_name} · {l.direction === 'out' ? 'Ra' : 'Vào'}
          </p>
          {l.is_backfill && <StatusBadge tone="warning">Nhập bù</StatusBadge>}
          <p>Xảy ra lúc {formatVietnamDate(l.occurred_at, true)}</p>
          {l.is_backfill && (
            <p className="text-muted">Ghi lúc {formatVietnamDate(l.recorded_at, true)}</p>
          )}
          {(l.guest_label || l.unit_label) && (
            <p>
              {[l.guest_label, l.unit_label && `Căn ${l.unit_label}`].filter(Boolean).join(' · ')}
            </p>
          )}
          {l.deny_reason && <p>Lý do: {l.deny_reason}</p>}
        </li>
      ))}
    </ul>
  );
}

function Backfill({ api, onSaved }: { api: Api; onSaved: () => void }) {
  const [gates, setGates] = useState<Gate[]>([]);
  const [gateId, setGateId] = useState('');
  const [direction, setDirection] = useState<'in' | 'out'>('in');
  const [decision, setDecision] = useState<'admit' | 'deny'>('admit');
  const [at, setAt] = useState('');
  const [reason, setReason] = useState('');
  const [code, setCode] = useState('');
  const [reconciled, setReconciled] = useState(false);
  const [near, setNear] = useState<Log[] | null>(null);
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  // One key per content, so a retry after a lost answer cannot write twice.
  const attempt = useRef<{ signature: string; key: string } | null>(null);

  useEffect(() => {
    api.client
      .GET('/gates')
      .then(({ data }) => {
        const list = data?.items ?? [];
        setGates(list);
        if (list.length === 1) setGateId(list[0]!.id);
      })
      .catch((error: unknown) => setProblem(problemOf(error, 'GET')));
  }, [api]);

  useEffect(() => {
    setNear(null);
    setReconciled(false);
    if (!gateId || !at) return;
    const middle = new Date(vietnamInstant(at)).getTime();
    if (Number.isNaN(middle)) return;
    let stale = false;
    api.client
      .GET('/gate/scan-logs', {
        params: {
          query: {
            gate_id: gateId,
            from: new Date(middle - NEAR_MS).toISOString(),
            to: new Date(middle + NEAR_MS).toISOString(),
          },
        },
      })
      .then(({ data }) => {
        if (!stale) setNear(data?.items ?? []);
      })
      .catch((error: unknown) => {
        if (!stale) setProblem(problemOf(error, 'GET'));
      });
    return () => {
      stale = true;
    };
  }, [api, gateId, at]);

  const outbound = direction === 'out';
  const chosen = outbound ? 'admit' : decision;
  const ready =
    gateId !== '' &&
    at !== '' &&
    near !== null &&
    reconciled &&
    (chosen === 'admit' || reason.trim() !== '');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!ready || pending) return;
    const body = {
      gate_id: gateId,
      direction,
      decision: chosen,
      occurred_at: vietnamInstant(at),
      ...(chosen === 'deny' ? { deny_reason: reason.trim() } : {}),
      ...(code.trim() ? { token: code.trim() } : {}),
    };
    const signature = JSON.stringify(body);
    if (attempt.current?.signature !== signature) {
      attempt.current = { signature, key: crypto.randomUUID() };
    }
    setPending(true);
    setSaved(false);
    setProblem(null);
    try {
      await api.client.POST('/gate/backfill', {
        params: { header: { 'Idempotency-Key': attempt.current.key } },
        body,
      });
      attempt.current = null;
      setAt('');
      setReason('');
      setCode('');
      setSaved(true);
      onSaved();
    } catch (error) {
      setProblem(problemOf(error));
    } finally {
      setPending(false);
    }
  };

  return (
    <form
      onSubmit={(e) => void submit(e)}
      className="space-y-3 rounded-control border border-line p-4"
    >
      <h2 className="text-2xl">Nhập bù (lúc mất mạng)</h2>
      <p className="text-muted">Chỉ ghi lại sự việc đã xảy ra, không trừ lượt của mã QR.</p>
      <SelectField label="Cổng" value={gateId} onChange={(e) => setGateId(e.target.value)}>
        <option value="">Chọn cổng</option>
        {gates.map((g) => (
          <option key={g.id} value={g.id}>
            {g.name}
          </option>
        ))}
      </SelectField>
      <SelectField
        label="Chiều"
        value={direction}
        onChange={(e) => setDirection(e.target.value as 'in' | 'out')}
      >
        <option value="in">Vào</option>
        <option value="out">Ra</option>
      </SelectField>
      <TextField
        label="Thời điểm thực tế (giờ Việt Nam)"
        type="datetime-local"
        value={at}
        onChange={(e) => setAt(e.target.value)}
      />
      {!outbound && (
        <SelectField
          label="Quyết định lúc đó"
          value={decision}
          onChange={(e) => setDecision(e.target.value as 'admit' | 'deny')}
        >
          <option value="admit">Đã cho vào</option>
          <option value="deny">Đã từ chối</option>
        </SelectField>
      )}
      {chosen === 'deny' && (
        <TextField
          label="Lý do từ chối"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      )}
      <TextField
        label="Mã QR (nếu còn đọc được)"
        value={code}
        autoComplete="off"
        onChange={(e) => setCode(e.target.value)}
      />
      {near && (
        <div className="space-y-2">
          <p>
            {near.length === 0
              ? 'Không thấy bản ghi nào quanh thời điểm này.'
              : 'Bản ghi quanh thời điểm này (kiểm trước khi nhập bù):'}
          </p>
          {near.length > 0 && <LogList items={near} />}
          <label className="flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              checked={reconciled}
              onChange={(e) => setReconciled(e.target.checked)}
            />
            Đã đối soát, chưa có bản ghi
          </label>
        </div>
      )}
      {problem && <ProblemNotice problem={problem} />}
      {saved && <p role="status">Đã ghi bản nhập bù.</p>}
      <Button type="submit" disabled={!ready || pending}>
        Ghi nhập bù
      </Button>
    </form>
  );
}
