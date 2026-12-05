import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PwaRuntime } from '../pwa/runtime';
import { PwaRoot } from './PwaRoot';

vi.mock('../pwa/register', () => ({ registerShell: vi.fn().mockResolvedValue(undefined) }));
const PHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148';
let standalone = false;
beforeEach(() => {
  // Default: a phone browser that has not installed the app.
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(PHONE);
  standalone = false;
  window.matchMedia = vi.fn((query: string) => ({
    matches: standalone && query === '(display-mode: standalone)',
  })) as unknown as typeof window.matchMedia;
  window.localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function renderRoot() {
  const network = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ status: 'ok' }));
  return render(
    <PwaRoot runtime={new PwaRuntime(network, window.location.origin)}>
      <p>Nội dung</p>
    </PwaRoot>,
  );
}

describe('install hint', () => {
  it('shows on a phone browser and stays hidden after the resident dismisses it', () => {
    renderRoot();
    expect(screen.getByText('Cài ứng dụng')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Ẩn gợi ý cài ứng dụng' }));
    expect(screen.queryByText('Cài ứng dụng')).toBeNull();
    cleanup();
    renderRoot();
    expect(screen.queryByText('Cài ứng dụng')).toBeNull();
  });

  it('is not shown on desktop or once installed', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36',
    );
    renderRoot();
    expect(screen.queryByText('Cài ứng dụng')).toBeNull();
    cleanup();
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(PHONE);
    standalone = true;
    renderRoot();
    expect(screen.queryByText('Cài ứng dụng')).toBeNull();
  });

  it('still shows when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    renderRoot();
    fireEvent.click(screen.getByRole('button', { name: 'Ẩn gợi ý cài ứng dụng' }));
    expect(screen.queryByText('Cài ứng dụng')).toBeNull();
    cleanup();
    renderRoot();
    expect(screen.getByText('Cài ứng dụng')).toBeTruthy();
  });
});

describe('PWA page boundary', () => {
  it('locks native write controls offline while keeping the connection control available', async () => {
    const network = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ status: 'ok' }));
    const runtime = new PwaRuntime(network, window.location.origin);
    const { container } = render(
      <PwaRoot runtime={runtime}>
        <button>Ghi dữ liệu</button>
      </PwaRoot>,
    );
    network.mockRejectedValueOnce(new TypeError('Offline'));
    await act(async () => {
      await runtime.fetch('/api/v1/units').catch(() => undefined);
    });
    expect(screen.getByRole('alert').textContent).toContain('Mất mạng — dữ liệu không được ghi');
    expect(container.querySelector('fieldset')?.disabled).toBe(true);
    expect(
      (screen.getByRole('button', { name: 'Kiểm tra kết nối' }) as HTMLButtonElement).disabled,
    ).toBe(false);
    expect(screen.getByText('Cài ứng dụng')).toBeTruthy();
  });

  it('unmounts private form state before rendering a different account or the logged-out page', async () => {
    const network = vi
      .fn<typeof fetch>()
      .mockImplementation(async () => Response.json({ status: 'ok' }));
    const runtime = new PwaRuntime(network, window.location.origin);
    network.mockResolvedValueOnce(Response.json({ id: 'synthetic-a' }));
    await runtime.fetch('/api/v1/auth/me');
    render(
      <PwaRoot runtime={runtime}>
        <input aria-label="Bản nháp" defaultValue="" />
      </PwaRoot>,
    );
    fireEvent.change(screen.getByLabelText('Bản nháp'), {
      target: { value: 'synthetic-private-draft' },
    });
    network.mockResolvedValueOnce(Response.json({ id: 'synthetic-b' }));
    await act(async () => {
      await runtime.fetch('/api/v1/auth/me');
    });
    expect((screen.getByLabelText('Bản nháp') as HTMLInputElement).value).toBe('');
    fireEvent.change(screen.getByLabelText('Bản nháp'), { target: { value: 'another-draft' } });
    network.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await act(async () => {
      await runtime.fetch('/api/v1/auth/logout', { method: 'POST' });
    });
    expect((screen.getByLabelText('Bản nháp') as HTMLInputElement).value).toBe('');
  });
});
