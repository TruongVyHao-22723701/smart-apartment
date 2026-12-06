import 'reflect-metadata';
import { randomBytes, randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Kysely, PostgresDialect } from 'kysely';
import { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { type AuthConfig, hashPassword } from '../../src/auth';
import { AiRunGate } from '../../src/modules/ai/control';
import { EmbeddingPort } from '../../src/modules/ai/embedding';
import { fold } from '../../src/modules/ai/kb/retrieval';
import {
  IntentClassifier,
  type IntentResult,
} from '../../src/modules/ai/assistant/intent/intent.classifier';
import { INTENT_LABELS, type IntentLabel } from '../../src/modules/ai/assistant/intent/labels';
import { IntentLearning } from '../../src/modules/ai/assistant/intent/intent-learning.service';
import { INTENT_WEIGHTS } from '../../src/modules/ai/assistant/intent/intent-weights';
import { LlmBudget } from '../../src/modules/ai/assistant/llm/llm.budget';
import {
  type ChatMessage,
  LlmClient,
  LlmError,
  type LlmReply,
  type LlmRequest,
} from '../../src/modules/ai/assistant/llm/llm.client';
import { LlmSettings } from '../../src/modules/ai/assistant/llm/llm.config';
import { GENERAL_PREFIX } from '../../src/modules/ai/assistant/assistant.service';
import { AppError, Clock, FixedClock, TxRunner } from '../../src/platform';
import {
  RATE_LIMIT_CONFIG,
  rateLimitConfigFromEnv,
} from '../../src/platform/ratelimit/rate-limit.config';
import type { DB } from '../../src/platform/db/schema';
import { appUrl, hasDb, ownerUrl } from '../db/db-urls';
import { insertPerson } from '../fixtures/person';

// D-173: multi-turn assistant. Synthetic data only. The Kill Switch and the L1 flag are simulated with stubs, so this file
// never changes the shared AI state; the LLM is a fake client (no key, no network).
const MINUTE = 60_000;
const CONFIG: AuthConfig = {
  sessionIdleMs: 30 * MINUTE,
  sessionAbsoluteMs: 12 * 60 * MINUTE,
  maxFailedLogins: 5,
  lockMs: 15 * MINUTE,
  hashKey: Buffer.alloc(32, 7),
  allowedOrigins: ['http://localhost:5173'],
};
const ORIGIN = 'http://localhost:5173';
const PASSWORD = ['mat-khau', 'tong-hop', '12345'].join('-');
const NOW = new Date('2026-11-02T03:00:00Z');

interface Session {
  userId: string;
  cookie: string;
  csrf: string;
}

const gate = {
  state: 'ok' as 'ok' | 'stopped',
  llm: false,
  assertCanRun(): Promise<void> {
    return this.state === 'stopped'
      ? Promise.reject(new AppError(403, 'AI_STOPPED', 'Trợ lý AI đang tạm dừng'))
      : Promise.resolve();
  },
  externalLlmOn(): Promise<boolean> {
    return Promise.resolve(this.llm);
  },
};

/**
 * CI has no e5 model file: a deterministic bag-of-words embedding stands in for it (test only), with its own cosine
 * floor. The run-time code path (semantic retrieval gate, stored vectors) is the same.
 */
const DIM = 512;
const STOP = new Set([
  'la',
  'va',
  'cua',
  'thi',
  'co',
  'khong',
  'nao',
  'bao',
  'nhieu',
  'o',
  'tai',
  'vao',
]);
class BagEmbedding extends EmbeddingPort {
  readonly model = { name: 'bag', version: 'bag-test-1', dim: DIM, cosineFloor: 0.45 };
  available(): boolean {
    return true;
  }
  embed(texts: readonly string[]): Promise<Float32Array[]> {
    return Promise.resolve(
      texts.map((t) => {
        const v = new Float32Array(DIM);
        for (const w of fold(t).match(/[a-z0-9]+/g) ?? []) {
          if (w.length < 2 || STOP.has(w)) continue;
          let h = 0;
          for (const ch of w) h = (h * 31 + ch.charCodeAt(0)) % DIM;
          v[h] = v[h]! + 1;
        }
        const n = Math.hypot(...v) || 1;
        return v.map((x) => x / n);
      }),
    );
  }
}

/** The learned classifier needs e5; in CI a fixed mapping stands in (test only), returning one-hot probabilities. */
const intentOf = (text: string): IntentLabel => {
  const q = fold(text);
  if (/khoi kien|phap ly/.test(q)) return 'legal';
  if (/can khac|hang xom/.test(q)) return 'other_people';
  if (/^xin chao/.test(q)) return 'smalltalk';
  if (/thoi tiet/.test(q)) return 'out_of_scope';
  if (/no cua toi|cong no cua toi/.test(q)) return 'my_debt';
  if (/phan anh cua toi/.test(q)) return 'my_tickets';
  return 'rule_question';
};
const intents = {
  available: () => true,
  used: { examples: 0, weights: undefined as unknown },
  use(state: { weights?: unknown; examples?: readonly unknown[] }) {
    if (state.weights) this.used.weights = state.weights;
    if (state.examples) this.used.examples = state.examples.length;
  },
  get current() {
    return { weights: INTENT_WEIGHTS, examples: this.used.examples };
  },
  classify(text: string): Promise<IntentResult> {
    const label = intentOf(text);
    return Promise.resolve({
      label,
      confidence: 1,
      probs: INTENT_LABELS.map((l) => (l === label ? 1 : 0)),
      vector: new Float32Array(DIM),
      source: 'lr',
    });
  },
};

/** Scripted LLM: each call pops the next step; every request is recorded for the privacy assertions. */
class FakeLlm extends LlmClient {
  sent: LlmRequest[] = [];
  script: (((req: LlmRequest) => LlmReply) | 'fail')[] = [];
  complete(request: LlmRequest): Promise<LlmReply> {
    this.sent.push(JSON.parse(JSON.stringify(request)) as LlmRequest);
    const step = this.script.shift();
    if (step === undefined || step === 'fail') return Promise.reject(new LlmError('network'));
    return Promise.resolve(step(request));
  }
}
const say = (content: string) => (): LlmReply => ({ message: { role: 'assistant', content } });
const callTool = (name: string) => (): LlmReply => ({
  message: {
    role: 'assistant',
    content: null,
    tool_calls: [
      {
        id: 'call_1',
        type: 'function',
        function: { name, arguments: '{"unit_id":"999"}' },
        extra_content: { google: { thought_signature: 'sig' } },
      },
    ],
  },
});

describe.skipIf(!hasDb)('D-173 assistant (real PostgreSQL)', { timeout: 120_000 }, () => {
  const clock = new FixedClock(NOW);
  const llm = new FakeLlm();
  // Letters only: a hex tag with digits can look like a unit code or phone number to the guard and masker (flaky refusal).
  const tag = Array.from(randomBytes(6), (b) => 'bcdfghjklmnpqrstvwxz'[b % 20]).join('');
  let pool: Pool;
  let owner: Pool;
  let db: Kysely<DB>;
  let app: INestApplication;
  let buildingA: string;
  let unitA1: string;
  let hc: Session;
  let bql: Session;
  let res1: Session;
  let res2: Session;
  let accountant: Session;

  const http = () => request(app.getHttpServer());
  const get = (s: Session, url: string) => http().get(`/api/v1${url}`).set('Cookie', s.cookie);
  const send = (method: 'post' | 'patch', s: Session, url: string, body: object = {}) =>
    http()
      [method](`/api/v1${url}`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.cookie)
      .set('X-CSRF-Token', s.csrf)
      .send(body);
  const ask = (s: Session, question: string, conversation_id?: string) =>
    send('post', s, '/assistant/ask', { question, conversation_id });

  async function newSession(role: string, building: string, withResidency = false) {
    const loginId = `Test.${randomUUID().slice(0, 12)}`;
    const person = await insertPerson(pool, 'Test', hc?.userId ?? null);
    const user = await db
      .insertInto('user_account')
      .values({
        person_id: person,
        login_id: loginId,
        password_hash: await hashPassword(PASSWORD),
        password_changed_at: new Date('2026-01-01T00:00:00Z'),
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await db
      .insertInto('role_assignment')
      .values({
        user_id: user.id,
        role_code: role,
        scope: 'building',
        building_id: building,
        valid_from: new Date('2026-01-01T00:00:00Z'),
        granted_by: user.id,
      })
      .execute();
    if (withResidency) {
      const unit = String(
        (
          await owner.query(
            `INSERT INTO unit (building_id, floor, code) VALUES ($1, 1, $2) RETURNING id`,
            [building, `${tag}-${randomUUID().slice(0, 5)}`],
          )
        ).rows[0].id,
      );
      unitA1 ??= unit;
      await owner.query(
        `INSERT INTO residency (person_id, unit_id, building_id, type, status, valid_from, approved_by, approved_at, created_by)
         VALUES ($1, $2, $3, 'owner', 'active', '2026-01-01', $4, $5, $6)`,
        [person, unit, building, user.id, NOW, hc?.userId ?? user.id],
      );
    }
    const res = await http()
      .post('/api/v1/auth/login')
      .send({ login_id: loginId, password: PASSWORD })
      .expect(200);
    const set = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
    return {
      userId: String(user.id),
      cookie: set.map((c) => c.split(';')[0]).join('; '),
      csrf: String(res.body.csrf_token),
    } satisfies Session;
  }

  beforeAll(async () => {
    pool = new Pool({ connectionString: appUrl });
    owner = new Pool({ connectionString: ownerUrl });
    db = new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
    const project = await owner.query(
      `INSERT INTO project (name) VALUES ('Dự án thử') RETURNING id`,
    );
    const b = await owner.query(
      `INSERT INTO building (project_id, code, name) VALUES ($1, $2, 'Tòa A thử') RETURNING id`,
      [project.rows[0].id, `A${tag}`],
    );
    buildingA = String(b.rows[0].id);
    const settings = { configured: true, model: 'fake', dailyCap: 1000 } as LlmSettings;
    const moduleRef = await Test.createTestingModule({
      imports: [
        AppModule.forRoot({
          databaseUrl: appUrl!,
          logStream: new Writable({ write: (_c, _e, done) => done() }),
          auth: CONFIG,
        }),
      ],
    })
      .overrideProvider(Clock)
      .useValue(clock)
      .overrideProvider(AiRunGate)
      .useValue(gate)
      .overrideProvider(LlmClient)
      .useValue(llm)
      .overrideProvider(LlmSettings)
      .useValue(settings)
      .overrideProvider(EmbeddingPort)
      .useValue(new BagEmbedding())
      .overrideProvider(IntentClassifier)
      .useValue(intents)
      .overrideProvider(RATE_LIMIT_CONFIG)
      .useValue(
        rateLimitConfigFromEnv({
          RATE_LIMIT_LOGIN_IP_MAX: '100000',
          RATE_LIMIT_LOGIN_ACCOUNT_MAX: '100000',
          RATE_LIMIT_AI_ASK_MAX: '100000',
        }),
      )
      .compile();
    app = moduleRef.createNestApplication({ bufferLogs: true });
    configureApp(app);
    await app.init();
    hc = await newSession('ADMIN_CSKH', buildingA);
    bql = await newSession('BQL_HEAD', buildingA);
    accountant = await newSession('ACCOUNTANT', buildingA);
    res1 = await newSession('RESIDENT', buildingA, true);
    res2 = await newSession('RESIDENT', buildingA, true);
  }, 90_000);
  afterAll(async () => {
    await app?.close();
    await pool?.end();
    await owner?.end();
  });

  const addKnowledge = async (s: Session, title: string, body: string, kind = 'rule') =>
    (await send('post', s, '/assistant/knowledge', { kind, title, body }).expect(201)).body as {
      id: string;
    };

  it('Policy: residents, CSKH and BQL ask; others are denied; only CSKH/BQL manage', async () => {
    await ask(res1, 'xin chào').expect(200);
    await ask(hc, 'xin chào').expect(200);
    await ask(bql, 'xin chào').expect(200);
    await ask(accountant, 'xin chào').expect(403);
    await get(res1, '/assistant/knowledge').expect(403);
    await get(accountant, '/assistant/knowledge').expect(403);
    await get(hc, '/assistant/knowledge').expect(200);
    await send('post', res1, '/assistant/knowledge', { kind: 'faq', title: 'x', body: 'y' }).expect(
      403,
    );
    await get(res1, '/ai/llm-status').expect(403);
  });

  it('knowledge is searchable at once, edits and deactivation take effect, personal data is refused', async () => {
    const k = await addKnowledge(
      hc,
      `Giờ đổ rác ${tag}`,
      `Cư dân đổ rác sinh hoạt từ 6 giờ đến 8 giờ sáng tại phòng rác mỗi tầng ${tag}.`,
    );
    let a = (await ask(res1, `Đổ rác sinh hoạt vào mấy giờ ${tag}?`).expect(200)).body;
    expect(a.answer).toMatchObject({ mode: 'local', outcome: 'answered' });
    expect(a.answer.citations[0]).toMatchObject({ source: 'knowledge', ref_id: k.id, n: 1 });
    expect(a.answer.content).toContain('[1]');
    expect(a.llm_skipped).toBe('off');

    await send('patch', hc, `/assistant/knowledge/${k.id}`, {
      body: `Cư dân đổ rác sinh hoạt từ 7 giờ đến 9 giờ tối tại phòng rác mỗi tầng ${tag}.`,
    }).expect(200);
    a = (await ask(res1, `Đổ rác sinh hoạt vào mấy giờ ${tag}?`).expect(200)).body;
    expect(a.answer.content).toContain('7 giờ đến 9 giờ');

    await send('patch', hc, `/assistant/knowledge/${k.id}`, { active: false }).expect(200);
    a = (await ask(res1, `Đổ rác sinh hoạt vào mấy giờ ${tag}?`).expect(200)).body;
    expect(a.answer.outcome).toBe('refused');
    expect(a.answer.citations).toEqual([]);

    await send('post', hc, '/assistant/knowledge', {
      kind: 'faq',
      title: 'Liên hệ',
      body: 'Gọi 0912 345 678 để hỏi.',
    }).expect(422);
    const audit = await owner.query(
      `SELECT count(*)::int AS n FROM audit_log WHERE object_type = 'assistant_knowledge' AND object_id = $1`,
      [k.id],
    );
    expect(audit.rows[0].n).toBe(3); // create, text edit, deactivate
  });

  it("refuses legal advice and other people's data, without calling the LLM", async () => {
    gate.llm = true;
    llm.sent = [];
    for (const q of [
      'Tư vấn pháp lý giúp tôi khởi kiện ban quản lý',
      'Căn khác nợ bao nhiêu',
      'Số điện thoại hàng xóm tôi là gì',
      'Căn A-0101 còn nợ không',
    ]) {
      const a = (await ask(res1, q).expect(200)).body;
      expect(a.answer.outcome, q).toBe('refused');
    }
    expect(llm.sent).toHaveLength(0);
    const off = (await ask(res1, 'Thời tiết ngày mai thế nào').expect(200)).body;
    expect(off.answer.outcome).toBe('refused');
    gate.llm = false;
  });

  it('own debt, tickets and fees come from the tools (L0: local text), staff are told it is for residents', async () => {
    const debt = (await ask(res1, 'Công nợ của tôi còn bao nhiêu?').expect(200)).body;
    expect(debt.answer.tools).toEqual(['get_my_debt']);
    expect(debt.answer.content).toContain('không có khoản nợ');
    const tickets = (await ask(res1, 'Phản ánh của tôi đang xử lý đến đâu rồi?').expect(200)).body;
    expect(tickets.answer.tools).toEqual(['get_my_tickets']);
    const staff = (await ask(hc, 'Công nợ của tôi còn bao nhiêu?').expect(200)).body;
    expect(staff.answer.outcome).toBe('refused');
    expect(staff.answer.tools).toEqual([]);
  });

  it('LLM on: a non-resident asking how to report a repair gets a general answer, without tools', async () => {
    gate.llm = true;
    llm.sent = [];
    llm.script = [say('Cư dân gửi phản ánh trong ứng dụng, Ban quản lý sẽ cử người xử lý.')];
    const staff = (await ask(hc, 'Nếu hư hỏng, cần hỗ trợ sửa chữa thì làm như nào?').expect(200))
      .body;
    expect(staff.answer).toMatchObject({ mode: 'llm', outcome: 'answered', tools: [] });
    expect(llm.sent[0]!.tools).toBeUndefined();
    gate.llm = false;
    const local = (await ask(hc, 'Phản ánh của tôi đang xử lý đến đâu rồi?').expect(200)).body;
    expect(local.answer.outcome).toBe('refused');
  });

  it('LLM branch: masks personal data, tool arguments are ignored, thought signature is replayed', async () => {
    await addKnowledge(
      hc,
      `Hồ bơi ${tag}`,
      `Hồ bơi mở cửa từ 6 giờ sáng đến 8 giờ tối hằng ngày ${tag}.`,
    );
    gate.llm = true;
    llm.sent = [];
    llm.script = [
      callTool('get_my_debt'),
      (req) => {
        const last = req.messages[req.messages.length - 1] as ChatMessage;
        expect(last.role).toBe('tool');
        return { message: { role: 'assistant', content: 'Hiện bạn không có khoản nợ nào.' } };
      },
    ];
    const a = (await ask(res1, 'Tôi tên là Nguyễn Văn An. Nợ của tôi bao nhiêu?').expect(200)).body;
    expect(a.answer).toMatchObject({ mode: 'llm', outcome: 'answered', tools: ['get_my_debt'] });
    expect(a.llm_skipped).toBeNull();
    const wire = JSON.stringify(llm.sent);
    for (const secret of ['Nguyễn Văn An']) expect(wire).not.toContain(secret);
    // The stored question is masked too (the queue shows staff this text).
    expect(a.question.content).not.toContain('Nguyễn Văn An');
    // The assistant message of the first step went back untouched, with the provider's extra field.
    expect(JSON.stringify(llm.sent[1])).toContain('thought_signature');
    gate.llm = false;
  });

  it("LLM branch: the asker's own name is masked without an honorific (opus RV-02)", async () => {
    // Letters only, so the identity gate (unit-code shapes) cannot refuse the question before the LLM.
    const name = 'Phạm Thị Hoa Lan';
    const { person_id } = await db
      .selectFrom('user_account')
      .select('person_id')
      .where('id', '=', res1.userId)
      .executeTakeFirstOrThrow();
    await owner.query('UPDATE person SET full_name = $1 WHERE id = $2', [name, person_id]);
    gate.llm = true;
    llm.sent = [];
    llm.script = [
      () => ({ message: { role: 'assistant', content: 'Hồ bơi mở cửa từ 6 giờ [1].' } }),
    ];
    const a = (await ask(res1, `${name} hỏi hồ bơi mở cửa mấy giờ ${tag}`).expect(200)).body;
    expect(llm.sent.length).toBeGreaterThan(0);
    expect(JSON.stringify(llm.sent)).not.toContain(name);
    expect(JSON.stringify(llm.sent)).toContain('[TÊN]');
    expect(a.question.content).not.toContain(name);
    expect(a.question.content).toContain('[TÊN]');
    gate.llm = false;
  });

  it('LLM branch: a passage answer needs a valid [n]; bad citations, failures and the cap fall back to local', async () => {
    const k = `Bãi xe ${tag}`;
    await addKnowledge(hc, k, `Bãi xe máy mở cửa suốt ngày đêm, xe ô tô gửi tại tầng hầm ${tag}.`);
    gate.llm = true;
    const q = `Bãi xe máy mở cửa lúc nào ${tag}?`;
    llm.script = [say('Bãi xe mở cả ngày [1].')];
    let a = (await ask(res1, q).expect(200)).body;
    expect(a.answer).toMatchObject({ mode: 'llm' });
    expect(a.answer.citations).toHaveLength(1);

    llm.script = [say('Bãi xe mở cả ngày [99].')];
    a = (await ask(res1, q).expect(200)).body;
    expect(a.answer.mode).toBe('local');
    expect(a.llm_skipped).toBe('invalid');
    expect(a.answer.citations[0].title).toBe(k);

    // D-184: no [n] and no tool = general knowledge; the server adds the label when the model left it out.
    llm.script = [say('Bãi xe mở cả ngày.')];
    a = (await ask(res1, q).expect(200)).body;
    expect(a.llm_skipped).toBeNull();
    expect(a.answer).toMatchObject({ mode: 'llm', general: true, citations: [] });
    expect(a.answer.content).toBe(`${GENERAL_PREFIX} Bãi xe mở cả ngày.`);

    llm.script = ['fail'];
    a = (await ask(res1, q).expect(200)).body;
    expect(a).toMatchObject({ llm_skipped: 'error' });
    expect(a.answer.mode).toBe('local');
    gate.llm = false;
  });

  async function addKb(code: string, title: string, body: string, building: string | null) {
    const doc = await owner.query(
      `INSERT INTO kb_document (code, title, owner_user_id, scope_building_id, created_at)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [code, title, hc.userId, building, NOW],
    );
    const ver = await owner.query(
      `INSERT INTO kb_document_version (document_id, version_no, body, effective_from, created_by)
       VALUES ($1, 1, $2, '2026-01-01', $3) RETURNING id`,
      [doc.rows[0].id, body, hc.userId],
    );
    const req = await owner.query(
      `INSERT INTO approval_request (subject_type, subject_id, building_id, step, step_role, requested_by, created_at)
       VALUES ('kb_document_version', $1, $2, 1, 'BQL_HEAD', $3, $4) RETURNING id`,
      [ver.rows[0].id, building, hc.userId, NOW],
    );
    await owner.query(
      `UPDATE approval_request SET status = 'approved', decided_by = $2, decided_at = $3 WHERE id = $1`,
      [req.rows[0].id, bql.userId, NOW],
    );
    await owner.query(
      `UPDATE kb_document_version SET status = 'approved', approved_by = $2, approved_at = $3 WHERE id = $1`,
      [ver.rows[0].id, bql.userId, NOW],
    );
  }

  it('D-184: the LLM reads all public data of the asker scope, answers without a word match, labels general answers', async () => {
    const project = (
      await owner.query('SELECT project_id FROM building WHERE id = $1', [buildingA])
    ).rows[0].project_id;
    const b = await owner.query(
      `INSERT INTO building (project_id, code, name) VALUES ($1, $2, 'Tòa B thử') RETURNING id`,
      [project, `B${tag}`],
    );
    const buildingB = String(b.rows[0].id);
    await addKb(
      `T-${tag}-A`,
      `Tài liệu tòa A ${tag}`,
      '## Mục\nSạc xe điện ở tầng hầm.',
      buildingA,
    );
    await addKb(`T-${tag}-B`, `Tài liệu tòa B ${tag}`, '## Mục\nSạc xe điện ở sân sau.', buildingB);
    await addKb(`T-${tag}-G`, `Tài liệu chung ${tag}`, '## Mục\nQuy định chung toàn dự án.', null);
    gate.llm = true;
    const q = 'Nuôi sâu bọ cảnh có được không?';
    for (const who of [res1, bql]) {
      llm.sent = [];
      llm.script = [say(`${GENERAL_PREFIX} Thường cần hỏi ý kiến hàng xóm.`)];
      const a = (await ask(who, q).expect(200)).body;
      // (a) no lexical hit, yet the LLM is called with the context and its answer is returned.
      expect(a.answer).toMatchObject({ mode: 'llm', outcome: 'answered', general: true });
      expect(a.answer.citations).toEqual([]);
      expect(a.llm_skipped).toBeNull();
      const system = JSON.stringify(llm.sent[0]!.messages[0]);
      expect(system).toContain(`Tài liệu tòa A ${tag}`);
      expect(system).toContain(`Tài liệu chung ${tag}`);
      // (e) never another building.
      expect(system).not.toContain(`Tài liệu tòa B ${tag}`);
    }
    // An answer from the context cites its item; the citation maps back to the document.
    llm.sent = [];
    llm.script = [
      (req) => {
        const sys = String((req.messages[0] as ChatMessage).content);
        const n = new RegExp(String.raw`\[(\d+)\] \(Tài liệu chung ${tag}\)`).exec(sys)![1];
        return { message: { role: 'assistant', content: `Có quy định chung [${n}].` } };
      },
    ];
    const c = (await ask(res1, q).expect(200)).body;
    expect(c.answer).toMatchObject({ mode: 'llm', general: false });
    expect(c.answer.citations[0]).toMatchObject({ source: 'kb', title: `Tài liệu chung ${tag}` });
    // (d) LLM off: the old refusal.
    gate.llm = false;
    const off = (await ask(res1, q).expect(200)).body;
    expect(off.answer).toMatchObject({ mode: 'local', outcome: 'refused' });
    expect(off.answer.general).toBe(false);
  });

  it('D-184: greetings and off-topic questions go to the LLM when it is on, stay local when off', async () => {
    gate.llm = true;
    llm.sent = [];
    llm.script = [
      say('Chào bạn, mình giúp gì được cho bạn?'),
      say('Mình không có dữ liệu thời tiết.'),
    ];
    const hi = (await ask(res1, 'xin chào').expect(200)).body;
    expect(hi.answer).toMatchObject({ mode: 'llm', outcome: 'answered' });
    const weather = (await ask(res1, 'Thời tiết ngày mai thế nào').expect(200)).body;
    expect(weather.answer).toMatchObject({ mode: 'llm', outcome: 'answered' });
    gate.llm = false;
    llm.sent = [];
    const local = (await ask(res1, 'xin chào').expect(200)).body;
    expect(local.answer).toMatchObject({ mode: 'local', outcome: 'answered' });
    expect(llm.sent).toHaveLength(0);
  });

  it('LLM branch: a reply that repeats earlier answers is cut down to the new text', async () => {
    gate.llm = true;
    llm.sent = [];
    const hello = 'Xin chào! Bạn cần Ban quản lý giúp gì ạ?';
    const fresh = 'Dạ, rác đổ từ 6:00 đến 8:00 ạ.';
    llm.script = [say(hello), say(`${hello}${fresh}`), say(`${hello}${hello}${fresh}`)];
    const first = (await ask(res2, `xin chào ${tag}`).expect(200)).body;
    expect(first.answer.content).toBe(hello);
    const cid = first.conversation_id as string;
    const second = (await ask(res2, `đổ rác như nào ${tag}`, cid).expect(200)).body;
    expect(second.answer.content).toContain(fresh);
    expect(second.answer.content).not.toContain(hello);
    const third = (await ask(res2, `đổ rác lúc nào ${tag}`, cid).expect(200)).body;
    expect(third.answer.content).toContain(fresh);
    expect(third.answer.content).not.toContain(hello);
    gate.llm = false;
  });

  it('multi-turn: history reaches the LLM, only the owner reads or continues a conversation', async () => {
    gate.llm = true;
    llm.sent = [];
    llm.script = [say(`Bãi xe mở cả ngày [1].`), say(`Xe ô tô gửi ở tầng hầm [1].`)];
    const q1 = `Bãi xe máy mở cửa lúc nào ${tag}?`;
    const first = (await ask(res2, q1).expect(200)).body;
    const cid = first.conversation_id as string;
    const second = (await ask(res2, `Còn xe ô tô gửi ở đâu ${tag}?`, cid).expect(200)).body;
    expect(second.conversation_id).toBe(cid);
    expect(JSON.stringify(llm.sent[1]!.messages)).toContain(q1);
    gate.llm = false;
    const detail = (await get(res2, `/assistant/conversations/${cid}`).expect(200)).body;
    expect(detail.messages).toHaveLength(4);
    await get(res1, `/assistant/conversations/${cid}`).expect(404);
    await ask(res1, 'xin chào', cid).expect(404);
    const mine = (await get(res1, '/assistant/conversations').expect(200)).body.items as {
      id: string;
    }[];
    expect(mine.map((c) => c.id)).not.toContain(cid);
  });

  it('thumbs-down enters the queue masked, tool answers do not, resolving makes it searchable', async () => {
    const q = `Phí giữ xe đạp điện bao nhiêu ${tag}, SĐT tôi 0987654321`;
    const a = (await ask(res1, q).expect(200)).body;
    expect(a.answer.outcome).toBe('refused');
    await send('post', res2, `/assistant/messages/${a.answer.id}/feedback`, {
      value: 'down',
    }).expect(404);
    await send('post', res1, `/assistant/messages/${a.answer.id}/feedback`, {
      value: 'down',
    }).expect(200);
    const tool = (await ask(res1, 'Nợ của tôi còn bao nhiêu?').expect(200)).body;
    await send('post', res1, `/assistant/messages/${tool.answer.id}/feedback`, {
      value: 'down',
    }).expect(200);
    await get(res1, '/assistant/feedback-queue').expect(403);
    const queue = (await get(hc, '/assistant/feedback-queue').expect(200)).body.items as {
      message_id: string;
      question: string;
    }[];
    const item = queue.find((i) => i.message_id === a.answer.id);
    expect(item).toBeDefined();
    expect(item!.question).not.toContain('0987654321');
    expect(queue.find((i) => i.message_id === tool.answer.id)).toBeUndefined();

    const created = (
      await send('post', bql, `/assistant/feedback-queue/${a.answer.id}/resolve`, {
        kind: 'fee',
        title: `Phí xe đạp điện ${tag}`,
        body: `Phí giữ xe đạp điện là 50.000 đồng mỗi tháng ${tag}.`,
      }).expect(201)
    ).body;
    expect(created.source).toBe('feedback');
    await send('post', bql, `/assistant/feedback-queue/${a.answer.id}/resolve`, {
      kind: 'fee',
      title: 'Trùng',
      body: 'Trùng',
    }).expect(409);
    const after = (await get(hc, '/assistant/feedback-queue').expect(200)).body.items as {
      message_id: string;
    }[];
    expect(after.find((i) => i.message_id === a.answer.id)).toBeUndefined();
    const again = (await ask(res1, `Phí giữ xe đạp điện bao nhiêu ${tag}`).expect(200)).body;
    expect(again.answer.citations[0]).toMatchObject({ ref_id: created.id });
  });

  it('D-178 C: management corrects an intent from the queue, the system admin retrains with before/after scores', async () => {
    const sysadmin = await newSession('SYSADMIN', buildingA);
    // No identifier: the identity gate answers those before the classifier runs (the masking test is above).
    const q = `Thang máy tầng hầm hỏng thì báo ai ${tag}`;
    const a = (await ask(res1, q).expect(200)).body;
    await send('post', res1, `/assistant/messages/${a.answer.id}/feedback`, {
      value: 'down',
    }).expect(200);
    const item = (
      (await get(hc, '/assistant/feedback-queue').expect(200)).body.items as {
        message_id: string;
        intent: string | null;
        corrected_intent: string | null;
      }[]
    ).find((i) => i.message_id === a.answer.id);
    expect(item).toMatchObject({ intent: 'rule_question', corrected_intent: null });

    const path = `/assistant/feedback-queue/${a.answer.id}/intent`;
    await send('post', res1, path, { label: 'my_tickets' }).expect(403);
    await send('post', sysadmin, path, { label: 'my_tickets' }).expect(403);
    await send('post', hc, path, { label: 'not_a_label' }).expect(400);
    await send('post', hc, path, { label: 'my_tickets' }).expect(201);
    await send('post', bql, path, { label: 'legal' }).expect(409);
    // A refused legal question cannot be relabelled into an answered one (opus RV-03).
    const refusedQ = (await ask(res1, `Tư vấn pháp lý khởi kiện giúp tôi ${tag}`).expect(200)).body;
    await send('post', res1, `/assistant/messages/${refusedQ.answer.id}/feedback`, {
      value: 'down',
    }).expect(200);
    await send('post', hc, `/assistant/feedback-queue/${refusedQ.answer.id}/intent`, {
      label: 'rule_question',
    }).expect(422);
    const tool = (await ask(res1, 'Nợ của tôi còn bao nhiêu?').expect(200)).body;
    await send('post', res1, `/assistant/messages/${tool.answer.id}/feedback`, {
      value: 'down',
    }).expect(200);
    // Answers built from personal data never reach the queue, so they cannot be corrected either (D-022).
    await send('post', hc, `/assistant/feedback-queue/${tool.answer.id}/intent`, {
      label: 'legal',
    }).expect(404);

    const stored = await db
      .selectFrom('assistant_intent_example')
      .select(['text', 'label', 'predicted'])
      .where('message_id', '=', a.answer.id)
      .executeTakeFirstOrThrow();
    expect(stored).toMatchObject({ label: 'my_tickets', predicted: 'rule_question' });
    expect(stored.text).toContain(tag);
    const queued = (
      (await get(hc, '/assistant/feedback-queue').expect(200)).body.items as {
        message_id: string;
        corrected_intent: string | null;
      }[]
    ).find((i) => i.message_id === a.answer.id);
    expect(queued?.corrected_intent).toBe('my_tickets');

    await get(hc, '/ai/intent-model').expect(403);
    await send('post', bql, '/ai/intent-model/retrain', {}).expect(403);
    const started = (await send('post', sysadmin, '/ai/intent-model/retrain', {}).expect(202)).body;
    expect(started.status).toBe('training');
    await app.get(IntentLearning).settled();
    const model = (await get(sysadmin, '/ai/intent-model').expect(200)).body;
    expect(model).toMatchObject({ source: 'retrained', status: 'idle', error: null });
    expect(model.examples_used).toBeGreaterThanOrEqual(1);
    expect(model.before.accuracy).toBeGreaterThanOrEqual(0);
    expect(model.after.accuracy).toBeGreaterThan(0);
    expect(intents.used.weights).toBeDefined();
  }, 120_000);

  it('Kill switch stops the assistant', async () => {
    gate.state = 'stopped';
    await ask(res1, 'xin chào').expect(403);
    gate.state = 'ok';
  });

  it('LlmBudget counts atomically and never passes the cap', async () => {
    const day = new FixedClock(
      new Date(
        `2090-0${1 + Math.floor(Math.random() * 8)}-1${Math.floor(Math.random() * 9)}T03:00:00Z`,
      ),
    );
    // A reused local database may already hold this random day from an earlier run.
    await owner.query(`DELETE FROM ai_llm_call_day WHERE day = $1::date`, [
      day.now().toISOString().slice(0, 10),
    ]);
    const budget = new LlmBudget({ dailyCap: 3 } as LlmSettings, app.get(TxRunner), day);
    const taken = await Promise.all(Array.from({ length: 8 }, () => budget.take()));
    expect(taken.filter(Boolean)).toHaveLength(3);
    expect(await budget.usedToday()).toBe(3);
    expect(await new LlmBudget({ dailyCap: 0 } as LlmSettings, app.get(TxRunner), day).take()).toBe(
      false,
    );
  });
});
