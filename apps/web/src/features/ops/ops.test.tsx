import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useRoutes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiProblem } from '../../app/problems';
import { ReportsPage } from './ReportsPage';
import { AuditLogsPage } from './AuditLogsPage';
import { opsRoutes } from './routes';
import type { AuditEntry, AuditPage, Report } from './ops-api';

const mock = vi.hoisted(() => ({
  user: {
    id: '1',
    must_change_password: false,
    roles: [{ role_code: 'BQL_HEAD', scope: 'global' }],
  },
  loading: false,
  get: vi.fn(),
  post: vi.fn(),
}));
vi.mock('../auth/session', () => ({
  useSession: () => ({ user: mock.user, loading: mock.loading }),
}));
vi.mock('../auth/session-api', () => ({
  createSessionApi: () => ({ client: { GET: mock.get, POST: mock.post } }),
}));

const report: Report = {
  name: 'debt-aging-summary',
  as_of: '2026-11-13',
  detail: 'full',
  columns: ['building_id', 'period_code', 'total'],
  rows: [{ building_id: '101', period_code: '2026-11', total: 1500000 }],
  totals: { total: 1500000 },
};
const waterLoss: Report = {
  name: 'water-loss',
  as_of: '2026-11-13',
  detail: 'full',
  columns: ['building_id', 'period_code', 'master_m3_x1000', 'loss_m3_x1000', 'loss_pct'],
  rows: [
    {
      building_id: '101',
      period_code: '*',
      master_m3_x1000: 120500,
      loss_m3_x1000: '',
      loss_pct: 4.5,
    },
  ],
  totals: { master_m3_x1000: 120500, loss_pct: 4.5 },
};
const entry: AuditEntry = {
  id: '30',
  occurred_at: '2026-11-12T18:30:00Z',
  actor_user_id: '1',
  action: 'synthetic.update',
  object_type: 'synthetic',
  object_id: '5',
  building_id: '101',
  before: { value: 'old' },
  after: { value: 'new' },
  reason: 'Dữ liệu tổng hợp',
  corrects_audit_id: null,
  corrected_by: [],
};
const logs: AuditPage = { items: [entry], next_cursor: null, summary: null };
const forbidden = () =>
  new ApiProblem(403, 'FORBIDDEN', {
    message: 'Bạn không có quyền thực hiện thao tác này',
    requestId: 'synthetic-request',
  });
const show = (page = <ReportsPage />) => render(<MemoryRouter>{page}</MemoryRouter>);
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}
beforeEach(() => {
  vi.resetAllMocks();
  mock.user = {
    id: '1',
    must_change_password: false,
    roles: [{ role_code: 'BQL_HEAD', scope: 'global' }],
  };
  mock.loading = false;
  mock.get.mockImplementation(async (path: string) => ({
    data: path === '/audit-logs' ? logs : report,
  }));
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.stubGlobal(
    'URL',
    class extends URL {
      static override createObjectURL = vi.fn(() => 'blob:synthetic');
      static override revokeObjectURL = vi.fn();
    },
  );
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('Báo cáo theo vai (UF-B10, UF-T1)', () => {
  it('does not read data while loading session, denied, or password change required', () => {
    mock.loading = true;
    const view = show();
    expect(screen.getByRole('status').textContent).toContain('Đang tải');
    expect(mock.get).not.toHaveBeenCalled();
    mock.loading = false;
    mock.user.roles = [{ role_code: 'GUARD', scope: 'global' }];
    view.rerender(
      <MemoryRouter>
        <ReportsPage />
      </MemoryRouter>,
    );
    expect(screen.getByRole('alert').textContent).toContain('không có quyền');
    mock.user.must_change_password = true;
    view.rerender(
      <MemoryRouter>
        <ReportsPage />
      </MemoryRouter>,
    );
    expect(mock.get).not.toHaveBeenCalled();
  });
  it('renders labels, Vietnam business day, amounts and applied building filter', async () => {
    show();
    const table = await screen.findByRole('table');
    expect(within(table).getByRole('columnheader', { name: 'Tổng công nợ' })).toBeTruthy();
    expect(table.textContent).toContain('1.500.000');
    expect(screen.getByText(/Số liệu ngày 13\/11\/2026/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Mã tòa'), { target: { value: '102' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xem báo cáo' }));
    await waitFor(() =>
      expect(mock.get).toHaveBeenLastCalledWith(
        '/reports/{name}',
        expect.objectContaining({
          params: { path: { name: 'debt-aging-summary' }, query: { building_id: '102' } },
        }),
      ),
    );
  });
  it('names buildings in a select when the viewer may read them', async () => {
    mock.get.mockImplementation(async (path: string) => ({
      data:
        path === '/buildings'
          ? { items: [{ id: '101', name: 'Tòa A (tổng hợp)' }] }
          : path === '/audit-logs'
            ? logs
            : report,
    }));
    show();
    const table = await screen.findByRole('table');
    await waitFor(() => expect(table.textContent).toContain('Tòa A (tổng hợp)'));
    fireEvent.change(await screen.findByLabelText('Tòa'), { target: { value: '101' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xem báo cáo' }));
    await waitFor(() =>
      expect(mock.get).toHaveBeenLastCalledWith(
        '/reports/{name}',
        expect.objectContaining({
          params: { path: { name: 'debt-aging-summary' }, query: { building_id: '101' } },
        }),
      ),
    );
  });
  it('shows water loss in m³ and percent, blanks as a dash, and never totals a percentage', async () => {
    mock.get.mockResolvedValue({ data: waterLoss });
    show();
    const cells = within(await screen.findByRole('table')).getAllByRole('cell');
    expect(cells.map((c) => c.textContent)).toEqual(['Tòa #101', 'Tất cả', '120,5', '—', '4,5%']);
    const totals = screen.getByLabelText('Tổng số liệu');
    expect(totals.textContent).toContain('120,5');
    expect(totals.textContent).not.toContain('Tỷ lệ');
  });
  it('restricts technicians to technical reports with no export', async () => {
    mock.user.roles = [{ role_code: 'TECH', scope: 'building' }];
    mock.get.mockResolvedValue({
      data: {
        ...report,
        name: 'overdue-tickets',
        columns: ['building_id', 'overdue'],
        rows: [{ building_id: '101', overdue: 2 }],
        totals: { overdue: 2 },
      },
    });
    show();
    await screen.findByRole('table');
    expect(screen.getAllByRole('option').map((o) => (o as HTMLOptionElement).value)).toEqual([
      'overdue-tickets',
      'overdue-maintenance',
    ]);
    expect(screen.queryByRole('button', { name: 'Tải CSV' })).toBeNull();
    expect(screen.getByRole('main').className).toContain('text-lg');
  });
  it('uses the server summary shape for BQT and hides export', async () => {
    mock.user.roles = [{ role_code: 'BQT_REP', scope: 'global' }];
    mock.get.mockResolvedValue({
      data: {
        ...report,
        detail: 'summary',
        columns: ['building_id', 'total'],
        rows: [{ building_id: '101', total: 1 }],
      },
    });
    show();
    await screen.findByRole('table');
    expect(screen.getByText(/Chỉ tổng hợp theo tòa/)).toBeTruthy();
    expect(screen.queryByRole('columnheader', { name: 'Kỳ' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Tải CSV' })).toBeNull();
  });
  it('handles loading, permission errors with support id, retry and empty rows', async () => {
    const pending = deferred<{ data: Report }>();
    mock.get.mockReturnValueOnce(pending.promise);
    show();
    expect(screen.getByRole('status').textContent).toContain('Đang tải');
    await act(async () => pending.resolve({ data: { ...report, rows: [], totals: {} } }));
    expect(await screen.findByText(/Không có số liệu/)).toBeTruthy();
    mock.get.mockRejectedValueOnce(forbidden());
    fireEvent.click(screen.getByRole('button', { name: 'Xem báo cáo' }));
    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      expect.stringContaining('synthetic-request'),
    );
    expect((screen.getByRole('button', { name: 'Tải CSV' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByRole('table')).toBeTruthy();
  });
  it('ignores an obsolete response after applying another filter', async () => {
    const pending = deferred<{ data: Report }>();
    mock.get.mockReturnValueOnce(pending.promise);
    show();
    fireEvent.change(screen.getByLabelText('Báo cáo'), { target: { value: 'overdue-tickets' } });
    mock.get.mockResolvedValueOnce({ data: { ...report, name: 'overdue-tickets' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xem báo cáo' }));
    await screen.findByRole('table');
    await act(async () => pending.resolve({ data: report }));
    expect(screen.getByRole('table').querySelector('caption')?.textContent).toBe(
      'Phản ánh quá hạn',
    );
  });
  it('downloads only a successful server CSV, disables duplicate requests and revokes the blob URL', async () => {
    const pending = deferred<{ data: Blob }>();
    mock.post.mockReturnValueOnce(pending.promise);
    show();
    await screen.findByRole('table');
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole('button', { name: 'Tải CSV' }));
    expect(
      (screen.getByRole('button', { name: 'Đang tải CSV…' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    const blob = new Blob(['\uFEFFtotal\r\n1500000\r\n'], { type: 'text/csv' });
    await act(async () => pending.resolve({ data: blob }));
    expect(URL.createObjectURL).toHaveBeenCalledWith(blob);
    expect(mock.post).toHaveBeenCalledTimes(1);
    expect(mock.post).toHaveBeenCalledWith(
      '/reports/{name}/export',
      expect.objectContaining({
        params: { path: { name: 'debt-aging-summary' }, query: { building_id: undefined } },
        parseAs: 'blob',
      }),
    );
    act(() => vi.runAllTimers());
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:synthetic');
  });
  it('shows a failed CSV request without creating a download', async () => {
    mock.post.mockRejectedValueOnce(forbidden());
    show();
    await screen.findByRole('table');
    fireEvent.click(screen.getByRole('button', { name: 'Tải CSV' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });
});

describe('Nhật ký và bản đính chính (FR-AUD-01/04/07)', () => {
  it('renders BQT counts with no individual/date filters, row data or correction', async () => {
    mock.user.roles = [{ role_code: 'BQT_REP', scope: 'global' }];
    mock.get.mockResolvedValue({
      data: {
        items: [],
        next_cursor: null,
        summary: [{ action: 'synthetic.update', object_type: 'synthetic', count: 3 }],
      },
    });
    show(<AuditLogsPage />);
    await screen.findByRole('table');
    expect(screen.getByRole('columnheader', { name: 'Số bản ghi' })).toBeTruthy();
    expect(screen.queryByLabelText('Mã người thao tác')).toBeNull();
    expect(screen.queryByLabelText('Mã đối tượng')).toBeNull();
    expect(screen.queryByLabelText(/Từ ngày/)).toBeNull();
    expect(screen.queryByRole('button', { name: /Đính chính/ })).toBeNull();
    expect(screen.queryByText('Dữ liệu tổng hợp')).toBeNull();
    fireEvent.change(screen.getByLabelText('Hành động'), { target: { value: 'synthetic.update' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tra cứu' }));
    await waitFor(() =>
      expect(mock.get).toHaveBeenLastCalledWith(
        '/audit-logs',
        expect.objectContaining({ params: { query: { limit: 25, action: 'synthetic.update' } } }),
      ),
    );
  });
  it('does not read logs for financial-only users and gives SYSADMIN no correction', async () => {
    mock.user.roles = [{ role_code: 'ACCOUNTANT', scope: 'global' }];
    const view = show(<AuditLogsPage />);
    expect(mock.get).not.toHaveBeenCalled();
    mock.user.roles = [{ role_code: 'SYSADMIN', scope: 'global' }];
    view.rerender(
      <MemoryRouter>
        <AuditLogsPage />
      </MemoryRouter>,
    );
    await screen.findByRole('table');
    expect(screen.queryByRole('button', { name: /Đính chính/ })).toBeNull();
  });
  it('searches by allowed fields, displays Vietnam time and validates the date range', async () => {
    show(<AuditLogsPage />);
    await screen.findByRole('table');
    expect(
      screen.getByRole('cell', { name: /01:30.*13\/11\/2026|13\/11\/2026.*01:30/ }),
    ).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Mã người thao tác'), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('Mã đối tượng'), { target: { value: '5' } });
    fireEvent.change(screen.getByLabelText(/Từ ngày/), { target: { value: '2026-11-01' } });
    fireEvent.change(screen.getByLabelText(/Đến ngày/), { target: { value: '2026-11-13' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tra cứu' }));
    await waitFor(() =>
      expect(mock.get).toHaveBeenLastCalledWith(
        '/audit-logs',
        expect.objectContaining({
          params: {
            query: {
              limit: 25,
              actor_user_id: '2',
              object_id: '5',
              from: '2026-11-01',
              to: '2026-11-13',
            },
          },
        }),
      ),
    );
    await screen.findByRole('table');
    fireEvent.change(screen.getByLabelText(/Từ ngày/), { target: { value: '2026-12-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tra cứu' }));
    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      expect.stringContaining('Từ ngày phải'),
    );
    expect(mock.get).toHaveBeenCalledTimes(2);
  });
  it('keeps rows and opaque cursor after paging failure, retries and appends without duplicates', async () => {
    mock.get
      .mockResolvedValueOnce({ data: { ...logs, next_cursor: 'opaque:next' } })
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({
        data: { ...logs, items: [entry, { ...entry, id: '29' }], next_cursor: null },
      });
    show(<AuditLogsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Tải thêm' }));
    expect(await screen.findByRole('button', { name: 'Thử tải thêm' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Đính chính #30' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Thử tải thêm' }));
    expect(await screen.findByRole('button', { name: 'Đính chính #29' })).toBeTruthy();
    expect(mock.get.mock.calls[1]?.[1].params.query.cursor).toBe('opaque:next');
    expect(mock.get.mock.calls[2]?.[1].params.query.cursor).toBe('opaque:next');
    expect(screen.getAllByRole('button', { name: 'Đính chính #30' })).toHaveLength(1);
  });
  it('clears the old cursor and rows when applying a new search', async () => {
    mock.get
      .mockResolvedValueOnce({ data: { ...logs, next_cursor: 'cursor' } })
      .mockResolvedValueOnce({ data: { ...logs, items: [{ ...entry, id: '29' }] } })
      .mockResolvedValueOnce({ data: { ...logs, items: [] } });
    show(<AuditLogsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Tải thêm' }));
    await screen.findByRole('button', { name: 'Đính chính #29' });
    fireEvent.click(screen.getByRole('button', { name: 'Tra cứu' }));
    expect(await screen.findByText(/Không có nhật ký phù hợp/)).toBeTruthy();
    expect(mock.get.mock.calls[2]?.[1].params.query).toEqual({ limit: 25 });
    expect(screen.queryByRole('table')).toBeNull();
  });
  it('shows the original values and links, and never offers to correct a correction', async () => {
    mock.get.mockResolvedValue({
      data: {
        ...logs,
        items: [
          { ...entry, id: '31', corrects_audit_id: '30' },
          { ...entry, corrected_by: ['31'] },
        ],
      },
    });
    show(<AuditLogsPage />);
    await screen.findByRole('table');
    expect(screen.getByText('Đính chính bản gốc #30')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Đính chính #31' })).toBeNull();
    expect(screen.getByText('Bản đính chính: #31')).toBeTruthy();
    expect(screen.getAllByText(/"value": "old"/)).toHaveLength(2);
    expect(screen.queryByRole('button', { name: /Sửa|Xóa/ })).toBeNull();
  });
  it('validates whitespace reason, locks the dialog, retries unchanged content with the same key and preserves the original', async () => {
    const pending = deferred<{ data: { id: string; corrects_audit_id: string } }>();
    mock.post.mockRejectedValueOnce(new TypeError('offline')).mockReturnValueOnce(pending.promise);
    show(<AuditLogsPage />);
    const open = await screen.findByRole('button', { name: 'Đính chính #30' });
    open.focus();
    fireEvent.click(open);
    const reason = screen.getByLabelText('Lý do (bắt buộc)');
    fireEvent.change(reason, { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Thêm bản đính chính' }));
    expect(screen.getByText('Vui lòng nhập lý do.')).toBeTruthy();
    expect(document.activeElement).toBe(reason);
    expect(mock.post).not.toHaveBeenCalled();
    fireEvent.change(reason, { target: { value: '  Sai mô tả  ' } });
    fireEvent.change(screen.getByLabelText('Nội dung đúng'), {
      target: { value: '  Nội dung tổng hợp  ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Thêm bản đính chính' }));
    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      expect.stringContaining('Chưa biết kết quả'),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Thêm bản đính chính' }));
    expect((screen.getByRole('button', { name: 'Quay lại' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect(screen.queryByText(/Đã thêm bản đính chính/)).toBeNull();
    expect(mock.post.mock.calls[0]?.[1].params.header['idempotency-key']).toBe(
      mock.post.mock.calls[1]?.[1].params.header['idempotency-key'],
    );
    expect(mock.post.mock.calls[1]?.[1].body).toEqual({
      reason: 'Sai mô tả',
      note: 'Nội dung tổng hợp',
    });
    await act(async () => pending.resolve({ data: { id: '31', corrects_audit_id: '30' } }));
    expect(await screen.findByText(/Đã thêm bản đính chính #31/)).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(open);
    expect(screen.getByText('Bản đính chính: #31')).toBeTruthy();
    expect(screen.getByText(/"value": "old"/)).toBeTruthy();
  });
  it('reports a server correction denial without a success and restores focus when closed', async () => {
    mock.post.mockRejectedValueOnce(forbidden());
    show(<AuditLogsPage />);
    const open = await screen.findByRole('button', { name: 'Đính chính #30' });
    open.focus();
    fireEvent.click(open);
    fireEvent.change(screen.getByLabelText('Lý do (bắt buộc)'), {
      target: { value: 'Lý do tổng hợp' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Thêm bản đính chính' }));
    await screen.findByRole('alert');
    expect(screen.queryByText(/Đã thêm bản đính chính/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Quay lại' }));
    expect(document.activeElement).toBe(open);
  });
  it('exports route objects that render within an existing session router', async () => {
    function Routes() {
      return useRoutes(opsRoutes);
    }
    render(
      <MemoryRouter initialEntries={['/audit-logs']}>
        <Routes />
      </MemoryRouter>,
    );
    expect(await screen.findByRole('heading', { name: 'Nhật ký thao tác' })).toBeTruthy();
    await screen.findByRole('table');
  });
});
