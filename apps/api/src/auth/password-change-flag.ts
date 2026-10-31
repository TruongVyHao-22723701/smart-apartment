import type { TxContext } from '../platform';

/** CR-004 replaces this port's placeholder after L0B-1. No schema/guard change in this slice. */
export abstract class PasswordChangeFlag {
  abstract require(tx: TxContext, userId: string): Promise<void>;
}

export class NoPasswordChangeFlag extends PasswordChangeFlag {
  async require(_tx: TxContext, _userId: string): Promise<void> {
    void _tx;
    void _userId;
    // Thay bằng CR-004 (làn A): buộc đổi lần đầu hiện chưa được thực thi.
  }
}
