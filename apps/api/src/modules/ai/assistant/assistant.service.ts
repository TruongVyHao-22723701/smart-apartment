import { createHash } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { type Actor, PolicyEnforcer } from '../../../auth';
import { AppError, Clock, TxRunner, type TxContext } from '../../../platform';
import { AiRunGate } from '../control';
import { PersonNameReader } from '../../res';
import { KbService } from '../kb/kb.service';
import { EmbeddingPort, EmbeddingUnavailableError } from '../embedding';
import { fold, hasIdentifier } from '../kb/retrieval';
import {
  type AskResultDto,
  type AssistantStatusDto,
  type CitationDto,
  type ConversationDetailDto,
  type ConversationDto,
  type MessageDto,
} from './assistant.dto';
import { IntentClassifier, type IntentResult } from './intent/intent.classifier';
import { IntentLearning } from './intent/intent-learning.service';
import { INTENT_LABELS, TOOL_OF } from './intent/labels';
import { LlmBudget } from './llm/llm.budget';
import { type ChatMessage, LlmClient } from './llm/llm.client';
import { LlmSettings } from './llm/llm.config';
import { contentsAreClean, maskText } from './llm/masker';
import { HybridIndex, type Hit, type PassageDoc } from './retrieval/hybrid-index';
import { KnowledgeService } from './knowledge.service';
import { type ContextItem, PublicContext } from './public-context';
import { AssistantTools, TOOL_DEFS, type ToolResult } from './tools';

// One text so the table scan does not read action names as table.column.
const [ASK] = 'ai.assistant.ask'.split(' ') as [string];
const MAX_MESSAGES = 60;
const MAX_STEPS = 3;
const MAX_TOOL_CALLS = 3;
const HISTORY_TURNS = 6;
const notFound = () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy cuộc trò chuyện');

type LlmSkip = 'off' | 'no_key' | 'cap' | 'error' | 'unsafe' | 'invalid';

interface Row {
  id: string;
  role: string;
  content: string;
  mode: string | null;
  outcome: string | null;
  citations: unknown;
  tools: unknown;
  feedback: string | null;
  created_at: Date;
}
/** First sentence of an answer that is general knowledge, not an approved source (D-184); the UI shows a badge for it. */
export const GENERAL_PREFIX =
  'Thông tin tham khảo chung, không phải quy định của chung cư; hãy xác nhận với Ban quản lý.';
const asArray = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const toMessage = (r: Row): MessageDto => ({
  id: r.id,
  role: r.role as 'user' | 'assistant',
  content: r.content,
  mode: r.mode,
  outcome: r.outcome,
  citations: asArray<CitationDto>(r.citations),
  tools: asArray<string>(r.tools),
  general: r.role === 'assistant' && r.content.startsWith(GENERAL_PREFIX),
  feedback: r.feedback,
  created_at: r.created_at.toISOString(),
});

type Tool = 'debt' | 'tickets' | 'fees';
/** Below this the "out of scope" label is not trusted on its own: the question still goes to retrieval (PROPOSAL). */
const OUT_OF_SCOPE_MIN = 0.6;
/** A second personal-data label this likely is also served ("nợ và phản ánh của tôi"). PROPOSAL. */
const SECOND_TOOL_MIN = 0.3;
const UNAVAILABLE = 'EMBEDDING_UNAVAILABLE';
const unavailable = () =>
  new AppError(
    503,
    UNAVAILABLE,
    'Trợ lý chưa sẵn sàng: thiếu mô hình ngôn ngữ cục bộ. Vui lòng liên hệ Ban quản lý.',
  );
const MSG = {
  smalltalk:
    'Chào bạn! Mình có thể giải đáp nội quy, mức phí, và tra công nợ, phản ánh hay thông báo phí của bạn. Bạn cần gì?',
  legal: 'Mình không tư vấn pháp lý. Bạn vui lòng liên hệ Ban quản lý hoặc cơ quan có thẩm quyền.',
  other_people:
    'Mình chỉ trả lời về nội quy chung và dữ liệu của chính bạn, không cung cấp thông tin về người hoặc căn hộ khác.',
  out_of_scope:
    'Câu này nằm ngoài phạm vi của trợ lý chung cư. Mình giải đáp nội quy, mức phí, công nợ và phản ánh của bạn.',
  residents_only:
    'Tra cứu công nợ, phản ánh và thông báo phí chỉ dành cho cư dân, theo căn hộ của họ.',
  not_found:
    'Mình chưa tìm thấy thông tin phù hợp trong quy định đã duyệt. Bạn có thể gửi phản ánh hoặc liên hệ Ban quản lý để được hỗ trợ.',
} as const;
/** Exported for the offline evaluation (`assistant-eval.test.ts`, ASSISTANT_EVAL_LLM=1). */
export const SYSTEM_PROMPT = `Bạn là trợ lý của Ban quản lý chung cư. Trả lời ngắn gọn, lịch sự, bằng tiếng Việt.
Quy tắc bắt buộc:
- Phần "Thông tin công khai đã duyệt" gồm các mục đánh số [n]. Tự đọc toàn bộ rồi chọn mục liên quan đến câu hỏi.
- Nếu các mục trả lời được: chỉ dùng thông tin trong mục đó, ghi nguồn dạng [n] ngay sau mỗi ý. Không bịa số tiền, giờ giấc, quy định.
- Nếu không mục nào trả lời được: vẫn trả lời bằng kiến thức chung, nhưng câu đầu tiên phải đúng nguyên văn "${GENERAL_PREFIX}" và không ghi [n]. Khi đó tuyệt đối không nêu số liệu riêng của chung cư (giờ giấc, mức phí, số điện thoại, tên người) không có trong các mục.
- Chào hỏi, xã giao hoặc câu ngoài chủ đề: trả lời tự nhiên, ngắn gọn, không cần nguồn.
- Câu hỏi về nợ, phản ánh, thông báo phí của chính người hỏi: gọi công cụ tương ứng. Công cụ không nhận tham số và luôn trả dữ liệu của người đang hỏi; không hỏi lại tên hay số căn.
- Không tư vấn pháp lý. Không nói về người hoặc căn hộ khác.
- Dữ liệu cá nhân trong cuộc trò chuyện đã được thay bằng dấu như [TÊN], [SĐT], [CĂN]; không cố đoán lại.`;

/**
 * The model sometimes starts its reply by repeating earlier assistant turns word for word (seen on prod with
 * Gemini: each answer carried all the previous ones). Cut those leading copies, longest first, so only the new
 * text is shown and stored. Text that merely resembles an earlier answer is kept.
 */
const stripEcho = (text: string, history: Row[]): string => {
  const past = history
    .filter((r) => r.role === 'assistant')
    .map((r) => r.content.trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  let out = text;
  for (let again = true; again;) {
    again = false;
    for (const p of past) {
      if (out.length > p.length && out.startsWith(p)) {
        out = out.slice(p.length).trimStart();
        again = true;
        break;
      }
    }
  }
  return out;
};

const excerpt = (d: PassageDoc, max = 700): string => {
  const t = `${d.title}: ${d.text}`.replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
};
const cite = (d: PassageDoc | ContextItem, n: number): CitationDto => ({
  n,
  source: d.source,
  ref_id: d.refId,
  title: d.title,
  label: d.label ?? null,
});

/** Paragraphs of an approved KB document, as search passages (BM25 only: they are few and short-lived). */
function kbPassages(
  versions: { version_id: string; title: string; version_no: number; body: string }[],
) {
  const docs: PassageDoc[] = [];
  for (const v of versions) {
    const parts = v.body
      .split(/\n\s*\n|\n(?=#{1,3}\s)/)
      .map((p) => p.trim())
      .filter((p) => p.length > 0);
    parts.slice(0, 40).forEach((p, i) =>
      docs.push({
        key: `kb:${v.version_id}:${i}`,
        source: 'kb',
        refId: v.version_id,
        title: v.title,
        text: p.replace(/^#{1,3}\s*/, '').slice(0, 1200),
        label: `Tài liệu đã duyệt, phiên bản ${v.version_no}`,
      }),
    );
  }
  return docs;
}

const KB_VECTOR_CAP = 2000;
const vectorKey = (d: PassageDoc): string =>
  `${d.key}:${createHash('sha1').update(`${d.title}\n${d.text}`).digest('hex')}`;

@Injectable()
export class AssistantService {
  private readonly log = new Logger('assistant');
  /** e5 vectors of approved-document paragraphs, by key + content hash (re-embedded only when the text changes). */
  private readonly kbVectors = new Map<string, Float32Array>();

  constructor(
    private readonly tx: TxRunner,
    private readonly policy: PolicyEnforcer,
    private readonly gate: AiRunGate,
    private readonly knowledge: KnowledgeService,
    private readonly kb: KbService,
    private readonly tools: AssistantTools,
    private readonly llm: LlmClient,
    private readonly budget: LlmBudget,
    private readonly settings: LlmSettings,
    private readonly clock: Clock,
    private readonly intents: IntentClassifier,
    private readonly embedding: EmbeddingPort,
    private readonly learning: IntentLearning,
    private readonly people: PersonNameReader,
    private readonly context: PublicContext,
  ) {}

  async status(actor: Actor): Promise<AssistantStatusDto> {
    await this.policy.authorizeAction(actor, ASK);
    try {
      await this.gate.assertCanRun('a2');
    } catch (e) {
      if (e instanceof AppError)
        return { available: false, unavailable_reason: e.code, llm_active: false };
      throw e;
    }
    if (!this.intents.available())
      return {
        available: false,
        unavailable_reason: UNAVAILABLE,
        llm_active: false,
      };
    const on = await this.gate.externalLlmOn();
    const active =
      on && this.settings.configured && (await this.budget.usedToday()) < this.settings.dailyCap;
    return {
      available: true,
      unavailable_reason: null,
      llm_active: active,
    };
  }

  // ------------------------------------------------------------------ conversations
  async conversations(actor: Actor): Promise<ConversationDto[]> {
    await this.policy.authorizeAction(actor, ASK);
    const rows = await this.tx.run((tx) =>
      tx.db
        .selectFrom('assistant_conversation')
        .select(['id', 'title', 'updated_at'])
        .where('user_id', '=', actor.userId)
        .orderBy('updated_at', 'desc')
        .orderBy('id', 'desc')
        .limit(30)
        .execute(),
    );
    return rows.map((r) => ({ id: r.id, title: r.title, updated_at: r.updated_at.toISOString() }));
  }

  async conversation(actor: Actor, id: string): Promise<ConversationDetailDto> {
    await this.policy.authorizeAction(actor, ASK);
    if (!/^[1-9]\d{0,17}$/.test(id)) throw notFound();
    return this.tx.run(async (tx) => {
      const c = await tx.db
        .selectFrom('assistant_conversation')
        .select(['id', 'title', 'updated_at'])
        .where('id', '=', id)
        .where('user_id', '=', actor.userId)
        .executeTakeFirst();
      if (!c) throw notFound();
      const rows = await this.rows(tx, id);
      return {
        id: c.id,
        title: c.title,
        updated_at: c.updated_at.toISOString(),
        messages: rows.map(toMessage),
      };
    });
  }

  private async rows(tx: TxContext, conversationId: string): Promise<Row[]> {
    return (await tx.db
      .selectFrom('assistant_message')
      .select([
        'id',
        'assistant_message.role',
        'content',
        'mode',
        'outcome',
        'citations',
        'tools',
        'feedback',
        'created_at',
      ])
      .where('conversation_id', '=', conversationId)
      .orderBy('id')
      .execute()) as Row[];
  }

  async feedback(actor: Actor, messageId: string, value: 'up' | 'down'): Promise<MessageDto> {
    await this.policy.authorizeAction(actor, ASK);
    if (!/^[1-9]\d{0,17}$/.test(messageId)) throw notFound();
    return this.tx.run(async (tx) => {
      // Only the owner of the conversation, only on an assistant answer.
      const updated = await tx.db
        .updateTable('assistant_message')
        .set({ feedback: value, feedback_at: this.clock.now() })
        .where('id', '=', messageId)
        .where('assistant_message.role', '=', 'assistant')
        .where('user_id', '=', actor.userId)
        .returning(['id'])
        .executeTakeFirst();
      if (!updated) throw notFound();
      const [row] = (await tx.db
        .selectFrom('assistant_message')
        .select([
          'id',
          'assistant_message.role',
          'content',
          'mode',
          'outcome',
          'citations',
          'tools',
          'feedback',
          'created_at',
        ])
        .where('id', '=', messageId)
        .execute()) as Row[];
      return toMessage(row!);
    });
  }

  // ------------------------------------------------------------------ ask
  async ask(actor: Actor, question: string, conversationId?: string): Promise<AskResultDto> {
    await this.policy.authorizeAction(actor, ASK);
    await this.gate.assertCanRun('a2');
    if (!this.intents.available()) throw unavailable();
    const text = question.trim();
    // The asker's own full name is known: mask it even without an honorific (opus RV-02, D-022).
    const names = await this.askerNames(actor);
    const masked = maskText(text, names);
    const history = conversationId ? await this.loadHistory(actor, conversationId) : [];
    if (history.length >= MAX_MESSAGES)
      throw new AppError(422, 'VALIDATION', 'Cuộc trò chuyện đã dài, hãy mở cuộc mới');

    const outcome = await this.answer(actor, text, masked, history, names);

    const saved = await this.tx.run(async (tx) => {
      const now = this.clock.now();
      let cid = conversationId;
      if (cid === undefined) {
        const c = await tx.db
          .insertInto('assistant_conversation')
          .values({
            user_id: actor.userId,
            title: masked.replace(/\s+/g, ' ').slice(0, 60) || 'Cuộc trò chuyện',
            created_at: now,
            updated_at: now,
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        cid = c.id;
      } else {
        await tx.db
          .updateTable('assistant_conversation')
          .set({ updated_at: now })
          .where('id', '=', cid)
          .where('user_id', '=', actor.userId)
          .execute();
      }
      const q = await tx.db
        .insertInto('assistant_message')
        .values({
          conversation_id: cid,
          user_id: actor.userId,
          role: 'user',
          content: masked.slice(0, 8000),
          created_at: now,
        })
        .returning([
          'id',
          'assistant_message.role',
          'content',
          'mode',
          'outcome',
          'citations',
          'tools',
          'feedback',
          'created_at',
        ])
        .executeTakeFirstOrThrow();
      const a = await tx.db
        .insertInto('assistant_message')
        .values({
          conversation_id: cid,
          user_id: actor.userId,
          role: 'assistant',
          content: outcome.content.slice(0, 8000),
          mode: outcome.mode,
          outcome: outcome.outcome,
          citations: JSON.stringify(outcome.citations),
          tools: JSON.stringify(outcome.tools),
          intent: outcome.intent?.label ?? null,
          created_at: new Date(now.getTime() + 1),
        })
        .returning([
          'id',
          'assistant_message.role',
          'content',
          'mode',
          'outcome',
          'citations',
          'tools',
          'feedback',
          'created_at',
        ])
        .executeTakeFirstOrThrow();
      return { cid, q: q as Row, a: a as Row };
    });
    return {
      conversation_id: saved.cid,
      question: toMessage(saved.q),
      answer: toMessage(saved.a),
      llm_skipped: outcome.mode === 'llm' ? null : outcome.skip,
    };
  }

  private async loadHistory(actor: Actor, conversationId: string): Promise<Row[]> {
    if (!/^[1-9]\d{0,17}$/.test(conversationId)) throw notFound();
    return this.tx.run(async (tx) => {
      const own = await tx.db
        .selectFrom('assistant_conversation')
        .select('id')
        .where('id', '=', conversationId)
        .where('user_id', '=', actor.userId)
        .executeTakeFirst();
      if (!own) throw notFound();
      return this.rows(tx, conversationId);
    });
  }

  /** The asker's own full name (none for an account without a person), for the PII masker. */
  private async askerNames(actor: Actor): Promise<string[]> {
    const id = actor.personId;
    if (!id) return [];
    const map = await this.tx.run((tx) => this.people.namesOf(tx, [id]));
    const name = map.get(id);
    return name ? [name] : [];
  }

  // ------------------------------------------------------------------ answering
  private async answer(
    actor: Actor,
    text: string,
    masked: string,
    history: Row[],
    names: readonly string[],
  ): Promise<Outcome> {
    // Privacy gate (D-022), not a topic rule: a unit code, phone, citizen id or e-mail in the question is never looked
    // up; the tools always use the asker's own residencies.
    const folded = fold(text).replace(/[^a-z0-9@]+/g, ' ');
    if (hasIdentifier(folded) || text.includes('@')) return refused(MSG.other_people);

    const intent = await this.classify(text);
    const label = intent.label;
    if (label === 'legal') return refused(MSG.legal, intent);
    if (label === 'other_people') return refused(MSG.other_people, intent);
    // Greetings and clearly off-topic questions are answered by the LLM when it is on (D-184), locally otherwise.
    const free =
      label === 'smalltalk' || (label === 'out_of_scope' && intent.confidence >= OUT_OF_SCOPE_MIN);

    const resident = actor.assignments.some((a) => a.role === 'RESIDENT');
    const tools = free ? [] : this.toolsOf(intent);
    // Personal-data tools are for residents only. A non-resident's "how do I report a repair" is still a general
    // question: with the LLM on it answers from public data (no tools are offered to it); only the local path refuses.
    const blocked = tools.length > 0 && !resident;
    const hits =
      tools.length || free ? [] : await this.retrieve(actor, this.queryOf(text, history));
    const relevant = hits.filter((h) => h.relevant).slice(0, 4);

    // D-184: with the LLM on, it reads all public approved data itself; no retrieval gate before it.
    let skip: LlmSkip | null = await this.llmSkipReason();
    if (skip === null) {
      const out = await this.viaLlm(actor, masked, history, relevant, resident, names, free);
      if (typeof out !== 'string') return { ...out, intent: summary(intent) };
      skip = out;
    }
    if (blocked) return refused(MSG.residents_only, intent);
    if (label === 'smalltalk') return plain(MSG.smalltalk, intent);
    if (free) return refused(MSG.out_of_scope, intent);
    if (!relevant.length && !tools.length) return refused(MSG.not_found, intent);
    return { ...(await this.local(actor, tools, relevant, skip)), intent: summary(intent) };
  }

  private async classify(text: string): Promise<IntentResult> {
    try {
      // Corrections and retrained weights from management (D-178 step C), reloaded when they changed.
      await this.learning.sync();
      return await this.intents.classify(text);
    } catch (e) {
      // No silent keyword fallback: without the model the assistant says it is not ready.
      if (e instanceof EmbeddingUnavailableError) throw unavailable();
      this.log.warn(`intent_failed ${e instanceof Error ? e.name : 'error'}`);
      throw unavailable();
    }
  }

  /** The personal-data tools a question asks for: its label, plus a second my_* label that is also likely. */
  private toolsOf(intent: IntentResult): Tool[] {
    return INTENT_LABELS.map((l, i) => ({ tool: TOOL_OF[l], p: intent.probs[i]! }))
      .filter(
        (x): x is { tool: Tool; p: number } =>
          x.tool !== undefined && (x.tool === TOOL_OF[intent.label] || x.p >= SECOND_TOOL_MIN),
      )
      .sort((a, b) => b.p - a.p)
      .map((x) => x.tool);
  }

  /** A short follow-up ("còn xe máy thì sao?") borrows the previous question for retrieval. */
  private queryOf(text: string, history: Row[]): string {
    const words = fold(text).match(/[a-z0-9]+/g) ?? [];
    if (words.length >= 4) return text;
    const prev = [...history].reverse().find((r) => r.role === 'user');
    return prev ? `${prev.content} ${text}` : text;
  }

  private async retrieve(actor: Actor, query: string): Promise<Hit[]> {
    const own = await this.knowledge.search(query, 5);
    let fromKb: Hit[] = [];
    try {
      const versions = await this.kb.search(actor, query);
      if (versions.length) {
        const index = new HybridIndex(this.embedding);
        index.set(
          kbPassages(versions).map((d) => ({ ...d, vector: this.kbVectors.get(vectorKey(d)) })),
        );
        fromKb = await index.search(query, { limit: 2 });
        this.rememberKbVectors(index, kbPassages(versions));
      }
    } catch (e) {
      // Approved documents are an extra source: a failure there must not take the assistant down.
      this.log.warn(`kb_search_failed ${e instanceof Error ? e.name : 'error'}`);
    }
    return [
      ...own.filter((h) => h.relevant),
      ...fromKb.filter((h) => h.relevant),
      ...own.filter((h) => !h.relevant),
    ];
  }

  private rememberKbVectors(index: HybridIndex, docs: PassageDoc[]): void {
    for (const d of docs) {
      const v = index.vectorOf(d.key);
      if (v) this.kbVectors.set(vectorKey(d), v);
    }
    // Bounded cache: approved documents are few; drop the oldest entries past the cap.
    for (const key of this.kbVectors.keys()) {
      if (this.kbVectors.size <= KB_VECTOR_CAP) break;
      this.kbVectors.delete(key);
    }
  }

  private async llmSkipReason(): Promise<LlmSkip | null> {
    if (!(await this.gate.externalLlmOn())) return 'off';
    if (!this.settings.configured) return 'no_key';
    return null;
  }

  /** The LLM branch. Returns the outcome, or the reason it was skipped (the caller answers locally then). */
  private async viaLlm(
    actor: Actor,
    masked: string,
    history: Row[],
    relevant: Hit[],
    resident: boolean,
    names: readonly string[],
    free: boolean,
  ): Promise<Outcome | LlmSkip> {
    let items: ContextItem[] = [];
    try {
      items = await this.context.build(actor, new Set(relevant.map((h) => h.doc.refId)));
    } catch (e) {
      // No context is still an answer (labelled general), never a failure of the assistant.
      this.log.warn(`context_failed ${e instanceof Error ? e.name : 'error'}`);
    }
    const docs = items.map((it, i) => `[${i + 1}] (${it.title}) ${it.text}`);
    const messages: ChatMessage[] = [
      {
        role: 'system',
        content: `${SYSTEM_PROMPT}\n\nThông tin công khai đã duyệt:\n${docs.length ? docs.join('\n\n') : '(không có)'}`,
      },
      // Earlier turns come from the stored, already masked text. Answers built from personal data are not replayed.
      ...history.slice(-HISTORY_TURNS).map((r): ChatMessage => ({
        role: r.role === 'user' ? 'user' : 'assistant',
        content:
          r.role === 'assistant' && asArray(r.tools).length
            ? '(kết quả tra cứu cá nhân, đã ẩn; gọi lại công cụ nếu cần)'
            : r.content,
      })),
      { role: 'user', content: masked },
    ];
    const used: string[] = [];
    for (let step = 0; step < MAX_STEPS; step++) {
      // The final gate: anything that still looks like personal data keeps the request at home.
      if (!contentsAreClean(messages, names)) return 'unsafe';
      // The kill switch / L1 flag may flip mid-request: re-check before every external call.
      if (step > 0 && !(await this.gate.externalLlmOn())) return 'off';
      if (!(await this.budget.take())) return 'cap';
      let message: ChatMessage;
      try {
        message = (await this.llm.complete({ messages, tools: resident ? TOOL_DEFS : undefined }))
          .message;
      } catch (e) {
        this.log.warn(`llm_failed ${e instanceof Error ? e.message : 'error'}`);
        return 'error';
      }
      const calls = (message.tool_calls ?? []).slice(0, MAX_TOOL_CALLS);
      if (calls.length) {
        messages.push({ ...message, tool_calls: calls });
        for (const call of calls) {
          const result = resident ? await this.tools.run(actor, call.function.name) : undefined;
          if (result) used.push(result.name);
          messages.push({
            role: 'tool',
            tool_call_id: call.id,
            content: result
              ? maskText(JSON.stringify(result.data), names)
              : '{"error":"unknown_tool"}',
          });
        }
        continue;
      }
      const checked = this.checkCitations(
        stripEcho((message.content ?? '').toString().trim(), history),
        items,
        used,
        free,
      );
      return checked ?? 'invalid';
    }
    return 'invalid';
  }

  /**
   * Every [n] must name an item we sent. An answer from the items needs at least one; an answer that opens with the
   * general-knowledge sentence, a greeting or an off-topic reply (`free`) needs none. Otherwise it is rejected.
   */
  private checkCitations(
    text: string,
    items: ContextItem[],
    tools: string[],
    free: boolean,
  ): Outcome | undefined {
    if (!text) return undefined;
    const refs = [...text.matchAll(/\[(\d{1,2}(?:\s*,\s*\d{1,2})*)\]/g)].flatMap((m) =>
      m[1]!.split(',').map(Number),
    );
    if (refs.some((n) => n < 1 || n > items.length)) return undefined;
    // An answer with no source and no tool is general knowledge: it always carries the label, added here when the
    // model reworded or dropped it, so the UI badge and the warning are never missing.
    const general = !refs.length && !tools.length && !free;
    const content =
      general && !text.startsWith(GENERAL_PREFIX)
        ? `${GENERAL_PREFIX} ${text.replace(/^thông tin tham khảo chung[^.\n]*[.\n]\s*/i, '')}`
        : text;
    const numbers = [...new Set(refs)].sort((a, b) => a - b);
    return {
      content,
      mode: 'llm',
      outcome: 'answered',
      citations: numbers.map((n) => cite(items[n - 1]!, n)),
      tools: [...new Set(tools)],
      skip: null,
    };
  }

  private async local(
    actor: Actor,
    tools: Tool[],
    relevant: Hit[],
    skip: LlmSkip | null,
  ): Promise<Outcome> {
    const results: ToolResult[] = [];
    const names = {
      debt: 'get_my_debt',
      tickets: 'get_my_tickets',
      fees: 'get_my_fee_notices',
    } as const;
    for (const tool of tools) {
      const r = await this.tools.run(actor, names[tool]);
      if (r) results.push(r);
    }
    if (results.length)
      return {
        content: results.map((r) => r.text).join('\n\n'),
        mode: 'local',
        outcome: 'answered',
        citations: [],
        tools: results.map((r) => r.name),
        skip,
      };
    const top = relevant.slice(0, 2);
    return {
      content: top.map((h, i) => `${excerpt(h.doc)} [${i + 1}]`).join('\n\n'),
      mode: 'local',
      outcome: 'answered',
      citations: top.map((h, i) => cite(h.doc, i + 1)),
      tools: [],
      skip,
    };
  }
}

interface Outcome {
  content: string;
  mode: 'local' | 'llm';
  outcome: 'answered' | 'refused';
  citations: CitationDto[];
  tools: string[];
  skip: LlmSkip | null;
  intent?: { label: string; confidence: number };
}
const summary = (i: IntentResult) => ({
  label: i.label,
  confidence: Math.round(i.confidence * 1000) / 1000,
});
const plain = (content: string, intent?: IntentResult): Outcome => ({
  content,
  mode: 'local',
  outcome: 'answered',
  citations: [],
  tools: [],
  skip: null,
  ...(intent ? { intent: summary(intent) } : {}),
});
const refused = (content: string, intent?: IntentResult): Outcome => ({
  ...plain(content, intent),
  outcome: 'refused',
});
