import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import type { components } from '../../api/schema';
import { ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import {
  Button,
  DataRegion,
  Dialog,
  SelectField,
  StatusBadge,
  TextArea,
  TextField,
  formatVietnamDate,
  type DataState,
} from '../../ui';
import { useSession } from '../auth/session';
import { createSessionApi } from '../auth/session-api';
import { INTENT_NAMES, type Intent } from './intentNames';

type Item = components['schemas']['KnowledgeDto'];
type QueueItem = components['schemas']['QueueItemDto'];
type Kind = 'rule' | 'fee' | 'faq';
type Draft = { id?: string; kind: Kind; title: string; body: string; queueId?: string };

const KIND: Record<Kind, string> = { rule: 'Nội quy', fee: 'Phí', faq: 'Hỏi đáp' };
const EMPTY: Draft = { kind: 'faq', title: '', body: '' };

/**
 * Staff side of the assistant (D-173): knowledge entries are indexed as soon as they are saved, and a 👎 answer waits
 * in a queue until staff write the standard answer, which becomes a new entry. Questions in the queue are already
 * masked by the server. Buttons mirror ai.assistant.manage; the API decides.
 */
export function KnowledgePage() {
  const { user } = useSession();
  const allowed = user?.roles.some((r) => ['ADMIN_CSKH', 'BQL_HEAD'].includes(r.role_code));
  if (!user || !allowed) {
    return (
      <main className="p-6">
        <h1 className="text-4xl">Tri thức của trợ lý</h1>
        <p role="alert">Không có quyền quản lý tri thức của trợ lý.</p>
        <Link to="/" className="inline-block min-h-12 py-3 underline">
          Về trang chủ
        </Link>
      </main>
    );
  }
  return <Knowledge key={user.id} />;
}

function Knowledge() {
  const api = useMemo(() => createSessionApi(() => window.location.assign('/login')), []);
  const [tab, setTab] = useState<'items' | 'queue'>('items');
  const [items, setItems] = useState<Item[]>([]);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [state, setState] = useState<DataState>({ kind: 'loading' });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [message, setMessage] = useState('');
  const [missing, setMissing] = useState(false);
  const saving = useRef(false);
  const [labels, setLabels] = useState<Record<string, Intent>>({});

  const load = useCallback(async () => {
    setState({ kind: 'loading' });
    try {
      const [k, q] = await Promise.all([
        api.client.GET('/assistant/knowledge'),
        api.client.GET('/assistant/feedback-queue'),
      ]);
      setItems(k.data?.items ?? []);
      setQueue(q.data?.items ?? []);
      setState({ kind: 'ready' });
    } catch (err) {
      const p = problemOf(err, 'GET');
      setState({
        kind: 'error',
        message: p.message,
        requestId: p.requestId,
        onRetry: () => void load(),
      });
    }
  }, [api]);
  useEffect(() => {
    void load();
  }, [load]);

  function openDraft(next: Draft) {
    setProblem(null);
    setMissing(false);
    setDraft(next);
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!draft || saving.current) return;
    const title = draft.title.trim();
    const body = draft.body.trim();
    if (!title || !body) {
      setMissing(true);
      return;
    }
    saving.current = true;
    setPending(true);
    setProblem(null);
    try {
      if (draft.queueId)
        await api.client.POST('/assistant/feedback-queue/{id}/resolve', {
          params: { path: { id: draft.queueId } },
          body: { kind: draft.kind, title, body },
        });
      else if (draft.id)
        await api.client.PATCH('/assistant/knowledge/{id}', {
          params: { path: { id: draft.id } },
          body: { kind: draft.kind, title, body },
        });
      else
        await api.client.POST('/assistant/knowledge', { body: { kind: draft.kind, title, body } });
      setMessage('Đã lưu và lập chỉ mục. Trợ lý dùng được ngay.');
      setDraft(null);
      await load();
    } catch (err) {
      // The write may or may not have happened: say so, never claim success.
      setProblem(problemOf(err, 'POST'));
    } finally {
      saving.current = false;
      setPending(false);
    }
  }

  async function correctIntent(q: QueueItem) {
    const label = labels[q.message_id] ?? q.intent ?? 'rule_question';
    setProblem(null);
    try {
      await api.client.POST('/assistant/feedback-queue/{id}/intent', {
        params: { path: { id: q.message_id } },
        body: { label },
      });
      setMessage('Đã lưu nhãn ý định. Trợ lý dùng ngay cho câu tương tự.');
      await load();
    } catch (err) {
      setProblem(problemOf(err, 'POST'));
    }
  }

  async function toggle(item: Item) {
    setProblem(null);
    try {
      await api.client.PATCH('/assistant/knowledge/{id}', {
        params: { path: { id: item.id } },
        body: { active: !item.active },
      });
      setMessage(item.active ? 'Đã tắt mục tri thức.' : 'Đã bật lại mục tri thức.');
      await load();
    } catch (err) {
      setProblem(problemOf(err, 'PATCH'));
    }
  }

  return (
    <main className="mx-auto max-w-5xl space-y-6 p-4 lg:p-8">
      <Link
        to="/"
        className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
      >
        Về khu vực làm việc
      </Link>
      <h1 className="text-4xl">Tri thức của trợ lý</h1>
      <p className="text-muted">
        Chỉ ghi nội dung công khai (nội quy, mức phí, câu hỏi thường gặp). Không ghi tên, số điện
        thoại, mã căn hay số giấy tờ.
      </p>
      <div role="tablist" aria-label="Mục quản lý" className="flex gap-2">
        {(
          [
            ['items', `Mục tri thức (${items.length})`],
            ['queue', `Hàng chờ 👎 (${queue.length})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            role="tab"
            type="button"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`min-h-12 rounded-control border px-4 ${
              tab === key ? 'border-ink bg-wash font-semibold' : 'border-line bg-surface'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      <ProblemNotice problem={draft ? null : problem} />
      {message && <p role="status">{message}</p>}
      <DataRegion state={state}>
        {tab === 'items' ? (
          <section aria-label="Mục tri thức" className="space-y-3">
            <Button onClick={() => openDraft(EMPTY)}>Thêm mục tri thức</Button>
            {items.length === 0 ? (
              <p>Chưa có mục tri thức nào. Trợ lý vẫn trả lời từ tài liệu hỏi đáp đã duyệt.</p>
            ) : (
              <ul className="divide-y divide-line">
                {items.map((i) => (
                  <li key={i.id} className="space-y-2 py-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-xl">{i.title}</h2>
                      <StatusBadge>{KIND[i.kind]}</StatusBadge>
                      <StatusBadge tone={i.active ? 'success' : 'neutral'}>
                        {i.active ? 'Đang dùng' : 'Đã tắt'}
                      </StatusBadge>
                      {!i.indexed && (
                        <StatusBadge tone="warning">Chưa sẵn sàng để tìm kiếm</StatusBadge>
                      )}
                      {i.source === 'feedback' && <StatusBadge>Từ phản hồi 👎</StatusBadge>}
                    </div>
                    <p className="whitespace-pre-wrap break-words">{i.body}</p>
                    <p className="text-sm text-muted">
                      Cập nhật {formatVietnamDate(i.updated_at, true)}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="secondary"
                        onClick={() =>
                          openDraft({ id: i.id, kind: i.kind, title: i.title, body: i.body })
                        }
                      >
                        Sửa
                      </Button>
                      <Button variant="secondary" onClick={() => void toggle(i)}>
                        {i.active ? 'Tắt mục này' : 'Bật lại'}
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : (
          <section aria-label="Hàng chờ 👎" className="space-y-3">
            {queue.length === 0 ? (
              <p>Không có câu trả lời nào đang chờ.</p>
            ) : (
              <ul className="divide-y divide-line">
                {queue.map((q) => (
                  <li key={q.message_id} className="space-y-2 py-4">
                    <p className="text-sm text-muted">{formatVietnamDate(q.feedback_at, true)}</p>
                    <p>
                      <span className="font-semibold">Câu hỏi (đã che thông tin cá nhân): </span>
                      {q.question}
                    </p>
                    <p className="whitespace-pre-wrap break-words">
                      <span className="font-semibold">Trợ lý đã trả lời: </span>
                      {q.answer}
                    </p>
                    <p className="text-sm">
                      <span className="font-semibold">Ý định mô hình hiểu: </span>
                      {q.intent ? INTENT_NAMES[q.intent] : 'Không rõ'}
                      {q.corrected_intent ? (
                        <>
                          {' '}
                          →{' '}
                          <StatusBadge tone="success">
                            {INTENT_NAMES[q.corrected_intent]}
                          </StatusBadge>
                        </>
                      ) : null}
                    </p>
                    {q.corrected_intent ? null : (
                      <div className="flex flex-wrap items-end gap-2">
                        <SelectField
                          label="Ý định đúng"
                          value={labels[q.message_id] ?? q.intent ?? 'rule_question'}
                          onChange={(e) =>
                            setLabels({ ...labels, [q.message_id]: e.target.value as Intent })
                          }
                        >
                          {(Object.keys(INTENT_NAMES) as Intent[]).map((l) => (
                            <option key={l} value={l}>
                              {INTENT_NAMES[l]}
                            </option>
                          ))}
                        </SelectField>
                        <Button variant="secondary" onClick={() => void correctIntent(q)}>
                          Lưu nhãn ý định
                        </Button>
                      </div>
                    )}
                    <Button
                      onClick={() =>
                        openDraft({
                          kind: 'faq',
                          title: q.question,
                          body: '',
                          queueId: q.message_id,
                        })
                      }
                    >
                      Viết câu trả lời chuẩn
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </DataRegion>
      <Dialog
        open={Boolean(draft)}
        title={
          draft?.queueId
            ? 'Câu trả lời chuẩn'
            : draft?.id
              ? 'Sửa mục tri thức'
              : 'Thêm mục tri thức'
        }
        busy={pending}
        onClose={() => {
          if (!pending) setDraft(null);
        }}
      >
        {draft && (
          <form noValidate className="space-y-3" onSubmit={(e) => void save(e)}>
            <SelectField
              label="Loại"
              value={draft.kind}
              onChange={(e) => setDraft({ ...draft, kind: e.target.value as Kind })}
            >
              {(Object.keys(KIND) as Kind[]).map((k) => (
                <option key={k} value={k}>
                  {KIND[k]}
                </option>
              ))}
            </SelectField>
            <TextField
              label="Tiêu đề"
              maxLength={200}
              value={draft.title}
              error={missing && !draft.title.trim() ? 'Nhập tiêu đề.' : undefined}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            />
            <TextArea
              label="Nội dung"
              rows={6}
              maxLength={4000}
              value={draft.body}
              error={missing && !draft.body.trim() ? 'Nhập nội dung.' : undefined}
              onChange={(e) => setDraft({ ...draft, body: e.target.value })}
            />
            <ProblemNotice problem={problem} />
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={pending}>
                {pending ? 'Đang lưu…' : 'Lưu và lập chỉ mục'}
              </Button>
              <Button variant="secondary" disabled={pending} onClick={() => setDraft(null)}>
                Đóng
              </Button>
            </div>
          </form>
        )}
      </Dialog>
    </main>
  );
}
