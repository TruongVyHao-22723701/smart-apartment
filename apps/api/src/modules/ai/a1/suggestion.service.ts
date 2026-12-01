import { Injectable } from '@nestjs/common';
import type { Selectable } from 'kysely';
import { type Actor, PolicyEnforcer } from '../../../auth';
import {
  AppError,
  AuditService,
  Clock,
  type DB,
  IdempotencyService,
  type TxContext,
  TxRunner,
  normalizeEndpoint,
  requestHash,
} from '../../../platform';
import { ConfigReader } from '../../cfg';
import { NotificationPort } from '../../ntf';
import { TICKET_OBJECT_TYPE, TicketService, type TriageFacts } from '../../tkt';
import { AiGateway, AiUsageLogger, KeywordBaseline } from '../gateway';
import { validateA1Output } from './a1-local-ai';
import {
  type A1State,
  type AiDecisionBodyDto,
  type AiDecisionDto,
  type AiSuggestionDto,
  type HumanPriority,
  type TicketAiSuggestionsDto,
} from './a1.dto';
import { URGENT_PROB_THRESHOLD } from './eval';
import { teamFor } from './team';

type Row = Selectable<DB['ai_suggestion']>;

export const THRESHOLD_KEY = 'ai.a1.confidence_threshold';
/** PROPOSAL placeholder used only while the configuration key has no value in force (NFR-09). */
export const FALLBACK_THRESHOLD = 0.5;
const ACTION = `${TICKET_OBJECT_TYPE}.triage`; // Policy action of the TKT object
const ID = /^\d{1,18}$/;
const BASELINE_VERSION = 'keywords-1';

const notFound = () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy');

export interface DecisionRequest {
  method: string;
  url: string;
  requestId?: string;
  idempotencyKey?: string;
}

/**
 * A1 ticket suggestions (FR-AI-01…06, BR-751…756, seq-08). A1 only SUGGESTS: the ticket changes through the
 * person's `PATCH /tickets/{id}`; this service stores the suggestion and, later, the person's decision.
 *
 *  - `GET` runs the Gateway once per ticket (Policy → Kill Switch → context → emergency → local model), then
 *    stores one row and serves it from the table afterwards. Kill Switch ⇒ the Gateway's 403 `AI_STOPPED` (the
 *    screen falls back to manual classification); feature off or model failure ⇒ the keyword baseline (FR-AI-02).
 *  - An emergency ticket (urgent report, incident, urgent priority) never reaches the Gateway or the model (FR-AI-03).
 *  - Below the confidence threshold the row is kept for evaluation but no suggestion is shown (FR-AI-05).
 *  - An urgent wording raises `urgent_hint` and one `ai_urgent_hint` staff alert; the priority is never changed.
 */
@Injectable()
export class A1SuggestionService {
  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly tickets: TicketService,
    private readonly gateway: AiGateway,
    private readonly baseline: KeywordBaseline,
    private readonly usage: AiUsageLogger,
    private readonly config: ConfigReader,
    private readonly notify: NotificationPort,
    private readonly audit: AuditService,
    private readonly idem: IdempotencyService,
    private readonly clock: Clock,
  ) {}

  async forTicket(actor: Actor, id: string, requestId?: string): Promise<TicketAiSuggestionsDto> {
    await this.enforcer.authorizeObject(actor, ACTION, () => this.tickets.ticketRef(id), requestId);
    const facts = await this.tickets.triageFacts(id);
    if (!facts) throw notFound();
    const threshold = await this.threshold(facts.buildingId);
    if (facts.emergency) return this.view(facts, [], threshold, true);

    let rows = await this.rows(id);
    const settled = rows.some((r) => r.engine === 'ml_local' || r.decided_at !== null);
    if (settled) await this.gateway.assertNotStopped('a1', actor); // stored rows obey the Kill Switch too
    if (!settled && facts.open) {
      await this.generate(actor, facts, threshold);
      rows = await this.rows(id);
    }
    return this.view(facts, rows, threshold, false);
  }

  /** Runs the Gateway and stores what came back. Throws what the Gateway throws (Policy, Kill Switch, state). */
  private async generate(actor: Actor, facts: TriageFacts, threshold: number): Promise<void> {
    const result = await this.gateway.run({
      feature: 'a1',
      action: ACTION,
      actor,
      // The Policy check on this ticket already ran; the loader only hands over its text.
      loadContext: () =>
        Promise.resolve({ input: { text: facts.description }, emergency: facts.emergency }),
      validate: validateA1Output,
    });
    const base = this.baseline.classify(facts.description);

    if (result.kind === 'ok') {
      const out = result.output;
      const shown = out.confidence >= threshold;
      if (!shown) {
        await this.usage.record({
          feature: 'a1',
          branch: 'local',
          status: 'below_threshold',
          requestedBy: String(actor.userId),
          modelName: result.model.name,
          modelVersion: result.model.version,
          latencyMs: result.latencyMs,
        });
      }
      await this.store(facts, {
        engine: 'ml_local',
        model_name: result.model.name,
        model_version: result.model.version,
        suggested_category: out.category, // a hidden row keeps it for evaluation; it is never served (FR-AI-05)
        suggested_priority: out.priority,
        confidence: out.confidence.toFixed(4),
        shown,
        // FR-AI-03: the model only ADDS to the keyword warning, never removes it.
        urgent_hint: base.urgent_hint || out.urgentProb >= URGENT_PROB_THRESHOLD,
      });
      return;
    }
    if (result.kind === 'skipped' && result.reason === 'emergency') return;
    // Feature off, or the model is unavailable/failed/invalid: the keyword baseline (FR-AI-02, SC-301).
    if (base.category !== null || base.urgent_hint) {
      await this.store(facts, {
        engine: 'baseline_rules',
        model_name: 'keyword_baseline',
        model_version: BASELINE_VERSION,
        suggested_category: base.category,
        suggested_priority: null,
        confidence: null,
        shown: base.category !== null,
        urgent_hint: base.urgent_hint,
      });
    }
  }

  private async store(
    facts: TriageFacts,
    values: Omit<
      Row,
      | 'id'
      | 'ticket_id'
      | 'created_at'
      | 'human_category'
      | 'human_priority'
      | 'decided_by'
      | 'decided_at'
    >,
  ): Promise<void> {
    await this.tx.run(async (tx) => {
      const inserted = await tx.db
        .insertInto('ai_suggestion')
        .values({ ...values, ticket_id: facts.ticketId, created_at: this.clock.now() })
        .onConflict((oc) => oc.columns(['ticket_id', 'engine']).doNothing())
        .returning('id')
        .executeTakeFirst();
      // One alert per ticket: only the request that created the row raises it (FR-AI-03).
      if (inserted && values.urgent_hint) {
        await this.notify.raiseStaffAlert(tx, {
          kind: 'ai_urgent_hint',
          objectType: TICKET_OBJECT_TYPE,
          objectId: facts.ticketId,
          buildingId: facts.buildingId,
          roles: ['ADMIN_CSKH', 'BQL_HEAD'],
          slot: 'a1',
        });
      }
    });
  }

  /** The person's final answer (FR-AI-01, FR-AI-06). Records the pair; it does not change the ticket. */
  async decide(
    actor: Actor,
    suggestionId: string,
    body: AiDecisionBodyDto,
    req: DecisionRequest,
  ): Promise<TicketAiSuggestionsDto> {
    // Role check before the lookup: a caller without the action cannot probe which ids exist.
    await this.enforcer.authorizeAction(actor, ACTION, req.requestId);
    if (!ID.test(suggestionId)) throw notFound();
    const found = await this.tx.run(({ db }) =>
      db
        .selectFrom('ai_suggestion')
        .select('ticket_id')
        .where('id', '=', suggestionId)
        .executeTakeFirst(),
    );
    if (!found) throw notFound();
    await this.enforcer.authorizeObject(
      actor,
      ACTION,
      () => this.tickets.ticketRef(found.ticket_id),
      req.requestId,
    );
    const category = body.human_category ?? null;
    const priority = (body.human_priority ?? null) as HumanPriority | null;

    await this.tx.run(async (tx) => {
      if (req.idempotencyKey !== undefined) {
        const claim = await this.idem.claim(tx, {
          key: req.idempotencyKey,
          userId: actor.userId,
          endpoint: normalizeEndpoint(req.method, req.url),
          requestHash: requestHash({ suggestionId, category, priority }),
        });
        if (claim.kind === 'replay') return;
      }
      const row = await tx.db
        .selectFrom('ai_suggestion')
        .selectAll()
        .where('id', '=', suggestionId)
        .forUpdate()
        .executeTakeFirstOrThrow();
      if (row.decided_at !== null) {
        const same = row.human_category === category && row.human_priority === priority;
        if (!same) {
          throw new AppError(
            409,
            'CONFLICT',
            'Gợi ý này đã có quyết định',
            'Quyết định đã lưu không đổi được.',
          );
        }
      } else {
        await tx.db
          .updateTable('ai_suggestion')
          .set({
            human_category: category,
            human_priority: priority,
            decided_by: actor.userId,
            decided_at: this.clock.now(),
          })
          .where('id', '=', suggestionId)
          .execute();
        const ticket = await this.tickets.triageFacts(row.ticket_id);
        await this.audit.record(tx, {
          actorUserId: actor.userId,
          action: 'ai.suggestion_decide',
          objectType: 'ai_suggestion',
          objectId: suggestionId,
          buildingId: ticket?.buildingId,
          // Labels and ids only: no ticket text (D-022).
          after: {
            ticket_id: row.ticket_id,
            engine: row.engine,
            suggested_category: row.suggested_category,
            human_category: category,
            human_priority: priority,
          },
          correlationId: req.requestId,
        });
      }
      if (req.idempotencyKey !== undefined) {
        await this.idem.complete(tx, req.idempotencyKey, 200, { id: suggestionId });
      }
    });

    const facts = await this.tickets.triageFacts(found.ticket_id);
    if (!facts) throw notFound();
    return this.view(
      facts,
      await this.rows(found.ticket_id),
      await this.threshold(facts.buildingId),
      false,
    );
  }

  // ---------------------------------------------------------------- reading

  private rows(ticketId: string): Promise<Row[]> {
    return this.tx.run(({ db }) =>
      db
        .selectFrom('ai_suggestion')
        .selectAll()
        .where('ticket_id', '=', ticketId)
        .orderBy('id')
        .execute(),
    );
  }

  /** Configured confidence threshold in force today; the placeholder while the key has no value or a bad one. */
  private async threshold(buildingId: string): Promise<number> {
    return this.tx.run(async (tx: TxContext) => {
      const today = this.clock.today();
      const entry = await this.config.find(tx, THRESHOLD_KEY, today, buildingId);
      if (!entry) return FALLBACK_THRESHOLD;
      const value = await this.config.decimal(tx, THRESHOLD_KEY, today, buildingId);
      return Number.isFinite(value) && value >= 0 && value <= 1 ? value : FALLBACK_THRESHOLD;
    });
  }

  private view(
    facts: TriageFacts,
    rows: Row[],
    threshold: number,
    emergency: boolean,
  ): TicketAiSuggestionsDto {
    const ml = rows.find((r) => r.engine === 'ml_local');
    const bl = rows.find((r) => r.engine === 'baseline_rules');
    const target = ml ?? bl;
    let state: A1State;
    let shown: Row | undefined;
    if (emergency) state = 'emergency';
    else if (ml) {
      shown = ml.shown ? ml : undefined;
      state = ml.shown ? 'suggested' : 'below_threshold';
    } else if (bl) {
      shown = bl.shown ? bl : undefined;
      state = bl.shown ? 'baseline' : 'manual';
    } else state = facts.open ? 'manual' : 'not_applicable';
    return {
      ticket_id: facts.ticketId,
      state,
      threshold,
      urgent_hint: !emergency && rows.some((r) => r.urgent_hint),
      suggestion: shown && !emergency ? this.dto(shown) : null,
      decision_id: emergency || !target ? null : target.id,
      decision: emergency || !target?.decided_at ? null : this.decisionDto(target),
    };
  }

  private dto(r: Row): AiSuggestionDto {
    return {
      id: r.id,
      engine: r.engine,
      model_name: r.model_name,
      model_version: r.model_version,
      category: r.suggested_category,
      priority: r.suggested_priority as 'high' | 'normal' | null,
      team: teamFor(r.suggested_category),
      confidence: r.confidence === null ? null : Number(r.confidence),
      created_at: r.created_at.toISOString(),
    };
  }

  private decisionDto(r: Row): AiDecisionDto {
    return {
      human_category: r.human_category,
      human_priority: r.human_priority as HumanPriority | null,
      decided_by: r.decided_by,
      decided_at: r.decided_at?.toISOString() ?? null,
    };
  }
}
