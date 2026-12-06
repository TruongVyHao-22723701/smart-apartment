import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { WaterForecastPage } from './WaterForecastPage';

// F6 (D-181): only the BQL head sees the one-tap leak-check button, only on flagged rows.
const mock = vi.hoisted(() => ({ role: 'BQL_HEAD', get: vi.fn(), post: vi.fn() }));
vi.mock('../auth/session', () => ({
  useSession: () => ({
    user: { id: '7', roles: [{ role_code: mock.role, scope: 'building', building_id: '1' }] },
  }),
}));
vi.mock('../auth/session-api', () => ({
  createSessionApi: () => ({ client: { GET: mock.get, POST: mock.post } }),
}));

const row = (unit_id: string, check: boolean) => ({
  unit_id,
  unit_code: `A-0${unit_id}01`,
  actual_m3: check ? 31 : 12,
  forecast_m3: 12,
  low_m3: 9,
  high_m3: 15,
  z: check ? 4.2 : 0.1,
  status: check ? 'high' : 'normal',
  a3_rules: [],
  check,
  building_shift_pct: null,
  next_forecast_m3: 12,
  history: [10, 11, 12],
  reasons: [],
});
const forecast = {
  status: 'ok',
  building_id: '1',
  period_code: '2026-11',
  periods: ['2026-11', '2026-10'],
  pending_period_code: null as string | null,
  label: 'cần kiểm tra',
  model: { name: 'm', version: '1', z_threshold: 3, trained_on: 't', attribution: 'a' },
  items: [row('11', true), row('12', false)],
};

beforeEach(() => {
  vi.clearAllMocks();
  mock.role = 'BQL_HEAD';
  forecast.pending_period_code = null;
  mock.get.mockImplementation(async (path: string, init?: { params?: { query?: object } }) => {
    if (path === '/buildings') return { data: { items: [{ id: '1', name: 'Tòa A' }] } };
    const q = (init?.params?.query ?? {}) as { period_code?: string };
    if (q.period_code === '2026-10') return { data: { ...forecast, period_code: '2026-10' } };
    return { data: forecast };
  });
});

it('shows unit codes and plain figures, no model or statistics wording', async () => {
  render(<WaterForecastPage />);
  await screen.findByText('A-01101');
  expect(screen.getByText('Kỳ 2026-11 · 1/2 căn cần kiểm tra')).toBeTruthy();
  const text = document.body.textContent ?? '';
  expect(text).not.toMatch(/mô hình|Huber|BDG2|PR-AUC|\|z\||kill switch|luật A3/i);
  expect(screen.queryByRole('columnheader', { name: /z/ })).toBeNull();
});

it('explains a skipped empty period and lets the user pick another one', async () => {
  forecast.pending_period_code = '2026-12';
  render(<WaterForecastPage />);
  await screen.findByText(/Kỳ 2026-12 đã chốt nhưng chưa có chỉ số nước nào/);
  fireEvent.change(screen.getByLabelText('Kỳ'), { target: { value: '2026-10' } });
  await screen.findByText('Kỳ 2026-10 · 1/2 căn cần kiểm tra');
  // Leak-check tickets only for the newest period the server judges.
  expect(screen.queryByRole('button', { name: 'Tạo phiếu kiểm tra rò rỉ' })).toBeNull();
});
afterEach(cleanup);

it('lets the BQL head file a leak-check ticket for a flagged unit only', async () => {
  mock.post.mockResolvedValue({ data: { ticket_id: '501', created: true } });
  render(<WaterForecastPage />);
  const buttons = await screen.findAllByRole('button', { name: 'Tạo phiếu kiểm tra rò rỉ' });
  expect(buttons).toHaveLength(1);
  fireEvent.click(buttons[0]!);
  expect((await screen.findByText('Đã tạo phiếu #501')).getAttribute('role')).toBe('status');
  const [path, init] = mock.post.mock.calls[0] as [
    string,
    { body: unknown; headers: Record<string, string> },
  ];
  expect(path).toBe('/ai/water-forecast/leak-check');
  expect(init.body).toEqual({ building_id: '1', unit_id: '11' });
  expect(init.headers['Idempotency-Key']).toBeTruthy();
});

it('shows the open ticket when one already exists', async () => {
  mock.post.mockResolvedValue({ data: { ticket_id: '42', created: false } });
  render(<WaterForecastPage />);
  fireEvent.click(await screen.findByRole('button', { name: 'Tạo phiếu kiểm tra rò rỉ' }));
  await screen.findByText('Đã có phiếu #42 đang mở');
});

it('hides the button from other roles', async () => {
  mock.role = 'TECH';
  render(<WaterForecastPage />);
  await screen.findAllByText('Cao bất thường · cần kiểm tra');
  expect(screen.queryByRole('button', { name: 'Tạo phiếu kiểm tra rò rỉ' })).toBeNull();
  expect(screen.queryByRole('columnheader', { name: 'Phiếu' })).toBeNull();
});
