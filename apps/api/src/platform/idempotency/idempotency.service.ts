import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { Clock } from '../clock/clock';
import { AppError } from '../errors/app-error';
import type { TxContext } from '../tx/tx-context';

type Id = string | number | bigint;

/** Default replay window (api-contract §5: 24 hours, configurable). */
export const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;
const KEY = /^[\x21-\x7e]{1,80}$/;
const ENDPOINT_MAX = 100;

export interface IdempotencyRequest {
  key: string;
  userId: Id;
  /** From {@link normalizeEndpoint}: method + the concrete path, ids included. */
  endpoint: string;
  /** From {@link requestHash}. */
  requestHash: string;
}

export type IdempotencyClaim = { kind: 'new' } | { kind: 'replay'; status: number; body: unknown };

/**
 * Technical replay (api-contract §5, AF-023). The key is claimed inside the business transaction:
 * a concurrent request with the same key waits on the primary key until the first one commits
 * (then it replays) or rolls back (then it takes the key). A stored response is returned only when
 * user, endpoint and request hash all match; otherwise 422 IDEMPOTENCY_MISMATCH without the body.
 */
@Injectable()
export class IdempotencyService {
  constructor(@Inject(Clock) private readonly clock: Clock) {}

  async claim(
    tx: TxContext,
    req: IdempotencyRequest,
    ttlMs = IDEMPOTENCY_TTL_MS,
  ): Promise<IdempotencyClaim> {
    if (!KEY.test(req.key)) {
      throw new AppError(
        400,
        'BAD_REQUEST',
        'Idempotency-Key không hợp lệ',
        'Tối đa 80 ký tự in được.',
      );
    }
    if (req.endpoint.length > ENDPOINT_MAX) {
      throw new AppError(400, 'BAD_REQUEST', 'Đường dẫn quá dài cho Idempotency-Key');
    }
    const now = this.clock.now();
    const row = {
      key: req.key,
      user_id: String(req.userId),
      endpoint: req.endpoint,
      request_hash: req.requestHash,
      created_at: now,
      expires_at: new Date(now.getTime() + ttlMs),
    };
    // A key past its window is free again: the conflicting row is replaced, never replayed.
    const taken = await tx.db
      .insertInto('idempotency_key')
      .values(row)
      .onConflict((oc) =>
        oc
          .column('key')
          .doUpdateSet({ ...row, response_status: null, response_body: null })
          .where('idempotency_key.expires_at', '<=', now),
      )
      .returning('key')
      .executeTakeFirst();
    if (taken) return { kind: 'new' };

    const stored = await tx.db
      .selectFrom('idempotency_key')
      .select(['user_id', 'endpoint', 'request_hash', 'response_status', 'response_body'])
      .where('key', '=', req.key)
      .executeTakeFirstOrThrow();
    const same =
      stored.user_id === String(req.userId) &&
      stored.endpoint === req.endpoint &&
      stored.request_hash === req.requestHash;
    if (!same || stored.response_status === null) {
      throw new AppError(
        422,
        'IDEMPOTENCY_MISMATCH',
        'Idempotency-Key đã được dùng cho yêu cầu khác',
        'Hãy tạo khóa mới cho yêu cầu này.',
      );
    }
    return { kind: 'replay', status: stored.response_status, body: stored.response_body };
  }

  /** Stores the response in the same transaction as the business change. */
  async complete(tx: TxContext, key: string, status: number, body: unknown): Promise<void> {
    await tx.db
      .updateTable('idempotency_key')
      .set({ response_status: status, response_body: JSON.stringify(body ?? null) })
      .where('key', '=', key)
      .execute();
  }
}

/** `METHOD /path` with the concrete ids, no query string, no trailing or doubled slashes. */
export function normalizeEndpoint(method: string, url: string): string {
  const path = (url.split(/[?#]/, 1)[0] ?? '').replace(/\/{2,}/g, '/').replace(/(.)\/$/, '$1');
  return `${method.toUpperCase()} ${path}`;
}

/** SHA-256 (hex) of the body as canonical JSON: object keys sorted, so key order does not matter. */
export function requestHash(body: unknown): string {
  return createHash('sha256').update(canonical(body)).digest('hex');
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}
