import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountAdminPage } from './AccountAdminPage';

const mocked = vi.hoisted(() => ({
  user: { id: '1', roles: [{ role_code: 'SYSADMIN', scope: 'global' }] },
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  remove: vi.fn(),
}));
vi.mock('../auth/session', () => ({ useSession: () => ({ user: mocked.user }) }));
vi.mock('../auth/session-api', () => ({
  createSessionApi: () => ({
    client: {
      GET: mocked.get,
      POST: mocked.post,
      PATCH: mocked.patch,
      DELETE: mocked.remove,
    },
  }),
}));
const account = {
  id: '2',
  person_id: '102',
  login_id: 'synthetic.admin@example.test',
  status: 'active',
};
const secret = ['synthetic', 'temporary', 'value'].join('-');
beforeEach(() => {
  vi.clearAllMocks();
  mocked.user = { id: '1', roles: [{ role_code: 'SYSADMIN', scope: 'global' }] };
  mocked.get.mockImplementation(async (path: string) => ({
    data: {
      items: path === '/accounts' ? [account] : [],
      next_cursor: null,
    },
  }));
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
const show = () =>
  render(
    <MemoryRouter>
      <AccountAdminPage />
    </MemoryRouter>,
  );

describe('QT-01/02', () => {
  it('does not fetch admin data for an account without a global SYSADMIN grant', () => {
    mocked.user.roles = [{ role_code: 'ACCOUNTANT', scope: 'global' }];
    show();
    expect(screen.getByText('Không có quyền quản trị tài khoản')).toBeTruthy();
    expect(mocked.get).not.toHaveBeenCalled();
  });
  it('shows a reset credential once in the editor, never writes browser storage, and clears it on close', async () => {
    const storage = vi.spyOn(Storage.prototype, 'setItem');
    mocked.patch.mockResolvedValue({ data: { account, temporary_password: secret } });
    show();
    fireEvent.click(await screen.findByRole('button', { name: /synthetic.admin/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Đặt lại mật khẩu' }));
    const field = (await screen.findByLabelText('Mật khẩu tạm')) as HTMLInputElement;
    await waitFor(() => expect(field.value === secret).toBe(true));
    expect(mocked.patch).toHaveBeenCalledTimes(1);
    expect(storage).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Đã ghi nhận, đóng' }));
    await waitFor(() =>
      expect((screen.getByLabelText('Mật khẩu tạm') as HTMLInputElement).value).toBe(''),
    );
  });
  it('reuses the same idempotency key when the user retries an uncertain create with unchanged input', async () => {
    mocked.post
      .mockRejectedValueOnce(new TypeError('synthetic network failure'))
      .mockResolvedValueOnce({ data: { account } });
    show();
    fireEvent.change(screen.getByLabelText('Mã cá nhân'), { target: { value: '102' } });
    fireEvent.change(screen.getByLabelText('Tên đăng nhập'), {
      target: { value: account.login_id },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Tạo tài khoản' }));
    await waitFor(() => expect(mocked.post).toHaveBeenCalledTimes(1));
    await screen.findByRole('alert');
    fireEvent.click(screen.getByRole('button', { name: 'Tạo tài khoản' }));
    await waitFor(() => expect(mocked.post).toHaveBeenCalledTimes(2));
    const first = mocked.post.mock.calls[0]![1].headers['Idempotency-Key'];
    const second = mocked.post.mock.calls[1]![1].headers['Idempotency-Key'];
    expect(first).toBe(second);
    expect(
      await screen.findByText(
        'Đã tạo tài khoản. Dùng Đặt lại mật khẩu để lấy mật khẩu tạm đầu tiên.',
      ),
    ).toBeTruthy();
  });
});
