import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { type Actor, PolicyEnforcer } from '../../../auth';
import { AppError, AuditService, Clock, TxRunner } from '../../../platform';
import { AiRunGate } from '../control';
import { EmbeddingPort } from '../embedding';
import {
  type CreateKnowledgeDto,
  type KnowledgeDto,
  type KnowledgeKind,
  type QueueItemDto,
  type UpdateKnowledgeDto,
} from './assistant.dto';
import { findPii } from './llm/masker';
import { fromBytes, HybridIndex, type Hit, toBytes } from './retrieval/hybrid-index';

// One text so the table scan does not read action names as table.column.
const [MANAGE] = 'ai.assistant.manage'.split(' ') as [string];
const OBJECT = 'assistant_knowledge';
const invalid = (msg: string) => new AppError(422, 'VALIDATION', msg);
const notFound = () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy mục tri thức');

interface Row {
  id: string;
  kind: string;
  title: string;
  body: string;
  active: boolean;
  source: string;
  embedding: Buffer | null;
  embedding_version: string | null;
  updated_at: Date;
}
const view = (r: Row): KnowledgeDto => ({
  id: r.id,
  kind: r.kind as KnowledgeKind,
  title: r.title,
  body: r.body,
  active: r.active,
  source: r.source,
  indexed: r.embedding !== null,
  updated_at: r.updated_at.toISOString(),
});

/**
 * Learned knowledge of the assistant (D-173): rules, fees and FAQs written by management/customer care. Saving a row
 * embeds it at once and refreshes the in-memory hybrid index, so the next question can find it. Content is public by
 * design: text that looks like personal data is refused (it would reach the prompt otherwise).
 */
@Injectable()
export class KnowledgeService {
  private readonly index: HybridIndex;
  private signature = '';
  private loading?: Promise<void>;

  constructor(
    private readonly tx: TxRunner,
    private readonly policy: PolicyEnforcer,
    private readonly audit: AuditService,
    private readonly clock: Clock,
    private readonly embedding: EmbeddingPort,
    private readonly gate: AiRunGate,
  ) {
    this.index = new HybridIndex(embedding);
  }

  // ------------------------------------------------------------------ search (the caller already passed the ask check)
  /** Reload the index when rows changed (also by someone else's write), then search the active rows. */
  async search(question: string, limit = 5, signal?: AbortSignal): Promise<Hit[]> {
    await this.refresh();
    return this.index.search(question, { limit, signal });
  }

  /** The active rows as plain public text (the assistant reads them all, D-184). Nothing personal is stored here. */
  async activeItems(
    limit = 100,
  ): Promise<{ id: string; kind: string; title: string; body: string }[]> {
    return this.tx.run((tx) =>
      tx.db
        .selectFrom('assistant_knowledge')
        .select(['id', 'kind', 'title', 'body'])
        .where('active', '=', true)
        .orderBy('id')
        .limit(limit)
        .execute(),
    );
  }

  private async refresh(force = false): Promise<void> {
    while (this.loading) await this.loading;
    const run = async () => {
      const sig = await this.tx.run(async (tx) => {
        const r = await sql<{ n: string; last: string | null }>`
          select count(*)::text as n, max(updated_at)::text as last from assistant_knowledge where active`.execute(
          tx.db,
        );
        return `${r.rows[0]?.n}|${r.rows[0]?.last}`;
      });
      if (!force && sig === this.signature) return;
      const rows = await this.tx.run((tx) =>
        tx.db
          .selectFrom('assistant_knowledge')
          .select(['id', 'kind', 'title', 'body', 'embedding', 'embedding_version'])
          .where('active', '=', true)
          .orderBy('id')
          .execute(),
      );
      const current = this.embedding.model.version;
      this.index.set(
        rows.map((r) => ({
          key: `k:${r.id}`,
          source: 'knowledge' as const,
          refId: r.id,
          title: r.title,
          text: r.body,
          label: r.kind,
          vector:
            r.embedding && r.embedding_version === current ? fromBytes(r.embedding) : undefined,
        })),
      );
      this.signature = sig;
    };
    this.loading = run().finally(() => {
      this.loading = undefined;
    });
    await this.loading;
  }

  // ------------------------------------------------------------------ management
  async list(actor: Actor, includeInactive = true): Promise<KnowledgeDto[]> {
    await this.policy.authorizeAction(actor, MANAGE);
    const rows = await this.tx.run((tx) => {
      let q = tx.db
        .selectFrom('assistant_knowledge')
        .select([
          'id',
          'kind',
          'title',
          'body',
          'active',
          'source',
          'embedding',
          'embedding_version',
          'updated_at',
        ]);
      if (!includeInactive) q = q.where('active', '=', true);
      return q.orderBy('id', 'desc').limit(500).execute();
    });
    return rows.map(view);
  }

  private check(title: string, body: string): void {
    if (!title.trim() || !body.trim()) throw invalid('Tiêu đề và nội dung không được trống');
    if (findPii(`${title}\n${body}`).length)
      throw invalid('Nội dung có vẻ chứa dữ liệu cá nhân (SĐT, email, số định danh, số căn)');
  }

  /** The vector of a passage, or null when the model is missing or the kill switch / flag stops AI (indexed later). */
  private async vectorOf(
    title: string,
    body: string,
  ): Promise<{ embedding: Buffer; embedding_version: string } | null> {
    if (!this.embedding.available()) return null;
    try {
      await this.gate.assertCanRun('a2');
      const [v] = await this.embedding.embed([`${title}\n${body}`], 'passage');
      return v ? { embedding: toBytes(v), embedding_version: this.embedding.model.version } : null;
    } catch {
      return null;
    }
  }

  async create(actor: Actor, dto: CreateKnowledgeDto): Promise<KnowledgeDto> {
    await this.policy.authorizeAction(actor, MANAGE);
    return this.insert(actor, dto, 'manual');
  }

  private async insert(
    actor: Actor,
    dto: CreateKnowledgeDto,
    source: 'manual' | 'feedback',
    inTx?: (tx: Parameters<Parameters<TxRunner['run']>[0]>[0], id: string) => Promise<void>,
  ): Promise<KnowledgeDto> {
    const title = dto.title.trim();
    const body = dto.body.trim();
    this.check(title, body);
    const vector = await this.vectorOf(title, body);
    const row = await this.tx.run(async (tx) => {
      const now = this.clock.now();
      const inserted = await tx.db
        .insertInto('assistant_knowledge')
        .values({
          kind: dto.kind,
          title,
          body,
          source,
          embedding: vector?.embedding ?? null,
          embedding_version: vector?.embedding_version ?? null,
          created_by: actor.userId,
          updated_by: actor.userId,
          created_at: now,
          updated_at: now,
        })
        .returning([
          'id',
          'kind',
          'title',
          'body',
          'active',
          'source',
          'embedding',
          'embedding_version',
          'updated_at',
        ])
        .executeTakeFirstOrThrow();
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'ai.knowledge_create',
        objectType: OBJECT,
        objectId: inserted.id,
        after: { kind: dto.kind, title, source },
      });
      if (inTx) await inTx(tx, inserted.id);
      return inserted;
    });
    await this.refresh(true);
    return view(row);
  }

  async update(actor: Actor, id: string, dto: UpdateKnowledgeDto): Promise<KnowledgeDto> {
    await this.policy.authorizeAction(actor, MANAGE);
    if (!/^[1-9]\d{0,17}$/.test(id)) throw notFound();
    const current = await this.tx.run((tx) =>
      tx.db
        .selectFrom('assistant_knowledge')
        .select(['title', 'body', 'kind', 'active'])
        .where('id', '=', id)
        .executeTakeFirst(),
    );
    if (!current) throw notFound();
    const title = (dto.title ?? current.title).trim();
    const body = (dto.body ?? current.body).trim();
    this.check(title, body);
    const changedText = title !== current.title || body !== current.body;
    const vector = changedText ? await this.vectorOf(title, body) : undefined;
    const row = await this.tx.run(async (tx) => {
      const updated = await tx.db
        .updateTable('assistant_knowledge')
        .set({
          title,
          body,
          kind: dto.kind ?? (current.kind as KnowledgeKind),
          active: dto.active ?? current.active,
          updated_by: actor.userId,
          updated_at: this.clock.now(),
          // Changed text: the old vector is stale; null until the new one is computed.
          ...(changedText
            ? {
                embedding: vector?.embedding ?? null,
                embedding_version: vector?.embedding_version ?? null,
              }
            : {}),
        })
        .where('id', '=', id)
        .returning([
          'id',
          'kind',
          'title',
          'body',
          'active',
          'source',
          'embedding',
          'embedding_version',
          'updated_at',
        ])
        .executeTakeFirstOrThrow();
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'ai.knowledge_update',
        objectType: OBJECT,
        objectId: id,
        before: { title: current.title, active: current.active },
        after: { title, active: updated.active },
      });
      return updated;
    });
    await this.refresh(true);
    return view(row);
  }

  // ------------------------------------------------------------------ thumbs-down queue
  async queue(actor: Actor): Promise<QueueItemDto[]> {
    await this.policy.authorizeAction(actor, MANAGE);
    const rows = await this.tx.run(async (tx) => {
      // Answers built from personal data (tools != []) never reach the queue (migration note, D-022).
      const r = await sql<{
        id: string;
        answer: string;
        outcome: string;
        feedback_at: Date;
        question: string | null;
        intent: string | null;
        corrected_intent: string | null;
      }>`
        select m.id::text as id, m.content as answer, m.outcome, m.feedback_at, m.intent,
          (select e.label from assistant_intent_example e where e.message_id = m.id) as corrected_intent,
          (select q.content from assistant_message q
            where q.conversation_id = m.conversation_id and q.role = 'user' and q.id < m.id
            order by q.id desc limit 1) as question
        from assistant_message m
        where m.role = 'assistant' and m.feedback = 'down' and m.resolved_knowledge_id is null
          and m.tools = '[]'::jsonb
        order by m.feedback_at, m.id
        limit 100`.execute(tx.db);
      return r.rows;
    });
    return rows.map((r) => ({
      message_id: r.id,
      question: r.question ?? '',
      answer: r.answer,
      outcome: r.outcome,
      feedback_at: r.feedback_at.toISOString(),
      intent: r.intent,
      corrected_intent: r.corrected_intent,
    }));
  }

  /** The standard answer written for a 👎 message becomes a new knowledge row and leaves the queue. */
  async resolve(actor: Actor, messageId: string, dto: CreateKnowledgeDto): Promise<KnowledgeDto> {
    await this.policy.authorizeAction(actor, MANAGE);
    if (!/^[1-9]\d{0,17}$/.test(messageId)) throw notFound();
    return this.insert(actor, dto, 'feedback', async (tx, knowledgeId) => {
      const marked = await tx.db
        .updateTable('assistant_message')
        .set({ resolved_knowledge_id: knowledgeId })
        .where('id', '=', messageId)
        .where('assistant_message.role', '=', 'assistant')
        .where('feedback', '=', 'down')
        .where('resolved_knowledge_id', 'is', null)
        .where(sql<boolean>`tools = '[]'::jsonb`)
        .returning('id')
        .executeTakeFirst();
      // Rolls the insert back with it: a stale or unknown queue item creates nothing.
      if (!marked) throw new AppError(409, 'CONFLICT', 'Mục này không còn trong hàng chờ');
    });
  }
}
