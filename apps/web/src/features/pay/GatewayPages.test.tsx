import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PaymentExceptionsPage, PaymentGatewayPage } from './GatewayPages';

const mocked = vi.hoisted(() => ({
  user: { id: '1', roles: [] as { role_code: string; building_id: string | null }[] },
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
}));
vi.mock('../auth/session', () => ({ useSession: () => ({ user: mocked.user }) }));
vi.mock('../auth/session-api', () => ({
  createSessionApi: () => ({ client: { GET: mocked.get, POST: mocked.post, PUT: mocked.put } }),
}));

const as = (role_code: string) => {
  mocked.user = { id: '1', roles: [{ role_code, building_id: null }] };
};
const exception = {
  id: '30',
  provider: 'mock',
  amount_vnd: 300000,
  code: 'SA7K2M9QXP',
  reference_code: 'FT1',
  transaction_date: '2026-12-04 10:00:00',
  status: 'exception',
  reason: 'UNDERPAID',
  building_id: '1',
  intent_unit_id: '11',
  intent_amount_vnd: 350000,
  receipt_no: null,
  txn_unit_id: null,
  received_at: '2026-12-04T03:00:00Z',
  resolve_note: null,
  resolved_at: null,
};
const gateway = {
  provider: 'mock',
  live_enabled: false,
  qr_enabled: true,
  live_cap_vnd: 50000,
  simulation_allowed: true,
  webhook_auth: ['api_key'],
  bank_name: 'Ngân hàng demo',
  account_tail: '6789',
  code_prefix: 'SA',
};
let responses: Record<string, unknown>;

beforeEach(() => {
  vi.clearAllMocks();
  as('ACCOUNTANT');
  responses = {
    '/buildings': { items: [{ id: '1', name: 'Tòa A' }] },
    '/units': { items: [{ id: '11', code: 'A-0101' }], next_cursor: null },
    '/payment-exceptions': { items: [exception], next_cursor: null },
    '/payment-gateway': gateway,
  };
  mocked.get.mockImplementation(async (path: string) => ({ data: responses[path] }));
  mocked.post.mockImplementation(async (path: string) => ({
    data: path.endsWith('simulate') ? { event_id: '31' } : { receipt_no: 'BN-0010' },
  }));
  mocked.put.mockResolvedValue({ data: { ...gateway, live_enabled: true } });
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

describe('QR exception queue (FR-PAY-22)', () => {
  it('denies a guard without fetching', () => {
    as('GUARD');
    show(<PaymentExceptionsPage />);
    expect(screen.getByText('Không có quyền xem: Ngoại lệ chuyển khoản QR')).toBeTruthy();
    expect(mocked.get).not.toHaveBeenCalled();
  });

  it('lists open exceptions with the reason and the requested amount', async () => {
    show(<PaymentExceptionsPage />);
    expect(await screen.findByText(/Chuyển thiếu/)).toBeTruthy();
    expect(screen.getByText(/yêu cầu 350\.000/)).toBeTruthy();
    expect(mocked.get).toHaveBeenCalledWith('/payment-exceptions', {
      params: { query: { status: 'exception', limit: 20, cursor: undefined } },
    });
  });

  it('records into the unit of the intent with a reason', async () => {
    show(<PaymentExceptionsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ghi thu vào căn' }));
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByRole('option', { name: 'A-0101' });
    const submit = within(dialog).getByRole('button', { name: 'Ghi thu' }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText('Lý do'), {
      target: { value: 'Cư dân chuyển thiếu, đã gọi xác nhận' },
    });
    fireEvent.click(submit);
    expect(await screen.findByText(/biên nhận BN-0010/)).toBeTruthy();
    expect(mocked.post).toHaveBeenCalledWith('/payment-exceptions/{id}/resolve', {
      params: { path: { id: '30' } },
      body: { action: 'record', unit_id: '11', reason: 'Cư dân chuyển thiếu, đã gọi xác nhận' },
    });
  });

  it('dismisses only with a reason', async () => {
    show(<PaymentExceptionsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Bỏ qua' }));
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận' }));
    expect(screen.getByText('Vui lòng nhập lý do.')).toBeTruthy();
    expect(mocked.post).not.toHaveBeenCalled();
    type('Lý do (bắt buộc)', 'Tiền cá nhân, không phải phí');
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận' }));
    expect(await screen.findByText(/Đã bỏ qua giao dịch/)).toBeTruthy();
    expect(mocked.post).toHaveBeenCalledWith('/payment-exceptions/{id}/resolve', {
      params: { path: { id: '30' } },
      body: { action: 'dismiss', reason: 'Tiền cá nhân, không phải phí' },
    });
  });
});

describe('gateway page for the system admin (D-166)', () => {
  it('is for the system admin only', () => {
    show(<PaymentGatewayPage />);
    expect(screen.getByText('Không có quyền xem: Cổng thanh toán QR')).toBeTruthy();
    expect(mocked.get).not.toHaveBeenCalled();
  });

  it('shows the status and simulates a transfer; no Live switch on the mock provider', async () => {
    as('SYSADMIN');
    show(<PaymentGatewayPage />);
    expect(await screen.findByText('Ngân hàng demo …6789')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /thanh toán thật/ })).toBeNull();
    type('Mã thanh toán (nội dung chuyển khoản)', ' SA7K2M9QXP ');
    type('Số tiền (đ)', '350.000');
    fireEvent.click(screen.getByRole('button', { name: 'Giả lập' }));
    expect(await screen.findByText(/Đã giả lập tiền vào/)).toBeTruthy();
    expect(mocked.post).toHaveBeenCalledWith('/payment-gateway/simulate', {
      body: { code: 'SA7K2M9QXP', amount_vnd: 350000 },
    });
  });

  it('turns Live on with a reason and hides the simulator on sepay_live', async () => {
    as('SYSADMIN');
    responses['/payment-gateway'] = {
      ...gateway,
      provider: 'sepay_live',
      simulation_allowed: false,
      webhook_auth: ['api_key', 'hmac'],
    };
    show(<PaymentGatewayPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Bật thanh toán thật (demo)' }));
    expect(screen.queryByRole('button', { name: 'Giả lập' })).toBeNull();
    type('Lý do (bắt buộc)', 'Demo hội đồng');
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận' }));
    expect(await screen.findByText('Đã bật thanh toán thật.')).toBeTruthy();
    expect(mocked.put).toHaveBeenCalledWith('/payment-gateway/live', {
      body: { enabled: true, reason: 'Demo hội đồng' },
    });
  });
});
