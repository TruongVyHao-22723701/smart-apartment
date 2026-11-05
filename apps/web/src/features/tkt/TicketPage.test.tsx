import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TicketPage } from './TicketPage';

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
const base = {
  id: '5',
  building_id: '1',
  unit_id: '11',
  location_text: null,
  description: 'Vòi nước bếp bị rò',
  category: null,
  priority_selected: null,
  priority: 'normal',
  scope: 'internal',
  status: 'new',
  parent_ticket_id: null,
  external_party: null,
  due_at: null,
  waiting_reason: null,
  waiting_until: null,
  confirm_deadline_at: null,
  reopen_until: null,
  closed_reason: null,
  handover_checked_at: null,
  overdue: false,
  created_at: '2026-11-02T03:00:00Z',
  row_version: 2,
  attachment_file_ids: [],
};
const detail = (over: Record<string, unknown> = {}) => ({
  ...base,
  ...over,
  history: [
    { from_status: null, to_status: 'new', actor_id: '9', reason: null, at: base.created_at },
  ],
  work_orders: [],
});

function serve(list: unknown[], one: unknown) {
  mocked.get.mockImplementation((url: string) =>
    Promise.resolve(
      url === '/tickets'
        ? { data: { items: list, next_cursor: null } }
        : url === '/tickets/{id}'
          ? { data: one }
          : { data: undefined },
    ),
  );
}
const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/tickets" element={<TicketPage />} />
        <Route path="/tickets/:id" element={<TicketPage />} />
      </Routes>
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

describe('UF-R3 cư dân', () => {
  it('lists tickets with Vietnamese status labels and the overdue badge', async () => {
    as(role('RESIDENT', '11'));
    serve([base, { ...base, id: '6', status: 'waiting_material', overdue: true }], null);
    renderAt('/tickets');
    expect(await screen.findByText('#5')).toBeTruthy();
    expect(screen.getAllByText('Mới').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Chờ vật tư').length).toBeGreaterThan(0);
    expect(screen.getByText('Quá hạn')).toBeTruthy();
  });

  it('confirms or reopens while pending_confirm', async () => {
    as(role('RESIDENT', '11'));
    serve([], detail({ status: 'pending_confirm' }));
    mocked.post.mockResolvedValue({ data: base });
    renderAt('/tickets/5');
    fireEvent.click(await screen.findByRole('button', { name: 'Xác nhận hoàn tất' }));
    await waitFor(() =>
      expect(mocked.post).toHaveBeenCalledWith(
        '/tickets/{id}/confirm',
        expect.objectContaining({ params: { path: { id: '5' } } }),
      ),
    );
    expect(screen.getByRole('button', { name: 'Chưa đạt' })).toBeTruthy();
  });

  it('shows reopen on closed only before reopen_until', async () => {
    as(role('RESIDENT', '11'));
    const soon = new Date(Date.now() + 86_400_000).toISOString();
    serve([], detail({ status: 'closed', reopen_until: soon }));
    renderAt('/tickets/5');
    expect(await screen.findByRole('button', { name: 'Chưa đạt' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Xác nhận hoàn tất' })).toBeNull();
    cleanup();
    const past = new Date(Date.now() - 86_400_000).toISOString();
    serve([], detail({ status: 'closed', reopen_until: past }));
    renderAt('/tickets/5');
    await screen.findByText('Chi tiết phản ánh #5');
    expect(screen.queryByRole('button', { name: 'Chưa đạt' })).toBeNull();
  });
});

describe('UF-H3 / UF-Y1 / UF-B8 theo vai trò', () => {
  it('Hành chính sees the triage form, not the technician panel', async () => {
    as(role('ADMIN_CSKH'));
    serve([base], detail());
    renderAt('/tickets/5');
    expect(await screen.findByText('Tiếp nhận và phân loại')).toBeTruthy();
    expect(screen.queryByText('Cập nhật tiến độ')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Xác nhận hoàn tất' })).toBeNull();
  });

  it('Kỹ thuật can start an assigned ticket', async () => {
    as(role('TECH'));
    serve([], detail({ status: 'assigned' }));
    mocked.post.mockResolvedValue({ data: base });
    renderAt('/tickets/5');
    fireEvent.click(await screen.findByRole('button', { name: 'Bắt đầu xử lý' }));
    await waitFor(() =>
      expect(mocked.post).toHaveBeenCalledWith(
        '/tickets/{id}/progress',
        expect.objectContaining({ body: { action: 'start' } }),
      ),
    );
  });

  it('BQL head sees handover check and the report table', async () => {
    as(role('BQL_HEAD'));
    mocked.get.mockImplementation((url: string) =>
      Promise.resolve(
        url === '/reports/tickets'
          ? {
              data: {
                from: '2026-11-02',
                to: '2026-11-08',
                created: 4,
                closed: 3,
                by_category: [],
                by_scope: [],
                avg_resolution_hours: null,
                overdue_open: 1,
                warranty_open: 0,
              },
            }
          : url === '/tickets/{id}'
            ? { data: detail({ status: 'in_progress' }) }
            : { data: { items: [], next_cursor: null } },
      ),
    );
    renderAt('/tickets/5');
    expect(await screen.findByText('Kiểm tra bàn giao')).toBeTruthy();
    expect(await screen.findByText('Phản ánh mới')).toBeTruthy();
  });

  it('denies other roles', () => {
    as(role('GUARD'));
    renderAt('/tickets');
    expect(screen.getByText('Không có quyền xem phản ánh')).toBeTruthy();
  });
});
