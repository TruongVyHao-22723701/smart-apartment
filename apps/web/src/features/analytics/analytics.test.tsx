import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AnalyticsPage } from './AnalyticsPage';
import { MyUsagePage } from './MyUsagePage';
import { myUsage, overview } from './fixtures';

const mock = vi.hoisted(() => ({
  roles: [] as { role_code: string; unit_id?: string }[],
  get: vi.fn(),
  post: vi.fn(),
}));
vi.mock('../auth/session', () => ({
  useSession: () => ({ user: { id: '7', roles: mock.roles } }),
}));
vi.mock('../auth/session-api', () => ({
  createSessionApi: () => ({ client: { GET: mock.get, POST: mock.post } }),
}));

const periods = ['2026-09', '2026-10', '2026-11'].map((period_code, i) => ({
  period_code,
  total: 100 + i * 10,
  same_period_last_year: 90 + i,
  mean6: 100,
  sd6: 5,
}));
const cells = Array.from({ length: 12 }, (_, i) => ({
  unit_id: String(i + 1),
  unit_code: `A-${String(Math.floor(i / 6) + 1).padStart(2, '0')}${String((i % 6) + 1).padStart(2, '0')}`,
  floor: Math.floor(i / 6) + 1,
  stack: (i % 6) + 1,
  value: i === 0 ? 1.71 : 1,
  band: i === 0 ? 'flag' : 'normal',
}));
const anomalies = [
  {
    flag_id: '9',
    kind: 'flag',
    unit_id: '1',
    unit_code: 'A-0101',
    rule: 'zscore',
    value: 25.6,
    reference: 14.3,
    period_code: '2026-11',
    ticket_id: null,
  },
  {
    flag_id: null,
    kind: 'hint',
    unit_id: '5',
    unit_code: 'B-0805',
    rule: 'vacant_usage',
    value: 3,
    reference: null,
    period_code: '2026-11',
    ticket_id: null,
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  mock.get.mockImplementation(async (path: string) => {
    if (path === '/buildings') return { data: { items: [{ id: '1', name: 'Tòa A' }] } };
    if (path === '/analytics/overview') return { data: overview };
    if (path === '/analytics/building-series')
      return {
        data: {
          building_id: '1',
          utility: 'water',
          items: periods,
          forecast_next: { period_code: '2026-12', value: 125 },
        },
      };
    if (path === '/analytics/heatmap')
      return {
        data: {
          building_id: '1',
          period_code: '2026-11',
          metric: 'u5',
          utility: 'water',
          items: cells,
        },
      };
    if (path === '/analytics/anomalies') return { data: { items: anomalies } };
    if (path === '/me/usage') return { data: myUsage };
    throw new Error(`unexpected ${path}`);
  });
});
afterEach(cleanup);

const renderAt = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

it('shows the 7 KPI cards with arrows, the simulated-data label and the heatmap (AC-01)', async () => {
  mock.roles = [{ role_code: 'BQL_HEAD' }];
  renderAt(<AnalyticsPage />);
  const list = await screen.findByRole('list', { name: 'Bảy chỉ số chính' });
  expect(list.children).toHaveLength(7);
  expect(screen.getAllByText('Dữ liệu giả lập').length).toBeGreaterThan(0);
  expect(list.textContent).toContain('▲');
  expect(list.textContent).toContain('▼');
  expect(list.textContent).toContain('vượt ngưỡng 20%');
  expect(await screen.findByRole('button', { name: /A-0101: 1,71, cảnh báo/ })).toBeTruthy();
});

it('creates a ticket only after a confirmation and keeps suggestions apart from flags (AC-05, AC-06)', async () => {
  mock.roles = [{ role_code: 'BQL_HEAD' }];
  mock.post.mockResolvedValue({ data: { ticket_id: '77' } });
  renderAt(<AnalyticsPage />);
  await screen.findByText('B-0805');
  expect(screen.getByText('Gợi ý')).toBeTruthy();
  fireEvent.click(await screen.findByRole('button', { name: 'Tạo phiếu kiểm tra' }));
  expect(mock.post).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Xác nhận tạo phiếu' }));
  await waitFor(() => expect(mock.post).toHaveBeenCalledTimes(1));
  const [path, init] = mock.post.mock.calls[0] as [
    string,
    { params: { header: Record<string, string> } },
  ];
  expect(path).toBe('/analytics/anomalies/{flag_id}/ticket');
  expect(init.params.header['Idempotency-Key']).toBeTruthy();
  expect(await screen.findByText(/Đã tạo phiếu kiểm tra #77/)).toBeTruthy();
});

it('is read-only for the owners’ representative and closed to other roles', async () => {
  mock.roles = [{ role_code: 'BQT_REP' }];
  const { unmount } = renderAt(<AnalyticsPage />);
  await screen.findByRole('list', { name: 'Bảy chỉ số chính' });
  // The API gives the representative the overview only: no detail sections, no write action.
  expect(screen.queryByText('Bảng bất thường')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Tạo phiếu kiểm tra' })).toBeNull();
  unmount();
  mock.roles = [{ role_code: 'RESIDENT', unit_id: '11' }];
  renderAt(<AnalyticsPage />);
  expect(screen.getByRole('alert').textContent).toContain('dành cho');
});

it('resident sees the figure, both comparisons, the badge, the sentence and the fee (AC-13)', async () => {
  mock.roles = [{ role_code: 'RESIDENT', unit_id: '11' }];
  renderAt(<MyUsagePage />);
  expect((await screen.findAllByText(/25,6/)).length).toBeGreaterThan(0);
  expect(screen.getAllByText(/\+80,3%/).length).toBeGreaterThan(0);
  expect(screen.getAllByText(/\+82,9%/).length).toBeGreaterThan(0);
  expect(screen.getByRole('listitem', { current: true }).textContent).toContain('Cao');
  expect(screen.getByText(/Hãy kiểm tra rò rỉ/)).toBeTruthy();
  expect(screen.getByText(/1\.320\.000/)).toBeTruthy();
  expect(screen.getByText(/15\/12\/2026/)).toBeTruthy();
});

it('“Báo rò rỉ” sends a ticket whose description carries the figures (AC-15)', async () => {
  mock.roles = [{ role_code: 'RESIDENT', unit_id: '11' }];
  mock.post.mockResolvedValue({ data: { id: '55' } });
  renderAt(<MyUsagePage />);
  fireEvent.click(await screen.findByRole('button', { name: 'Báo rò rỉ (tạo phản ánh)' }));
  await waitFor(() => expect(mock.post).toHaveBeenCalledTimes(1));
  const [path, init] = mock.post.mock.calls[0] as [
    string,
    { body: { unit_id: string; description: string } },
  ];
  expect(path).toBe('/tickets');
  expect(init.body.unit_id).toBe('11');
  expect(init.body.description).toContain('25,6 m³');
  expect(await screen.findByText(/Đã gửi phản ánh #55/)).toBeTruthy();
});
