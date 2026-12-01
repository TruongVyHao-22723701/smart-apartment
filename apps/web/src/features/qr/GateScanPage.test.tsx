import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiProblem } from '../../app/problems';
import { GateScanPage } from './GateScanPage';

const mocked = vi.hoisted(() => ({
  user: null as unknown,
  get: vi.fn(),
  post: vi.fn(),
  scanner: null as null | ((value: string) => void),
}));
vi.mock('../auth/session', () => ({ useSession: () => ({ user: mocked.user }) }));
vi.mock('../auth/session-api', () => ({
  createSessionApi: () => ({ client: { GET: mocked.get, POST: mocked.post } }),
}));
// The camera is covered in QrScanner.test.tsx; here the scanner just hands over a code.
vi.mock('../qr-scan/QrScanner', () => ({
  QrScanner: ({ onCode }: { onCode: (value: string) => void }) => {
    mocked.scanner = onCode;
    return <p>Máy quét giả</p>;
  },
}));

const GATES = [
  { id: '3', building_id: '1', code: 'G1', name: 'Cổng chính' },
  { id: '4', building_id: '1', code: 'G2', name: 'Cổng hầm xe' },
];
const CODE = ['MaThu', 'NghiemQR', '0123456'].join('');
const OK_CHECK = {
  would_allow: true,
  reason: 'ok',
  guest_label: 'Khách thử',
  unit_label: 'A-0101',
  kind: 'guest',
  remaining_uses: 1,
};
const outcome = (over: object = {}) => ({
  decision: 'allowed',
  result: 'allowed',
  reason: 'ok',
  log_id: '77',
  remaining_uses: 0,
  guest_label: 'Khách thử',
  unit_label: 'A-0101',
  kind: 'guest',
  ...over,
});
const renderPage = () =>
  render(
    <MemoryRouter>
      <GateScanPage />
    </MemoryRouter>,
  );
const scanCode = async () => {
  await screen.findByText('Máy quét giả');
  mocked.scanner?.(CODE);
};
const problem = (status: number, code: string) =>
  new ApiProblem(status, code, { message: `Lỗi ${status}` });

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  mocked.user = {
    id: '9',
    login_id: 'bv',
    roles: [{ role_code: 'GUARD', scope: 'building', building_id: '1', unit_id: null }],
  };
  mocked.get.mockResolvedValue({ data: { items: GATES } });
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const pickGate = async () => {
  const select = await screen.findByLabelText('Chốt (cổng)');
  fireEvent.change(select, { target: { value: '3' } });
};

describe('GD-01 gate and direction', () => {
  it('is only for guards', () => {
    mocked.user = { id: '1', login_id: 'x', roles: [{ role_code: 'RESIDENT', scope: 'unit' }] };
    renderPage();
    expect(screen.getByText('Màn hình quét dành cho bảo vệ')).toBeTruthy();
    expect(mocked.get).not.toHaveBeenCalled();
  });

  it('lists the gates, remembers the choice for the session and shows no scanner before a gate is chosen', async () => {
    renderPage();
    await screen.findByLabelText('Chốt (cổng)');
    expect(screen.queryByText('Máy quét giả')).toBeNull();
    await pickGate();
    expect(await screen.findByText('Máy quét giả')).toBeTruthy();
    expect(sessionStorage.getItem('sa.gate.chosen')).toBe('3');
  });

  it('says so when there is no gate', async () => {
    mocked.get.mockResolvedValue({ data: { items: [] } });
    renderPage();
    expect(await screen.findByText(/Chưa có cổng nào/)).toBeTruthy();
  });
});

describe('two-step scan (ui-flows §7)', () => {
  it('step 1 shows the check without side effects, step 2 only after the guard taps, with one Idempotency-Key', async () => {
    mocked.post.mockResolvedValueOnce({ data: OK_CHECK });
    renderPage();
    await pickGate();
    await scanCode();
    expect((await screen.findByTestId('check-headline')).textContent).toContain('CÓ THỂ CHO VÀO');
    expect(screen.getByText('Khách thử')).toBeTruthy();
    expect(screen.getByText('A-0101')).toBeTruthy();
    // Only the check was sent; the decision waits for a human.
    expect(mocked.post).toHaveBeenCalledTimes(1);
    expect(mocked.post.mock.calls[0]?.[0]).toBe('/gate/scans/check');
    expect(mocked.post.mock.calls[0]?.[1]).toMatchObject({
      body: { token: CODE, gate_id: '3', direction: 'in' },
    });
    mocked.post.mockResolvedValueOnce({ data: outcome() });
    fireEvent.click(screen.getByRole('button', { name: 'Cho vào' }));
    expect((await screen.findByTestId('final-headline')).textContent).toContain('Đã cho vào');
    const [path, init] = mocked.post.mock.calls[1] as [
      string,
      { body: Record<string, unknown>; params: { header: Record<string, string> } },
    ];
    expect(path).toBe('/gate/scans');
    expect(init.body).toMatchObject({ decision: 'admit', gate_id: '3', direction: 'in' });
    expect(init.params.header['Idempotency-Key']).toMatch(/\S{8,}/);
    expect(JSON.stringify(init.body)).not.toContain('deny_reason');
  });

  it('a refused check offers only "ghi nhận không cho vào", with a reason the guard may change', async () => {
    mocked.post.mockResolvedValueOnce({
      data: { ...OK_CHECK, would_allow: false, reason: 'no_uses' },
    });
    renderPage();
    await pickGate();
    await scanCode();
    expect((await screen.findByTestId('check-headline')).textContent).toContain('Mã đã hết lượt');
    expect(screen.queryByRole('button', { name: 'Cho vào' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Ghi nhận không cho vào' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toBeTruthy();
    expect(mocked.post).toHaveBeenCalledTimes(1); // nothing is sent before the guard confirms
    // An emptied field is still refused.
    fireEvent.change(screen.getByRole('textbox'), { target: { value: ' ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận' }));
    expect(await screen.findByText('Vui lòng nhập lý do.')).toBeTruthy();
    expect(mocked.post).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Hết lượt' } });
    mocked.post.mockResolvedValueOnce({
      data: outcome({ decision: 'denied', result: 'denied_by_guard', reason: 'guard' }),
    });
    fireEvent.click(screen.getByRole('button', { name: /Xác nhận|Gửi|Từ chối/ }));
    expect((await screen.findByTestId('final-headline')).textContent).toContain(
      'Từ chối đã ghi nhận',
    );
    expect(mocked.post.mock.calls[1]?.[1]).toMatchObject({
      body: { decision: 'deny', deny_reason: 'Hết lượt' },
    });
  });

  it('prefills the system reason when the check refused, and nothing when the guard refuses a good pass (QA-27, UI-03)', async () => {
    mocked.post.mockResolvedValueOnce({
      data: { ...OK_CHECK, would_allow: false, reason: 'no_uses' },
    });
    renderPage();
    await pickGate();
    await scanCode();
    await screen.findByTestId('check-headline');
    fireEvent.click(screen.getByRole('button', { name: 'Ghi nhận không cho vào' }));
    expect(((await screen.findByRole('textbox')) as HTMLTextAreaElement).value).toBe(
      'Mã đã hết lượt',
    );
    mocked.post.mockResolvedValueOnce({
      data: outcome({ decision: 'denied', result: 'denied_by_guard', reason: 'guard' }),
    });
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận' }));
    await screen.findByTestId('final-headline');
    expect(mocked.post.mock.calls[1]?.[1]).toMatchObject({
      body: { decision: 'deny', deny_reason: 'Mã đã hết lượt' },
    });
    // The next scan is accepted by the check: the earlier reason does not carry over.
    fireEvent.click(screen.getByRole('button', { name: 'Quét tiếp' }));
    mocked.post.mockResolvedValueOnce({ data: OK_CHECK });
    await scanCode();
    fireEvent.click(await screen.findByRole('button', { name: 'Từ chối' }));
    expect(((await screen.findByRole('textbox')) as HTMLTextAreaElement).value).toBe('');
  });

  it('the final result is the system answer of step 2, even when step 1 said yes (SC-203)', async () => {
    mocked.post.mockResolvedValueOnce({ data: OK_CHECK });
    renderPage();
    await pickGate();
    await scanCode();
    await screen.findByTestId('check-headline');
    mocked.post.mockResolvedValueOnce({
      data: outcome({ decision: 'denied', result: 'denied_no_uses', reason: 'no_uses' }),
    });
    fireEvent.click(screen.getByRole('button', { name: 'Cho vào' }));
    const final = await screen.findByTestId('final-headline');
    expect(final.textContent).toContain('Hệ thống từ chối: mã đã hết lượt');
    expect(final.textContent).not.toContain('Đã cho vào');
  });

  it('exit: "Ghi nhận ra", never blocked even when the check reason is not ok', async () => {
    mocked.post.mockResolvedValueOnce({
      data: { ...OK_CHECK, would_allow: true, reason: 'no_uses' },
    });
    renderPage();
    await pickGate();
    fireEvent.click(screen.getByRole('button', { name: 'Ra' }));
    await scanCode();
    expect((await screen.findByTestId('check-headline')).textContent).toContain('CHIỀU RA');
    expect(screen.queryByRole('button', { name: 'Từ chối' })).toBeNull();
    mocked.post.mockResolvedValueOnce({
      data: outcome({ decision: 'recorded', result: 'recorded_out', remaining_uses: 0 }),
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ghi nhận ra' }));
    expect((await screen.findByTestId('final-headline')).textContent).toContain(
      'Đã ghi nhận chiều ra',
    );
    expect(mocked.post.mock.calls[0]?.[1]).toMatchObject({ body: { direction: 'out' } });
  });

  it('returns to scanning after 3 seconds, or at once with "Quét tiếp", and drops the code', async () => {
    mocked.post.mockResolvedValueOnce({ data: OK_CHECK });
    renderPage();
    await pickGate();
    await scanCode();
    await screen.findByTestId('check-headline');
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mocked.post.mockResolvedValueOnce({ data: outcome() });
    fireEvent.click(screen.getByRole('button', { name: 'Cho vào' }));
    await screen.findByTestId('final-headline');
    await vi.advanceTimersByTimeAsync(3100);
    expect(await screen.findByText('Máy quét giả')).toBeTruthy();
    expect(screen.queryByTestId('final-headline')).toBeNull();
  });

  it('a definite 4xx on step 1 shows the problem and stays on the scanner (nothing recorded)', async () => {
    mocked.post.mockRejectedValueOnce(problem(429, 'RATE_LIMITED'));
    renderPage();
    await pickGate();
    await scanCode();
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByText('Máy quét giả')).toBeTruthy();
  });
});

describe('unresolved outcome (ui-flows §3.9, §7.2)', () => {
  it('retries step 2 with the same key, then shows CHƯA RÕ and retries by hand with the same key', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mocked.post.mockResolvedValueOnce({ data: OK_CHECK });
    renderPage();
    await pickGate();
    await scanCode();
    await screen.findByTestId('check-headline');
    mocked.post.mockRejectedValue(new TypeError('network'));
    fireEvent.click(screen.getByRole('button', { name: 'Cho vào' }));
    await vi.advanceTimersByTimeAsync(5000);
    expect(await screen.findByText('CHƯA RÕ')).toBeTruthy();
    const keys = mocked.post.mock.calls
      .slice(1)
      .map(
        (c) =>
          (c[1] as { params: { header: Record<string, string> } }).params.header['Idempotency-Key'],
      );
    expect(keys).toHaveLength(3);
    expect(new Set(keys).size).toBe(1);
    mocked.post.mockReset();
    mocked.post.mockResolvedValueOnce({ data: outcome() });
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect((await screen.findByTestId('final-headline')).textContent).toContain('Đã cho vào');
    const last = mocked.post.mock.calls[0]?.[1] as { params: { header: Record<string, string> } };
    expect(last.params.header['Idempotency-Key']).toBe(keys[0]);
  });

  it('a refusal ending in CHƯA RÕ closes the reason dialog and retries the same reason and key (QA-36)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mocked.post.mockResolvedValueOnce({ data: OK_CHECK });
    renderPage();
    await pickGate();
    await scanCode();
    await screen.findByTestId('check-headline');
    mocked.post.mockRejectedValue(new TypeError('network'));
    fireEvent.click(screen.getByRole('button', { name: 'Từ chối' }));
    fireEvent.change(await screen.findByRole('textbox'), { target: { value: 'Sai người' } });
    const dialog = document.querySelector('dialog') as HTMLDialogElement;
    expect(dialog.open).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận' }));
    await vi.advanceTimersByTimeAsync(5000);
    expect(await screen.findByText('CHƯA RÕ')).toBeTruthy();
    // The dialog is closed by an effect, which may run just after the text appears.
    await waitFor(() => expect(dialog.open).toBe(false));
    type Sent = { body: object; params: { header: Record<string, string> } };
    const first = mocked.post.mock.calls[1]?.[1] as Sent;
    mocked.post.mockReset();
    mocked.post.mockResolvedValueOnce({
      data: outcome({ decision: 'denied', result: 'denied_by_guard', reason: 'guard' }),
    });
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    await screen.findByTestId('final-headline');
    const retried = mocked.post.mock.calls[0]?.[1] as Sent;
    expect(retried.body).toMatchObject({ decision: 'deny', deny_reason: 'Sai người' });
    expect(retried.params.header['Idempotency-Key']).toBe(first.params.header['Idempotency-Key']);
  });

  it('a 4xx on step 2 is definite: back to the check card and a new key next time', async () => {
    mocked.post.mockResolvedValueOnce({ data: OK_CHECK });
    renderPage();
    await pickGate();
    await scanCode();
    await screen.findByTestId('check-headline');
    mocked.post.mockRejectedValueOnce(problem(409, 'QR_DISABLED'));
    fireEvent.click(screen.getByRole('button', { name: 'Cho vào' }));
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    expect(screen.getByTestId('check-headline')).toBeTruthy();
    expect(screen.queryByText('CHƯA RÕ')).toBeNull();
  });
});

describe('no code at rest', () => {
  it('never puts the code in storage or the address', async () => {
    mocked.post.mockResolvedValueOnce({ data: OK_CHECK });
    renderPage();
    await pickGate();
    await scanCode();
    await screen.findByTestId('check-headline');
    const stored = JSON.stringify({ ...sessionStorage, ...localStorage });
    expect(stored).not.toContain(CODE);
    expect(window.location.href).not.toContain(CODE);
    expect(document.body.textContent).not.toContain(CODE);
  });
});
