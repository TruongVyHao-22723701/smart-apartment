import { randomInt } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { AuditService, Clock, type TxContext } from '../platform';
import { hashPassword } from './password';
import { PasswordChangeFlag } from './password-change-flag';

/** A resident account just made; the temporary password is shown once and never stored in clear. */
export interface ProvisionedAccount {
  id: string;
  loginId: string;
  temporaryPassword: string;
}

/**
 * LC-01 (D-177): RES asks AUTH for a resident account when staff press "Cấp tài khoản" on an active
 * relation. AUTH owns `user_account` (data-model §6A), so RES checks the relation and the building scope
 * and AUTH writes the account. The account holds no role row: the resident role comes from the effective
 * residency on every request (FR-AUTH-03), so the account gives nothing once the relation ends.
 */
export abstract class ResidentAccountPort {
  /** Login id of any account of the person (any status), or `undefined` when the person has none. */
  abstract existingLogin(tx: TxContext, personId: string): Promise<string | undefined>;

  /**
   * Creates an active account for the person with a random temporary password and the CR-004 flag
   * (must change at first login), and audits it. Runs in the caller's transaction; the caller has
   * already authorised the action and serialised on the person. A taken login id is a 23505 error.
   */
  abstract provision(
    tx: TxContext,
    input: {
      personId: string;
      loginId: string;
      actorUserId: string;
      buildingId: string;
      residencyId: string;
      correlationId?: string;
      password?: { temporary: string; hash: string };
    },
  ): Promise<ProvisionedAccount>;

  /** A temporary password and its hash, made before the caller opens its transaction (argon2 is slow). */
  async prepare(): Promise<{ temporary: string; hash: string }> {
    const temporary = temporaryPassword();
    return { temporary, hash: await hashPassword(temporary) };
  }
}

/** No 0/O, 1/l/I: the password is read out at the counter. 12 of 56 symbols ≈ 70 bits. */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
const TEMP_LENGTH = 12;

export function temporaryPassword(): string {
  let out = '';
  for (let i = 0; i < TEMP_LENGTH; i++) out += ALPHABET[randomInt(ALPHABET.length)];
  return out;
}

@Injectable()
export class PgResidentAccounts extends ResidentAccountPort {
  constructor(
    @Inject(Clock) private readonly clock: Clock,
    private readonly audit: AuditService,
    private readonly flag: PasswordChangeFlag,
  ) {
    super();
  }

  async existingLogin(tx: TxContext, personId: string): Promise<string | undefined> {
    const row = await tx.db
      .selectFrom('user_account')
      .select('login_id')
      .where('person_id', '=', personId)
      .orderBy('id')
      .limit(1)
      .executeTakeFirst();
    return row?.login_id;
  }

  async provision(
    tx: TxContext,
    input: {
      personId: string;
      loginId: string;
      actorUserId: string;
      buildingId: string;
      residencyId: string;
      correlationId?: string;
      password?: { temporary: string; hash: string };
    },
  ): Promise<ProvisionedAccount> {
    const { temporary, hash } = input.password ?? (await this.prepare());
    const account = await tx.db
      .insertInto('user_account')
      .values({
        person_id: input.personId,
        login_id: input.loginId,
        password_hash: hash,
        password_changed_at: this.clock.now(),
        created_at: this.clock.now(),
        created_by: input.actorUserId,
      })
      .returning(['id', 'login_id'])
      .executeTakeFirstOrThrow();
    await this.flag.require(tx, account.id);
    // Ids and state only: no password, no name (D-022, security §9).
    await this.audit.record(tx, {
      actorUserId: input.actorUserId,
      action: 'account.provision_resident',
      objectType: 'user_account',
      objectId: account.id,
      buildingId: input.buildingId,
      after: { status: 'active', residency_id: input.residencyId, must_change_password: true },
      correlationId: input.correlationId,
    });
    return { id: String(account.id), loginId: account.login_id, temporaryPassword: temporary };
  }
}
