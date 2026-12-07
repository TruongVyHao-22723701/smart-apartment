import { cleanup, render, screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ANALYTICS_METRICS, parseAnalyticsMetrics } from './analyticsMetrics';
import { ModelEvalPage } from './ModelEvalPage';
import { OperationsAnalysis } from './OperationsAnalysis';

const mocked = vi.hoisted(() => ({
  roles: [{ role_code: 'BQL_HEAD' }] as { role_code: string }[],
}));
vi.mock('../auth/session', () => ({ useSession: () => ({ user: { roles: mocked.roles } }) }));

afterEach(cleanup);

describe('OperationsAnalysis', () => {
  it('rejects a half-written file instead of showing made-up numbers', () => {
    expect(parseAnalyticsMetrics(null)).toBeNull();
    expect(parseAnalyticsMetrics({})).toBeNull();
    const broken = JSON.parse(JSON.stringify(ANALYTICS_METRICS));
    delete broken.water_forecast.mean_abs_error_m3.forecast_service;
    expect(parseAnalyticsMetrics(broken)).toBeNull();
    const noKind = JSON.parse(JSON.stringify(ANALYTICS_METRICS));
    noKind.anomaly.by_kind.leak = { events: 1 };
    expect(parseAnalyticsMetrics(noKind)).toBeNull();
    render(<OperationsAnalysis metrics={null} />);
    expect(screen.getByRole('status').textContent).toMatch(/Chưa có kết quả/);
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('carries the notebook figures of ml/sim/README.md (Kết quả notebook, D2 and D3)', () => {
    const m = ANALYTICS_METRICS!;
    expect(m).not.toBeNull();
    expect(m.anomaly.rules).toMatchObject({ precision: 0.676, recall: 0.575, f1: 0.622 });
    expect(m.anomaly.baseline).toMatchObject({ precision: 0.094, recall: 0.075, f1: 0.083 });
    expect(m.anomaly.rules.event_recall).toBe(0.87);
    expect(m.anomaly.baseline.event_recall).toBe(0.13);
    expect(m.anomaly.events).toBe(23);
    expect(m.water_forecast.mean_abs_error_m3).toMatchObject({
      last_month: 1.904,
      same_month_last_year: 1.996,
      learned: 1.828,
      forecast_service: 1.703,
    });
    expect(m.water_forecast.ratio_to_last_month.forecast_service).toBe(0.895);
    expect(m.split).toMatchObject({
      train_to: '2026-05',
      test_from: '2026-06',
      test_to: '2026-11',
    });
  });

  it('keeps the web copy equal to what the notebook exported (ml/sim/out/analysis_summary.json)', () => {
    const source = resolve(__dirname, '../../../../../ml/sim/out/analysis_summary.json');
    expect(JSON.parse(readFileSync(source, 'utf8'))).toEqual(ANALYTICS_METRICS);
  });

  it('writes the anomaly result in plain words, with the numbers from the file', () => {
    render(<OperationsAnalysis metrics={ANALYTICS_METRICS} />);
    const block = screen
      .getByRole('heading', { name: 'Bộ luật phát hiện bất thường đúng đến đâu' })
      .closest('article') as HTMLElement;
    expect(block.textContent).toContain('Bộ luật bắt được 20 trong 23 sự cố');
    expect(block.textContent).toContain('(87%)');
    expect(block.textContent).toContain('chỉ bắt được 3 (13%)');
    expect(block.textContent).toMatch(/Trong 10 lần hệ thống cảnh báo, khoảng 7 lần là sự cố thật/);
    const table = within(block).getByRole('table', { name: 'Bộ luật so với cách đơn giản' });
    const rules = within(table).getByText('Bộ luật đang chạy').closest('tr') as HTMLElement;
    expect(rules.textContent).toContain('0,62');
    expect(rules.textContent).toContain('20/23 (87%)');
    const simple = within(table)
      .getByText('Tăng hơn 2 lần so với tháng trước')
      .closest('tr') as HTMLElement;
    expect(simple.textContent).toContain('0,08');
    expect(simple.textContent).toContain('3/23 (13%)');
    for (const term of [
      'Dữ liệu gì',
      'Lấy từ đâu',
      'Cách tính',
      'Đọc thế nào',
      'Cho thấy điều gì',
      'Giới hạn',
    ])
      expect(within(block).getByText(term)).toBeTruthy();
    expect(block.textContent).toContain('ml/sim/analysis.ipynb');
  });

  it('writes the forecast result in plain words and says why the gain is small', () => {
    render(<OperationsAnalysis metrics={ANALYTICS_METRICS} />);
    const block = screen
      .getByRole('heading', { name: 'Dự báo nước tháng tới sai bao nhiêu' })
      .closest('article') as HTMLElement;
    expect(block.textContent).toContain('lệch trung bình 1,70 m³ mỗi căn, so với 1,90 m³');
    expect(block.textContent).toMatch(/dao động ngẫu nhiên khoảng 8% mỗi căn mỗi tháng/);
    expect(block.textContent).toContain('đến 05/2026');
    expect(block.textContent).toContain('từ 06/2026 đến 11/2026');
    for (const term of [
      'Dữ liệu gì',
      'Lấy từ đâu',
      'Cách tính',
      'Đọc thế nào',
      'Cho thấy điều gì',
      'Giới hạn',
    ])
      expect(within(block).getByText(term)).toBeTruthy();
    const chart = within(block).getAllByRole('img')[0]!;
    expect(chart.getAttribute('aria-label')).toMatch(/Sai số trung bình/);
  });

  it('uses no bare technical term (supervisor asked for plain language)', () => {
    const { container } = render(<OperationsAnalysis metrics={ANALYTICS_METRICS} />);
    const text = container.textContent ?? '';
    expect(text).not.toMatch(
      /precision|recall|\bF1\b|\bMAE\b|\bMASE\b|baseline|naive|\bRidge\b|z-?score/i,
    );
  });

  it('shows the section first on the page, for roles allowed to see the model evaluation', () => {
    mocked.roles = [{ role_code: 'BQL_HEAD' }];
    render(
      <MemoryRouter>
        <ModelEvalPage />
      </MemoryRouter>,
    );
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(headings[0]).toBe('Kết quả phân tích dữ liệu vận hành');
    cleanup();
    mocked.roles = [{ role_code: 'RESIDENT' }];
    render(
      <MemoryRouter>
        <ModelEvalPage />
      </MemoryRouter>,
    );
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.queryByText('Kết quả phân tích dữ liệu vận hành')).toBeNull();
  });
});
