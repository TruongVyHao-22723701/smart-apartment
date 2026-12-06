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
  must_change_password: false,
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
    expect(screen.queryByRole('button', { name: 'Kiểm tra lại kết nối' })).toBeNull();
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
      await screen.findByText(
        'Tên đăng nhập hoặc mật khẩu không đúng, hoặc tài khoản đang tạm khóa. Vui lòng thử lại sau hoặc liên hệ ban quản lý.',
      );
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
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('heading', { name: 'Trang chủ · Kế toán' }),
      ),
    );
  });

  it.each([
    ['BQL_HEAD', true, true],
    ['BQT_REP', true, true],
    ['SYSADMIN', true, true],
    ['ACCOUNTANT', true, false],
    ['TREASURER', true, false],
    ['TECH', true, false],
    ['ADMIN_CSKH', false, false],
    ['GUARD', false, false],
    ['RESIDENT', false, false],
  ])('shows the report and audit-log menu entries for %s', async (code, reports, logs) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json(me([code]))),
    );
    render(<App />);
    await screen.findByRole('navigation', { name: 'Menu khu vực' });
    expect(screen.queryByRole('link', { name: 'Báo cáo vận hành' }) !== null).toBe(reports);
    expect(screen.queryByRole('link', { name: 'Nhật ký thao tác' }) !== null).toBe(logs);
  });

  it.each([
    ['ADMIN_CSKH', true],
    ['BQL_HEAD', true],
    ['SYSADMIN', false],
    ['RESIDENT', false],
  ])('shows the FAQ document menu entry for %s', async (code, visible) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json(me([code]))),
    );
    render(<App />);
    await screen.findByRole('navigation', { name: 'Menu khu vực' });
    expect(screen.queryByRole('link', { name: 'Tài liệu hỏi đáp' }) !== null).toBe(visible);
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

  it('opens an anonymous page without claiming an expired session or offering a connection retry', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => fail(401, 'UNAUTHENTICATED')),
    );
    render(<App />);
    await screen.findByRole('heading', { name: 'Đăng nhập' });
    expect(screen.queryByText('Phiên đăng nhập đã hết. Vui lòng đăng nhập lại.')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Kiểm tra lại kết nối' })).toBeNull();
  });

  it('keeps a read failure separate from an uncertain write and allows connection retry', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => fail(503, 'INTERNAL', 'synthetic internal marker')),
    );
    render(<App />);
    await screen.findByText('Hệ thống gặp sự cố. Vui lòng thử lại.');
    expect(screen.queryByText(/chưa rõ thao tác/)).toBeNull();
    expect(screen.queryByText(/internal marker/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Kiểm tra lại kết nối' })).toBeTruthy();
  });

  it.each([
    [429, 'RATE_LIMITED', 'Vui lòng chờ trước khi đăng nhập lại.'],
    [503, 'INTERNAL', 'Hệ thống gặp sự cố, chưa rõ thao tác đã được ghi hay chưa'],
  ] as const)(
    'shows login HTTP %s without exposing internal 5xx text',
    async (status, code, message) => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async (request: Request) =>
          request.method === 'GET'
            ? fail(401, 'UNAUTHENTICATED')
            : fail(status, code, status === 429 ? message : 'synthetic internal marker'),
        ),
      );
      render(<App />);
      await fillLogin();
      await screen.findByText(message);
      expect(screen.queryByText(/internal marker/)).toBeNull();
    },
  );

  it('shows validation beside the identified login field', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (request: Request) =>
        request.method === 'GET'
          ? fail(401, 'UNAUTHENTICATED')
          : json(
              {
                code: 'BAD_REQUEST',
                title: 'Dữ liệu chưa hợp lệ',
                errors: [{ field: 'login_id', code: 'is_string' }],
              },
              400,
            ),
      ),
    );
    render(<App />);
    await fillLogin();
    await screen.findByText('Vui lòng kiểm tra tên đăng nhập.');
    const input = screen.getByLabelText('Tên đăng nhập');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(input.getAttribute('aria-describedby')!)?.textContent).toBe(
      'Vui lòng kiểm tra tên đăng nhập.',
    );
    expect(screen.getByLabelText('Mật khẩu').getAttribute('aria-invalid')).toBeNull();
    // Focus moves in an effect after the alert renders; do not assert it synchronously.
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('alert')));
  });

  it('uses server text for an unmapped business code rather than losing the explanation', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (request: Request) =>
        pathname(request).endsWith('/logout')
          ? fail(409, 'CREDIT_ALREADY_APPLIED', 'Khoản dư đã được sử dụng.')
          : json(me()),
      ),
    );
    render(<App />);
    await screen.findByRole('heading', { name: 'Trang chủ · Kế toán' });
    fireEvent.click(screen.getByRole('button', { name: 'Đăng xuất' }));
    await screen.findByText('Khoản dư đã được sử dụng.');
  });

  it('retries logout through the UI with the refreshed cookie token', async () => {
    document.cookie = '__Host-sa_csrf=synthetic-old; Path=/; Secure';
    let reads = 0;
    const tokens: (string | null)[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (request: Request) => {
        // The bell of the shell reads its own counter; only session reads matter here.
        if (pathname(request).endsWith('/unread-count')) return json({ unread_count: 0 });
        if (request.method === 'GET') {
          // The home page reads its figures too; only the session reads are counted here.
          if (pathname(request).endsWith('/auth/me') && ++reads === 2)
            document.cookie = '__Host-sa_csrf=synthetic-refreshed; Path=/; Secure';
          return json(me());
        }
        tokens.push(request.headers.get('X-CSRF-Token'));
        return tokens.length === 1
          ? fail(403, 'CSRF_INVALID')
          : new Response(null, { status: 204 });
      }),
    );
    render(<App />);
    await screen.findByRole('heading', { name: 'Trang chủ · Kế toán' });
    fireEvent.click(screen.getByRole('button', { name: 'Đăng xuất' }));
    await screen.findByRole('heading', { name: 'Đăng nhập' });
    expect(tokens).toEqual(['synthetic-old', 'synthetic-refreshed']);
    expect(reads).toBe(2);
  });
});

describe('session API middleware', () => {
  it('explicitly configures credentials instead of relying only on the Request default', async () => {
    const NativeRequest = globalThis.Request;
    const initializers: (RequestInit | undefined)[] = [];
    class InspectRequest extends NativeRequest {
      constructor(input: ConstructorParameters<typeof NativeRequest>[0], init?: RequestInit) {
        super(input, init);
        if (input instanceof NativeRequest) initializers.push(init);
      }
    }
    vi.stubGlobal('Request', InspectRequest);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 204 })),
    );
    await createSessionApi(vi.fn()).logout('1');
    expect(initializers.some((init) => init?.credentials === 'same-origin')).toBe(true);
  });

  it('does not retry a state-changing request under another account after CSRF refresh', async () => {
    const expired = vi.fn();
    let posts = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (request: Request) => {
        if (request.method === 'GET') return json({ ...me(), id: '2' });
        posts++;
        return fail(403, 'CSRF_INVALID');
      }),
    );
    await expect(createSessionApi(expired).logout('1')).rejects.toMatchObject({ status: 401 });
    expect(posts).toBe(1);
    expect(expired).toHaveBeenCalledTimes(1);
  });

  it('restores CSRF from the readable host cookie after a page reload', async () => {
    document.cookie = '__Host-sa_csrf=synthetic-cookie-token; Path=/; Secure; SameSite=Lax';
    const fetcher = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetcher);
    await createSessionApi(vi.fn()).logout('1');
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
    await expect(createSessionApi(expired).logout('1')).rejects.toMatchObject({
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
