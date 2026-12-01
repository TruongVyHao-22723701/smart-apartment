import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IncidentPage } from './IncidentPage';

const mocked = vi.hoisted(() => ({ user: null as unknown, get: vi.fn(), post: vi.fn() }));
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
const incident = {
  id: '5',
  building_id: '1',
  incident_type: 'fire',
  location_text: 'Hầm B1',
  lead_user_id: '9',
  status: 'in_progress',
  ticket_id: null,
  opened_by: '9',
  recovery_confirmer_id: null,
  requires_external_clearance: true,
  clearance_file_id: null,
  downgrade_requested_by: null,
  downgrade_reason: null,
  recovery_confirmed_by: null,
  recovery_confirmed_at: null,
  opened_at: '2026-11-02T03:00:00Z',
  closed_at: null,
};
const detail = {
  ...incident,
  responders: [],
  log: [
    {
      id: '1',
      step_text: 'Đã treo biển cảnh báo',
      evidence_file_id: null,
      actor_id: '9',
      actual_at: '2026-11-02T02:50:00Z',
      recorded_at: '2026-11-02T03:05:00Z',
      is_backfill: true,
    },
  ],
  linked_ticket_ids: [],
};

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/incidents" element={<IncidentPage />} />
        <Route path="/incidents/:id" element={<IncidentPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('IncidentPage (UF-X1…X3, UF-R4)', () => {
  beforeEach(() => {
    mocked.get.mockImplementation(async (path: string) => {
      if (path === '/emergency-contact')
        return {
          data: {
            phone: '1900 0000',
            notice: 'Kênh khẩn chính là điện thoại trực, ngoài hệ thống.',
          },
        };
      if (path === '/incidents') return { data: { items: [incident], next_cursor: null } };
      return { data: detail };
    });
    mocked.post.mockResolvedValue({ data: {} });
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('shows the duty phone and the incident list to a guard, with the open form', async () => {
    as('GUARD');
    renderAt('/incidents');
    expect(await screen.findByText('1900 0000')).toBeTruthy();
    expect(await screen.findByLabelText('Mở sự cố 5')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Mở hồ sơ sự cố' })).toBeTruthy();
  });

  it('lets a project-wide head pick the building by name and sends its id (QA-13)', async () => {
    mocked.user = {
      id: '9',
      login_id: 'x',
      roles: [{ role_code: 'BQL_HEAD', scope: 'global', building_id: null, unit_id: null }],
    };
    mocked.get.mockImplementation(async (path: string) => {
      if (path === '/emergency-contact') return { data: { phone: null, notice: 'n' } };
      if (path === '/incidents') return { data: { items: [incident], next_cursor: null } };
      return {
        data: {
          items: [
            { id: '1', name: 'Tòa A' },
            { id: '2', name: 'Tòa B' },
          ],
        },
      };
    });
    renderAt('/incidents');
    fireEvent.click(await screen.findByRole('button', { name: 'Mở hồ sơ sự cố' }));
    await screen.findByRole('option', { name: 'Tòa B' });
    const select = screen.getByLabelText('Tòa nhà') as HTMLSelectElement;
    // Nothing is chosen for them, and nothing is sent until they choose.
    expect(select.value).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Mở hồ sơ' }));
    expect(mocked.post).not.toHaveBeenCalled();
    fireEvent.change(select, { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Mở hồ sơ' }));
    await waitFor(() => expect(mocked.post).toHaveBeenCalled());
    const [path, init] = mocked.post.mock.calls[0] as [string, { body: Record<string, unknown> }];
    expect(path).toBe('/incidents');
    expect(init.body.building_id).toBe('2');
  });

  it('offers a guard the assigned building without asking for names (QA-13)', async () => {
    as('GUARD');
    mocked.get.mockImplementation(async (path: string) => {
      if (path === '/emergency-contact') return { data: { phone: null, notice: 'n' } };
      return { data: { items: [incident], next_cursor: null } };
    });
    renderAt('/incidents');
    fireEvent.click(await screen.findByRole('button', { name: 'Mở hồ sơ sự cố' }));
    await screen.findByRole('option', { name: 'Tòa #1' });
    expect((screen.getByLabelText('Tòa nhà') as HTMLSelectElement).value).toBe('1');
    expect(screen.queryByLabelText('Mã tòa nhà')).toBeNull();
    expect(mocked.get.mock.calls.map((c) => c[0])).not.toContain('/buildings');
  });

  it('keeps the open form away from the board of residents (BQT: summary only)', async () => {
    as('BQT_REP');
    renderAt('/incidents');
    await screen.findByLabelText('Mở sự cố 5');
    expect(screen.queryByRole('button', { name: 'Mở hồ sơ sự cố' })).toBeNull();
  });

  it('sends a backfill entry with is_backfill and the real time', async () => {
    as('GUARD');
    renderAt('/incidents/5');
    await screen.findByText('Nhập bù', { selector: 'span' });
    fireEvent.change(screen.getByLabelText('Bước vừa làm'), { target: { value: 'Cắt điện tổng' } });
    fireEvent.click(screen.getByLabelText('Nhập bù (đã làm khi mất mạng)'));
    fireEvent.change(screen.getByLabelText('Thời điểm thực tế'), {
      target: { value: '2026-11-02T09:30' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ghi diễn biến' }));
    await waitFor(() => expect(mocked.post).toHaveBeenCalled());
    const [path, init] = mocked.post.mock.calls[0] as [string, { body: Record<string, unknown> }];
    expect(path).toBe('/incidents/{id}/log');
    expect(init.body.is_backfill).toBe(true);
    expect(typeof init.body.occurred_at).toBe('string');
  });

  it('only the board sees the close and downgrade-decision controls', async () => {
    as('GUARD');
    renderAt('/incidents/5');
    await screen.findByText('Đã treo biển cảnh báo');
    expect(screen.queryByRole('button', { name: 'Đóng hồ sơ' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Chỉ định' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Đề nghị hạ mức' })).toBeNull();
    expect(mocked.get.mock.calls.map((c) => c[0])).not.toContain('/incidents/{id}/confirmers');
  });

  it('the board picks the recovery confirmer by name and sends the account id (QA-13)', async () => {
    as('BQL_HEAD');
    mocked.get.mockImplementation(async (path: string) => {
      if (path === '/emergency-contact') return { data: { phone: null, notice: 'n' } };
      if (path === '/incidents') return { data: { items: [incident], next_cursor: null } };
      if (path === '/incidents/{id}/confirmers')
        return { data: { items: [{ user_id: '12', full_name: 'Kỹ thuật Thử' }] } };
      return { data: detail };
    });
    renderAt('/incidents/5');
    await screen.findByRole('option', { name: 'Kỹ thuật Thử (mã 12)' });
    const button = screen.getByRole('button', { name: 'Chỉ định' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Người xác nhận phục hồi'), { target: { value: '12' } });
    fireEvent.click(button);
    await waitFor(() => expect(mocked.post).toHaveBeenCalled());
    const [path, init] = mocked.post.mock.calls[0] as [string, { body: Record<string, unknown> }];
    expect(path).toBe('/incidents/{id}/recovery-confirmer');
    expect(init.body).toEqual({ user_id: '12' });
  });
  it('the board closes with the clearance file it looked at, and can reopen with a reason (RV-01, RV-02)', async () => {
    as('BQL_HEAD');
    mocked.get.mockImplementation(async (path: string) => {
      if (path === '/emergency-contact') return { data: { phone: null, notice: 'n' } };
      if (path === '/incidents') return { data: { items: [incident], next_cursor: null } };
      return {
        data: {
          ...detail,
          status: 'recovered',
          clearance_file_id: '77',
          clearance_set_by: '4',
          clearance_set_at: '2026-11-02T03:10:00Z',
        },
      };
    });
    renderAt('/incidents/5');
    await screen.findByText(/Bằng chứng do #4 gắn/);
    fireEvent.click(screen.getByRole('button', { name: 'Đóng hồ sơ' }));
    await waitFor(() => expect(mocked.post).toHaveBeenCalled());
    const [path, init] = mocked.post.mock.calls[0] as [string, { body: Record<string, unknown> }];
    expect(path).toBe('/incidents/{id}/close');
    expect(init.body).toEqual({ clearance_file_id: '77' });
    mocked.post.mockClear();
    await screen.findByText('Đã đóng hồ sơ.');
    expect(
      ((await screen.findByRole('button', { name: 'Mở lại xử lý' })) as HTMLButtonElement).disabled,
    ).toBe(true);
    fireEvent.change(await screen.findByLabelText('Lý do mở lại xử lý'), {
      target: { value: 'Xác nhận chưa đúng' },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Mở lại xử lý' }));
    await waitFor(() => expect(mocked.post).toHaveBeenCalled());
    const [rPath, rInit] = mocked.post.mock.calls[0] as [string, { body: Record<string, unknown> }];
    expect(rPath).toBe('/incidents/{id}/reopen');
    expect(rInit.body).toEqual({ reason: 'Xác nhận chưa đúng' });
  });

  it('only the board sees the resident notice box, and it goes out as resident_notice (RV-04)', async () => {
    as('GUARD');
    const { unmount } = renderAt('/incidents/5');
    await screen.findByText('Đã treo biển cảnh báo');
    expect(screen.queryByLabelText(/Thông báo cho cư dân/)).toBeNull();
    unmount();
    as('BQL_HEAD');
    renderAt('/incidents/5');
    await screen.findByText('Đã treo biển cảnh báo');
    fireEvent.change(screen.getByLabelText('Bước vừa làm'), { target: { value: 'Cắt điện' } });
    fireEvent.change(screen.getByLabelText(/Thông báo cho cư dân/), {
      target: { value: 'Mất điện tạm thời' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ghi diễn biến' }));
    await waitFor(() => expect(mocked.post).toHaveBeenCalled());
    const [, init] = mocked.post.mock.calls[0] as [string, { body: Record<string, unknown> }];
    expect(init.body.resident_notice).toBe('Mất điện tạm thời');
    expect(init.body.step_text).toBe('Cắt điện');
  });

  it('the opener assigns a responder with a reason; only a responder links a ticket (QA-14)', async () => {
    as('GUARD');
    renderAt('/incidents/5');
    await screen.findByText('Chưa phân công ai.');
    expect(screen.queryByRole('button', { name: 'Liên kết ticket' })).toBeNull();
    const add = screen.getByRole('button', { name: 'Thêm người ứng cứu' }) as HTMLButtonElement;
    fireEvent.change(screen.getByLabelText('Mã tài khoản người ứng cứu'), {
      target: { value: '12' },
    });
    expect(add.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/Lý do phân công/), {
      target: { value: 'BQL vắng mặt' },
    });
    fireEvent.click(add);
    await waitFor(() => expect(mocked.post).toHaveBeenCalled());
    const [path, init] = mocked.post.mock.calls[0] as [string, { body: Record<string, unknown> }];
    expect(path).toBe('/incidents/{id}/responders');
    expect(init.body).toEqual({ user_id: '12', reason: 'BQL vắng mặt' });
  });

  it('the board links a ticket by id and sees the ones already linked (QA-14)', async () => {
    as('BQL_HEAD');
    mocked.get.mockImplementation(async (path: string) => {
      if (path === '/emergency-contact') return { data: { phone: null, notice: 'n' } };
      if (path === '/incidents') return { data: { items: [incident], next_cursor: null } };
      if (path === '/incidents/{id}/confirmers') return { data: { items: [] } };
      return { data: { ...detail, linked_ticket_ids: ['31'] } };
    });
    renderAt('/incidents/5');
    await screen.findByRole('link', { name: 'Ticket #31' });
    fireEvent.change(screen.getByLabelText('Mã ticket khẩn cùng tòa'), {
      target: { value: '44' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Liên kết ticket' }));
    await waitFor(() => expect(mocked.post).toHaveBeenCalled());
    const [path, init] = mocked.post.mock.calls[0] as [string, { body: Record<string, unknown> }];
    expect(path).toBe('/incidents/{id}/links');
    expect(init.body).toEqual({ ticket_id: '44' });
  });

  it('the requester cannot decide their own downgrade request (RV-06)', async () => {
    as('BQL_HEAD');
    mocked.get.mockImplementation(async (path: string) => {
      if (path === '/emergency-contact') return { data: { phone: null, notice: 'n' } };
      if (path === '/incidents') return { data: { items: [incident], next_cursor: null } };
      return {
        data: {
          ...detail,
          status: 'pending_downgrade',
          downgrade_requested_by: '9',
          downgrade_reason: 'Báo nhầm',
        },
      };
    });
    renderAt('/incidents/5');
    await screen.findByText(/Bạn là người đề nghị/);
    fireEvent.change(screen.getByLabelText('Lý do quyết định'), { target: { value: 'Đồng ý' } });
    expect(
      (screen.getByRole('button', { name: 'Duyệt hạ mức' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });
});
