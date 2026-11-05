import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module';
import { BillingPeriodReader } from '../../src/modules/mtr';
import { UnitAreaReader } from '../../src/modules/res';
import { TxRunner } from '../../src/platform';
import { appUrl, hasDb, ownerUrl } from '../db/db-urls';

// T08-S06-3 read ports: unit area (RES) and billing period (MTR) for FEE and PAY, against a real PostgreSQL.
describe.skipIf(!hasDb)('UnitAreaReader and BillingPeriodReader', { timeout: 60_000 }, () => {
  const tag = randomUUID().slice(0, 6);
  let owner: Pool;
  let tx: TxRunner;
  let units: UnitAreaReader;
  let periods: BillingPeriodReader;
  let bld: string;
  let other: string;
  const ids: string[] = [];
  let p10: string;
  let p11: string;

  beforeAll(async () => {
    owner = new Pool({ connectionString: ownerUrl });
    const project = (
      await owner.query(`INSERT INTO project (name) VALUES ('Dự án cổng đọc') RETURNING id`)
    ).rows[0].id;
    const building = async (code: string) =>
      String(
        (
          await owner.query(
            `INSERT INTO building (project_id, code, name) VALUES ($1, $2, 'Tòa') RETURNING id`,
            [project, `${code}${tag}`],
          )
        ).rows[0].id,
      );
    bld = await building('A');
    other = await building('B');
    for (const [i, area] of [7000, null, 5155].entries()) {
      ids.push(
        String(
          (
            await owner.query(
              `INSERT INTO unit (building_id, floor, code, area_m2_x100) VALUES ($1, 1, $2, $3) RETURNING id`,
              [bld, `U${i}${tag}`, area],
            )
          ).rows[0].id,
        ),
      );
    }
    await owner.query(`INSERT INTO unit (building_id, floor, code) VALUES ($1, 1, $2)`, [
      other,
      `X${tag}`,
    ]);
    const period = async (code: string, start: string, cutoff: string, lock: boolean) =>
      String(
        (
          await owner.query(
            `INSERT INTO billing_period (project_id, code, cutoff_date, period_start, reading_locked_at)
             VALUES ($1, $2, $3, $4, ${lock ? 'now()' : 'NULL'}) RETURNING id`,
            [project, code, cutoff, start],
          )
        ).rows[0].id,
      );
    p10 = await period('2026-10', '2026-09-26', '2026-10-25', true);
    p11 = await period('2026-11', '2026-10-26', '2026-11-25', false);
    const app = (
      await Test.createTestingModule({
        imports: [
          AppModule.forRoot({
            databaseUrl: appUrl!,
            logStream: new Writable({ write: (_c, _e, done) => done() }),
          }),
        ],
      }).compile()
    ).createNestApplication();
    await app.init();
    tx = app.get(TxRunner, { strict: false });
    units = app.get(UnitAreaReader, { strict: false });
    periods = app.get(BillingPeriodReader, { strict: false });
    afterAll(async () => {
      await app.close();
      await owner.end();
    });
  });

  it('lists the units of one building by ascending id, with keyset paging', async () => {
    const first = await tx.run((t) => units.listByBuilding(t, bld, { limit: 2 }));
    expect(first.map((u) => u.unitId)).toEqual(ids.slice(0, 2));
    expect(first.map((u) => u.areaM2x100)).toEqual([7000, null]);
    const rest = await tx.run((t) =>
      units.listByBuilding(t, bld, { afterId: first[1]!.unitId, limit: 2 }),
    );
    expect(rest.map((u) => u.unitId)).toEqual([ids[2]]);
    expect(rest[0]!.buildingId).toBe(bld);
  });

  it('gets one unit; an unknown id is undefined', async () => {
    expect((await tx.run((t) => units.get(t, ids[2]!)))?.areaM2x100).toBe(5155);
    expect(await tx.run((t) => units.get(t, '999999999'))).toBeUndefined();
  });

  it('reads a period with its lock flags', async () => {
    const a = await tx.run((t) => periods.get(t, p10));
    expect(a).toMatchObject({
      code: '2026-10',
      cutoffDate: '2026-10-25',
      periodStart: '2026-09-26',
      readingsLocked: true,
      financialClosed: false,
    });
    expect((await tx.run((t) => periods.get(t, p11)))?.readingsLocked).toBe(false);
  });

  it('the booking period of a day is the latest that has started (FR-PAY-14)', async () => {
    const at = (d: string) => tx.run((t) => periods.currentFor(t, bld, d));
    expect((await at('2026-10-10'))?.id).toBe(p10);
    expect((await at('2026-10-25'))?.id).toBe(p10);
    expect((await at('2026-10-26'))?.id).toBe(p11);
    // After the last cutoff and before the next period is opened: still the last one.
    expect((await at('2026-12-03'))?.id).toBe(p11);
    expect(await at('2026-01-01')).toBeUndefined();
    expect(await tx.run((t) => periods.currentFor(t, '999999999', '2026-10-10'))).toBeUndefined();
  });
});
