import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { appUrl, hasDb, ownerUrl, sqlState } from './db-urls';

// PoC-1 (plan §5.3): SQL-first migrations can express the EXCLUDE constraints the design needs.
// Runs in a throwaway schema; the real tables arrive in S01 (residency) and S12 (amenity booking).
const EXCLUSION_VIOLATION = '23P01';
const INSUFFICIENT_PRIVILEGE = '42501';

describe.skipIf(!hasDb)('PoC-1: EXCLUDE constraints and grants on PostgreSQL 17', () => {
  const schema = `poc_l0a2_${randomUUID().slice(0, 8)}`;
  let owner: Pool;
  let app: Pool;

  beforeAll(async () => {
    owner = new Pool({ connectionString: ownerUrl });
    app = new Pool({ connectionString: appUrl });
    await owner.query(`
      CREATE SCHEMA ${schema};
      CREATE TABLE ${schema}.slot_booking (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        amenity_id bigint NOT NULL,
        during tstzrange NOT NULL,
        CONSTRAINT slot_no_overlap EXCLUDE USING gist (amenity_id WITH =, during WITH &&)
      );
      CREATE TABLE ${schema}.residency (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        unit_id bigint NOT NULL,
        person_id bigint NOT NULL,
        relation varchar(20) NOT NULL,
        valid daterange NOT NULL,
        CONSTRAINT one_owner_per_period EXCLUDE USING gist (unit_id WITH =, valid WITH &&)
          WHERE (relation = 'owner')
      );
      GRANT USAGE ON SCHEMA ${schema} TO sa_app;
      GRANT SELECT, INSERT ON ${schema}.slot_booking TO sa_app;
    `);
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
