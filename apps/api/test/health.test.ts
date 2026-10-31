import 'reflect-metadata';
import { Writable } from 'node:stream';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';

async function startApp(databaseUrl: string, logLines?: string[]): Promise<INestApplication> {
  const logStream = logLines
    ? new Writable({
        write(chunk, _enc, done) {
          logLines.push(...String(chunk).trim().split('\n'));
          done();
        },
      })
    : undefined;
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule.forRoot({ databaseUrl, logStream })],
  }).compile();
  const app = moduleRef.createNestApplication({ bufferLogs: true });
  configureApp(app);
  await app.init();
  return app;
}

// Port 1 refuses connections, so the pool fails fast: this stands for "DB stopped".
const UNREACHABLE_DB = 'postgres://nobody:nothing@127.0.0.1:1/none';

describe('probes without a database', () => {
  const logLines: string[] = [];
  let app: INestApplication;
  beforeAll(async () => {
    app = await startApp(UNREACHABLE_DB, logLines);
  });
  afterAll(async () => {
    await app.close();
  });

  it('GET /api/v1/health is 200 even when the DB is down', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    expect(res.body).toEqual({ status: 'ok' });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('GET /api/v1/ready is 503 when the DB is down', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/ready').expect(503);
    // Problem format (api-contract §3); nothing about the DB failure is exposed.
    expect(res.body).toMatchObject({ status: 503, code: 'INTERNAL' });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('does not cache unknown API routes or rejected writes', async () => {
    for (const method of ['get', 'post'] as const) {
      const response = await request(app.getHttpServer())
        [method]('/api/v1/nonexistent')
        .expect(404);
      expect(response.headers['cache-control']).toBe('no-store');
    }
  });

  it('logs the request id but no headers, query string or secrets', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/health?phone=0900000000')
      .set('Cookie', '__Host-sid=session-secret-value')
      .set('Authorization', 'Bearer token-secret-value')
      .expect(200);
    const requestId = String(res.headers['x-request-id']);
    expect(requestId).toMatch(/^[0-9a-f-]{36}$/);

    const line = logLines.find((l) => l.includes(requestId));
    expect(line).toBeDefined();
    const entry = JSON.parse(line!);
    expect(entry.req).toEqual({ id: requestId, method: 'GET' });
    expect(entry.route).toBe('/api/v1/health');
    for (const secret of ['session-secret-value', 'token-secret-value', '0900000000', 'cookie']) {
      expect(line!.toLowerCase()).not.toContain(secret);
    }
  });

  it('never logs a client-supplied path, even for an unknown route (RV-01)', async () => {
    const marker = 'synthetic-path-marker-ntlog';
    const res = await request(app.getHttpServer()).get(`/api/v1/nonexistent/${marker}`).expect(404);
    const requestId = String(res.headers['x-request-id']);

    const line = logLines.find((l) => l.includes(requestId));
    expect(line).toBeDefined();
    // A server-side template (Nest's not-found catch-all), never the client's path.
    expect(JSON.parse(line!).route).toEqual(expect.any(String));
    expect(logLines.join('\n')).not.toContain(marker);
  });
});

const databaseUrl = process.env.DATABASE_URL;
// Only a local run without a database may skip the DB-backed tests; CI must run them.
if (process.env.CI && !databaseUrl) throw new Error('DATABASE_URL must be set in CI');

describe.skipIf(!databaseUrl)('probes with PostgreSQL (needs DATABASE_URL)', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await startApp(databaseUrl!);
  });
  afterAll(async () => {
    await app.close();
  });

  it('GET /api/v1/ready is 200 when the DB answers', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/ready').expect(200);
    expect(res.body).toEqual({ status: 'ready' });
  });
});
