import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AssistantPage } from './AssistantPage';

const mocked = vi.hoisted(() => ({ user: null as unknown, get: vi.fn(), post: vi.fn() }));
vi.mock('../auth/session', () => ({ useSession: () => ({ user: mocked.user }) }));
vi.mock('../auth/session-api', () => ({
  createSessionApi: () => ({ client: { GET: mocked.get, POST: mocked.post } }),
}));

const message = (over: Record<string, unknown>) => ({
  id: '1',
  role: 'assistant',
  content: 'Rác đổ trước 8 giờ [1]',
  mode: 'local',
  outcome: 'answered',
  citations: [{ n: 1, source: 'knowledge', ref_id: '5', title: 'Đổ rác', label: null }],
  tools: [],
  general: false,
  feedback: null,
  created_at: '2026-12-06T01:00:00Z',
  ...over,
});

function route(status: unknown) {
  mocked.get.mockImplementation((url: string) => {
    if (url === '/assistant/status') return Promise.resolve({ data: status });
    if (url === '/assistant/conversations') return Promise.resolve({ data: { items: [] } });
    return Promise.resolve({ data: undefined });
  });
}
const show = () =>
  render(
    <MemoryRouter>
      <AssistantPage />
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  mocked.user = { id: '9', roles: [{ role_code: 'RESIDENT', scope: 'unit' }] };
  route({ available: true, unavailable_reason: null, llm_active: false, llm_model: null });
});
afterEach(cleanup);

describe('assistant page', () => {
  it('refuses other roles without calling the API', () => {
    mocked.user = { id: '2', roles: [{ role_code: 'ACCOUNTANT', scope: 'global' }] };
    show();
    expect(screen.getByRole('alert').textContent).toContain('không dùng trợ lý');
    expect(mocked.get).not.toHaveBeenCalled();
  });

  it('asks, shows the answer with its sources, and sends 👎', async () => {
    mocked.post.mockImplementation((url: string) => {
      if (url === '/assistant/ask')
        return Promise.resolve({
          data: {
            conversation_id: '7',
            question: message({ id: '0', role: 'user', content: 'Giờ đổ rác?', citations: [] }),
            answer: message({}),
            llm_skipped: 'cap',
          },
        });
      return Promise.resolve({ data: message({ feedback: 'down' }) });
    });
    show();
    fireEvent.change(screen.getByLabelText('Câu hỏi'), { target: { value: 'Giờ đổ rác?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Hỏi' }));
    await screen.findByText('Rác đổ trước 8 giờ [1]');
    expect(screen.getByText(/\[1\] Đổ rác/)).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('hết lượt');
    expect((screen.getByLabelText('Câu hỏi') as HTMLTextAreaElement).value).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Câu trả lời chưa đúng' }));
    await screen.findByText(/Đã gửi cho Ban quản lý/);
    expect(mocked.post).toHaveBeenLastCalledWith('/assistant/messages/{id}/feedback', {
      params: { path: { id: '1' } },
      body: { value: 'down' },
    });
  });

  it('names the Gemini model on an LLM answer and badges a general answer (D-184)', async () => {
    route({
      available: true,
      unavailable_reason: null,
      llm_active: true,
      llm_model: 'gemini-3.8-flash',
    });
    mocked.post.mockResolvedValue({
      data: {
        conversation_id: '7',
        question: message({ id: '0', role: 'user', content: 'Thời tiết?', citations: [] }),
        answer: message({
          mode: 'llm',
          content:
            'Thông tin tham khảo chung, không phải quy định của chung cư; hãy xác nhận với Ban quản lý. Trời mát.',
          citations: [],
          general: true,
        }),
        llm_skipped: null,
      },
    });
    show();
    await screen.findByText(/Gemini, model gemini-3\.8-flash/);
    fireEvent.change(screen.getByLabelText('Câu hỏi'), { target: { value: 'Thời tiết?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Hỏi' }));
    await screen.findByText('Gemini · gemini-3.8-flash');
    expect(screen.getByText('Tham khảo chung')).toBeTruthy();
  });

  it('keeps the question and shows the problem when asking fails', async () => {
    mocked.post.mockRejectedValue(new Error('network'));
    show();
    fireEvent.change(screen.getByLabelText('Câu hỏi'), { target: { value: 'abc' } });
    fireEvent.click(screen.getByRole('button', { name: 'Hỏi' }));
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    expect((screen.getByLabelText('Câu hỏi') as HTMLTextAreaElement).value).toBe('abc');
  });

  it('says why the assistant is off and blocks asking', async () => {
    route({
      available: false,
      unavailable_reason: 'AI_STOPPED',
      llm_active: false,
      llm_model: null,
    });
    show();
    await screen.findByText('Trợ lý tạm thời không dùng được');
    expect(screen.getByText(/Trợ lý AI đang tạm dừng/)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Hỏi' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('requires a question', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Hỏi' }));
    expect(screen.getByText('Nhập câu hỏi trước khi gửi.')).toBeTruthy();
    expect(mocked.post).not.toHaveBeenCalled();
  });
});
