import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { TicketByBuilding } from './TicketByBuilding';

afterEach(cleanup);

const data = {
  period_code: '2026-11',
  ticket_by_building: [
    { building_id: '2', building_code: 'B', created: 9, closed: 5, overdue: 4 },
    { building_id: '1', building_code: 'A', created: 6, closed: 6, overdue: 1 },
  ],
  ticket_by_category: [
    { category: 'water', created: 7, created_prev: 3 },
    { category: 'noise', created: 2, created_prev: 4 },
    { category: 'elevator', created: 1, created_prev: 1 },
  ],
};

it('asks which building has late tickets and lists them as a table, worst first', () => {
  render(<TicketByBuilding data={data} />);
  expect(
    screen.getByRole('heading', { level: 2, name: 'Tòa nào đang có nhiều phản ánh quá hạn?' }),
  ).toBeTruthy();
  const table = screen.getByRole('table', { name: /theo tòa, tháng 11\/2026/ });
  const rows = within(table).getAllByRole('row').slice(1);
  expect(rows).toHaveLength(2);
  expect(rows[0]!.textContent).toContain('Tòa B');
  expect(rows[0]!.textContent).toContain('nhiều phiếu quá hạn nhất');
  expect(rows[1]!.textContent).not.toContain('nhiều phiếu quá hạn nhất');
  expect(screen.getByText('Tòa B đang có nhiều phiếu quá hạn nhất: 4 phiếu.')).toBeTruthy();
});

it('shows which kind of report grows, with words next to every arrow', () => {
  render(<TicketByBuilding data={data} />);
  expect(
    screen.getByRole('heading', { level: 2, name: 'Loại phản ánh nào đang tăng?' }),
  ).toBeTruthy();
  const items = screen.getAllByRole('listitem');
  expect(items[0]!.textContent).toContain('Nước');
  expect(items[0]!.textContent).toContain('3 → 7 phiếu');
  expect(items[0]!.textContent).toContain('tăng 4');
  expect(items[1]!.textContent).toContain('không đổi');
  expect(items[2]!.textContent).toContain('giảm 2');
  expect(
    screen.getByText(/Nước tăng nhiều nhất: 7 phiếu, hơn 4 phiếu so với tháng 10\/2026/),
  ).toBeTruthy();
});

it('says so when nothing is late and nothing grows', () => {
  render(
    <TicketByBuilding
      data={{
        period_code: '2026-11',
        ticket_by_building: [
          { building_id: '1', building_code: 'A', created: 1, closed: 1, overdue: 0 },
        ],
        ticket_by_category: [{ category: 'water', created: 1, created_prev: 2 }],
      }}
    />,
  );
  expect(screen.getByText('Hiện không tòa nào có phiếu quá hạn.')).toBeTruthy();
  expect(screen.getByText(/Không loại phản ánh nào tăng/)).toBeTruthy();
});

it('draws nothing for a role without ticket figures', () => {
  const { container } = render(
    <TicketByBuilding
      data={{ period_code: '2026-11', ticket_by_building: [], ticket_by_category: [] }}
    />,
  );
  expect(container.firstChild).toBeNull();
});
