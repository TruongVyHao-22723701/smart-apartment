import { describe, expect, it } from 'vitest';
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore -- plain JS tool scripts without type declarations
import * as data from '../../../../db/seed/demo-rich-data.mjs';
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore -- plain JS tool scripts without type declarations
import { seedDemoRich } from '../../../../db/seed/demo-rich.mjs';

// The add-only rich demo seed (db/seed/demo-rich.mjs): pure data checks and refusals, no database.
describe('demo-rich seed', () => {
  it('has 25 periods 2024-11 … 2026-11 (the first is the baseline) with the cutoff on the 25th', () => {
    const periods: { code: string; cutoff: string; start: string; kind: string }[] =
      data.billingPeriods();
    expect(periods).toHaveLength(25);
    expect(periods[0]?.code).toBe('2024-11');
    expect(periods[0]?.kind).toBe('first');
    expect(periods.at(-1)?.code).toBe('2026-11');
    for (const p of periods) {
      expect(p.cutoff).toBe(`${p.code}-25`);
      expect(p.start <= p.cutoff).toBe(true);
    }
  });

  it('prices water through the tiers (10 m³ at 6.000, then 7.500, then 9.000)', () => {
    expect(data.waterAmount(0)).toBe(0);
    expect(data.waterAmount(10_000)).toBe(60_000);
    expect(data.waterAmount(15_000)).toBe(60_000 + 5 * 7_500);
    expect(data.waterAmount(25_000)).toBe(60_000 + 75_000 + 5 * 9_000);
  });

  it('is deterministic and labels people as synthetic', () => {
    expect(data.makePerson(7, 'adult')).toEqual(data.makePerson(7, 'adult'));
    expect(data.makePerson(7, 'adult').fullName).toMatch(/\(demo\)$/);
    expect(data.makePerson(7, 'adult').email).toMatch(/@example\.test$/);
  });

  it('refuses online without the confirmation flag, before any connection', async () => {
    const env = {
      APP_ORIGINS: 'https://staging.example.test',
      OWNER_DATABASE_URL: 'postgres://sa_owner:x7Kq9ZpL2mNw@127.0.0.1:1/x',
    };
    await expect(seedDemoRich([], env)).rejects.toThrow(/cờ xác nhận/);
    await expect(seedDemoRich(['--confirm-synthetic-data=prod.example.test'], env)).rejects.toThrow(
      /không khớp/,
    );
  });
});
