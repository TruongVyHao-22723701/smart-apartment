import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import { createSessionApi } from './session-api';

// CR-004 (D-107): the forced password change screen. Synthetic values, built in parts.
const temporary = ['tam', 'thoi', 'tong-hop'].join('-');
const chosen = ['mat-khau', 'moi-dai', 'tong-hop'].join('-');
const token = ['synthetic', 'new', 'token'].join('-');
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const pathname = (request: Request) => new URL(request.url).pathname;
const me = (must_change_password: boolean) => ({
  id: '7',
  login_id: 'Test.0007',
  must_change_password,
  roles: [{ role_code: 'ACCOUNTANT', scope: 'global', building_id: null, unit_id: null }],
});

beforeEach(() => {
  window.history.replaceState({}, '', '/admin/accounts');
  document.cookie = '__Host-sa_csrf=; Path=/; Secure; Max-Age=0';
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

describe('forced password change screen', () => {
  it('replaces every route and shell for a flagged account, leaving sign-out as the only other action', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json(me(true))),
    );
    render(<App />);
    // The first render of a file pays the cold start when several test files load at once.
    await screen.findByRole('heading', { name: 'Đặt mật khẩu mới' }, { timeout: 8000 });
    expect(window.location.pathname).toBe('/change-password');
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Đổi mật khẩu',
      'Đăng xuất',
    ]);
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('heading', { name: 'Đặt mật khẩu mới' }),
      ),
    );
  });

  it('checks length, difference and confirmation before sending anything', async () => {
    const fetcher = vi.fn(async () => json(me(true)));
    vi.stubGlobal('fetch', fetcher);
    render(<App />);
    await screen.findByRole('heading', { name: 'Đặt mật khẩu mới' });
    const calls = fetcher.mock.calls.length;

    fill('Mật khẩu hiện tại', temporary);
    fill('Mật khẩu mới', 'ngan');
    fill('Nhập lại mật khẩu mới', 'khac');
    fireEvent.click(screen.getByRole('button', { name: 'Đổi mật khẩu' }));
    await screen.findByText('Mật khẩu mới phải có ít nhất 12 ký tự.');
    expect(screen.getByText('Hai mật khẩu mới chưa trùng nhau.')).toBeTruthy();
    expect(screen.getByLabelText('Mật khẩu mới').getAttribute('aria-invalid')).toBe('true');

    fill('Mật khẩu mới', temporary);
    fill('Nhập lại mật khẩu mới', temporary);
    fireEvent.click(screen.getByRole('button', { name: 'Đổi mật khẩu' }));
    await screen.findByText('Mật khẩu mới phải khác mật khẩu hiện tại.');
    expect(fetcher.mock.calls.length).toBe(calls);
  });

  it('sends the change with CSRF, keeps the new token in memory and opens the shell once the flag is cleared', async () => {
    let flagged = true;
    const seen: Request[] = [];
    const storage = vi.spyOn(Storage.prototype, 'setItem');
    document.cookie = `__Host-sa_csrf=${encodeURIComponent('old-token')}; Path=/`;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (request: Request) => {
        seen.push(request);
        if (pathname(request).endsWith('/auth/password')) {
          flagged = false;
          return json({ csrf_token: token, must_change_password: false });
        }
        if (pathname(request).endsWith('/logout')) return new Response(null, { status: 204 });
        return json(me(flagged));
      }),
    );
    render(<App />);
    await screen.findByRole('heading', { name: 'Đặt mật khẩu mới' });
    fill('Mật khẩu hiện tại', temporary);
    fill('Mật khẩu mới', chosen);
    fill('Nhập lại mật khẩu mới', chosen);
    fireEvent.click(screen.getByRole('button', { name: 'Đổi mật khẩu' }));

    await screen.findByRole('heading', { name: 'Trang chủ · Kế toán' });
    expect(window.location.pathname).toBe('/');
    const change = seen.find((r) => pathname(r).endsWith('/auth/password'))!;
    expect(change.method).toBe('POST');
    expect(await change.clone().json()).toEqual({
      current_password: temporary,
      new_password: chosen,
    });
    expect(change.credentials).toBe('same-origin');
    // The token returned by the change is the one the next write uses.
    fireEvent.click(screen.getByRole('button', { name: 'Đăng xuất' }));
    await waitFor(() => expect(seen.some((r) => pathname(r).endsWith('/logout'))).toBe(true));
    expect(seen.find((r) => pathname(r).endsWith('/logout'))!.headers.get('X-CSRF-Token')).toBe(
      token,
    );
    expect(storage).not.toHaveBeenCalled();
  });

  it('shows the server explanation, clears the current password and stays on the screen', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (request: Request) =>
        pathname(request).endsWith('/auth/password')
          ? json(
              {
                status: 422,
                code: 'PASSWORD_INVALID',
                detail: 'Mật khẩu mới quá phổ biến hoặc quá dễ đoán, hãy chọn mật khẩu khác',
                request_id: 'req_synthetic',
              },
              422,
            )
          : json(me(true)),
      ),
    );
    render(<App />);
    await screen.findByRole('heading', { name: 'Đặt mật khẩu mới' });
    fill('Mật khẩu hiện tại', temporary);
    fill('Mật khẩu mới', chosen);
    fill('Nhập lại mật khẩu mới', chosen);
    fireEvent.click(screen.getByRole('button', { name: 'Đổi mật khẩu' }));
    await screen.findByText(/quá phổ biến/);
    expect((screen.getByLabelText('Mật khẩu hiện tại') as HTMLInputElement).value).toBe('');
    expect(screen.getByRole('heading', { name: 'Đặt mật khẩu mới' })).toBeTruthy();
  });
});

describe('voluntary password change (C4C-06)', () => {
  it('opens from the menu for an account without the flag, keeps the shell reachable and confirms the change', async () => {
    window.history.replaceState({}, '', '/');
    const seen: Request[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (request: Request) => {
        seen.push(request);
        if (pathname(request).endsWith('/auth/password'))
          return json({ csrf_token: token, must_change_password: false });
        return json(me(false));
      }),
    );
    render(<App />);
    fireEvent.click(await screen.findByRole('link', { name: 'Đổi mật khẩu' }, { timeout: 8000 }));
    await screen.findByRole('heading', { name: 'Đổi mật khẩu' });
    expect(window.location.pathname).toBe('/change-password');
    // No sign-out here: the way out is back to the home page.
    expect(screen.queryByRole('button', { name: 'Đăng xuất' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Về trang chủ' })).toBeTruthy();

    fill('Mật khẩu hiện tại', temporary);
    fill('Mật khẩu mới', chosen);
    fill('Nhập lại mật khẩu mới', chosen);
    fireEvent.click(screen.getByRole('button', { name: 'Đổi mật khẩu' }));
    await screen.findByText(/Đã đổi mật khẩu/);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('status')));
    expect((screen.getByLabelText('Mật khẩu hiện tại') as HTMLInputElement).value).toBe('');
    const change = seen.find((r) => pathname(r).endsWith('/auth/password'))!;
    expect(await change.clone().json()).toEqual({
      current_password: temporary,
      new_password: chosen,
    });

    fireEvent.click(screen.getByRole('link', { name: 'Về trang chủ' }));
    await screen.findByRole('heading', { name: 'Trang chủ · Kế toán' });
  });

  it('sends a signed-out visitor to the login page', async () => {
    window.history.replaceState({}, '', '/change-password');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json({ status: 401, code: 'UNAUTHENTICATED' }, 401)),
    );
    render(<App />);
    await screen.findByRole('heading', { name: 'Đăng nhập' });
    expect(window.location.pathname).toBe('/login');
  });
});

describe('session API', () => {
  it('tells the caller about 403 PASSWORD_CHANGE_REQUIRED without treating it as an expired session', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json({ status: 403, code: 'PASSWORD_CHANGE_REQUIRED' }, 403)),
    );
    const expired = vi.fn();
    const required = vi.fn();
    const api = createSessionApi(expired, required);
    await expect(api.client.GET('/auth/me')).rejects.toMatchObject({
      status: 403,
      code: 'PASSWORD_CHANGE_REQUIRED',
    });
    expect(required).toHaveBeenCalledTimes(1);
    expect(expired).not.toHaveBeenCalled();
  });
});
