import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccessPassPage } from './AccessPassPage';

const mocked = vi.hoisted(() => ({ user: null as unknown, get: vi.fn(), post: vi.fn() }));
vi.mock('../auth/session', () => ({ useSession: () => ({ user: mocked.user }) }));
vi.mock('../auth/session-api', () => ({
  createSessionApi: () => ({ client: { GET: mocked.get, POST: mocked.post } }),
}));

const as = (role_code: string, unit_id: string | null = null) => {
  mocked.user = {
    id: '9',
    login_id: 'x',
    roles: [{ role_code, scope: unit_id ? 'unit' : 'building', building_id: '1', unit_id }],
  };
};
const TOKEN = ['MoVeToKeN', '1234567890ab'].join('');
const base = {
  id: '21',
  unit_id: '11',
  building_id: '1',
  kind: 'move',
  planned_date: '2026-11-20',
  shift: 'morning',
  gate_id: null,
  gate_name: null,
  note: null,
  reject_reason: null,
  created_at: '2026-11-02T03:00:00Z',
  decided_at: null,
  pass: null,
  token: null,
};
const approved = {
  ...base,
  status: 'approved',
  decided_at: '2026-11-02T04:00:00Z',
  token: TOKEN,
  pass: {
    id: '7',
    unit_id: '11',
    building_id: '1',
    kind: 'move',
    guest_label: null,
    valid_from: '2026-11-20T00:00:00Z',
    valid_until: '2026-11-20T05:00:00Z',
    max_uses: 20,
    remaining_uses: 20,
    gate_id: null,
    status: 'active',
    revoked_at: null,
    revoke_reason: null,
  },
};
const serve = (moves: unknown[]) =>
  mocked.get.mockImplementation((path: string) =>
    Promise.resolve({
      data:
        path === '/gates'
          ? { items: [{ id: '3', building_id: '1', code: 'G1', name: 'Cổng chính' }] }
          : path === '/units'
            ? { items: [{ id: '11', building_id: '1', code: 'A-0101' }], next_cursor: null }
            : path === '/move-requests'
              ? { enabled: true, items: moves, next_cursor: null }
              : { enabled: true, items: [], next_cursor: null },
    }),
  );
const renderPage = () =>
  render(
    <MemoryRouter>
      <AccessPassPage />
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

describe('UF-R6 resident', () => {
  it('shows the status and the reason of a rejected request (QA-26)', async () => {
    as('RESIDENT', '11');
    serve([{ ...base, status: 'rejected', reject_reason: 'Trùng lịch thang máy' }]);
    renderPage();
    expect(await screen.findByText('Lý do: Trùng lịch thang máy')).toBeTruthy();
    expect(screen.getByText('Từ chối')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Từ chối' })).toBeNull();
  });

  it('sends a request with an Idempotency-Key and the chosen date, shift and gate', async () => {
    as('RESIDENT', '11');
    serve([]);
    mocked.post.mockResolvedValue({ data: { ...base, status: 'pending' } });
    renderPage();
    const date = await screen.findByLabelText('Ngày dự kiến');
    fireEvent.change(date, { target: { value: '2026-11-20' } });
    fireEvent.change(screen.getByLabelText('Ca'), { target: { value: 'morning' } });
    await screen.findAllByRole('option', { name: 'Cổng chính' });
    fireEvent.click(screen.getByRole('button', { name: 'Gửi yêu cầu' }));
    expect(await screen.findByText('Cần xác nhận đã đọc nội quy.')).toBeTruthy();
    expect(mocked.post).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Đơn vị vận chuyển'), {
      target: { value: 'Vận tải An Phát' },
    });
    fireEvent.change(screen.getByLabelText('Số người vào làm việc'), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Gửi yêu cầu' }));
    await waitFor(() => expect(mocked.post).toHaveBeenCalledTimes(1));
    const [path, init] = mocked.post.mock.calls[0] as [
      string,
      { body: unknown; params: { header: Record<string, string> } },
    ];
    expect(path).toBe('/move-requests');
    expect(init.body).toEqual({
      unit_id: '11',
      kind: 'move',
      planned_date: '2026-11-20',
      shift: 'morning',
      contractor_name: 'Vận tải An Phát',
      people_count: 4,
      rules_accepted: true,
    });
    expect(init.params.header['Idempotency-Key']).toMatch(/[0-9a-f-]{36}/);
  });

  it('fills the phone from the last request and offers carriers, plates and goods to tap', async () => {
    as('RESIDENT', '11');
    serve([
      {
        ...approved,
        contractor_name: 'Vận tải An Phát',
        contact_phone: '0900000001',
        cargo_plate: '51C-123.45',
      },
    ]);
    const answer = mocked.get.getMockImplementation() as (path: string) => Promise<unknown>;
    mocked.get.mockImplementation((path: string) =>
      path === '/vehicles'
        ? Promise.resolve({
            data: {
              items: [
                {
                  id: '1',
                  unit_id: '11',
                  plate_no: '59A-123.45',
                  status: 'active',
                  vehicle_type: 'car',
                },
                {
                  id: '2',
                  unit_id: '11',
                  plate_no: '59X-999.99',
                  status: 'ended',
                  vehicle_type: 'car',
                },
                {
                  id: '3',
                  unit_id: '11',
                  plate_no: 'XD-0001',
                  status: 'active',
                  vehicle_type: 'bicycle',
                },
              ],
              next_cursor: null,
            },
          })
        : answer(path),
    );
    mocked.post.mockResolvedValue({ data: { ...base, status: 'pending' } });
    renderPage();
    const phone = (await screen.findByLabelText(
      'Số điện thoại người phụ trách',
    )) as HTMLInputElement;
    await waitFor(() => expect(phone.value).toBe('0900000001'));
    fireEvent.change(await screen.findByLabelText('Ngày dự kiến'), {
      target: { value: '2026-11-20' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Vận tải An Phát' }));
    fireEvent.click(await screen.findByRole('button', { name: '59A-123.45' }));
    expect(screen.queryByRole('button', { name: '59X-999.99' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'XD-0001' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Đồ nội thất' }));
    fireEvent.click(screen.getByRole('button', { name: 'Thùng carton' }));
    fireEvent.change(screen.getByLabelText('Đồ khác cần ghi rõ (không bắt buộc)'), {
      target: { value: 'tủ lạnh' },
    });
    const people = screen.getByRole('group', { name: 'Chọn nhanh (Số người vào làm việc)' });
    fireEvent.click(within(people).getByRole('button', { name: '4' }));
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Gửi yêu cầu' }));
    await waitFor(() => expect(mocked.post).toHaveBeenCalledTimes(1));
    const [, init] = mocked.post.mock.calls[0] as [string, { body: unknown }];
    expect(init.body).toEqual({
      unit_id: '11',
      kind: 'move',
      planned_date: '2026-11-20',
      shift: 'all_day',
      contractor_name: 'Vận tải An Phát',
      contact_phone: '0900000001',
      people_count: 4,
      cargo_plate: '59A-123.45',
      items_note: 'Đồ nội thất, Thùng carton; tủ lạnh',
      rules_accepted: true,
    });
  });

  it('asks for a date before sending', async () => {
    as('RESIDENT', '11');
    serve([]);
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Gửi yêu cầu' }));
    expect(await screen.findByText('Chọn ngày dự kiến.')).toBeTruthy();
    expect(mocked.post).not.toHaveBeenCalled();
  });

  it('shows no QR while pending, and the QR with its code once approved', async () => {
    as('RESIDENT', '11');
    serve([{ ...base, id: '22', status: 'pending' }, approved]);
    renderPage();
    expect(await screen.findByText('Chờ duyệt')).toBeTruthy();
    expect(screen.getByText('Chưa có QR')).toBeTruthy();
    expect(screen.getByText(TOKEN)).toBeTruthy();
    expect(screen.getAllByRole('img', { name: /Mã QR/ })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /Duyệt/ })).toBeNull();
  });
});

describe('UF-H5 staff', () => {
  it('rejects a pending request only with a reason (QA-26)', async () => {
    as('BQL_HEAD');
    serve([{ ...base, status: 'pending' }]);
    mocked.post.mockResolvedValue({ data: { ...base, status: 'rejected' } });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Từ chối' }));
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận' }));
    expect(mocked.post).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/Lý do/), { target: { value: 'Trùng lịch thang máy' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận' }));
    await waitFor(() =>
      expect(mocked.post).toHaveBeenCalledWith(
        '/move-requests/{id}/reject',
        expect.objectContaining({ body: { reason: 'Trùng lịch thang máy' } }),
      ),
    );
    expect(await screen.findByText(/Đã từ chối yêu cầu/)).toBeTruthy();
  });

  it('shows which flat, gate and content a request is for', async () => {
    as('ADMIN_CSKH');
    serve([
      { ...base, status: 'pending', gate_id: '3', gate_name: 'Cổng hầm xe', note: 'Chuyển tủ' },
      { ...base, id: '22', unit_id: '99', status: 'pending' },
    ]);
    renderPage();
    expect(await screen.findByText('A-0101')).toBeTruthy();
    expect(screen.getByText('Cổng hầm xe')).toBeTruthy();
    expect(screen.getByText('Chuyển tủ')).toBeTruthy();
    expect(screen.getByText('mã 99')).toBeTruthy();
    expect(screen.getByText('Mọi cổng của tòa')).toBeTruthy();
  });

  it('approves a pending request and gets no form to create one', async () => {
    as('ADMIN_CSKH');
    serve([{ ...base, status: 'pending' }]);
    mocked.post.mockResolvedValue({ data: approved });
    renderPage();
    expect(screen.queryByRole('button', { name: 'Gửi yêu cầu' })).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: 'Duyệt và cấp QR' }));
    await waitFor(() =>
      expect(mocked.post).toHaveBeenCalledWith(
        '/move-requests/{id}/approve',
        expect.objectContaining({ params: expect.objectContaining({ path: { id: '21' } }) }),
      ),
    );
    expect(await screen.findByText(/Đã duyệt và cấp QR/)).toBeTruthy();
  });
});
