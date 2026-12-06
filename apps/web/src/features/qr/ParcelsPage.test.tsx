import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ParcelsPage } from './ParcelsPage';

const mocked = vi.hoisted(() => ({
  roles: [{ role_code: 'GUARD', scope: 'building', building_id: '1' }] as {
    role_code: string;
    scope: string;
    building_id?: string;
  }[],
  get: vi.fn(),
  post: vi.fn(),
}));
vi.mock('../auth/session', () => ({
  useSession: () => ({ user: { id: '1', roles: mocked.roles } }),
}));
vi.mock('../auth/session-api', () => ({
  createSessionApi: () => ({ client: { GET: mocked.get, POST: mocked.post } }),
}));

const parcel = {
  id: '7',
  building_id: '1',
  unit_id: '11',
  unit_label: 'A-101',
  description: 'Thung hang thu',
  status: 'waiting',
  received_at: '2026-12-06T03:00:00Z',
  delivered_at: null,
  receiver_name: null,
  pickup_code: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocked.roles = [{ role_code: 'GUARD', scope: 'building', building_id: '1' }];
  mocked.get.mockImplementation(async (path: string) => ({
    data:
      path === '/units'
        ? { items: [{ id: '11', code: 'A-101' }], next_cursor: null }
        : { items: [parcel], next_cursor: null },
  }));
  mocked.post.mockResolvedValue({ data: parcel });
});
afterEach(cleanup);

describe('G8 parcels', () => {
  it('lets the guard record a parcel and hand one over with the code', async () => {
    render(<ParcelsPage />);
    await screen.findByText(/Thung hang thu/);
    fireEvent.change(await screen.findByLabelText('Căn'), { target: { value: '11' } });
    fireEvent.change(screen.getByLabelText('Hàng gì'), { target: { value: 'Goi nho' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ghi nhận và báo cư dân' }));
    await waitFor(() =>
      expect(mocked.post).toHaveBeenCalledWith('/parcels', {
        body: { unit_id: '11', description: 'Goi nho' },
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Giao bưu phẩm' }));
    fireEvent.change(screen.getByLabelText('Mã nhận (cư dân đọc)'), {
      target: { value: '123456' },
    });
    fireEvent.change(screen.getByLabelText('Tên người đến nhận'), { target: { value: 'Nguoi A' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận đã giao' }));
    await waitFor(() =>
      expect(mocked.post).toHaveBeenCalledWith('/parcels/{id}/deliver', {
        params: { path: { id: '7' } },
        body: { pickup_code: '123456', receiver_name: 'Nguoi A' },
      }),
    );
  });

  it('shows a resident the pickup code and no record form', async () => {
    mocked.roles = [{ role_code: 'RESIDENT', scope: 'unit', building_id: '1' }];
    mocked.get.mockResolvedValue({
      data: { items: [{ ...parcel, pickup_code: '654321' }], next_cursor: null },
    });
    render(<ParcelsPage />);
    await screen.findByText('Mã nhận: 654321');
    expect(screen.queryByRole('button', { name: 'Giao bưu phẩm' })).toBeNull();
    expect(screen.queryByLabelText('Hàng gì')).toBeNull();
  });
});
