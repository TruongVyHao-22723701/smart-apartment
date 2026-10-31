import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { ROLE_SHELLS } from './RoleShell';
import { createSessionApi } from '../features/auth/session-api';

const password = ['synthetic', 'test', 'value'].join('-');
const role = (role_code: string) => ({
  role_code,
  scope: 'building',
  building_id: '1',
  unit_id: null,
});
const me = (codes: string[] = ['ACCOUNTANT']) => ({
  id: '1',
  login_id: 'Test.0001',
  roles: codes.map(role),
});
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const fail = (status: number, code: string, detail?: string) =>
  json({ status, code, detail, request_id: 'req_synthetic' }, status);
const pathname = (request: Request) => new URL(request.url).pathname;

beforeEach(() => {
  window.history.replaceState({}, '', '/');
  document.cookie = '__Host-sa_csrf=; Path=/; Secure; Max-Age=0';
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function fillLogin() {
  await screen.findByRole('heading', { name: 'Đăng nhập' });
  fireEvent.change(screen.getByLabelText('Tên đăng nhập'), { target: { value: 'Test.0001' } });
  fireEvent.change(screen.getByLabelText('Mật khẩu'), { target: { value: password } });
  fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));
}

describe('login and role shells (T08-L0A-10)', () => {
  it('logs in then loads /auth/me, attaches CSRF to logout, and never writes browser storage', async () => {
    let loggedIn = false;
    const seen: Request[] = [];
    const storage = vi.spyOn(Storage.prototype, 'setItem');
    vi.stubGlobal(
      'fetch',
      vi.fn(async (request: Request) => {
        seen.push(request);
        if (pathname(request).endsWith('/login')) {
          loggedIn = true;
          return json({
            user: { id: '1', login_id: 'Test.0001' },
            csrf_token: ['synthetic', 'memory', 'token'].join('-'),
          });
        }
        if (pathname(request).endsWith('/logout')) {
          loggedIn = false;
          return new Response(null, { status: 204 });
        }
        return loggedIn ? json(me()) : fail(401, 'UNAUTHENTICATED');
      }),
    );
    render(<App />);
    await fillLogin();
    await screen.findByRole('heading', { name: 'Trang chủ · Kế toán' });
    expect(window.location.pathname).toBe('/');
    const login = seen.find((r) => pathname(r).endsWith('/login'))!;
    expect(await login.clone().json()).toEqual({ login_id: 'Test.0001', password });
    fireEvent.click(screen.getByRole('button', { name: 'Đăng xuất' }));
    await screen.findByRole('heading', { name: 'Đăng nhập' });
    const logout = seen.find((r) => pathname(r).endsWith('/logout'))!;
    expect(logout.headers.get('X-CSRF-Token')).toBe('synthetic-memory-token');
    expect(seen.every((r) => r.credentials === 'same-origin')).toBe(true);
    expect(storage).not.toHaveBeenCalled();
    expect(window.location.pathname).toBe('/login');
  });

  it.each(['UNAUTHENTICATED', 'ACCOUNT_LOCKED'])(
    'shows the same generic login error for %s',
    async (code) => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => fail(401, code, 'internal account hint')),
      );
      render(<App />);
      await fillLogin();
      await screen.findByText('Thông tin đăng nhập không hợp lệ. Vui lòng thử lại.');
      expect(screen.queryByText(/internal account hint/)).toBeNull();
      expect((screen.getByLabelText('Mật khẩu') as HTMLInputElement).value).toBe('');
      expect(window.location.pathname).toBe('/login');
    },
  );

  it.each(ROLE_SHELLS)('selects the shell for $code', async ({ code, label, mobile }) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json(me([code]))),
    );
    render(<App />);
    const heading = await screen.findByRole('heading', { name: `Trang chủ · ${label}` });
    expect(heading.closest('[data-layout]')?.getAttribute('data-layout')).toBe(
      mobile ? 'mobile' : 'desktop',
    );
    expect(screen.getByRole('navigation', { name: 'Menu khu vực' })).toBeTruthy();
  });

  it('uses document order for multiple roles, deduplicates assignments and lets the caller switch', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json(me(['SYSADMIN', 'ACCOUNTANT', 'RESIDENT', 'ACCOUNTANT']))),
    );
    render(<App />);
    await screen.findByRole('heading', { name: 'Trang chủ · Cư dân' });
    expect(screen.getAllByRole('option')).toHaveLength(3);
    fireEvent.change(screen.getByLabelText('Vào với tư cách…'), {
      target: { value: 'ACCOUNTANT' },
    });
    expect(screen.getByRole('heading', { name: 'Trang chủ · Kế toán' })).toBeTruthy();
  });

  it('does not invent a resident or admin role for an account without supported roles', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json(me([]))),
    );
    render(<App />);
    await screen.findByRole('heading', { name: 'Chưa có vai trò được hỗ trợ' });
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.getByRole('button', { name: 'Đăng xuất' })).toBeTruthy();
  });

  it('returns to login on a protected request 401 and removes the old shell', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (request: Request) =>
        pathname(request).endsWith('/logout') ? fail(401, 'UNAUTHENTICATED') : json(me()),
      ),
    );
    render(<App />);
    await screen.findByRole('heading', { name: 'Trang chủ · Kế toán' });
    fireEvent.click(screen.getByRole('button', { name: 'Đăng xuất' }));
    await screen.findByRole('heading', { name: 'Đăng nhập' });
    expect(screen.queryByRole('heading', { name: 'Trang chủ · Kế toán' })).toBeNull();
    expect(window.location.pathname).toBe('/login');
  });

  it.each([
    [403, 'FORBIDDEN', 'Bạn không có quyền thực hiện thao tác này'],
    [404, 'NOT_FOUND', 'Không tìm thấy'],
    [422, 'PHOTO_REQUIRED', 'Vui lòng bổ sung ảnh trước khi gửi.'],
  ] as const)(
    'maps HTTP %s errors with a support id, preserving the session',
    async (status, code, message) => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async (request: Request) =>
          pathname(request).endsWith('/logout') ? fail(status, code) : json(me()),
        ),
      );
      render(<App />);
      await screen.findByRole('heading', { name: 'Trang chủ · Kế toán' });
      fireEvent.click(screen.getByRole('button', { name: 'Đăng xuất' }));
      await screen.findByText(message);
      expect(screen.getByText('Mã hỗ trợ: req_synthetic')).toBeTruthy();
      expect(screen.getByRole('heading', { name: 'Trang chủ · Kế toán' })).toBeTruthy();
    },
  );

  it('keeps a 5xx outcome uncertain and does not show internal server details', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (request: Request) =>
        pathname(request).endsWith('/logout')
          ? fail(503, 'INTERNAL', 'synthetic internal SQL marker')
          : json(me()),
      ),
    );
    render(<App />);
    await screen.findByRole('heading', { name: 'Trang chủ · Kế toán' });
    fireEvent.click(screen.getByRole('button', { name: 'Đăng xuất' }));
    await screen.findByText('Hệ thống gặp sự cố, chưa rõ thao tác đã được ghi hay chưa');
    expect(screen.queryByText(/internal SQL marker/)).toBeNull();
  });
});

describe('session API middleware', () => {
  it('restores CSRF from the readable host cookie after a page reload', async () => {
    document.cookie = '__Host-sa_csrf=synthetic-cookie-token; Path=/; Secure; SameSite=Lax';
    const fetcher = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetcher);
    await createSessionApi(vi.fn()).logout();
    expect((fetcher.mock.calls[0] as unknown as [Request])[0].headers.get('X-CSRF-Token')).toBe(
      'synthetic-cookie-token',
    );
  });

  it('refreshes CSRF once on logout, then asks for reauthentication if it still fails', async () => {
    const expired = vi.fn();
    let posts = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (request: Request) => {
        if (request.method === 'GET') return json(me());
        posts++;
        return fail(403, 'CSRF_INVALID');
      }),
    );
    await expect(createSessionApi(expired).logout()).rejects.toMatchObject({
      code: 'CSRF_INVALID',
    });
    expect(posts).toBe(2);
    expect(expired).toHaveBeenCalledTimes(1);
  });

  it('ignores a late 401 from an earlier session after a successful new login', async () => {
    let answerOld: (response: Response) => void = () => undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (request: Request) => {
        if (request.method === 'GET')
          return new Promise<Response>((resolve) => {
            answerOld = resolve;
          });
        return json({ user: { id: '1' }, csrf_token: ['synthetic', 'new', 'token'].join('-') });
      }),
    );
    const expired = vi.fn();
    const api = createSessionApi(expired);
    const old = api.me().catch(() => undefined);
    await api.login({ login_id: 'Test.0001', password });
    answerOld(fail(401, 'UNAUTHENTICATED'));
    await old;
    await waitFor(() => expect(expired).not.toHaveBeenCalled());
  });
});
