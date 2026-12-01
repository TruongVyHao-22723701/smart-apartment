import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AssetScanPage } from './AssetScanPage';

const mocked = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../auth/session', () => ({
  useSession: () => ({
    user: {
      id: '9',
      login_id: 'x',
      roles: [{ role_code: 'TECH', scope: 'building', building_id: '1', unit_id: null }],
    },
  }),
}));
vi.mock('../auth/session-api', () => ({
  createSessionApi: () => ({ client: { GET: mocked.get, POST: mocked.post } }),
}));

beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(cleanup);

describe('AssetScanPage', () => {
  it('offers the tasks of every page in the typed-code form', async () => {
    const task = (id: string) => ({
      id,
      work_order_id: id,
      asset_name: `Máy ${id}`,
      due_date: '2026-11-02',
      building_id: '1',
    });
    mocked.get.mockImplementation(
      (_path: string, init: { params: { query: { status: string; cursor?: string } } }) => {
        const { status, cursor } = init.params.query;
        if (status === 'overdue')
          return Promise.resolve({ data: { items: [], next_cursor: null } });
        return Promise.resolve({
          data: cursor
            ? { items: [task('2')], next_cursor: null }
            : { items: [task('1')], next_cursor: 'c1' },
        });
      },
    );
    render(
      <MemoryRouter>
        <AssetScanPage />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'QR hỏng: nhập mã thiết bị và ảnh' }));
    await waitFor(() => expect(screen.getByText('Máy 2 · hạn 02/11/2026')).toBeTruthy());
    expect(screen.getByText('Máy 1 · hạn 02/11/2026')).toBeTruthy();
  });

  it.each([
    ['/maintenance/scan', {}],
    ['/maintenance/scan?work_order=7', { work_order_id: '7' }],
  ])('sends the code from %s and opens the work order answered', async (path, asked) => {
    mocked.post.mockResolvedValue({ data: { work_order_id: '7' } });
    render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/maintenance/scan" element={<AssetScanPage />} />
          <Route path="/maintenance/work-orders/:id" element={<p>Đã mở công việc</p>} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.change(screen.getByLabelText('Nhập chuỗi mã QR'), {
      target: { value: 'ma-thu-nghiem' },
    });
    fireEvent.submit(screen.getByLabelText('Nhập chuỗi mã QR').closest('form')!);
    await waitFor(() => expect(screen.getByText('Đã mở công việc')).toBeTruthy());
    expect(mocked.post).toHaveBeenCalledWith('/asset-scans', {
      body: { token: 'ma-thu-nghiem', ...asked },
    });
  });
});
