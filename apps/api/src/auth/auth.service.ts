import { createHmac } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { AppError, AuditService, Clock, type TxContext, TxRunner } from '../platform';
import { ADMIN_SCOPES } from './admin/admin.dto';
import { AUTH_CONFIG, type AuthConfig, DEFAULT_MIN_PASSWORD_LENGTH } from './auth.config';
import { hashPassword, needsRehash, normalizeText, verifyPassword } from './password';
import {
  checkNewPassword,
  PASSWORD_PROBLEM_MESSAGE,
  type PasswordProblem,
} from './password-policy';
import { isEffective, ResidencyReader, type RoleCode } from './policy';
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
  mustChangePassword: boolean;
}

export interface ChangePasswordInput {
  currentPassword: string;
  newPassword: string;
  ip?: string;
  userAgent?: string;
  requestId?: string;
}

export interface Me {
  id: string;
  login_id: string;
  must_change_password: boolean;
  roles: { role_code: string; scope: string; building_id: string | null; unit_id: string | null }[];
  /** LC-02: the person has a relation waiting for approval, or approved but not started yet. */
  awaiting_residency: boolean;
}

/**
 * One message for every failed login, whatever the cause (unknown name, wrong password, temporary
 * lock, disabled account), so the response tells nothing about whether an account exists (NT-F3).
 * No ACCOUNT_LOCKED code (D-093); the message mentions the lock as a possibility.
 */
const invalidCurrent = () =>
  // One message for a wrong password and a lock, as the login does (no oracle on the lock).
  new AppError(
    422,
    'PASSWORD_INVALID',
    'Mật khẩu hiện tại không đúng, hoặc tài khoản đang tạm khóa. Hãy thử lại sau.',
  );

const RESIDENT: RoleCode = 'RESIDENT';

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
    @Inject(ResidencyReader) private readonly residencies: ResidencyReader,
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
        .select([
          'id',
          'login_id',
          'password_hash',
          'status',
          'failed_count',
          'locked_until',
          'must_change_password',
        ])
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
      return {
        ...session,
        user: { id: user.id, login_id: user.login_id },
        mustChangePassword: user.must_change_password,
      };
    });
    if (!outcome) throw LOGIN_FAILED();
    return outcome;
  }

  /**
   * `POST /auth/password` (CR-004 C5, D-107). The current password is verified outside any
   * transaction (argon2 is slow); the row is then locked and its hash compared with the verified
   * one, so a reset that committed in between wins (409) and nothing is written. A wrong current
   * password counts like a wrong login: the threshold starts a lock and ends every session. Success
   * clears the flag, ends every session of the user explicitly (AUTH-RV-01) and opens a new one.
   */
  async changePassword(session: SessionInfo, input: ChangePasswordInput): Promise<LoginResult> {
    const minLength = this.config.minPasswordLength ?? DEFAULT_MIN_PASSWORD_LENGTH;
    const policy = (problem: PasswordProblem) =>
      new AppError(422, 'PASSWORD_INVALID', PASSWORD_PROBLEM_MESSAGE[problem](minLength));
    // Policy first: a weak new password is not an attempt on the current one and costs no hashing.
    const weak = checkNewPassword(input.newPassword, minLength);
    if (weak) throw policy(weak);

    const byId = (db: TxContext['db']) =>
      db
        .selectFrom('user_account')
        .select(['id', 'login_id', 'password_hash', 'status', 'failed_count', 'locked_until'])
        .where('id', '=', session.userId);
    const found = await this.tx.run((tx) => byId(tx.db).executeTakeFirst());
    if (!found || found.status !== 'active') {
      throw new AppError(401, 'UNAUTHENTICATED', 'Chưa đăng nhập hoặc phiên đã hết hạn');
    }
    // C4C-01: while the account is locked nothing is verified or hashed, so a stolen session cannot
    // guess the current password for free and a right guess is not slower than a wrong one.
    if (found.locked_until && found.locked_until > this.clock.now()) throw invalidCurrent();
    const currentOk = await verifyPassword(found.password_hash, input.currentPassword);
    const sameAsCurrent =
      currentOk && normalizeText(input.currentPassword) === normalizeText(input.newPassword);
    const newHash = currentOk && !sameAsCurrent ? await hashPassword(input.newPassword) : undefined;
    const ipHash = input.ip ? this.keyedHash(input.ip) : undefined;

    // Bookkeeping of a failure commits although the request fails: thrown after the transaction.
    const outcome = await this.tx.run(async (tx) => {
      const now = this.clock.now();
      const user = await byId(tx.db).forUpdate().executeTakeFirst();
      if (!user || user.status !== 'active') return { kind: 'gone' as const };
      if (user.password_hash !== found.password_hash) return { kind: 'conflict' as const };
      if (user.locked_until && user.locked_until > now) return { kind: 'invalid' as const };
      // C4C-02: a session revoked since the guard (role change, logout elsewhere) opens no new one.
      const live = await tx.db
        .selectFrom('auth_session')
        .select('id_hash')
        .where('id_hash', '=', session.idHash)
        .where('revoked_at', 'is', null)
        .forUpdate()
        .executeTakeFirst();
      if (!live) return { kind: 'gone' as const };
      if (!currentOk) {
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
          // Someone is guessing the current password from a live session: end every session.
          await this.sessions.revokeAll(tx, user.id, 'account_temp_locked');
          await this.audit.record(tx, {
            actorUserId: null,
            action: 'auth.account_temp_locked',
            objectType: 'user_account',
            objectId: user.id,
            correlationId: input.requestId,
          });
        }
        return { kind: 'invalid' as const };
      }
      if (sameAsCurrent || !newHash) return { kind: 'same' as const };

      await tx.db
        .updateTable('user_account')
        .set({
          password_hash: newHash,
          // Same time source as the sessions (Clock), see SessionService.touch.
          password_changed_at: now,
          must_change_password: false,
          failed_count: 0,
          locked_until: null,
        })
        .where('id', '=', user.id)
        .execute();
      await this.sessions.revokeAll(tx, user.id, 'password_change');
      const fresh = await this.sessions.create(tx, user.id, {
        ipHash,
        userAgent: input.userAgent,
      });
      await this.audit.record(tx, {
        actorUserId: user.id,
        action: 'auth.password_changed',
        objectType: 'user_account',
        objectId: user.id,
        correlationId: input.requestId,
      });
      return {
        kind: 'ok' as const,
        result: {
          ...fresh,
          user: { id: user.id, login_id: user.login_id },
          mustChangePassword: false,
        },
      };
    });
    switch (outcome.kind) {
      case 'ok':
        return outcome.result;
      case 'conflict':
        throw new AppError(409, 'STATE_CONFLICT', 'Mật khẩu vừa được đặt lại, hãy đăng nhập lại');
      case 'same':
        throw policy('same_as_current');
      case 'gone':
        throw new AppError(401, 'UNAUTHENTICATED', 'Chưa đăng nhập hoặc phiên đã hết hạn');
      case 'invalid':
        throw invalidCurrent();
    }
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

  /**
   * The caller and the roles valid today (valid_to included, D-093). Staff roles come from
   * `role_assignment`; the resident role comes from the effective residencies, one entry per unit,
   * the same source and day rule Policy uses (FR-AUTH-03). A RESIDENT row in `role_assignment`
   * grants nothing there, so it is not reported here either.
   */
  async me(session: SessionInfo): Promise<Me> {
    // Business date in Vietnam, compared as a SQL date (no JS Date time-zone shift).
    const today = this.clock.today();
    const day = sql<Date>`${today}::date`;
    const { personId, user, staffRoles } = await this.tx.run(async (tx) => {
      const { person_id, ...account } = await tx.db
        .selectFrom('user_account')
        .select(['id', 'login_id', 'must_change_password', 'person_id'])
        .where('id', '=', session.userId)
        .executeTakeFirstOrThrow();
      const rows = await tx.db
        .selectFrom('role_assignment')
        .select(['role_code', 'scope', 'building_id', 'unit_id'])
        .where('user_id', '=', session.userId)
        .where('role_code', '!=', RESIDENT)
        .where('valid_from', '<=', day)
        .where((eb) => eb.or([eb('valid_to', 'is', null), eb('valid_to', '>=', day)]))
        .orderBy('id')
        .execute();
      return { personId: person_id, user: account, staffRoles: rows };
    });
    // The reader opens its own transaction, so it is called after ours has ended.
    const relations = personId ? await this.residencies.forPerson(personId) : [];
    const homes = new Map(
      relations
        .filter((r) => r.personId === personId && isEffective(r, today))
        .map((r) => [r.unitId, r.buildingId]),
    );
    const residentRoles = [...homes].map(([unitId, buildingId]) => ({
      role_code: RESIDENT,
      scope: ADMIN_SCOPES.unit,
      building_id: buildingId,
      unit_id: unitId,
    }));
    const awaiting = relations.some(
      (r) =>
        r.personId === personId &&
        (r.status === 'pending' || (r.status === 'active' && r.validFrom > today)),
    );
    return { ...user, roles: [...staffRoles, ...residentRoles], awaiting_residency: awaiting };
  }
}
