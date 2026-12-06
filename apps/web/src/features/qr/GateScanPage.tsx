import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import type { components } from '../../api/schema';
import { ApiProblem, ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import { Button, ReasonDialog, SelectField, StatusBadge } from '../../ui';
import { useSession } from '../auth/session';
import { createSessionApi } from '../auth/session-api';
import { QrScanner } from '../qr-scan/QrScanner';

type Gate = components['schemas']['GateDto'];
type Check = components['schemas']['ScanCheckResultDto'];
type Outcome = components['schemas']['ScanOutcomeDto'];
type Direction = 'in' | 'out';

/** ui-flows §7.4: what the guard reads for each system reason / result. */
const REASON_LABEL: Record<string, string> = {
  ok: 'Cho vào',
  expired: 'Mã đã hết hạn',
  no_uses: 'Mã đã hết lượt',
  gate: 'Mã không dùng cho cổng này',
  revoked: 'Mã đã bị thu hồi',
  unknown: 'Mã không hợp lệ',
  guard: 'Bảo vệ từ chối',
};
const RESULT_LABEL: Record<string, string> = {
  allowed: 'Đã cho vào',
  denied_expired: 'Hệ thống từ chối: mã đã hết hạn',
  denied_no_uses: 'Hệ thống từ chối: mã đã hết lượt',
  denied_gate: 'Hệ thống từ chối: mã không dùng cho cổng này',
  denied_revoked: 'Hệ thống từ chối: mã đã bị thu hồi',
  denied_unknown: 'Hệ thống từ chối: mã không hợp lệ',
  denied_by_guard: 'Từ chối đã ghi nhận',
  recorded_out: 'Đã ghi nhận chiều ra',
};
const KIND_LABEL: Record<string, string> = {
  guest: 'Khách',
  shipper: 'Shipper',
  move: 'Chuyển đồ',
  construction: 'Thi công',
};
const GATE_KEY = 'sa.gate.chosen';
const RETURN_MS = 3000;
const RETRIES = 3;

type Step =
  | { kind: 'scan' }
  | { kind: 'checking' }
  | { kind: 'checked'; result: Check }
  | { kind: 'deciding' }
  | { kind: 'unresolved' }
  | { kind: 'done'; outcome: Outcome };

/** A failure after which the server may or may not have recorded the scan (ui-flows §3.9, §7.2). */
const unresolved = (error: unknown) => !(error instanceof ApiProblem) || error.status >= 500;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// LC-08: the key carries the account, so guard B signing in on guard A's tab never starts on A's gate.
const gateKey = (userId: string) => `${GATE_KEY}.${userId}`;
function readGate(userId: string): string {
  try {
    return sessionStorage.getItem(gateKey(userId)) ?? '';
  } catch {
    return '';
  }
}
function rememberGate(userId: string, id: string) {
  try {
    sessionStorage.setItem(gateKey(userId), id);
  } catch {
    /* the choice is only a convenience */
  }
}

/**
 * UF-G1, UF-G2 (GD-01…GD-05): guard picks the gate, scans or types a code, sees the system's check (no side effect),
 * then decides. The two-step flow never sends step 2 by itself. The code lives only in this component's memory until
 * the decision returns. No door, barrier or device is operated (FR-QR-09, D-010).
 */
export function GateScanPage() {
  const { user } = useSession();
  const isGuard = user?.roles.some((r) => r.role_code === 'GUARD') ?? false;
  if (!isGuard) {
    return (
      <main className="p-6">
        <h1 className="text-4xl">Màn hình quét dành cho bảo vệ</h1>
        <Link
          to="/"
          className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
        >
          Về trang chủ
        </Link>
      </main>
    );
  }
  return <Scan key={user?.id} userId={user?.id ?? ''} />;
}

function Scan({ userId }: { userId: string }) {
  const api = useMemo(() => createSessionApi(() => window.location.assign('/login')), []);
  const [gates, setGates] = useState<Gate[] | null>(null);
  const [gateId, setGateId] = useState(() => readGate(userId));
  const [direction, setDirection] = useState<Direction>('in');
  const [step, setStep] = useState<Step>({ kind: 'scan' });
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [denying, setDenying] = useState(false);
  const [loadError, setLoadError] = useState<UiProblem | null>(null);
  const [revision, setRevision] = useState(0);
  // The code and the one Idempotency-Key of this scan stay in memory only (never in storage, URL or state shown).
  const code = useRef('');
  const attempt = useRef<{ signature: string; key: string } | null>(null);
  const decision = useRef<{ decision: 'admit' | 'deny'; reason?: string }>({ decision: 'admit' });
  const lastCheck = useRef<Check>({
    would_allow: false,
    reason: 'unknown',
    guest_label: null,
    guest_count: null,
    guest_plate: null,
    visit_purpose: null,
    unit_label: null,
    kind: null,
    remaining_uses: null,
  });

  useEffect(() => {
    const abort = new AbortController();
    setLoadError(null);
    api.client
      .GET('/gates', { signal: abort.signal })
      .then(({ data }) => {
        if (abort.signal.aborted) return;
        const items = data?.items ?? [];
        setGates(items);
        setGateId((current) =>
          items.some((g) => g.id === current) ? current : items.length === 1 ? items[0]!.id : '',
        );
      })
      .catch((error: unknown) => {
        if (!abort.signal.aborted) setLoadError(problemOf(error, 'GET'));
      });
    return () => abort.abort();
  }, [api, revision]);

  const reset = useCallback(() => {
    code.current = '';
    attempt.current = null;
    setProblem(null);
    setDenying(false);
    setStep({ kind: 'scan' });
  }, []);

  // GD-05 returns to scanning by itself after 3 s (ui-flows §7.2); any other state waits for the guard.
  useEffect(() => {
    if (step.kind !== 'done') return;
    const timer = setTimeout(reset, RETURN_MS);
    return () => clearTimeout(timer);
  }, [step, reset]);

  const onCode = async (value: string) => {
    if (!gateId) {
      setProblem({ message: 'Chọn cổng trước khi quét.' });
      return;
    }
    code.current = value;
    setProblem(null);
    setStep({ kind: 'checking' });
    try {
      const { data } = await api.client.POST('/gate/scans/check', {
        body: { token: value, gate_id: gateId, direction },
      });
      if (data) setStep({ kind: 'checked', result: data });
    } catch (error) {
      code.current = '';
      setProblem(problemOf(error));
      setStep({ kind: 'scan' });
    }
  };

  /** Step 2, once per scan: one Idempotency-Key, retried with the same key while the outcome is unknown. */
  const send = async (next: { decision: 'admit' | 'deny'; reason?: string }) => {
    decision.current = next;
    const signature = `${gateId}|${direction}|${next.decision}|${next.reason ?? ''}`;
    if (attempt.current?.signature !== signature) {
      attempt.current = { signature, key: crypto.randomUUID() };
    }
    const key = attempt.current.key;
    setProblem(null);
    setStep({ kind: 'deciding' });
    for (let i = 0; i < RETRIES; i += 1) {
      try {
        const { data } = await api.client.POST('/gate/scans', {
          params: { header: { 'Idempotency-Key': key } },
          body: {
            token: code.current,
            gate_id: gateId,
            direction,
            decision: next.decision,
            ...(next.reason ? { deny_reason: next.reason } : {}),
          },
        });
        if (data) {
          code.current = '';
          attempt.current = null;
          setDenying(false);
          setStep({ kind: 'done', outcome: data });
          return;
        }
      } catch (error) {
        if (!unresolved(error)) {
          // A 4xx wrote nothing: the guard may decide again with a new key.
          attempt.current = null;
          setProblem(problemOf(error));
          setDenying(false);
          setStep({ kind: 'checked', result: lastCheck.current });
          return;
        }
        if (i < RETRIES - 1) await pause(1000);
      }
    }
    // Close the reason dialog: an edited reason would take a new key and could write a second log row.
    setDenying(false);
    setStep({ kind: 'unresolved' });
  };
  if (step.kind === 'checked') lastCheck.current = step.result;

  const busy = step.kind === 'checking' || step.kind === 'deciding';
  const gate = gates?.find((g) => g.id === gateId);

  return (
    <main className="mx-auto max-w-xl space-y-6 p-4">
      <header>
        <Link
          to="/"
          className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
        >
          Về trang chủ
        </Link>
        <h1 className="mt-2 text-4xl">Quét QR tại chốt</h1>
        <p className="text-muted">
          Màn hình chỉ ghi nhận lượt vào/ra. Không mở cửa hay điều khiển thiết bị. Đối chiếu khách
          với tên khách và căn khi cần.
        </p>
      </header>

      {loadError && (
        <div
          role="alert"
          className="rounded-control border border-danger/40 bg-danger-soft p-4 text-danger-text"
        >
          <p>{loadError.message}</p>
          <Button variant="secondary" className="mt-3" onClick={() => setRevision((n) => n + 1)}>
            Tải lại danh sách cổng
          </Button>
        </div>
      )}
      {gates?.length === 0 && (
        <p role="status">Chưa có cổng nào cho tòa của bạn. Liên hệ Ban quản lý.</p>
      )}

      {gates && gates.length > 0 && (
        <section aria-label="Chốt và chiều" className="grid gap-3 sm:grid-cols-2">
          <SelectField
            label="Chốt (cổng)"
            value={gateId}
            disabled={busy || step.kind !== 'scan'}
            onChange={(e) => {
              setGateId(e.target.value);
              rememberGate(userId, e.target.value);
            }}
          >
            <option value="">Chọn cổng</option>
            {gates.map((g) => (
              <option key={g.id} value={g.id}>
                {g.code} · {g.name}
              </option>
            ))}
          </SelectField>
          <fieldset className="space-y-2" disabled={busy || step.kind !== 'scan'}>
            <legend className="font-medium">Chiều</legend>
            <div className="flex gap-2">
              {(['in', 'out'] as const).map((d) => (
                <Button
                  key={d}
                  variant={direction === d ? 'primary' : 'secondary'}
                  aria-pressed={direction === d}
                  className="flex-1"
                  onClick={() => setDirection(d)}
                >
                  {d === 'in' ? 'Vào' : 'Ra'}
                </Button>
              ))}
            </div>
          </fieldset>
        </section>
      )}

      <ProblemNotice problem={problem} />

      {gateId && step.kind === 'scan' && <QrScanner onCode={(v) => void onCode(v)} />}
      {step.kind === 'checking' && <p role="status">Đang kiểm tra…</p>}

      {step.kind === 'checked' && (
        <CheckCard
          result={step.result}
          direction={direction}
          gateLabel={gate ? `${gate.code} · ${gate.name}` : ''}
          onAdmit={() => void send({ decision: 'admit' })}
          onDeny={() => setDenying(true)}
          onCancel={reset}
        />
      )}
      {step.kind === 'deciding' && <p role="status">Đang ghi quyết định… Không đóng trang.</p>}
      {step.kind === 'unresolved' && (
        <div
          role="alert"
          className="space-y-3 rounded-control border border-warning/40 bg-warning-soft p-4"
        >
          <p className="text-lg font-semibold">CHƯA RÕ</p>
          <p>
            Chưa biết lượt quét này đã được ghi hay chưa. Kiểm tra kết nối rồi thử lại: thử lại dùng
            cùng một khóa nên không bị ghi hai lần.
          </p>
          <Button onClick={() => void send(decision.current)}>Thử lại</Button>
        </div>
      )}
      {step.kind === 'done' && <DoneCard outcome={step.outcome} onNext={reset} />}

      <ReasonDialog
        open={denying}
        title="Từ chối: nhập lý do (bắt buộc)"
        pending={step.kind === 'deciding'}
        // UI-03: a refusal after the system already said no starts with the system's reason.
        initialReason={
          step.kind === 'checked' && !step.result.would_allow
            ? (REASON_LABEL[step.result.reason] ?? 'Mã không hợp lệ')
            : ''
        }
        onClose={() => setDenying(false)}
        onConfirm={(reason) => void send({ decision: 'deny', reason })}
      />
    </main>
  );
}

function CheckCard({
  result,
  direction,
  gateLabel,
  onAdmit,
  onDeny,
  onCancel,
}: {
  result: Check;
  direction: Direction;
  gateLabel: string;
  onAdmit: () => void;
  onDeny: () => void;
  onCancel: () => void;
}) {
  const out = direction === 'out';
  const ok = result.would_allow;
  return (
    <section
      aria-label="Kết quả kiểm tra"
      className="space-y-4 rounded-control border border-line p-4"
    >
      <p
        role="status"
        className={`text-xl font-bold ${ok ? 'text-accent-strong' : 'text-danger-text'}`}
        data-testid="check-headline"
      >
        {out
          ? '✔ GHI NHẬN CHIỀU RA'
          : ok
            ? '✔ CÓ THỂ CHO VÀO'
            : `✖ KHÔNG THỂ CHO VÀO — ${REASON_LABEL[result.reason] ?? 'Không hợp lệ'}`}
      </p>
      {out && result.reason !== 'ok' && (
        <p className="text-muted">Lưu ý: {REASON_LABEL[result.reason] ?? result.reason}.</p>
      )}
      <Details check={result} gateLabel={gateLabel} direction={direction} />
      <p className="text-muted">
        Bước này chưa ghi và chưa trừ lượt. Chỉ khi bấm nút bên dưới hệ thống mới ghi nhận.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {out ? (
          <Button onClick={onAdmit}>Ghi nhận ra</Button>
        ) : ok ? (
          <>
            <Button onClick={onAdmit}>Cho vào</Button>
            <Button variant="danger" onClick={onDeny}>
              Từ chối
            </Button>
          </>
        ) : (
          <Button variant="danger" onClick={onDeny}>
            Ghi nhận không cho vào
          </Button>
        )}
        <Button variant="secondary" onClick={onCancel}>
          Hủy, quét lại
        </Button>
      </div>
    </section>
  );
}

function Details({
  check,
  gateLabel,
  direction,
}: {
  check: Pick<
    Check,
    'guest_label' | 'guest_count' | 'guest_plate' | 'visit_purpose' | 'unit_label' | 'kind'
  >;
  gateLabel?: string;
  direction?: Direction;
}) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
      {check.guest_label && (
        <>
          <dt className="text-muted">Khách</dt>
          <dd>{check.guest_label}</dd>
        </>
      )}
      {check.guest_count != null && (
        <>
          <dt className="text-muted">Số người</dt>
          <dd>{check.guest_count}</dd>
        </>
      )}
      {check.guest_plate && (
        <>
          <dt className="text-muted">Biển số xe</dt>
          <dd>{check.guest_plate}</dd>
        </>
      )}
      {check.visit_purpose && (
        <>
          <dt className="text-muted">Mục đích</dt>
          <dd>{check.visit_purpose}</dd>
        </>
      )}
      {check.kind && (
        <>
          <dt className="text-muted">Loại</dt>
          <dd>{KIND_LABEL[check.kind] ?? check.kind}</dd>
        </>
      )}
      {check.unit_label && (
        <>
          <dt className="text-muted">Căn</dt>
          <dd>{check.unit_label}</dd>
        </>
      )}
      {gateLabel !== undefined && (
        <>
          <dt className="text-muted">Chốt</dt>
          <dd>
            {gateLabel} · {direction === 'out' ? 'Ra' : 'Vào'}
          </dd>
        </>
      )}
    </dl>
  );
}

function DoneCard({ outcome, onNext }: { outcome: Outcome; onNext: () => void }) {
  const good = outcome.decision !== 'denied';
  const text = RESULT_LABEL[outcome.result] ?? outcome.result;
  return (
    <section aria-label="Kết quả cuối" className="space-y-3 rounded-control border border-line p-4">
      <p
        role="status"
        data-testid="final-headline"
        className={`text-xl font-bold ${good ? 'text-accent-strong' : 'text-danger-text'}`}
      >
        {good ? '✔' : '✖'} {text}
        {outcome.result === 'allowed' && outcome.remaining_uses !== null
          ? ` — còn ${outcome.remaining_uses} lượt`
          : ''}
      </p>
      {outcome.reason !== 'ok' && outcome.reason !== 'guard' && (
        <StatusBadge tone="danger">{REASON_LABEL[outcome.reason] ?? outcome.reason}</StatusBadge>
      )}
      <Details check={outcome} />
      <Button className="w-full" onClick={onNext}>
        Quét tiếp
      </Button>
    </section>
  );
}
