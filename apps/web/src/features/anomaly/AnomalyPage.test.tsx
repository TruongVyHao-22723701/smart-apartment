import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AnomalyPage } from './AnomalyPage';

const mocked = vi.hoisted(() => ({ user: null as unknown, get: vi.fn(), post: vi.fn() }));
vi.mock('../auth/session', () => ({ useSession: () => ({ user: mocked.user }) }));
vi.mock('../auth/session-api', () => ({
  createSessionApi: () => ({ client: { GET: mocked.get, POST: mocked.post } }),
}));

const as = (role_code: string) => {
  mocked.user = { id: '9', roles: [{ role_code, scope: 'building', building_id: '1' }] };
};
const flag = {
  id: '4',
  building_id: '1',
  unit_id: '11',
  reading_id: '8',
  rule_code: 'jump',
  label: 'Cần kiểm tra',
  params_snapshot: { period_code: '2026-10', consumption_m3_x1000: 42500, history_periods: 6 },
  data_origin: 'synthetic',
  status: 'open',
  conclusion: null,
  closed_at: null,
  created_at: '2026-11-02T03:00:00Z',
};
const renderPage = () =>
  render(
    <MemoryRouter>
      <AnomalyPage />
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});
afterEach(cleanup);

describe('A3 flags', () => {
  it('lets a technician close a flag with a conclusion', async () => {
    as('TECH');
    mocked.get.mockResolvedValue({ data: { detail: 'full', items: [flag] } });
    mocked.post.mockResolvedValue({ data: flag });
    renderPage();
    await screen.findByText('Tháng 10/2026 · tiêu thụ 42,5 m³ · dựa trên 6 tháng trước');
    fireEvent.click(screen.getByRole('button', { name: 'Đóng cảnh báo' }));
    const confirm = screen.getByRole('button', { name: 'Xác nhận đóng' });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Kết luận sau kiểm tra'), {
      target: { value: 'false_alarm' },
    });
    fireEvent.click(confirm);
    await screen.findByText('Đã đóng cảnh báo kèm kết luận.');
    const [path, init] = mocked.post.mock.calls[0] as [
      string,
      { body: unknown; params: { header: Record<string, string> } },
    ];
    expect(path).toBe('/anomaly-flags/{id}/close');
    expect(init.body).toEqual({ conclusion: 'false_alarm' });
    expect(init.params.header['Idempotency-Key']).toBeTruthy();
  });

  it('shows the BQT summary without units, figures or actions', async () => {
    as('BQT_REP');
    mocked.get.mockResolvedValue({
      data: {
        detail: 'summary',
        items: [{ ...flag, unit_id: null, reading_id: null, params_snapshot: {} }],
      },
    });
    renderPage();
    await screen.findByText('Chỉ hiển thị theo tòa: không hiện căn hộ hay chỉ số.');
    expect(screen.queryByRole('columnheader', { name: 'Căn' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Đóng cảnh báo' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Kiểm tra ngay' })).toBeNull();
  });

  it('lets the system administrator run A3 without reading flags', async () => {
    as('SYSADMIN');
    mocked.post.mockResolvedValue({
      data: {
        status: 'done',
        period_code: '2026-10',
        units_checked: 20,
        units_skipped: 2,
        flags_created: 1,
        by_rule: { jump: 1 },
      },
    });
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra ngay' }));
    await screen.findByText('Đã xét 20 căn (bỏ qua 2), phát hiện 1 cảnh báo mới cho kỳ 2026-10.');
    expect(mocked.get).not.toHaveBeenCalled();
  });
});
