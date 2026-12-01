import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MaintenancePage } from './MaintenancePage';

const mocked = vi.hoisted(() => ({
  user: null as unknown,
  get: vi.fn(),
  post: vi.fn(),
}));
vi.mock('../auth/session', () => ({ useSession: () => ({ user: mocked.user }) }));
vi.mock('../auth/session-api', () => ({
  createSessionApi: () => ({ client: { GET: mocked.get, POST: mocked.post } }),
}));

const as = (role_code: string) => {
  mocked.user = {
    id: '9',
    login_id: 'x',
    roles: [{ role_code, scope: 'building', building_id: '1', unit_id: null }],
  };
};
const task = {
  id: '3',
  plan_id: '2',
  asset_id: '4',
  asset_code: 'PUMP-1',
  asset_name: 'Bơm nước',
  asset_area: null,
  building_id: '1',
  due_date: '2026-11-01',
  shift: null,
  status: 'assigned',
  assignee_id: '9',
  work_order_id: '7',
  overdue: true,
};
const wo = (status: string) => ({
  id: '7',
  building_id: '1',
  status,
  shift: null,
  assignee_id: '9',
  result: null,
  confirmed_by: null,
  task,
  checklist: [
    {
      item_id: '11',
      seq: 1,
      text: 'Kiểm tra áp suất',
      photo_required: true,
      passed: null,
      photo_file_id: null,
      linked_ticket_id: null,
      note: null,
    },
  ],
  contractor_records: [],
});
const plan = {
  id: '5',
  asset_id: '4',
  asset_code: 'PUMP-1',
  asset_name: 'Bơm nước',
  building_id: '1',
  interval_days: 30,
  effective_from: '2026-11-10',
  shift: null,
  status: 'pending',
  pending_step: 1,
  reject_reason: null,
  created_by: '8',
  checklist_name: 'Bơm',
  items: [],
};

function serve(workOrder: unknown) {
  mocked.get.mockImplementation((url: string) =>
    Promise.resolve(
      url === '/maintenance-tasks'
        ? { data: { items: [task], next_cursor: null } }
        : url === '/work-orders/{id}'
          ? { data: workOrder }
          : url === '/maintenance-plans'
            ? { data: { items: [plan], next_cursor: null } }
            : url === '/asset-changes'
              ? { data: { items: [], next_cursor: null } }
              : { data: undefined },
    ),
  );
}
const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/maintenance" element={<MaintenancePage />} />
        <Route path="/maintenance/work-orders/:id" element={<MaintenancePage />} />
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
  if (!URL.createObjectURL) URL.createObjectURL = () => 'blob:x';
  if (!URL.revokeObjectURL) URL.revokeObjectURL = () => undefined;
});
afterEach(cleanup);

describe('MaintenancePage', () => {
  it('lists my tasks with an overdue badge', async () => {
    as('TECH');
    serve(wo('assigned'));
    renderAt('/maintenance');
    expect(await screen.findByRole('link', { name: /Mở việc PUMP-1/ })).toBeTruthy();
    expect(
      within(screen.getByRole('table')).getByText('Quá hạn', { selector: 'span' }),
    ).toBeTruthy();
  });

  it('offers the scan instead of the checklist until the equipment was scanned', async () => {
    as('TECH');
    serve(wo('assigned'));
    renderAt('/maintenance/work-orders/7');
    const link = await screen.findByRole('link', { name: 'Quét QR để mở checklist' });
    expect(link.getAttribute('href')).toBe('/maintenance/scan?work_order=7');
    expect(screen.queryByRole('button', { name: 'Gửi checklist' })).toBeNull();
    expect(screen.queryByText(/Kiểm tra áp suất/)).toBeNull();
  });

  it('links the ticket of a failed item only for a role that may read it (QA-20)', async () => {
    const done = wo('submitted');
    const failed = {
      ...done,
      checklist: done.checklist.map((c) => ({ ...c, passed: false, linked_ticket_id: '42' })),
    };
    as('TECH');
    serve(failed);
    renderAt('/maintenance/work-orders/7');
    expect(await screen.findByText('Phản ánh liên kết #42')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Phản ánh liên kết #42' })).toBeNull();
    cleanup();
    as('BQL_HEAD');
    serve(failed);
    renderAt('/maintenance/work-orders/7');
    const link = await screen.findByRole('link', { name: 'Phản ánh liên kết #42' });
    expect(link.getAttribute('href')).toBe('/tickets/42');
  });

  it('blocks checklist submit without the required photo', async () => {
    as('TECH');
    serve(wo('in_progress'));
    renderAt('/maintenance/work-orders/7');
    await screen.findByText(/Kiểm tra áp suất/);
    fireEvent.click(screen.getByLabelText('Đạt'));
    fireEvent.click(screen.getByRole('button', { name: 'Gửi checklist' }));
    expect(await screen.findByText(/PHOTO_REQUIRED/)).toBeTruthy();
    expect(mocked.post).not.toHaveBeenCalled();
  });

  it('blocks checklist submit while an item is unanswered', async () => {
    as('TECH');
    serve(wo('in_progress'));
    renderAt('/maintenance/work-orders/7');
    await screen.findByText(/Kiểm tra áp suất/);
    fireEvent.click(screen.getByRole('button', { name: 'Gửi checklist' }));
    expect(await screen.findByText(/CHECKLIST_INCOMPLETE/)).toBeTruthy();
  });

  it('shows Confirm only when the work order is submitted', async () => {
    as('BQL_HEAD');
    serve(wo('assigned'));
    renderAt('/maintenance/work-orders/7');
    await screen.findByText(/Kiểm tra áp suất/);
    expect(screen.queryByRole('button', { name: 'Xác nhận hoàn tất' })).toBeNull();
    cleanup();
    serve(wo('submitted'));
    renderAt('/maintenance/work-orders/7');
    expect(await screen.findByRole('button', { name: 'Xác nhận hoàn tất' })).toBeTruthy();
  });

  it('requires a reason to reject a plan and sends it', async () => {
    as('BQL_HEAD');
    serve(wo('assigned'));
    mocked.post.mockResolvedValue({ data: {} });
    renderAt('/maintenance');
    fireEvent.click(await screen.findByRole('button', { name: 'Từ chối kế hoạch PUMP-1' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Xác nhận' }));
    expect(await screen.findByText('Vui lòng nhập lý do.')).toBeTruthy();
    expect(mocked.post).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/Lý do/), { target: { value: 'Chu kỳ chưa hợp lý' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận' }));
    await waitFor(() => expect(mocked.post).toHaveBeenCalled());
    expect(mocked.post.mock.calls[0]?.[1]).toMatchObject({
      body: { decision: 'rejected', reason: 'Chu kỳ chưa hợp lý' },
    });
  });

  it('lets BQT_REP approve only step 2', async () => {
    as('BQT_REP');
    serve(wo('assigned'));
    renderAt('/maintenance');
    await screen.findAllByText(/PUMP-1/);
    expect(screen.queryByRole('button', { name: 'Duyệt kế hoạch PUMP-1' })).toBeNull();
    cleanup();
    mocked.get.mockImplementation((url: string) =>
      Promise.resolve(
        url === '/maintenance-plans'
          ? { data: { items: [{ ...plan, pending_step: 2 }], next_cursor: null } }
          : { data: undefined },
      ),
    );
    renderAt('/maintenance');
    expect(await screen.findByRole('button', { name: 'Duyệt kế hoạch PUMP-1' })).toBeTruthy();
  });
});
