import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { createSessionApi } from '../auth/session-api';
import { ResidencyPage } from './ResidencyPage';
import { UnitPicker } from './UnitPicker';

const mock = vi.hoisted(() => ({ user: null as unknown, get: vi.fn() }));
vi.mock('../auth/session', () => ({ useSession: () => ({ user: mock.user }) }));
vi.mock('../auth/session-api', () => ({
  createSessionApi: () => ({ client: { GET: mock.get } }),
}));

const api = { client: { GET: mock.get } } as unknown as ReturnType<typeof createSessionApi>;
const unit = (id: string, building_id: string) => ({
  id,
  building_id,
  floor: 1,
  code: `U-${id}`,
  area_m2_x100: null,
  area_type: null,
  occupancy_status: 'occupied',
});
type Options = { params?: { query: { building_id?: string; cursor?: string } } };
const buildings = {
  data: {
    items: [
      { id: '1', name: 'Tòa A' },
      { id: '2', name: 'Tòa B' },
    ],
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  mock.get.mockImplementation(async (path: string, options: Options) => {
    if (path === '/buildings') return buildings;
    if (path !== '/units') return { data: { items: [], next_cursor: null } };
    const { building_id, cursor } = options.params!.query;
    if (building_id === '2') return { data: { items: [unit('20', '2')], next_cursor: null } };
    return cursor
      ? { data: { items: [unit('12', '1')], next_cursor: null } }
      : { data: { items: [unit('11', '1')], next_cursor: 'p2' } };
  });
});
afterEach(cleanup);

function Picker() {
  const [value, setValue] = useState('');
  return (
    <>
      <UnitPicker api={api} value={value} onChange={setValue} />
      <output>{value}</output>
    </>
  );
}

describe('UnitPicker', () => {
  it('follows every page and clears the unit when the building changes', async () => {
    render(<Picker />);
    const building = await screen.findByLabelText('Tòa nhà');
    fireEvent.change(building, { target: { value: '1' } });
    expect(await screen.findByRole('option', { name: 'U-12 · tầng 1' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Căn hộ'), { target: { value: '12' } });
    expect(screen.getByRole('status').textContent).toBe('12');
    fireEvent.change(building, { target: { value: '2' } });
    expect(await screen.findByRole('option', { name: 'U-20 · tầng 1' })).toBeTruthy();
    expect((screen.getByLabelText('Căn hộ') as HTMLSelectElement).value).toBe('');
    expect(screen.queryByRole('option', { name: 'U-12 · tầng 1' })).toBeNull();
  });

  it('stops with an error when the server repeats a cursor', async () => {
    mock.get.mockImplementation(async (path: string) =>
      path === '/buildings'
        ? buildings
        : { data: { items: [unit('11', '1')], next_cursor: 'same' } },
    );
    render(<Picker />);
    fireEvent.change(await screen.findByLabelText('Tòa nhà'), { target: { value: '1' } });
    expect(await screen.findByRole('button', { name: 'Thử lại' })).toBeTruthy();
    expect(mock.get.mock.calls.filter(([path]) => path === '/units')).toHaveLength(2);
  });
});

describe('ResidencyPage for the BQL head', () => {
  it('offers the unit list read-only and keeps the approval queue first', async () => {
    mock.user = { id: '9', roles: [{ role_code: 'BQL_HEAD' }] };
    render(
      <MemoryRouter>
        <ResidencyPage />
      </MemoryRouter>,
    );
    const tabs = screen.getByRole('navigation', { name: 'Hồ sơ cư trú' });
    expect(tabs.querySelectorAll('button')).toHaveLength(2);
    expect(tabs.querySelector('[aria-current="page"]')?.textContent).not.toMatch(/Căn hộ/);
    fireEvent.click(screen.getByRole('button', { name: 'Căn hộ' }));
    await waitFor(() => expect(screen.getByRole('table')).toBeTruthy());
    expect(screen.queryByRole('button', { name: 'Tạo căn' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Sửa/ })).toBeNull();
  });
});
