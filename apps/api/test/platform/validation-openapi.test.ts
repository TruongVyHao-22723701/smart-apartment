import 'reflect-metadata';
import { Writable } from 'node:stream';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { buildOpenApiDocument } from '../../src/openapi/build-document';

// Validation fails before any service call, so no database is needed (the pool is lazy).
describe('validation errors and OpenAPI (T08-L0A-8)', () => {
  let app: INestApplication;
  const login = (body: unknown) =>
    request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send(body as object);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        AppModule.forRoot({
          databaseUrl: 'postgres://nobody:unused@127.0.0.1:1/none',
          logStream: new Writable({ write: (_c, _e, done) => done() }),
          auth: {
            sessionIdleMs: 1,
            sessionAbsoluteMs: 1,
            maxFailedLogins: 1,
            lockMs: 1,
            hashKey: Buffer.alloc(32, 7),
            allowedOrigins: [],
          },
        }),
      ],
    }).compile();
    app = moduleRef.createNestApplication({ bufferLogs: true });
    configureApp(app);
    await app.init();
  });
  afterAll(() => app.close());

  it('answers an unknown field with 400 problem+json and a field-level errors[]', async () => {
    const res = await login({ login_id: 'a', password: 'b', is_admin: true }).expect(400);
    expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
    expect(res.body).toMatchObject({
      status: 400,
      code: 'BAD_REQUEST',
      type: 'https://smart-apartment.local/errors/bad-request',
      errors: [{ field: 'is_admin', code: 'not_allowed' }],
    });
  });

  it('answers a wrong type with the field and constraint code, never the value', async () => {
    const res = await login({ login_id: 12345, password: 'b' }).expect(400);
    expect(res.body.errors).toEqual([{ field: 'login_id', code: 'is_string' }]);
    expect(JSON.stringify(res.body)).not.toContain('12345');
  });

  it('lists every missing field, and an empty body is not a 500', async () => {
    const res = await login({}).expect(400);
    const fields = res.body.errors.map((e: { field: string }) => e.field).sort();
    expect(fields).toEqual(['login_id', 'password']);
    expect(res.body.errors).toContainEqual({ field: 'password', code: 'required' });
    await request(app.getHttpServer()).post('/api/v1/auth/login').expect(400);
  });

  it('rejects an over-long value and a non-object body with 400', async () => {
    const long = await login({ login_id: 'x'.repeat(101), password: 'b' }).expect(400);
    expect(long.body.errors).toEqual([{ field: 'login_id', code: 'max_length' }]);
    await login([1, 2]).expect(400);
  });

  it('caps the number and length of reported unknown fields', async () => {
    const body: Record<string, unknown> = { login_id: 'a', password: 'b' };
    for (let i = 0; i < 50; i += 1) body[`${'k'.repeat(100)}${i}`] = 1;
    const res = await login(body).expect(400);
    expect(res.body.errors).toHaveLength(20);
    for (const e of res.body.errors) expect(e.field.length).toBeLessThanOrEqual(64);
  });

  it('keeps malformed JSON at 400 BAD_REQUEST (api-contract §3)', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"login_id": ')
      .expect(400);
    expect(res.body).toMatchObject({ status: 400, code: 'BAD_REQUEST' });
  });

  it('generates OpenAPI with the auth paths, request DTO and problem schema', async () => {
    const doc = await buildOpenApiDocument();
    expect(Object.keys(doc.paths)).toEqual(
      expect.arrayContaining(['/auth/login', '/auth/logout', '/auth/me']),
    );
    expect(doc.servers).toEqual([{ url: '/api/v1' }]);
    const schemas = doc.components?.schemas ?? {};
    expect(schemas).toHaveProperty('LoginDto');
    expect(schemas).toHaveProperty('ProblemDto');
    const responses = (doc.paths['/auth/login']?.post?.responses ?? {}) as Record<string, unknown>;
    expect(Object.keys(responses)).toEqual(expect.arrayContaining(['200', '400', '401', '429']));
  });
});
