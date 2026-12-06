import { Injectable } from '@nestjs/common';
import { type Actor, PolicyEnforcer, ResidentAccountPort } from '../../../auth';
import { AppError, Clock, TxRunner } from '../../../platform';
import { type RequestInfo, pgCode } from './people.common';
import type { ProvisionAccountDto, ProvisionedAccountDto } from './people.dto';
import { ResidencyService } from './residency.service';

const ACTION = 'account.provision_resident';

/**
 * LC-01 (D-177): "Cấp tài khoản" on a relation in force. The BQL head of the relation's building (scope
 * from the stored row, NT-B5) creates the resident's account; the temporary password is returned once and
 * must be changed at first login (CR-004). One account per person: a second press answers 409 with the
 * existing login id. No idempotent replay: the password is never stored, so a retry is the 409.
 */
@Injectable()
export class ResidencyAccountService {
  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly residencies: ResidencyService,
    private readonly accounts: ResidentAccountPort,
    private readonly clock: Clock,
  ) {}

  async provision(
    actor: Actor,
    id: string,
    input: ProvisionAccountDto,
    req: RequestInfo,
  ): Promise<ProvisionedAccountDto> {
    // 403 for a role that never provisions; 404 for a missing relation or one in another building.
    await this.enforcer.authorizeObject(
      actor,
      ACTION,
      () => this.residencies.residencyRef(id),
      req.requestId,
    );
    const loginId = input.login_id.normalize('NFC').trim().toLowerCase();
    // Hash outside the transaction: argon2 must not run while the person row is locked (review L4).
    const password = await this.accounts.prepare();
    try {
      return await this.tx.run(async (tx) => {
        const row = await this.residencies.load(tx, id, true);
        const today = this.clock.today();
        if (
          row.status !== 'active' ||
          row.valid_from > today ||
          (row.valid_to !== null && row.valid_to < today)
        ) {
          throw new AppError(
            409,
            'STATE_CONFLICT',
            'Chỉ cấp tài khoản cho quan hệ cư trú đang hiệu lực',
            `trạng thái ${row.status}`,
          );
        }
        // Two presses (or two relations of the same person) are serialised on the person row.
        await tx.db
          .selectFrom('person')
          .select('id')
          .where('id', '=', row.person_id)
          .forUpdate()
          .execute();
        const existing = await this.accounts.existingLogin(tx, row.person_id);
        if (existing !== undefined) {
          throw new AppError(
            409,
            'ACCOUNT_EXISTS',
            'Người này đã có tài khoản',
            // No login id in the answer (review L1): it may be a staff or admin account.
            'Nếu cư dân quên mật khẩu, nhờ quản trị viên đặt lại.',
          );
        }
        const made = await this.accounts.provision(tx, {
          personId: row.person_id,
          loginId,
          actorUserId: actor.userId,
          buildingId: row.building_id,
          residencyId: row.id,
          correlationId: req.requestId,
          password,
        });
        return {
          account_id: made.id,
          login_id: made.loginId,
          temporary_password: made.temporaryPassword,
          must_change_password: true,
        };
      });
    } catch (err) {
      const constraint = (err as { constraint?: string }).constraint ?? '';
      if (pgCode(err) === '23505' && !constraint.includes('login')) {
        // `user_account.person_id` is unique: an account made meanwhile by another path (review L2).
        throw new AppError(409, 'ACCOUNT_EXISTS', 'Người này đã có tài khoản');
      }
      if (pgCode(err) === '23505') {
        throw new AppError(409, 'LOGIN_TAKEN', 'Tên đăng nhập đã có người dùng', undefined, [
          { field: 'login_id', code: 'TAKEN' },
        ]);
      }
      throw err;
    }
  }
}
