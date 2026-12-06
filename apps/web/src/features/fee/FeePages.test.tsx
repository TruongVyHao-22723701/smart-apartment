import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiProblem } from '../../app/problems';
import { FeeBatchPage } from './FeeBatchPage';
import { ResidentFeePage } from './ResidentFeePage';

const mocked = vi.hoisted(() => ({
  user: { id: '1', roles: [{ role_code: 'ACCOUNTANT', scope: 'building' }] } as {
    id: string;
    roles: { role_code: string; scope: string }[];
  },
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

const LABEL = 'Thông báo phí quản lý, không phải hóa đơn thuế';
let batchStatus = 'draft';
const batch = () => ({
  id: '5',
  period_id: '7',
  building_id: '1',
  version: 1,
  status: batchStatus,
  issue_state: 'not_started',
  submitted_by: null,
  submitted_at: null,
  reviewed_by: null,
  reviewed_at: null,
  approved_by: null,
  approved_at: null,
  issued_at: null,
  draft_job_id: '42',
  issue_job_id: null,
  notice_count: 1,
  missing_reading_count: 2,
  total_vnd: 1250000,
  steps: [],
  last_reject_reason: 'Sai đơn giá',
});
const summary = {
  id: '9',
  unit_id: '11',
  building_id: '1',
  period_id: '7',
  period_month: '2026-11',
  batch_id: '5',
  status: 'draft',
  missing_reading: true,
  total_vnd: 1250000,
  due_date: '2026-12-10',
  issued_at: null,
  label: LABEL,
};
const notice = {
  ...summary,
  version: 1,
  replaces_notice_id: null,
  lines: [
    {
      id: '21',
      fee_type_id: '1',
      fee_type_code: 'management',
      fee_type_name: 'Phí quản lý',
      amount_vnd: 350000,
      basis: {},
      manual_reason: null,
      consumption_from: null,
      consumption_to: null,
    },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  batchStatus = 'draft';
  mocked.user = { id: '1', roles: [{ role_code: 'ACCOUNTANT', scope: 'building' }] };
  mocked.get.mockImplementation(async (path: string) => {
    const data: Record<string, unknown> = {
      '/billing-periods': { items: [{ id: '7', code: '2026-11' }] },
      '/buildings': { items: [{ id: '1', name: 'Tòa A' }] },
      '/fee-batches': { items: [batch()], next_cursor: null },
      '/fee-batches/{id}': batch(),
      '/fee-batches/{id}/blocked-units': { unit_ids: ['30'] },
      '/fee-notices': { items: [summary], next_cursor: null },
      '/fee-notices/{id}': notice,
      '/jobs/{id}': { id: '42', status: 'done', children: { total: 3, done: 3 } },
    };
    return { data: data[path] };
  });
  mocked.post.mockResolvedValue({ data: { batch_id: '5', version: 1, job_id: '42' } });
  mocked.patch.mockResolvedValue({ data: notice });
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});
afterEach(cleanup);

const show = (ui = <FeeBatchPage />) => render(<MemoryRouter>{ui}</MemoryRouter>);

describe('UF-K1 accountant', () => {
  it('denies roles outside fee staff without fetching', () => {
    mocked.user = { id: '2', roles: [{ role_code: 'GUARD', scope: 'building' }] };
    show();
    expect(screen.getByText('Không có quyền xem thông báo phí')).toBeTruthy();
    expect(mocked.get).not.toHaveBeenCalled();
  });

  it('shows a failed list read as an error with a retry, not as loading (RV-05)', async () => {
    const ok = mocked.get.getMockImplementation()!;
    let fail = true;
    mocked.get.mockImplementation(async (path: string) => {
      if (path === '/fee-batches' && fail)
        throw new ApiProblem(403, 'FORBIDDEN', { message: 'Bước duyệt đang tắt' });
      return ok(path);
    });
    show();
    await screen.findByText('Bước duyệt đang tắt');
    expect(screen.queryByText('Đang tải dữ liệu…')).toBeNull();
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByRole('button', { name: 'Xem lô #5' })).toBeTruthy();
    expect(screen.queryByText('Bước duyệt đang tắt')).toBeNull();
  });

  it('does not keep loading when the periods and buildings cannot be read', async () => {
    mocked.get.mockRejectedValue(new ApiProblem(503, 'INTERNAL', { message: 'Tạm gián đoạn' }));
    show();
    await screen.findByText('Tạm gián đoạn');
    expect(screen.queryByText('Đang tải dữ liệu…')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull();
  });

  it('starts a draft with an idempotency key and shows the job result', async () => {
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Lập dự thảo thông báo phí' }));
    await waitFor(() =>
      expect(mocked.post).toHaveBeenCalledWith('/fee-notices/draft-batch', {
        body: { period_id: '7', building_id: '1' },
        headers: { 'Idempotency-Key': expect.any(String) },
      }),
    );
    expect(await screen.findByText('Đã lập xong dự thảo.')).toBeTruthy();
  });

  it('keeps the batch list when a change event repeats the chosen period or building', async () => {
    show();
    await screen.findByRole('button', { name: 'Xem lô #5' });
    fireEvent.change(screen.getByLabelText('Kỳ thanh toán'), { target: { value: '7' } });
    fireEvent.change(screen.getByLabelText('Tòa nhà'), { target: { value: '1' } });
    // Nothing is refetched for an unchanged scope, so the list must not fall back to "loading".
    expect(screen.getByRole('button', { name: 'Xem lô #5' })).toBeTruthy();
    expect(screen.queryByText('Đang tải dữ liệu…')).toBeNull();
  });

  it('shows warnings, reject reason and submit on a draft batch', async () => {
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Xem lô #5' }));
    expect(await screen.findByText(/2 căn thiếu chỉ số nước/)).toBeTruthy();
    expect(screen.getByText(/1 căn thiếu diện tích/)).toBeTruthy();
    expect(screen.getByText('Lý do trả về: Sai đơn giá')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Trình lô' }));
    await waitFor(() =>
      expect(mocked.post).toHaveBeenCalledWith(
        '/fee-batches/{id}/submit',
        expect.objectContaining({
          params: expect.objectContaining({ path: { id: '5' } }),
        }),
      ),
    );
  });

  it('requires a reason for a manual line and shows the tax label', async () => {
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Xem lô #5' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Sửa căn 11' }));
    expect((await screen.findAllByText(LABEL)).length).toBeGreaterThan(0);
    fireEvent.change(screen.getByLabelText('Số tiền khoản thủ công (đồng)'), {
      target: { value: '150000' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Thêm khoản' }));
    expect(await screen.findByText('Khoản thủ công cần lý do.')).toBeTruthy();
    expect(mocked.post).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/Lý do khoản thủ công/), {
      target: { value: 'Phí phát sinh' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Thêm khoản' }));
    await waitFor(() =>
      expect(mocked.post).toHaveBeenCalledWith(
        '/fee-notices/{id}/lines',
        expect.objectContaining({ body: { amount_vnd: 150000, reason: 'Phí phát sinh' } }),
      ),
    );
  });
});

describe('UF-B2 reviewer', () => {
  it('offers actions by status only and rejects with a reason', async () => {
    batchStatus = 'pending_review';
    mocked.user = { id: '3', roles: [{ role_code: 'BQL_HEAD', scope: 'building' }] };
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Xem lô #5' }));
    expect(await screen.findByRole('button', { name: 'Duyệt lô' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Trình lô' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Lập dự thảo thông báo phí' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Trả về' }));
    fireEvent.change(await screen.findByLabelText('Lý do (bắt buộc)'), {
      target: { value: 'Sai đơn giá' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận' }));
    await waitFor(() =>
      expect(mocked.post).toHaveBeenCalledWith(
        '/fee-batches/{id}/reject',
        expect.objectContaining({ body: { reason: 'Sai đơn giá' } }),
      ),
    );
  });

  it('lists batches for the BQT without the period and building lookups (QA-02)', async () => {
    batchStatus = 'pending_bqt';
    mocked.user = { id: '4', roles: [{ role_code: 'BQT_REP', scope: 'global' }] };
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Xem lô #5' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Ban quản trị duyệt' }));
    await waitFor(() =>
      expect(mocked.post).toHaveBeenCalledWith(
        '/fee-batches/{id}/approve-bqt',
        expect.objectContaining({
          params: expect.objectContaining({ path: { id: '5' } }),
        }),
      ),
    );
    expect(mocked.get).toHaveBeenCalledWith(
      '/fee-batches',
      expect.objectContaining({ params: { query: { limit: 50 } } }),
    );
    const paths = mocked.get.mock.calls.map(([path]) => path as string);
    expect(paths).not.toContain('/billing-periods');
    expect(paths).not.toContain('/buildings');
    expect(screen.queryByLabelText('Kỳ thanh toán')).toBeNull();
  });

  it('offers issue on an approved batch to the BQL head (S06-4)', async () => {
    batchStatus = 'approved';
    mocked.user = { id: '3', roles: [{ role_code: 'BQL_HEAD', scope: 'building' }] };
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Xem lô #5' }));
    const issue = await screen.findByRole('button', { name: 'Phát hành' });
    expect((issue as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(issue);
    await waitFor(() =>
      expect(mocked.post).toHaveBeenCalledWith(
        '/fee-batches/{id}/issue',
        expect.objectContaining({ params: expect.objectContaining({ path: { id: '5' } }) }),
      ),
    );
  });
});

describe('L-14 held notice', () => {
  it('lets the BQL head issue a notice an issued batch left behind', async () => {
    batchStatus = 'issued';
    mocked.user = { id: '3', roles: [{ role_code: 'BQL_HEAD', scope: 'building' }] };
    const base = mocked.get.getMockImplementation()!;
    mocked.get.mockImplementation(
      async (path: string, opts?: { params?: { query?: { status?: string } } }) => {
        if (path !== '/fee-notices') return base(path);
        const status = opts?.params?.query?.status;
        const items = status === 'pending_bqt' ? [] : [{ ...summary, status: 'pending_review' }];
        return { data: { items, next_cursor: null } };
      },
    );
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Xem lô #5' }));
    fireEvent.click(await screen.findByRole('button', { name: /^Phát hành riêng căn/ }));
    await waitFor(() =>
      expect(mocked.post).toHaveBeenCalledWith(
        '/fee-notices/{id}/issue',
        expect.objectContaining({ params: expect.objectContaining({ path: { id: '9' } }) }),
      ),
    );
  });
});

describe('G11 printed notices', () => {
  it('loads the issued notices of a batch onto a print sheet', async () => {
    batchStatus = 'issued';
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Xem lô #5' }));
    fireEvent.click(await screen.findByRole('button', { name: 'In thông báo phí của lô' }));
    const sheet = await screen.findByRole('dialog', { name: 'Bản in thông báo phí' });
    expect(sheet.textContent).toContain('Thông báo phí kỳ 2026-11');
    expect(sheet.textContent).toContain(LABEL);
    expect(document.body.classList.contains('printing-notices')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Đóng bản in' }));
    expect(document.body.classList.contains('printing-notices')).toBe(false);
  });
});

describe('UF-R2 resident', () => {
  it('lists issued notices and shows the label on the detail', async () => {
    mocked.user = { id: '4', roles: [{ role_code: 'RESIDENT', scope: 'unit' }] };
    show(<ResidentFeePage />);
    // QA-06: the month of the period, not its code number.
    fireEvent.click(await screen.findByRole('button', { name: 'Xem chi tiết kỳ 11/2026' }));
    expect(await screen.findByText(LABEL)).toBeTruthy();
    expect(screen.getByText('Kỳ 11/2026')).toBeTruthy();
    expect(screen.queryByText(/Kỳ 7/)).toBeNull();
    expect(mocked.get).not.toHaveBeenCalledWith('/billing-periods', expect.anything());
    expect(screen.getByText('Phí quản lý')).toBeTruthy();
    expect(mocked.get).toHaveBeenCalledWith(
      '/fee-notices',
      expect.objectContaining({ params: { query: { status: 'issued', limit: 50 } } }),
    );
  });

  it('denies non-residents', () => {
    show(<ResidentFeePage />);
    expect(screen.getByText('Không có quyền xem thông báo phí')).toBeTruthy();
  });
});
