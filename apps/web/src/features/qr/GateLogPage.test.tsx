import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GateLogPage } from './GateLogPage';

const mocked = vi.hoisted(() => ({ user: null as unknown, get: vi.fn(), post: vi.fn() }));
vi.mock('../auth/session', () => ({ useSession: () => ({ user: mocked.user }) }));
vi.mock('../auth/session-api', () => ({
  createSessionApi: () => ({ client: { GET: mocked.get, POST: mocked.post } }),
}));

const row = {
  id: '9',
  building_id: '1',
  gate_id: '3',
  gate_name: 'Cổng chính',
  guard_user_id: '5',
  direction: 'in',
  result: 'allowed',
  deny_reason: null,
  pass_id: null,
  guest_label: 'Khách thử',
  unit_label: 'A-0101',
  occurred_at: '2026-12-01T01:00:00.000Z',
  recorded_at: '2026-12-01T03:00:00.000Z',
  is_backfill: true,
};
const renderPage = () =>
  render(
    <MemoryRouter>
      <GateLogPage />
    </MemoryRouter>,
  );

describe('GateLogPage', () => {
  beforeEach(() => {
    mocked.user = { id: '5', roles: [{ role_code: 'GUARD' }] };
    mocked.get.mockImplementation((path: string) =>
      Promise.resolve({
        data:
          path === '/gates'
            ? { items: [{ id: '3', building_id: '1', code: 'G1', name: 'Cổng chính' }] }
            : { items: [row], next_cursor: null },
      }),
    );
    mocked.post.mockResolvedValue({ data: {} });
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('marks a backfilled row and asks the guard to reconcile before writing', async () => {
    renderPage();
    expect(await screen.findByText('Nhập bù')).toBeTruthy();
    const submit = screen.getByRole('button', { name: 'Ghi nhập bù' }) as HTMLButtonElement;
    fireEvent.change(screen.getByLabelText('Thời điểm thực tế (giờ Việt Nam)'), {
      target: { value: '2026-12-01T08:00' },
    });
    const confirm = await screen.findByLabelText('Đã đối soát, chưa có bản ghi');
    expect(submit.disabled).toBe(true);
    fireEvent.click(confirm);
    expect(submit.disabled).toBe(false);
    fireEvent.click(submit);
    await waitFor(() => expect(mocked.post).toHaveBeenCalledTimes(1));
    const [path, options] = mocked.post.mock.calls[0] as [
      string,
      { body: Record<string, unknown>; params: { header: Record<string, string> } },
    ];
    expect(path).toBe('/gate/backfill');
    expect(options.body).toEqual({
      gate_id: '3',
      direction: 'in',
      decision: 'admit',
      occurred_at: '2026-12-01T08:00:00+07:00',
    });
    expect(options.params.header['Idempotency-Key']).toBeTruthy();
  });

  it('refuses a resident', () => {
    mocked.user = { id: '8', roles: [{ role_code: 'RESIDENT' }] };
    renderPage();
    expect(screen.getByText('Bạn không có quyền xem nhật ký chốt')).toBeTruthy();
    expect(mocked.get).not.toHaveBeenCalled();
  });
});
