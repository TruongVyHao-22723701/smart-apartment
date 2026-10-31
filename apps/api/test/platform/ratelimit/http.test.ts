import 'reflect-metadata';
import {
  type CanActivate,
  Controller,
  type ExecutionContext,
  Get,
  Global,
  type INestApplication,
  Module,
  NotFoundException,
  Post,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { LoggerModule } from 'nestjs-pino';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { configureApp } from '../../../src/app.setup';
import { Clock, FixedClock, RateLimit } from '../../../src/platform';
import {
  RATE_LIMIT_CONFIG,
  type RateLimitConfig,
  rateLimitConfigFromEnv,
} from '../../../src/platform/ratelimit/rate-limit.config';
import { RateLimitModule } from '../../../src/platform/ratelimit/rate-limit.module';
import type { RlRequest } from '../../../src/platform/ratelimit/rate-limit.service';

// T08-L0B-3: rate limiting through HTTP, with a fake auth guard (no database) and a fake Clock.
const LIMITS: RateLimitConfig = {
  ...rateLimitConfigFromEnv({}),
  loginIp: { limit: 3, windowMs: 60_000 },
  loginAccount: { limit: 2, windowMs: 60_000 },
  qrScan: { limit: 3, windowMs: 60_000 },
  write: { limit: 2, windowMs: 60_000 },
  read: { limit: 4, windowMs: 60_000 },
};
const clock = new FixedClock(new Date('2026-11-02T03:00:00Z'));
const COOKIE = '__Host-sa_sid=token';

type TestRequest = RlRequest & { headers: Record<string, string> };

/** Stands in for AuthGuard (an APP_GUARD): counts calls, sets the session from a header. */
const authCalls = { count: 0 };
class FakeAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<TestRequest>();
    authCalls.count++;
    const user = req.headers['x-user'];
    if (user) req.session = { userId: user };
    else if (req.cookies?.['__Host-sa_sid']) throw new UnauthorizedException();
    return true;
  }
}

const loginCalls = { count: 0 };

@Controller()
class ProbeController {
  // Route discovery must not run getters (the NT-A harness has one that needs DI state).
  get trap(): never {
    throw new Error('getter must not run during route discovery');
  }

  @Get('health')
  health() {
    return { status: 'ok' };
  }

  @Get('ready')
  ready() {
    return { status: 'ready' };
  }

  @Get('probe/read')
  read() {
    return { ok: true };
  }

  @Post('probe/write')
  write() {
    return { ok: true };
  }

  @Get('probe/ip')
  ip(@Req() req: RlRequest) {
    return { ip: req.ip };
  }

  @Post('auth/login')
  @RateLimit('login')
  login() {
    loginCalls.count++;
    throw new UnauthorizedException();
  }

  // NT-H5 stand-in: every unknown code answers the same 404 until the limit, then 429.
  @Get('qr/:gate/:code')
  @RateLimit('qr_scan', (req) => (req as unknown as { params: { gate: string } }).params.gate)
  scan() {
    throw new NotFoundException();
  }
}

@Global()
@Module({
  providers: [
    { provide: Clock, useValue: clock },
    { provide: RATE_LIMIT_CONFIG, useValue: LIMITS },
  ],
  exports: [Clock],
})
class TestClockModule {}

describe('rate limiting over HTTP (T08-L0B-3)', () => {
  let app: INestApplication;

  async function start(
    env: NodeJS.ProcessEnv = {},
    limits: RateLimitConfig = LIMITS,
  ): Promise<void> {
    const moduleRef = await Test.createTestingModule({
      imports: [
        LoggerModule.forRoot({ pinoHttp: { level: 'silent' } }),
        TestClockModule,
        RateLimitModule,
      ],
      controllers: [ProbeController],
      providers: [{ provide: APP_GUARD, useClass: FakeAuthGuard }],
    })
      .overrideProvider(RATE_LIMIT_CONFIG)
      .useValue(limits)
      .compile();
    app = moduleRef.createNestApplication({ bufferLogs: true });
    configureApp(app, env);
    await app.init();
  }

  beforeEach(() => {
    clock.set(new Date('2026-11-02T03:00:00Z'));
    authCalls.count = 0;
    loginCalls.count = 0;
  });
  afterEach(async () => {
    await app.close();
  });

  const login = (id: string, ip?: string) => {
    const r = request(app.getHttpServer()).post('/api/v1/auth/login');
    if (ip) r.set('X-Forwarded-For', ip);
    return r.send({ login_id: id, password: 'x' });
  };

  it('login: 429 per IP with Retry-After, before any guard or handler runs', async () => {
    await start();
    for (let i = 0; i < 3; i++) expect((await login(`user${i}`)).status).toBe(401);
    const denied = await login('user9');
    expect(denied.status).toBe(429);
    expect(denied.headers['content-type']).toContain('application/problem+json');
    expect(denied.body.code).toBe('RATE_LIMITED');
    expect(denied.headers['retry-after']).toBe('60');
    // Order proof: the 4th request never reached the auth APP_GUARD or the handler.
    expect(authCalls.count).toBe(3);
    expect(loginCalls.count).toBe(3);
  });

  it('login: 429 per normalized account, same answer as the IP case', async () => {
    await start({ TRUST_PROXY: '1' });
    expect((await login('Alice', '10.0.0.1')).status).toBe(401);
    expect((await login(' alice ', '10.0.0.2')).status).toBe(401);
    const byAccount = await login('ALICE', '10.0.0.3');
    expect(byAccount.status).toBe(429);
    expect(byAccount.headers['retry-after']).toBe('60');
    expect((await login('bob', '10.0.0.4')).status).toBe(401); // another account, another IP
    // Over the IP limit: the same body, so the client cannot tell which key tripped.
    for (let i = 0; i < 3; i++) await login(`u${i}`, '10.0.0.9');
    const byIp = await login('fresh', '10.0.0.9');
    expect(byIp.status).toBe(429);
    expect({ ...byIp.body, request_id: undefined }).toEqual({
      ...byAccount.body,
      request_id: undefined,
    });
  });

  it('login: the window slides and Retry-After shrinks', async () => {
    await start();
    for (let i = 0; i < 3; i++) await login(`u${i}`);
    clock.advance(10_500);
    const denied = await login('x');
    expect(denied.status).toBe(429);
    expect(denied.headers['retry-after']).toBe('50'); // ceil(49.5 s)
    clock.advance(50_000);
    expect((await login('x')).status).toBe(401);
  });

  it('per-user write and read limits (user from the session, not the IP)', async () => {
    await start();
    const write = (user: string) =>
      request(app.getHttpServer())
        .post('/api/v1/probe/write')
        .set('Cookie', COOKIE)
        .set('X-User', user);
    expect((await write('u1')).status).toBe(201);
    expect((await write('u1')).status).toBe(201);
    const denied = await write('u1');
    expect(denied.status).toBe(429);
    expect(denied.headers['retry-after']).toBe('60');
    expect((await write('u2')).status).toBe(201); // same IP, other user
    // Reads have their own counter.
    const read = () =>
      request(app.getHttpServer())
        .get('/api/v1/probe/read')
        .set('Cookie', COOKIE)
        .set('X-User', 'u1');
    for (let i = 0; i < 4; i++) expect((await read()).status).toBe(200);
    expect((await read()).status).toBe(429);
  });

  it('a request the auth guard rejects is not counted per user', async () => {
    await start();
    for (let i = 0; i < 6; i++) {
      const res = await request(app.getHttpServer())
        .get('/api/v1/probe/read')
        .set('Cookie', COOKIE);
      expect(res.status).toBe(401);
    }
  });

  it('forged session cookies are still limited per IP before the auth guard', async () => {
    await start({}, { ...LIMITS, cookieIp: { limit: 5, windowMs: 60_000 } });
    const forged = (i: number) =>
      request(app.getHttpServer()).get('/api/v1/probe/read').set('Cookie', `__Host-sa_sid=bad${i}`);
    for (let i = 0; i < 5; i++) expect((await forged(i)).status).toBe(401);
    const denied = await forged(9);
    expect(denied.status).toBe(429);
    expect(authCalls.count).toBe(5);
  });

  it('login: a differently cased path is still counted as login', async () => {
    await start();
    const odd = (id: string) =>
      request(app.getHttpServer()).post('/API/v1/Auth/LOGIN').send({ login_id: id, password: 'x' });
    expect((await odd('carol')).status).toBe(401);
    expect((await odd('carol')).status).toBe(401);
    expect((await odd('carol')).status).toBe(429); // per-account limit (2) applied
  });

  it('anonymous requests are limited per IP before authentication', async () => {
    await start();
    for (let i = 0; i < 4; i++) {
      expect((await request(app.getHttpServer()).get('/api/v1/probe/read')).status).toBe(200);
    }
    const denied = await request(app.getHttpServer()).get('/api/v1/probe/read');
    expect(denied.status).toBe(429);
    expect(authCalls.count).toBe(4);
  });

  it('health and ready are never limited', async () => {
    await start();
    for (let i = 0; i < 10; i++) {
      expect((await request(app.getHttpServer()).get('/api/v1/health')).status).toBe(200);
      expect((await request(app.getHttpServer()).get('/api/v1/ready?x=1')).status).toBe(200);
    }
  });

  it('NT-H5: unknown QR codes answer the same 404 until the limit, then 429', async () => {
    await start();
    const scan = (gate: string, code: string) =>
      request(app.getHttpServer())
        .get(`/api/v1/qr/${gate}/${code}`)
        .set('Cookie', COOKIE)
        .set('X-User', 'guard1');
    const bodies = new Set<string>();
    for (const code of ['aaa', 'bbb', 'ccc']) {
      const res = await scan('G1', code);
      expect(res.status).toBe(404);
      bodies.add(JSON.stringify({ ...res.body, request_id: undefined }));
    }
    expect(bodies.size).toBe(1);
    expect((await scan('G1', 'ddd')).status).toBe(429);
    expect((await scan('G2', 'aaa')).status).toBe(404); // other gate, own counter
  });

  describe('client IP and TRUST_PROXY', () => {
    const ipOf = async (forwarded?: string): Promise<string> => {
      const r = request(app.getHttpServer()).get('/api/v1/probe/ip');
      if (forwarded) r.set('X-Forwarded-For', forwarded);
      return (await r).body.ip;
    };

    it('off: X-Forwarded-For is ignored (socket address)', async () => {
      await start({});
      expect(await ipOf('203.0.113.7')).toMatch(/127\.0\.0\.1|::1/);
    });

    it('on: the forwarded client IP is used', async () => {
      await start({ TRUST_PROXY: 'loopback, uniquelocal' });
      expect(await ipOf('203.0.113.7')).toBe('203.0.113.7');
      expect(await ipOf()).toMatch(/127\.0\.0\.1|::1/);
    });

    it('a spoofed header cannot dodge the IP limit when trust is off', async () => {
      await start({});
      for (let i = 0; i < 3; i++) await login(`u${i}`, `198.51.100.${i}`);
      expect((await login('z', '198.51.100.99')).status).toBe(429);
    });
  });
});
