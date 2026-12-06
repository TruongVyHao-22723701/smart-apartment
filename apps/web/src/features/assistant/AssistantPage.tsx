import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import type { components } from '../../api/schema';
import { ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import { Button, StatusBadge, TextArea, formatVietnamDate } from '../../ui';
import { AnswerText } from '../faq/AnswerText';
import { useSession } from '../auth/session';
import { createSessionApi } from '../auth/session-api';

type Message = components['schemas']['MessageDto'];
type Status = components['schemas']['AssistantStatusDto'];
type Conversation = components['schemas']['ConversationDto'];

const WHY_OFF: Record<string, string> = {
  AI_STOPPED: 'Trợ lý AI đang tạm dừng. Vui lòng liên hệ Ban quản lý.',
  AI_DISABLED: 'Trợ lý hỏi đáp đang tắt. Vui lòng liên hệ Ban quản lý.',
  EMBEDDING_UNAVAILABLE: 'Trợ lý chưa sẵn sàng. Vui lòng liên hệ Ban quản lý.',
};
const TOOL: Record<string, string> = {
  debt: 'công nợ của bạn',
  tickets: 'phản ánh của bạn',
  fees: 'thông báo phí của bạn',
};
const SKIPPED: Record<string, string> = {
  cap: 'Đã hết lượt dùng AI nâng cao trong ngày, trợ lý trả lời ở chế độ cơ bản.',
  error: 'AI nâng cao tạm thời không phản hồi, trợ lý trả lời ở chế độ cơ bản.',
  unsafe: 'Câu hỏi chứa thông tin cá nhân nên không gửi đi xử lý; trợ lý trả lời ở chế độ cơ bản.',
  invalid: 'Câu trả lời của AI nâng cao thiếu nguồn hợp lệ; hiển thị đoạn tài liệu liên quan.',
};

/** Multi-turn assistant (D-173): every answer carries its sources; 👎 goes to the staff queue. */
export function AssistantPage() {
  const { user } = useSession();
  const allowed = user?.roles.some((r) =>
    ['RESIDENT', 'ADMIN_CSKH', 'BQL_HEAD'].includes(r.role_code),
  );
  if (!user || !allowed) {
    return (
      <main className="p-6">
        <h1 className="text-4xl">Trợ lý hỏi đáp</h1>
        <p role="alert">Vai trò của bạn không dùng trợ lý này.</p>
        <Link
          to="/"
          className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
        >
          Về trang chủ
        </Link>
      </main>
    );
  }
  return <Assistant key={user.id} />;
}

function Assistant() {
  const api = useMemo(() => createSessionApi(() => window.location.assign('/login')), []);
  const [status, setStatus] = useState<Status | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [question, setQuestion] = useState('');
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const inFlight = useRef(false);

  const loadList = useCallback(async () => {
    try {
      const { data } = await api.client.GET('/assistant/conversations');
      if (data) setConversations(data.items);
    } catch {
      /* the list is a convenience: asking still works without it */
    }
  }, [api]);

  useEffect(() => {
    let live = true;
    void api.client
      .GET('/assistant/status')
      .then(({ data }) => live && data && setStatus(data))
      .catch((err: unknown) => live && setProblem(problemOf(err, 'GET')));
    void loadList();
    return () => {
      live = false;
    };
  }, [api, loadList]);

  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'end' });
  }, [messages.length]);

  async function open(id: string | null) {
    setProblem(null);
    setNote('');
    setConversationId(id);
    if (!id) {
      setMessages([]);
      return;
    }
    try {
      const { data } = await api.client.GET('/assistant/conversations/{id}', {
        params: { path: { id } },
      });
      if (data) setMessages(data.messages);
    } catch (err) {
      setProblem(problemOf(err, 'GET'));
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const text = question.trim();
    if (inFlight.current) return;
    if (!text) {
      setMissing(true);
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setProblem(null);
    setNote('');
    try {
      const { data } = await api.client.POST('/assistant/ask', {
        body: { question: text, ...(conversationId ? { conversation_id: conversationId } : {}) },
      });
      if (data) {
        setMessages((m) => [...m, data.question, data.answer]);
        setQuestion('');
        setNote(data.llm_skipped ? (SKIPPED[data.llm_skipped] ?? '') : '');
        if (!conversationId) {
          setConversationId(data.conversation_id);
          void loadList();
        }
      }
    } catch (err) {
      // Asking changes nothing the resident relies on: keep the text so it can be sent again.
      setProblem(problemOf(err, 'GET'));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  async function vote(id: string, value: 'up' | 'down') {
    setProblem(null);
    try {
      const { data } = await api.client.POST('/assistant/messages/{id}/feedback', {
        params: { path: { id } },
        body: { value },
      });
      if (data) setMessages((m) => m.map((x) => (x.id === id ? data : x)));
    } catch (err) {
      setProblem(problemOf(err, 'POST'));
    }
  }

  const off = status && !status.available;
  return (
    <main className="mx-auto grid max-w-5xl gap-6 p-4 lg:grid-cols-[16rem_1fr] lg:p-8">
      <aside aria-label="Cuộc trò chuyện" className="space-y-3">
        <Link
          to="/"
          className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
        >
          Về trang chủ
        </Link>
        <Button variant="secondary" className="w-full" onClick={() => void open(null)}>
          Cuộc trò chuyện mới
        </Button>
        {conversations.length === 0 ? (
          <p className="text-muted">Chưa có cuộc trò chuyện nào.</p>
        ) : (
          <ul className="space-y-1">
            {conversations.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  aria-current={c.id === conversationId ? 'true' : undefined}
                  onClick={() => void open(c.id)}
                  className={`min-h-12 w-full rounded-control border px-3 py-2 text-left ${
                    c.id === conversationId ? 'border-ink bg-wash' : 'border-line bg-surface'
                  }`}
                >
                  <span className="block truncate font-medium">{c.title}</span>
                  <span className="block text-sm text-muted">
                    {formatVietnamDate(c.updated_at, true)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </aside>

      <section aria-labelledby="assistant-h" className="min-w-0 space-y-4">
        <header>
          <h1 id="assistant-h" className="text-4xl">
            Trợ lý hỏi đáp
          </h1>
          <p className="text-muted">
            Trả lời kèm nguồn từ nội quy, bảng phí và tri thức do Ban quản lý duyệt. Hỏi về công nợ,
            phản ánh hay phí của chính bạn thì trợ lý tra dữ liệu của bạn. Không nhập số điện thoại,
            email, mã căn hay số giấy tờ vào câu hỏi.
          </p>
          {status?.llm_active && (
            <p className="text-muted">
              Câu hỏi có thể được xử lý bởi dịch vụ AI bên ngoài
              {status.llm_model ? ` (Gemini, model ${status.llm_model})` : ''} sau khi đã che thông
              tin cá nhân.
            </p>
          )}
        </header>
        <ProblemNotice problem={problem} />
        {off && (
          <div
            role="status"
            className="space-y-2 rounded-control bg-warning-soft p-4 text-warning-text"
          >
            <p className="font-semibold">Trợ lý tạm thời không dùng được</p>
            <p>
              {WHY_OFF[status.unavailable_reason ?? ''] ??
                'Trợ lý đang tắt. Vui lòng liên hệ Ban quản lý.'}
            </p>
            <Link to="/tickets" className="inline-block min-h-12 py-3 underline">
              Gửi phản ánh cho Ban quản lý
            </Link>
          </div>
        )}
        <ol aria-label="Nội dung trò chuyện" aria-live="polite" className="space-y-4">
          {messages.map((m) => (
            <li key={m.id}>
              {m.role === 'user' ? (
                <div className="ml-auto max-w-xl rounded-control border border-line bg-wash p-3">
                  <p className="text-sm text-muted">Bạn</p>
                  <AnswerText text={m.content} />
                </div>
              ) : (
                <AnswerBlock
                  message={m}
                  model={status?.llm_model ?? null}
                  onVote={(v) => void vote(m.id, v)}
                />
              )}
            </li>
          ))}
        </ol>
        {note && <p role="status">{note}</p>}
        <div ref={end} />
        <form noValidate className="space-y-3" onSubmit={(e) => void submit(e)}>
          <TextArea
            label="Câu hỏi"
            maxLength={1000}
            value={question}
            disabled={Boolean(off)}
            error={missing ? 'Nhập câu hỏi trước khi gửi.' : undefined}
            onChange={(e) => {
              setQuestion(e.target.value);
              setMissing(false);
            }}
          />
          <Button type="submit" disabled={busy || Boolean(off)}>
            {busy ? 'Đang tìm câu trả lời…' : 'Hỏi'}
          </Button>
        </form>
      </section>
    </main>
  );
}

function AnswerBlock({
  message,
  model,
  onVote,
}: {
  message: Message;
  model: string | null;
  onVote: (v: 'up' | 'down') => void;
}) {
  return (
    <article
      aria-label="Câu trả lời của trợ lý"
      className="max-w-2xl space-y-3 rounded-control border border-line bg-surface p-4"
    >
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-muted">Trợ lý</p>
        <StatusBadge>
          {message.mode === 'llm' ? (model ? `Gemini · ${model}` : 'AI nâng cao') : 'Chế độ cơ bản'}
        </StatusBadge>
        {message.general && <StatusBadge tone="warning">Tham khảo chung</StatusBadge>}
        {message.outcome === 'refused' && (
          <StatusBadge tone="warning">Chưa trả lời được</StatusBadge>
        )}
        {message.tools.map((t) => (
          <StatusBadge key={t} tone="success">
            Tra {TOOL[t] ?? t}
          </StatusBadge>
        ))}
      </div>
      <AnswerText text={message.content} />
      {message.citations.length > 0 && (
        <div>
          <h3 className="font-semibold">Nguồn trích dẫn</h3>
          <ol className="mt-1 space-y-1">
            {message.citations.map((c) => (
              <li key={c.n}>
                [{c.n}] {c.title}
                {c.label ? <span className="text-muted"> · {c.label}</span> : null}
              </li>
            ))}
          </ol>
        </div>
      )}
      <div
        className="flex flex-wrap items-center gap-2"
        role="group"
        aria-label="Đánh giá câu trả lời"
      >
        <Button
          variant="secondary"
          aria-pressed={message.feedback === 'up'}
          aria-label="Câu trả lời hữu ích"
          onClick={() => onVote('up')}
        >
          👍 Hữu ích
        </Button>
        <Button
          variant="secondary"
          aria-pressed={message.feedback === 'down'}
          aria-label="Câu trả lời chưa đúng"
          onClick={() => onVote('down')}
        >
          👎 Chưa đúng
        </Button>
        {message.feedback === 'down' && (
          <span className="text-muted">Đã gửi cho Ban quản lý bổ sung câu trả lời chuẩn.</span>
        )}
      </div>
    </article>
  );
}
