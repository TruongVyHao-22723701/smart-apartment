import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PwaRuntime } from '../pwa/runtime';
import { PwaRoot } from './PwaRoot';

vi.mock('../pwa/register', () => ({ registerShell: vi.fn().mockResolvedValue(undefined) }));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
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
