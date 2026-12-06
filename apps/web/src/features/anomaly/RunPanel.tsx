import { useRef, useState, type FormEvent } from 'react';
import type { components } from '../../api/schema';
import { ApiProblem, ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import { Button, TextField } from '../../ui';
import type { createSessionApi } from '../auth/session-api';

type Api = ReturnType<typeof createSessionApi>;
type Result = components['schemas']['RunA3ResultDto'];

/** QT-07: the system administrator runs A3 on a locked period. Same content, same key until the server answers. */
export function RunPanel({ api }: { api: Api }) {
  const [period, setPeriod] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const attempt = useRef<{ body: string; key: string } | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (period && !/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) {
      setInvalid(true);
      return;
    }
    const body = period ? { period_code: period } : {};
    const signature = JSON.stringify(body);
    if (attempt.current?.body !== signature)
      attempt.current = { body: signature, key: crypto.randomUUID() };
    setBusy(true);
    setProblem(null);
    setResult(null);
    try {
      const { data } = await api.client.POST('/ai/a3/run', {
        body,
        params: { header: { 'Idempotency-Key': attempt.current.key } },
      });
      attempt.current = null;
      setResult(data ?? null);
    } catch (error) {
      setProblem(problemOf(error));
      if (error instanceof ApiProblem && error.status < 500) attempt.current = null;
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="run-h" className="space-y-3">
      <h2 id="run-h" className="text-2xl">
        Chạy phát hiện bất thường
      </h2>
      <form noValidate className="flex flex-wrap items-end gap-3" onSubmit={(e) => void submit(e)}>
        <TextField
          label="Kỳ đã khóa chỉ số (YYYY-MM)"
          hint="Bỏ trống để lấy kỳ khóa mới nhất."
          error={invalid ? 'Nhập đúng dạng YYYY-MM.' : undefined}
          value={period}
          onChange={(e) => {
            setPeriod(e.target.value.trim());
            setInvalid(false);
          }}
        />
        <Button type="submit" disabled={busy}>
          {busy ? 'Đang chạy…' : 'Kiểm tra ngay'}
        </Button>
      </form>
      <ProblemNotice problem={problem} />
      {result && (
        <p role="status" className="rounded-control bg-accent-soft p-3 text-accent-strong">
          {result.status === 'skipped'
            ? 'Tính năng kiểm tra bất thường đang tắt, chưa chạy.'
            : `Đã xét ${result.units_checked} căn (bỏ qua ${result.units_skipped}), phát hiện ${result.flags_created} cảnh báo mới${result.period_code ? ` cho kỳ ${result.period_code}` : ''}.`}
        </p>
      )}
    </section>
  );
}
