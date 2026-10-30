const BASE_MS = 30_000;
const MAX_MS = 3_600_000;

/**
 * Wait before attempt n+1 after attempt n failed: `min(30 s * 2^(n-1), 1 h)` plus up to 10 % jitter
 * (sequence-detailed §3). `random` returns [0, 1) and is injectable for tests.
 */
export function backoffMs(attempts: number, random: () => number = Math.random): number {
  const exponent = Math.min(Math.max(attempts, 1) - 1, 20);
  const base = Math.min(BASE_MS * 2 ** exponent, MAX_MS);
  return Math.round(base + base * 0.1 * random());
}
