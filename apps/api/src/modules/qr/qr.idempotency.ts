import {
  AppError,
  type IdempotencyService,
  type TxContext,
  normalizeEndpoint,
  requestHash,
} from '../../platform';
import type { Actor } from '../../auth';
import type { RequestInfo } from './qr.common';

/**
 * Idempotency-Key (api-contract §5, seq-02): the key is claimed inside the business transaction. A replay (same
 * user, endpoint and body) returns the stored response and writes nothing. A call without a key just runs, unless
 * the endpoint requires one.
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
  /**
   * For a response that carries a secret (a pass code): `strip` makes the copy kept for 24 h, `restore` rebuilds the
   * secret from it on a replay, so the table never holds the secret itself.
   */
  secret?: { strip: (result: T) => unknown; restore: (stored: unknown) => T },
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
  if (claim.kind === 'replay') return secret ? secret.restore(claim.body) : (claim.body as T);
  const result = await run();
  await idempotency.complete(
    tx,
    req.idempotencyKey,
    status,
    secret ? secret.strip(result) : result,
  );
  return result;
}
