import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IncidentCenterPage } from './IncidentCenterPage';

// Flagship F3: the board shows clusters with reasons; only CSKH gets the one-tap actions.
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

const as = (role_code: string) => {
  mocked.user = { id: '9', roles: [{ role_code, building_id: null, unit_id: null }] };
};
const ticket = (id: string, unit: string) => ({
  ticket_id: id,
  unit_code: unit,
  status: 'new',
  created_at: '2026-12-06T02:00:00Z',
  due_at: null,
  excerpt: 'Nhà mình mất nước từ sáng',
  category: 'water',
  priority_selected: 'high',
  ai_category: 'water',
  ai_confidence: 0.97,
  similarity: 0.25,
  emergency: false,
});
const board = {
  mode: 'ai',
  generated_at: '2026-12-06T04:00:00Z',
  summary: { open_tickets: 3, clusters: 1, at_risk: 0, grouped_tickets: 2 },
  items: [
    {
      kind: 'cluster',
      key: 'c1',
      cluster_id: '1',
      building_id: '1',
      title: 'Cấp thoát nước: 2 hộ cùng báo (tầng 2)',
      category: 'water',
      households: 2,
      origin: 'ai',
      ai_priority: 'high',
      score: 90,
      reasons: ['2 hộ cùng báo'],
      grouping: '2 phản ánh từ 2 hộ, cùng nhóm Cấp thoát nước, cùng tòa, gửi trong 1 giờ',
      risk: { level: 'low', ratio: 0.1, target_hours: 24, basis: 'default', reason: 'Đã dùng 10%' },
      suggestion: { category: 'water', priority: 'high' },
      opened_at: '2026-12-06T02:00:00Z',
      tickets: [ticket('31', 'A-0201'), ticket('32', 'A-0202')],
    },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  mocked.get.mockImplementation(async (path: string) =>
    path === '/ai/incident-center/board' ? { data: board } : { data: { items: [] } },
  );
  mocked.patch.mockResolvedValue({ data: {} });
  mocked.post.mockResolvedValue({ data: {} });
});
afterEach(cleanup);

const renderPage = () =>
  render(
    <MemoryRouter>
      <IncidentCenterPage />
    </MemoryRouter>,
  );

describe('incident center board', () => {
  it('CSKH accepts the suggestion for every report of the cluster in one tap', async () => {
    as('ADMIN_CSKH');
    renderPage();
    expect(await screen.findByText('Cấp thoát nước: 2 hộ cùng báo (tầng 2)')).toBeTruthy();
    expect(screen.getByText(/cùng nhóm Cấp thoát nước, cùng tòa/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Chấp nhận gợi ý/ }));
    await waitFor(() => expect(mocked.patch).toHaveBeenCalledTimes(2));
    expect(mocked.patch).toHaveBeenCalledWith(
      '/tickets/{id}',
      expect.objectContaining({
        params: { path: { id: '31' } },
        body: { scope: 'internal', category: 'water', priority: 'high' },
      }),
    );
    fireEvent.click(screen.getAllByRole('button', { name: 'Tách khỏi cụm' })[1]!);
    await waitFor(() =>
      expect(mocked.post).toHaveBeenCalledWith(
        '/ai/incident-center/clusters/{id}/detach',
        expect.objectContaining({ body: { ticket_id: '32' } }),
      ),
    );
  });

  it('emergency report shows "Khẩn cấp" and a link instead of AI actions', async () => {
    as('ADMIN_CSKH');
    const emergency = {
      ...board.items[0]!,
      kind: 'single',
      key: 't9',
      cluster_id: null,
      ai_priority: 'normal',
      reasons: ['Báo khẩn cấp: xử lý ngoài AI'],
      tickets: [{ ...ticket('41', 'A-0301'), emergency: true }],
    };
    mocked.get.mockImplementation(async (path: string) =>
      path === '/ai/incident-center/board'
        ? { data: { ...board, items: [emergency] } }
        : { data: { items: [] } },
    );
    renderPage();
    expect(await screen.findByText('Khẩn cấp')).toBeTruthy();
    expect(screen.queryByText('Bình thường')).toBeNull();
    expect(screen.queryByRole('button', { name: /Chấp nhận gợi ý/ })).toBeNull();
    expect(screen.queryByLabelText(/Sửa nhóm phản ánh #41/)).toBeNull();
    expect(screen.getByText(/xử lý ngoài AI: mở phản ánh để tiếp nhận/)).toBeTruthy();
    const open = screen.getByRole('link', { name: 'Mở phản ánh để xử lý' });
    expect(open.getAttribute('href')).toBe('/tickets/41');
  });

  it('BQL head sees the board without actions; other roles are turned away', async () => {
    as('BQL_HEAD');
    renderPage();
    expect(await screen.findByText('Cấp thoát nước: 2 hộ cùng báo (tầng 2)')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Chấp nhận gợi ý/ })).toBeNull();
    cleanup();
    as('TECH');
    renderPage();
    expect(screen.getByText('Trang này dành cho CSKH và Trưởng Ban quản lý.')).toBeTruthy();
  });
});
