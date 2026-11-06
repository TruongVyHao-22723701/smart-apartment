import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IncidentPage } from './IncidentPage';

const mocked = vi.hoisted(() => ({ user: null as unknown, get: vi.fn(), post: vi.fn() }));
vi.mock('../auth/session', () => ({ useSession: () => ({ user: mocked.user }) }));
vi.mock('../auth/session-api', () => ({
  createSessionApi: () => ({ client: { GET: mocked.get, POST: mocked.post } }),
}));

const as = (role_code: string) => {
  mocked.user = {
    id: '9',
    login_id: 'x',
    roles: [{ role_code, scope: 'building', building_id: '1', unit_id: null }],
  };
};
const incident = {
  id: '5',
  building_id: '1',
  incident_type: 'fire',
  location_text: 'Hầm B1',
  lead_user_id: '9',
  status: 'in_progress',
  ticket_id: null,
  opened_by: '9',
  recovery_confirmer_id: null,
  requires_external_clearance: true,
  clearance_file_id: null,
  downgrade_requested_by: null,
  downgrade_reason: null,
  recovery_confirmed_by: null,
  recovery_confirmed_at: null,
  opened_at: '2026-11-02T03:00:00Z',
  closed_at: null,
};
const detail = {
  ...incident,
  responders: [],
  log: [
    {
      id: '1',
      step_text: 'Đã treo biển cảnh báo',
      evidence_file_id: null,
      actor_id: '9',
      actual_at: '2026-11-02T02:50:00Z',
      recorded_at: '2026-11-02T03:05:00Z',
      is_backfill: true,
    },
  ],
  linked_ticket_ids: [],
};

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/incidents" element={<IncidentPage />} />
        <Route path="/incidents/:id" element={<IncidentPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('IncidentPage (UF-X1…X3, UF-R4)', () => {
  beforeEach(() => {
    mocked.get.mockImplementation(async (path: string) => {
      if (path === '/emergency-contact')
        return {
          data: {
            phone: '1900 0000',
            notice: 'Kênh khẩn chính là điện thoại trực, ngoài hệ thống.',
          },
        };
      if (path === '/incidents') return { data: { items: [incident], next_cursor: null } };
      return { data: detail };
    });
    mocked.post.mockResolvedValue({ data: {} });
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('shows the duty phone and the incident list to a guard, with the open form', async () => {
    as('GUARD');
    renderAt('/incidents');
    expect(await screen.findByText('1900 0000')).toBeTruthy();
    expect(await screen.findByLabelText('Mở sự cố 5')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Mở hồ sơ sự cố' })).toBeTruthy();
  });

  it('keeps the open form away from the board of residents (BQT: summary only)', async () => {
    as('BQT_REP');
    renderAt('/incidents');
    await screen.findByLabelText('Mở sự cố 5');
    expect(screen.queryByRole('button', { name: 'Mở hồ sơ sự cố' })).toBeNull();
  });

  it('sends a backfill entry with is_backfill and the real time', async () => {
    as('GUARD');
    renderAt('/incidents/5');
    await screen.findByText('Nhập bù', { selector: 'span' });
    fireEvent.change(screen.getByLabelText('Bước vừa làm'), { target: { value: 'Cắt điện tổng' } });
    fireEvent.click(screen.getByLabelText('Nhập bù (đã làm khi mất mạng)'));
    fireEvent.change(screen.getByLabelText('Thời điểm thực tế'), {
      target: { value: '2026-11-02T09:30' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ghi diễn biến' }));
    await waitFor(() => expect(mocked.post).toHaveBeenCalled());
    const [path, init] = mocked.post.mock.calls[0] as [string, { body: Record<string, unknown> }];
    expect(path).toBe('/incidents/{id}/log');
    expect(init.body.is_backfill).toBe(true);
    expect(typeof init.body.occurred_at).toBe('string');
  });

  it('only the board sees the close and downgrade-decision controls', async () => {
    as('GUARD');
    renderAt('/incidents/5');
    await screen.findByText('Đã treo biển cảnh báo');
    expect(screen.queryByRole('button', { name: 'Đóng hồ sơ' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Chỉ định' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Đề nghị hạ mức' })).toBeNull();
  });
});
