import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import type { components } from '../../api/schema';
import { ApiProblem, ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import { Button, TextArea } from '../../ui';
import { useSession } from '../auth/session';
import { createSessionApi } from '../auth/session-api';
import { AnswerText } from './AnswerText';

type Answer = components['schemas']['FaqAnswerDto'];

const REFUSED: Record<string, string> = {
  legal: 'Trợ lý không trả lời câu hỏi pháp lý.',
  private_data: 'Trợ lý không trả lời câu hỏi về dữ liệu cá nhân, công nợ hay căn hộ cụ thể.',
  insufficient_evidence: 'Chưa có căn cứ trong tài liệu đã duyệt.',
  source_no_longer_visible: 'Nguồn vừa thay đổi. Vui lòng hỏi lại.',
  ai_disabled: 'Hỏi đáp tự động đang tắt.',
  ai_unavailable: 'Hỏi đáp tự động tạm thời không dùng được.',
};

/** UF-R10 / RS-22 (A2, DEMO-08): an answer always carries its sources; otherwise the resident is sent to BQL. */
export function FaqPage() {
  const { user } = useSession();
  if (!user?.roles.some((r) => r.role_code === 'RESIDENT')) {
    return (
      <main className="p-6">
        <h1 className="text-4xl">Hỏi đáp dành cho cư dân</h1>
        <Link
          to="/"
          className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
        >
          Về trang chủ
        </Link>
      </main>
    );
  }
  return <Faq key={user.id} />;
}

function Faq() {
  const api = useMemo(() => createSessionApi(() => window.location.assign('/login')), []);
  const [question, setQuestion] = useState('');
  const [asked, setAsked] = useState('');
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [stopped, setStopped] = useState(false);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const text = question.trim();
    if (busy) return;
    if (!text) {
      setMissing(true);
      return;
    }
    setBusy(true);
    setProblem(null);
    setAnswer(null);
    setStopped(false);
    try {
      const { data } = await api.client.POST('/ai/faq/ask', { body: { question: text } });
      if (data) {
        setAsked(text);
        setAnswer(data);
      }
    } catch (error) {
      if (error instanceof ApiProblem && error.code === 'AI_STOPPED') setStopped(true);
      // Asking changes nothing the resident relies on, so never say "unknown whether it was saved".
      else
        setProblem(
          error instanceof ApiProblem && error.status >= 500
            ? {
                message: 'Chưa lấy được câu trả lời. Vui lòng thử lại.',
                requestId: error.problem.requestId,
              }
            : problemOf(error, 'GET'),
        );
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto max-w-2xl space-y-6 p-4 lg:p-8">
      <header>
        <Link
          to="/"
          className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
        >
          Về trang chủ
        </Link>
        <h1 className="mt-2 text-4xl">Hỏi đáp nội quy</h1>
        <p className="text-muted">
          Trả lời trích từ tài liệu đã được Ban quản lý duyệt. Không nhập thông tin cá nhân vào câu
          hỏi.
        </p>
      </header>
      <form noValidate className="space-y-3" onSubmit={(e) => void submit(e)}>
        <TextArea
          label="Câu hỏi"
          maxLength={1000}
          value={question}
          error={missing ? 'Nhập câu hỏi trước khi gửi.' : undefined}
          onChange={(e) => {
            setQuestion(e.target.value);
            setMissing(false);
          }}
        />
        <Button type="submit" disabled={busy}>
          {busy ? 'Đang tìm câu trả lời…' : 'Hỏi'}
        </Button>
      </form>
      <ProblemNotice problem={problem} />
      {stopped && (
        <Handoff title="Trợ lý AI đang tạm dừng" text="Vui lòng liên hệ Ban quản lý (BQL)." />
      )}
      {answer?.status === 'refused' && (
        <Handoff
          title={REFUSED[answer.reason ?? ''] ?? 'Chưa trả lời được câu hỏi này.'}
          text={answer.handoff}
        />
      )}
      {answer?.status === 'answered' && (
        <section aria-labelledby="answer-h" aria-live="polite" className="space-y-4">
          <h2 id="answer-h" className="text-2xl">
            Trả lời
          </h2>
          <p className="text-muted">Câu hỏi: {asked}</p>
          <div className="rounded-control border border-line bg-surface p-4">
            <AnswerText text={answer.answer ?? ''} />
          </div>
          <h3 className="font-semibold">Nguồn trích dẫn</h3>
          <ol className="space-y-3">
            {answer.citations.map((c) => (
              <li
                key={`${c.version_id}-${c.section}`}
                className="rounded-control border border-line bg-surface p-4"
              >
                <p className="font-medium">
                  {c.title} ({c.code})
                </p>
                <p className="text-muted">
                  Mục {c.section} · Phiên bản {c.version_no}
                </p>
                <details className="mt-2">
                  <summary className="min-h-12 cursor-pointer py-3 text-accent-strong">
                    Xem đoạn trích
                  </summary>
                  <blockquote className="border-l-4 border-line pl-3">
                    <AnswerText text={c.quote} />
                  </blockquote>
                </details>
              </li>
            ))}
          </ol>
        </section>
      )}
    </main>
  );
}

/** Refusal or stop: say why and where to go. No ticket is created automatically. */
function Handoff({ title, text }: { title: string; text: string }) {
  return (
    <div role="status" className="space-y-2 rounded-control bg-warning-soft p-4 text-warning-text">
      <p className="font-semibold">{title}</p>
      <p>{text}</p>
      <Link to="/tickets" className="inline-block min-h-12 py-3 underline">
        Gửi phản ánh cho Ban quản lý
      </Link>
    </div>
  );
}
