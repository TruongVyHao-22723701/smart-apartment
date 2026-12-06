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
  ['a1', 'Gợi ý phân loại phản ánh'],
  ['a2', 'Trợ lý hỏi đáp'],
  ['a3', 'Phát hiện tiêu thụ nước bất thường'],
  ['ocr', 'Đọc chỉ số từ ảnh'],
] as const;
const CONTROL_LABEL: Record<string, string> = {
  kill_switch: 'Tạm dừng AI',
  local_ai: 'AI nội bộ',
  external_llm: 'AI nâng cao',
  feature_a1: 'Gợi ý phân loại phản ánh',
  feature_a2: 'Trợ lý hỏi đáp',
  feature_a3: 'Phát hiện tiêu thụ nước bất thường',
  feature_ocr: 'Đọc chỉ số từ ảnh',
};
const VALUE_LABEL: Record<string, string> = {
  on: 'bật',
  off: 'tắt',
  L1: 'bật',
  L0: 'tắt khẩn',
};
const controlValue = (key: string, value: string | null | undefined) =>
  value == null
    ? 'Chưa đặt'
    : key === 'kill_switch'
      ? value === 'on'
        ? 'tạm dừng'
        : 'hoạt động'
      : (VALUE_LABEL[value] ?? value);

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
            Tạm dừng AI sẽ dừng mọi tính năng AI. Các thao tác nghiệp vụ thủ công vẫn hoạt động.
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
                  Trạng thái AI: {state.kill_switch ? 'ĐANG TẠM DỪNG' : 'ĐANG HOẠT ĐỘNG'}
                </h2>
                <p>
                  {state.kill_switch
                    ? 'Trợ lý AI đang tạm dừng.'
                    : 'Trợ lý AI được phép chạy theo các cài đặt bên dưới.'}
                </p>
                {!state.kill_switch && (
                  <Button
                    variant="danger"
                    onClick={() => open({ key: 'kill_switch', value: 'on', label: 'Tạm dừng AI' })}
                  >
                    Tạm dừng AI
                  </Button>
                )}
                {state.kill_switch && admin && (
                  <Button
                    onClick={() => open({ key: 'kill_switch', value: 'off', label: 'Bật lại AI' })}
                  >
                    Bật lại AI
                  </Button>
                )}
                {!admin && <p>Chỉ Quản trị hệ thống được bật lại AI và đổi cài đặt AI.</p>}
              </section>
              <section aria-labelledby="flags-title" className="space-y-4">
                <h2 id="flags-title" className="text-2xl">
                  Cài đặt AI
                </h2>
                <div className="flex flex-wrap items-center gap-4">
                  <p>AI nội bộ: {state.local_ai ? 'BẬT' : 'TẮT'}</p>
                  {admin && (
                    <Button
                      variant="secondary"
                      onClick={() =>
                        open({
                          key: 'local_ai',
                          value: state.local_ai ? 'off' : 'on',
                          label: state.local_ai ? 'Tắt AI nội bộ' : 'Bật AI nội bộ',
                        })
                      }
                    >
                      Đổi cài đặt AI nội bộ
                    </Button>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  <p>
                    AI nâng cao (dịch vụ bên ngoài):{' '}
                    {state.external_llm === 'L1' ? 'ĐANG BẬT' : 'ĐÃ TẮT KHẨN'}. Khi AI đang tạm
                    dừng, AI nâng cao cũng bị chặn; bật lại AI không tự bật lại AI nâng cao đã tắt
                    khẩn.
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
                              ? 'Tắt khẩn AI nâng cao'
                              : 'Bật lại AI nâng cao',
                        })
                      }
                    >
                      {state.external_llm === 'L1' ? 'Tắt khẩn AI nâng cao' : 'Bật lại AI nâng cao'}
                    </Button>
                  )}
                </div>
                {llm && (
                  <p>
                    Khóa kết nối dịch vụ: {llm.key_configured ? 'đã cấu hình' : 'chưa có'} · đã dùng
                    hôm nay {llm.used_today}/{llm.daily_cap} lượt. Dữ liệu cá nhân được che trước
                    khi gửi; không gửi ảnh.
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
                              label: `Đổi cài đặt: ${label}`,
                            })
                          }
                        >
                          Đổi cài đặt: {label}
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
                          {formatVietnamDate(event.at, true)} ·{' '}
                          {CONTROL_LABEL[event.control_key] ?? event.control_key}:{' '}
                          {controlValue(event.control_key, event.old_value)} →{' '}
                          {controlValue(event.control_key, event.new_value)}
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
