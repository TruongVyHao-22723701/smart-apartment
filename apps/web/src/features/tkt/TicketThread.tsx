import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { components } from '../../api/schema';
import { ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import { Button, TextArea, formatVietnamDate } from '../../ui';
import type { createSessionApi } from '../auth/session-api';

type Api = ReturnType<typeof createSessionApi>;
type Thread = components['schemas']['TicketCommentListDto'];

const AUTHOR: Record<string, string> = {
  RESIDENT: 'Cư dân',
  ADMIN_CSKH: 'Hành chính / CSKH',
  BQL_HEAD: 'Ban quản lý',
  TECH: 'Kỹ thuật',
};

/** D-171: the two-way thread of one ticket. A closed ticket is read only; the server decides. */
export function TicketThread({ api, id, status }: { api: Api; id: string; status: string }) {
  const [thread, setThread] = useState<Thread | null>(null);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [sent, setSent] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const key = useRef(crypto.randomUUID());

  useEffect(() => {
    const abort = new AbortController();
    api.client
      .GET('/tickets/{id}/comments', { params: { path: { id } }, signal: abort.signal })
      .then(({ data, error }) => {
        if (abort.signal.aborted) return;
        if (error) setProblem(problemOf(error, 'GET'));
        setThread(data?.items ? data : null);
      })
      .catch((e: unknown) => {
        if (!abort.signal.aborted) setProblem(problemOf(e, 'GET'));
      });
    return () => abort.abort();
  }, [api, id, status, revision]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!text.trim()) {
      setError('Vui lòng nhập nội dung.');
      return;
    }
    setError('');
    setSent('');
    setProblem(null);
    setBusy(true);
    try {
      const { error: failed } = await api.client.POST('/tickets/{id}/comments', {
        params: { path: { id } },
        body: { body: text.trim() },
        headers: { 'Idempotency-Key': key.current },
      });
      if (failed) {
        setProblem(problemOf(failed, 'POST'));
        return;
      }
      key.current = crypto.randomUUID();
      setText('');
      setSent('Đã gửi bình luận.');
      setRevision((n) => n + 1);
    } catch (err) {
      setProblem(problemOf(err, 'POST'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="tkt-thread-h" className="space-y-3">
      <h3 id="tkt-thread-h" className="font-semibold">
        Trao đổi
      </h3>
      <ProblemNotice problem={problem} />
      {thread && thread.items.length === 0 && (
        <p className="text-sm text-muted">Chưa có trao đổi nào.</p>
      )}
      <ol aria-label="Bình luận" className="space-y-2">
        {thread?.items.map((c) => (
          <li
            key={c.id}
            className={`rounded-control border border-line p-3 ${c.mine ? 'ml-6 bg-accent-soft' : 'mr-6 bg-surface'}`}
          >
            <p className="text-sm text-muted">
              {c.mine ? 'Bạn' : (AUTHOR[c.author_role] ?? c.author_role)} ·{' '}
              {formatVietnamDate(c.created_at, true)}
            </p>
            <p className="whitespace-pre-wrap break-words">{c.body}</p>
          </li>
        ))}
      </ol>
      {thread?.can_comment && (
        <form
          aria-label="Gửi bình luận"
          onSubmit={(e) => void submit(e)}
          className="space-y-2"
          noValidate
        >
          <TextArea
            label="Nội dung trao đổi"
            value={text}
            maxLength={2000}
            onChange={(e) => setText(e.target.value)}
            error={error || undefined}
          />
          <Button type="submit" variant="secondary" disabled={busy}>
            {busy ? 'Đang gửi…' : 'Gửi bình luận'}
          </Button>
        </form>
      )}
      {thread && !thread.can_comment && (
        <p className="text-sm text-muted">Phản ánh đã đóng: chỉ xem lại trao đổi.</p>
      )}
      {sent && <p role="status">{sent}</p>}
    </section>
  );
}
