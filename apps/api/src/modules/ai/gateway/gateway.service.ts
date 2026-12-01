import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { type Actor, PolicyEnforcer } from '../../../auth';
import { AppError } from '../../../platform';
import { AiRunGate } from '../control';
import { PayloadGuard } from './payload-guard';
import {
  AI_GATEWAY_OPTIONS,
  type AiGatewayOptions,
  type AiRunRequest,
  type AiRunResult,
  DEFAULT_GATEWAY_OPTIONS,
  FEATURE_ACTIONS,
  LocalAiProvider,
  type LocalAiResult,
  LocalAiUnavailableError,
} from './types';
import { AiUsageLogger } from './usage-log.service';

class TimedOut extends Error {}

/**
 * AI Gateway (ADR-P06 §1.4, ADR-P15, security §11.2, seq-08). Every AI run goes through `run`, in this order:
 *  1. Policy on the real user action (deny => stop, nothing loaded);
 *  2. Kill Switch => refuse (`AI_STOPPED`, `refused_kill_switch` logged); feature flag off => skip;
 *  3. only then load the context (object-level Policy inside the caller's loader, FR-AI-09);
 *  4. emergency => no AI (FR-AI-03, FR-EMG-01);
 *  5. route: local by default; the external branch is closed at L0 (logged `blocked_by_guard`, PayloadGuard
 *     first, no egress, the run continues locally); no SDK or network client exists in this module;
 *  6. local model with a timeout; invalid output / error / timeout => `fallback` for the manual path.
 * Any error from the gate (DB, corrupt flags) refuses the run: the model is never called on doubt.
 *
 * Caller contract (FR-AI-02, security §11.2 "manual work continues"): `run` THROWS for a Policy denial, for
 * the Kill Switch (`AI_STOPPED`, 403) and for unreadable state (503); it RETURNS `skipped`/`fallback` when the
 * feature is off, the case is an emergency or the model fails. Call it only from the AI endpoint itself, or
 * map every thrown error to the manual path when it is embedded in a business flow.
 */
@Injectable()
export class AiGateway {
  private readonly log = new Logger('ai-gateway');
  private readonly options: AiGatewayOptions;

  constructor(
    private readonly policy: PolicyEnforcer,
    private readonly gate: AiRunGate,
    private readonly guard: PayloadGuard,
    private readonly usage: AiUsageLogger,
    private readonly local: LocalAiProvider,
    @Optional() @Inject(AI_GATEWAY_OPTIONS) options?: AiGatewayOptions,
  ) {
    this.options = options ?? DEFAULT_GATEWAY_OPTIONS;
  }

  /**
   * Kill Switch check for serving a result already stored (no AI run): AI_STOPPED => 403 and a `refused_kill_switch`
   * usage row; a feature flag off or unreadable state does not block reading what is stored.
   */
  async assertNotStopped(
    feature: AiRunRequest<unknown, unknown>['feature'],
    actor: Actor,
  ): Promise<void> {
    try {
      await this.gate.assertCanRun(feature);
    } catch (e) {
      if (e instanceof AppError && e.code === 'AI_STOPPED') {
        await this.usage.record({
          feature,
          branch: 'local',
          status: 'refused_kill_switch',
          requestedBy: String(actor.userId),
        });
        throw e;
      }
    }
  }

  async run<I, O>(req: AiRunRequest<I, O>): Promise<AiRunResult<O>> {
    const requestedBy = String(req.actor.userId);
    // The action must be one that seq-08 maps to this feature: a broader action cannot start an AI run.
    if (!FEATURE_ACTIONS[req.feature].includes(req.action))
      throw new Error(`ai_action_not_mapped:${req.feature}`);
    // 1. Policy first: a denied caller never reaches the Gateway state or any data.
    await this.policy.authorizeAction(req.actor, req.action);

    // 2. Kill Switch, then the feature flag. The gate reads committed state on every call.
    try {
      await this.gate.assertCanRun(req.feature);
    } catch (e) {
      if (e instanceof AppError && e.code === 'AI_STOPPED') {
        await this.usage.record({
          feature: req.feature,
          branch: 'local',
          status: 'refused_kill_switch',
          requestedBy,
        });
        throw e;
      }
      if (e instanceof AppError && e.code === 'AI_DISABLED')
        return { kind: 'skipped', reason: 'feature_off' };
      throw e; // unreadable/corrupt state or DB error: refuse, do not run AI
    }

    // 3. Context only now (the caller's loader applies the object-level Policy).
    const ctx = await req.loadContext();

    // 4. An emergency never goes through AI.
    if (ctx.emergency) return { kind: 'skipped', reason: 'emergency' };

    // A refusal by the caller's content guard is still counted (NFR-11), without the request content.
    if (ctx.blocked) {
      await this.usage.record({
        feature: req.feature,
        branch: 'local',
        status: 'blocked_by_guard',
        requestedBy,
      });
      return { kind: 'skipped', reason: 'blocked' };
    }

    // 5. Routing. External LLM is OFF (L0): the guard runs, the branch stays closed, the run goes local.
    if (req.branch === 'external') {
      try {
        this.guard.inspect(ctx.input);
      } catch {
        // an uninspectable payload is a blocked payload; the branch is closed at L0 either way
      }
      // At L0 the verdict cannot open the branch (no egress); the check stays on the path for an approved L1/L2.
      await this.usage.record({
        feature: req.feature,
        branch: 'external',
        status: 'blocked_by_guard',
        requestedBy,
      });
    }

    // 6. Local model.
    const t0 = performance.now();
    const ac = new AbortController();
    let timer: NodeJS.Timeout | undefined;
    let result: LocalAiResult;
    try {
      result = await Promise.race<LocalAiResult>([
        this.local.infer(req.feature, ctx.input, ac.signal),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            reject(new TimedOut()); // first: a model reacting to the abort must not win the race
            ac.abort();
          }, this.options.localTimeoutMs);
        }),
      ]);
    } catch (e) {
      const timedOut = e instanceof TimedOut;
      const unavailable = e instanceof LocalAiUnavailableError;
      this.log.warn(`local_ai_${timedOut ? 'timeout' : unavailable ? 'unavailable' : 'error'}`);
      await this.usage.record({
        feature: req.feature,
        branch: 'local',
        status: timedOut ? 'timeout' : 'error',
        requestedBy,
        latencyMs: performance.now() - t0,
      });
      return {
        kind: 'fallback',
        reason: timedOut ? 'timeout' : unavailable ? 'unavailable' : 'error',
      };
    } finally {
      if (timer) clearTimeout(timer);
    }
    const latencyMs = performance.now() - t0;

    // The Kill Switch may have been activated while the model ran: re-read once before handing a result out.
    try {
      await this.gate.assertCanRun(req.feature);
    } catch (e) {
      await this.usage.record({
        feature: req.feature,
        branch: 'local',
        status: e instanceof AppError && e.code === 'AI_STOPPED' ? 'refused_kill_switch' : 'error',
        requestedBy,
        latencyMs,
      });
      if (e instanceof AppError && e.code === 'AI_DISABLED')
        return { kind: 'skipped', reason: 'feature_off' };
      throw e;
    }

    let output: O | undefined;
    try {
      output = req.validate(result.output);
    } catch {
      output = undefined; // a throwing validator means the output did not fit
    }
    const model = { name: result.modelName, version: result.modelVersion };
    await this.usage.record({
      feature: req.feature,
      branch: 'local',
      status: output === undefined ? 'error' : 'ok',
      requestedBy,
      modelName: model.name,
      modelVersion: model.version,
      latencyMs,
      tokensIn: result.tokensIn,
      tokensOut: result.tokensOut,
    });
    return output === undefined
      ? { kind: 'fallback', reason: 'invalid_output' }
      : { kind: 'ok', output, model, latencyMs };
  }
}
