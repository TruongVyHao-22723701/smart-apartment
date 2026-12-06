import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ContactsPage } from './ContactsPage';

const mocked = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('../auth/session', () => ({
  useSession: () => ({
    user: { id: '1', roles: [{ role_code: 'RESIDENT', scope: 'unit', building_id: '3' }] },
  }),
}));
vi.mock('../auth/session-api', () => ({
  createSessionApi: () => ({ client: { GET: mocked.get } }),
}));

afterEach(cleanup);

describe('G10 management contacts', () => {
  it('shows the configured numbers and hours of the building', async () => {
    mocked.get.mockResolvedValue({
      data: {
        hotline: '1900 0000',
        office_phone: '028 1111 2222',
        office_hours: '08:00-17:00',
        notice: 'Việc khẩn gọi điện thoại trực.',
      },
    });
    render(<ContactsPage />);
    await screen.findByText('1900 0000');
    expect(screen.getByText('028 1111 2222')).toBeTruthy();
    expect(screen.getByText('08:00-17:00')).toBeTruthy();
    expect(mocked.get).toHaveBeenCalledWith(
      '/management-contacts',
      expect.objectContaining({ params: { query: { building_id: '3' } } }),
    );
  });

  it('says so when a value is not configured', async () => {
    mocked.get.mockResolvedValue({
      data: { hotline: null, office_phone: null, office_hours: null, notice: 'x' },
    });
    render(<ContactsPage />);
    expect(await screen.findAllByText('Chưa cập nhật')).toHaveLength(3);
  });
});
