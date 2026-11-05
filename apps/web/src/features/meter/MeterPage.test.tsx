import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MeterPage } from './MeterPage';

const mocked = vi.hoisted(() => ({
  user: { id: '1', roles: [{ role_code: 'TECH', scope: 'building' }] },
  get: vi.fn(),
  post: vi.fn(),
}));
vi.mock('../auth/session', () => ({ useSession: () => ({ user: mocked.user }) }));
vi.mock('../auth/session-api', () => ({
  createSessionApi: () => ({ client: { GET: mocked.get, POST: mocked.post } }),
}));

const period = {
  id: '7',
  code: '2026-11',
  cutoff_date: '2026-11-25',
  period_start: '2026-10-26',
  kind: 'regular',
  readings_state: 'open',
};
const meter = { id: '3', building_id: '1', unit_id: '5', kind: 'unit', serial_no: 'WM-A-0101' };
const reading = {
  id: '9',
  meter_id: '3',
  period_id: '7',
  value_m3_x1000: 120500,
  consumption_m3_x1000: 20500,
  reading_kind: 'period_close',
  measured_on: '2026-11-25',
  status: 'recorded',
};

beforeEach(() => {
  vi.clearAllMocks();
  mocked.user = { id: '1', roles: [{ role_code: 'TECH', scope: 'building' }] };
  mocked.get.mockImplementation(async (path: string) => ({
    data: {
      items:
        path === '/billing-periods'
          ? [period]
          : path === '/meters'
            ? [meter]
            : path === '/meter-readings'
              ? [reading]
              : [],
      next_cursor: null,
    },
  }));
  mocked.post.mockResolvedValue({ data: {} });
});
afterEach(cleanup);

const show = () =>
  render(
    <MemoryRouter>
      <MeterPage />
    </MemoryRouter>,
  );

describe('KY-05 meter readings', () => {
  it('does not fetch anything for a resident', () => {
    mocked.user = { id: '2', roles: [{ role_code: 'RESIDENT', scope: 'unit' }] };
    show();
    expect(screen.getByText('Không có quyền xem chỉ số nước')).toBeTruthy();
    expect(mocked.get).not.toHaveBeenCalled();
  });

  it('lists readings with consumption and offers the second check to a technician', async () => {
    show();
    expect(await screen.findByText(/tiêu thụ 20[.,]5/)).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: 'Kiểm lần hai' }));
    await waitFor(() =>
      expect(mocked.post).toHaveBeenCalledWith('/meter-readings/{id}/verify', {
        params: { path: { id: '9' } },
      }),
    );
  });

  it('blocks submit without a photo (FR-MTR-01)', async () => {
    show();
    await screen.findByText('Nhập chỉ số');
    fireEvent.change(await screen.findByLabelText('Đồng hồ'), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText('Số đọc (m³)'), { target: { value: '120.5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu chỉ số' }));
    expect(await screen.findByText('Vui lòng bổ sung ảnh trước khi gửi.')).toBeTruthy();
    expect(mocked.post).not.toHaveBeenCalled();
  });

  it('shows the lock approval only to a BQL head', async () => {
    mocked.user = { id: '3', roles: [{ role_code: 'BQL_HEAD', scope: 'building' }] };
    mocked.get.mockImplementation(async (path: string) => ({
      data: {
        items: path === '/billing-periods' ? [{ ...period, readings_state: 'lock_requested' }] : [],
        next_cursor: null,
      },
    }));
    show();
    expect(await screen.findByRole('button', { name: 'Duyệt khóa chỉ số' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Đề nghị khóa chỉ số' })).toBeNull();
  });
});
