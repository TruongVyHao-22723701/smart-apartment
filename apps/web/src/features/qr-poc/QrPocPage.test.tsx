import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QrExperiment } from './QrPocPage';
const mock = vi.hoisted(() => ({ native: vi.fn(), scan: vi.fn(), stop: vi.fn() }));
vi.mock('../qr-scan/native', () => ({
  nativeDetector: mock.native,
  scanQr: mock.scan,
  stopStream: (stream: { getTracks: () => { stop: () => void }[] } | null) =>
    stream?.getTracks().forEach((t) => t.stop()),
}));
const fill = () => {
  for (const [label, value] of [
    ['Thiết bị', 'iPhone thử'],
    ['Phiên bản OS', 'OS thử'],
    ['Trình duyệt / phiên bản', 'Safari thử'],
    ['Mã ca (P01…P20)', 'P01'],
    ['Nội dung QR mong đợi', 'POC-06-P01'],
  ])
    fireEvent.change(screen.getByLabelText(label!), { target: { value } });
};
beforeEach(() => {
  vi.clearAllMocks();
  mock.native.mockResolvedValue(null);
  mock.scan.mockResolvedValue({ kind: 'decoded', value: 'POC-06-P01', elapsed: 120 });
  vi.stubGlobal('isSecureContext', true);
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop: mock.stop }] }) },
  });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, 'readyState', 'get').mockReturnValue(2);
  vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(640);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
const show = () =>
  render(
    <MemoryRouter>
      <QrExperiment />
    </MemoryRouter>,
  );
describe('QR PoC local harness', () => {
  it('always allows manual input when BarcodeDetector is missing, but does not count it as a camera pass', async () => {
    show();
    await screen.findByText('Không có hỗ trợ QR native');
    fill();
    fireEvent.change(screen.getByLabelText('Mã nhập tay'), { target: { value: 'POC-06-P01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ghi nhập tay' }));
    expect(screen.getByRole('cell', { name: 'Nhập tay' })).toBeTruthy();
    expect(screen.queryByText(/ca đọc đúng trong 3 giây/)).toBeNull();
    expect(mock.scan).not.toHaveBeenCalled();
  });
  it('starts the rear camera only on request, records the scan, and stops tracks when hidden', async () => {
    mock.native.mockResolvedValue({ detect: vi.fn() });
    show();
    await screen.findByText('BarcodeDetector / QR');
    expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
    fill();
    fireEvent.click(screen.getByRole('button', { name: 'Mở camera sau' }));
    await waitFor(() =>
      expect(
        (screen.getByRole('button', { name: 'Đọc QR (tối đa 3 giây)' }) as HTMLButtonElement)
          .disabled,
      ).toBe(false),
    );
    expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledWith({
      audio: false,
      video: { facingMode: { ideal: 'environment' } },
    });
    fireEvent.submit(document.getElementById('qr-case')!);
    await screen.findByRole('cell', { name: '120 ms' });
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    fireEvent(document, new Event('visibilitychange'));
    expect(mock.stop).toHaveBeenCalled();
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
  });
  it('stops a delayed camera permission result after unmount', async () => {
    let resolve!: (value: MediaStream) => void;
    vi.mocked(navigator.mediaDevices.getUserMedia).mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    const view = show();
    fireEvent.click(screen.getByRole('button', { name: 'Mở camera sau' }));
    view.unmount();
    resolve({ getTracks: () => [{ stop: mock.stop }] } as unknown as MediaStream);
    await waitFor(() => expect(mock.stop).toHaveBeenCalledOnce());
  });
  it('camera refusal keeps the manual fallback usable without retrying automatically', async () => {
    vi.mocked(navigator.mediaDevices.getUserMedia).mockRejectedValue(new Error('denied'));
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Mở camera sau' }));
    await screen.findByText(/Không mở được camera/);
    expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledOnce();
    expect(
      (screen.getByRole('button', { name: 'Ghi nhập tay' }) as HTMLButtonElement).disabled,
    ).toBe(false);
  });
});
