import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MaintenancePage } from './MaintenancePage';

const mocked = vi.hoisted(() => ({ user: null as unknown, get: vi.fn(), post: vi.fn() }));
vi.mock('../auth/session', () => ({ useSession: () => ({ user: mocked.user }) }));
vi.mock('../auth/session-api', () => ({
  createSessionApi: () => ({ client: { GET: mocked.get, POST: mocked.post } }),
}));

const as = (role_code: string, building_id: string | null) => {
  mocked.user = { id: '9', roles: [{ role_code, building_id, unit_id: null }] };
};
const queryOf = (path: string) =>
  mocked.get.mock.calls.filter(([url]) => url === path).at(-1)?.[1]?.params.query;

function serve(buildings: unknown[], assets: unknown[]) {
  mocked.get.mockImplementation(async (url: string) => {
    if (url === '/buildings') return { data: { items: buildings } };
    if (url === '/work-orders/{id}')
      return {
        data: {
          id: '7',
          building_id: '1',
          status: 'confirmed',
          shift: null,
          result: null,
          task: { asset_code: 'PUMP-1', asset_name: 'Bơm', due_date: '2026-11-01' },
          checklist: [],
          contractor_records: [
            {
              id: '1',
              contractor_name: 'Công ty X',
              report_file_id: '88',
              entered_at: '2026-11-02T03:00:00Z',
            },
          ],
        },
      };
    if (url === '/reports/maintenance')
      return { data: { total_due: 0, overdue: 0, overdue_rate: 0, by_status: {} } };
    return { data: { items: url === '/assets' ? assets : [], next_cursor: null } };
  });
}
const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/maintenance" element={<MaintenancePage />} />
        <Route path="/maintenance/work-orders/:id" element={<MaintenancePage />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe('maintenance building filter', () => {
  it('narrows every list to the chosen building for a project-wide head', async () => {
    as('BQL_HEAD', null);
    serve(
      [
        { id: '1', name: 'Tòa A' },
        { id: '2', name: 'Tòa B' },
      ],
      [],
    );
    renderAt('/maintenance');
    fireEvent.change(await screen.findByLabelText('Tòa'), { target: { value: '2' } });
    await waitFor(() => {
      expect(queryOf('/maintenance-tasks')).toMatchObject({ building_id: '2' });
      expect(queryOf('/maintenance-plans')).toMatchObject({ building_id: '2' });
    });
    expect(queryOf('/asset-changes')).not.toHaveProperty('building_id');
    fireEvent.change(screen.getByLabelText('Từ ngày'), { target: { value: '2026-11-01' } });
    fireEvent.change(screen.getByLabelText('Đến ngày'), { target: { value: '2026-11-30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xem báo cáo' }));
    await waitFor(() =>
      expect(queryOf('/reports/maintenance')).toMatchObject({ building_id: '2' }),
    );
  });

  it('selects the only assigned building without showing a picker', async () => {
    as('TECH', '1');
    serve([], []);
    renderAt('/maintenance');
    await waitFor(() => expect(queryOf('/maintenance-tasks')).toMatchObject({ building_id: '1' }));
    expect(screen.queryByLabelText('Tòa')).toBeNull();
    expect(mocked.get).not.toHaveBeenCalledWith('/buildings');
  });

  it('finds buildings from assets and asks for one before creating equipment', async () => {
    as('TECH', null);
    serve(
      [],
      [
        { id: '4', building_id: '1', code: 'P1', name: 'Bơm' },
        { id: '5', building_id: '2', code: 'P2', name: 'Quạt' },
      ],
    );
    renderAt('/maintenance');
    expect(await screen.findByRole('option', { name: 'Tòa #2' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Đề nghị thay đổi thiết bị' }));
    fireEvent.click(screen.getByRole('button', { name: 'Gửi đề nghị' }));
    expect(await screen.findByText('Vui lòng chọn tòa ở đầu trang.')).toBeTruthy();
    expect(mocked.post).not.toHaveBeenCalled();
  });

  it('never auto-selects a building found only through assets', async () => {
    as('TECH', null);
    serve([], [{ id: '4', building_id: '1', code: 'P1', name: 'Bơm' }]);
    renderAt('/maintenance');
    expect(await screen.findByRole('option', { name: 'Tòa #1' })).toBeTruthy();
    expect(queryOf('/maintenance-tasks')).not.toHaveProperty('building_id');
  });

  it('does not look up buildings for the board representative', async () => {
    as('BQT_REP', null);
    serve([], []);
    renderAt('/maintenance');
    await waitFor(() => expect(queryOf('/maintenance-plans')).toBeTruthy());
    expect(mocked.get).not.toHaveBeenCalledWith('/buildings');
    expect(screen.queryByLabelText('Tòa')).toBeNull();
  });

  it('hides the report link from Kỹ thuật, who may not download it', async () => {
    as('TECH', '1');
    serve([], []);
    renderAt('/maintenance/work-orders/7');
    expect(await screen.findByText(/Công ty X/)).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Xem biên bản/ })).toBeNull();
  });

  it('links each contractor record to its report file', async () => {
    as('BQL_HEAD', '1');
    serve([], []);
    renderAt('/maintenance/work-orders/7');
    const link = await screen.findByRole('link', { name: 'Xem biên bản của Công ty X' });
    expect(link.getAttribute('href')).toBe('/api/v1/files/88');
    expect(link.getAttribute('target')).toBe('_blank');
  });
});
