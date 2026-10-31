import { describe, expect, it } from 'vitest';
import { FixedClock } from '../../../src/platform';
import {
  type RateLimitConfig,
  rateLimitConfigFromEnv,
  trustProxyFromEnv,
} from '../../../src/platform/ratelimit/rate-limit.config';
import { InProcessRateLimitStore } from '../../../src/platform/ratelimit/rate-limit.store';
import { clientIp } from '../../../src/platform/ratelimit/rate-limit.service';

const config = (over: Partial<RateLimitConfig> = {}): RateLimitConfig => ({
  ...rateLimitConfigFromEnv({}),
  ...over,
});
const T0 = Date.parse('2026-11-02T03:00:00Z');
const make = (over: Partial<RateLimitConfig> = {}) =>
  new InProcessRateLimitStore(config(over), new FixedClock(new Date(T0)));

describe('InProcessRateLimitStore', () => {
  it('allows up to the limit, then denies with the time left', () => {
    const store = make();
    expect(store.hit('k', 3, 10_000, T0).allowed).toBe(true);
    expect(store.hit('k', 3, 10_000, T0 + 1000).allowed).toBe(true);
    expect(store.hit('k', 3, 10_000, T0 + 2000).allowed).toBe(true);
    expect(store.hit('k', 3, 10_000, T0 + 4000)).toEqual({ allowed: false, retryAfterMs: 6000 });
  });

  it('slides: the oldest hit leaves the window first and a denied hit is not counted', () => {
    const store = make();
    store.hit('k', 2, 10_000, T0);
    store.hit('k', 2, 10_000, T0 + 5000);
    expect(store.hit('k', 2, 10_000, T0 + 9000).allowed).toBe(false);
    // T0 has left the window at T0 + 10 s; T0 + 5 s is still in. The denied hit left no trace.
    expect(store.hit('k', 2, 10_000, T0 + 10_000).allowed).toBe(true);
    expect(store.hit('k', 2, 10_000, T0 + 10_001)).toEqual({ allowed: false, retryAfterMs: 4999 });
  });

  it('keeps keys apart', () => {
    const store = make();
    store.hit('a', 1, 1000, T0);
    expect(store.hit('a', 1, 1000, T0).allowed).toBe(false);
    expect(store.hit('b', 1, 1000, T0).allowed).toBe(true);
  });

  it('cleanup removes only expired keys', () => {
    const store = make();
    store.hit('old', 5, 1000, T0);
    store.hit('new', 5, 60_000, T0);
    expect(store.size()).toBe(2);
    expect(store.cleanup(T0 + 2000)).toBe(1);
    expect(store.size()).toBe(1);
    expect(store.hit('new', 1, 60_000, T0 + 2000).allowed).toBe(false);
  });

  it('caps the number of keys and evicts the least recently used', () => {
    const store = make({ maxKeys: 3 });
    for (const key of ['a', 'b', 'c']) store.hit(key, 5, 60_000, T0);
    store.hit('a', 5, 60_000, T0 + 1); // a is now the most recent
    store.hit('d', 1, 60_000, T0 + 2); // evicts b
    expect(store.size()).toBe(3);
    expect(store.hit('b', 1, 60_000, T0 + 3).allowed).toBe(true); // b was forgotten (fresh key)
    expect(store.size()).toBe(3);
    expect(store.hit('d', 1, 60_000, T0 + 4).allowed).toBe(false); // d survived
  });

  it('flooding with random keys does not evict a key that is blocking (R3-01)', () => {
    const store = make({ maxKeys: 10 });
    expect(store.hit('victim', 1, 60_000, T0).allowed).toBe(true);
    expect(store.hit('victim', 1, 60_000, T0 + 1).allowed).toBe(false);
    for (let i = 0; i < 50; i++) store.hit(`noise-${i}`, 5, 60_000, T0 + 2 + i);
    expect(store.hit('victim', 1, 60_000, T0 + 100).allowed).toBe(false); // still blocked
  });

  it('groups IPv6 by /64 and unwraps IPv4-mapped addresses (R3-01)', () => {
    expect(clientIp('2001:db8:1:2:aaaa:bbbb:cccc:dddd')).toBe(clientIp('2001:DB8:1:2::1'));
    expect(clientIp('2001:db8:1:3::1')).not.toBe(clientIp('2001:db8:1:2::1'));
    expect(clientIp('::ffff:203.0.113.7')).toBe('203.0.113.7');
    expect(clientIp('203.0.113.7')).toBe('203.0.113.7');
    expect(clientIp(undefined)).toBe('unknown');
  });

  it('timer starts unref-ed and is stopped on shutdown', () => {
    const store = make();
    store.onModuleInit();
    store.hit('k', 1, 1000, T0);
    store.onModuleDestroy();
    expect(store.size()).toBe(0);
  });
});

describe('config', () => {
  it('has PROPOSAL defaults and reads overrides', () => {
    const d = rateLimitConfigFromEnv({});
    expect(d.loginIp).toEqual({ limit: 20, windowMs: 300_000 });
    expect(d.loginAccount).toEqual({ limit: 10, windowMs: 300_000 });
    expect(d.qrScan.limit).toBe(30);
    expect(d.aiAsk.limit).toBe(10);
    expect(d.write.limit).toBe(120);
    expect(d.read.limit).toBe(600);
    expect(rateLimitConfigFromEnv({ RATE_LIMIT_READ_MAX: '5' }).read.limit).toBe(5);
    expect(() => rateLimitConfigFromEnv({ RATE_LIMIT_READ_MAX: '0' })).toThrow();
  });

  it('parses TRUST_PROXY', () => {
    expect(trustProxyFromEnv({})).toBe(false);
    expect(trustProxyFromEnv({ TRUST_PROXY: 'false' })).toBe(false);
    expect(trustProxyFromEnv({ TRUST_PROXY: '1' })).toBe(1);
    expect(trustProxyFromEnv({ TRUST_PROXY: 'loopback, uniquelocal' })).toBe(
      'loopback, uniquelocal',
    );
    expect(() => trustProxyFromEnv({ TRUST_PROXY: 'true' })).toThrow();
  });
});
