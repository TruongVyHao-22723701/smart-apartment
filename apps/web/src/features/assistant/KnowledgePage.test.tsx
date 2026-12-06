import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KnowledgePage } from './KnowledgePage';

const mocked = vi.hoisted(() => ({
  user: null as unknown,
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
}));
vi.mock('../auth/session', () => ({ useSession: () => ({ user: mocked.user }) }));
vi.mock('../auth/session-api', () => ({
  createSessionApi: () => ({
    client: { GET: mocked.get, POST: mocked.post, PATCH: mocked.patch },
  }),
}));

const item = {
  id: '3',
  kind: 'fee',
  title: 'Phí gửi xe máy',
  body: '100.000 đồng mỗi tháng',
  active: true,
  source: 'manual',
  indexed: true,
  updated_at: '2026-12-06T01:00:00Z',
};
const queued = {
  message_id: '40',
  question: 'Phí giữ xe ô tô là bao nhiêu?',
  answer: 'Chưa có căn cứ',
  outcome: 'refused',
  feedback_at: '2026-12-06T02:00:00Z',
  intent: 'rule_question',
  corrected_intent: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  mocked.user = { id: '4', roles: [{ role_code: 'ADMIN_CSKH', scope: 'global' }] };
  mocked.get.mockImplementation((url: string) =>
    Promise.resolve({
      data: { items: url === '/assistant/knowledge' ? [item] : [queued] },
    }),
  );
});
afterEach(cleanup);

const show = () =>
  render(
    <MemoryRouter>
      <KnowledgePage />
    </MemoryRouter>,
  );

describe('assistant knowledge admin', () => {
  it('is closed to residents and reads nothing', () => {
    mocked.user = { id: '9', roles: [{ role_code: 'RESIDENT', scope: 'unit' }] };
    show();
    expect(screen.getByRole('alert').textContent).toContain('Không có quyền');
    expect(mocked.get).not.toHaveBeenCalled();
  });

  it('adds an entry and reloads only after the server answers', async () => {
    mocked.post.mockResolvedValue({ data: item });
    show();
    await screen.findByText('Phí gửi xe máy');
    fireEvent.click(screen.getByRole('button', { name: 'Thêm mục tri thức' }));
    fireEvent.click(screen.getByRole('button', { name: 'Lưu và lập chỉ mục' }));
    expect(screen.getByText('Nhập tiêu đề.')).toBeTruthy();
    expect(mocked.post).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Tiêu đề'), { target: { value: 'Giờ hồ bơi' } });
    fireEvent.change(screen.getByLabelText('Nội dung'), { target: { value: 'Mở 6 giờ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu và lập chỉ mục' }));
    await waitFor(() =>
      expect(mocked.post).toHaveBeenCalledWith('/assistant/knowledge', {
        body: { kind: 'faq', title: 'Giờ hồ bơi', body: 'Mở 6 giờ' },
      }),
    );
    await screen.findByText(/Đã lưu và lập chỉ mục/);
  });

  it('turns a 👎 item into an entry through resolve', async () => {
    mocked.post.mockResolvedValue({ data: item });
    show();
    await screen.findByText('Phí gửi xe máy');
    fireEvent.click(screen.getByRole('tab', { name: /Hàng chờ/ }));
    expect(screen.getByText(/Phí giữ xe ô tô/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Viết câu trả lời chuẩn' }));
    fireEvent.change(screen.getByLabelText('Nội dung'), { target: { value: '200.000 đồng' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu và lập chỉ mục' }));
    await waitFor(() =>
      expect(mocked.post).toHaveBeenCalledWith('/assistant/feedback-queue/{id}/resolve', {
        params: { path: { id: '40' } },
        body: { kind: 'faq', title: 'Phí giữ xe ô tô là bao nhiêu?', body: '200.000 đồng' },
      }),
    );
  });

  it('corrects the intent of a 👎 question (D-177 C)', async () => {
    mocked.post.mockResolvedValue({ data: { message_id: '40', label: 'my_fees' } });
    show();
    await screen.findByText('Phí gửi xe máy');
    fireEvent.click(screen.getByRole('tab', { name: /Hàng chờ/ }));
    expect(screen.getByText(/Ý định mô hình hiểu/).parentElement?.textContent).toContain(
      'Hỏi nội quy',
    );
    fireEvent.change(screen.getByLabelText('Ý định đúng'), { target: { value: 'my_fees' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu nhãn ý định' }));
    await waitFor(() =>
      expect(mocked.post).toHaveBeenCalledWith('/assistant/feedback-queue/{id}/intent', {
        params: { path: { id: '40' } },
        body: { label: 'my_fees' },
      }),
    );
    await screen.findByText(/Đã lưu nhãn ý định/);
  });

  it('does not claim success when saving fails', async () => {
    mocked.post.mockRejectedValue(new Error('network'));
    show();
    await screen.findByText('Phí gửi xe máy');
    fireEvent.click(screen.getByRole('button', { name: 'Thêm mục tri thức' }));
    fireEvent.change(screen.getByLabelText('Tiêu đề'), { target: { value: 'a' } });
    fireEvent.change(screen.getByLabelText('Nội dung'), { target: { value: 'b' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu và lập chỉ mục' }));
    await waitFor(() => expect(screen.getAllByRole('alert').length).toBeGreaterThan(0));
    expect(screen.queryByText(/Đã lưu/)).toBeNull();
  });
});
