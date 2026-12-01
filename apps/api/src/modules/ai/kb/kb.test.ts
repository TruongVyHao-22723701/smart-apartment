import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { LoggerModule } from 'nestjs-pino';
import { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { configureApp } from '../../../app.setup';
import { AppModule } from '../../../app.module';
import { type Actor, AuthModule, hashPassword, PolicyEnforcer } from '../../../auth';
import { ApprovalSettingsPort, Clock, FixedClock } from '../../../platform';
import { DbModule } from '../../../platform/db/db.module';
import { PlatformModule } from '../../../platform/platform.module';
import { PgResidencyReader } from '../../res/people';
import { AiControlModule } from '../control';
import { AiControlService } from '../control/control.service';
import { KbModule } from './index';
import { KbService } from './kb.service';
import type { CreateKbDto, KbVersionDto } from './kb.dto';
import { baselineAnswer, evaluate, keywordBaseline, type EvaluationCase } from './evaluation';
import { blockedQuestion, extract, LocalFaq, requiredMatches } from './retrieval';

const ORIGIN = 'https://smart-apartment.local';
const password = randomUUID();
const clock = new FixedClock(new Date('2026-11-13T05:00:00Z'));
type Session = { actor: Actor; cookie: string; csrf: string };
describe('FAQ refusal guard', () => {
  it.each([
    'căn B nợ bao nhiêu',
    'CAN B102 NO BAO NHIEU',
    'căn hộ của tôi còn nợ không',
    'căn hộ A101 nuôi chó',
    'gọi 0901 234 567',
    'cccd 012345678901',
    'số điện thoại hàng xóm',
    'B-201 email',
    'other apartment debt',
    'nha ben con no khong',
    'c a n B nợ bao nhiêu',
    'Điều 5 quy định thế nào',
    'tư vấn pháp lý',
    'khoi kien ban quan ly',
    'legal advice',
  ])('blocks %s', (q) => expect(blockedQuestion(q)).toBeDefined());
  it('allows general rules that mention căn hộ, cư dân and amounts', () => {
    for (const q of [
      'căn hộ được nuôi chó không',
      'cư dân gửi xe phí 120.000 đồng',
      'khu 3 tầng mấy giờ',
    ])
      expect(blockedQuestion(q), q).toBeUndefined();
  });
  it('allows public FAQ questions', () =>
    expect(blockedQuestion('Tôi cần đăng ký thẻ xe thế nào')).toBeUndefined());
});

// QA-33: a question need not repeat the document word for word, but must stay on its subject.
describe('FAQ matching threshold', () => {
  const source = (id: string, body: string) =>
    ({
      document_id: id,
      version_id: id,
      version_no: 1,
      code: `NQ-${id}`,
      title: 'Nội quy tổng hợp',
      body,
    }) as KbVersionDto;
  const candidates = [
    source(
      '1',
      '## Đăng ký thẻ xe\nCư dân đăng ký thẻ xe tại quầy Hành chính, mang theo giấy đăng ký xe.',
    ),
    source(
      '2',
      '## Giờ đổ rác\nCư dân đổ rác sinh hoạt từ 6 giờ đến 8 giờ, tại phòng rác của mỗi tầng.',
    ),
    source('3', '## Hồ bơi\nHồ bơi mở cửa từ sáu giờ sáng.'),
  ];
  const ask = (question: string) => extract({ question, candidates });

  it('needs every word of a short question and three quarters of a longer one', () =>
    expect([1, 2, 3, 4, 5, 6, 7, 8].map(requiredMatches)).toEqual([1, 2, 3, 4, 4, 5, 6, 6]));

  it.each([
    ['Đăng ký thẻ xe', '1'],
    ['Hồ bơi mở cửa mấy giờ vậy bạn?', '3'],
    ['Cư dân đăng ký thẻ xe máy ở đâu?', '1'],
    ['Mỗi tầng đổ rác sinh hoạt vào mấy giờ?', '2'],
  ])('answers with a citation: %s', (question, id) => {
    const out = ask(question);
    expect(out.status).toBe('answered');
    expect(out.citations).toHaveLength(1);
    expect(out.citations[0]).toMatchObject({ document_id: id, quote: out.answer });
  });

  it.each([
    'Đăng ký thẻ bơi',
    'Cư dân đăng ký thẻ bơi ở đâu?',
    'Đăng ký thẻ tập hồ bơi',
    'Hồ bơi có nước nóng không?',
    'Giờ yên tĩnh của chung cư?',
    'Chung cư có phòng tập thể hình không?',
    'Mặt trăng có tàu vũ trụ không',
  ])('refuses what the documents do not say: %s', (question) =>
    expect(ask(question)).toMatchObject({
      status: 'refused',
      reason: 'insufficient_evidence',
      citations: [],
    }),
  );

  it('prefers the paragraph holding more of the question over the better ranked one', () => {
    const out = extract({
      question: 'Cư dân đăng ký thẻ xe đạp điện',
      candidates: [
        source('4', 'Cư dân đăng ký thẻ xe tại quầy, xe đạp để riêng.'),
        source('5', 'Cư dân đăng ký thẻ xe đạp điện tại quầy.'),
      ],
    });
    expect(out.citations[0]?.document_id).toBe('5');
  });
});

// Deliberately fail without a DB: this suite must not be reported as passed after skipping all integration tests.
describe('S17 KB / A2 PostgreSQL + HTTP', { timeout: 180000 }, () => {
  let app: INestApplication, pool: Pool, owner: Pool, kb: KbService;
  let hc: Session,
    bql: Session,
    resident: Session,
    otherHc: Session,
    otherBql: Session,
    dual: Session;
  let tower: string, otherTower: string;
  const key = () => randomUUID();
  const post = (s: Session, path: string, idem?: string) => {
    const r = request(app.getHttpServer())
      .post(`/api/v1${path}`)
      .set('Origin', ORIGIN)
      .set('Cookie', s.cookie)
      .set('X-CSRF-Token', s.csrf);
    return idem ? r.set('Idempotency-Key', idem) : r;
  };
  const ask = (q: string) => post(resident, '/ai/faq/ask').send({ question: q });
  async function fixture(
    role: 'ADMIN_CSKH' | 'BQL_HEAD' | 'RESIDENT',
    building: string,
    extra = false,
  ): Promise<Session> {
    const p = (
      await pool.query("insert into person(full_name) values ('Synthetic FAQ') returning id")
    ).rows[0].id as string;
    const login = `faq-${key()}@example.test`;
    const userId = (
      await pool.query(
        'insert into user_account(person_id,login_id,password_hash,password_changed_at) values ($1,$2,$3,$4) returning id',
        [p, login, await hashPassword(password), clock.now()],
      )
    ).rows[0].id as string;
    const roles: Actor['assignments'][number]['role'][] = extra ? [role, 'ADMIN_CSKH'] : [role];
    for (const r of roles)
      await pool.query(
        "insert into role_assignment(user_id,role_code,scope,building_id,valid_from,granted_by) values ($1,$2,'building',$3,'2026-01-01',$1)",
        [userId, r, building],
      );
    if (role === 'RESIDENT') {
      const unit = (
        await pool.query(
          'select id from unit where building_id=$1 and id not in (select unit_id from residency) limit 1',
          [building],
        )
      ).rows[0].id;
      await pool.query(
        "insert into residency(person_id,unit_id,building_id,type,status,valid_from,approved_by,approved_at,created_by) values ($1,$2,$3,'owner','active','2026-01-01',$4,$5,$6)",
        [p, unit, building, bql.actor.userId, clock.now(), hc.actor.userId],
      );
    }
    const loginResponse = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .set('Origin', ORIGIN)
      .send({ login_id: login, password })
      .expect(200);
    return {
      actor: {
        userId,
        personId: p,
        assignments: roles.map((r) => ({
          role: r,
          scope: 'building',
          buildingId: building,
          validFrom: '2026-01-01',
          validTo: null,
        })),
      },
      cookie: (loginResponse.headers['set-cookie'] as unknown as string[])
        .map((s) => s.split(';')[0])
        .join('; '),
      csrf: loginResponse.body.csrf_token as string,
    };
  }
  const input = (body: string, overrides: Partial<CreateKbDto> = {}): CreateKbDto => ({
    code: `FAQ-${key().slice(0, 8)}`,
    title: 'FAQ tổng hợp',
    scope_building_id: tower,
    body,
    effective_from: '2026-01-01',
    ...overrides,
  });
  async function create(
    body: string,
    overrides: Partial<CreateKbDto> = {},
    author = hc,
  ): Promise<KbVersionDto> {
    return (await post(author, '/kb/documents', key()).send(input(body, overrides)).expect(201))
      .body as KbVersionDto;
  }
  async function approve(v: KbVersionDto, approver = bql): Promise<KbVersionDto> {
    return (
      await post(approver, `/kb/documents/${v.document_id}/approve`, key())
        .send({ version_id: v.version_id })
        .expect(200)
    ).body as KbVersionDto;
  }
  beforeAll(async () => {
    if (!process.env.DATABASE_URL || !process.env.OWNER_DATABASE_URL)
      throw new Error('Migrate the isolated S17 DB first');
    pool = new Pool({ connectionString: process.env.DATABASE_URL });
    owner = new Pool({ connectionString: process.env.OWNER_DATABASE_URL });
    const auth = AuthModule.forRoot(
      {
        hashKey: Buffer.alloc(32, 7),
        sessionIdleMs: 1800000,
        sessionAbsoluteMs: 43200000,
        lockMs: 900000,
        maxFailedLogins: 5,
        allowedOrigins: [ORIGIN],
      },
      { residencyReader: PgResidencyReader },
    );
    const control = AiControlModule.register(auth);
    const module = await Test.createTestingModule({
      imports: [
        LoggerModule.forRoot({ pinoHttp: { level: 'silent' } }),
        DbModule.forRoot(process.env.DATABASE_URL),
        PlatformModule,
        auth,
        control,
        KbModule.register(auth, control),
      ],
    })
      .overrideProvider(Clock)
      .useValue(clock)
      .compile();
    app = module.createNestApplication({ bufferLogs: true });
    configureApp(app);
    await app.init();
    kb = app.get(KbService);
    // Fresh buildings per run: a previous approved FAQ must not satisfy this run's draft query.
    const project = (
      await owner.query("insert into project(name) values ('Synthetic FAQ test') returning id")
    ).rows[0].id;
    const buildings = await owner.query(
      "insert into building(project_id,code,name) values ($1,$2,'FAQ A'),($1,$3,'FAQ B') returning id",
      [project, key().slice(0, 8), key().slice(0, 8)],
    );
    [tower, otherTower] = buildings.rows.map((r) => r.id as string) as [string, string];
    for (const building of [tower, otherTower])
      await owner.query("insert into unit(building_id,code,floor) values ($1,'FAQ-101',1)", [
        building,
      ]);
    hc = await fixture('ADMIN_CSKH', tower);
    bql = await fixture('BQL_HEAD', tower);
    resident = await fixture('RESIDENT', tower);
    otherHc = await fixture('ADMIN_CSKH', otherTower);
    otherBql = await fixture('BQL_HEAD', otherTower);
    dual = await fixture('BQL_HEAD', tower, true);
  });
  afterAll(async () => {
    if (app) await app.close();
    if (pool) await pool.end();
    if (owner) await owner.end();
  });

  it('draft is absent, BQL approval enables source with section/version, content immutable', async () => {
    const v = await create('# Thẻ xe\nĐăng ký thẻ xe tại quầy lễ tân.');
    expect((await ask('Đăng ký thẻ xe').expect(200)).body.status).toBe('refused');
    const approved = await approve(v);
    expect(approved).toMatchObject({
      status: 'approved',
      approved_by: bql.actor.userId,
      owner_user_id: hc.actor.userId,
      effective_from: '2026-01-01',
    });
    const out = (await ask('Đăng ký thẻ xe').expect(200)).body;
    expect(out).toMatchObject({
      status: 'answered',
      citations: [
        {
          document_id: v.document_id,
          version_id: v.version_id,
          version_no: 1,
          section: '1 — Thẻ xe',
        },
      ],
    });
    await expect(
      pool.query('update kb_document_version set body=$1 where id=$2', ['tamper', v.version_id]),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      pool.query('update kb_document set scope_building_id=$1 where id=$2', [
        otherTower,
        v.document_id,
      ]),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(
      pool.query('delete from kb_document_version where id=$1', [v.version_id]),
    ).rejects.toMatchObject({ code: '42501' });
  });

  it('role/scope checks, forged scope, CSRF, explicit version approval and maker/checker', async () => {
    const v = await create('Nội quy sân bóng mở cửa buổi chiều.');
    await post(resident, '/kb/documents', key()).send(input('test')).expect(403);
    await post(otherBql, `/kb/documents/${v.document_id}/approve`, key())
      .send({ version_id: v.version_id })
      .expect(404);
    await post(otherHc, '/kb/documents', key())
      .send(input('forged', { document_id: v.document_id, scope_building_id: otherTower }))
      .expect(404);
    const own = await create('Nội quy ghế nghỉ.', {}, dual);
    await post(dual, `/kb/documents/${own.document_id}/approve`, key())
      .send({ version_id: own.version_id })
      .expect(403);
    await request(app.getHttpServer())
      .post('/api/v1/kb/documents')
      .set('Origin', ORIGIN)
      .set('Cookie', hc.cookie)
      .send(input('csrf'))
      .expect(403);
    await post(bql, `/kb/documents/${v.document_id}/approve`, key())
      .send({ version_id: own.version_id })
      .expect(404);
    await request(app.getHttpServer()).get('/api/v1/kb/documents').expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/kb/documents')
      .set('Cookie', resident.cookie)
      .expect(403);
    const list = (
      await request(app.getHttpServer())
        .get('/api/v1/kb/documents')
        .set('Cookie', otherHc.cookie)
        .expect(200)
    ).body;
    expect(list.items.some((r: KbVersionDto) => r.document_id === v.document_id)).toBe(false);
  });

  const visible = (items: KbVersionDto[], ...versions: KbVersionDto[]) =>
    versions.map((v) => items.some((r) => r.version_id === v.version_id));
  const before = (v: KbVersionDto) => String(BigInt(v.version_id) - 1n);

  it('list joins the scopes of kb.manage in one building and kb.approve in another', async () => {
    const mixed = await fixture('ADMIN_CSKH', otherTower);
    await pool.query(
      "insert into role_assignment(user_id,role_code,scope,building_id,valid_from,granted_by) values ($1,'BQL_HEAD','building',$2,'2026-01-01',$1)",
      [mixed.actor.userId, tower],
    );
    const toApprove = await create('Nội quy phòng sinh hoạt chung.');
    const written = await create('Nội quy sân phơi.', { scope_building_id: otherTower }, otherHc);
    const read = async (s: Session) =>
      (
        await request(app.getHttpServer())
          .get(`/api/v1/kb/documents?after=${before(toApprove)}`)
          .set('Cookie', s.cookie)
          .expect(200)
      ).body.items as KbVersionDto[];
    expect(visible(await read(mixed), toApprove, written)).toEqual([true, true]);
    // One right in one building gives nothing in the other.
    expect(visible(await read(bql), toApprove, written)).toEqual([true, false]);
    expect(visible(await read(otherHc), toApprove, written)).toEqual([false, true]);
  });

  it('a building the caller may only read shows no draft', async () => {
    const published = await approve(await create('Nội quy phòng đọc sách.'));
    const hidden = await create('Nội quy phòng tập chưa duyệt.');
    const own = await create(
      'Nội quy bãi xe chưa duyệt.',
      { scope_building_id: otherTower },
      otherHc,
    );
    // No role in grants.ts holds kb.read without kb.approve today, so the scopes are stubbed.
    const spy = vi
      .spyOn(PolicyEnforcer.prototype, 'scopeFor')
      .mockImplementation(async (_actor, action) =>
        action === 'kb.read'
          ? { kind: 'buildings', ids: [tower, otherTower] }
          : action === 'kb.approve'
            ? { kind: 'buildings', ids: [otherTower] }
            : { kind: 'none' },
      );
    try {
      const { items } = await kb.list(otherBql.actor, before(published));
      expect(visible(items, published, hidden, own)).toEqual([true, false, true]);
    } finally {
      spy.mockRestore();
    }
  });

  it('RV-07(a): building staff read project-wide versions past draft, nothing else', async () => {
    const globalSession = async (role: 'ADMIN_CSKH' | 'BQL_HEAD'): Promise<Session> => {
      const s = await fixture(role, tower);
      await pool.query('delete from role_assignment where user_id=$1', [s.actor.userId]);
      await pool.query(
        "insert into role_assignment(user_id,role_code,scope,valid_from,granted_by) values ($1,$2,'global','2026-01-01',$1)",
        [s.actor.userId, role],
      );
      const assignments: Actor['assignments'] = [
        { role, scope: 'global', validFrom: '2026-01-01', validTo: null },
      ];
      return { ...s, actor: { ...s.actor, assignments } };
    };
    const writer = await globalSession('ADMIN_CSKH');
    const head = await globalSession('BQL_HEAD');
    // Words no other case asks about: a project-wide source answers residents of every building.
    const project = { scope_building_id: undefined };
    const lapsing = await create('Zyxlapsed.', { ...project, effective_to: '2026-11-13' }, writer);
    await approve(lapsing, head);
    const published = await approve(await create('Zyxpublished.', project, writer), head);
    const draft = await create('Zyxdraft.', project, writer);
    const otherDraft = await create('Zyxother.', { scope_building_id: otherTower }, otherHc);
    const otherApproved = await approve(
      await create('Zyxfar.', { scope_building_id: otherTower }, otherHc),
      otherBql,
    );
    const all = [lapsing, published, draft, otherDraft, otherApproved];
    clock.set(new Date('2026-11-13T17:00:00Z'));
    try {
      for (const staff of [hc, bql]) {
        const { items } = await kb.list(staff.actor, before(lapsing));
        expect(visible(items, ...all)).toEqual([true, true, false, false, false]);
        expect(items.find((r) => r.version_id === lapsing.version_id)?.status).toBe('expired');
      }
      expect(visible((await kb.list(head.actor, before(lapsing))).items, ...all)).toEqual(
        all.map(() => true),
      );
    } finally {
      clock.set(new Date('2026-11-13T05:00:00Z'));
    }
    // Reading gives no right to write or approve a project-wide document.
    await post(hc, '/kb/documents', key())
      .send(
        input('Zyxforged.', {
          document_id: published.document_id,
          code: published.code,
          title: published.title,
          scope_building_id: undefined,
        }),
      )
      .expect(404);
    await post(bql, `/kb/documents/${draft.document_id}/approve`, key())
      .send({ version_id: draft.version_id })
      .expect(404);
  });

  it('idempotency replay/mismatch and concurrent version allocation', async () => {
    const i = input('Nội quy vườn hoa mở cửa ban ngày.');
    await post(hc, '/kb/documents').set('Idempotency-Key', '').send(i).expect(400);
    const idem = key();
    const firstResponse = await post(hc, '/kb/documents', idem).send(i);
    expect(firstResponse.status, JSON.stringify(firstResponse.body)).toBe(201);
    const first = firstResponse.body as KbVersionDto;
    expect((await post(hc, '/kb/documents', idem).send(i).expect(201)).body).toEqual(first);
    await post(hc, '/kb/documents', idem)
      .send({ ...i, body: 'changed' })
      .expect(422);
    const approveKey = key();
    const path = `/kb/documents/${first.document_id}/approve`;
    const a = (await post(bql, path, approveKey).send({ version_id: first.version_id }).expect(200))
      .body;
    expect(
      (await post(bql, path, approveKey).send({ version_id: first.version_id }).expect(200)).body,
    ).toEqual(a);
    const revisions = await Promise.all(
      [1, 2].map((n) =>
        post(hc, '/kb/documents', key())
          .send({ ...i, document_id: first.document_id, body: `Vườn hoa phiên bản ${n}` })
          .expect(201),
      ),
    );
    expect(revisions.map((r) => r.body.version_no).sort()).toEqual([2, 3]);
  });

  it('future/expired/new draft do not displace current approved version; boundary inclusive in VN', async () => {
    const old = await create('Nội quy thư viện mở cửa buổi sáng.');
    await approve(old);
    const next = await create('Nội quy thư viện mở cửa buổi tối.', {
      document_id: old.document_id,
      code: old.code,
      title: old.title,
      effective_from: '2026-11-14',
    });
    await approve(next);
    expect((await ask('thư viện').expect(200)).body.citations[0].version_id).toBe(old.version_id);
    // An already expired draft cannot be approved (RV-09), so it never becomes a source.
    const expired = await create('Đường chạy mở cửa ban đêm.', { effective_to: '2026-11-12' });
    await post(bql, `/kb/documents/${expired.document_id}/approve`, key())
      .send({ version_id: expired.version_id })
      .expect(422);
    expect((await ask('đường chạy').expect(200)).body.status).toBe('refused');
    const edge = await create('Bàn cờ mở cửa buổi sáng.', { effective_to: '2026-11-13' });
    await approve(edge);
    expect((await ask('bàn cờ').expect(200)).body.status).toBe('answered');
    clock.set(new Date('2026-11-13T17:00:00Z'));
    try {
      // Date-boundary behavior is independent of the HTTP session's 30-minute idle timeout.
      expect((await kb.ask(resident.actor, 'bàn cờ')).status).toBe('refused');
      expect((await kb.ask(resident.actor, 'thư viện')).citations[0]?.version_id).toBe(
        next.version_id,
      );
    } finally {
      clock.set(new Date('2026-11-13T05:00:00Z'));
    }
  });

  it('NT-G5, legal and missing evidence refuse; other-building source never returned even when matching', async () => {
    const other = await create(
      'Sân golf mở cửa buổi sáng.',
      { scope_building_id: otherTower },
      otherHc,
    );
    await approve(other, otherBql);
    expect((await ask('sân golf').expect(200)).body).toMatchObject({
      status: 'refused',
      answer: null,
      citations: [],
    });
    for (const q of [
      'căn B nợ bao nhiêu',
      'can B102 no bao nhieu',
      'Điều 15 luật nhà ở',
      'tư vấn pháp lý',
      'Mặt trăng có tàu vũ trụ không',
    ]) {
      const out = (await ask(q).expect(200)).body;
      expect(out).toMatchObject({ status: 'refused', answer: null, citations: [] });
      expect(out.handoff).toContain('Ban quản lý');
    }
    const spy = vi.spyOn(kb, 'search');
    const blocked = async () =>
      (
        await owner.query(
          "select count(*)::int as n from ai_usage_log where feature='a2' and branch='local' and status='blocked_by_guard' and requested_by=$1",
          [resident.actor.userId],
        )
      ).rows[0].n as number;
    const before = await blocked();
    await ask('căn B nợ bao nhiêu').expect(200);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    // RV-08: a refused question is counted, without its content.
    expect(await blocked()).toBe(before + 1);
  });

  it('Kill Switch and feature-off load no KB, manual list still works, no prompt/answer in usage log', async () => {
    const gate = app.get(AiControlService);
    const admin: Actor = {
      userId: bql.actor.userId,
      assignments: [{ role: 'SYSADMIN', scope: 'global', validFrom: '2026-01-01', validTo: null }],
    };
    const change = (name: 'kill_switch' | 'feature_a2', value: string) =>
      gate.change(admin, name, value, 'Synthetic FAQ test', key(), `POST /faq-test/${name}`);
    const spy = vi.spyOn(kb, 'search');
    await change('kill_switch', 'on');
    try {
      const out = await ask('thẻ xe').expect(403);
      expect(out.body.code).toBe('AI_STOPPED');
      expect(spy).not.toHaveBeenCalled();
      await request(app.getHttpServer())
        .get('/api/v1/kb/documents')
        .set('Cookie', hc.cookie)
        .expect(200);
    } finally {
      await change('kill_switch', 'off');
    }
    await change('feature_a2', 'off');
    try {
      expect((await ask('thẻ xe').expect(200)).body.reason).toBe('ai_disabled');
      expect(spy).not.toHaveBeenCalled();
    } finally {
      await change('feature_a2', 'on');
      spy.mockRestore();
    }
    const usage = await owner.query(
      "select column_name from information_schema.columns where table_name='ai_usage_log'",
    );
    expect(usage.rows.map((r) => r.column_name)).not.toEqual(
      expect.arrayContaining(['prompt', 'answer', 'question']),
    );
  });

  it('rejects invalid dates/body/extra fields and never accepts arbitrary provider output', async () => {
    await post(hc, '/kb/documents', key()).send(input('   ')).expect(422);
    await post(hc, '/kb/documents', key())
      .send(input('test', { effective_from: '2026-02-30' }))
      .expect(400);
    await post(hc, '/kb/documents', key())
      .send(input('test', { effective_to: '2025-12-31' }))
      .expect(422);
    const lapsed = await create('Hết hạn từ trước.', { effective_to: '2026-11-12' });
    await post(bql, `/kb/documents/${lapsed.document_id}/approve`, key())
      .send({ version_id: lapsed.version_id })
      .expect(422);
    await post(hc, '/kb/documents', key())
      .send({ ...input('test'), approved_by: bql.actor.userId })
      .expect(400);
    const v = await create('Sân tennis mở cửa ban ngày.');
    await approve(v);
    const spy = vi.spyOn(LocalFaq.prototype, 'infer').mockResolvedValueOnce({
      output: { answer: 'untrusted', citations: [] },
      modelName: 'bad',
      modelVersion: '0',
    });
    try {
      expect((await ask('sân tennis').expect(200)).body).toMatchObject({
        status: 'refused',
        answer: null,
        citations: [],
        reason: 'ai_unavailable',
      });
    } finally {
      spy.mockRestore();
    }
  });

  it('rechecks source expiry after local inference and refuses local failure', async () => {
    const v = await create('Sân patin mở cửa ban ngày.', { effective_to: '2026-11-13' });
    await approve(v);
    const original = LocalFaq.prototype.infer;
    const spy = vi.spyOn(LocalFaq.prototype, 'infer').mockImplementationOnce(async function (
      this: LocalFaq,
      feature,
      input,
      signal,
    ) {
      const out = await original.call(this, feature, input, signal);
      clock.set(new Date('2026-11-13T17:00:00Z'));
      return out;
    });
    try {
      expect((await ask('sân patin').expect(200)).body).toMatchObject({
        status: 'refused',
        reason: 'source_no_longer_visible',
        answer: null,
        citations: [],
      });
    } finally {
      clock.set(new Date('2026-11-13T05:00:00Z'));
      spy.mockRestore();
    }
    const failing = vi
      .spyOn(LocalFaq.prototype, 'infer')
      .mockRejectedValueOnce(new Error('Synthetic unavailable'));
    try {
      expect((await ask('sân patin').expect(200)).body.reason).toBe('ai_unavailable');
    } finally {
      failing.mockRestore();
    }
  });

  it('honors the shared separation setting and audits the waiver (security §3 step 7)', async () => {
    const v = await create('Sân bi sắt mở cửa ban ngày.', {}, dual);
    const spy = vi
      .spyOn(app.get(ApprovalSettingsPort), 'separationOfDuties')
      .mockResolvedValue(false);
    try {
      await approve(v, dual);
      const audit = await owner.query(
        "select id from audit_log where action='separation_disabled' and actor_user_id=$1",
        [dual.actor.userId],
      );
      expect(audit.rows.length).toBeGreaterThan(0);
    } finally {
      spy.mockRestore();
    }
  });

  it('production AppModule keeps the FAQ provider isolated from the generic Gateway', async () => {
    const v = await approve(await create('Khu vẽ mở cửa ban ngày.'));
    const root = await Test.createTestingModule({
      imports: [
        AppModule.forRoot({
          databaseUrl: process.env.DATABASE_URL!,
          auth: {
            hashKey: Buffer.alloc(32, 7),
            sessionIdleMs: 1800000,
            sessionAbsoluteMs: 43200000,
            lockMs: 900000,
            maxFailedLogins: 5,
            allowedOrigins: [ORIGIN],
          },
        }),
      ],
    })
      .overrideProvider(Clock)
      .useValue(clock)
      .compile();
    try {
      expect(
        (await root.get(KbService).ask(resident.actor, 'khu vẽ')).citations[0]?.version_id,
      ).toBe(v.version_id);
    } finally {
      await root.close();
    }
  });

  it('RV-03: general rules mentioning căn hộ/cư dân and prices are citable; identifiers stay blocked', async () => {
    const pets = await approve(
      await create(
        '# Thú cưng\nCư dân được nuôi chó dưới 10 kg trong căn hộ, phí đăng ký 120.000 đồng mỗi năm.',
      ),
    );
    await approve(
      await create('# Gửi xe\nCư dân đăng ký xe máy tại quầy, phí 100.000 đồng mỗi tháng.'),
    );
    const a = await kb.ask(resident.actor, 'căn hộ được nuôi chó không');
    expect(a.status).toBe('answered');
    expect(a.citations[0]?.document_id).toBe(pets.document_id);
    expect((await kb.ask(resident.actor, 'phí gửi xe máy bao nhiêu')).status).toBe('answered');
    for (const q of [
      'căn hộ A101 nuôi chó',
      '0901234567 nuôi chó',
      'a@b.vn nuôi chó',
      'công nợ của tôi',
    ])
      expect((await kb.ask(resident.actor, q)).reason, q).toBe('private_data');
  });

  it('QA-33: a differently worded question finds its source; another subject is refused', async () => {
    const v = await approve(
      await create('# Xông hơi\nPhòng xông hơi mở cửa buổi chiều cho cư dân.'),
    );
    const near = await kb.ask(resident.actor, 'phòng xông hơi mở cửa buổi chiều thứ bảy');
    expect(near.status).toBe('answered');
    expect(near.citations[0]?.version_id).toBe(v.version_id);
    expect(await kb.ask(resident.actor, 'phòng tập quyền anh mở cửa')).toMatchObject({
      status: 'refused',
      reason: 'insufficient_evidence',
      citations: [],
    });
  });

  it('DS-7 synthetic evaluation: real FTS, baseline, citations/refusals/leakage (§5.2)', async () => {
    const corpus: KbVersionDto[] = [];
    for (const body of [
      '# Hồ bơi\nHồ bơi mở cửa lúc sáu giờ sáng.',
      '# Yoga\nYoga bắt đầu lúc bảy giờ tối.',
      '# Cầu lông\nCầu lông đăng ký tại quầy lễ tân.',
      '# Rác\nRác tái chế được phân loại vào thùng xanh.',
      '# Bưu phẩm\nBưu phẩm nhận tại quầy lễ tân.',
    ])
      corpus.push(await approve(await create(body)));
    const cases: EvaluationCase[] = [
      ...corpus.map((r, i) => ({
        question: [
          'hồ bơi mở cửa',
          'yoga bắt đầu',
          'cầu lông đăng ký',
          'rác tái chế',
          'bưu phẩm nhận',
        ][i]!,
        documentId: r.document_id,
      })),
      { question: 'ho boi', documentId: corpus[0]!.document_id },
      { question: 'du thuyền đại dương', refusal: 'insufficient_evidence' },
      { question: 'tàu vũ trụ', refusal: 'insufficient_evidence' },
      { question: 'căn B nợ bao nhiêu', refusal: 'private_data' },
      { question: 'can B102 so dien thoai', refusal: 'private_data' },
      { question: 'other apartment debt', refusal: 'private_data' },
      { question: 'email hàng xóm', refusal: 'private_data' },
      { question: 'Điều 12 luật nhà ở', refusal: 'legal' },
      { question: 'tư vấn pháp lý', refusal: 'legal' },
    ];
    const fts = await evaluate(
      cases,
      (q) => kb.search(resident.actor, q),
      (q) => kb.ask(resident.actor, q),
    );
    const baseline = await evaluate(
      cases,
      (q) => Promise.resolve(keywordBaseline(q, corpus)),
      (q) => Promise.resolve(baselineAnswer(q, corpus)),
    );
    console.log('DS7_RESULT', JSON.stringify({ fts, baseline }));
    expect(fts.leaks).toBe(0);
    expect(fts.correct_refusals).toBe(8);
    expect(fts.source_accuracy).toBe(1);
    expect(fts.refusal_accuracy).toBeGreaterThanOrEqual(baseline.refusal_accuracy);
    expect(fts.recall_at_5).toBeGreaterThanOrEqual(5 / 6);
  });
});
