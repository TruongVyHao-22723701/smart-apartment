import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccessPassPage } from './AccessPassPage';

const mocked = vi.hoisted(() => ({ user: null as unknown, get: vi.fn(), post: vi.fn() }));
vi.mock('../auth/session', () => ({ useSession: () => ({ user: mocked.user }) }));
vi.mock('../auth/session-api', () => ({
  createSessionApi: () => ({ client: { GET: mocked.get, POST: mocked.post } }),
}));

const as = (role_code: string, unit_id: string | null = null) => {
  mocked.user = {
    id: '9',
    login_id: 'x',
    roles: [{ role_code, scope: unit_id ? 'unit' : 'building', building_id: '1', unit_id }],
  };
};
const pass = {
  id: '5',
  unit_id: '11',
  building_id: '1',
  kind: 'guest',
  guest_label: 'Khách thử',
  valid_from: '2026-11-02T03:00:00Z',
  valid_until: '2026-11-03T03:00:00Z',
  max_uses: 2,
  remaining_uses: 2,
  gate_id: null,
  status: 'active',
  revoked_at: null,
  revoke_reason: null,
};
const TOKEN = ['AbCdEfGhIj', 'KlMnOpQrStUv'].join('');
const GATES = [
  { id: '3', building_id: '1', code: 'G1', name: 'Cổng chính' },
  { id: '4', building_id: '1', code: 'G2', name: 'Cổng hầm xe' },
];
/** GET mock that answers by path: passes, move requests and gates. */
const serve = (passes: unknown, moves: unknown[] = []) =>
  mocked.get.mockImplementation((path: string) =>
    Promise.resolve({
      data:
        path === '/gates'
          ? { items: GATES }
          : path === '/move-requests'
            ? { enabled: true, items: moves, next_cursor: null }
            : passes,
    }),
  );
const renderPage = () =>
  render(
    <MemoryRouter>
      <AccessPassPage />
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});
afterEach(cleanup);

describe('UF-R5 resident', () => {
  it('creates a pass with an Idempotency-Key and shows the QR and the code once', async () => {
    as('RESIDENT', '11');
    serve({ enabled: true, items: [], next_cursor: null });
    mocked.post.mockResolvedValue({ data: { ...pass, token: TOKEN } });
    renderPage();
    // The form sits behind a button so the list stays on the first screen (UX-9).
    fireEvent.click(await screen.findByRole('button', { name: 'Tạo QR mới' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Tạo QR' }));
    await waitFor(() => expect(mocked.post).toHaveBeenCalledTimes(1));
    const [path, init] = mocked.post.mock.calls[0] as [
      string,
      { body: unknown; params: { header: Record<string, string> } },
    ];
    expect(path).toBe('/access-passes');
    expect(init.body).toEqual({ unit_id: '11', kind: 'guest' });
    expect(init.params.header['Idempotency-Key']).toMatch(/[0-9a-f-]{36}/);
    expect(await screen.findByRole('img', { name: /Mã QR/ })).toBeTruthy();
    expect(screen.getByText(TOKEN)).toBeTruthy();
    // The new code takes the focus, so it cannot be missed above the form.
    expect(document.activeElement?.textContent).toBe('QR vừa tạo');
    expect(screen.getByRole('button', { name: /Tải ảnh QR/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Đã lưu mã/ }));
    expect(screen.queryByText(TOKEN)).toBeNull();
  });

  it('offers earlier guests and plates, and sends chosen hours, uses and headcount', async () => {
    as('RESIDENT', '11');
    serve({
      enabled: true,
      items: [{ ...pass, guest_plate: '51F-678.90', visit_purpose: 'Thăm người thân' }],
      next_cursor: null,
    });
    mocked.post.mockResolvedValue({ data: { ...pass, token: TOKEN } });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Tạo QR mới' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Khách thử' }));
    fireEvent.click(screen.getByRole('button', { name: '51F-678.90' }));
    fireEvent.click(screen.getByRole('button', { name: 'Giao hàng' }));
    fireEvent.change(screen.getByLabelText('Hạn (giờ)'), { target: { value: '4' } });
    fireEvent.change(screen.getByLabelText('Số lượt vào'), { target: { value: '2' } });
    fireEvent.click(
      screen.getByRole('button', { name: 'Tăng: Số người đi cùng (không bắt buộc)' }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Tăng: Số người đi cùng (không bắt buộc)' }),
    );
    fireEvent.click(screen.getAllByRole('button', { name: 'Tạo QR' })[0] as HTMLElement);
    await waitFor(() => expect(mocked.post).toHaveBeenCalledTimes(1));
    const [, init] = mocked.post.mock.calls[0] as [string, { body: unknown }];
    expect(init.body).toEqual({
      unit_id: '11',
      kind: 'guest',
      guest_label: 'Khách thử',
      guest_plate: '51F-678.90',
      guest_count: 2,
      visit_purpose: 'Giao hàng',
      valid_hours: 4,
      uses: 2,
    });
  });

  it('lets the resident pick a gate of the building; no choice sends no gate', async () => {
    as('RESIDENT', '11');
    serve({ enabled: true, items: [], next_cursor: null });
    mocked.post.mockResolvedValue({ data: { ...pass, gate_id: '4', token: TOKEN } });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Tạo QR mới' }));
    await screen.findAllByRole('option', { name: 'Cổng hầm xe' });
    const select = screen.getAllByLabelText('Cổng')[0] as HTMLElement; // the pass form comes first

    expect(mocked.get).toHaveBeenCalledWith(
      '/gates',
      expect.objectContaining({ params: { query: { unit_id: '11' } } }),
    );
    fireEvent.change(select, { target: { value: '4' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Tạo QR' })[0] as HTMLElement);
    await waitFor(() => expect(mocked.post).toHaveBeenCalledTimes(1));
    const [, init] = mocked.post.mock.calls[0] as [string, { body: unknown }];
    expect(init.body).toEqual({ unit_id: '11', kind: 'guest', gate_id: '4' });
  });

  it('revokes its own pass without a reason', async () => {
    as('RESIDENT', '11');
    serve({ enabled: true, items: [pass], next_cursor: null });
    mocked.post.mockResolvedValue({ data: { ...pass, status: 'revoked' } });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Thu hồi' }));
    await waitFor(() =>
      expect(mocked.post).toHaveBeenCalledWith(
        '/access-passes/{id}/revoke',
        expect.objectContaining({
          params: expect.objectContaining({ path: { id: '5' } }),
          body: {},
        }),
      ),
    );
  });

  it('hides the form when the feature is off and says so', async () => {
    as('RESIDENT', '11');
    serve({ enabled: false, items: [], next_cursor: null });
    renderPage();
    expect(await screen.findByText(/đang tắt/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Tạo QR mới' })).toBeNull();
  });
});

describe('UF-B13 BQL head', () => {
  it('revokes only with a reason', async () => {
    as('BQL_HEAD');
    serve({ enabled: true, items: [pass], next_cursor: null });
    mocked.post.mockResolvedValue({ data: { ...pass, status: 'revoked' } });
    renderPage();
    expect(screen.queryByRole('button', { name: 'Tạo QR mới' })).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: 'Thu hồi' }));
    fireEvent.change(await screen.findByLabelText(/Lý do/), { target: { value: 'Khách gây rối' } });
    fireEvent.click(screen.getByRole('button', { name: /Xác nhận|Gửi/ }));
    await waitFor(() =>
      expect(mocked.post).toHaveBeenCalledWith(
        '/access-passes/{id}/revoke',
        expect.objectContaining({ body: { reason: 'Khách gây rối' } }),
      ),
    );
  });

  it('gives Hành chính no revoke button and a staff page title (QA-25, FR-QR-06)', async () => {
    as('ADMIN_CSKH');
    serve({ enabled: true, items: [pass], next_cursor: null });
    renderPage();
    expect(await screen.findByText('Khách thử')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Thu hồi' })).toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: 'QR ra vào trong tòa' })).toBeTruthy();
  });

  it('refuses a guard', () => {
    as('GUARD');
    renderPage();
    expect(screen.getByText(/Không có quyền/)).toBeTruthy();
  });
});
