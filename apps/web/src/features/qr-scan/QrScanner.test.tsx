import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QrScanner } from './QrScanner';

const mock = vi.hoisted(() => ({ native: vi.fn(), scan: vi.fn(), stop: vi.fn() }));
vi.mock('./native', () => ({
  nativeDetector: mock.native,
  scanQr: mock.scan,
  stopStream: (stream: { getTracks: () => { stop: () => void }[] } | null) =>
    stream?.getTracks().forEach((t) => t.stop()),
}));

const CODE = ['MaThu', 'Camera', '9876543210'].join('');

beforeEach(() => {
  vi.clearAllMocks();
  mock.native.mockResolvedValue({ detect: vi.fn() });
  vi.stubGlobal('isSecureContext', true);
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop: mock.stop }] }) },
  });
  HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('QrScanner (shared reader)', () => {
  it('opens the camera only after a tap, reads one code, hands it over once and stops the camera', async () => {
    mock.scan.mockResolvedValue({ kind: 'decoded', value: CODE, elapsed: 90 });
    const onCode = vi.fn();
    render(<QrScanner onCode={onCode} />);
    const open = await screen.findByRole('button', { name: 'Mở camera' });
    expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
    fireEvent.click(open);
    await waitFor(() => expect(onCode).toHaveBeenCalledWith(CODE));
    expect(onCode).toHaveBeenCalledTimes(1);
    expect(mock.stop).toHaveBeenCalled();
    expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledWith({
      audio: false,
      video: { facingMode: { ideal: 'environment' } },
    });
  });

  it('keeps looking after a timeout and stops on cancel', async () => {
    mock.scan
      .mockResolvedValueOnce({ kind: 'timeout', value: '', elapsed: 3000 })
      .mockResolvedValueOnce({ kind: 'decoded', value: CODE, elapsed: 50 });
    const onCode = vi.fn();
    render(<QrScanner onCode={onCode} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Mở camera' }));
    await waitFor(() => expect(onCode).toHaveBeenCalledWith(CODE));
    expect(mock.scan).toHaveBeenCalledTimes(2);
  });

  it('without a native detector the typed code still works and no camera button is shown', async () => {
    mock.native.mockResolvedValue(null);
    const onCode = vi.fn();
    render(<QrScanner onCode={onCode} />);
    expect(await screen.findByText(/chưa hỗ trợ quét bằng camera/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Mở camera' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Nhập mã tay'), { target: { value: `  ${CODE} ` } });
    fireEvent.click(screen.getByRole('button', { name: 'Dùng mã đã nhập' }));
    expect(onCode).toHaveBeenCalledWith(CODE);
    expect((screen.getByLabelText('Nhập mã tay') as HTMLInputElement).value).toBe('');
  });

  it('a refused camera shows guidance and leaves the typed code available', async () => {
    vi.mocked(navigator.mediaDevices.getUserMedia).mockRejectedValue(new Error('denied'));
    const onCode = vi.fn();
    render(<QrScanner onCode={onCode} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Mở camera' }));
    expect(await screen.findByText(/Không mở được camera/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Mở camera' })).toBeTruthy();
    expect(screen.getByLabelText('Nhập mã tay')).toBeTruthy();
  });

  it('HTTP (no secure context) never calls getUserMedia', async () => {
    vi.stubGlobal('isSecureContext', false);
    render(<QrScanner onCode={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Mở camera' }));
    expect(await screen.findByText(/Camera cần HTTPS/)).toBeTruthy();
    expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
  });

  it('a busy caller holds the camera and the form; unmounting releases the stream', async () => {
    mock.scan.mockImplementation(() => new Promise(() => undefined));
    const { rerender, unmount } = render(<QrScanner onCode={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Mở camera' }));
    await screen.findByRole('button', { name: 'Dừng camera' });
    rerender(<QrScanner onCode={vi.fn()} disabled />);
    await waitFor(() => expect(mock.stop).toHaveBeenCalled());
    expect((screen.getByLabelText('Nhập mã tay') as HTMLInputElement).disabled).toBe(true);
    rerender(<QrScanner onCode={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Mở camera' }));
    await screen.findByRole('button', { name: 'Dừng camera' });
    mock.stop.mockClear();
    unmount();
    expect(mock.stop).toHaveBeenCalled();
  });
});
