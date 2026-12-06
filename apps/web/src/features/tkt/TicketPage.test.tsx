import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiProblem } from '../../app/problems';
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

  it('QA-15: Hành chính starts on new and reopened tickets and can narrow to one status', async () => {
    as(role('ADMIN_CSKH'));
    serve([{ ...base, status: 'reopened' }], null);
    renderAt('/tickets');
    expect(await screen.findByText('#5')).toBeTruthy();
    expect(mocked.get).toHaveBeenCalledWith('/tickets', {
      params: { query: { limit: 25, intake: true } },
    });
    fireEvent.change(screen.getByLabelText('Trạng thái'), { target: { value: 'new' } });
    await waitFor(() =>
      expect(mocked.get).toHaveBeenCalledWith('/tickets', {
        params: { query: { limit: 25, status: 'new' } },
      }),
    );
  });

  it('QA-15: the resident picks the flat by its code', async () => {
    as(role('RESIDENT', '11'), role('RESIDENT', '12'));
    mocked.get.mockImplementation((url: string) =>
      Promise.resolve({
        data: {
          items: url === '/units' ? [{ id: '11', code: 'A-0305' }] : [],
          next_cursor: null,
        },
      }),
    );
    renderAt('/tickets');
    fireEvent.click(await screen.findByRole('button', { name: 'Gửi phản ánh mới' }));
    expect(await screen.findByRole('option', { name: 'Căn A-0305' })).toBeTruthy();
    // A unit the server does not return keeps its number.
    expect(screen.getByRole('option', { name: 'Căn #12' })).toBeTruthy();
    expect(screen.queryByRole('option', { name: /Chờ tiếp nhận/ })).toBeNull();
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
    // The detail has its own page; the report stays with the list.
    expect(screen.queryByText('Phản ánh mới')).toBeNull();
    cleanup();
    renderAt('/tickets');
    expect(await screen.findByText('Phản ánh mới')).toBeTruthy();
  });

  it('denies other roles', () => {
    as(role('GUARD'));
    renderAt('/tickets');
    expect(screen.getByText('Không có quyền xem phản ánh')).toBeTruthy();
  });
});

describe('A1 gợi ý trong TriagePanel (FR-AI-01…05)', () => {
  const ai = (over: Record<string, unknown> = {}) => ({
    ticket_id: '5',
    state: 'suggested',
    threshold: 0.5,
    urgent_hint: false,
    suggestion: {
      id: '30',
      engine: 'ml_local',
      model_name: 'a1-tfidf-logreg',
      model_version: '1',
      category: 'water',
      priority: 'high',
      team: 'TECH',
      confidence: 0.82,
      created_at: '2026-11-02T03:00:00Z',
    },
    decision_id: '30',
    decision: null,
    ...over,
  });
  function serveAi(result: () => Promise<unknown>) {
    mocked.get.mockImplementation((url: string) =>
      url === '/tickets/{id}/ai-suggestions'
        ? result()
        : Promise.resolve(
            url === '/tickets/{id}'
              ? { data: detail({ priority: 'normal' }) }
              : { data: { items: [base], next_cursor: null } },
          ),
    );
  }

  it('shows the suggestion with a Vietnamese label and fills the form only on "Dùng gợi ý"', async () => {
    as(role('ADMIN_CSKH'));
    serveAi(() => Promise.resolve({ data: ai() }));
    renderAt('/tickets/5');
    const box = await screen.findByRole('group', { name: 'Gợi ý AI' });
    expect(box.textContent).toContain('Nước');
    expect(box.textContent).toContain('Đội kỹ thuật');
    expect(box.textContent).toContain('82%');
    expect((screen.getByLabelText('Nhóm sự cố') as HTMLSelectElement).value).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Dùng gợi ý' }));
    expect((screen.getByLabelText('Nhóm sự cố') as HTMLSelectElement).value).toBe('water');
    expect((screen.getByLabelText('Ưu tiên') as HTMLSelectElement).value).toBe('high');
  });

  it('records the human decision after the PATCH succeeds', async () => {
    as(role('ADMIN_CSKH'));
    serveAi(() => Promise.resolve({ data: ai() }));
    mocked.patch.mockResolvedValue({ data: base });
    mocked.post.mockResolvedValue({ data: ai() });
    renderAt('/tickets/5');
    fireEvent.click(await screen.findByRole('button', { name: 'Dùng gợi ý' }));
    fireEvent.change(screen.getByLabelText('Nhóm sự cố'), { target: { value: 'electric' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu phân loại' }));
    await waitFor(() =>
      expect(mocked.post).toHaveBeenCalledWith(
        '/ai-suggestions/{id}/decision',
        expect.objectContaining({
          params: { path: { id: '30' } },
          body: { human_category: 'electric', human_priority: 'high' },
        }),
      ),
    );
    expect(mocked.patch).toHaveBeenCalledTimes(1);
    expect((await screen.findAllByText('Đã tiếp nhận')).length).toBeGreaterThan(0);
  });

  it('does not record a decision when the PATCH fails', async () => {
    as(role('ADMIN_CSKH'));
    serveAi(() => Promise.resolve({ data: ai() }));
    mocked.patch.mockRejectedValue(new Error('boom'));
    renderAt('/tickets/5');
    fireEvent.click(await screen.findByRole('button', { name: 'Lưu phân loại' }));
    await waitFor(() => expect(mocked.patch).toHaveBeenCalled());
    await screen.findByRole('alert');
    expect(mocked.post).not.toHaveBeenCalled();
  });

  it('keeps the manual flow when saving the decision fails', async () => {
    as(role('ADMIN_CSKH'));
    serveAi(() => Promise.resolve({ data: ai() }));
    mocked.patch.mockResolvedValue({ data: base });
    mocked.post.mockRejectedValue(new Error('ai down'));
    renderAt('/tickets/5');
    fireEvent.click(await screen.findByRole('button', { name: 'Lưu phân loại' }));
    expect(await screen.findByText('Đã tiếp nhận')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('warns about an urgent sign without changing the priority', async () => {
    as(role('ADMIN_CSKH'));
    serveAi(() => Promise.resolve({ data: ai({ urgent_hint: true }) }));
    renderAt('/tickets/5');
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('dấu hiệu khẩn cấp');
    expect((screen.getByLabelText('Ưu tiên') as HTMLSelectElement).value).toBe('normal');
  });

  it('shows manual-triage notices for below-threshold, emergency, and a stopped AI', async () => {
    as(role('ADMIN_CSKH'));
    serveAi(() =>
      Promise.resolve({ data: ai({ state: 'below_threshold', suggestion: null, threshold: 0.5 }) }),
    );
    renderAt('/tickets/5');
    expect(await screen.findByText(/dưới ngưỡng 50%/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Dùng gợi ý' })).toBeNull();
    cleanup();

    serveAi(() => Promise.resolve({ data: ai({ state: 'emergency', suggestion: null }) }));
    renderAt('/tickets/5');
    expect(await screen.findByText(/cần người xử lý ngay/)).toBeTruthy();
    cleanup();

    serveAi(() =>
      Promise.reject(new ApiProblem(403, 'AI_STOPPED', { message: 'Trợ lý AI đang tạm dừng' })),
    );
    renderAt('/tickets/5');
    expect(await screen.findByText(/AI đang tạm dừng/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Lưu phân loại' })).toBeTruthy();
  });

  it('labels a keyword baseline without a confidence value', async () => {
    as(role('ADMIN_CSKH'));
    serveAi(() =>
      Promise.resolve({
        data: ai({
          state: 'baseline',
          suggestion: {
            ...ai().suggestion,
            engine: 'baseline_rules',
            confidence: null,
            category: 'electric',
          },
        }),
      }),
    );
    renderAt('/tickets/5');
    const box = await screen.findByRole('group', { name: 'Gợi ý AI' });
    expect(box.textContent).toContain('theo từ khóa');
    expect(box.textContent).toContain('Điện');
  });
});
