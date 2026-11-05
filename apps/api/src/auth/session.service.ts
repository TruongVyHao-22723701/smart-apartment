import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { Clock, type TxContext } from '../platform';
import { AUTH_CONFIG, type AuthConfig } from './auth.config';

/** The session behind a request, once the cookie checked out. */
export interface SessionInfo {
  userId: string;
  idHash: string;
  csrfHash: string;
  /** CR-004: read from the account row in the same statement that checks the session, never cached. */
  mustChangePassword: boolean;
}

export interface NewSession {
  /** Goes only into the HttpOnly cookie; the DB keeps its SHA-256. */
  token: string;
  /** Sent back in the X-CSRF-Token header; the DB keeps its SHA-256. */
  csrfToken: string;
}

export const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex');

/** 256-bit random value, base64url (security §6 asks for at least 128 bits). */
const randomToken = (): string => randomBytes(32).toString('base64url');

/** Server-side sessions in `auth_session` (ADR-P04, security §6). */
@Injectable()
export class SessionService {
  constructor(
    @Inject(AUTH_CONFIG) private readonly config: AuthConfig,
    @Inject(Clock) private readonly clock: Clock,
  ) {}

  async create(
    tx: TxContext,
    userId: string,
    meta: { ipHash?: string; userAgent?: string },
  ): Promise<NewSession> {
    const token = randomToken();
    const csrfToken = randomToken();
    const now = this.clock.now();
    const absolute = new Date(now.getTime() + this.config.sessionAbsoluteMs);
    await tx.db
      .insertInto('auth_session')
      .values({
        id_hash: sha256(token),
        user_id: userId,
        csrf_secret_hash: sha256(csrfToken),
        created_at: now,
        last_seen_at: now,
        idle_expires_at: this.idleExpiry(now, absolute),
        absolute_expires_at: absolute,
        ip_hash: meta.ipHash ?? null,
        user_agent: meta.userAgent?.slice(0, 300) ?? null,
      })
      .execute();
    return { token, csrfToken };
  }

  /**
   * Looks up a live session for the cookie token and slides its idle expiry, never past the
   * absolute one. Revoked, expired or disabled-account sessions give undefined.
   */
  async touch(tx: TxContext, token: string): Promise<SessionInfo | undefined> {
    const now = this.clock.now();
    const row = await tx.db
      .updateTable('auth_session as s')
      .from('user_account as u')
      .set((eb) => ({
        last_seen_at: now,
        idle_expires_at: eb.fn<Date>('least', [
          eb.val(new Date(now.getTime() + this.config.sessionIdleMs)),
          eb.ref('s.absolute_expires_at'),
        ]),
      }))
      .whereRef('u.id', '=', 's.user_id')
      .where('s.id_hash', '=', sha256(token))
      .where('s.revoked_at', 'is', null)
      .where('s.idle_expires_at', '>', now)
      .where('s.absolute_expires_at', '>', now)
      .where('u.status', '=', 'active')
      // A password change ends every session opened before it (security §6). Both times must come
      // from Clock: code that sets password_changed_at passes clock.now(), not the DB's now().
      .whereRef('s.created_at', '>=', 'u.password_changed_at')
      .returning(['s.user_id', 's.id_hash', 's.csrf_secret_hash', 'u.must_change_password'])
      .executeTakeFirst();
    return (
      row && {
        userId: row.user_id,
        idHash: row.id_hash,
        csrfHash: row.csrf_secret_hash,
        mustChangePassword: row.must_change_password,
      }
    );
  }

  async revoke(tx: TxContext, idHash: string, reason: string): Promise<void> {
    await tx.db
      .updateTable('auth_session')
      .set({ revoked_at: this.clock.now(), revoked_reason: reason })
      .where('id_hash', '=', idHash)
      .where('revoked_at', 'is', null)
      .execute();
  }

  /** Ends every live session of a user (password change or reset, AUTH-RV-01: explicit, not by time). */
  async revokeAll(tx: TxContext, userId: string, reason: string): Promise<void> {
    await tx.db
      .updateTable('auth_session')
      .set({ revoked_at: this.clock.now(), revoked_reason: reason })
      .where('user_id', '=', userId)
      .where('revoked_at', 'is', null)
      .execute();
  }

  /** Constant-time comparison of a presented CSRF token with the stored hash. */
  csrfMatches(session: SessionInfo, presented: string | undefined): boolean {
    if (!presented) return false;
    const a = Buffer.from(sha256(presented), 'hex');
    const b = Buffer.from(session.csrfHash, 'hex');
    return a.length === b.length && timingSafeEqual(a, b);
  }

  private idleExpiry(now: Date, absolute: Date): Date {
    return new Date(Math.min(now.getTime() + this.config.sessionIdleMs, absolute.getTime()));
  }
}
