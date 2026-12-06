import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { RetrainPanel } from './RetrainPanel';

// F4 (flagship, D-176): only the system admin sees "Học lại"; the run's before/after figures are shown.
const mock = vi.hoisted(() => ({ role: 'SYSADMIN', get: vi.fn(), post: vi.fn() }));
vi.mock('../auth/session', () => ({
  useSession: () => ({ user: { id: '3', roles: [{ role_code: mock.role, scope: 'global' }] } }),
}));
vi.mock('../auth/session-api', () => ({
  createSessionApi: () => ({ client: { GET: mock.get, POST: mock.post } }),
}));

const run = {
  id: '77',
  run_at: '2026-12-06T10:00:00Z',
  examples: 12,
  accuracy_before: 0.5,
  accuracy_after: 0.75,
  fixed: 3,
  broken: 0,
};

beforeEach(() => {
  vi.clearAllMocks();
  mock.role = 'SYSADMIN';
  mock.get.mockResolvedValue({ data: { items: [] } });
});
afterEach(cleanup);

it('runs a retrain and shows the before/after accuracy', async () => {
  mock.post.mockResolvedValue({ data: run });
  render(<RetrainPanel />);
  fireEvent.click(screen.getByRole('button', { name: 'Học lại phân loại phản ánh' }));
  await screen.findByText('Đã học lại từ 12 lần sửa.');
  expect(screen.getByText('50.0%')).toBeTruthy();
  expect(screen.getByText('75.0%')).toBeTruthy();
  expect(mock.post).toHaveBeenCalledWith('/ai/triage/retrain');
});

it('shows the refusal when the AI is stopped', async () => {
  mock.post.mockResolvedValue({ error: { title: 'Trợ lý AI đang dừng hoặc tắt: không học lại' } });
  render(<RetrainPanel />);
  fireEvent.click(screen.getByRole('button', { name: 'Học lại phân loại phản ánh' }));
  await screen.findByText('Trợ lý AI đang dừng hoặc tắt: không học lại');
});

it('is hidden from other roles and reads nothing', () => {
  mock.role = 'ADMIN_CSKH';
  const { container } = render(<RetrainPanel />);
  expect(container.textContent).toBe('');
  expect(mock.get).not.toHaveBeenCalled();
});
