import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfigPage } from './ConfigPage';

const mocked = vi.hoisted(() => ({
  user: { id: '1', roles: [{ role_code: 'BQL_HEAD', scope: 'global' }] },
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
}));
vi.mock('../auth/session', () => ({ useSession: () => ({ user: mocked.user }) }));
vi.mock('../auth/session-api', () => ({
  createSessionApi: () => ({ client: { GET: mocked.get, POST: mocked.post, PATCH: mocked.patch } }),
}));

const request = {
  id: '9',
  param_key: 'fee.due_days',
  value_text: '20',
  effective_from: '2026-12-01',
  status: 'pending',
  tiers: [],
  approvals: [],
};

function renderPage() {
  return render(
    <MemoryRouter>
      <ConfigPage />
    </MemoryRouter>,
  );
}

describe('ConfigPage (UF-B6, UF-K6)', () => {
  beforeEach(() => {
    mocked.get.mockImplementation((path: string) =>
      Promise.resolve({
        data:
          path === '/config/values'
            ? {
                items: [
                  {
                    param_key: 'fee.due_days',
                    category: 'deadline',
                    value_text: '15',
                    effective_from: '2026-01-01',
                    building_id: null,
                  },
                ],
              }
            : path === '/fee-types'
              ? { items: [] }
              : { items: [request], next_cursor: null },
      }),
    );
    mocked.post.mockResolvedValue({ data: { ...request, status: 'approved' } });
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    mocked.user = { id: '1', roles: [{ role_code: 'BQL_HEAD', scope: 'global' }] };
  });

  it('lets the BQL head approve a pending request, and shows no proposal form', async () => {
    renderPage();
    await screen.findByText('Duyệt');
    expect(screen.queryByText('Gửi đề nghị')).toBeNull();
    fireEvent.click(screen.getByText('Duyệt'));
    await waitFor(() =>
      expect(mocked.post).toHaveBeenCalledWith(
        '/config/change-requests/{id}/approve',
        expect.objectContaining({ body: { decision: 'approved' } }),
      ),
    );
  });

  it('shows the proposal form but no approve button to the accountant', async () => {
    mocked.user = { id: '2', roles: [{ role_code: 'ACCOUNTANT', scope: 'global' }] };
    renderPage();
    await screen.findByText('Gửi đề nghị');
    expect(screen.queryByText('Duyệt')).toBeNull();
  });

  it('refuses a role with no configuration access', () => {
    mocked.user = { id: '3', roles: [{ role_code: 'TECH', scope: 'building' }] };
    renderPage();
    expect(screen.getByText('Không có quyền xem cấu hình')).toBeTruthy();
  });
});
