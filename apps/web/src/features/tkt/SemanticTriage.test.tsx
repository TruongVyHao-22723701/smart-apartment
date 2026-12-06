import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TicketPage } from './TicketPage';

// P1-2: category guess while a resident types; guess + "possible duplicate" + merge for Hành chính.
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

const as = (role_code: string, unit_id: string | null = null) => {
  mocked.user = { id: '9', roles: [{ role_code, building_id: '1', unit_id }] };
};
const detail = (status = 'new') => ({
  id: '5',
  building_id: '1',
  unit_id: '11',
  location_text: null,
  description: 'Vòi nước bếp bị rò',
  category: null,
  priority_selected: null,
  priority: 'normal',
  scope: 'internal',
  status,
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
  history: [],
  work_orders: [],
});
const preview = (over: object = {}) => ({
  available: true,
  category: 'water',
  confidence: 0.82,
  alternatives: [
    { category: 'water', confidence: 0.82 },
    { category: 'electric', confidence: 0.1 },
  ],
  reasons: ['rò rỉ', 'vòi'],
  similar_recent: 3,
  similar_window_hours: 2,
  ...over,
});
const triage = (over: object = {}) => ({
  state: 'ready',
  category: 'water',
  confidence: 0.77,
  source: 'lr',
  neighbour_ticket_id: null,
  duplicates: [
    {
      ticket_id: '3',
      similarity: 0.93,
      status: 'new',
      created_at: '2026-11-01T03:00:00Z',
      excerpt: 'Vòi nước bếp nhà tôi chảy suốt',
    },
  ],
  ...over,
});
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
  mocked.get.mockImplementation(async (path: string) => {
    if (path === '/tickets/{id}') return { data: detail() };
    if (path === '/tickets') return { data: { items: [], next_cursor: null } };
    if (path === '/units')
      return { data: { items: [{ id: '11', code: 'A-101', floor: 1 }], next_cursor: null } };
    return { data: undefined };
  });
});
afterEach(cleanup);

async function openCreateAndType(text: string) {
  fireEvent.click(screen.getByRole('button', { name: 'Gửi phản ánh mới' }));
  fireEvent.change(await screen.findByLabelText('Mô tả sự cố'), { target: { value: text } });
}

describe('resident category guess', () => {
  it('shows the guess after typing, and sends the category the resident ends up with', async () => {
    as('RESIDENT', '11');
    mocked.post.mockImplementation(async (path: string) =>
      path === '/ai/ticket-category-preview' ? { data: preview() } : { data: {} },
    );
    renderAt('/tickets');
    await openCreateAndType('Vòi nước trong bếp bị rò rỉ từ sáng');
    expect(
      await screen.findByText('Hệ thống đoán: Nước (82%)', {}, { timeout: 3000 }),
    ).toBeTruthy();
    expect(screen.getByText('Vì nội dung có: “rò rỉ”, “vòi”')).toBeTruthy();
    expect(screen.getByText(/Có 3 phản ánh cùng nhóm ở tòa của bạn trong 2 giờ qua/)).toBeTruthy();
    await waitFor(() =>
      expect((screen.getByLabelText('Nhóm sự cố (có thể đổi)') as HTMLSelectElement).value).toBe(
        'water',
      ),
    );
    fireEvent.change(screen.getByLabelText('Nhóm sự cố (có thể đổi)'), {
      target: { value: 'electric' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Gửi phản ánh' }));
    await waitFor(() =>
      expect(mocked.post).toHaveBeenCalledWith(
        '/tickets',
        expect.objectContaining({ body: expect.objectContaining({ category: 'electric' }) }),
      ),
    );
  });

  it('shows nothing when the model is unavailable or the AI is stopped', async () => {
    as('RESIDENT', '11');
    mocked.post.mockImplementation(async (path: string) =>
      path === '/ai/ticket-category-preview'
        ? {
            data: preview({ available: false, category: null, confidence: null, alternatives: [] }),
          }
        : { data: {} },
    );
    renderAt('/tickets');
    await openCreateAndType('Vòi nước trong bếp bị rò rỉ từ sáng');
    await waitFor(() =>
      expect(mocked.post).toHaveBeenCalledWith('/ai/ticket-category-preview', expect.anything()),
    );
    expect(screen.queryByLabelText('Nhóm sự cố (có thể đổi)')).toBeNull();
    mocked.post.mockRejectedValue(new Error('AI_STOPPED'));
    fireEvent.change(screen.getByLabelText('Mô tả sự cố'), {
      target: { value: 'Vòi nước trong bếp bị rò rỉ từ sáng, nặng hơn' },
    });
    await waitFor(() => expect(mocked.post).toHaveBeenCalledTimes(2), { timeout: 3000 });
    expect(screen.queryByLabelText('Nhóm sự cố (có thể đổi)')).toBeNull();
  });

  it('does not call the model for text under 10 characters', async () => {
    as('RESIDENT', '11');
    mocked.post.mockResolvedValue({ data: preview() });
    renderAt('/tickets');
    await openCreateAndType('Rò nước');
    await new Promise((r) => setTimeout(r, 900));
    expect(mocked.post).not.toHaveBeenCalled();
  });
});

describe('Hành chính semantic triage box', () => {
  it('suggests the category, warns about a possible duplicate and merges after a confirmation', async () => {
    as('ADMIN_CSKH');
    mocked.get.mockImplementation(async (path: string) => {
      if (path === '/tickets/{id}') return { data: detail() };
      if (path === '/tickets/{id}/ai-triage') return { data: triage() };
      return { data: undefined };
    });
    mocked.post.mockResolvedValue({ data: {} });
    renderAt('/tickets/5');
    expect(await screen.findByText(/Có thể trùng #3/)).toBeTruthy();
    expect(screen.getByText(/giống 93%/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Dùng nhóm này' }));
    expect((screen.getByLabelText('Nhóm sự cố') as HTMLSelectElement).value).toBe('water');
    fireEvent.click(screen.getByRole('button', { name: 'Gộp vào #3' }));
    expect(mocked.post).not.toHaveBeenCalled(); // asks to confirm first
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận gộp' }));
    await waitFor(() =>
      expect(mocked.post).toHaveBeenCalledWith(
        '/tickets/{id}/merge',
        expect.objectContaining({
          params: { path: { id: '5' } },
          body: { parent_ticket_id: '3' },
        }),
      ),
    );
  });

  it('hides the box for an emergency or when the service is unavailable', async () => {
    as('ADMIN_CSKH');
    mocked.get.mockImplementation(async (path: string) => {
      if (path === '/tickets/{id}') return { data: detail() };
      if (path === '/tickets/{id}/ai-triage')
        return { data: triage({ state: 'emergency', category: null, duplicates: [] }) };
      return { data: undefined };
    });
    renderAt('/tickets/5');
    await screen.findByText('Tiếp nhận và phân loại');
    await waitFor(() =>
      expect(mocked.get).toHaveBeenCalledWith('/tickets/{id}/ai-triage', expect.anything()),
    );
    expect(screen.queryByRole('group', { name: 'Gợi ý phân loại và phản ánh trùng' })).toBeNull();
  });
});
