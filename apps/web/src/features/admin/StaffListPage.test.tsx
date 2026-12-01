import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RoleShell } from '../../app/RoleShell';
import { StaffListPage } from './StaffListPage';

const mock = vi.hoisted(() => ({ user: null as unknown, get: vi.fn() }));
vi.mock('../auth/session', () => ({
  useSession: () => ({ user: mock.user, logout: vi.fn() }),
}));
vi.mock('../auth/session-api', () => ({
  createSessionApi: () => ({ client: { GET: mock.get } }),
}));

const sysadmin = (scope = 'global') => ({
  id: '1',
  roles: [{ role_code: 'SYSADMIN', scope, building_id: null, unit_id: null }],
});
const account = (id: string, login_id: string) => ({
  id,
  person_id: id,
  login_id,
  status: 'active',
});
const grant = (id: string, role_code: string, over: Record<string, unknown> = {}) => ({
  id,
  user_id: '2',
  role_code,
  scope: 'building',
  building_id: '1',
  unit_id: null,
  valid_from: '2020-01-01',
  valid_to: null,
  ...over,
});
const ROLES: Record<string, unknown[]> = {
  '2': [grant('21', 'TECH')],
  '3': [grant('31', 'RESIDENT'), grant('32', 'GUARD', { valid_to: '2020-02-01' })],
  '4': [grant('41', 'ACCOUNTANT', { valid_from: '2999-01-01' })],
};
type Options = { params: { path?: { id: string }; query: { cursor?: string } } };

beforeEach(() => {
  vi.clearAllMocks();
  mock.user = sysadmin();
  mock.get.mockImplementation(async (path: string, options: Options) => {
    if (path === '/accounts/{id}/roles')
      return { data: { items: ROLES[options.params.path!.id] ?? [], next_cursor: null } };
    return {
      data: {
        items: [account('2', 'ky.thuat'), account('3', 'cu.dan'), account('4', 'ke.toan')],
        next_cursor: null,
      },
    };
  });
});
afterEach(cleanup);
const show = (ui = <StaffListPage />) => render(<MemoryRouter>{ui}</MemoryRouter>);

describe('StaffListPage', () => {
  it('refuses anyone but a project-wide SYSADMIN without calling the API', () => {
    mock.user = sysadmin('building');
    show();
    expect(screen.getByText('Không có quyền xem danh sách nhân viên')).toBeTruthy();
    expect(mock.get).not.toHaveBeenCalled();
  });

  it('lists staff only, marks a role not yet in force and filters by role', async () => {
    show();
    expect(await screen.findByText('ky.thuat')).toBeTruthy();
    expect(screen.queryByText('cu.dan')).toBeNull();
    expect(screen.getByText(/chưa hiệu lực \(từ 01\/01\/2999\)/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Vai trò'), { target: { value: 'TECH' } });
    expect(screen.getByText('ky.thuat')).toBeTruthy();
    expect(screen.queryByText('ke.toan')).toBeNull();
  });

  it('keeps "load more" when a page holds no staff', async () => {
    mock.get.mockImplementation(async (path: string, options: Options) => {
      if (path === '/accounts/{id}/roles')
        return { data: { items: ROLES[options.params.path!.id] ?? [], next_cursor: null } };
      return options.params.query.cursor
        ? { data: { items: [account('2', 'ky.thuat')], next_cursor: null } }
        : { data: { items: [account('3', 'cu.dan')], next_cursor: 'p2' } };
    });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Tải thêm' }));
    expect(await screen.findByText('ky.thuat')).toBeTruthy();
  });

  it('shows an error with a retry', async () => {
    mock.get.mockRejectedValueOnce(new TypeError('network'));
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Thử lại' }));
    await waitFor(() => expect(screen.getByText('ky.thuat')).toBeTruthy());
  });

  it('is on the SYSADMIN menu', () => {
    show(<RoleShell />);
    expect(screen.getByRole('link', { name: 'Danh sách nhân viên' }).getAttribute('href')).toBe(
      '/admin/staff',
    );
  });
});
