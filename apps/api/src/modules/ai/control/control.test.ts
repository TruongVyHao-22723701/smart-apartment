import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Controller, Get, Param, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import { LoggerModule } from 'nestjs-pino';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AuthModule } from '../../../auth';
import { DbModule } from '../../../platform/db/db.module';
import { PlatformModule } from '../../../platform/platform.module';
import { AiControlModule } from './index';
import { configureApp } from '../../../app.setup';
import { SessionOnly } from '../../../auth/policy';
import { hashPassword } from '../../../auth/password';
import { AuditService, Clock, FixedClock } from '../../../platform';
import { AiRunGate, type AiRunKind } from './control.service';

@Controller('test-ai')
class FakeAiController {
  constructor(private readonly gate: AiRunGate) {}
  @Get(':kind')
  @SessionOnly()
  async run(@Param('kind') kind: AiRunKind) {
    await this.gate.assertCanRun(kind);
    return { ran: true };
  }
}

const ORIGIN = 'https://smart-apartment.local';
const secret = ['synthetic', 'ai-control', 'test-only'].join('-');
describe('L0B-6 real PostgreSQL: control, audit, gate', { timeout: 30_000 }, () => {
  let app: INestApplication;
  let pool: Pool;
  const clock = new FixedClock(new Date('2026-11-06T12:00:00Z'));
  type Session = { cookie: string; csrf: string; id: string };
  let qt: Session, bql: Session, other: Session;
  async function fixture(role: string): Promise<Session> {
    const person = await pool.query(
      "insert into person(full_name) values ('Test.AI') returning id",
    );
    const login = `synthetic.${randomUUID()}@example.test`;
    const user = await pool.query(
      'insert into user_account(person_id,login_id,password_hash,password_changed_at) values ($1,$2,$3,$4) returning id',
      [person.rows[0].id, login, await hashPassword(secret), clock.now()],
    );
    const id = user.rows[0].id as string;
    await pool.query(
      "insert into role_assignment(user_id,role_code,scope,valid_from,granted_by) values ($1,$2,'global','2026-01-01',$1)",
      [id, role],
    );
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .set('Origin', ORIGIN)
      .send({ login_id: login, password: secret })
      .expect(200);
    return {
      id,
      csrf: response.body.csrf_token as string,
      cookie: (response.headers['set-cookie'] as unknown as string[])
        .map((c) => c.split(';')[0])
        .join('; '),
    };
  }
  function write(
    session: Session,
    method: 'post' | 'delete' | 'put',
    path = '/ai/control/killswitch',
    key = randomUUID(),
  ) {
    return request(app.getHttpServer())
      [method](`/api/v1${path}`)
      .set('Origin', ORIGIN)
      .set('Cookie', session.cookie)
      .set('X-CSRF-Token', session.csrf)
      .set('Idempotency-Key', key);
  }
  function get(session: Session, path = '/ai/status') {
    return request(app.getHttpServer()).get(`/api/v1${path}`).set('Cookie', session.cookie);
  }
  beforeAll(async () => {
    if (!process.env.DATABASE_URL)
      throw new Error('DATABASE_URL required; DB checks must not skip');
    pool = new Pool({ connectionString: process.env.DATABASE_URL });
    const auth = AuthModule.forRoot({
      hashKey: Buffer.alloc(32, 8),
      sessionIdleMs: 1_800_000,
      sessionAbsoluteMs: 43_200_000,
      lockMs: 900_000,
      maxFailedLogins: 5,
      allowedOrigins: [ORIGIN],
    });
    const module = await Test.createTestingModule({
      imports: [
        LoggerModule.forRoot({ pinoHttp: { level: 'silent' } }),
        DbModule.forRoot(process.env.DATABASE_URL),
        PlatformModule,
        auth,
        AiControlModule.register(auth),
      ],
      controllers: [FakeAiController],
    })
      .overrideProvider(Clock)
      .useValue(clock)
      .compile();
    app = module.createNestApplication({ bufferLogs: true });
    configureApp(app);
    await app.init();
    qt = await fixture('SYSADMIN');
    bql = await fixture('BQL_HEAD');
    other = await fixture('ACCOUNTANT');
  });
  afterAll(async () => {
    if (app) await app.close();
    if (pool) await pool.end();
  });
  it('requires a session; NT-G2/G6 deny changes from other roles and BQL release/flags', async () => {
    await request(app.getHttpServer()).get('/api/v1/ai/status').expect(401);
    await get(other).expect(403);
    await write(other, 'post').send({ reason: 'Test' }).expect(403);
    await write(bql, 'delete').send({ reason: 'Test' }).expect(403);
    await write(bql, 'put', '/ai/control/flags/local_ai')
      .send({ value: 'off', reason: 'Test' })
      .expect(403);
  });
  it('checks status OR-actions, project scope, expired grants and every remaining role', async () => {
    await get(bql).expect(200);
    for (const role of ['RESIDENT', 'GUARD', 'TECH', 'ADMIN_CSKH', 'BQT_REP']) {
      const session = await fixture(role);
      await get(session).expect(403);
      await write(session, 'post').send({ reason: 'Synthetic denied role' }).expect(403);
    }
    const scoped = await fixture('BQL_HEAD');
    const building = await pool.query('select id from building order by id limit 1');
    await pool.query(
      "update role_assignment set scope='building', building_id=$2 where user_id=$1",
      [scoped.id, building.rows[0].id],
    );
    await get(scoped).expect(403);
    await write(scoped, 'post').send({ reason: 'Synthetic building scope' }).expect(403);
    const expired = await fixture('SYSADMIN');
    await pool.query("update role_assignment set valid_to='2026-01-01' where user_id=$1", [
      expired.id,
    ]);
    await get(expired).expect(403);
    await write(expired, 'delete').send({ reason: 'Synthetic expired role' }).expect(403);
  });
  it('D-177: defaults to local AI with the LLM on (L1); requires reasons and rejects unapproved keys/external values', async () => {
    const response = await get(qt).expect(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body).toMatchObject({ external_llm: 'L1' });
    await write(qt, 'post').send({ reason: '   ' }).expect(400);
    await write(qt, 'post').send({}).expect(400);
    await write(qt, 'put', '/ai/control/flags/provider')
      .send({ value: 'x', reason: 'Test' })
      .expect(400);
    await write(qt, 'put', '/ai/control/flags/local_ai')
      .send({ value: 'unknown', reason: 'Test' })
      .expect(400);
    await write(qt, 'put', '/ai/control/flags/external_llm')
      .send({ value: 'L2', reason: 'Test' })
      .expect(400);
  });
  it('D-173/D-177: only the system admin switches the LLM off (L0, emergency) and on again (L1), audited', async () => {
    await write(bql, 'put', '/ai/control/flags/external_llm')
      .send({ value: 'L1', reason: 'Synthetic enable' })
      .expect(403);
    const on = await write(qt, 'put', '/ai/control/flags/external_llm')
      .send({ value: 'L1', reason: 'Synthetic enable' })
      .expect(200);
    expect(on.body.external_llm).toBe('L1');
    const off = await write(qt, 'put', '/ai/control/flags/external_llm')
      .send({ value: 'L0', reason: 'Synthetic disable' })
      .expect(200);
    expect(off.body.external_llm).toBe('L0');
    const audit = await pool.query(
      "select after_data from audit_log where action='ai.control_change' and object_id=$1",
      [on.body.history[0].id],
    );
    expect(audit.rows[0].after_data).toEqual({ key: 'external_llm', value: 'L1' });
  });
  it('NT-G7/G8/G9: ordered append-only changes, exact replay, flags while stopped, release preserves flags/L0', async () => {
    const key = randomUUID();
    const start = await write(bql, 'post', undefined, key)
      .send({ reason: 'Synthetic stop' })
      .expect(200);
    expect(start.body.kill_switch).toBe(true);
    const again = await write(bql, 'post', undefined, key)
      .send({ reason: 'Synthetic stop' })
      .expect(200);
    expect(again.body).toEqual(start.body);
    await write(bql, 'post', undefined, key).send({ reason: 'Changed request' }).expect(422);
    const flags = await write(qt, 'put', '/ai/control/flags/feature_a1')
      .send({ value: 'off', reason: 'Synthetic flag' })
      .expect(200);
    expect(flags.body.kill_switch).toBe(true);
    expect(flags.body.features.a1).toBe(false);
    const released = await write(qt, 'delete').send({ reason: 'Synthetic release' }).expect(200);
    expect(released.body).toMatchObject({
      kill_switch: false,
      external_llm: 'L0',
      features: { a1: false },
    });
    const event = released.body.history[0];
    const audit = await pool.query(
      "select before_data, after_data from audit_log where action='ai.control_change' and object_id=$1",
      [event.id],
    );
    expect(audit.rows).toHaveLength(1);
    expect(audit.rows[0].before_data.value).toBe('on');
    expect(audit.rows[0].after_data.value).toBe('off');
    await expect(
      pool.query('update ai_control_event set new_value=$1 where id=$2', ['on', event.id]),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(
      pool.query('delete from ai_control_event where id=$1', [event.id]),
    ).rejects.toMatchObject({ code: '42501' });
  });
  it('rolls event and idempotency back if audit fails', async () => {
    const key = randomUUID();
    const before = await pool.query('select count(*)::int as n from ai_control_event');
    const spy = vi
      .spyOn(app.get(AuditService), 'record')
      .mockRejectedValueOnce(new Error('synthetic audit failure'));
    try {
      await write(qt, 'post', undefined, key).send({ reason: 'Synthetic rollback' }).expect(500);
    } finally {
      spy.mockRestore();
    }
    const after = await pool.query('select count(*)::int as n from ai_control_event');
    expect(after.rows).toEqual(before.rows);
    const replay = await pool.query('select key from idempotency_key where key=$1', [key]);
    expect(replay.rows).toHaveLength(0);
  });
  it('NT-G1: shared gate refuses all four kinds; manual session access and control release still work', async () => {
    const gate = app.get(AiRunGate);
    await write(qt, 'post').send({ reason: 'Synthetic gate test' }).expect(200);
    for (const kind of ['a1', 'a2', 'a3', 'ocr'] as const) {
      const refused = await get(qt, `/test-ai/${kind}`).expect(403);
      expect(refused.body.code).toBe('AI_STOPPED');
    }
    await get(other, '/auth/me').expect(200);
    await write(qt, 'delete').send({ reason: 'Synthetic resume' }).expect(200);
    await expect(gate.assertCanRun('a2')).resolves.toBeUndefined();
    await expect(gate.assertCanRun('a1')).rejects.toMatchObject({ code: 'AI_DISABLED' });
    await write(qt, 'put', '/ai/control/flags/feature_a1')
      .send({ value: 'on', reason: 'Synthetic restore' })
      .expect(200);
  });
  it('serializes concurrent writes with equal timestamps into one old_value chain', async () => {
    const reason = `Synthetic race ${randomUUID()}`;
    await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        write(qt, 'put', '/ai/control/flags/feature_a3')
          .send({ value: i % 2 ? 'on' : 'off', reason })
          .expect(200),
      ),
    );
    const { rows } = await pool.query(
      'select old_value,new_value from ai_control_event where reason=$1 order by id',
      [reason],
    );
    expect(rows).toHaveLength(8);
    expect(rows[0].old_value).toBe('on');
    for (let i = 1; i < rows.length; i++) expect(rows[i].old_value).toBe(rows[i - 1].new_value);
    await write(qt, 'put', '/ai/control/flags/feature_a3')
      .send({ value: 'on', reason: 'Synthetic restore' })
      .expect(200);
  });
  it('refuses all AI and rolls back control writes when another stored flag is corrupt', async () => {
    async function insert(value: string) {
      await pool.query(
        "insert into ai_control_event(control_key,new_value,changed_by,reason,at) values ('local_ai',$1,$2,'Synthetic corruption probe',$3)",
        [value, qt.id, clock.now()],
      );
    }
    await insert('invalid');
    try {
      await get(qt).expect(503);
      for (const kind of ['a1', 'a2', 'a3', 'ocr'] as const)
        await expect(app.get(AiRunGate).assertCanRun(kind)).rejects.toMatchObject({
          code: 'AI_STATE_INVALID',
        });
      await write(qt, 'post').send({ reason: 'Synthetic blocked recovery' }).expect(503);
    } finally {
      await insert('on');
    }
  });
});
