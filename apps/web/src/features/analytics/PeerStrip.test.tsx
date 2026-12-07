import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import type { UnitDetailDto } from './types';
import { PeerStrip, layoutDots, peerStripSentence, peerStripTitle } from './PeerStrip';

afterEach(cleanup);

const strip: NonNullable<UnitDetailDto['peer_strip']> = {
  values: [3, 4, 5, 5, 6, 7, 8],
  self: 8,
  median: 5,
  unit_label: 'm³/người',
};
const show = (s = strip, badge: 'low' | 'mid' | 'high' | null = 'high') =>
  render(
    <PeerStrip
      strip={s}
      badge={badge}
      utility="water"
      unitCode="A-0101"
      group="2 phòng ngủ, 3–4 người"
    />,
  );

it('asks why the flat got its level, worded after that level', () => {
  show();
  expect(
    screen.getByRole('heading', { level: 2, name: 'Vì sao căn này được xếp mức cao?' }),
  ).toBeTruthy();
  expect(peerStripTitle('low')).toBe('Vì sao căn này được xếp mức thấp?');
  expect(peerStripTitle('mid')).toBe('Vì sao căn này được xếp mức trung bình?');
  expect(peerStripTitle(null)).not.toMatch(/Vì sao/);
});

it('draws one dot per flat, the flat itself as a diamond and the middle as a line', () => {
  const { container } = show();
  const svg = within(container as HTMLElement).getByRole('img');
  expect(svg.querySelectorAll('circle')).toHaveLength(strip.values.length);
  expect(svg.querySelectorAll('polygon')).toHaveLength(1);
  expect(svg.querySelectorAll('line[stroke-dasharray]')).toHaveLength(1);
});

it('says the same in words and in a table for the screen reader', () => {
  const { container } = show();
  const text = container.textContent ?? '';
  expect(text).toContain(
    'Căn A-0101 dùng 8,00 m³/người, cao hơn mức ở giữa (5,00 m³/người) của 7 căn giống mình.',
  );
  expect(text).toContain('Có 6 căn dùng ít hơn và 0 căn dùng nhiều hơn.');
  const table = container.querySelector('table.sr-only')!;
  expect(table.querySelector('caption')!.textContent).toMatch(/mỗi người/);
  expect(table.querySelectorAll('tbody tr')).toHaveLength(5);
  expect(container.querySelector('svg')!.getAttribute('aria-label')).toContain('Dải điểm');
});

it('a flat without its own value has no diamond and still reads', () => {
  const { container } = show({ ...strip, self: null }, null);
  expect(container.querySelectorAll('polygon')).toHaveLength(0);
  expect(peerStripSentence({ ...strip, self: null }, 'A-0101')).toContain('chưa có số');
});

it('equal values are stacked in rows instead of hiding each other', () => {
  const dots = layoutDots([5, 5, 5, 9], (v) => v * 10);
  expect(dots.map((d) => d.row)).toEqual([0, 1, 2, 0]);
});

it('shows no flat code or id of the group: only the flat on screen is named', () => {
  const { container } = show();
  expect(container.textContent).not.toMatch(/A-01(0[2-9]|[1-9]\d)/);
});
