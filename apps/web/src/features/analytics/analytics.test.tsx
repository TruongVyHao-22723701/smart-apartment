import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AnalyticsPage, Freshness } from './AnalyticsPage';
import { buildInsights } from './insights';
import type { AnomalyRowDto } from './types';
import { MyUsagePage } from './MyUsagePage';
import { GuidePage } from './GuidePage';
import { myUsage, overview } from './fixtures';

/** Words the page must not show: abbreviations and statistics jargon the presenter would have to explain. */
const JARGON = /(KPI|MoM|YoY|z-score|IQR|U[2-7]b?|TB|sd|median|peer|PN|WC)/;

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

let current: typeof overview = overview;

beforeEach(() => {
  vi.clearAllMocks();
  current = overview;
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  mock.get.mockImplementation(async (path: string) => {
    if (path === '/buildings') return { data: { items: [{ id: '1', name: 'Tòa A' }] } };
    if (path === '/analytics/overview') return { data: current };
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

it('shows four main cards first, the others below, each in plain words with its answers (AC-01, UX-1)', async () => {
  mock.roles = [{ role_code: 'BQL_HEAD' }];
  renderAt(<AnalyticsPage />);
  const main = await screen.findByRole('list', { name: 'Bốn số liệu chính' });
  expect(main.children).toHaveLength(4);
  expect(main.children[0]?.textContent).toContain('Cảnh báo đang mở');
  expect(main.children[1]?.textContent).toContain('Nước thất thoát của tòa');
  const more = screen.getByRole('list', { name: 'Số liệu khác' });
  expect(more.children).toHaveLength(4);
  const list = { textContent: `${main.textContent}${more.textContent}` };
  expect(screen.getAllByText('Dữ liệu giả lập').length).toBeGreaterThan(0);
  expect(screen.getByText(/do nhóm tự tạo theo mô hình/)).toBeTruthy();
  expect(list.textContent).toContain('▲');
  expect(list.textContent).toContain('▼');
  expect(list.textContent).toContain('Tăng 6,2% so với tháng 10/2026');
  expect(list.textContent).toContain('cùng tháng năm ngoái (tháng 11/2025)');
  expect(list.textContent).toContain('vượt mức 20%');
  expect(main.querySelectorAll('details').length + more.querySelectorAll('details').length).toBe(8);
  expect(list.textContent).toContain('Số liệu này là gì?');
  expect(list.textContent).toContain('Lấy từ đâu');
  expect(list.textContent).toContain('Cách tính');
  expect(await screen.findByRole('button', { name: /A-0101: 1,71 lần, cảnh báo/ })).toBeTruthy();
  await screen.findByText('B-0805');
  expect(document.body.textContent).not.toMatch(JARGON);
});

it('opens with the sentences worth noticing and points to the table instead of repeating it (UX-1)', async () => {
  mock.roles = [{ role_code: 'BQL_HEAD' }];
  renderAt(<AnalyticsPage />);
  const block = await screen.findByRole('region', { name: 'Điều đáng chú ý tháng này' });
  await waitFor(() => expect(block.textContent).toMatch(/căn cần kiểm tra: .*A-0101/));
  expect(block.textContent).toContain('đường ống chung');
  expect(block.textContent).not.toContain('Căn A-0101 dùng 25,6 m³');
  const items = block.querySelectorAll('ol > li');
  expect(items.length).toBeGreaterThanOrEqual(2);
  expect(items.length).toBeLessThanOrEqual(5);
  expect(block.querySelector('a[href="#bat-thuong"]')).toBeTruthy();
  expect(block.querySelector('a[href="#bieu-do-that-thoat"]')).toBeTruthy();
});

it('still writes one sentence per flat when the viewer has no table to point to', () => {
  // The mocked rows carry only the fields the page reads.
  const items = buildInsights(overview, anomalies as unknown as AnomalyRowDto[]);
  const text = items.map((i) => i.text).join(' ');
  expect(text).toContain('Căn A-0101 dùng 25,6 m³');
  expect(text).toContain('gấp 1,8 lần mức trung bình 14,3 m³ của 12 tháng trước');
  expect(items.some((i) => i.to === '/analytics/units/1')).toBe(true);
});

it('says how fresh the figures are and warns when no month was locked for a while (DATA-1)', () => {
  const { unmount } = render(<Freshness d={overview} today="2026-12-07" />);
  expect(screen.getByText(/Số liệu mới nhất đã khóa sổ: tháng 11\/2026/)).toBeTruthy();
  expect(screen.queryByRole('note')).toBeNull();
  unmount();
  render(<Freshness d={overview} today="2027-03-02" />);
  expect(screen.getByRole('note').textContent).toContain(
    'Đã 4 tháng chưa có tháng mới được khóa sổ',
  );
});

it('puts the finance block first for the accountant and keeps the screen read-only', async () => {
  mock.roles = [{ role_code: 'ACCOUNTANT' }];
  renderAt(<AnalyticsPage />);
  await screen.findByRole('list', { name: /số liệu chính/i });
  expect(await screen.findByRole('heading', { name: 'Thu phí và công nợ' })).toBeTruthy();
  const block = await screen.findByRole('region', { name: 'Điều đáng chú ý tháng này' });
  expect(block.querySelector('ol > li')?.textContent).toContain('Đã thu 91,4%');
  expect(screen.queryByRole('button', { name: 'Tạo phiếu kiểm tra' })).toBeNull();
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
  await screen.findByRole('list', { name: /số liệu chính/i });
  // The API gives the representative the overview only: no detail sections, no write action.
  expect(screen.queryByRole('heading', { name: 'Căn cần kiểm tra' })).toBeNull();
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
  expect(screen.getAllByText(/Tăng 80,3% so với tháng 10\/2026/).length).toBeGreaterThan(0);
  expect(screen.getAllByText(/Tăng 82,9% so với cùng tháng năm ngoái/).length).toBeGreaterThan(0);
  expect(screen.getAllByText('Số liệu này là gì?').length).toBeGreaterThan(0);
  expect(document.body.textContent).not.toMatch(JARGON);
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

it('the guide explains the data, the terms and the rules without abbreviations', () => {
  renderAt(<GuidePage />);
  expect(screen.getByRole('heading', { name: 'Cách đọc các số liệu', level: 1 })).toBeTruthy();
  expect(screen.getByRole('table', { name: 'Bảng khái niệm' })).toBeTruthy();
  expect(screen.getByText(/Hệ thống chưa chạy với cư dân thật/)).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Khi thất thoát là số âm' })).toBeTruthy();
  expect(screen.getAllByText(/Dữ liệu giả lập/).length).toBeGreaterThan(0);
  expect(screen.getAllByText(/Kỳ này chưa khóa chỉ số nước/).length).toBeGreaterThan(0);
  expect(document.body.textContent).not.toMatch(JARGON);
});

it('shows the customer-care role only the ticket block and its monthly trend', async () => {
  mock.roles = [{ role_code: 'ADMIN_CSKH' }];
  current = {
    ...overview,
    access: { operations: false, finance: false, tickets: true },
    occupancy_pct: null,
    collection_pct: null,
    debt_total_vnd: null,
    debt_aging: null,
    water_m3: null,
    elec_kwh: null,
    loss_pct: null,
    flags_open: 0,
    ticket_trend: [
      { period_code: '2026-10', created: 9, closed: 11 },
      { period_code: '2026-11', created: 14, closed: 12 },
    ],
  };
  renderAt(<AnalyticsPage />);
  const list = await screen.findByRole('list', { name: 'Số liệu chính' });
  expect(list.children).toHaveLength(1);
  expect(list.textContent).toContain('Phiếu quá hạn xử lý');
  expect(await screen.findByRole('heading', { name: 'Phiếu phản ánh mỗi tháng' })).toBeTruthy();
  expect(screen.getByText(/14 phiếu mới và 12 phiếu đã đóng/)).toBeTruthy();
  expect(screen.queryByRole('heading', { name: 'Căn cần kiểm tra' })).toBeNull();
  expect(screen.queryByRole('button', { name: /A-0101/ })).toBeNull();
  expect(mock.get).not.toHaveBeenCalledWith('/analytics/heatmap', expect.anything());
});

it('explains a provisional month and writes the source from the meta of the API', async () => {
  mock.roles = [{ role_code: 'BQL_HEAD' }];
  current = {
    ...overview,
    is_provisional: true,
    provisional_periods: ['2026-11'],
    meta: {
      ...overview.meta,
      water_m3: {
        period_code: '2026-11',
        compare_kind: 'previous_period',
        compare_period_code: '2026-10',
        units_counted: 118,
        units_total: 120,
        meters_counted: 119,
        sources: ['water_reading'],
      },
    },
  };
  renderAt(<AnalyticsPage />);
  await screen.findByRole('list', { name: /số liệu chính/i });
  expect(screen.getByText('Tạm tính')).toBeTruthy();
  expect(screen.getByText(/chưa khóa chỉ số nước nên các số còn có thể thay đổi/)).toBeTruthy();
  expect(await screen.findByRole('option', { name: 'Tháng 11/2026 (tạm tính)' })).toBeTruthy();
  const text = document.body.textContent ?? '';
  expect(text).toContain('của 118/120 căn');
  expect(text).toContain('119 đồng hồ có chỉ số');
  expect(text).toContain('2 căn chưa có chỉ số nên chưa được tính');
});
