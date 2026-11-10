import 'reflect-metadata';
import { Writable } from 'node:stream';
import { BadRequestException, Controller, Get, Param, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module';
import { Public } from '../../src/auth';
import { configureApp } from '../../src/app.setup';
import { AppError } from '../../src/platform/errors/app-error';

// A secret-looking value that must never reach the client.
const LEAK = 'SELECT * FROM person WHERE phone = 0900000099';

@Public()
@Controller('test-errors')
class ErrorsController {
  @Get('sqlstate/:code')
  sqlstate(@Param('code') code: string): never {
    throw Object.assign(new Error(LEAK), { code, detail: LEAK, table: 'person' });
  }
  @Get('business')
  business(): never {
    throw new AppError(
      422,
      'READING_DECREASE',
      'Chỉ số mới nhỏ hơn chỉ số kỳ trước',
      'Chỉ số 110 nhỏ hơn kỳ trước 120.',
      [{ field: 'value_m3_x1000', code: 'min_value' }],
    );
  }

  @Get('crash')
  crash(): never {
    throw new Error(LEAK);
  }

  @Get('validation')
  validation(): never {
    throw new BadRequestException(LEAK);
  }

  @Get('app-500')
  app500(): never {
    throw new AppError(500, 'INTERNAL', LEAK, LEAK, [{ field: LEAK, code: LEAK }]);
  }

  @Get('app-503')
  app503(): never {
    throw new AppError(503, 'DB_DOWN', LEAK, LEAK);
  }
}

describe('errors as application/problem+json (api-contract §3)', () => {
  const logLines: string[] = [];
  let app: INestApplication;

  beforeAll(async () => {
    const logStream = new Writable({
      write(chunk, _enc, done) {
        logLines.push(...String(chunk).trim().split('\n'));
        done();
      },
    });
    const moduleRef = await Test.createTestingModule({
      imports: [
        AppModule.forRoot({ databaseUrl: 'postgres://nobody:nothing@127.0.0.1:1/none', logStream }),
      ],
      controllers: [ErrorsController],
    }).compile();
    app = moduleRef.createNestApplication({ bufferLogs: true });
    configureApp(app);
    await app.init();
  });
  afterAll(async () => {
    await app.close();
  });

  it('a business error keeps its code, detail and field errors, plus the request id', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/test-errors/business').expect(422);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(res.body).toEqual({
      type: 'https://smart-apartment.local/errors/reading-decrease',
      title: 'Chỉ số mới nhỏ hơn chỉ số kỳ trước',
      status: 422,
      code: 'READING_DECREASE',
      detail: 'Chỉ số 110 nhỏ hơn kỳ trước 120.',
      request_id: res.headers['x-request-id'],
      errors: [{ field: 'value_m3_x1000', code: 'min_value' }],
    });
  });

  it('an unexpected error is a bare 500 INTERNAL; the cause stays out of response and log', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/test-errors/crash').expect(500);
    expect(res.body).toEqual({
      type: 'https://smart-apartment.local/errors/internal',
      title: 'Lỗi hệ thống',
      status: 500,
      code: 'INTERNAL',
      request_id: res.headers['x-request-id'],
    });
    expect(logLines.some((l) => l.includes('unhandled error'))).toBe(true);
    expect(logLines.filter((l) => l.includes('0900000099'))).toEqual([]);
  });

  it('a 5xx AppError keeps its status but not its title, detail or errors (L0-RV-01)', async () => {
    const server = app.getHttpServer();
    const r500 = await request(server).get('/api/v1/test-errors/app-500').expect(500);
    expect(r500.body).toEqual({
      type: 'https://smart-apartment.local/errors/internal',
      title: 'Lỗi hệ thống',
      status: 500,
      code: 'INTERNAL',
      request_id: r500.headers['x-request-id'],
    });
    const r503 = await request(server).get('/api/v1/test-errors/app-503').expect(503);
    expect(r503.body).toMatchObject({ status: 503, code: 'INTERNAL' });
    for (const body of [r500.body, r503.body]) {
      expect(JSON.stringify(body)).not.toContain('0900000099');
    }
    expect(logLines.filter((l) => l.includes('0900000099'))).toEqual([]);
  });

  it('framework HTTP errors map to the default code without echoing their message', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/test-errors/validation')
      .expect(400);
    expect(res.body).toMatchObject({ status: 400, code: 'BAD_REQUEST' });
    expect(JSON.stringify(res.body)).not.toContain('0900000099');
  });

  it('an unknown route is a 404 NOT_FOUND problem', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/no-such-route').expect(404);
    expect(res.body).toMatchObject({ status: 404, code: 'NOT_FOUND' });
  });

  it.each([
    ['55P03', 409, 'DB_BUSY'],
    ['40P01', 409, 'DB_BUSY'],
    ['40001', 409, 'DB_BUSY'],
    ['57014', 503, 'DB_TIMEOUT'],
  ])('maps SQLSTATE %s to a sanitized retryable problem', async (state, status, code) => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/test-errors/sqlstate/${state}`)
      .expect(Number(status));
    expect(res.body).toMatchObject({ status, code, request_id: res.headers['x-request-id'] });
    expect(res.headers['retry-after']).toBe('1');
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(JSON.stringify(res.body)).not.toContain(LEAK);
    expect(res.body.detail).toBeUndefined();
    expect(logLines.filter((line) => line.includes('0900000099'))).toEqual([]);
  });

  it('does not classify arbitrary driver errors as retryable', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/test-errors/sqlstate/23505')
      .expect(500);
    expect(res.body.code).toBe('INTERNAL');
    expect(res.headers['retry-after']).toBeUndefined();
  });
});
