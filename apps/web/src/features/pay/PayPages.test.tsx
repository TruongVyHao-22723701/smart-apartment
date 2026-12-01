import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mapProblem } from '../../app/problems';
import { AdjustmentPage } from './AdjustmentPage';
import { PaymentPage } from './PaymentPage';
import { PeriodClosePage } from './PeriodClosePage';
import { PayMenu } from './routes';

const mocked = vi.hoisted(() => ({
  user: { id: '1', roles: [] as { role_code: string; building_id: string | null }[] },
  get: vi.fn(),
  post: vi.fn(),
}));
vi.mock('../auth/session', () => ({ useSession: () => ({ user: mocked.user }) }));
vi.mock('../auth/session-api', () => ({
  createSessionApi: () => ({ client: { GET: mocked.get, POST: mocked.post } }),
}));

const as = (role_code: string) => {
  mocked.user = { id: '1', roles: [{ role_code, building_id: null }] };
};
const payment = {
  id: '50',
  receipt_no: 'BN-0001',
  status: 'recorded',
  unit_id: '11',
  building_id: '1',
  amount_vnd: 500000,
  method: 'cash',
  reference_no: 'PT-01',
  received_date: '2026-11-30',
  payer_name: null,
  allocations: [{ receivable_id: '70', amount_vnd: 350000 }],
  credit_in_vnd: 150000,
  unit_balance_vnd: 0,
  unit_credit_vnd: 150000,
  recorded_at: '2026-11-30T03:00:00Z',
};
const adjustment = {
  id: '8',
  kind: 'adjust_notice',
  status: 'pending',
  unit_id: '11',
  building_id: '1',
  target_notice_id: '9',
  target_txn_id: null,
  amount_vnd: -50000,
  reason: 'Sai chỉ số',
  evidence_file_id: '90',
  created_at: '2026-11-30T03:00:00Z',
  credit_in_vnd: 0,
};
const period = {
  id: '7',
  code: '2026-11',
  cutoff_date: '2026-11-25',
  financial_closed_at: null,
};
let responses: Record<string, unknown>;

beforeEach(() => {
  vi.clearAllMocks();
  as('ACCOUNTANT');
  responses = {
    '/buildings': { items: [{ id: '1', name: 'Tòa A' }] },
    '/units': { items: [{ id: '11', code: 'A-0101' }], next_cursor: null },
    '/payments': { items: [], next_cursor: null },
    '/receivables': { items: [], next_cursor: null },
    '/units/{id}/credit': { unit_id: '11', receivable_vnd: 0, credit_vnd: 200000, overdue_vnd: 0 },
    '/adjustments': { items: [adjustment], next_cursor: null },
    '/billing-periods': { items: [period] },
  };
  mocked.get.mockImplementation(async (path: string) => ({ data: responses[path] }));
  mocked.post.mockResolvedValue({ data: payment });
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});
afterEach(cleanup);

const show = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const keyOf = (call: number) =>
  (mocked.post.mock.calls[call]![1] as { params: { header: Record<string, string> } }).params
    .header['Idempotency-Key'];
const attach = (label: string | RegExp) =>
  fireEvent.change(screen.getByLabelText(label), {
    target: { files: [new File(['x'], 'bao-cao.pdf', { type: 'application/pdf' })] },
  });

describe('money menu and role gate', () => {
  it('lists only the screens of the role', () => {
    show(<PayMenu role="TREASURER" />);
    expect(screen.getByRole('link', { name: 'Ghi thu' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Đóng sổ kỳ' })).toBeNull();
  });

  it.each([
    ['Ghi thu', PaymentPage],
    ['Điều chỉnh và hoàn tiền', AdjustmentPage],
    ['Đối soát và đóng sổ kỳ', PeriodClosePage],
  ])('denies %s to a guard without fetching', (title, Page) => {
    as('GUARD');
    show(<Page />);
    expect(screen.getByText(`Không có quyền xem: ${title}`)).toBeTruthy();
    expect(mocked.get).not.toHaveBeenCalled();
  });
});

describe('payment entry', () => {
  async function fill() {
    show(<PaymentPage />);
    await screen.findByRole('option', { name: 'A-0101' });
    type('Căn', '11');
    type('Số tiền (đồng)', '500.000');
    type('Số tham chiếu (bắt buộc)', 'PT-01');
    fireEvent.click(screen.getByRole('button', { name: 'Ghi thu' }));
  }

  it('records with an idempotency key and shows the allocation', async () => {
    await fill();
    expect(await screen.findByText(/Biên nhận BN-0001/)).toBeTruthy();
    expect(mocked.post).toHaveBeenCalledWith('/payments', {
      body: expect.objectContaining({ unit_id: '11', building_id: '1', amount_vnd: 500000 }),
      params: { header: { 'Idempotency-Key': expect.any(String) } },
    });
    expect(screen.getByText(/Dư có \+150/)).toBeTruthy();
  });

  it('asks for a reason on a suspected duplicate, then records under a new key', async () => {
    mocked.post.mockRejectedValueOnce(
      mapProblem(409, { code: 'PAYMENT_DUPLICATE_WARNING', detail: 'Trùng tham chiếu PT-01' }),
    );
    await fill();
    expect(await screen.findByText(/Cảnh báo trùng: Trùng tham chiếu PT-01/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Vẫn ghi' }));
    expect(screen.getByText('Vui lòng nhập lý do.')).toBeTruthy();
    expect(mocked.post).toHaveBeenCalledTimes(1);
    type('Lý do vẫn ghi', 'Hai lần nộp khác nhau');
    fireEvent.click(screen.getByRole('button', { name: 'Vẫn ghi' }));
    expect(await screen.findByText(/Biên nhận BN-0001/)).toBeTruthy();
    expect(mocked.post.mock.calls[1]![1]).toMatchObject({
      body: { confirm_duplicate: true, duplicate_reason: 'Hai lần nộp khác nhau' },
    });
    expect(keyOf(1)).not.toBe(keyOf(0));
  });

  it('retries an unknown outcome with the same key', async () => {
    mocked.post.mockRejectedValueOnce(new TypeError('offline'));
    await fill();
    expect(await screen.findByText(/Chưa biết kết quả thao tác/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Ghi thu' }));
    expect(await screen.findByText(/Biên nhận BN-0001/)).toBeTruthy();
    expect(keyOf(1)).toBe(keyOf(0));
  });

  it('lets a project-wide treasurer pick a building from the debt report', async () => {
    as('TREASURER');
    mocked.get.mockImplementation(async (path: string, options?: unknown) => {
      if (path === '/buildings' || path === '/units') throw mapProblem(403, {}, 'GET');
      if (path === '/reports/debt-aging') {
        const { query } = (options as { params: { query: { group_by: string } } }).params;
        const row =
          query.group_by === 'tower'
            ? { key: '1', label: 'Tòa A' }
            : { key: '11', label: 'A-0101' };
        return { data: { rows: [row], next_cursor: null } };
      }
      return { data: responses[path] };
    });
    show(<PaymentPage />);
    expect(await screen.findByRole('option', { name: 'Tòa A' })).toBeTruthy();
    expect(await screen.findByRole('option', { name: 'A-0101' })).toBeTruthy();
  });
});

describe('server failure', () => {
  it('shows the error instead of taking the list of a smaller role', async () => {
    mocked.get.mockImplementation(async (path: string) => {
      if (path === '/units') throw mapProblem(500, {}, 'GET');
      return { data: responses[path] };
    });
    show(<PaymentPage />);
    expect(await screen.findByText(/Hệ thống gặp sự cố/)).toBeTruthy();
    expect(mocked.get).not.toHaveBeenCalledWith('/reports/debt-aging', expect.anything());
  });
});

describe('adjustments and refunds', () => {
  it('lets the head approve a pending request', async () => {
    as('BQL_HEAD');
    show(<AdjustmentPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Duyệt đề nghị #8' }));
    expect(await screen.findByText('Đã duyệt bước hiện tại.')).toBeTruthy();
    expect(mocked.post).toHaveBeenCalledWith('/adjustments/{id}/approve', {
      params: { path: { id: '8' }, header: { 'Idempotency-Key': expect.any(String) } },
    });
    expect(screen.queryByRole('button', { name: 'Gửi đề nghị' })).toBeNull();
  });

  it('uploads the voucher first, then requests a refund', async () => {
    mocked.post.mockImplementation(async (path: string) => ({
      data: path === '/files' ? { id: '90' } : {},
    }));
    show(<AdjustmentPage />);
    type('Loại đề nghị', 'refund');
    await screen.findByRole('option', { name: 'A-0101' });
    type('Căn', '11');
    expect(await screen.findByText(/Dư có: 200/)).toBeTruthy();
    type('Số tiền hoàn (đồng)', '100000');
    type(/không ghi dữ liệu cá nhân/, 'Trả lại tiền nộp thừa');
    fireEvent.click(screen.getByRole('button', { name: 'Gửi đề nghị' }));
    expect(screen.getByText('Vui lòng đính kèm chứng cứ.')).toBeTruthy();
    attach('Chứng từ chi (bắt buộc)');
    fireEvent.click(screen.getByRole('button', { name: 'Gửi đề nghị' }));
    expect(await screen.findByText(/Đã gửi đề nghị/)).toBeTruthy();
    expect(mocked.post.mock.calls.map((c) => c[0])).toEqual([
      '/files',
      '/units/{id}/refund-requests',
    ]);
    expect(mocked.post.mock.calls[1]![1]).toMatchObject({
      params: { path: { id: '11' } },
      body: { amount_vnd: 100000, evidence_file_id: '90' },
    });
  });

  it('keeps "load more" when a filtered page comes back empty', async () => {
    responses['/adjustments'] = { items: [], next_cursor: 'abc' };
    show(<AdjustmentPage />);
    expect(await screen.findByRole('button', { name: 'Tải thêm' })).toBeTruthy();
  });
});

describe('period close', () => {
  const finance = {
    id: '7',
    code: '2026-11',
    financial_closed_at: null,
    reconciliation_file_id: '90',
    checklist: {
      notices_issued: true,
      no_pending_adjustments: true,
      unidentified_reviewed: false,
      reconciliation_attached: true,
    },
    totals: [],
    open_receivable_vnd: 0,
  };

  it('attaches the project-wide reconciliation report and shows the checklist', async () => {
    mocked.post.mockImplementation(async (path: string) => ({
      data: path === '/files' ? { id: '90' } : finance,
    }));
    show(<PeriodClosePage />);
    await screen.findByRole('option', { name: '2026-11' });
    attach('Tệp báo cáo đã ký');
    fireEvent.click(screen.getByRole('button', { name: 'Đính kèm báo cáo' }));
    expect(await screen.findByText('Đã đính kèm báo cáo đối soát.')).toBeTruthy();
    expect(screen.getByText('Chưa đạt')).toBeTruthy();
    expect(
      (mocked.post.mock.calls[0]![1] as { body: FormData }).body.get('building_id'),
    ).toBeNull();
    expect(mocked.post.mock.calls[1]![1]).toMatchObject({ body: { file_id: '90' } });
  });

  it('closes only after the confirmation', async () => {
    as('BQL_HEAD');
    mocked.post.mockResolvedValue({ data: finance });
    show(<PeriodClosePage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Đóng sổ kỳ 2026-11' }));
    expect(mocked.post).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận đóng sổ' }));
    await waitFor(() =>
      expect(mocked.post).toHaveBeenCalledWith('/billing-periods/{id}/close', {
        params: { path: { id: '7' }, header: { 'Idempotency-Key': expect.any(String) } },
      }),
    );
  });
});
