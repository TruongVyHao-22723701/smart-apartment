import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ResidencyPage } from './ResidencyPage';
import { ResidentArea } from './HistoryPage';
import { ApiProblem } from '../../app/problems';
import { RoleShell } from '../../app/RoleShell';

const mock = vi.hoisted(() => ({
  user: { id: '1', roles: [{ role_code: 'ADMIN_CSKH' }] },
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
}));
vi.mock('../auth/session', () => ({ useSession: () => ({ user: mock.user }) }));
vi.mock('../auth/session-api', () => ({
  createSessionApi: () => ({ client: { GET: mock.get, POST: mock.post, PATCH: mock.patch } }),
}));
const unit = {
  id: '11',
  building_id: '2',
  floor: 1,
  code: 'A-101',
  area_m2_x100: 7500,
  area_type: 'thong_thuy',
  occupancy_status: 'occupied',
};
const relation = {
  id: '31',
  person_id: '21',
  unit_id: '11',
  building_id: '2',
  type: 'tenant',
  status: 'pending',
  valid_from: '2026-11-01',
  valid_to: null,
  created_by: '9',
  approved_by: null,
};
const history = {
  items: [
    {
      id: '31',
      source: 'residency',
      unit_id: '11',
      unit_code: 'A-101',
      building_id: '2',
      title: 'Người thuê',
      valid_from: '2026-01-01',
      valid_to: '2026-10-31',
      effective: false,
    },
  ],
  next_cursor: null,
  sources: ['residency'],
  active_unit_ids: [],
};
beforeEach(() => {
  vi.clearAllMocks();
  mock.user = { id: '1', roles: [{ role_code: 'ADMIN_CSKH' }] };
  mock.get.mockImplementation(async (path: string) => ({
    data:
      path === '/me/history'
        ? history
        : {
            items:
              path === '/units'
                ? [unit]
                : path === '/residencies'
                  ? [relation]
                  : path === '/buildings'
                    ? [{ id: '2', name: 'Tòa A' }]
                    : [],
            next_cursor: null,
          },
  }));
  mock.post.mockResolvedValue({ data: {} });
  mock.patch.mockResolvedValue({ data: {} });
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
const show = (ui = <ResidencyPage />) => render(<MemoryRouter>{ui}</MemoryRouter>);
describe('S01-4 RES screens', () => {
  it('ended residents have only the history menu, including after S04 integration', async () => {
    mock.user.roles = [{ role_code: 'RESIDENT' }];
    show(<RoleShell />);
    await screen.findByText(/không còn quan hệ cư trú hiệu lực/);
    expect(screen.getByRole('link', { name: 'Lịch sử của tôi' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Thông báo của tôi' })).toBeNull();
  });
  it('staff without a current residency keep the history link (RV-06)', () => {
    mock.user.roles = [{ role_code: 'ADMIN_CSKH' }];
    show(<RoleShell />);
    expect(screen.getByRole('link', { name: 'Lịch sử của tôi' })).toBeTruthy();
  });
  it('staff who live here now reach history from the resident shell only', () => {
    mock.user.roles = [{ role_code: 'ADMIN_CSKH' }, { role_code: 'RESIDENT' }];
    show(<RoleShell />);
    fireEvent.change(screen.getByLabelText('Vào với tư cách…'), {
      target: { value: 'ADMIN_CSKH' },
    });
    expect(screen.queryByRole('link', { name: 'Lịch sử của tôi' })).toBeNull();
  });
  it('says there is no history to an account that never lived here, and stops asking', async () => {
    mock.get.mockRejectedValue(new ApiProblem(403, 'FORBIDDEN', { message: 'Không có quyền' }));
    // Focus as soon as the refusal is on screen, before React has run any effect cleanup.
    const observer = new MutationObserver(() => {
      if (!document.body.textContent?.includes('không có lịch sử cư trú')) return;
      observer.disconnect();
      fireEvent.focus(window);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    show(<ResidentArea historyOnly />);
    await screen.findByText('Tài khoản của bạn không có lịch sử cư trú để xem.');
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.focus(window);
    await Promise.resolve();
    expect(mock.get).toHaveBeenCalledTimes(1);
  });
  it('does not load staff data for a resident', () => {
    mock.user.roles = [{ role_code: 'RESIDENT' }];
    show();
    expect(screen.getByText('Không có quyền quản lý cư trú')).toBeTruthy();
    expect(mock.get).not.toHaveBeenCalled();
  });
  it('HC opens a unit, creates a pending relation, sends an explicit unit and idempotency key', async () => {
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'A-101' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tạo quan hệ cư trú' }));
    fireEvent.change(screen.getByLabelText('Mã cá nhân'), { target: { value: '21' } });
    fireEvent.change(screen.getByLabelText('Từ ngày'), { target: { value: '2026-11-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận' }));
    await waitFor(() =>
      expect(mock.post).toHaveBeenCalledWith(
        '/residencies',
        expect.objectContaining({
          body: expect.objectContaining({
            person_id: '21',
            unit_id: '11',
            valid_from: '2026-11-01',
          }),
          headers: { 'Idempotency-Key': expect.any(String) },
        }),
      ),
    );
    expect(await screen.findByText('Máy chủ đã lưu thay đổi.')).toBeTruthy();
  });
  it('BQL cannot approve their own relation and rejection requires a reason', async () => {
    mock.user = { id: '9', roles: [{ role_code: 'BQL_HEAD' }] };
    show();
    expect(
      ((await screen.findByRole('button', { name: 'Duyệt #31' })) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByRole('button', { name: 'Từ chối #31' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    cleanup();
    mock.user.id = '1';
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Từ chối #31' }));
    expect((screen.getByLabelText('Lý do từ chối') as HTMLTextAreaElement).required).toBe(true);
    fireEvent.change(screen.getByLabelText('Lý do từ chối'), {
      target: { value: 'Cần kiểm tra hồ sơ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận' }));
    await waitFor(() =>
      expect(mock.post).toHaveBeenCalledWith(
        '/residencies/{id}/reject',
        expect.objectContaining({
          params: { path: { id: '31' } },
          body: { reason: 'Cần kiểm tra hồ sơ' },
        }),
      ),
    );
  });
  it('QA-08: the approval queue names the person and the unit', async () => {
    mock.user = { id: '1', roles: [{ role_code: 'BQL_HEAD' }] };
    const list = mock.get.getMockImplementation()!;
    mock.get.mockImplementation(async (path: string) =>
      path === '/persons/{id}'
        ? { data: { id: '21', full_name: 'Nguyễn Văn Demo-21' } }
        : list(path),
    );
    show();
    expect(await screen.findByText('Nguyễn Văn Demo-21 (#21) / A-101')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Duyệt #31' }));
    expect(screen.getByText(/cá nhân Nguyễn Văn Demo-21 \(#21\), căn A-101/)).toBeTruthy();
  });
  it('QA-08: a name the server refuses leaves the number', async () => {
    mock.user = { id: '1', roles: [{ role_code: 'BQL_HEAD' }] };
    const list = mock.get.getMockImplementation()!;
    mock.get.mockImplementation(async (path: string) => {
      if (path === '/persons/{id}') throw new ApiProblem(404, 'NOT_FOUND', { message: 'Không có' });
      return list(path);
    });
    show();
    expect(await screen.findByText('#21 / A-101')).toBeTruthy();
  });
  it('QA-08: HC finds the person by name; Enter searches without saving', async () => {
    const list = mock.get.getMockImplementation()!;
    mock.get.mockImplementation(async (path: string) =>
      path === '/persons'
        ? { data: { items: [{ id: '21', full_name: 'Nguyễn Văn Demo-21' }], next_cursor: null } }
        : list(path),
    );
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'A-101' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tạo quan hệ cư trú' }));
    const code = screen.getByLabelText('Mã cá nhân') as HTMLInputElement;
    fireEvent.change(code, { target: { value: '99' } });
    const search = screen.getByLabelText('Tìm cá nhân theo họ tên');
    fireEvent.change(search, { target: { value: 'Demo' } });
    expect(fireEvent.keyDown(search, { key: 'Enter' })).toBe(false);
    const choice = await screen.findByLabelText('Chọn cá nhân');
    expect(mock.get).toHaveBeenCalledWith('/persons', { params: { query: { q: 'Demo' } } });
    // The code typed before the search is cleared, so it cannot be sent by mistake.
    expect(code.value).toBe('');
    fireEvent.change(choice, { target: { value: '21' } });
    expect(code.value).toBe('21');
    expect(mock.post).not.toHaveBeenCalled();
  });
  it('QA-08: changing the searched name drops the picked code, not a typed one', async () => {
    const list = mock.get.getMockImplementation()!;
    mock.get.mockImplementation(async (path: string) =>
      path === '/persons'
        ? { data: { items: [{ id: '21', full_name: 'Nguyễn Văn Demo-21' }], next_cursor: null } }
        : list(path),
    );
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'A-101' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tạo quan hệ cư trú' }));
    const code = screen.getByLabelText('Mã cá nhân') as HTMLInputElement;
    const search = screen.getByLabelText('Tìm cá nhân theo họ tên');
    fireEvent.change(search, { target: { value: 'Demo' } });
    fireEvent.keyDown(search, { key: 'Enter' });
    fireEvent.change(await screen.findByLabelText('Chọn cá nhân'), { target: { value: '21' } });
    expect(code.value).toBe('21');
    fireEvent.change(search, { target: { value: 'Người khác' } });
    expect(code.value).toBe('');
    expect(screen.queryByLabelText('Chọn cá nhân')).toBeNull();
    fireEvent.change(code, { target: { value: '99' } });
    fireEvent.change(search, { target: { value: 'Người khác nữa' } });
    expect(code.value).toBe('99');
  });
  it('QA-08: "load more" reads only new names; another account reads them again', async () => {
    mock.user = { id: '1', roles: [{ role_code: 'BQL_HEAD' }] };
    const list = mock.get.getMockImplementation()!;
    mock.get.mockImplementation(
      async (
        path: string,
        init?: { params?: { path?: { id: string }; query?: { cursor?: string } } },
      ) => {
        if (path === '/persons/{id}') {
          const id = init!.params!.path!.id;
          return { data: { id, full_name: `Người Demo-${id}` } };
        }
        if (path === '/residencies')
          return init?.params?.query?.cursor
            ? {
                data: {
                  items: [{ ...relation, id: '32', person_id: '22' }],
                  next_cursor: null,
                },
              }
            : { data: { items: [relation], next_cursor: 'p2' } };
        return list(path);
      },
    );
    const reads = () =>
      mock.get.mock.calls
        .filter(([path]) => path === '/persons/{id}')
        .map(([, init]) => init.params.path.id as string);
    const view = show();
    await screen.findByText('Người Demo-21 (#21) / A-101');
    fireEvent.click(screen.getByRole('button', { name: 'Tải thêm' }));
    await screen.findByText('Người Demo-22 (#22) / A-101');
    expect(reads()).toEqual(['21', '22']);
    mock.user = { id: '2', roles: [{ role_code: 'BQL_HEAD' }] };
    view.rerender(
      <MemoryRouter>
        <ResidencyPage />
      </MemoryRouter>,
    );
    await waitFor(() => expect(reads()).toEqual(['21', '22', '21', '22']));
  });
  it('does not claim success or automatically replay an uncertain write', async () => {
    mock.post.mockRejectedValue(new TypeError('network'));
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Tạo căn' }));
    await waitFor(() =>
      expect(screen.getAllByRole('option', { name: 'Tòa A' }).length).toBeGreaterThan(0),
    );
    fireEvent.change(screen.getAllByLabelText('Tòa').at(-1)!, { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('Mã căn'), { target: { value: 'A-102' } });
    fireEvent.change(screen.getAllByLabelText('Tầng').at(-1)!, { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận' }));
    await screen.findByText(/Chưa rõ kết quả/);
    expect(mock.post).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Máy chủ đã lưu thay đổi.')).toBeNull();
    expect((screen.getByRole('button', { name: 'Xác nhận' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });
  it('RS-23 is the only resident view when all relations ended; no write controls or future data', async () => {
    show(<ResidentArea />);
    await screen.findByText('Lịch sử của tôi');
    expect(screen.getByText(/không còn quan hệ cư trú hiệu lực/)).toBeTruthy();
    expect(screen.getByRole('cell', { name: 'A-101' })).toBeTruthy();
    expect(screen.queryByLabelText('Chọn căn')).toBeNull();
    expect(mock.post).not.toHaveBeenCalled();
    expect(mock.patch).not.toHaveBeenCalled();
  });
  it('RS-02 does not silently select the first current unit; current resident can access history', async () => {
    mock.get.mockResolvedValue({ data: { ...history, active_unit_ids: ['11', '12'] } });
    show(<ResidentArea />);
    const select = await screen.findByLabelText('Chọn căn');
    expect((select as HTMLSelectElement).value).toBe('');
    fireEvent.change(select, { target: { value: '12' } });
    expect(screen.getByText(/Căn đang chọn: #12/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Lịch sử' }));
    expect(screen.getByText('Lịch sử của tôi')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Về căn đang ở' })).toBeTruthy();
  });
  it('read failure shows retry without reporting an empty history', async () => {
    mock.get.mockRejectedValue(new ApiProblem(503, 'INTERNAL', { message: 'Tạm gián đoạn' }));
    show(<ResidentArea historyOnly />);
    await screen.findByRole('alert');
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeTruthy();
    expect(screen.queryByText('Chưa có dữ liệu phù hợp.')).toBeNull();
  });
});
