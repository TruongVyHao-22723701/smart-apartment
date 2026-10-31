import { Inject, Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { Clock } from '../clock/clock';
import { RATE_LIMIT_CONFIG, type RateLimitConfig } from './rate-limit.config';

export interface HitResult {
  allowed: boolean;
  /** Milliseconds until a new hit would be allowed; 0 when allowed. */
  retryAfterMs: number;
}

/**
 * Counter store behind the rate limiter (ADR-P13: the store is swappable). The in-process
 * implementation is enough for ONE API instance; a second instance needs a shared store first.
 */
export abstract class RateLimitStore {
  /** Counts one hit on `key` when the window has room; a denied hit is not counted. */
  abstract hit(key: string, limit: number, windowMs: number, now: number): HitResult;
  /** Forgets keys whose window has passed. */
  abstract cleanup(now: number): number;
  abstract size(): number;
}

interface Entry {
  /** Timestamps (ms) of the allowed hits still inside the window, oldest first (sliding log). */
  hits: number[];
  windowMs: number;
  limit: number;
}

/**
 * Sliding-log counter in a Map. Memory is bounded twice: expired keys are removed by `cleanup`
 * (timer in the Nest lifecycle) and the number of keys has a hard cap (least recently used goes
 * first, but a key that is blocking right now goes last: flooding with random keys must not reset the
 * counter of a client that was already stopped; review R3-01). Each key holds at most `limit` numbers. Single instance only.
 */
@Injectable()
export class InProcessRateLimitStore
  extends RateLimitStore
  implements OnModuleInit, OnModuleDestroy
{
  private readonly entries = new Map<string, Entry>();
  private timer?: NodeJS.Timeout;

  constructor(
    @Inject(RATE_LIMIT_CONFIG) private readonly config: RateLimitConfig,
    @Inject(Clock) private readonly clock: Clock,
  ) {
    super();
  }

  onModuleInit(): void {
    this.timer = setInterval(() => this.cleanup(this.clock.now().getTime()), this.config.cleanupMs);
    this.timer.unref(); // never keeps the process alive
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    this.entries.clear();
  }

  hit(key: string, limit: number, windowMs: number, now: number): HitResult {
    const entry = this.entries.get(key) ?? { hits: [], windowMs, limit };
    entry.windowMs = windowMs;
    entry.limit = limit;
    const from = now - windowMs;
    let drop = 0;
    while (drop < entry.hits.length && entry.hits[drop]! <= from) drop++;
    if (drop > 0) entry.hits.splice(0, drop);

    // Re-insert so Map order is least-recently-used first.
    this.entries.delete(key);
    let result: HitResult;
    if (entry.hits.length >= limit) {
      result = { allowed: false, retryAfterMs: Math.max(1, entry.hits[0]! + windowMs - now) };
    } else {
      entry.hits.push(now);
      result = { allowed: true, retryAfterMs: 0 };
    }
    this.entries.set(key, entry);
    while (this.entries.size > this.config.maxKeys) this.evict(now);
    return result;
  }

  /** Drops the least recently used key that is not blocking; only if all block, the oldest one. */
  private evict(now: number): void {
    for (const [key, entry] of this.entries) {
      const blocking = entry.hits.length >= entry.limit && entry.hits[0]! + entry.windowMs > now;
      if (!blocking) return void this.entries.delete(key);
    }
    this.entries.delete(this.entries.keys().next().value as string);
  }

  cleanup(now: number): number {
    let removed = 0;
    for (const [key, entry] of this.entries) {
      const newest = entry.hits[entry.hits.length - 1];
      if (newest === undefined || newest + entry.windowMs <= now) {
        this.entries.delete(key);
        removed++;
      }
    }
    return removed;
  }

  size(): number {
    return this.entries.size;
  }
}
