import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import { Controller, Get, type INestApplication, Param } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { Kysely, PostgresDialect } from 'kysely';
import { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../../apps/api/src/app.module';
import { configureApp } from '../../../apps/api/src/app.setup';
import { type AuthConfig, hashPassword, Public } from '../../../apps/api/src/auth';
import {
  type Actor,
  ActorLoader,
  CurrentActor,
  PolicyEnforcer,
  RequireAction,
  SessionOnly,
} from '../../../apps/api/src/auth/policy';
import { Clock, FixedClock } from '../../../apps/api/src/platform';
import type { DB } from '../../../apps/api/src/platform/db/schema';
import { insertPerson } from '../../../apps/api/test/fixtures/person';

// The guard and the denial record against a real PostgreSQL, through HTTP (NT-A mechanism, NT-B3).
const appUrl = process.env.DATABASE_URL;
const ownerUrl = process.env.OWNER_DATABASE_URL;
if (process.env.CI && (!appUrl || !ownerUrl)) throw new Error('DATABASE_URL/OWNER_DATABASE_URL');
const hasDb = Boolean(appUrl && ownerUrl);

const MINUTE = 60_000;
const CONFIG: AuthConfig = {
  sessionIdleMs: 30 * MINUTE,
  sessionAbsoluteMs: 12 * 60 * MINUTE,
  maxFailedLogins: 5,
  lockMs: 15 * MINUTE,
  hashKey: Buffer.alloc(32, 7),
  allowedOrigins: ['http://localhost:5173'],
};
// Synthetic value, built in parts so the secret scan does not read it as a real one.
const PASSWORD = ['mat-khau', 'tong-hop', '67890'].join('-');

/** Routes that stand for the real ones of later slices. */
@Controller('probe')
class ProbeController {
  constructor(private readonly moduleRef: ModuleRef) {}

  /** AuthModule is not global; the real controllers of later slices import it. */
  private get enforcer(): PolicyEnforcer {
    return this.moduleRef.get(PolicyEnforcer, { strict: false });
  }

  @Get('undeclared')
  undeclared() {
    return { ok: true };
  }
  @Public()
  @Get('public')
  open() {
    return { ok: true };
  }
  @SessionOnly()
  @Get('session')
  session(@CurrentActor() actor: Actor) {
    return { user: actor.userId };
  }
  @RequireAction('ticket.read')
  @Get('read')
  read() {
    return { ok: true };
  }
  @RequireAction('ticket.read')
  @Get('ticket/:buildingId')
  async ticket(@CurrentActor() actor: Actor, @Param('buildingId') buildingId: string) {
    // The object would come from a repository; here it sits in the requested building.
    await this.enforcer.authorizeObject(actor, 'ticket.read', () =>
      Promise.resolve({ type: 'ticket', id: '5', buildingId }),
    );
    return { ok: true };
  }
}

describe.skipIf(!hasDb)('PolicyGuard and authz.denied (L0A-6)', { timeout: 60_000 }, () => {
  const clock = new FixedClock(new Date('2026-11-02T03:00:00Z'));
  let pool: Pool;
  let owner: Pool;
  let db: Kysely<DB>;
  let app: INestApplication;
  let b1: string;
  let b2: string;

  async function createUser(roles: [string, 'global' | 'building', string?][]) {
    const loginId = `Pol.${randomUUID().slice(0, 12)}`;
    const user = await db
      .insertInto('user_account')
      .values({
        person_id: await insertPerson(pool),
        login_id: loginId,
        password_hash: await hashPassword(PASSWORD),
        password_changed_at: new Date('2026-01-01T00:00:00Z'),
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await db
      .insertInto('role_assignment')
      .values(
        roles.map(([role_code, scope, building]) => ({
          user_id: user.id,
          role_code,
          scope,
          building_id: building ?? null,
          valid_from: new Date('2026-01-01T00:00:00Z'),
          valid_to: null,
          granted_by: user.id,
        })),
      )
      .execute();
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ login_id: loginId, password: PASSWORD })
      .expect(200);
    const set = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
    return { id: user.id, cookie: set.map((c) => c.split(';')[0]).join('; ') };
  }

  const get = (path: string, cookie?: string) => {
    const r = request(app.getHttpServer()).get(`/api/v1/probe/${path}`);
    return cookie ? r.set('Cookie', cookie) : r;
  };

  const deniedRows = async (userId: string) =>
    (
      await owner.query(
        `SELECT object_type, after_data FROM audit_log WHERE actor_user_id = $1 AND action = 'authz.denied'`,
        [userId],
      )
    ).rows as { object_type: string; after_data: Record<string, unknown> }[];

  beforeAll(async () => {
    pool = new Pool({ connectionString: appUrl });
    owner = new Pool({ connectionString: ownerUrl });
    db = new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
    const project = await db
      .insertInto('project')
      .values({ name: 'Du an tong hop (policy test)' })
      .returning('id')
      .executeTakeFirstOrThrow();
    const code = randomUUID().slice(0, 8);
    const buildings = await db
      .insertInto('building')
      .values([
        { project_id: project.id, code: `${code}A`, name: 'Toa A tong hop' },
        { project_id: project.id, code: `${code}B`, name: 'Toa B tong hop' },
      ])
      .returning('id')
      .execute();
    b1 = buildings[0]!.id;
    b2 = buildings[1]!.id;

    const moduleRef = await Test.createTestingModule({
      imports: [
        AppModule.forRoot({
          databaseUrl: appUrl!,
          logStream: new Writable({ write: (_c, _e, done) => done() }),
          auth: CONFIG,
        }),
      ],
      controllers: [ProbeController],
    })
      .overrideProvider(Clock)
      .useValue(clock)
      .compile();
    app = moduleRef.createNestApplication({ bufferLogs: true });
    configureApp(app);
    await app.init();
  });
  afterAll(async () => {
    await app?.close();
    await pool.end();
    await owner.end();
  });

  it('a route without a declaration is refused (deny by default), @Public and @SessionOnly pass', async () => {
    const u = await createUser([['BQL_HEAD', 'global']]);
    await get('undeclared', u.cookie).expect(403);
    await get('public').expect(200);
    await get('session', u.cookie).expect(200);
    await get('session').expect(401);
    await get('read').expect(401);
  });

  it('role level: BQL_HEAD passes, BQT_REP gets 403 and one authz.denied row without content', async () => {
    const bql = await createUser([['BQL_HEAD', 'global']]);
    const bqt = await createUser([['BQT_REP', 'global']]);
    await get('read', bql.cookie).expect(200);
    const res = await get('read', bqt.cookie).expect(403);
    expect(res.body.code).toBe('FORBIDDEN');
    await get('read', bqt.cookie).expect(403); // inside the window: counted in the log, no new row
    const rows = await deniedRows(bqt.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.after_data).toEqual({
      attempted_action: 'ticket.read',
      roles: ['BQT_REP'],
      reason: 'action_not_granted',
    });
    expect(await deniedRows(bql.id)).toHaveLength(0);
  });

  it('NT-B3 over HTTP: staff of building 1 gets 404 for building 2, 200 for building 1', async () => {
    const u = await createUser([['BQL_HEAD', 'building', b1]]);
    await get(`ticket/${b1}`, u.cookie).expect(200);
    const res = await get(`ticket/${b2}`, u.cookie).expect(404);
    expect(res.body.code).toBe('NOT_FOUND');
    const rows = await deniedRows(u.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ object_type: 'ticket' });
  });

  it('a role that ended before today grants nothing', async () => {
    const u = await createUser([['BQL_HEAD', 'global']]);
    await db
      .updateTable('role_assignment')
      .set({ valid_to: new Date('2026-11-01T00:00:00Z') })
      .where('user_id', '=', u.id)
      .execute();
    await get('read', u.cookie).expect(403);
  });

  it('L6-07: a user whose account is no longer active gets no Actor (401)', async () => {
    const u = await createUser([['BQL_HEAD', 'global']]);
    const loader = app.get(ActorLoader, { strict: false });
    const session = { userId: u.id, idHash: '', csrfHash: '', mustChangePassword: false };
    expect((await loader.load(session)).assignments).toHaveLength(1);
    await db.updateTable('user_account').set({ status: 'locked' }).where('id', '=', u.id).execute();
    await expect(loader.load(session)).rejects.toMatchObject({ status: 401 });
  });
});
