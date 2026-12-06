import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AiControlPage } from './AiControlPage';
const mock = vi.hoisted(() => ({
  role: 'SYSADMIN',
  get: vi.fn(),
  post: vi.fn(),
  remove: vi.fn(),
  put: vi.fn(),
}));
vi.mock('../auth/session', () => ({
  useSession: () => ({ user: { roles: [{ role_code: mock.role, scope: 'global' }] } }),
}));
vi.mock('../auth/session-api', () => ({
  createSessionApi: () => ({
    client: { GET: mock.get, POST: mock.post, DELETE: mock.remove, PUT: mock.put },
  }),
}));
const state = {
  kill_switch: false,
  local_ai: true,
  external_llm: 'L0',
  features: { a1: true, a2: true, a3: true, ocr: false },
  history: [],
};
beforeEach(() => {
  vi.clearAllMocks();
  mock.role = 'SYSADMIN';
  mock.get.mockResolvedValue({ data: state });
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});
afterEach(cleanup);
const show = () =>
  render(
    <MemoryRouter>
      <AiControlPage />
    </MemoryRouter>,
  );
it('hides controls for an unauthorized role without reading AI data', () => {
  mock.role = 'ACCOUNTANT';
  show();
  expect(screen.getByRole('alert').textContent).toContain('Không có quyền');
  expect(mock.get).not.toHaveBeenCalled();
});
it('BQL can activate but cannot release or write flags', async () => {
  mock.role = 'BQL_HEAD';
  mock.get.mockResolvedValue({ data: { ...state, kill_switch: true } });
  show();
  await screen.findByText('Trợ lý AI đang tạm dừng.');
  expect(screen.queryByRole('button', { name: 'Hủy kích hoạt Kill Switch' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Đổi cờ AI cục bộ' })).toBeNull();
});
it('requires a reason, avoids optimistic success and retains the idempotency key for an uncertain retry', async () => {
  let reject!: (err: Error) => void;
  mock.post
    .mockImplementationOnce(
      () =>
        new Promise((_resolve, fail) => {
          reject = fail;
        }),
    )
    .mockResolvedValueOnce({ data: { ...state, kill_switch: true } });
  show();
  fireEvent.click(await screen.findByRole('button', { name: 'Kích hoạt Kill Switch' }));
  fireEvent.click(screen.getByRole('button', { name: 'Xác nhận' }));
  expect(mock.post).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Lý do (bắt buộc)'), {
    target: { value: 'Synthetic test' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Xác nhận' }));
  await waitFor(() => expect(mock.post).toHaveBeenCalledTimes(1));
  expect(screen.queryByText('Đã ghi nhận thay đổi AI.')).toBeNull();
  // Retry as soon as the failure is on screen, before React has run any passive effect.
  const observer = new MutationObserver(() => {
    if (!screen.queryByRole('alert')) return;
    observer.disconnect();
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận' }));
  });
  observer.observe(document.body, { childList: true, subtree: true });
  reject(new TypeError('Synthetic network failure'));
  await waitFor(() => expect(mock.post).toHaveBeenCalledTimes(2));
  expect(mock.post.mock.calls[0]![1].params.header['Idempotency-Key']).toBe(
    mock.post.mock.calls[1]![1].params.header['Idempotency-Key'],
  );
  await screen.findByText('Đã ghi nhận thay đổi AI.');
});
it('renders a read error with a retry control', async () => {
  mock.get.mockRejectedValueOnce(new TypeError('Synthetic read failure'));
  show();
  await screen.findByRole('alert');
  fireEvent.click(screen.getByRole('button', { name: 'Tải lại trạng thái' }));
  await screen.findByRole('button', { name: 'Kích hoạt Kill Switch' });
});
it('system admin sees LLM quota without a key and switches external LLM to L1 with a reason', async () => {
  mock.get.mockImplementation((url: string) =>
    Promise.resolve({
      data:
        url === '/ai/llm-status'
          ? {
              external_llm: 'L0',
              key_configured: true,
              model: 'gemini-3.8-flash',
              used_today: 3,
              daily_cap: 200,
            }
          : state,
    }),
  );
  mock.put.mockResolvedValue({ data: { ...state, external_llm: 'L1' } });
  show();
  await screen.findByText(/đã dùng hôm nay 3\/200/);
  expect(document.body.textContent).not.toMatch(/AIza|api[_-]?key=/i);
  fireEvent.click(screen.getByRole('button', { name: 'Bật lại LLM ngoài' }));
  fireEvent.change(screen.getByLabelText('Lý do (bắt buộc)'), { target: { value: 'Thử nghiệm' } });
  fireEvent.click(screen.getByRole('button', { name: 'Xác nhận' }));
  await waitFor(() => expect(mock.put).toHaveBeenCalledTimes(1));
  expect(mock.put.mock.calls[0]![1].body).toEqual({ value: 'L1', reason: 'Thử nghiệm' });
  expect(mock.put.mock.calls[0]![1].params.path.key).toBe('external_llm');
});
it('BQL neither reads LLM status nor sees the external LLM switch', async () => {
  mock.role = 'BQL_HEAD';
  show();
  await screen.findByText(/LLM ngoài \(Gemini\)/);
  expect(screen.queryByRole('button', { name: 'Bật lại LLM ngoài' })).toBeNull();
  expect(mock.get.mock.calls.some((c) => c[0] === '/ai/llm-status')).toBe(false);
});
