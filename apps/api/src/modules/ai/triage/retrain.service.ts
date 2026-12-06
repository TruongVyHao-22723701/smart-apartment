import { Injectable } from '@nestjs/common';
import { type Actor, PolicyEnforcer } from '../../../auth';
import { AppError, AuditService, Clock, TxRunner } from '../../../platform';
import { AiRunGate } from '../control';
import { EmbeddingPort } from '../embedding';
import { E5_WEIGHTS } from './e5-lr-weights';
import type { RetrainRunDto, RetrainRunListDto } from './retrain.dto';
import { leaveOneOut } from './retrain.logic';
import { SemanticTriageService } from './triage.service';

/** The system admin's AI action (flags, D-050); F4 needs no new grant. */
const ACTION = 'ai.control.flags_write';
const round4 = (n: number | null): number | null => (n === null ? null : Math.round(n * 1e4) / 1e4);

/**
 * F4 (flagship, D-176): "Học lại" for the system admin. Reloads the stored corrections (masked text + embedding of
 * the current model version) as the kNN memory of the triage model, scores LR alone against LR + kNN by
 * leave-one-out, and keeps the numbers in `ai_triage_retrain_run` with an audit row. Local only, no LLM; refused
 * while the Kill Switch is on (a stopped AI must not change what it suggests).
 */
@Injectable()
export class RetrainService {
  constructor(
    private readonly tx: TxRunner,
    private readonly policy: PolicyEnforcer,
    private readonly gate: AiRunGate,
    private readonly embedding: EmbeddingPort,
    private readonly triage: SemanticTriageService,
    private readonly audit: AuditService,
    private readonly clock: Clock,
  ) {}

  async run(actor: Actor, requestId?: string): Promise<RetrainRunDto> {
    await this.policy.authorizeAction(actor, ACTION, requestId);
    try {
      await this.gate.assertCanRun('a1');
    } catch (e) {
      if (e instanceof AppError && (e.code === 'AI_STOPPED' || e.code === 'AI_DISABLED'))
        throw new AppError(409, 'STATE_CONFLICT', 'Trợ lý AI đang dừng hoặc tắt: không học lại');
      throw e;
    }
    const version = this.embedding.model.version.slice(0, 50);
    const rows = await this.tx.run(({ db }) =>
      db
        .selectFrom('ai_category_correction')
        .select(['ticket_id', 'category', 'text_masked', 'embedding'])
        .where('model_version', '=', version)
        .execute(),
    );
    const score = leaveOneOut(
      E5_WEIGHTS,
      rows.map((r) => ({
        ticketId: String(r.ticket_id),
        category: r.category,
        text: r.text_masked,
        vector: Float32Array.from(r.embedding as number[]),
      })),
    );
    const now = this.clock.now();
    const id = await this.tx.run(async (tx) => {
      const inserted = await tx.db
        .insertInto('ai_triage_retrain_run')
        .values({
          run_by: actor.userId,
          run_at: now,
          examples: score.examples,
          accuracy_before: round4(score.accuracyBefore),
          accuracy_after: round4(score.accuracyAfter),
          detail: JSON.stringify({
            model_version: version,
            fixed: score.fixed,
            broken: score.broken,
          }),
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'ai.triage_retrain',
        objectType: 'ai_triage_retrain_run',
        objectId: String(inserted.id),
        after: {
          examples: score.examples,
          accuracy_before: round4(score.accuracyBefore),
          accuracy_after: round4(score.accuracyAfter),
        },
        correlationId: requestId,
      });
      return String(inserted.id);
    });
    this.triage.forgetExamples();
    return {
      id,
      run_at: now.toISOString(),
      examples: score.examples,
      accuracy_before: round4(score.accuracyBefore),
      accuracy_after: round4(score.accuracyAfter),
      fixed: score.fixed,
      broken: score.broken,
    };
  }

  async list(actor: Actor, requestId?: string): Promise<RetrainRunListDto> {
    await this.policy.authorizeAction(actor, ACTION, requestId);
    const rows = await this.tx.run(({ db }) =>
      db
        .selectFrom('ai_triage_retrain_run')
        .select(['id', 'run_at', 'examples', 'accuracy_before', 'accuracy_after', 'detail'])
        .orderBy('run_at', 'desc')
        .orderBy('id', 'desc')
        .limit(10)
        .execute(),
    );
    return {
      items: rows.map((r) => {
        const d = (r.detail ?? {}) as { fixed?: number; broken?: number };
        return {
          id: String(r.id),
          run_at: new Date(r.run_at).toISOString(),
          examples: r.examples,
          accuracy_before: r.accuracy_before === null ? null : Number(r.accuracy_before),
          accuracy_after: r.accuracy_after === null ? null : Number(r.accuracy_after),
          fixed: d.fixed ?? 0,
          broken: d.broken ?? 0,
        };
      }),
    };
  }
}
