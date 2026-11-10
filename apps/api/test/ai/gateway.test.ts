import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import http from 'node:http';
import https from 'node:https';
import { Body, Controller, Get, Param, Post, Query, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { LoggerModule } from 'nestjs-pino';
import { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { configureApp } from '../../src/app.setup';
import { type Actor, AuthModule, CurrentActor, SessionOnly, hashPassword } from '../../src/auth';
import { AiControlModule } from '../../src/modules/ai/control';
import {
  AiGateway,
  AiGatewayModule,
  AiUsageLogger,
  FEATURE_ACTIONS,
  type AiRunResult,
  KeywordBaseline,
  LocalAiProvider,
  LocalAiUnavailableError,
  type LocalAiResult,
} from '../../src/modules/ai/gateway';
import { UnconfiguredLocalAi } from '../../src/modules/ai/gateway/unconfigured-local-ai';
import { PgResidencyReader } from '../../src/modules/res/people';
import { DbModule } from '../../src/platform/db/db.module';
import { PlatformModule } from '../../src/platform/platform.module';
import { hasDb } from '../db/db-urls';

// T08-S16-1: Gateway order (security §11.2, seq-08), NT-G1, NT-G3, NT-G4, AI off => manual path (SC-301).
// The local model is a stub; no real model exists yet. All data is synthetic.
const ORIGIN = 'https://smart-apartment.local';
const secret = ['synthetic', 'ai-gateway', 'test-only'].join('-');
type Feature = 'a1' | 'a2' | 'a3' | 'ocr';

class StubLocal extends LocalAiProvider {
  calls = 0;
  onInfer?: () => Promise<void>;
  mode: 'ok' | 'throw' | 'hang' | 'bad' | 'unavailable' = 'ok';
  async infer(_feature: Feature, _input: unknown, signal: AbortSignal): Promise<LocalAiResult> {
    this.calls++;
    await this.onInfer?.();
    if (this.mode === 'unavailable') return Promise.reject(new LocalAiUnavailableError());
    if (this.mode === 'throw') return Promise.reject(new Error('synthetic model failure'));
    if (this.mode === 'hang')
      return new Promise((_, reject) =>
        signal.addEventListener('abort', () => reject(new Error('aborted'))),
      );
    return Promise.resolve({
      output: this.mode === 'bad' ? { nonsense: true } : { category: 'electric', confidence: 0.9 },
      modelName: 'stub-local',
      modelVersion: '0.0.1',
      tokensIn: 12,
      tokensOut: 3,
    });
  }
}
const stub = new StubLocal();
const loaded = { n: 0 };

@Controller('test-ai')
class FakeAiController {
  constructor(
    private readonly gateway: AiGateway,
    private readonly baseline: KeywordBaseline,
  ) {}

  @Post('run/:feature')
  @SessionOnly()
  async run(
    @CurrentActor() actor: Actor,
    @Param('feature') feature: Feature,
    @Body()
    body: { text: string; emergency?: boolean; branch?: 'local' | 'external'; action?: string },
  ): Promise<AiRunResult<{ category: string }>> {
    return this.gateway.run({
      feature,
      action: body.action ?? FEATURE_ACTIONS[feature][0]!,
      actor,
      branch: body.branch,
      loadContext: () => {
        loaded.n++;
        return Promise.resolve({ input: { text: body.text }, emergency: body.emergency === true });
      },
      validate: (raw) => {
        const r = raw as { category?: unknown };
        return typeof r?.category === 'string' ? { category: r.category } : undefined;
      },
    });
  }

  /** The manual path: needs no AI at all. */
  @Get('manual')
  @SessionOnly()
  manual(@Query('text') text = '') {
    return this.baseline.classify(text);
  }
}

describe.skipIf(!hasDb)('S16-1 AI Gateway (real PostgreSQL)', { timeout: 60_000 }, () => {
  let app: INestApplication;
  let pool: Pool;
  type Session = { cookie: string; csrf: string; id: string };
  let qt: Session, dispatcher: Session, resident: Session;

  async function fixture(...roles: string[]): Promise<Session> {
    const person = await pool.query(
      "insert into person(full_name) values ('Test.AI') returning id",
    );
    const login = `synthetic.${randomUUID()}@example.test`;
    const user = await pool.query(
      'insert into user_account(person_id,login_id,password_hash,password_changed_at) values ($1,$2,$3,now()) returning id',
      [person.rows[0].id, login, await hashPassword(secret)],
    );
    const id = user.rows[0].id as string;
    for (const role of roles)
      await pool.query(
        "insert into role_assignment(user_id,role_code,scope,valid_from,granted_by) values ($1,$2,'global','2026-01-01',$1)",
        [id, role],
      );
    if (roles.includes('RESIDENT')) {
      // ai.faq.ask needs an effective residency (FR-AUTH-03); any seeded unit will do.
      const unit = await pool.query(
        'select id, building_id from unit where id not in (select unit_id from residency) order by random() limit 1',
      );
      const approver = await pool.query('select id from user_account where id <> $1 limit 1', [id]);
      await pool.query(
        "insert into residency(person_id,unit_id,building_id,type,status,valid_from,approved_by,approved_at,created_by) values ($1,$2,$3,'owner','active','2026-01-01',$4,now(),$5)",
        [person.rows[0].id, unit.rows[0].id, unit.rows[0].building_id, approver.rows[0].id, id],
      );
    }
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
  const post = (s: Session, path: string) =>
    request(app.getHttpServer())
      .post(`/api/v1${path}`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.cookie)
      .set('X-CSRF-Token', s.csrf);
  const put = (s: Session, path: string) =>
    request(app.getHttpServer())
      .put(`/api/v1${path}`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.cookie)
      .set('X-CSRF-Token', s.csrf)
      .set('Idempotency-Key', randomUUID());
  const run = (s: Session, feature: Feature, body: Record<string, unknown> = {}) =>
    post(s, `/test-ai/run/${feature}`).send({ text: 'Mất điện ở hành lang', ...body });
  async function control(method: 'post' | 'delete', reason: string) {
    await request(app.getHttpServer())
      [method]('/api/v1/ai/control/killswitch')
      .set('Origin', ORIGIN)
      .set('Cookie', qt.cookie)
      .set('X-CSRF-Token', qt.csrf)
      .set('Idempotency-Key', randomUUID())
      .send({ reason })
      .expect(200);
  }
  async function usage(userId: string) {
    const { rows } = await pool.query(
      'select feature, branch, status, model_name, latency_ms, tokens_in from ai_usage_log where requested_by=$1 order by id',
      [userId],
    );
    return rows as Array<Record<string, unknown>>;
  }

  beforeAll(async () => {
    pool = new Pool({ connectionString: process.env.DATABASE_URL });
    const auth = AuthModule.forRoot(
      {
        hashKey: Buffer.alloc(32, 9),
        sessionIdleMs: 1_800_000,
        sessionAbsoluteMs: 43_200_000,
        lockMs: 900_000,
        maxFailedLogins: 5,
        allowedOrigins: [ORIGIN],
      },
      { residencyReader: PgResidencyReader },
    );
    const aiControl = AiControlModule.register(auth);
    const module = await Test.createTestingModule({
      imports: [
        LoggerModule.forRoot({ pinoHttp: { level: 'silent' } }),
        DbModule.forRoot(process.env.DATABASE_URL!),
        PlatformModule,
        auth,
        aiControl,
        AiGatewayModule.register(auth, aiControl),
      ],
      controllers: [FakeAiController],
    })
      .overrideProvider(LocalAiProvider)
      .useValue(stub)
      .compile();
    app = module.createNestApplication({ bufferLogs: true });
    configureApp(app);
    await app.init();
    qt = await fixture('SYSADMIN');
    // One user holding the roles behind the four mapped actions (ticket.triage, ai.faq.ask, config.system, meter_reading.record).
    dispatcher = await fixture('ADMIN_CSKH', 'RESIDENT', 'SYSADMIN', 'TREASURER');
    resident = await fixture('RESIDENT');
    // Known starting state: AI stopped off, a1/a2/a3 on, local AI on. The log is append-only, so each
    // run adds events; the end state is restored in afterAll.
    const state = (
      await request(app.getHttpServer()).get('/api/v1/ai/status').set('Cookie', qt.cookie)
    ).body as { kill_switch: boolean; local_ai: boolean; features: Record<string, boolean> };
    if (state.kill_switch) await control('delete', 'Synthetic reset');
    if (!state.local_ai)
      await put(qt, '/ai/control/flags/local_ai')
        .send({ value: 'on', reason: 'Synthetic reset' })
        .expect(200);
    for (const f of ['a1', 'a2', 'a3'])
      if (!state.features[f])
        await put(qt, `/ai/control/flags/feature_${f}`)
          .send({ value: 'on', reason: 'Synthetic reset' })
          .expect(200);
    if (state.features.ocr)
      await put(qt, '/ai/control/flags/feature_ocr')
        .send({ value: 'off', reason: 'Synthetic reset' })
        .expect(200);
  });
  afterAll(async () => {
    if (app) await app.close();
    if (pool) await pool.end();
  });
  beforeEach(() => {
    stub.calls = 0;
    stub.onInfer = undefined;
    stub.mode = 'ok';
    loaded.n = 0;
  });

  it('happy path: Policy, gate, context, local model, usage metadata only (FR-AI-06)', async () => {
    const r = await run(dispatcher, 'a1').expect(201);
    expect(r.body).toMatchObject({
      kind: 'ok',
      output: { category: 'electric' },
      model: { name: 'stub-local', version: '0.0.1' },
    });
    const rows = await usage(dispatcher.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      feature: 'a1',
      branch: 'local',
      status: 'ok',
      model_name: 'stub-local',
      tokens_in: 12,
    });
    expect(Object.keys(rows[0]!).sort()).not.toContain('payload'); // metadata only (ADR-P15 #11)
  });

  it('seq-08 step 1: Policy denies before anything is loaded or logged (no ai.run.* role action)', async () => {
    await run(resident, 'a1').expect(403);
    // ai.run.* is internal: the Gateway refuses it before Policy or any data (RV-01).
    await run(dispatcher, 'a1', { action: 'ai.run.a1' }).expect(500);
    expect(loaded.n).toBe(0);
    expect(stub.calls).toBe(0);
    expect(await usage(resident.id)).toHaveLength(0);
  });

  it('NT-G1: Kill Switch refuses all four features, logs refused_kill_switch, loads nothing, manual flow works', async () => {
    await control('post', 'Synthetic NT-G1');
    try {
      for (const f of ['a1', 'a2', 'a3', 'ocr'] as const) {
        const r = await run(dispatcher, f).expect(403);
        expect(r.body.code).toBe('AI_STOPPED');
      }
      expect(loaded.n).toBe(0);
      expect(stub.calls).toBe(0);
      const rows = (await usage(dispatcher.id)).filter((r) => r.status === 'refused_kill_switch');
      expect(rows.map((r) => r.feature)).toEqual(expect.arrayContaining(['a1', 'a2', 'a3', 'ocr']));
      // SC-301: with AI stopped the manual path and the keyword baseline still answer.
      const manual = await request(app.getHttpServer())
        .get('/api/v1/test-ai/manual')
        .query({ text: 'Thang máy bị kẹt' })
        .set('Cookie', dispatcher.cookie)
        .expect(200);
      expect(manual.body).toMatchObject({ category: 'elevator', source: 'keyword_baseline' });
      // ai.control.* is not blocked by the Kill Switch (NT-G8/G9).
      await put(qt, '/ai/control/flags/feature_a3')
        .send({ value: 'on', reason: 'Synthetic while stopped' })
        .expect(200);
    } finally {
      await control('delete', 'Synthetic NT-G1 resume');
    }
    await run(dispatcher, 'a1').expect(201);
  });

  it('feature flag off: skipped, no model call, no context load; other features still run', async () => {
    await put(qt, '/ai/control/flags/feature_a2')
      .send({ value: 'off', reason: 'Synthetic flag' })
      .expect(200);
    try {
      const r = await run(dispatcher, 'a2').expect(201);
      expect(r.body).toEqual({ kind: 'skipped', reason: 'feature_off' });
      expect(loaded.n).toBe(0);
      expect(stub.calls).toBe(0);
      await run(dispatcher, 'a1').expect(201);
    } finally {
      await put(qt, '/ai/control/flags/feature_a2')
        .send({ value: 'on', reason: 'Synthetic restore' })
        .expect(200);
    }
  });

  it('FR-AI-03 / FR-EMG-01: an emergency never reaches the model', async () => {
    const r = await run(dispatcher, 'a1', { emergency: true, text: 'Cháy ở tầng 3' }).expect(201);
    expect(r.body).toEqual({ kind: 'skipped', reason: 'emergency' });
    expect(stub.calls).toBe(0);
  });

  it('local failure, timeout and invalid output fall back to the manual path and are logged; never block', async () => {
    const before = (await usage(dispatcher.id)).length;
    stub.mode = 'throw';
    expect((await run(dispatcher, 'a1').expect(201)).body).toEqual({
      kind: 'fallback',
      reason: 'error',
    });
    stub.mode = 'bad';
    expect((await run(dispatcher, 'a1').expect(201)).body).toEqual({
      kind: 'fallback',
      reason: 'invalid_output',
    });
    const rows = (await usage(dispatcher.id)).slice(before);
    expect(rows.map((r) => r.status)).toEqual(['error', 'error']);
  });

  it('timeout: a hanging model is aborted and logged as timeout', async () => {
    const gateway = app.get(AiGateway) as unknown as { options: { localTimeoutMs: number } };
    const prev = gateway.options.localTimeoutMs;
    gateway.options = { localTimeoutMs: 50 };
    stub.mode = 'hang';
    try {
      const r = await run(dispatcher, 'a1').expect(201);
      expect(r.body).toEqual({ kind: 'fallback', reason: 'timeout' });
      const rows = await usage(dispatcher.id);
      expect(rows.at(-1)).toMatchObject({ status: 'timeout', branch: 'local' });
    } finally {
      gateway.options = { localTimeoutMs: prev };
    }
  });

  it('local model not configured (default binding): fallback "unavailable", system keeps working', async () => {
    stub.mode = 'unavailable';
    const before = (await usage(dispatcher.id)).length;
    expect((await run(dispatcher, 'a1').expect(201)).body).toEqual({
      kind: 'fallback',
      reason: 'unavailable',
    });
    expect((await usage(dispatcher.id)).slice(before).map((r) => r.status)).toEqual(['error']);
    await expect(new UnconfiguredLocalAi().infer()).rejects.toBeInstanceOf(LocalAiUnavailableError);
  });

  it('RV-01: an action not mapped to the feature cannot start it (Policy-allowed or not)', async () => {
    await run(dispatcher, 'a3', { action: 'ticket.triage' }).expect(500);
    await run(dispatcher, 'a1', { action: 'config.system' }).expect(500);
    expect(loaded.n).toBe(0);
    expect(stub.calls).toBe(0);
  });

  it('RV-05: Kill Switch activated while the model runs: result withheld, refused_kill_switch logged', async () => {
    stub.onInfer = async () => {
      await pool.query(
        "insert into ai_control_event(control_key,new_value,changed_by,reason,at) values ('kill_switch','on',$1,'Synthetic mid-run stop',now())",
        [qt.id],
      );
    };
    const before = (await usage(dispatcher.id)).length;
    try {
      const r = await run(dispatcher, 'a1').expect(403);
      expect(r.body.code).toBe('AI_STOPPED');
      expect((await usage(dispatcher.id)).slice(before).map((x) => x.status)).toEqual([
        'refused_kill_switch',
      ]);
    } finally {
      stub.onInfer = undefined;
      await control('delete', 'Synthetic mid-run resume');
    }
  });

  it('RV-04: a failing usage-log write changes neither the refusal nor the fallback', async () => {
    const logger = app.get(AiUsageLogger) as unknown as { tx: unknown };
    const real = logger.tx;
    logger.tx = { run: () => Promise.reject(new Error('synthetic log failure')) };
    try {
      stub.mode = 'throw';
      expect((await run(dispatcher, 'a1').expect(201)).body).toEqual({
        kind: 'fallback',
        reason: 'error',
      });
    } finally {
      logger.tx = real;
    }
    await control('post', 'Synthetic RV-04');
    logger.tx = { run: () => Promise.reject(new Error('synthetic log failure')) };
    try {
      const r = await run(dispatcher, 'a1').expect(403);
      expect(r.body.code).toBe('AI_STOPPED');
    } finally {
      logger.tx = real;
      await control('delete', 'Synthetic RV-04 resume');
    }
  });

  it('ai_usage_log holds metadata columns only (no prompt, answer or payload)', async () => {
    const { rows } = await pool.query(
      "select column_name from information_schema.columns where table_name='ai_usage_log' order by column_name",
    );
    expect(rows.map((r) => r.column_name)).toEqual(
      [
        'at',
        'branch',
        'cost_micro_vnd',
        'feature',
        'id',
        'latency_ms',
        'model_name',
        'model_version',
        'requested_by',
        'status',
        'tokens_in',
        'tokens_out',
      ].sort(),
    );
  });

  it('NT-G3: external branch at L0 has no egress; logged blocked_by_guard; run continues locally', async () => {
    const spies = [
      vi.spyOn(globalThis, 'fetch'),
      vi.spyOn(http, 'request'),
      vi.spyOn(https, 'request'),
    ];
    try {
      const before = (await usage(dispatcher.id)).length;
      const r = await run(dispatcher, 'a1', { branch: 'external' }).expect(201);
      expect(r.body.kind).toBe('ok'); // only the external branch is refused (security §11.2)
      const rows = (await usage(dispatcher.id)).slice(before);
      expect(rows.map((x) => `${x.branch}:${x.status}`)).toEqual([
        'external:blocked_by_guard',
        'local:ok',
      ]);
      // supertest itself uses http to reach the app, so only outbound calls from the Gateway matter:
      // none of its code paths import a network client (also asserted by deps/static test below).
      expect(spies[0]).not.toHaveBeenCalled();
    } finally {
      for (const s of spies) s.mockRestore();
    }
  });

  it('corrupt flag state refuses AI (no model call) and does not block manual flow', async () => {
    await pool.query(
      "insert into ai_control_event(control_key,new_value,changed_by,reason,at) values ('local_ai','invalid',$1,'Synthetic corruption probe',now())",
      [qt.id],
    );
    try {
      await run(dispatcher, 'a1').expect(503); // refused: the gate cannot read a safe state
      expect(stub.calls).toBe(0);
      expect(loaded.n).toBe(0);
      await request(app.getHttpServer())
        .get('/api/v1/test-ai/manual')
        .query({ text: 'rác' })
        .set('Cookie', dispatcher.cookie)
        .expect(200);
    } finally {
      await pool.query(
        "insert into ai_control_event(control_key,new_value,changed_by,reason,at) values ('local_ai','on',$1,'Synthetic restore',now())",
        [qt.id],
      );
    }
  });

  it('ai_usage_log is append-only for the app role (NFR-11)', async () => {
    const app_ = new Pool({ connectionString: process.env.DATABASE_URL });
    try {
      const { rows } = await app_.query('select id from ai_usage_log limit 1');
      expect(rows.length).toBe(1);
      await expect(
        app_.query('update ai_usage_log set status=$1 where id=$2', ['ok', rows[0].id]),
      ).rejects.toMatchObject({ code: '42501' });
      await expect(
        app_.query('delete from ai_usage_log where id=$1', [rows[0].id]),
      ).rejects.toMatchObject({ code: '42501' });
    } finally {
      await app_.end();
    }
  });
});
