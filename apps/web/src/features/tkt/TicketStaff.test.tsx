import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TicketPage } from './TicketPage';

const mocked = vi.hoisted(() => ({ user: null as unknown, get: vi.fn(), post: vi.fn() }));
vi.mock('../auth/session', () => ({ useSession: () => ({ user: mocked.user }) }));
vi.mock('../auth/session-api', () => ({
  createSessionApi: () => ({ client: { GET: mocked.get, POST: mocked.post } }),
}));

const as = (role_code: string) => {
  mocked.user = { id: '9', roles: [{ role_code, building_id: '1', unit_id: null }] };
};
const detail = (status: string) => ({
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
  external_party: 'Nhà thầu',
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
function serve(status: string) {
  mocked.get.mockImplementation(async (path: string) => {
    if (path === '/tickets/{id}') return { data: detail(status) };
    if (path === '/buildings') return { data: { items: [{ id: '1', name: 'Tòa A' }] } };
    if (path === '/units')
      return { data: { items: [{ id: '11', code: 'A-101', floor: 1 }], next_cursor: null } };
    if (path === '/tickets') return { data: { items: [], next_cursor: null } };
    return { data: undefined };
  });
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

describe('staff ticket screens', () => {
  it('lets Hành chính pick the unit when reporting for a resident', async () => {
    as('ADMIN_CSKH');
    serve('new');
    mocked.post.mockResolvedValue({ data: {} });
    renderAt('/tickets');
    fireEvent.click(screen.getByRole('button', { name: 'Gửi phản ánh mới' }));
    fireEvent.change(await screen.findByLabelText('Tòa nhà'), { target: { value: '1' } });
    fireEvent.change(await screen.findByLabelText('Căn hộ'), { target: { value: '11' } });
    fireEvent.change(screen.getByLabelText('Mô tả sự cố'), {
      target: { value: 'Rò nước trong bếp' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Gửi phản ánh' }));
    await waitFor(() => expect(mocked.post).toHaveBeenCalled());
    expect(mocked.post.mock.calls[0]?.[1]).toMatchObject({ body: { unit_id: '11' } });
  });

  it('lets Hành chính assign a Kỹ thuật picked by name', async () => {
    as('ADMIN_CSKH');
    serve('triaged');
    const base = mocked.get.getMockImplementation()!;
    mocked.get.mockImplementation(async (path: string) =>
      path === '/tickets/{id}/assignees'
        ? { data: { items: [{ id: '7', full_name: 'Nguyễn Văn Demo-07' }] } }
        : base(path),
    );
    mocked.post.mockResolvedValue({ data: {} });
    renderAt('/tickets/5');
    await screen.findByRole('option', { name: 'Nguyễn Văn Demo-07 (mã 7)' });
    fireEvent.change(screen.getByLabelText('Chọn Kỹ thuật'), { target: { value: '7' } });
    fireEvent.click(screen.getByRole('button', { name: 'Phân công' }));
    await waitFor(() => expect(mocked.post).toHaveBeenCalled());
    expect(mocked.post.mock.calls[0]?.[1]).toMatchObject({ body: { assignee_id: '7' } });
  });

  it('uploads the contractor report, then records it once per attempt', async () => {
    as('BQL_HEAD');
    serve('assigned');
    mocked.post.mockImplementation(async (path: string) => {
      if (path === '/files') return { data: { id: '77' } };
      throw new TypeError('network');
    });
    renderAt('/tickets/5');
    const form = await screen.findByRole('form', { name: 'Ghi biên bản nhà thầu' });
    fireEvent.change(screen.getByLabelText('Tên nhà thầu'), { target: { value: 'Công ty X' } });
    fireEvent.submit(form);
    expect(screen.getByText(/Vui lòng chọn tệp biên bản/)).toBeTruthy();
    expect(mocked.post).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/Biên bản \(PDF/), {
      target: { files: [new File(['x'], 'bb.pdf', { type: 'application/pdf' })] },
    });
    fireEvent.submit(form);
    await waitFor(() => expect(mocked.post).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(
        (screen.getByRole('button', { name: 'Ghi biên bản' }) as HTMLButtonElement).disabled,
      ).toBe(false),
    );
    mocked.post.mockResolvedValue({ data: {} });
    fireEvent.submit(screen.getByRole('form', { name: 'Ghi biên bản nhà thầu' }));
    expect(await screen.findByText('Đã ghi biên bản nhà thầu')).toBeTruthy();
    const [upload, first, retry] = mocked.post.mock.calls;
    expect(upload?.[0]).toBe('/files');
    expect(mocked.post).toHaveBeenCalledTimes(3);
    expect(first?.[0]).toBe('/tickets/{id}/contractor-records');
    expect(retry?.[1]).toMatchObject({
      body: { contractor_name: 'Công ty X', report_file_id: '77' },
      headers: { 'Idempotency-Key': first?.[1].headers['Idempotency-Key'] },
    });
  });

  it('sends the expected day when the ticket goes to an outside party', async () => {
    as('ADMIN_CSKH');
    serve('triaged');
    mocked.post.mockResolvedValue({ data: {} });
    renderAt('/tickets/5');
    fireEvent.change(await screen.findByLabelText('Giao cho'), { target: { value: 'external' } });
    fireEvent.change(screen.getByLabelText('Người hoặc đơn vị phụ trách'), {
      target: { value: 'Đội CĐT' },
    });
    fireEvent.change(screen.getByLabelText('Ngày dự kiến hoàn tất'), {
      target: { value: '2026-12-10' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Phân công' }));
    await waitFor(() => expect(mocked.post).toHaveBeenCalled());
    expect(mocked.post.mock.calls[0]?.[1]).toMatchObject({
      body: { external_party: 'Đội CĐT', expected_at: '2026-12-10T23:59:59+07:00' },
    });
  });

  it('lets the BQL check an outside party ticket from Đã phân công', async () => {
    as('BQL_HEAD');
    serve('assigned');
    mocked.post.mockResolvedValue({ data: {} });
    renderAt('/tickets/5');
    fireEvent.click(await screen.findByRole('button', { name: 'Đạt' }));
    await waitFor(() => expect(mocked.post).toHaveBeenCalled());
    expect(mocked.post.mock.calls[0]?.[0]).toBe('/tickets/{id}/handover-check');
  });

  it('shows no handover check while a Kỹ thuật holds the assigned ticket', async () => {
    as('BQL_HEAD');
    serve('assigned');
    const base = mocked.get.getMockImplementation()!;
    mocked.get.mockImplementation(async (path: string) =>
      path === '/tickets/{id}'
        ? {
            data: {
              ...detail('assigned'),
              work_orders: [{ id: '3', assignee_id: '7', status: 'assigned', result: null }],
            },
          }
        : base(path),
    );
    renderAt('/tickets/5');
    await screen.findByText('Vòi nước bếp bị rò');
    expect(screen.queryByRole('button', { name: 'Đạt' })).toBeNull();
  });

  it('has no contractor form before triage', async () => {
    as('BQL_HEAD');
    serve('new');
    renderAt('/tickets/5');
    await screen.findByText('Vòi nước bếp bị rò');
    expect(screen.queryByRole('form', { name: 'Ghi biên bản nhà thầu' })).toBeNull();
  });
});
