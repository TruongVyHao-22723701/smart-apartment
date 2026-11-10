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
    mocked.get.mockResolvedValue({ data: { enabled: true, items: [], next_cursor: null } });
    mocked.post.mockResolvedValue({ data: { ...pass, token: TOKEN } });
    renderPage();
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
    fireEvent.click(screen.getByRole('button', { name: /Đã lưu mã/ }));
    expect(screen.queryByText(TOKEN)).toBeNull();
  });

  it('revokes its own pass without a reason', async () => {
    as('RESIDENT', '11');
    mocked.get.mockResolvedValue({ data: { enabled: true, items: [pass], next_cursor: null } });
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
    mocked.get.mockResolvedValue({ data: { enabled: false, items: [], next_cursor: null } });
    renderPage();
    expect(await screen.findByText(/đang tắt/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Tạo QR' })).toBeNull();
  });
});

describe('UF-B13 BQL head', () => {
  it('revokes only with a reason', async () => {
    as('BQL_HEAD');
    mocked.get.mockResolvedValue({ data: { enabled: true, items: [pass], next_cursor: null } });
    mocked.post.mockResolvedValue({ data: { ...pass, status: 'revoked' } });
    renderPage();
    expect(screen.queryByRole('button', { name: 'Tạo QR' })).toBeNull();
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

  it('refuses a guard', () => {
    as('GUARD');
    renderPage();
    expect(screen.getByText(/Không có quyền/)).toBeTruthy();
  });
});
