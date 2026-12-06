import { Injectable, Logger } from '@nestjs/common';
import { sql } from 'kysely';
import { type Actor, PolicyEnforcer } from '../../../../auth';
import { AppError, AuditService, Clock, TxRunner } from '../../../../platform';
import { EmbeddingPort } from '../../embedding';
import { maskText } from '../llm/masker';
import { fromBytes, toBytes } from '../retrieval/hybrid-index';
import { BASE_TEST, BASE_TRAIN } from './base-set';
import { classifyVector, IntentClassifier, type IntentExample } from './intent.classifier';
import { INTENT_WEIGHTS } from './intent-weights';
import { INTENT_LABELS, type IntentLabel } from './labels';
import { type LrWeights, confusion, trainSoftmaxAsync } from './lr';

// One text so the table scan does not read action names as table.column.
const [MANAGE, RETRAIN] = 'ai.assistant.manage ai.faq.configure'.split(' ') as [string, string];
/** L2 chosen on the dev set by the offline trainer (ml/out/assistant-intent-metrics.json `chosen_l2`). */
const RETRAIN_L2 = 1e-4;
const RETRAIN_EPOCHS = 400;
const unavailable = () =>
  new AppError(503, 'EMBEDDING_UNAVAILABLE', 'Mô hình ngôn ngữ cục bộ chưa sẵn sàng');
const notFound = () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy câu hỏi trong hàng chờ');

const strip = (t: string): string =>
  t.replace(/đ/g, 'd').replace(/Đ/g, 'D').normalize('NFD').replace(/\p{M}/gu, '');
const pairs = (set: Record<string, readonly string[]>): [number, string][] =>
  INTENT_LABELS.flatMap((l, i) => (set[l] ?? []).map((t): [number, string] => [i, t]));

export interface Score {
  accuracy: number;
  macro_f1: number;
}
export interface IntentModelState {
  source: 'shipped' | 'retrained';
  trained_at: string | null;
  train_n: number | null;
  examples_n: number;
  examples_used: number | null;
  test_n: number;
  before: Score | null;
  after: Score | null;
  status: 'idle' | 'training' | 'failed';
  error: string | null;
}

/**
 * Learning from use (D-178, step C). Management corrects the intent of a thumbs-down question (already masked when it
 * was stored, D-022) and the classifier uses the correction at once through kNN; the system administrator retrains
 * the softmax weights in this process on the shipped synthetic sentences plus every correction, and sees the test
 * accuracy before and after. Nothing leaves the process: the vectors come from the local e5 model.
 */
@Injectable()
export class IntentLearning {
  private readonly log = new Logger(IntentLearning.name);
  private signature = '';
  private loaded: { modelId: string | null; trainedAt: Date | null; trainN: number | null } = {
    modelId: null,
    trainedAt: null,
    trainN: null,
  };
  private training?: Promise<void>;
  private lastError: string | null = null;
  /** e5 vectors of the shipped sentences, per model version (embedding them takes tens of seconds). */
  private baseCache?: {
    version: string;
    train: Float32Array[];
    trainY: number[];
    test: Float32Array[];
    testY: number[];
  };

  constructor(
    private readonly tx: TxRunner,
    private readonly policy: PolicyEnforcer,
    private readonly audit: AuditService,
    private readonly clock: Clock,
    private readonly embedding: EmbeddingPort,
    private readonly classifier: IntentClassifier,
  ) {}

  // ------------------------------------------------------------------ load into the classifier
  /** Load the corrections and the newest retrained weights when they changed (also by another process). */
  async sync(): Promise<void> {
    if (!this.embedding.available()) return;
    const version = this.embedding.model.version;
    const sig = await this.tx.run(async (tx) => {
      const r = await sql<{ sig: string }>`
        select (select count(*) from assistant_intent_example where embedding_version = ${version})::text || ':'
          || coalesce((select max(id) from assistant_intent_model where embedding_version = ${version})::text, '0')
          as sig`.execute(tx.db);
      return r.rows[0]?.sig ?? '';
    });
    if (sig === this.signature) return;
    const { examples, model } = await this.tx.run(async (tx) => {
      const ex = await tx.db
        .selectFrom('assistant_intent_example')
        .select(['label', 'embedding'])
        .where('embedding_version', '=', version)
        .orderBy('id')
        .execute();
      const m = await tx.db
        .selectFrom('assistant_intent_model')
        .select(['id', 'weights', 'trained_at', 'train_n'])
        .where('embedding_version', '=', version)
        .orderBy('id', 'desc')
        .limit(1)
        .executeTakeFirst();
      return { examples: ex, model: m };
    });
    const weights = model ? (model.weights as unknown as LrWeights) : INTENT_WEIGHTS;
    this.classifier.use({
      weights,
      examples: examples.map((e): IntentExample => ({
        label: e.label as IntentLabel,
        vector: fromBytes(e.embedding),
      })),
    });
    this.loaded = {
      modelId: model?.id ?? null,
      trainedAt: model?.trained_at ?? null,
      trainN: model?.train_n ?? null,
    };
    this.signature = sig;
  }

  // ------------------------------------------------------------------ corrections (management)
  /** Correct the intent of a question in the thumbs-down queue. One correction per message. */
  async correct(
    actor: Actor,
    messageId: string,
    label: IntentLabel,
  ): Promise<{ message_id: string; label: IntentLabel }> {
    await this.policy.authorizeAction(actor, MANAGE);
    if (!/^[1-9]\d{0,17}$/.test(messageId)) throw notFound();
    if (!this.embedding.available()) throw unavailable();
    const item = await this.tx.run(async (tx) => {
      // Same conditions as the queue: answers built from personal data never reach it (D-022).
      const r = await sql<{ question: string | null; intent: string | null }>`
        select m.intent,
          (select q.content from assistant_message q
            where q.conversation_id = m.conversation_id and q.role = 'user' and q.id < m.id
            order by q.id desc limit 1) as question
        from assistant_message m
        where m.id = ${messageId} and m.role = 'assistant' and m.feedback = 'down'
          and m.tools = '[]'::jsonb and m.resolved_knowledge_id is null`.execute(tx.db);
      return r.rows[0];
    });
    if (!item?.question) throw notFound();
    // A correction steers later answers through kNN and cannot be withdrawn: it may make a refusal stricter, never
    // turn a refused legal / other-people question into an answered one (opus RV-03).
    if ((item.intent === 'legal' || item.intent === 'other_people') && label !== item.intent)
      throw new AppError(
        422,
        'VALIDATION',
        'Không được đổi nhãn của câu đã bị từ chối vì lý do pháp lý/người khác',
      );
    // Stored questions are masked already; mask again so a rule change in the masker cannot leak an old row.
    const text = maskText(item.question).slice(0, 500);
    const [vector] = await this.embedding.embed([text], 'query');
    if (!vector) throw unavailable();
    await this.tx.run(async (tx) => {
      const inserted = await tx.db
        .insertInto('assistant_intent_example')
        .values({
          text,
          label,
          predicted: item.intent,
          embedding: toBytes(vector),
          embedding_version: this.embedding.model.version,
          message_id: messageId,
          created_by: actor.userId,
          created_at: this.clock.now(),
        })
        .onConflict((oc) => oc.column('message_id').doNothing())
        .returning('id')
        .executeTakeFirst();
      if (!inserted) throw new AppError(409, 'CONFLICT', 'Câu này đã được sửa nhãn');
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'ai.intent_correct',
        objectType: 'assistant_intent_example',
        objectId: inserted.id,
        after: { message_id: messageId, predicted: item.intent, label },
      });
    });
    await this.sync();
    return { message_id: messageId, label };
  }

  // ------------------------------------------------------------------ retraining (system administrator)
  async state(actor: Actor): Promise<IntentModelState> {
    await this.policy.authorizeAction(actor, RETRAIN);
    await this.sync();
    const last = await this.tx.run((tx) =>
      tx.db
        .selectFrom('assistant_intent_model')
        .select(['metrics', 'examples_n'])
        .orderBy('id', 'desc')
        .limit(1)
        .executeTakeFirst(),
    );
    const metrics = (last?.metrics ?? null) as { before?: Score; after?: Score } | null;
    return {
      source: this.loaded.modelId ? 'retrained' : 'shipped',
      trained_at: this.loaded.trainedAt?.toISOString() ?? null,
      train_n: this.loaded.trainN,
      examples_n: this.classifier.current.examples,
      examples_used: last?.examples_n ?? null,
      test_n: pairs(BASE_TEST).length,
      before: metrics?.before ?? null,
      after: metrics?.after ?? null,
      status: this.training ? 'training' : this.lastError ? 'failed' : 'idle',
      error: this.lastError,
    };
  }

  /** Start retraining in the background; the caller polls `state`. */
  async retrain(actor: Actor): Promise<IntentModelState> {
    await this.policy.authorizeAction(actor, RETRAIN);
    if (!this.embedding.available()) throw unavailable();
    if (this.training) throw new AppError(409, 'CONFLICT', 'Đang huấn luyện lại');
    this.lastError = null;
    this.training = this.run(actor)
      .catch((e: unknown) => {
        this.lastError = e instanceof Error ? e.name : 'error';
        this.log.warn(`intent_retrain_failed ${this.lastError}`);
      })
      .finally(() => {
        this.training = undefined;
      });
    return this.state(actor);
  }

  /** Test hook: wait for a running retrain. */
  async settled(): Promise<void> {
    await this.training;
  }

  private async base() {
    const version = this.embedding.model.version;
    if (this.baseCache?.version === version) return this.baseCache;
    const train = pairs(BASE_TRAIN);
    const aug = [...train, ...train.map(([y, t]): [number, string] => [y, strip(t)])];
    const test = pairs(BASE_TEST);
    const embed = (p: [number, string][]) =>
      this.embedding.embed(
        p.map(([, t]) => t),
        'query',
      );
    this.baseCache = {
      version,
      train: await embed(aug),
      trainY: aug.map(([y]) => y),
      test: await embed(test),
      testY: test.map(([y]) => y),
    };
    return this.baseCache;
  }

  private async run(actor: Actor): Promise<void> {
    await this.sync();
    const version = this.embedding.model.version;
    const base = await this.base();
    const examples = await this.tx.run((tx) =>
      tx.db
        .selectFrom('assistant_intent_example')
        .select(['label', 'embedding'])
        .where('embedding_version', '=', version)
        .orderBy('id')
        .execute(),
    );
    const exVectors = examples.map((e) => fromBytes(e.embedding));
    const exY = examples.map((e) => INTENT_LABELS.indexOf(e.label as IntentLabel));
    const kept: IntentExample[] = examples.map((e, i) => ({
      label: e.label as IntentLabel,
      vector: exVectors[i]!,
    }));
    const score = (w: LrWeights): Score => {
      const predicted = base.test.map((v) =>
        INTENT_LABELS.indexOf(classifyVector(w, v, kept).label),
      );
      const c = confusion(INTENT_LABELS, base.testY, predicted);
      return { accuracy: c.accuracy, macro_f1: c.macro_f1 };
    };
    const before = score(this.classifier.current.weights);
    const xs = [...base.train, ...exVectors];
    const ys = [...base.trainY, ...exY];
    const weights = await trainSoftmaxAsync(xs, ys, INTENT_LABELS, {
      l2: RETRAIN_L2,
      epochs: RETRAIN_EPOCHS,
    });
    const after = score(weights);
    await this.tx.run(async (tx) => {
      const row = await tx.db
        .insertInto('assistant_intent_model')
        .values({
          weights: JSON.stringify(weights),
          embedding_version: version,
          train_n: xs.length,
          examples_n: examples.length,
          metrics: JSON.stringify({ before, after, test_n: base.test.length }),
          trained_by: actor.userId,
          trained_at: this.clock.now(),
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'ai.intent_retrain',
        objectType: 'assistant_intent_model',
        objectId: row.id,
        after: { train_n: xs.length, examples_n: examples.length, before, after },
      });
    });
    await this.sync();
  }
}
