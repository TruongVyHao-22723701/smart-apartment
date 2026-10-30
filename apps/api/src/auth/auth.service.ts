import { createHmac } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { AppError, AuditService, Clock, type TxContext, TxRunner } from '../platform';
import { AUTH_CONFIG, type AuthConfig } from './auth.config';
import { hashPassword, needsRehash, normalizeText, verifyPassword } from './password';
import { type NewSession, type SessionInfo, SessionService, sha256 } from './session.service';

export interface LoginInput {
  loginId: string;
  password: string;
  ip?: string;
  userAgent?: string;
  requestId?: string;
  /** Session cookie the browser already sent, revoked when the new login succeeds. */
  previousToken?: string;
}

export interface LoginResult extends NewSession {
  user: { id: string; login_id: string };
}

export interface Me {
  id: string;
  login_id: string;
  roles: { role_code: string; scope: string; building_id: string | null; unit_id: string | null }[];
}

/**
 * One message for every failed login, whatever the cause (unknown name, wrong password, temporary
 * lock, disabled account), so the response tells nothing about whether an account exists (NT-F3).
 * No ACCOUNT_LOCKED code (D-093); the message mentions the lock as a possibility.
 */
const LOGIN_FAILED = () =>
  new AppError(
    401,
    'UNAUTHENTICATED',
    'Tên đăng nhập hoặc mật khẩu không đúng, hoặc tài khoản đang tạm khóa. Hãy thử lại sau.',
  );

/** Login, logout and "who am I" (api-contract §8.1, security §6, NFR-01). */
@Injectable()
export class AuthService {
  constructor(
    @Inject(AUTH_CONFIG) private readonly config: AuthConfig,
    @Inject(Clock) private readonly clock: Clock,
    private readonly tx: TxRunner,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
  ) {}

  /** HMAC of a value that must not be stored in clear (login id typed, client IP). */
  keyedHash(value: string): string {
    return createHmac('sha256', this.config.hashKey).update(value).digest('hex');
  }

  async login(input: LoginInput): Promise<LoginResult> {
    const ipHash = input.ip ? this.keyedHash(input.ip) : undefined;
    const loginKey = normalizeText(input.loginId.trim()).toLowerCase();
    const byLogin = (db: TxContext['db']) =>
      db
        .selectFrom('user_account')
        .select(['id', 'login_id', 'password_hash', 'status', 'failed_count', 'locked_until'])
        .where((eb) => eb(eb.fn('lower', ['login_id']), '=', loginKey));

    // argon2 runs with no transaction open: holding a row lock and a pool connection during the
    // verify would queue parallel logins to a real account (a timing tell) and drain the pool.
    const found = await this.tx.run((tx) => byLogin(tx.db).executeTakeFirst());
    const passwordOk = await verifyPassword(found?.password_hash, input.password);

    // The failure bookkeeping commits even though the request fails, so it runs in its own
    // transaction and the error is thrown afterwards.
    const outcome = await this.tx.run(async (tx) => {
      const now = this.clock.now();
      // Short row lock: concurrent attempts on one account count failures one after another. The
      // row is read again, so a lock or a password change since the verify above wins.
      const user = found && (await byLogin(tx.db).forUpdate().executeTakeFirst());
      const sameHash = user?.password_hash === found?.password_hash;
      const locked = !!user?.locked_until && user.locked_until > now;
      const success = !!user && passwordOk && sameHash && !locked && user.status === 'active';

      await tx.db
        .insertInto('login_attempt')
        .values({
          login_id_hash: this.keyedHash(loginKey),
          occurred_at: now,
          success,
          ip_hash: ipHash ?? null,
        })
        .execute();
      if (!user) return undefined;

      if (!success) {
        // A wrong password outside a lock counts; reaching the threshold starts a lock.
        if (!passwordOk && !locked && user.status === 'active') {
          const failed = user.failed_count + 1;
          const lockNow = failed >= this.config.maxFailedLogins;
          await tx.db
            .updateTable('user_account')
            .set({
              failed_count: lockNow ? 0 : failed,
              locked_until: lockNow ? new Date(now.getTime() + this.config.lockMs) : null,
            })
            .where('id', '=', user.id)
            .execute();
          if (lockNow) {
            await this.audit.record(tx, {
              actorUserId: null,
              action: 'auth.account_temp_locked',
              objectType: 'user_account',
              objectId: user.id,
              correlationId: input.requestId,
            });
          }
        }
        return undefined;
      }

      await tx.db
        .updateTable('user_account')
        .set({
          failed_count: 0,
          locked_until: null,
          ...(needsRehash(user.password_hash)
            ? { password_hash: await hashPassword(input.password) }
            : {}),
        })
        .where('id', '=', user.id)
        .execute();
      // A browser that logs in again (shared device, other person) drops the session it held.
      if (input.previousToken)
        await this.sessions.revoke(tx, sha256(input.previousToken), 'relogin');
      const session = await this.sessions.create(tx, user.id, {
        ipHash,
        userAgent: input.userAgent,
      });
      await this.audit.record(tx, {
        actorUserId: user.id,
        action: 'auth.login_success',
        objectType: 'user_account',
        objectId: user.id,
        correlationId: input.requestId,
      });
      return { ...session, user: { id: user.id, login_id: user.login_id } };
    });
    if (!outcome) throw LOGIN_FAILED();
    return outcome;
  }

  async logout(session: SessionInfo, requestId?: string): Promise<void> {
    await this.tx.run(async (tx) => {
      await this.sessions.revoke(tx, session.idHash, 'logout');
      await this.audit.record(tx, {
        actorUserId: session.userId,
        action: 'auth.logout',
        objectType: 'user_account',
        objectId: session.userId,
        correlationId: requestId,
      });
    });
  }

  /** The caller and the roles valid today (valid_to included, D-093). Units come with RES (S01). */
  async me(session: SessionInfo): Promise<Me> {
    // Business date in Vietnam, compared as a SQL date (no JS Date time-zone shift).
    const today = sql<Date>`${this.clock.today()}::date`;
    return this.tx.run(async (tx) => {
      const user = await tx.db
        .selectFrom('user_account')
        .select(['id', 'login_id'])
        .where('id', '=', session.userId)
        .executeTakeFirstOrThrow();
      const roles = await tx.db
        .selectFrom('role_assignment')
        .select(['role_code', 'scope', 'building_id', 'unit_id'])
        .where('user_id', '=', session.userId)
        .where('valid_from', '<=', today)
        .where((eb) => eb.or([eb('valid_to', 'is', null), eb('valid_to', '>=', today)]))
        .orderBy('id')
        .execute();
      return { ...user, roles };
    });
  }
}
