import {
  AppError,
  type IdempotencyService,
  type TxContext,
  normalizeEndpoint,
  requestHash,
} from '../../platform';
import type { Actor } from '../../auth';
import type { RequestInfo } from './amn.common';

/**
 * Idempotency-Key (api-contract §5, seq-02): the key is claimed inside the business transaction. A
 * replay (same user, endpoint and body) returns the stored response and writes nothing; the same key
 * with another user, endpoint or body is refused by the service (422 IDEMPOTENCY_MISMATCH). A call
 * without a key just runs.
 */
export async function idempotent<T>(
  idempotency: IdempotencyService,
  tx: TxContext,
  actor: Actor,
  req: RequestInfo,
  body: unknown,
  status: number,
  run: () => Promise<T>,
  required = false,
): Promise<T> {
  if (req.idempotencyKey === undefined) {
    if (required) {
      throw new AppError(400, 'BAD_REQUEST', 'Thiếu Idempotency-Key', undefined, [
        { field: 'Idempotency-Key', code: 'required' },
      ]);
    }
    return run();
  }
  const claim = await idempotency.claim(tx, {
    key: req.idempotencyKey,
    userId: actor.userId,
    endpoint: normalizeEndpoint(req.method, req.url),
    requestHash: requestHash(body),
  });
  if (claim.kind === 'replay') return claim.body as T;
  const result = await run();
  await idempotency.complete(tx, req.idempotencyKey, status, result);
  return result;
}
