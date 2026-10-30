import 'reflect-metadata';
import { Writable } from 'node:stream';
import type { INestApplication } from '@nestjs/common';
import { DiscoveryModule, DiscoveryService } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../../apps/api/src/app.module';
import { type AuthConfig } from '../../../apps/api/src/auth';
import { PUBLIC_KEY } from '../../../apps/api/src/auth/auth.guard';
import { ACTIONS } from '../../../apps/api/src/auth/policy';
import { ACTION_KEY, SESSION_ONLY } from '../../../apps/api/src/platform';

// L6-08: every route of the real AppModule declares exactly one access rule, and the rule is valid.
// The guard denies an undeclared route at run time; this test catches the mistake at build time
// (a typo in an action name, a class-level @Public hiding a handler that needs a role).
const appUrl = process.env.DATABASE_URL;
const hasDb = Boolean(appUrl && process.env.OWNER_DATABASE_URL);

const CONFIG: AuthConfig = {
  sessionIdleMs: 60_000,
  sessionAbsoluteMs: 600_000,
  maxFailedLogins: 5,
  lockMs: 60_000,
  hashKey: Buffer.alloc(32, 7),
  allowedOrigins: ['http://localhost:5173'],
};

type Handler = (...args: unknown[]) => unknown;

describe.skipIf(!hasDb)('route access declarations (L6-08)', () => {
  let app: INestApplication;
  const problems: string[] = [];
  let routes = 0;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        DiscoveryModule,
        AppModule.forRoot({
          databaseUrl: appUrl!,
          logStream: new Writable({ write: (_c, _e, done) => done() }),
          auth: CONFIG,
        }),
      ],
    }).compile();
    app = moduleRef.createNestApplication({ bufferLogs: true });
    await app.init();

    for (const wrapper of app.get(DiscoveryService).getControllers()) {
      const type = wrapper.metatype;
      if (!type) continue;
      const classPublic = Reflect.getMetadata(PUBLIC_KEY, type) === true;
      const classAction: unknown = Reflect.getMetadata(ACTION_KEY, type);
      for (const name of Object.getOwnPropertyNames(type.prototype)) {
        const handler = type.prototype[name] as Handler;
        if (name === 'constructor' || typeof handler !== 'function') continue;
        if (Reflect.getMetadata('path', handler) === undefined) continue; // not a route
        routes++;
        const where = `${type.name}.${name}`;
        const handlerPublic = Reflect.getMetadata(PUBLIC_KEY, handler) === true;
        const handlerAction: unknown = Reflect.getMetadata(ACTION_KEY, handler);
        const isPublic = classPublic || handlerPublic;
        const action = handlerAction ?? classAction;

        const declared = [isPublic, action !== undefined].filter(Boolean).length;
        if (declared !== 1) problems.push(`${where}: ${declared} access rules, expected exactly 1`);
        if (classPublic && handlerAction !== undefined) {
          problems.push(`${where}: class-level @Public hides the handler action`);
        }
        if (action !== undefined && action !== SESSION_ONLY) {
          if (typeof action !== 'string' || !Object.hasOwn(ACTIONS, action)) {
            problems.push(`${where}: action ${String(action)} is not in the catalogue`);
          }
        }
      }
    }
  });
  afterAll(async () => {
    await app?.close();
  });

  it('finds the routes and every one has exactly one valid declaration', () => {
    expect(routes).toBeGreaterThanOrEqual(5); // auth x3, health x2, jobs
    expect(problems).toEqual([]);
  });
});
