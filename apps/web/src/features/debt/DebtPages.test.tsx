import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DebtPage } from './DebtPage';
import { MyDebtPage } from './MyDebtPage';

const mocked = vi.hoisted(() => ({
  user: { id: '1', roles: [] as { role_code: string; unit_id?: string | null }[] },
  get: vi.fn(),
  post: vi.fn(),
}));
vi.mock('../auth/session', () => ({ useSession: () => ({ user: mocked.user }) }));
vi.mock('../auth/session-api', () => ({
  createSessionApi: () => ({ client: { GET: mocked.get, POST: mocked.post } }),
}));

const as = (role_code: string, unit_id: string | null = null) => {
  mocked.user = { id: '1', roles: [{ role_code, unit_id }] };
};
const buckets = { current: 0, d1_30: 350000, d31_60: 0, d61_90: 0, d90_plus: 0 };
const responses: Record<string, unknown> = {
  '/buildings': { items: [{ id: '1', name: 'Tòa A' }] },
  '/units': { items: [{ id: '11', code: 'A-0101' }], next_cursor: null },
  '/units/{id}/credit': { unit_id: '11', receivable_vnd: 350000, credit_vnd: 0, overdue_vnd: 0 },
  '/receivables': {
    items: [
      {
        id: '70',
        fee_type_name: 'Phí quản lý',
        due_date: '2026-11-10',
        original_vnd: 350000,
        balance_vnd: 350000,
        overdue: true,
      },
    ],
    next_cursor: null,
  },
  '/units/{id}/debt-history': { unit_id: '11', residencies: [], periods: [] },
  '/units/{id}/receipts': {
    items: [
      {
        id: '50',
        receipt_no: 'BN-0001',
        amount_vnd: 500000,
        method: 'cash',
        received_date: '2026-11-30',
        allocations: [],
        credit_in_vnd: 0,
      },
    ],
    next_cursor: null,
  },
  '/reports/debt-aging': {
    as_of: '2026-12-01',
    group_by: 'apartment',
    rows: [{ key: '11', label: 'A-0101', buckets, total_vnd: 350000 }],
    totals: buckets,
    total_vnd: 350000,
    next_cursor: null,
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  as('ACCOUNTANT');
  mocked.get.mockImplementation(async (path: string) => ({ data: responses[path] }));
  mocked.post.mockResolvedValue({ data: { reminded: 2, skipped: 1, stages: [3, 15] } });
});
afterEach(cleanup);

const show = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

describe('staff debt screen', () => {
  it('denies a guard without fetching', () => {
    as('GUARD');
    show(<DebtPage />);
    expect(screen.getByText('Không có quyền xem: Công nợ')).toBeTruthy();
    expect(mocked.get).not.toHaveBeenCalled();
  });

  it('shows aging and one unit debt, and runs reminders with a key', async () => {
    show(<DebtPage />);
    expect(await screen.findByText(/Tổng còn nợ đến ngày 01\/12\/2026/)).toBeTruthy();
    await screen.findByRole('option', { name: 'A-0101' });
    fireEvent.change(screen.getByLabelText('Xem công nợ của căn'), { target: { value: '11' } });
    expect(await screen.findByText('Phí quản lý')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Chạy nhắc nợ' }));
    expect(await screen.findByText(/Đã nhắc 2 căn; 1 căn/)).toBeTruthy();
    expect(mocked.post).toHaveBeenCalledWith('/debt-reminders/run', {
      params: { header: { 'Idempotency-Key': expect.any(String) } },
      body: { building_id: '1' },
    });
  });

  it('hides the report and reminders from customer service', async () => {
    as('ADMIN_CSKH');
    show(<DebtPage />);
    await screen.findByRole('option', { name: 'A-0101' });
    expect(screen.queryByText('Báo cáo tuổi nợ')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Chạy nhắc nợ' })).toBeNull();
  });
});

describe('resident debt screen', () => {
  it('shows the own unit debt and receipts', async () => {
    as('RESIDENT', '11');
    show(<MyDebtPage />);
    expect(await screen.findByText('BN-0001')).toBeTruthy();
    expect(await screen.findByText('Phí quản lý')).toBeTruthy();
    expect(mocked.get).toHaveBeenCalledWith('/units/{id}/receipts', {
      params: { path: { id: '11' }, query: { limit: 20, cursor: undefined } },
    });
  });

  it('says so when there is no active residency', () => {
    as('RESIDENT');
    show(<MyDebtPage />);
    expect(screen.getByText(/chưa có quan hệ cư trú/)).toBeTruthy();
  });
});
