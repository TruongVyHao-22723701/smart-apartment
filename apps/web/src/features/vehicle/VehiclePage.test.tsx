import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VehiclePage } from './VehiclePage';

const mocked = vi.hoisted(() => ({
  user: null as unknown,
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
}));
vi.mock('../auth/session', () => ({ useSession: () => ({ user: mocked.user }) }));
vi.mock('../auth/session-api', () => ({
  createSessionApi: () => ({
    client: { GET: mocked.get, POST: mocked.post, PATCH: mocked.patch },
  }),
}));

const role = (role_code: string, unit_id: string | null = null) => ({
  role_code,
  scope: unit_id ? 'unit' : 'building',
  building_id: '1',
  unit_id,
});
const as = (...roles: ReturnType<typeof role>[]) => {
  mocked.user = { id: '9', login_id: 'x', roles };
};
const pending = {
  id: '5',
  unit_id: '11',
  unit_code: 'A-0101',
  building_id: '1',
  residency_id: '3',
  vehicle_type: 'motorbike',
  plate_no: '59A-123.45',
  status: 'pending',
  valid_from: '2026-11-02',
  valid_to: null,
  warning_note: 'Biển số đã được đăng ký ở căn khác: Hành chính cần xác minh.',
  card_status: null,
  cards: [],
  created_at: '2026-11-02T03:00:00Z',
};
const active = { ...pending, id: '6', status: 'active', warning_note: null };

const renderPage = () =>
  render(
    <MemoryRouter>
      <VehiclePage />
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

describe('UF-H2 Hành chính', () => {
  it('shows the warning, approves and refuses with a reason', async () => {
    as(role('ADMIN_CSKH'));
    mocked.get.mockResolvedValue({ data: { items: [pending], next_cursor: null } });
    mocked.post.mockResolvedValue({ data: pending });
    renderPage();
    expect(await screen.findByText('59A-123.45')).toBeTruthy();
    expect(screen.getByText(/căn khác/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Duyệt' }));
    await waitFor(() =>
      expect(mocked.post).toHaveBeenCalledWith('/vehicles/{id}/approve', {
        params: { path: { id: '5' } },
      }),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Từ chối' }));
    fireEvent.change(await screen.findByLabelText(/Lý do/), { target: { value: 'Thiếu giấy tờ' } });
    fireEvent.click(screen.getByRole('button', { name: /Xác nhận|Từ chối xe|Gửi/ }));
    await waitFor(() =>
      expect(mocked.post).toHaveBeenCalledWith('/vehicles/{id}/end', {
        params: { path: { id: '5' } },
        body: { reason: 'Thiếu giấy tờ' },
      }),
    );
  });

  it('issues a card for an active vehicle', async () => {
    as(role('BQL_HEAD'));
    mocked.get.mockResolvedValue({ data: { items: [active], next_cursor: null } });
    mocked.post.mockResolvedValue({ data: {} });
    renderPage();
    await screen.findByText('59A-123.45');
    const issue = screen.getByRole('button', { name: 'Cấp thẻ' }) as HTMLButtonElement;
    expect(issue.disabled).toBe(true); // needs a card number first
    fireEvent.change(screen.getByLabelText('Số thẻ'), { target: { value: 'TH-0001' } });
    fireEvent.click(issue);
    await waitFor(() =>
      expect(mocked.post).toHaveBeenCalledWith('/cards', {
        body: { kind: 'vehicle_card', vehicle_id: '6', card_no: 'TH-0001' },
      }),
    );
  });
});

describe('UF-G4 guard lookup', () => {
  it('is read only with the minimal columns', async () => {
    as(role('GUARD'));
    mocked.get.mockResolvedValue({
      data: {
        items: [
          {
            id: '6',
            unit_id: '11',
            unit_code: 'A-0101',
            plate_no: '59A-123.45',
            status: 'active',
            card_status: 'issued',
          },
        ],
        next_cursor: null,
      },
    });
    renderPage();
    expect(await screen.findByText('59A-123.45')).toBeTruthy();
    expect(screen.getByText('Chỉ xem: không có chức năng sửa hoặc xóa.')).toBeTruthy();
    expect(screen.getByText('Đang cấp')).toBeTruthy();
    for (const name of ['Duyệt', 'Từ chối', 'Ngừng xe', 'Cấp thẻ', 'Khóa', 'Báo mất']) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
    expect(screen.queryByText('Đăng ký xe')).toBeNull();
  });

  it('shows an empty state', async () => {
    as(role('GUARD'));
    mocked.get.mockResolvedValue({ data: { items: [], next_cursor: null } });
    renderPage();
    expect(await screen.findByText(/Không tìm thấy xe đang hiệu lực/)).toBeTruthy();
  });
});

describe('UF-R8 resident', () => {
  it('shows printed unit codes in the unit picker', async () => {
    as(role('RESIDENT', '11'), role('RESIDENT', '12'));
    mocked.get.mockImplementation((path: string) =>
      Promise.resolve({
        data:
          path === '/units'
            ? {
                items: [
                  { id: '11', building_id: '1', code: 'A-0101' },
                  { id: '12', building_id: '1', code: 'A-0102' },
                ],
                next_cursor: null,
              }
            : { items: [], next_cursor: null },
      }),
    );
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Đăng ký xe' }));
    expect(await screen.findByRole('option', { name: 'Căn A-0102' })).toBeTruthy();
    expect(screen.queryByRole('option', { name: 'Căn 12' })).toBeNull();
  });

  it('registers a vehicle on their own unit', async () => {
    as(role('RESIDENT', '11'));
    mocked.get.mockResolvedValue({ data: { items: [], next_cursor: null } });
    mocked.post.mockResolvedValue({ data: pending });
    renderPage();
    await screen.findByText(/Chưa có xe nào/);
    // The form is behind a button so the list stays on the first screen (UX-9).
    expect(screen.queryByLabelText('Biển số', { selector: 'input[required]' })).toBeNull();
    const opener = screen.getByRole('button', { name: 'Đăng ký xe' });
    opener.focus();
    fireEvent.click(opener);
    fireEvent.click(screen.getByRole('button', { name: 'Gửi đăng ký' }));
    expect(await screen.findByText('Vui lòng nhập biển số.')).toBeTruthy();
    expect(mocked.post).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Biển số', { selector: 'input[required]' }), {
      target: { value: '59A-123.45' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Gửi đăng ký' }));
    await waitFor(() =>
      expect(mocked.post).toHaveBeenCalledWith('/vehicles', {
        body: { unit_id: '11', vehicle_type: 'motorbike', plate_no: '59A-123.45' },
      }),
    );
    expect(await screen.findByText('Đã gửi đăng ký xe, chờ duyệt')).toBeTruthy();
    // The dialog closes on success and focus goes back to the button that opened it.
    await waitFor(() =>
      expect(screen.queryByLabelText('Biển số', { selector: 'input[required]' })).toBeNull(),
    );
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it('keeps the form open and shows the refusal inside it', async () => {
    as(role('RESIDENT', '11'));
    mocked.get.mockResolvedValue({ data: { items: [], next_cursor: null } });
    mocked.post.mockRejectedValue(new Error('boom'));
    renderPage();
    await screen.findByText(/Chưa có xe nào/);
    fireEvent.click(screen.getByRole('button', { name: 'Đăng ký xe' }));
    fireEvent.change(screen.getByLabelText('Biển số', { selector: 'input[required]' }), {
      target: { value: '59A-123.45' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Gửi đăng ký' }));
    await waitFor(() => expect(mocked.post).toHaveBeenCalled());
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByLabelText('Biển số', { selector: 'input[required]' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Quay lại' }));
    await waitFor(() =>
      expect(screen.queryByLabelText('Biển số', { selector: 'input[required]' })).toBeNull(),
    );
  });

  it('has no approve controls', async () => {
    as(role('RESIDENT', '11'));
    mocked.get.mockResolvedValue({ data: { items: [active], next_cursor: null } });
    renderPage();
    await screen.findByText('59A-123.45');
    expect(screen.queryByRole('button', { name: 'Duyệt' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Yêu cầu thẻ' })).toBeTruthy();
  });
});

describe('no role', () => {
  it('shows the permission state', () => {
    as(role('TECH'));
    renderPage();
    expect(screen.getByText('Không có quyền xem xe và thẻ')).toBeTruthy();
  });
});
