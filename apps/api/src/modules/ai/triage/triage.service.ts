import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { type Actor, PolicyEnforcer } from '../../../auth';
import { AppError, AuditService, Clock, TxRunner } from '../../../platform';
import {
  TICKET_ACTIONS,
  TICKET_OBJECT_TYPE,
  TicketBoardReader,
  TicketHooks,
  TicketService,
} from '../../tkt';
import { AiRunGate } from '../control';
import { EmbeddingPort, EmbeddingUnavailableError } from '../embedding';
import { AiGateway, AiUsageLogger } from '../gateway';
import type { CategoryPreviewDto, TicketTriageDto } from './triage.dto';
import { E5_WEIGHTS } from './e5-lr-weights';
import {
  type CategoryPrediction,
  type Example,
  categoryProbabilities,
  duplicateScore,
  explainCategory,
  maskPii,
  pairFeatures,
  predictCategory,
} from './semantic';
import { type DuplicateScore, type PairSide } from './pair';
import { tfidfRow } from './tfidf';
import { incidentCategory } from './incident-center.logic';

const TRIAGE_ACTION = `${TICKET_OBJECT_TYPE}.triage`;
const MODEL_NAME = 'e5-tfidf-lr-knn';
/** PROPOSAL placeholder: below this the preview shows no single guess (the resident still picks from the list). */
export const MIN_CONFIDENCE = 0.4;
const MAX_DUPLICATES = 3;
/** F1: "N similar reports in your building in the last 2 hours" (count only, no content). */
export const SIMILAR_WINDOW_HOURS = 2;
const CATEGORIES = new Set(E5_WEIGHTS.category.classes);

/** What the incident center needs of one report: the category guess, its vector and the pair-classifier side. */
export interface TicketAnalysis {
  prediction: CategoryPrediction;
  vector: Float32Array;
  side: PairSide;
}

const vecOf = (v: unknown): Float32Array => Float32Array.from(v as number[]);

/**
 * P1-2 semantic triage (audit I1): e5 vector + LR for the category, kNN over what CSKH corrected, cosine + gram
 * score for duplicates. Everything runs in this process (D-022). Kill Switch and the `a1` flag are honoured; a
 * missing model or a disabled feature gives "unavailable", never an error, so the screens fall back to manual work.
 */
@Injectable()
export class SemanticTriageService implements OnModuleInit {
  private readonly log = new Logger('semantic-triage');
  private memory: Example[] | undefined;

  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly tickets: TicketService,
    private readonly hooks: TicketHooks,
    private readonly gate: AiRunGate,
    private readonly gateway: AiGateway,
    private readonly usage: AiUsageLogger,
    private readonly embedding: EmbeddingPort,
    private readonly audit: AuditService,
    private readonly clock: Clock,
    private readonly board: TicketBoardReader,
  ) {}

  onModuleInit(): void {
    this.hooks.onCategorySet((e) => this.learn(e.ticketId, e.category, e.actorUserId));
  }

  /** Resident (or staff on their behalf) sees the guess while typing. Nothing is stored. */
  async preview(actor: Actor, text: string, requestId?: string): Promise<CategoryPreviewDto> {
    try {
      await this.enforcer.authorizeAction(actor, TICKET_ACTIONS.create, requestId);
    } catch {
      await this.enforcer.authorizeAction(actor, TICKET_ACTIONS.createOnBehalf, requestId);
    }
    const none: CategoryPreviewDto = {
      available: false,
      category: null,
      confidence: null,
      alternatives: [],
      reasons: [],
      similar_recent: null,
      similar_window_hours: SIMILAR_WINDOW_HOURS,
    };
    if (!(await this.runnable(actor))) return none;
    const t0 = performance.now();
    const x = await this.embedOne(text);
    if (!x) return none;
    const p = predictCategory(E5_WEIGHTS, x, text, await this.examples());
    await this.usage.record({
      feature: 'a1',
      branch: 'local',
      status: 'ok',
      requestedBy: String(actor.userId),
      modelName: MODEL_NAME,
      modelVersion: this.embedding.model.version.slice(0, 50),
      latencyMs: Math.round(performance.now() - t0),
    });
    const sure = p.confidence >= MIN_CONFIDENCE;
    return {
      available: true,
      category: sure ? p.category : null,
      confidence: sure ? round4(p.confidence) : null,
      alternatives: p.ranked
        .slice(0, 3)
        .map((r) => ({ category: r.category, confidence: round4(r.confidence) })),
      reasons: sure ? explainCategory(E5_WEIGHTS, text, p.category) : [],
      similar_recent: sure ? await this.similarRecent(actor, p.category) : null,
      similar_window_hours: SIMILAR_WINDOW_HOURS,
    };
  }

  /**
   * F1: open reports of the same category filed in the resident's building(s) in the last two hours, not counting
   * the resident's own flats. Only the number leaves this method (no text, no unit). Staff filing on behalf get
   * null: the preview body does not say which flat yet. A report counts by its stored AI guess when sure, else by
   * the category its resident chose (the same rule the incident center uses).
   */
  private async similarRecent(actor: Actor, category: string): Promise<number | null> {
    const homes = await this.enforcer.scopeFor(actor, TICKET_ACTIONS.create);
    if (homes.kind !== 'units' || homes.ids.length === 0) return null;
    const buildings = await this.board.buildingsOfUnits(homes.ids);
    if (buildings.length === 0) return null;
    const own = new Set(homes.ids);
    const recent = (await this.board.openTickets(buildings, SIMILAR_WINDOW_HOURS / 24)).filter(
      (t) => t.unitId === null || !own.has(t.unitId),
    );
    if (recent.length === 0) return 0;
    const stored = await this.tx.run(({ db }) =>
      db
        .selectFrom('ai_ticket_embedding')
        .select(['ticket_id', 'predicted_category', 'predicted_confidence'])
        .where(
          'ticket_id',
          'in',
          recent.map((t) => t.id),
        )
        .execute(),
    );
    const guess = new Map(
      stored.map((r) => [
        r.ticket_id,
        r.predicted_category === null
          ? undefined
          : { category: r.predicted_category, confidence: Number(r.predicted_confidence ?? 0) },
      ]),
    );
    return recent.filter((t) => incidentCategory(t.category, guess.get(t.id)) === category).length;
  }

  /** CSKH: category guess and possible duplicates for one ticket (needs `ticket.triage` on it). */
  async forTicket(actor: Actor, id: string, requestId?: string): Promise<TicketTriageDto> {
    await this.enforcer.authorizeObject(
      actor,
      TRIAGE_ACTION,
      () => this.tickets.ticketRef(id),
      requestId,
    );
    const facts = await this.tickets.triageFacts(id);
    if (!facts) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy');
    const empty: TicketTriageDto = {
      state: 'unavailable',
      category: null,
      confidence: null,
      source: null,
      neighbour_ticket_id: null,
      duplicates: [],
    };
    if (facts.emergency) return { ...empty, state: 'emergency' }; // BR-753: never through AI
    if (!facts.open || !(await this.runnable(actor))) return empty;
    const x = await this.ticketVector(id, facts.description);
    if (!x) return empty;
    const p = predictCategory(E5_WEIGHTS, x, facts.description, await this.examples());
    const cands = await this.tickets.openForDuplicates(facts.buildingId, id);
    const scored: TicketTriageDto['duplicates'] = [];
    const self = this.pairSide(facts.description, x);
    for (const c of cands) {
      const cx = await this.ticketVector(c.id, c.description);
      if (!cx) continue;
      const gapHours = Math.abs(c.createdAt.getTime() - facts.createdAt.getTime()) / 3_600_000;
      const features = pairFeatures(
        E5_WEIGHTS.duplicate,
        self,
        this.pairSide(c.description, cx),
        gapHours,
      );
      const s = duplicateScore(E5_WEIGHTS.duplicate, features);
      if (s.duplicate) {
        scored.push({
          ticket_id: c.id,
          similarity: round4(s.similarity),
          status: c.status,
          created_at: c.createdAt.toISOString(),
          excerpt: c.description.slice(0, 120),
        });
      }
    }
    scored.sort((a, b) => b.similarity - a.similarity);
    await this.usage.record({
      feature: 'a1',
      branch: 'local',
      status: 'ok',
      requestedBy: String(actor.userId),
      modelName: MODEL_NAME,
      modelVersion: this.embedding.model.version.slice(0, 50),
    });
    return {
      state: 'ready',
      category: p.confidence >= MIN_CONFIDENCE ? p.category : null,
      confidence: p.confidence >= MIN_CONFIDENCE ? round4(p.confidence) : null,
      source: p.confidence >= MIN_CONFIDENCE ? p.source : null,
      neighbour_ticket_id: p.neighbourTicketId ?? null,
      duplicates: scored.slice(0, MAX_DUPLICATES),
    };
  }

  /**
   * Flagship incident center: guess + vector of one ticket. NO authorization and no usage row: the caller (the
   * center) authorized the board and records the run. `undefined` when there is no embedding model.
   */
  async analyse(ticketId: string, description: string): Promise<TicketAnalysis | undefined> {
    const vector = await this.ticketVector(ticketId, description);
    if (!vector) return undefined;
    const prediction = predictCategory(E5_WEIGHTS, vector, description, await this.examples());
    return { prediction, vector, side: this.pairSide(description, vector) };
  }

  /** Learned duplicate score (0..1 similarity + verdict) of two analysed reports, `gapHours` apart. */
  pairScore(a: TicketAnalysis, b: TicketAnalysis, gapHours: number): DuplicateScore {
    return duplicateScore(
      E5_WEIGHTS.duplicate,
      pairFeatures(E5_WEIGHTS.duplicate, a.side, b.side, gapHours),
    );
  }

  /** Hook: CSKH chose a category. A choice different from the model's guess becomes a training example. */
  private async learn(ticketId: string, category: string, userId: string): Promise<void> {
    if (!CATEGORIES.has(category)) return;
    const facts = await this.tickets.triageFacts(ticketId);
    if (!facts || facts.emergency) return;
    try {
      await this.gate.assertCanRun('a1');
    } catch {
      return; // AI stopped or off: no learning either
    }
    const masked = maskPii(facts.description);
    if (masked.length < 3) return;
    const x = await this.embedOne(masked);
    if (!x) return;
    const memory = await this.examples();
    const predicted: CategoryPrediction = predictCategory(
      E5_WEIGHTS,
      x,
      masked,
      memory.filter((m) => m.ticketId !== ticketId),
    );
    if (predicted.category === category) return;
    const vector = Array.from(x, (v) => Math.round(v * 1e6) / 1e6);
    await this.tx.run(async (tx) => {
      const now = this.clock.now();
      const values = {
        category,
        predicted_category: predicted.category,
        text_masked: masked,
        embedding: JSON.stringify(vector),
        model_version: this.embedding.model.version.slice(0, 50),
        corrected_by: userId,
        created_at: now,
      };
      await tx.db
        .insertInto('ai_category_correction')
        .values({ ticket_id: ticketId, ...values })
        .onConflict((oc) => oc.column('ticket_id').doUpdateSet(values))
        .execute();
      await this.audit.record(tx, {
        actorUserId: userId,
        action: 'ai.category_correction',
        objectType: TICKET_OBJECT_TYPE,
        objectId: ticketId,
        buildingId: facts.buildingId,
        after: { category, predicted_category: predicted.category },
      });
    });
    this.memory = [
      ...memory.filter((m) => m.ticketId !== ticketId),
      { ticketId, category, vector: x },
    ];
  }

  // -------------------------------------------------------------------------------------------------- helpers

  /** Kill Switch (403) is rethrown; a disabled flag or a missing model means "unavailable". */
  private async runnable(actor: Actor): Promise<boolean> {
    if (!this.embedding.available()) return false;
    await this.gateway.assertNotStopped('a1', actor);
    try {
      await this.gate.assertCanRun('a1');
      return true;
    } catch (e) {
      if (e instanceof AppError && e.code === 'AI_DISABLED') return false;
      throw e;
    }
  }

  private async embedOne(text: string): Promise<Float32Array | undefined> {
    try {
      const [v] = await this.embedding.embed([text], 'query');
      return v;
    } catch (e) {
      if (e instanceof EmbeddingUnavailableError) return undefined;
      this.log.warn(`embedding failed: ${e instanceof Error ? e.message : 'unknown'}`);
      return undefined;
    }
  }

  /** Stored vector of a ticket (current model version) or a fresh one that is stored for next time. */
  private async ticketVector(id: string, description: string): Promise<Float32Array | undefined> {
    const version = this.embedding.model.version.slice(0, 50);
    const stored = await this.tx.run(({ db }) =>
      db
        .selectFrom('ai_ticket_embedding')
        .select(['embedding', 'model_version'])
        .where('ticket_id', '=', id)
        .executeTakeFirst(),
    );
    if (stored && stored.model_version === version) return vecOf(stored.embedding);
    const x = await this.embedOne(description);
    if (!x) return undefined;
    const p = predictCategory(E5_WEIGHTS, x, description, []);
    const values = {
      model_version: version,
      embedding: JSON.stringify(Array.from(x, (v) => Math.round(v * 1e6) / 1e6)),
      predicted_category: p.category,
      predicted_confidence: round4(p.confidence).toFixed(4),
    };
    await this.tx.run(({ db }) =>
      db
        .insertInto('ai_ticket_embedding')
        .values({ ticket_id: id, ...values })
        .onConflict((oc) => oc.column('ticket_id').doUpdateSet(values))
        .execute(),
    );
    return x;
  }

  /** What the pair classifier needs about one report (category probabilities without kNN, TF-IDF row, e5 vector). */
  private pairSide(text: string, vector: Float32Array): PairSide {
    return {
      text,
      vector,
      probs: categoryProbabilities(E5_WEIGHTS, vector, text),
      tfidf: tfidfRow(E5_WEIGHTS.category.tfidf, text),
    };
  }

  private async examples(): Promise<Example[]> {
    if (this.memory) return this.memory;
    const version = this.embedding.model.version.slice(0, 50);
    const rows = await this.tx.run(({ db }) =>
      db
        .selectFrom('ai_category_correction')
        .select(['ticket_id', 'category', 'embedding'])
        .where('model_version', '=', version)
        .execute(),
    );
    this.memory = rows.map((r) => ({
      ticketId: r.ticket_id,
      category: r.category,
      vector: vecOf(r.embedding),
    }));
    return this.memory;
  }

  /** F4: drop the cached kNN memory so the next prediction reloads every stored correction. */
  forgetExamples(): void {
    this.memory = undefined;
  }
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;
