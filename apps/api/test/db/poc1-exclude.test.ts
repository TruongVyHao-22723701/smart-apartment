import { join } from 'node:path';
import { runner } from 'node-pg-migrate';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { appUrl, hasDb, ownerUrl, sqlState } from './db-urls';

// PoC-1 (plan §5.3): SQL-first migrations, run by the same node-pg-migrate runner as db/migrations,
// can express the EXCLUDE constraints and grants the design needs. Runs in the throwaway schema poc1.
const EXCLUSION_VIOLATION = '23P01';
const INSUFFICIENT_PRIVILEGE = '42501';

describe.skipIf(!hasDb)('PoC-1: EXCLUDE constraints and grants on PostgreSQL 17', () => {
  const schema = 'poc1';
  let owner: Pool;
  let app: Pool;

  beforeAll(async () => {
    owner = new Pool({ connectionString: ownerUrl });
    app = new Pool({ connectionString: appUrl });
    await owner.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    const applied = await runner({
      databaseUrl: ownerUrl!,
      dir: join(__dirname, 'poc1-migrations'),
      migrationsTable: 'pgmigrations',
      schema,
      createSchema: true,
      direction: 'up',
      checkOrder: true,
      log: () => undefined,
    });
    expect(applied.map((m) => m.name)).toEqual(['20261030160000_poc1_exclude']);
  });

  afterAll(async () => {
    await owner.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await Promise.all([owner.end(), app.end()]);
  });

  it('rejects an overlapping slot for the same amenity', async () => {
    await owner.query(
      `INSERT INTO ${schema}.slot_booking (amenity_id, during) VALUES (1, '[2026-11-01 08:00+07, 2026-11-01 09:00+07)')`,
    );
    // Touching ranges are fine: [08:00, 09:00) and [09:00, 10:00) do not overlap.
    await owner.query(
      `INSERT INTO ${schema}.slot_booking (amenity_id, during) VALUES (1, '[2026-11-01 09:00+07, 2026-11-01 10:00+07)')`,
    );
    const state = await sqlState(() =>
      owner.query(
        `INSERT INTO ${schema}.slot_booking (amenity_id, during) VALUES (1, '[2026-11-01 08:30+07, 2026-11-01 09:30+07)')`,
      ),
    );
    expect(state).toBe(EXCLUSION_VIOLATION);
  });

  it('rejects two owners of one unit over overlapping dates, but allows co-residents', async () => {
    await owner.query(
      `INSERT INTO ${schema}.residency (unit_id, person_id, relation, valid) VALUES (10, 1, 'owner', '[2026-01-01, 2027-01-01)')`,
    );
    await owner.query(
      `INSERT INTO ${schema}.residency (unit_id, person_id, relation, valid) VALUES (10, 2, 'tenant', '[2026-03-01, 2026-09-01)')`,
    );
    const state = await sqlState(() =>
      owner.query(
        `INSERT INTO ${schema}.residency (unit_id, person_id, relation, valid) VALUES (10, 3, 'owner', '[2026-06-01, 2026-12-01)')`,
      ),
    );
    expect(state).toBe(EXCLUSION_VIOLATION);
  });

  it('enforces the grant: sa_app may insert but not update', async () => {
    await app.query(
      `INSERT INTO ${schema}.slot_booking (amenity_id, during) VALUES (2, '[2026-11-02 08:00+07, 2026-11-02 09:00+07)')`,
    );
    expect(
      await sqlState(() => app.query(`UPDATE ${schema}.slot_booking SET amenity_id = 3`)),
    ).toBe(INSUFFICIENT_PRIVILEGE);
  });
});
