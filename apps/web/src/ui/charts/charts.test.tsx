import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { HeatmapGrid, LineChart, Sparkline, StackedBar } from '.';
import { niceMax, niceScale } from './tones';

afterEach(cleanup);

it('Sparkline is an image with a label, breaks at missing periods, and shows a dash when too short', () => {
  const { container, rerender } = render(
    <Sparkline values={[1, 2, null, 4]} label="Nước 4 kỳ" tone="danger" />,
  );
  expect(screen.getByRole('img', { name: 'Nước 4 kỳ' })).toBeTruthy();
  // M … then M again after the gap: two sub-paths, not one line through the hole.
  expect((container.querySelector('path')!.getAttribute('d') ?? '').match(/M/g)).toHaveLength(2);
  rerender(<Sparkline values={[1, null]} label="x" />);
  expect(screen.queryByRole('img')).toBeNull();
  expect(screen.getByText('—')).toBeTruthy();
});

it('LineChart draws each series, the band, the forecast and the flagged period, with a text legend', () => {
  const labels = ['09/26', '10/26', '11/26'];
  const { container } = render(
    <LineChart
      labels={labels}
      unit="m³"
      ariaLabel="Nước tòa A, 3 kỳ"
      series={[
        { id: 'now', label: 'Kỳ này', values: [10, 12, 20], tone: 'ink' },
        { id: 'yoy', label: 'Cùng kỳ năm trước', values: [9, null, 11], style: 'dashed' },
      ]}
      band={{ label: 'TB ± 1 độ lệch chuẩn', low: [8, 9, 10], high: [12, 14, 15] }}
      forecast={{ value: 18, low: 15, high: 21, label: 'Dự báo kỳ tới' }}
      forecastTick="12/26"
      flags={[2]}
    />,
  );
  const chart = screen.getByRole('img', { name: 'Nước tòa A, 3 kỳ' });
  expect(chart.tagName.toLowerCase()).toBe('svg');
  // 2 series + 1 band path
  expect(container.querySelectorAll('path')).toHaveLength(3);
  // dashed series keeps a dash pattern (not colour alone)
  expect(container.querySelector('path[stroke-dasharray]')).toBeTruthy();
  // the flag has a glyph, the forecast has a title with its value
  expect(within(chart as unknown as HTMLElement).getByText('!')).toBeTruthy();
  expect(container.querySelector('title')).toBeTruthy();
  for (const text of ['Kỳ này', 'Cùng kỳ năm trước', 'TB ± 1 độ lệch chuẩn', 'Dự báo kỳ tới'])
    expect(screen.getByText(text)).toBeTruthy();
  expect(screen.getByText('12/26')).toBeTruthy();
});

it('niceMax rounds an axis bound up to a readable number', () => {
  expect(niceMax(2190)).toBe(2500);
  expect(niceMax(0)).toBe(1);
  expect(niceMax(7)).toBe(10);
});

it('HeatmapGrid cells are buttons: click and keyboard select, words and glyph say the band', () => {
  const onSelect = vi.fn();
  render(
    <HeatmapGrid
      ariaLabel="Heatmap tòa A"
      rowLabels={['T2', 'T1']}
      colLabels={['01', '02']}
      onSelect={onSelect}
      cells={[
        { id: '1', row: 1, col: 0, label: 'A-0101', text: '1,71', band: 'flag' },
        { id: '2', row: 1, col: 1, label: 'A-0102', text: null, band: 'missing' },
        { id: '3', row: 0, col: 0, label: 'A-0201', text: '0,70', band: 'low' },
      ]}
    />,
  );
  const flag = screen.getByRole('button', { name: 'A-0101: 1,71, cảnh báo' });
  fireEvent.click(flag);
  expect(onSelect).toHaveBeenLastCalledWith('1');
  fireEvent.keyDown(screen.getByRole('button', { name: 'A-0201: 0,70, thấp' }), { key: 'Enter' });
  expect(onSelect).toHaveBeenLastCalledWith('3');
  expect(screen.getByRole('button', { name: 'A-0102: thiếu số liệu, thiếu số liệu' })).toBeTruthy();
  expect(screen.getByText('⚑ 1,71')).toBeTruthy();
  expect(screen.getByText('✕')).toBeTruthy();
});

it('StackedBar repeats every figure as text so colour is never the only carrier', () => {
  render(
    <StackedBar
      ariaLabel="Công nợ theo tuổi"
      unit="đ"
      bars={[
        {
          label: 'Kỳ 11/2026',
          segments: [
            { id: 'a', label: '0–30 ngày', value: 100, tone: 'success' },
            { id: 'b', label: '31–60 ngày', value: 50, tone: 'warning' },
            { id: 'c', label: '> 90 ngày', value: 0, tone: 'danger' },
          ],
        },
      ]}
    />,
  );
  expect(screen.getByRole('img', { name: 'Công nợ theo tuổi' })).toBeTruthy();
  expect(screen.getByText('100 đ')).toBeTruthy();
  expect(screen.getByText('50 đ')).toBeTruthy();
  expect(screen.getByText('0 đ')).toBeTruthy();
});

it('niceScale keeps 0…niceMax without negatives and gives round steps that include 0 with them', () => {
  expect(niceScale(2190, 0)).toEqual({ top: 2500, bottom: 0, ticks: [0, 625, 1250, 1875, 2500] });
  const s = niceScale(23.3, -8.27);
  expect(s.bottom).toBe(-10);
  expect(s.top).toBe(30);
  expect(s.ticks).toEqual([-10, 0, 10, 20, 30]);
});

it('LineChart draws a labelled threshold line, room under zero and a legend entry for it', () => {
  const { container } = render(
    <LineChart
      labels={['10/26', '11/26', '12/26']}
      unit="%"
      ariaLabel="Thất thoát"
      series={[{ id: 'loss', label: 'Thất thoát (%)', values: [7.9, 23.3, -8.3] }]}
      threshold={{ value: 20, label: 'Mức cần kiểm tra: 20%' }}
      flags={[1]}
    />,
  );
  // The label sits on the chart and in the legend; the dashed line is drawn in the warning colour.
  expect(screen.getAllByText('Mức cần kiểm tra: 20%')).toHaveLength(2);
  expect(container.querySelector('line[stroke-dasharray="6 4"]')).toBeTruthy();
  // The axis runs below zero, so the negative month is inside the chart and 0 is a tick.
  const ticks = [...container.querySelectorAll('svg text')].map((t) => t.textContent);
  expect(ticks).toContain('0');
  expect(ticks).toContain('-10');
});
