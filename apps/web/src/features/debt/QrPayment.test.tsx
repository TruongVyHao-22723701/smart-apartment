import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mapProblem } from '../../app/problems';
import type { Api } from '../pay/pay-common';
import { QrPayment } from './QrPayment';

const get = vi.fn();
const post = vi.fn();
const api = { client: { GET: get, POST: post } } as unknown as Api;

const receivable = (id: string, period_id: string, due_date: string, balance_vnd: number) => ({
  id,
  period_id,
  due_date,
  balance_vnd,
});
const intent = (status: string, extra: Record<string, unknown> = {}) => ({
  id: '5',
  unit_id: '11',
  period_id: '7',
  amount_vnd: 350000,
  code: 'SA7K2M9QXP',
  status,
  provider: 'mock',
  live: false,
  expires_at: '2026-12-07T03:00:00Z',
  bank_name: 'Ngân hàng demo',
  bank_bin: '970422',
  account_number: '0123456789',
  account_name: 'BQL CHUNG CU DEMO',
  qr_payload: '00020101021238570010A000000727',
  receipt_txn_id: null,
  receipt_no: null,
  simulation_allowed: true,
  ...extra,
});

beforeEach(() => {
  vi.clearAllMocks();
  get.mockImplementation(async (path: string) =>
    path === '/receivables'
      ? {
          data: {
            items: [
              receivable('70', '7', '2026-12-10', 200000),
              receivable('71', '7', '2026-12-15', 150000),
              receivable('72', '6', '2026-11-10', 90000),
            ],
            next_cursor: null,
          },
        }
      : { data: intent('paid', { receipt_no: 'BN-0009', receipt_txn_id: '60' }) },
  );
  post.mockImplementation(async (path: string) => ({
    data: intent(path.endsWith('mark-sent') ? 'awaiting_confirmation' : 'pending'),
  }));
  Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
});
afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

describe('QR payment for a resident (FR-PAY-19)', () => {
  it('groups open receivables by period, oldest due date first', async () => {
    render(<QrPayment api={api} unitId="11" onPaid={() => undefined} />);
    const rows = await screen.findAllByRole('listitem');
    expect(rows[0]!.textContent).toMatch(/90\.000/);
    expect(rows[1]!.textContent).toMatch(/350\.000/);
    expect(get).toHaveBeenCalledWith('/receivables', {
      params: { query: { unit_id: '11', status: 'open', limit: 100 } },
    });
  });

  it('says so when nothing is owed', async () => {
    get.mockResolvedValueOnce({ data: { items: [], next_cursor: null } });
    render(<QrPayment api={api} unitId="11" onPaid={() => undefined} />);
    expect(await screen.findByText('Không có kỳ nào cần thanh toán.')).toBeTruthy();
  });

  it('creates an intent and shows the QR, account and mandatory transfer content', async () => {
    render(<QrPayment api={api} unitId="11" onPaid={() => undefined} />);
    const buttons = await screen.findAllByRole('button', { name: 'Thanh toán bằng QR' });
    fireEvent.click(buttons[1]!);
    expect(await screen.findByText('SA7K2M9QXP')).toBeTruthy();
    expect(post).toHaveBeenCalledWith('/units/{id}/payment-intents', {
      params: { path: { id: '11' } },
      body: { period_id: '7' },
    });
    expect(screen.getByText('0123456789')).toBeTruthy();
    expect(screen.getByText('Chờ chuyển khoản')).toBeTruthy();
    expect(screen.getByRole('img', { name: /Mã VietQR chuyển 350\.000/ })).toBeTruthy();
    expect(screen.queryByText(/Chế độ thanh toán thật/)).toBeNull();
  });

  it('marks the live mode visibly', async () => {
    post.mockResolvedValueOnce({ data: intent('pending', { live: true, provider: 'sepay_live' }) });
    render(<QrPayment api={api} unitId="11" onPaid={() => undefined} />);
    fireEvent.click((await screen.findAllByRole('button', { name: 'Thanh toán bằng QR' }))[0]!);
    expect(await screen.findByText('Chế độ thanh toán thật (demo)')).toBeTruthy();
  });

  it('"Tôi đã chuyển" opens the report with proof; polling shows the receipt once booked', async () => {
    // Fake timers that still move with real time, so findBy* keeps working; the poll needs 5 s.
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const onPaid = vi.fn();
    render(<QrPayment api={api} unitId="11" onPaid={onPaid} />);
    fireEvent.click((await screen.findAllByRole('button', { name: 'Thanh toán bằng QR' }))[0]!);
    fireEvent.click(await screen.findByRole('button', { name: 'Tôi đã chuyển — gửi minh chứng' }));
    expect(await screen.findByText(/Báo đã chuyển khoản \(mã/)).toBeTruthy();
    // Without a proof file nothing is sent.
    fireEvent.click(screen.getByRole('button', { name: 'Gửi báo chuyển khoản' }));
    expect(await screen.findByText(/Đính kèm ảnh chụp hoặc PDF/)).toBeTruthy();
    expect(post).not.toHaveBeenCalledWith('/units/{id}/payment-claims', expect.anything());
    expect(onPaid).not.toHaveBeenCalled();
    await act(async () => {
      vi.advanceTimersByTime(5_000);
    });
    expect(await screen.findByText(/biên nhận BN-0009/)).toBeTruthy();
    expect(get).toHaveBeenCalledWith('/payment-intents/{id}', { params: { path: { id: '5' } } });
    expect(onPaid).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Xong' })).toBeTruthy();
  });

  it('shows the server problem when the code cannot be made', async () => {
    post.mockRejectedValueOnce(
      mapProblem(409, { code: 'QR_DISABLED', detail: 'Thanh toán QR đang tắt' }),
    );
    render(<QrPayment api={api} unitId="11" onPaid={() => undefined} />);
    fireEvent.click((await screen.findAllByRole('button', { name: 'Thanh toán bằng QR' }))[0]!);
    expect(await screen.findByText(/Thanh toán QR đang tắt/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Tôi đã chuyển — gửi minh chứng' })).toBeNull();
  });

  it('offers a new code once the old one expired', async () => {
    post.mockResolvedValueOnce({ data: intent('expired') });
    render(<QrPayment api={api} unitId="11" onPaid={() => undefined} />);
    fireEvent.click((await screen.findAllByRole('button', { name: 'Thanh toán bằng QR' }))[0]!);
    expect(await screen.findByText('Mã đã hết hạn, hãy tạo mã mới')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Tạo mã mới' }));
    expect(await screen.findAllByRole('button', { name: 'Thanh toán bằng QR' })).toHaveLength(2);
  });
});
