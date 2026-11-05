import { Injectable } from '@nestjs/common';
import type { TxContext } from '../platform';

/** CR-004 (D-107): sets `user_account.must_change_password` in the caller's transaction. */
export abstract class PasswordChangeFlag {
  abstract require(tx: TxContext, userId: string): Promise<void>;
}

@Injectable()
export class DbPasswordChangeFlag extends PasswordChangeFlag {
  async require(tx: TxContext, userId: string): Promise<void> {
    await tx.db
      .updateTable('user_account')
      .set({ must_change_password: true })
      .where('id', '=', userId)
      .execute();
  }
}
