import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiProblem } from '../../app/problems';
import { AmenityPage } from './AmenityPage';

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
const court = { id: '5', name: 'Sân cầu lông', building_id: '1', open_state: 'open', rule: null };
const slot = {
  start_at: '2099-11-10T11:00:00.000Z',
  end_at: '2099-11-10T12:00:00.000Z',
  available: true,
  remaining: null,
};
const booking = {
  id: '77',
  amenity_id: '5',
  unit_id: '11',
  unit_code: 'A-0101',
  building_id: '1',
  start_at: slot.start_at,
  end_at: slot.end_at,
  guests: 0,
  status: 'confirmed',
  cancelled_at: null,
};
const serve = (bookings: unknown[]) =>
  mocked.get.mockImplementation((path: string) =>
    Promise.resolve({
      data:
        path === '/amenities'
          ? { items: [court] }
          : path === '/amenity-bookings'
            ? { items: bookings, next_cursor: null }
            : {
                amenity_id: '5',
                date: '2099-11-10',
                mode: 'slot',
                open_state: 'open',
                slots: [slot, { ...slot, start_at: '2099-11-10T12:00:00.000Z', available: false }],
              },
    }),
  );
const renderPage = () =>
  render(
    <MemoryRouter>
      <AmenityPage />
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

describe('UF-R7 resident', () => {
  it('books a free slot once and reuses the key when the result is unknown', async () => {
    as('RESIDENT', '11');
    serve([]);
    mocked.post
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue({ data: { id: '77', status: 'confirmed' } });
    renderPage();
    const [free, full] = await screen.findAllByRole('radio');
    expect((full as HTMLInputElement).disabled).toBe(true);
    fireEvent.click(free!);
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận đặt' }));
    await screen.findByRole('alert');
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận đặt' }));
    await screen.findByText('Đã đặt chỗ thành công.');
    const calls = mocked.post.mock.calls as [
      string,
      { body: unknown; params: { header: Record<string, string> } },
    ][];
    expect(calls).toHaveLength(2);
    expect(calls[0]![1].body).toEqual({
      amenity_id: '5',
      unit_id: '11',
      start_at: slot.start_at,
      end_at: slot.end_at,
      guests: 0,
    });
    expect(calls[1]![1].params.header['Idempotency-Key']).toBe(
      calls[0]![1].params.header['Idempotency-Key'],
    );
  });

  it('shows the server refusal and cancels an own booking after confirmation', async () => {
    as('RESIDENT', '11');
    serve([booking]);
    mocked.post
      .mockRejectedValueOnce(
        new ApiProblem(409, 'SLOT_TAKEN', { message: 'Khung giờ vừa được đặt, chọn khung khác' }),
      )
      .mockResolvedValue({ data: booking });
    renderPage();
    fireEvent.click((await screen.findAllByRole('radio'))[0]!);
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận đặt' }));
    await screen.findByText('Khung giờ vừa được đặt, chọn khung khác');
    fireEvent.click(await screen.findByRole('button', { name: 'Hủy lượt' }));
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận' }));
    await screen.findByText('Đã hủy lượt đặt.');
    expect(mocked.post.mock.calls[1]![0]).toBe('/amenity-bookings/{id}/cancel');
    expect(screen.queryByText('Tham khảo công nợ')).toBeNull();
  });
});

describe('UF-B9 head', () => {
  it('previews what closing cancels, requires a reason and shows the debt note', async () => {
    as('BQL_HEAD');
    serve([{ ...booking, debt_warning: true }]);
    mocked.post.mockResolvedValue({
      data: { id: '5', open_state: 'maintenance', cancelled_bookings: 1 },
    });
    renderPage();
    await screen.findByText('Căn đang nợ phí (không chặn đặt)');
    expect(screen.queryByRole('button', { name: 'Hủy lượt' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Xác nhận đặt' })).toBeNull();
    expect(screen.getByText('A-0101')).toBeTruthy();
    expect(screen.getByText('Đang mở')).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: 'Đóng để bảo trì: Sân cầu lông' }));
    await screen.findByText(/Đóng sẽ hủy 1 lượt đặt sắp tới/);
    fireEvent.click(screen.getByRole('button', { name: 'Đóng tiện ích' }));
    expect(mocked.post).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/Lý do/), { target: { value: 'Sửa sàn' } });
    fireEvent.click(screen.getByRole('button', { name: 'Đóng tiện ích' }));
    await screen.findByText('Đã đóng Sân cầu lông, hủy 1 lượt đặt.');
    expect((mocked.post.mock.calls[0]![1] as { body: unknown }).body).toEqual({
      closed: true,
      reason: 'Sửa sàn',
    });
  });
});

describe('QA-34 shared amenity', () => {
  it('gives a building head no close button on a project-wide amenity', async () => {
    as('BQL_HEAD');
    mocked.get.mockImplementation((path: string) =>
      Promise.resolve({
        data:
          path === '/amenities'
            ? { items: [{ ...court, id: '6', name: 'Hồ bơi chung', building_id: null }] }
            : { items: [], next_cursor: null },
      }),
    );
    renderPage();
    expect(await screen.findByText('Hồ bơi chung')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Đóng để bảo trì/ })).toBeNull();
    expect(screen.getByText(/chỉ Trưởng BQL toàn dự án/)).toBeTruthy();
  });
});

describe('QA-35 flat codes', () => {
  it('names the flats to choose from by their printed code', async () => {
    mocked.user = {
      id: '9',
      login_id: 'x',
      roles: ['11', '12'].map((unit_id) => ({
        role_code: 'RESIDENT',
        scope: 'unit',
        building_id: '1',
        unit_id,
      })),
    };
    serve([]);
    const base = mocked.get.getMockImplementation()!;
    mocked.get.mockImplementation((path: string) =>
      path === '/units'
        ? Promise.resolve({ data: { items: [{ id: '11', code: 'A-0101' }], next_cursor: null } })
        : (base(path) as Promise<unknown>),
    );
    renderPage();
    expect(await screen.findByRole('option', { name: 'Căn A-0101' })).toBeTruthy();
    // A flat the server does not name keeps its number.
    expect(screen.getByRole('option', { name: 'Căn 12' })).toBeTruthy();
  });
});

describe('QA-31 configurer', () => {
  it('adds an amenity and a rule without asking for bookings', async () => {
    as('SYSADMIN');
    mocked.get.mockImplementation((path: string) =>
      Promise.resolve({ data: { items: path === '/amenities' ? [court] : [] } }),
    );
    mocked.post.mockResolvedValue({ data: { ...court, id: '5' } });
    renderPage();
    fireEvent.change(await screen.findByLabelText('Tên tiện ích'), {
      target: { value: 'Phòng gym' },
    });
    fireEvent.change(screen.getByLabelText('Mã tòa'), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Thêm tiện ích' }));
    await screen.findByText(/Đã thêm tiện ích Phòng gym/);
    expect(mocked.post.mock.calls[0]![1]).toMatchObject({
      body: { name: 'Phòng gym', building_id: '1' },
      params: { header: { 'Idempotency-Key': expect.any(String) } },
    });

    fireEvent.change(await screen.findByLabelText('Cách đặt'), { target: { value: 'capacity' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu quy định' }));
    await screen.findByText('Vui lòng nhập sức chứa.');
    fireEvent.change(screen.getByLabelText('Sức chứa mỗi khung'), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu quy định' }));
    await screen.findByText('Đã lưu quy định mới.');
    const [path, init] = mocked.post.mock.calls[1] as [string, { body: unknown }];
    expect(path).toBe('/amenities/{id}/rules');
    expect(init.body).toEqual({
      effective_from: expect.any(String),
      mode: 'capacity',
      open_time: '06:00',
      close_time: '22:00',
      requires_approval: false,
      slot_minutes: 60,
      capacity: 10,
      buffer_minutes: 0,
    });
    expect(mocked.get.mock.calls.some(([p]) => p === '/amenity-bookings')).toBe(false);
  });
});

describe('UF-H5 clerk', () => {
  it('approves a requested booking', async () => {
    as('ADMIN_CSKH');
    serve([{ ...booking, status: 'requested' }]);
    mocked.post.mockResolvedValue({ data: booking });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Duyệt' }));
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận' }));
    await waitFor(() =>
      expect(mocked.post.mock.calls[0]![0]).toBe('/amenity-bookings/{id}/approve'),
    );
  });
});
