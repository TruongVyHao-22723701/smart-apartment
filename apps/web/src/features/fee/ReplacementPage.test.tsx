import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mapProblem } from '../../app/problems';
import { ReplacementPage } from './ReplacementPage';

const mocked = vi.hoisted(() => ({
  user: { id: '1', roles: [] as { role_code: string; building_id: string | null }[] },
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

const as = (role_code: string) => {
  mocked.user = { id: '1', roles: [{ role_code, building_id: null }] };
};
const summary = (id: string, status: string, batch_id: string | null) => ({
  id,
  unit_id: '11',
  batch_id,
  status,
  total_vnd: 350000,
});
const draft = {
  ...summary('10', 'draft', null),
  version: 2,
  replaces_notice_id: '9',
  reviewed_by: null,
  lines: [{ id: '21', fee_type_name: 'Phí quản lý', amount_vnd: 350000 }],
};

beforeEach(() => {
  vi.clearAllMocks();
  as('ACCOUNTANT');
  mocked.get.mockImplementation(async (path: string) => {
    const data: Record<string, unknown> = {
      '/billing-periods': { items: [{ id: '7', code: '2026-11' }] },
      '/buildings': { items: [{ id: '1', name: 'Tòa A' }] },
      '/units': { items: [{ id: '11', code: 'A-0101' }], next_cursor: null },
      '/fee-notices': {
        items: [summary('9', 'issued', '5'), summary('10', 'draft', null)],
        next_cursor: null,
      },
      '/fee-notices/{id}': draft,
    };
    return { data: data[path] };
  });
  mocked.post.mockResolvedValue({ data: { id: '10' } });
  mocked.patch.mockResolvedValue({ data: draft });
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});
afterEach(cleanup);

const show = () =>
  render(
    <MemoryRouter>
      <ReplacementPage />
    </MemoryRouter>,
  );

describe('DEMO-06 replacement of an uncollected notice', () => {
  it('denies a guard without fetching', () => {
    as('GUARD');
    show();
    expect(screen.getByText('Không có quyền xem: Thay thế thông báo phí')).toBeTruthy();
    expect(mocked.get).not.toHaveBeenCalled();
  });

  it('drafts a replacement with a key and opens it', async () => {
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Lập thay thế #9' }));
    expect(await screen.findByText(/Bản #10 · phiên bản 2 thay cho #9/)).toBeTruthy();
    expect(mocked.post).toHaveBeenCalledWith('/fee-notices/{id}/replacement', {
      params: { path: { id: '9' }, header: { 'Idempotency-Key': expect.any(String) } },
    });
  });

  it('saves a corrected line with a reason, submits and cancels', async () => {
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Mở bản #10' }));
    fireEvent.change(await screen.findByLabelText('Khoản cần sửa'), { target: { value: '21' } });
    fireEvent.change(screen.getByLabelText('Số tiền đúng (đồng)'), {
      target: { value: '300.000' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu số tiền' }));
    expect(screen.getByText('Mỗi khoản sửa cần lý do.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Lý do sửa/), { target: { value: 'Sai diện tích' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu số tiền' }));
    expect(await screen.findByText('Đã lưu số tiền mới.')).toBeTruthy();
    expect(mocked.patch).toHaveBeenCalledWith('/fee-notices/{id}', {
      params: { path: { id: '10' } },
      body: { line_edits: [{ line_id: '21', amount_vnd: 300000, reason: 'Sai diện tích' }] },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Trình duyệt' }));
    expect(await screen.findByText('Đã trình.')).toBeTruthy();
    expect(mocked.post).toHaveBeenCalledWith('/fee-notices/{id}/submit', {
      params: { path: { id: '10' }, header: { 'Idempotency-Key': expect.any(String) } },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Hủy bản này' }));
    fireEvent.change(screen.getByLabelText('Lý do (bắt buộc)'), { target: { value: 'Lập nhầm' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận' }));
    await waitFor(() =>
      expect(mocked.post).toHaveBeenCalledWith('/fee-notices/{id}/cancel', {
        params: { path: { id: '10' }, header: { 'Idempotency-Key': expect.any(String) } },
        body: { reason: 'Lập nhầm' },
      }),
    );
  });

  it('lists notices for a board member who cannot name a building', async () => {
    as('BQT_REP');
    const base = mocked.get.getMockImplementation()!;
    mocked.get.mockImplementation(async (path: string, options?: unknown) => {
      if (['/buildings', '/units', '/reports/debt-aging'].includes(path))
        throw mapProblem(403, {}, 'GET');
      return base(path, options);
    });
    show();
    expect(await screen.findByRole('button', { name: 'Mở bản #10' })).toBeTruthy();
    expect(screen.queryByLabelText('Tòa nhà')).toBeNull();
    expect(mocked.get).toHaveBeenCalledWith('/fee-notices', {
      params: {
        query: { period_id: '7', building_id: undefined, limit: 50, cursor: undefined },
      },
    });
  });
});
