import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AlertsPage } from './AlertsPage';
import { ResidentInboxPage } from './ResidentInboxPage';

const mocked = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../auth/session-api', () => ({
  createSessionApi: () => ({ client: { GET: mocked.get, POST: mocked.post } }),
}));

const notice = {
  id: '7',
  kind: 'urgent',
  scope: 'building',
  building_id: '1',
  floor: null,
  unit_id: null,
  title: 'Cắt nước đột xuất',
  body: 'Ngừng cấp nước 2 giờ.',
  status: 'published',
  attachments: [],
  published_at: '2026-11-05T01:00:00Z',
  valid_until: null,
  read_at: null,
};
const alertRow = {
  id: '3',
  kind: 'notice_unread',
  object_type: 'announcement',
  object_id: '7',
  created_at: '2026-11-05T01:00:00Z',
  read_at: null,
};

beforeEach(() => {
  vi.clearAllMocks();
});
/** The inbox also reads the push settings (off here; see PushOptIn.test.tsx). */
const inbox = (items: unknown[]) =>
  mocked.get.mockImplementation(async (path: string) => ({
    data:
      path === '/me/push'
        ? { enabled: false, eligible: false, public_key: null }
        : { items, next_cursor: null },
  }));
afterEach(cleanup);

describe('RS-21 resident inbox', () => {
  it('lists notices and marks one as read', async () => {
    inbox([notice]);
    mocked.post.mockResolvedValue({ data: { read_at: '2026-11-05T02:00:00Z' } });
    render(
      <MemoryRouter>
        <ResidentInboxPage />
      </MemoryRouter>,
    );
    expect(await screen.findByText('Cắt nước đột xuất')).toBeTruthy();
    expect(screen.getByText('1 thông báo chưa đọc')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Đánh dấu đã đọc' }));
    await waitFor(() => expect(screen.getByText('Bạn đã đọc hết thông báo.')).toBeTruthy());
    expect(mocked.post).toHaveBeenCalledWith('/announcements/{id}/read', {
      params: { path: { id: '7' } },
    });
  });

  it('shows an empty state', async () => {
    inbox([]);
    render(
      <MemoryRouter>
        <ResidentInboxPage />
      </MemoryRouter>,
    );
    expect(await screen.findByText(/Chưa có thông báo nào/)).toBeTruthy();
  });
});

describe('staff alerts', () => {
  it('lists unread alerts and removes one after it is read', async () => {
    mocked.get.mockResolvedValue({ data: { items: [alertRow], next_cursor: null } });
    mocked.post.mockResolvedValue({ data: { read_at: '2026-11-05T02:00:00Z' } });
    render(
      <MemoryRouter>
        <AlertsPage />
      </MemoryRouter>,
    );
    expect(await screen.findByText('Thông báo còn người chưa đọc')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Đánh dấu đã đọc' }));
    await waitFor(() => expect(screen.getByText('Không có cảnh báo.')).toBeTruthy());
  });
});
