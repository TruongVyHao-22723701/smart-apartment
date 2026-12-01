import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { createSessionApi } from '../auth/session-api';
import { UnreadSummary } from './UnreadSummary';

afterEach(cleanup);
const show = (get: ReturnType<typeof vi.fn>) =>
  render(
    <MemoryRouter>
      <UnreadSummary
        api={{ client: { GET: get } } as unknown as ReturnType<typeof createSessionApi>}
      />
    </MemoryRouter>,
  );

describe('UnreadSummary', () => {
  it('shows the unread count, at most three titles and the inbox link', async () => {
    const items = [1, 2, 3, 4].map((i) => ({ id: String(i), kind: 'general', title: `Tin ${i}` }));
    const get = vi.fn().mockResolvedValue({ data: { items, unread_count: 4 } });
    show(get);
    expect(await screen.findByText('4 thông báo chưa đọc')).toBeTruthy();
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByRole('link', { name: 'Xem tất cả thông báo' }).getAttribute('href')).toBe(
      '/notices',
    );
    expect(get).toHaveBeenCalledWith('/me/notifications', expect.anything());
  });

  it('says so when nothing is unread', async () => {
    show(vi.fn().mockResolvedValue({ data: { items: [], unread_count: 0 } }));
    expect(await screen.findByText('Không có thông báo chưa đọc.')).toBeTruthy();
  });

  it('offers a retry after a failure or an unexpected answer', async () => {
    const get = vi
      .fn()
      .mockResolvedValueOnce({ data: { items: [] } })
      .mockResolvedValue({ data: { items: [], unread_count: 0 } });
    show(get);
    fireEvent.click(await screen.findByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('Không có thông báo chưa đọc.')).toBeTruthy();
  });
});
