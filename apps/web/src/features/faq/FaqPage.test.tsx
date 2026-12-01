import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiProblem } from '../../app/problems';
import { FaqPage } from './FaqPage';

const mocked = vi.hoisted(() => ({ user: null as unknown, post: vi.fn() }));
vi.mock('../auth/session', () => ({ useSession: () => ({ user: mocked.user }) }));
vi.mock('../auth/session-api', () => ({
  createSessionApi: () => ({ client: { POST: mocked.post } }),
}));

const ask = (text: string) => {
  render(
    <MemoryRouter>
      <FaqPage />
    </MemoryRouter>,
  );
  fireEvent.change(screen.getByLabelText('Câu hỏi'), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Hỏi' }));
};

beforeEach(() => {
  vi.clearAllMocks();
  mocked.user = {
    id: '9',
    roles: [{ role_code: 'RESIDENT', scope: 'unit', building_id: '1', unit_id: '11' }],
  };
});
afterEach(cleanup);

describe('UF-R10 FAQ', () => {
  it('shows the answer with its citation and renders markup as plain text', async () => {
    const body = '## Giờ hồ bơi\nMở 06:00. <img src=x onerror=alert(1)>';
    mocked.post.mockResolvedValue({
      data: {
        status: 'answered',
        answer: body,
        citations: [
          {
            document_id: '1',
            version_id: '2',
            code: 'NQ-01',
            title: 'Nội quy',
            version_no: 3,
            section: '2 — Giờ hồ bơi',
            quote: body,
          },
        ],
        reason: null,
        handoff: '',
        method: 'fts-extractive-v1',
      },
    });
    ask('giờ hồ bơi');
    await screen.findByText('Nội quy (NQ-01)');
    expect(screen.getByText('Mục 2 — Giờ hồ bơi · Phiên bản 3')).toBeTruthy();
    expect(screen.getAllByText('Mở 06:00. <img src=x onerror=alert(1)>').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Giờ hồ bơi').length).toBeGreaterThan(0);
    expect(document.querySelector('img')).toBeNull();
  });

  it('explains a refusal and hands over to the management board', async () => {
    mocked.post.mockResolvedValue({
      data: {
        status: 'refused',
        answer: null,
        citations: [],
        reason: 'private_data',
        handoff: 'Vui lòng liên hệ Ban quản lý để được hỗ trợ.',
        method: 'fts-extractive-v1',
      },
    });
    ask('căn khác nợ bao nhiêu');
    await screen.findByText(/không trả lời câu hỏi về dữ liệu cá nhân/);
    expect(screen.getByText('Vui lòng liên hệ Ban quản lý để được hỗ trợ.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Gửi phản ánh cho Ban quản lý' })).toBeTruthy();
  });

  it('shows the Kill Switch as paused with the BQL contact', async () => {
    mocked.post.mockRejectedValue(
      new ApiProblem(403, 'AI_STOPPED', { message: 'Trợ lý AI đang tạm dừng' }),
    );
    ask('giờ hồ bơi');
    await screen.findByText('Trợ lý AI đang tạm dừng');
    expect(screen.getByText('Vui lòng liên hệ Ban quản lý (BQL).')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Gửi phản ánh cho Ban quản lý' })).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
