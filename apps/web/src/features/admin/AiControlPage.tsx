import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import type { components } from '../../api/schema';
import { ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import { Button, ReasonDialog, formatVietnamDate } from '../../ui';
import { createSessionApi } from '../auth/session-api';
import { useSession } from '../auth/session';

type Status = components['schemas']['AiStatusDto'];
type LlmStatus = components['schemas']['LlmStatusDto'];
type Key = 'local_ai' | 'external_llm' | 'feature_a1' | 'feature_a2' | 'feature_a3' | 'feature_ocr';
type Change = { key: 'kill_switch' | Key; value: string; label: string };
const FEATURES = [
  ['a1', 'A1 · Gợi ý phân loại'],
  ['a2', 'A2 · Hỏi đáp'],
  ['a3', 'A3 · Phát hiện bất thường'],
  ['ocr', 'OCR · Đọc chỉ số'],
] as const;

export function AiControlPage() {
  const { user } = useSession();
  const admin = user?.roles.some((r) => r.role_code === 'SYSADMIN' && r.scope === 'global');
  const allowed =
    admin || user?.roles.some((r) => r.role_code === 'BQL_HEAD' && r.scope === 'global');
  const api = useMemo(
    () =>
      createSessionApi(
        () => window.location.assign('/login'),
        () => window.location.assign('/change-password'),
      ),
    [],
  );
  const [state, setState] = useState<Status>();
  const [llm, setLlm] = useState<LlmStatus>();
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [revision, setRevision] = useState(0);
  const [change, setChange] = useState<Change>();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const attempt = useRef<{ signature: string; key: string } | undefined>(undefined);
  const submitting = useRef(false);
  useEffect(() => {
    if (!allowed) return;
    const abort = new AbortController();
    setLoading(true);
    setProblem(null);
    void api.client
      .GET('/ai/status', { signal: abort.signal })
      .then(({ data }) => {
        if (!abort.signal.aborted && data) setState(data);
      })
      .then(async () => {
        // Key / quota status is for the system administrator only; BQL never reads it.
        if (!admin || abort.signal.aborted) return;
        try {
          const { data } = await api.client.GET('/ai/llm-status', { signal: abort.signal });
          if (!abort.signal.aborted && data) setLlm(data);
        } catch {
          /* quota figures are informative only: the flags above still work */
        }
      })
      .catch((err: unknown) => {
        if (!abort.signal.aborted) setProblem(problemOf(err, 'GET'));
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false);
      });
    return () => abort.abort();
  }, [admin, allowed, api, revision]);
  function open(next: Change) {
    attempt.current = undefined;
    setProblem(null);
    setChange(next);
  }
  async function save(reason: string) {
    if (!change || submitting.current) return;
    submitting.current = true;
    setPending(true);
    setProblem(null);
    const signature = JSON.stringify({ ...change, reason });
    if (attempt.current?.signature !== signature)
      attempt.current = { signature, key: crypto.randomUUID() };
    const headers = { 'Idempotency-Key': attempt.current.key };
    try {
      const response =
        change.key === 'kill_switch'
          ? change.value === 'on'
            ? await api.client.POST('/ai/control/killswitch', {
                body: { reason },
                params: { header: headers },
              })
            : await api.client.DELETE('/ai/control/killswitch', {
                body: { reason },
                params: { header: headers },
              })
          : await api.client.PUT('/ai/control/flags/{key}', {
              params: { path: { key: change.key }, header: headers },
              body: { value: change.value, reason },
            });
      if (!response.data) throw new Error('Missing AI state');
      setState(response.data);
      setMessage('Đã ghi nhận thay đổi AI.');
      setChange(undefined);
      attempt.current = undefined;
      setRevision((n) => n + 1);
    } catch (err) {
      setProblem(
        problemOf(
          err,
          change.key === 'kill_switch' ? (change.value === 'on' ? 'POST' : 'DELETE') : 'PUT',
        ),
      );
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }
  return (
    <main className="mx-auto max-w-5xl space-y-6 p-6 text-ink">
      <Link to="/" className="inline-block min-h-12 py-3 underline">
        Về khu vực làm việc
      </Link>
      <h1 className="text-4xl">Điều khiển AI</h1>
      {!allowed ? (
        <p role="alert">Không có quyền điều khiển AI</p>
      ) : (
        <>
          <p>
            Kill Switch tạm dừng mọi tính năng AI. Các thao tác nghiệp vụ thủ công vẫn hoạt động.
          </p>
          <ProblemNotice problem={change ? null : problem} />
          {message && <p role="status">{message}</p>}
          <Button
            variant="secondary"
            disabled={loading || pending}
            onClick={() => setRevision((n) => n + 1)}
          >
            Tải lại trạng thái
          </Button>
          {loading ? (
            <p role="status">Đang tải trạng thái AI…</p>
          ) : state && !problem ? (
            <>
              <section aria-labelledby="kill-title" className="space-y-4 border-y border-line py-5">
                <h2 id="kill-title" className="text-2xl">
                  Kill Switch: {state.kill_switch ? 'ĐANG KÍCH HOẠT' : 'ĐANG TẮT'}
                </h2>
                <p>
                  {state.kill_switch
                    ? 'Trợ lý AI đang tạm dừng.'
                    : 'Trợ lý AI được phép chạy theo các cờ bên dưới.'}
                </p>
                {!state.kill_switch && (
                  <Button
                    variant="danger"
                    onClick={() =>
                      open({ key: 'kill_switch', value: 'on', label: 'Kích hoạt Kill Switch' })
                    }
                  >
                    Kích hoạt Kill Switch
                  </Button>
                )}
                {state.kill_switch && admin && (
                  <Button
                    onClick={() =>
                      open({ key: 'kill_switch', value: 'off', label: 'Hủy kích hoạt Kill Switch' })
                    }
                  >
                    Hủy kích hoạt Kill Switch
                  </Button>
                )}
                {!admin && <p>Chỉ Quản trị hệ thống được hủy Kill Switch và đổi cờ AI.</p>}
              </section>
              <section aria-labelledby="flags-title" className="space-y-4">
                <h2 id="flags-title" className="text-2xl">
                  Cờ AI
                </h2>
                <div className="flex flex-wrap items-center gap-4">
                  <p>AI cục bộ: {state.local_ai ? 'BẬT' : 'TẮT'}</p>
                  {admin && (
                    <Button
                      variant="secondary"
                      onClick={() =>
                        open({
                          key: 'local_ai',
                          value: state.local_ai ? 'off' : 'on',
                          label: state.local_ai ? 'Tắt AI cục bộ' : 'Bật AI cục bộ',
                        })
                      }
                    >
                      Đổi cờ AI cục bộ
                    </Button>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  <p>
                    LLM ngoài (Gemini), bật mặc định theo D-177:{' '}
                    {state.external_llm === 'L1' ? 'BẬT (L1)' : 'ĐÃ TẮT KHẨN (L0)'}. Kill Switch
                    luôn chặn mọi lời gọi; hủy Kill Switch không bật lại LLM đã tắt khẩn.
                  </p>
                  {admin && (
                    <Button
                      variant="secondary"
                      onClick={() =>
                        open({
                          key: 'external_llm',
                          value: state.external_llm === 'L1' ? 'L0' : 'L1',
                          label:
                            state.external_llm === 'L1'
                              ? 'Tắt khẩn LLM ngoài (L0)'
                              : 'Bật lại LLM ngoài (L1)',
                        })
                      }
                    >
                      {state.external_llm === 'L1' ? 'Tắt khẩn LLM ngoài' : 'Bật lại LLM ngoài'}
                    </Button>
                  )}
                </div>
                {llm && (
                  <p>
                    Mô hình {llm.model} · khóa API: {llm.key_configured ? 'đã cấu hình' : 'chưa có'}{' '}
                    · đã dùng hôm nay {llm.used_today}/{llm.daily_cap} lượt. Dữ liệu cá nhân được
                    che trước khi gửi; không gửi ảnh.
                  </p>
                )}
                <ul className="divide-y divide-line">
                  {FEATURES.map(([key, label]) => (
                    <li
                      key={key}
                      className="flex flex-wrap items-center justify-between gap-4 py-3"
                    >
                      <p>
                        {label}: {state.features[key] ? 'BẬT' : 'TẮT'}
                      </p>
                      {admin && (
                        <Button
                          variant="secondary"
                          onClick={() =>
                            open({
                              key: `feature_${key}`,
                              value: state.features[key] ? 'off' : 'on',
                              label: `Đổi cờ ${label}`,
                            })
                          }
                        >
                          Đổi cờ {key.toUpperCase()}
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
              <section aria-labelledby="history-title" className="space-y-3">
                <h2 id="history-title" className="text-2xl">
                  50 thay đổi gần nhất · chỉ đọc
                </h2>
                {state.history.length === 0 ? (
                  <p>Chưa có thay đổi điều khiển AI.</p>
                ) : (
                  <ol className="divide-y divide-line">
                    {state.history.map((event) => (
                      <li key={event.id} className="space-y-1 break-words py-3">
                        <p>
                          {formatVietnamDate(event.at, true)} · {event.control_key}:{' '}
                          {event.old_value ?? 'Chưa đặt'} → {event.new_value}
                        </p>
                        <p>
                          Người thay đổi #{event.changed_by} · {event.reason}
                        </p>
                      </li>
                    ))}
                  </ol>
                )}
              </section>
            </>
          ) : null}
          <ReasonDialog
            open={Boolean(change)}
            title={change?.label ?? 'Thay đổi AI'}
            pending={pending}
            error={problem?.message}
            onClose={() => {
              setChange(undefined);
              setProblem(null);
            }}
            onConfirm={(reason) => void save(reason)}
          />
        </>
      )}
    </main>
  );
}
