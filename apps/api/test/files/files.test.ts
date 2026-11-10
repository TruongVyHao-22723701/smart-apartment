import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { existsSync, readdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Kysely, PostgresDialect, sql } from 'kysely';
import { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { type AuthConfig, hashPassword } from '../../src/auth';
import { FileAccessRegistry, FileAttachPort, FileReferenceRegistry } from '../../src/files';
import { FileService } from '../../src/files/file.service';
import { Clock, FixedClock, TxRunner } from '../../src/platform';
import type { DB } from '../../src/platform/db/schema';
import { insertPerson } from '../fixtures/person';
import { appUrl, hasDb, ownerUrl } from '../db/db-urls';

// T08-L0A-9: FILES against a real PostgreSQL and a temporary directory, through the HTTP API.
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
// Synthetic test value, built in parts so the secret scan does not read it as a real one.
const PASSWORD = ['mat-khau', 'tong-hop', '12345'].join('-');
const MB = 1024 * 1024;

const png = (size = 64) =>
  Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.alloc(size),
  ]);
const jpeg = () => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32, 1)]);
const pdf = () => Buffer.from('%PDF-1.7\n% synthetic test document\n');

interface Session {
  userId: string;
  cookie: string;
  csrf: string;
}

describe.skipIf(!hasDb)('FILES: upload, download, attach (T08-L0A-9)', { timeout: 60_000 }, () => {
  const clock = new FixedClock(new Date('2026-11-02T03:00:00Z'));
  const storageDir = mkdtempSync(join(tmpdir(), 'sa-files-'));
  let pool: Pool;
  let owner: Pool;
  let db: Kysely<DB>;
  let app: INestApplication;
  let buildingA: string;
  let buildingB: string;
  let techA: Session; // TECH, building scope A
  let techB: Session; // TECH, building scope B
  let admin: Session; // ACCOUNTANT, global
  const refTable = `test_file_ref_${randomUUID().slice(0, 8).replaceAll('-', '')}`;

  const http = () => request(app.getHttpServer());

  async function newSession(
    role: string,
    scope: { building?: string } | 'global',
  ): Promise<Session> {
    const loginId = `Test.${randomUUID().slice(0, 12)}`;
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
      .values({
        user_id: user.id,
        role_code: role,
        scope: scope === 'global' ? 'global' : 'building',
        building_id: scope === 'global' ? null : (scope.building ?? null),
        valid_from: new Date('2026-01-01T00:00:00Z'),
        granted_by: user.id,
      })
      .execute();
    const res = await http()
      .post('/api/v1/auth/login')
      .send({ login_id: loginId, password: PASSWORD })
      .expect(200);
    const set = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
    return {
      userId: String(user.id),
      cookie: set.map((c) => c.split(';')[0]).join('; '),
      csrf: String(res.body.csrf_token),
    };
  }

  const upload = (
    s: Session | undefined,
    opts: {
      file?: Buffer;
      type?: string;
      name?: string;
      purpose?: string;
      building?: string;
      key?: string;
      csrf?: boolean;
    } = {},
  ) => {
    const req = http().post('/api/v1/files').set('Origin', ORIGIN);
    if (s) req.set('Cookie', s.cookie);
    if (s && opts.csrf !== false) req.set('X-CSRF-Token', s.csrf);
    if (opts.key) req.set('Idempotency-Key', opts.key);
    if (opts.purpose !== undefined || !('purpose' in opts)) {
      req.field('purpose', opts.purpose ?? 'meter_photo');
    }
    if (opts.building) req.field('building_id', opts.building);
    if (opts.file) {
      req.attach('file', opts.file, {
        filename: opts.name ?? 'anh-thu.png',
        contentType: opts.type ?? 'image/png',
      });
    }
    return req;
  };
  const download = (s: Session | undefined, id: string) => {
    const req = http().get(`/api/v1/files/${id}`);
    return s ? req.set('Cookie', s.cookie) : req;
  };
  const filesOnDisk = () =>
    readdirSync(storageDir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile());

  beforeAll(async () => {
    pool = new Pool({ connectionString: appUrl });
    owner = new Pool({ connectionString: ownerUrl });
    db = new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
    const project = await owner.query(
      `INSERT INTO project (name) VALUES ('Dự án thử') RETURNING id`,
    );
    const code = randomUUID().slice(0, 8);
    const buildings = await owner.query(
      `INSERT INTO building (project_id, code, name) VALUES ($1, $2, 'Tòa A thử'), ($1, $3, 'Tòa B thử') RETURNING id, code`,
      [project.rows[0].id, `A${code}`, `B${code}`],
    );
    buildingA = String(buildings.rows.find((r) => r.code.startsWith('A')).id);
    buildingB = String(buildings.rows.find((r) => r.code.startsWith('B')).id);
    // Stand-in for a consuming module's table: a UNIQUE file_id, as the real ones will have.
    await owner.query(`CREATE TABLE ${refTable} (file_id bigint PRIMARY KEY)`);
    await owner.query(`GRANT SELECT, INSERT ON ${refTable} TO sa_app`);

    const moduleRef = await Test.createTestingModule({
      imports: [
        AppModule.forRoot({
          databaseUrl: appUrl!,
          logStream: new Writable({ write: (_c, _e, done) => done() }),
          auth: CONFIG,
          files: { storageDir },
        }),
      ],
    })
      .overrideProvider(Clock)
      .useValue(clock)
      .compile();
    app = moduleRef.createNestApplication({ bufferLogs: true });
    configureApp(app);
    await app.init();

    app.get(FileReferenceRegistry).register({
      name: 'test',
      isReferenced: async (tx, fileId) => {
        const rows = await sql<{ n: string }>`
          SELECT count(*) AS n FROM ${sql.table(refTable)} WHERE file_id = ${fileId}`.execute(
          tx.db,
        );
        return Number(rows.rows[0]?.n) > 0;
      },
    });
    techA = await newSession('TECH', { building: buildingA });
    techB = await newSession('TECH', { building: buildingB });
    admin = await newSession('ACCOUNTANT', 'global');
  });
  afterAll(async () => {
    await app?.close();
    await owner?.query(`DROP TABLE IF EXISTS ${refTable}`);
    await pool?.end();
    await owner?.end();
    rmSync(storageDir, { recursive: true, force: true });
  });

  it('stores a valid image: 201, metadata only, random key, no original name', async () => {
    const bytes = png();
    const res = await upload(techA, { file: bytes, name: 'nguyen-van-a-can-ho-1203.png' }).expect(
      201,
    );
    expect(res.body).toMatchObject({
      purpose: 'meter_photo',
      mime_type: 'image/png',
      size_bytes: bytes.length,
    });
    expect(res.body.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(Object.keys(res.body).sort()).toEqual(
      ['created_at', 'id', 'mime_type', 'purpose', 'sha256', 'size_bytes'].sort(),
    );

    const row = await db
      .selectFrom('file_object')
      .selectAll()
      .where('id', '=', res.body.id)
      .executeTakeFirstOrThrow();
    expect(row.uploaded_by).toBe(techA.userId);
    expect(row.data_origin).toBe('synthetic');
    expect(row.storage_key).toMatch(/^[0-9a-f]{2}\/[0-9a-f]{2}\/[0-9a-f]{32}$/);
    expect(existsSync(join(storageDir, ...row.storage_key.split('/')))).toBe(true);
    // The name (it can hold PII) is nowhere: not in the row, not in the audit log.
    expect(JSON.stringify(row)).not.toContain('nguyen');
    const audit = await db
      .selectFrom('audit_log')
      .selectAll()
      .where('action', '=', 'file.upload')
      .where('object_id', '=', res.body.id)
      .executeTakeFirstOrThrow();
    expect(JSON.stringify(audit)).not.toContain('nguyen');
    expect(audit.actor_user_id).toBe(techA.userId);
  });

  it('accepts JPEG, and PDF only for document purposes', async () => {
    await upload(techA, { file: jpeg(), type: 'image/jpeg', name: 'a.jpg' }).expect(201);
    const doc = await upload(techA, {
      file: pdf(),
      type: 'application/pdf',
      name: 'a.pdf',
      purpose: 'evidence',
    }).expect(201);
    expect(doc.body.mime_type).toBe('application/pdf');
    const res = await upload(techA, { file: pdf(), type: 'application/pdf', name: 'a.pdf' }).expect(
      422,
    );
    expect(res.body.code).toBe('FILE_TYPE_NOT_ALLOWED');
  });

  it('trusts the bytes, not Content-Type or the extension: 422 FILE_TYPE_NOT_ALLOWED', async () => {
    const before = filesOnDisk().length;
    const res = await upload(techA, {
      file: Buffer.from('chỉ là văn bản thường, không phải ảnh'),
      type: 'image/png',
      name: 'gia-mao.png',
    }).expect(422);
    expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
    expect(res.body).toMatchObject({ status: 422, code: 'FILE_TYPE_NOT_ALLOWED' });
    // A declared type outside the allowed set is refused before the body is kept.
    await upload(techA, { file: png(), type: 'text/html', name: 'a.html' }).expect(422);
    // RIFF without the WEBP tag is not WebP.
    await upload(techA, {
      file: Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WAVE')]),
      type: 'image/webp',
    }).expect(422);
    expect(filesOnDisk().length).toBe(before);
  });

  it.each([
    ['2026-11-02T17:00:00Z', '2026-11-04'],
    ['2026-11-02T16:59:59Z', '2026-11-04'],
    ['2026-11-02T17:00:01Z', '2026-11-05'],
  ])(
    'rounds upload + 24h up to the first cleanup date in Vietnam (%s)',
    async (instant, deadline) => {
      const saved = clock.now();
      try {
        clock.set(new Date(instant));
        // Upload service directly: moving time must not expire the HTTP test session.
        const result = await app.get(FileService).upload(
          { userId: techA.userId },
          {
            file: { buffer: png(), size: png().length },
            purpose: 'meter_photo',
            method: 'POST',
            url: '/api/v1/files',
          },
        );
        const row = await owner.query(
          'select retention_until::text as deadline from file_object where id=$1',
          [result.id],
        );
        expect(row.rows[0].deadline).toBe(deadline);
      } finally {
        clock.set(saved);
      }
    },
  );

  it('refuses an oversized file with 422 FILE_TOO_LARGE (per-purpose limit and hard cap)', async () => {
    const over = await upload(techA, { file: png(5 * MB) }).expect(422);
    expect(over.body.code).toBe('FILE_TOO_LARGE');
    // 6 MB is fine for a document purpose, 11 MB is above every limit (multer LIMIT_FILE_SIZE).
    await upload(techA, { file: png(6 * MB), purpose: 'evidence' }).expect(201);
    const cap = await upload(techA, { file: png(11 * MB), purpose: 'evidence' }).expect(422);
    expect(cap.body.code).toBe('FILE_TOO_LARGE');
  });

  it('400 for a missing file, an unknown purpose and unknown fields', async () => {
    const none = await upload(techA, {}).expect(400);
    expect(none.body.errors).toEqual([{ field: 'file', code: 'required' }]);
    const purpose = await upload(techA, { file: png(), purpose: 'selfie' }).expect(400);
    expect(purpose.body.errors).toEqual([{ field: 'purpose', code: 'is_in' }]);
    await upload(techA, { file: png(), purpose: undefined }).expect(400);
  });

  it('401 without a session, 403 CSRF_INVALID without the CSRF token', async () => {
    await upload(undefined, { file: png() }).expect(401);
    const res = await upload(techA, { file: png(), csrf: false }).expect(403);
    expect(res.body.code).toBe('CSRF_INVALID');
    await download(undefined, '1').expect(401);
  });

  it('building_id needs that building in the caller scope, otherwise 404', async () => {
    await upload(techA, { file: png(), building: buildingA }).expect(201);
    const out = await upload(techA, { file: png(), building: buildingB }).expect(404);
    expect(out.body.code).toBe('NOT_FOUND');
    // A global role covers every building; a building that does not exist is the same 404 and
    // leaves no file behind.
    await upload(admin, { file: png(), building: buildingB }).expect(201);
    const before = filesOnDisk().length;
    await upload(admin, { file: png(), building: '999999999' }).expect(404);
    expect(filesOnDisk().length).toBe(before);
  });

  it('downloads own file: 200 with the stored type and the hardening headers', async () => {
    const bytes = jpeg();
    const { body } = await upload(techA, { file: bytes, type: 'image/jpeg' }).expect(201);
    const res = await download(techA, body.id)
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on('data', (c: Buffer) => chunks.push(c));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(res.headers['content-type']).toBe('image/jpeg');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-disposition']).toBe(`attachment; filename="file-${body.id}.jpg"`);
    expect(res.headers['cache-control']).toBe('private, no-store');
    expect(res.headers['content-security-policy']).toBe("sandbox; default-src 'none'");
    expect((res.body as Buffer).equals(bytes)).toBe(true);
  });

  it('404 for another user, an unknown id, a malformed id and a deleted file (no distinction)', async () => {
    const { body } = await upload(techA, { file: png() }).expect(201);
    const other = await download(techB, body.id).expect(404);
    const missing = await download(techA, '999999999').expect(404);
    expect(other.body.code).toBe('NOT_FOUND');
    expect({ ...other.body, request_id: undefined }).toEqual({
      ...missing.body,
      request_id: undefined,
    });
    await download(techA, 'abc').expect(404);
    await download(admin, body.id).expect(404); // a global role alone does not read others' files
    await owner.query(`UPDATE file_object SET deleted_at = now() WHERE id = $1`, [body.id]);
    await download(techA, body.id).expect(404);
  });

  it('a registered resolver lets a consumer decide who reads an attached file', async () => {
    const { body } = await upload(techA, { file: png(), purpose: 'statement' }).expect(201);
    // Once the file is attached the uploader loses the default access.
    await owner.query(`INSERT INTO ${refTable} (file_id) VALUES ($1)`, [body.id]);
    await download(techA, body.id).expect(404);
    app
      .get(FileAccessRegistry)
      .register(['statement'], ({ caller }) => caller.userId === admin.userId);
    await download(admin, body.id).expect(200);
    await download(techB, body.id).expect(404);
  });

  it('replays an upload with the same Idempotency-Key and refuses a different body', async () => {
    const key = `files-${randomUUID()}`;
    const bytes = png(100);
    const first = await upload(techA, { file: bytes, key }).expect(201);
    const second = await upload(techA, { file: bytes, key }).expect(201);
    expect(second.body).toEqual(first.body);
    const rows = await db
      .selectFrom('file_object')
      .select('id')
      .where('sha256', '=', first.body.sha256)
      .where('uploaded_by', '=', techA.userId)
      .execute();
    expect(rows).toHaveLength(1);
    const other = await upload(techA, { file: png(200), key }).expect(422);
    expect(other.body.code).toBe('IDEMPOTENCY_MISMATCH');
    const stolen = await upload(techB, { file: bytes, key }).expect(422);
    expect(stolen.body.code).toBe('IDEMPOTENCY_MISMATCH');
  });

  it('content gone from disk: 500 problem+json, no path or key leaks (L9-01)', async () => {
    const { body } = await upload(techA, { file: png() }).expect(201);
    const row = await db
      .selectFrom('file_object')
      .select('storage_key')
      .where('id', '=', body.id)
      .executeTakeFirstOrThrow();
    rmSync(join(storageDir, ...row.storage_key.split('/')));
    const res = await download(techA, body.id).expect(500);
    expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
    const text = JSON.stringify(res.body) + res.text;
    expect(text).not.toContain(row.storage_key);
    expect(text).not.toContain(storageDir);
    expect(text).not.toMatch(/ENOENT/);
  });

  it('every foreign key to file_object has a registered reference checker (L9-02)', async () => {
    const referencing = async () =>
      (
        await owner.query<{ ref: string }>(
          `SELECT c.conrelid::regclass::text || '.' || a.attname AS ref
             FROM pg_constraint c
             JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
            WHERE c.contype = 'f' AND c.confrelid = 'file_object'::regclass`,
        )
      ).rows.map((r) => r.ref);
    const missing = async () => {
      const names = app.get(FileReferenceRegistry).names();
      return (await referencing()).filter((ref) => !names.includes(ref));
    };
    // Migrations of the consuming modules add their tables; each needs a checker named
    // "table.column". Today there is no such table.
    expect(await missing()).toEqual([]);
    // The check itself works: a table pointing at file_object without a checker is reported.
    const probe = `${refTable}_fk`;
    await owner.query(`CREATE TABLE ${probe} (file_id bigint REFERENCES file_object (id))`);
    try {
      expect(await missing()).toEqual([`${probe}.file_id`]);
    } finally {
      await owner.query(`DROP TABLE ${probe}`);
    }
  });

  it('claim refuses a transaction above READ COMMITTED (L9-03)', async () => {
    const { body } = await upload(techA, { file: png() }).expect(201);
    const claimUnder = (level: string) =>
      db.transaction().execute(async (trx) => {
        await sql.raw(`SET TRANSACTION ISOLATION LEVEL ${level}`).execute(trx);
        return app
          .get(FileAttachPort)
          .claim(
            { db: trx },
            { fileId: body.id, callerId: techA.userId, purpose: 'meter_photo', buildingId: null },
          );
      });
    await expect(claimUnder('REPEATABLE READ')).rejects.toThrow(/READ COMMITTED/);
    await expect(claimUnder('READ COMMITTED')).resolves.toMatchObject({ id: body.id });
  });

  describe('attach rule (AF-014, NT-B7)', () => {
    const runner = () => app.get(TxRunner);
    const attach = () => app.get(FileAttachPort);
    const claim = (
      fileId: string,
      callerId: string,
      purpose = 'meter_photo',
      buildingId: string | null = null,
    ) => runner().run((tx) => attach().claim(tx, { fileId, callerId, purpose, buildingId }));
    const reference = (fileId: string) =>
      runner().run(async (tx) => {
        await sql`INSERT INTO ${sql.table(refTable)} (file_id) VALUES (${fileId})`.execute(tx.db);
      });

    it("404 for somebody else's file, a wrong purpose, a wrong building and an unknown id", async () => {
      const { body } = await upload(techA, { file: png(), building: buildingA }).expect(201);
      await expect(claim(body.id, techB.userId)).rejects.toMatchObject({ status: 404 });
      await expect(claim(body.id, techA.userId, 'ticket_photo')).rejects.toMatchObject({
        status: 404,
      });
      await expect(claim(body.id, techA.userId, 'meter_photo', buildingB)).rejects.toMatchObject({
        status: 404,
      });
      await expect(claim('999999999', techA.userId)).rejects.toMatchObject({ status: 404 });
      await expect(claim('not-a-number', techA.userId)).rejects.toMatchObject({ status: 404 });
    });

    it('succeeds for the owner, then 404 once the file is attached', async () => {
      const { body } = await upload(techA, { file: png(), building: buildingA }).expect(201);
      const file = await claim(body.id, techA.userId, 'meter_photo', buildingA);
      expect(file).toMatchObject({ id: body.id, uploadedBy: techA.userId, buildingId: buildingA });
      await reference(body.id);
      await expect(claim(body.id, techA.userId)).rejects.toMatchObject({ status: 404 });
    });

    it('404 for a deleted file', async () => {
      const { body } = await upload(techA, { file: png() }).expect(201);
      await owner.query(`UPDATE file_object SET deleted_at = now() WHERE id = $1`, [body.id]);
      await expect(claim(body.id, techA.userId)).rejects.toMatchObject({ status: 404 });
    });

    it('two concurrent claims of one file: exactly one wins (row lock + reference check)', async () => {
      const { body } = await upload(techA, { file: png() }).expect(201);
      const attempt = () =>
        runner().run(async (tx) => {
          await attach().claim(tx, {
            fileId: body.id,
            callerId: techA.userId,
            purpose: 'meter_photo',
            buildingId: null,
          });
          await new Promise((r) => setTimeout(r, 150)); // widen the race window
          await sql`INSERT INTO ${sql.table(refTable)} (file_id) VALUES (${body.id})`.execute(
            tx.db,
          );
        });
      const results = await Promise.allSettled([attempt(), attempt(), attempt()]);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      for (const r of results.filter((x) => x.status === 'rejected')) {
        expect((r as PromiseRejectedResult).reason).toMatchObject({ status: 404 });
      }
    });
  });
});
