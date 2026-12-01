import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import { sql } from 'kysely';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  AppError,
  ApprovalPort,
  ApprovalSettingsPort,
  FixedClock,
  Clock,
  PlatformModule,
  TxRunner,
  type ApprovalActor,
} from '../../../src/platform';
import { DbModule } from '../../../src/platform/db/db.module';
import { appUrl, hasDb, ownerUrl, sqlState } from '../../db/db-urls';
import { insertPerson } from '../../fixtures/person';
import type { INestApplication } from '@nestjs/common';

// T08-L0A-7: approval_request and the shared approval service, against a real PostgreSQL.
// A fake request type (`test_run_xxxx`) stands for fee_notice / adjustment / vehicle (NT-D1…D3).
const RESTRICT_VIOLATION = '23001';
const CHECK_VIOLATION = '23514';
const INSUFFICIENT_PRIVILEGE = '42501';

const settings = { separation: true, bqt: false };

describe.skipIf(!hasDb)('approval service (NT-D1…D3)', { timeout: 30_000 }, () => {
  const clock = new FixedClock(new Date('2026-11-02T03:00:00Z'));
  const run = randomUUID().slice(0, 8);
  const subjectType = `test_${run}`;
  let nextSubject = 1;
  let app: INestApplication;
  let owner: Pool;
  let approval: ApprovalPort;
  let txr: TxRunner;
  let maker: string;
  let checker: string;
  let bqtUser: string;
  let buildingId: string;

  const actor = (userId: string, ...roles: string[]): ApprovalActor => ({ userId, roles });
  const BQL: string[] = ['BQL_HEAD'];
  const audits = async (action: string, objectId: string) =>
    (
      await owner.query(
        'SELECT * FROM audit_log WHERE action = $1 AND object_id = $2 ORDER BY id',
        [action, objectId],
      )
    ).rows;
  const subject = () => String(Date.now() * 1000 + nextSubject++);
  const create = (subjectId: string, extra: Record<string, unknown> = {}) =>
    txr.run((tx) =>
      approval.create(tx, {
        subjectType,
        subjectId,
        buildingId,
        stepRole: 'BQL_HEAD',
        requestedBy: maker,
        bqtEligible: true,
        ...extra,
      }),
    );
  const decide = (
    approvalId: string,
    decision: 'approved' | 'rejected',
    who: ApprovalActor,
    reason?: string,
  ) => txr.run((tx) => approval.decide(tx, { approvalId, decision, actor: who, reason }));
  const codeOf = async (fn: () => Promise<unknown>): Promise<string | undefined> => {
    try {
      await fn();
    } catch (err) {
      if (err instanceof AppError) return err.code;
      throw err;
    }
    return undefined;
  };

  async function makeUser(): Promise<string> {
    const { rows } = await owner.query(
      `INSERT INTO user_account (person_id, login_id, password_hash)
       VALUES ($1, $2, 'x') RETURNING id`,
      [await insertPerson(owner, 'Appr'), `appr-${run}-${randomUUID()}`],
    );
    return String(rows[0].id);
  }

  beforeAll(async () => {
    owner = new Pool({ connectionString: ownerUrl });
    const moduleRef = await Test.createTestingModule({
      imports: [DbModule.forRoot(appUrl!), PlatformModule],
    })
      .overrideProvider(Clock)
      .useValue(clock)
      .overrideProvider(ApprovalSettingsPort)
      .useValue({
        separationOfDuties: () => Promise.resolve(settings.separation),
        bqtStepEnabled: () => Promise.resolve(settings.bqt),
      })
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
    approval = app.get(ApprovalPort);
    txr = app.get(TxRunner);
    maker = await makeUser();
    checker = await makeUser();
    bqtUser = await makeUser();
    const project = await owner.query(`INSERT INTO project (name) VALUES ($1) RETURNING id`, [
      `appr-${run}`,
    ]);
    const building = await owner.query(
      `INSERT INTO building (project_id, code, name) VALUES ($1, 'A', 'Tòa thử') RETURNING id`,
      [project.rows[0].id],
    );
    buildingId = String(building.rows[0].id);
  });

  afterAll(async () => {
    // approval_request and audit_log are append-only: test rows stay, keyed by a random run id.
    await app.close();
    await owner.end();
  });

  it('table: owned by sa_owner, sa_app has no DELETE, rows cannot be deleted even by the owner', async () => {
    const { rows } = await owner.query(
      `SELECT r.rolname FROM pg_class c JOIN pg_roles r ON r.oid = c.relowner WHERE c.relname = 'approval_request'`,
    );
    expect(rows[0].rolname).toBe('sa_owner');
    const appPool = new Pool({ connectionString: appUrl });
    try {
      expect(await sqlState(() => appPool.query('DELETE FROM approval_request'))).toBe(
        INSUFFICIENT_PRIVILEGE,
      );
    } finally {
      await appPool.end();
    }
    expect(await sqlState(() => owner.query('DELETE FROM approval_request'))).toBe(
      RESTRICT_VIOLATION,
    );
  });

  it('create: writes pending step 1, audits, and refuses a duplicate round', async () => {
    const s = subject();
    const [step1] = await create(s);
    expect(step1).toMatchObject({ step: 1, round: 1, status: 'pending', requestedBy: maker });
    expect((await audits('approval.request', step1!.id)).length).toBe(1);
    // L7-05: one open chain per subject.
    expect(await codeOf(() => create(s))).toBe('APPROVAL_PENDING');
    expect(await codeOf(() => create(s, { round: 2 }))).toBe('APPROVAL_PENDING');
    await decide(step1!.id, 'rejected', actor(checker, ...BQL), 'sai số liệu');
    // Resubmission after the rejection is round + 1 by default; an existing round is a duplicate.
    const [again] = await create(s);
    expect(again!.round).toBe(2);
    await decide(again!.id, 'rejected', actor(checker, ...BQL), 'sai tiếp');
    expect(await codeOf(() => create(s, { round: 1 }))).toBe('APPROVAL_DUPLICATE');
  });

  it('L7-05: concurrent creates for one subject, exactly one wins', async () => {
    const s = subject();
    const results = await Promise.allSettled([create(s), create(s), create(s)]);
    expect(results.filter((x) => x.status === 'fulfilled').length).toBe(1);
    for (const x of results) {
      if (x.status === 'rejected') expect((x.reason as AppError).code).toBe('APPROVAL_PENDING');
    }
  });

  it('L7-02: a row inserted already decided is refused by the table', async () => {
    const ins = (cols: string, vals: string) =>
      sqlState(() =>
        owner.query(
          `INSERT INTO approval_request (subject_type, subject_id, step, step_role, requested_by, ${cols})
           VALUES ($1, $2, 1, 'BQL_HEAD', $3, ${vals})`,
          [subjectType, subject(), maker],
        ),
      );
    expect(await ins('status', "'approved'")).toBe(CHECK_VIOLATION);
    expect(await ins('reason', "'x'")).toBe(CHECK_VIOLATION);
    expect(await ins('status, decided_by, decided_at', `'approved', ${checker}, now()`)).toBe(
      CHECK_VIOLATION,
    );
  });

  it('NT-D1/D2: the maker cannot approve their own request while separation is on', async () => {
    settings.separation = true;
    const [r] = await create(subject());
    expect(await codeOf(() => decide(r!.id, 'approved', actor(maker, ...BQL)))).toBe(
      'SEPARATION_OF_DUTIES',
    );
    // Nothing changed and nothing audited as an approval or as separation_disabled.
    const row = (await owner.query('SELECT status FROM approval_request WHERE id = $1', [r!.id]))
      .rows[0];
    expect(row.status).toBe('pending');
    expect((await audits('approval.approve', r!.id)).length).toBe(0);
    expect((await audits('separation_disabled', r!.id)).length).toBe(0);
    // A different person can.
    const res = await decide(r!.id, 'approved', actor(checker, ...BQL));
    expect(res).toMatchObject({ chainApproved: true, separationWaived: false });
    expect(res.approval).toMatchObject({ status: 'approved', decidedBy: checker });
    expect((await audits('approval.approve', r!.id)).length).toBe(1);
    expect((await audits('separation_disabled', r!.id)).length).toBe(0);
  });

  it('NT-D1/D2: the database refuses a self-approval that bypasses the service', async () => {
    const [r] = await create(subject());
    const sql = `UPDATE approval_request SET status = 'approved', decided_by = requested_by,
                 decided_at = now() WHERE id = $1`;
    expect(await sqlState(() => owner.query(sql, [r!.id]))).toBe(CHECK_VIOLATION);
    // L7-03: the maker may not reject either; the withdrawal is cancelPending.
    expect(await codeOf(() => decide(r!.id, 'rejected', actor(maker, ...BQL), 'rút lại'))).toBe(
      'SEPARATION_OF_DUTIES',
    );
    const rej = `UPDATE approval_request SET status = 'rejected', decided_by = requested_by,
                 decided_at = now(), reason = 'x' WHERE id = $1`;
    expect(await sqlState(() => owner.query(rej, [r!.id]))).toBe(CHECK_VIOLATION);
    const n = await txr.run((tx) =>
      approval.cancelPending(
        tx,
        { subjectType, subjectId: r!.subjectId },
        { userId: maker, reason: 'rút đề nghị' },
      ),
    );
    expect(n).toBe(1);
    expect((await audits('approval.cancel', r!.id)).length).toBe(1);
  });

  it('L7-03: separation off lets the maker reject, audited separation_disabled', async () => {
    settings.separation = false;
    try {
      const [r] = await create(subject());
      const res = await decide(r!.id, 'rejected', actor(maker, ...BQL), 'tự từ chối');
      expect(res.separationWaived).toBe(true);
      expect((await audits('separation_disabled', r!.id)).length).toBe(1);
    } finally {
      settings.separation = true;
    }
  });

  it('L7-06: the waiver ends right after the waived update, inside the same transaction', async () => {
    settings.separation = false;
    try {
      const [a] = await create(subject());
      const [b] = await create(subject());
      const code = await codeOf(async () => {
        await txr.run(async (tx) => {
          await approval.decide(tx, {
            approvalId: a!.id,
            decision: 'approved',
            actor: actor(maker, ...BQL),
          });
          // Same transaction, other request, raw self-approval: the trigger must refuse it.
          await sql`UPDATE approval_request SET status = 'approved', decided_by = requested_by,
                    decided_at = now() WHERE id = ${b!.id}`.execute(tx.db);
        });
      });
      // A raw pg error is not an AppError, so codeOf rethrows it; reaching here means no error.
      expect(code).toBe('unreachable');
    } catch (err) {
      expect((err as { code?: string }).code).toBe(CHECK_VIOLATION);
    } finally {
      settings.separation = true;
    }
  });

  it('NT-D3: separation off lets the maker approve and writes separation_disabled', async () => {
    settings.separation = false;
    try {
      const [r] = await create(subject());
      const res = await decide(r!.id, 'approved', actor(maker, ...BQL));
      expect(res).toMatchObject({ chainApproved: true, separationWaived: true });
      const waived = await audits('separation_disabled', r!.id);
      expect(waived.length).toBe(1);
      expect(String(waived[0].actor_user_id)).toBe(maker);
      expect(String(waived[0].building_id)).toBe(buildingId);
      expect((await audits('approval.approve', r!.id)).length).toBe(1);
      // A different checker needs no waiver, so no separation_disabled event.
      const [r2] = await create(subject());
      await decide(r2!.id, 'approved', actor(checker, ...BQL));
      expect((await audits('separation_disabled', r2!.id)).length).toBe(0);
    } finally {
      settings.separation = true;
    }
  });

  it('waiver does not leak: the trigger setting is transaction-local', async () => {
    settings.separation = false;
    const [r] = await create(subject());
    await decide(r!.id, 'approved', actor(maker, ...BQL));
    settings.separation = true;
    const [r2] = await create(subject());
    const sql = `UPDATE approval_request SET status = 'approved', decided_by = requested_by,
                 decided_at = now() WHERE id = $1`;
    expect(await sqlState(() => owner.query(sql, [r2!.id]))).toBe(CHECK_VIOLATION);
  });

  it('state: no double decision, reject needs a reason, role is checked', async () => {
    const [r] = await create(subject());
    expect(await codeOf(() => decide(r!.id, 'rejected', actor(checker, ...BQL), '  '))).toBe(
      'VALIDATION',
    );
    expect(await codeOf(() => decide(r!.id, 'approved', actor(checker, 'ACCOUNTANT')))).toBe(
      'FORBIDDEN',
    );
    await decide(r!.id, 'approved', actor(checker, ...BQL));
    expect(await codeOf(() => decide(r!.id, 'approved', actor(checker, ...BQL)))).toBe(
      'APPROVAL_NOT_PENDING',
    );
    expect(await codeOf(() => decide(r!.id, 'rejected', actor(checker, ...BQL), 'x'))).toBe(
      'APPROVAL_NOT_PENDING',
    );
    expect(await codeOf(() => decide('999999999999', 'approved', actor(checker, ...BQL)))).toBe(
      'APPROVAL_NOT_FOUND',
    );
    // The table itself refuses to move a decided row.
    expect(
      await sqlState(() =>
        owner.query(`UPDATE approval_request SET status = 'rejected', reason = 'x' WHERE id = $1`, [
          r!.id,
        ]),
      ),
    ).toBe(RESTRICT_VIOLATION);
  });

  it('concurrency: two simultaneous approvals, exactly one wins', async () => {
    const [r] = await create(subject());
    const other = await makeUser();
    const results = await Promise.allSettled([
      decide(r!.id, 'approved', actor(checker, ...BQL)),
      decide(r!.id, 'approved', actor(other, ...BQL)),
      decide(r!.id, 'rejected', actor(checker, ...BQL), 'đồng thời'),
    ]);
    expect(results.filter((x) => x.status === 'fulfilled').length).toBe(1);
    for (const x of results) {
      if (x.status === 'rejected') expect((x.reason as AppError).code).toBe('APPROVAL_NOT_PENDING');
    }
    const decided =
      (await audits('approval.approve', r!.id)).length +
      (await audits('approval.reject', r!.id)).length;
    expect(decided).toBe(1);
  });

  it('rollback: a failure after the decision leaves the request pending and unaudited', async () => {
    const [r] = await create(subject());
    await expect(
      txr.run(async (tx) => {
        await approval.decide(tx, {
          approvalId: r!.id,
          decision: 'approved',
          actor: actor(checker, ...BQL),
        });
        throw new Error('business effect failed');
      }),
    ).rejects.toThrow('business effect failed');
    const row = (await owner.query('SELECT status FROM approval_request WHERE id = $1', [r!.id]))
      .rows[0];
    expect(row.status).toBe('pending');
    expect((await audits('approval.approve', r!.id)).length).toBe(0);
  });

  it('BQT step (D-018): step 2 exists only when on, follows step 1, a rejection cancels it', async () => {
    settings.bqt = true;
    try {
      const [s1, s2] = await create(subject());
      expect([s1!.step, s2!.step, s2!.stepRole]).toEqual([1, 2, 'BQT_REP']);
      const bqt = actor(bqtUser, 'BQT_REP');
      expect(await codeOf(() => decide(s2!.id, 'approved', bqt))).toBe('APPROVAL_STEP_ORDER');
      const first = await decide(s1!.id, 'approved', actor(checker, ...BQL));
      expect(first.chainApproved).toBe(false);
      const last = await decide(s2!.id, 'approved', bqt);
      expect(last.chainApproved).toBe(true);

      const [t1, t2] = await create(subject());
      await decide(t1!.id, 'rejected', actor(checker, ...BQL), 'sai số liệu');
      const after = (await txr.run((tx) => approval.get(tx, t2!.id)))!;
      expect(after.status).toBe('cancelled');
      expect((await audits('approval.cancel', t2!.id)).length).toBe(1);
    } finally {
      settings.bqt = false;
    }
  });

  it('BQT step (D-134): a subject without a `*_bqt` action (residency, vehicle, period lock) gets no step 2 even when on', async () => {
    settings.bqt = true;
    try {
      const steps = await create(subject(), { bqtEligible: false });
      expect(steps.map((x) => x.step)).toEqual([1]);
      const [only] = steps;
      const done = await decide(only!.id, 'approved', actor(checker, ...BQL));
      expect(done.chainApproved).toBe(true);
    } finally {
      settings.bqt = false;
    }
  });

  it('L7-01: BQT on, step 1 and step 2 decided at the same time: one success, no deadlock', async () => {
    settings.bqt = true;
    try {
      for (let i = 0; i < 5; i++) {
        const [s1, s2] = await create(subject());
        const results = await Promise.allSettled([
          decide(s1!.id, 'approved', actor(checker, ...BQL)),
          decide(s2!.id, 'approved', actor(bqtUser, 'BQT_REP')),
        ]);
        // Step 1 wins always; step 2 either runs after it (success) or sees step 1 pending (409).
        expect(results[0]!.status).toBe('fulfilled');
        if (results[1]!.status === 'rejected') {
          expect((results[1].reason as AppError).code).toBe('APPROVAL_STEP_ORDER');
        }
      }
    } finally {
      settings.bqt = false;
    }
  });

  it('L7-04: one person cannot decide two steps of a round while separation is on', async () => {
    settings.bqt = true;
    try {
      const [s1, s2] = await create(subject());
      await decide(s1!.id, 'approved', actor(checker, ...BQL));
      const both = actor(checker, 'BQT_REP');
      expect(await codeOf(() => decide(s2!.id, 'approved', both))).toBe('SEPARATION_OF_DUTIES');
      const sql2 = `UPDATE approval_request SET status = 'approved', decided_by = ${checker},
                    decided_at = now() WHERE id = $1`;
      expect(await sqlState(() => owner.query(sql2, [s2!.id]))).toBe(CHECK_VIOLATION);
      // With separation off it is allowed and audited.
      settings.separation = false;
      const res = await decide(s2!.id, 'approved', both);
      expect(res.separationWaived).toBe(true);
      expect((await audits('separation_disabled', s2!.id)).length).toBe(1);
    } finally {
      settings.bqt = false;
      settings.separation = true;
    }
  });

  it('L7-08: a pending row cannot be edited in place; step 2 cannot be decided first in the DB', async () => {
    settings.bqt = true;
    try {
      const [s1, s2] = await create(subject());
      expect(
        await sqlState(() =>
          owner.query(`UPDATE approval_request SET reason = 'x' WHERE id = $1`, [s1!.id]),
        ),
      ).toBe(RESTRICT_VIOLATION);
      expect(
        await sqlState(() =>
          owner.query(
            `UPDATE approval_request SET status = 'approved', decided_by = $2, decided_at = now()
             WHERE id = $1`,
            [s2!.id, bqtUser],
          ),
        ),
      ).toBe(RESTRICT_VIOLATION);
    } finally {
      settings.bqt = false;
    }
  });

  it('L7-09/10: reasons are bounded; cancelPending needs one', async () => {
    const [r] = await create(subject());
    const long = 'x'.repeat(501);
    expect(await codeOf(() => decide(r!.id, 'rejected', actor(checker, ...BQL), long))).toBe(
      'VALIDATION',
    );
    const cancel = (reason: string) =>
      txr.run((tx) =>
        approval.cancelPending(
          tx,
          { subjectType, subjectId: r!.subjectId },
          { userId: null, reason },
        ),
      );
    expect(await codeOf(() => cancel('  '))).toBe('VALIDATION');
    expect(await codeOf(() => cancel(long))).toBe('VALIDATION');
    expect(await cancel('ok')).toBe(1);
  });

  it('cancelPending: system cancel, audited, idempotent', async () => {
    const s = subject();
    const [r] = await create(s);
    const n = await txr.run((tx) =>
      approval.cancelPending(
        tx,
        { subjectType, subjectId: s },
        { userId: null, reason: 'hết hiệu lực' },
      ),
    );
    expect(n).toBe(1);
    expect((await audits('approval.cancel', r!.id)).length).toBe(1);
    const again = await txr.run((tx) =>
      approval.cancelPending(tx, { subjectType, subjectId: s }, { userId: null, reason: 'x' }),
    );
    expect(again).toBe(0);
  });
});
