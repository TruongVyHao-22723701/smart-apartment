import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { type AuthConfig, AuthService } from '../../src/auth';
import { Clock, FixedClock } from '../../src/platform';
import {
  RATE_LIMIT_CONFIG,
  rateLimitConfigFromEnv,
} from '../../src/platform/ratelimit/rate-limit.config';
import { appUrl, hasDb } from '../db/db-urls';

// T08-L0B-3 with the real AuthModule: the login limit answers 429 before the password is verified.
const MINUTE = 60_000;
const CONFIG: AuthConfig = {
  sessionIdleMs: 30 * MINUTE,
  sessionAbsoluteMs: 12 * 60 * MINUTE,
  maxFailedLogins: 5,
  lockMs: 15 * MINUTE,
  hashKey: Buffer.alloc(32, 7),
  allowedOrigins: ['http://localhost:5173'],
};

describe.skipIf(!hasDb)('login rate limit with the real auth module', { timeout: 60_000 }, () => {
  const clock = new FixedClock(new Date('2026-11-02T03:00:00Z'));
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule.forRoot({ databaseUrl: appUrl!, auth: CONFIG })],
    })
      .overrideProvider(Clock)
      .useValue(clock)
      .overrideProvider(RATE_LIMIT_CONFIG)
      .useValue(
        rateLimitConfigFromEnv({
          RATE_LIMIT_LOGIN_IP_MAX: '3',
          RATE_LIMIT_LOGIN_ACCOUNT_MAX: '2',
        }),
      )
      .compile();
    app = moduleRef.createNestApplication({ bufferLogs: true });
    configureApp(app, { TRUST_PROXY: '1' });
    await app.init();
  });
  afterAll(async () => {
    await app.close();
  });

  const login = (id: string, ip: string) =>
    request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .set('X-Forwarded-For', ip)
      .send({ login_id: id, password: 'sai-mk' });

  it('IP and account limits give 429 + Retry-After and skip the password check', async () => {
    const verify = vi.spyOn(AuthService.prototype, 'login');
    for (let i = 0; i < 3; i++) expect((await login(`ghost.ip${i}`, '10.1.1.1')).status).toBe(401);
    expect(verify).toHaveBeenCalledTimes(3);
    const byIp = await login('ghost.ip9', '10.1.1.1');
    expect(byIp.status).toBe(429);
    expect(byIp.body.code).toBe('RATE_LIMITED');
    expect(byIp.headers['retry-after']).toBe('300');
    expect(byIp.headers['content-type']).toContain('application/problem+json');
    expect(verify).toHaveBeenCalledTimes(3);

    expect((await login('Ghost.Acct', '10.1.1.2')).status).toBe(401);
    expect((await login('ghost.acct ', '10.1.1.3')).status).toBe(401);
    const byAccount = await login('GHOST.ACCT', '10.1.1.4');
    expect(byAccount.status).toBe(429);
    expect(verify).toHaveBeenCalledTimes(5);
    verify.mockRestore();
  });
});
