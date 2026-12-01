import { afterEach, describe, expect, it, vi } from 'vitest';
import { nativeDetector, scanQr, stopStream } from '../qr-scan/native';
import { resultsCsv, summary, type Result } from './results';
afterEach(() => {
  vi.unstubAllGlobals();
});
const video = { readyState: 2, videoWidth: 640 } as HTMLVideoElement;
describe('QR native adapter', () => {
  it('feature-detects the API and supported QR format, without assuming the browser name', async () => {
    vi.stubGlobal('BarcodeDetector', undefined);
    expect(await nativeDetector()).toBeNull();
    const formats = vi.fn().mockResolvedValue(['ean_13']);
    const constructor = vi.fn();
    class Detector {
      static getSupportedFormats = formats;
      constructor(options: unknown) {
        constructor(options);
      }
      detect = vi.fn();
    }
    vi.stubGlobal('BarcodeDetector', Detector);
    expect(await nativeDetector()).toBeNull();
    expect(constructor).not.toHaveBeenCalled();
    formats.mockResolvedValue(['qr_code']);
    expect(await nativeDetector()).toBeInstanceOf(Detector);
    expect(constructor).toHaveBeenCalledWith({ formats: ['qr_code'] });
  });
  it('returns raw QR content and elapsed time, leaving comparison to the test case', async () => {
    const result = await scanQr(
      { detect: async () => [{ rawValue: 'POC-06-P01', format: 'qr_code' }] },
      video,
      new AbortController().signal,
    );
    expect(result).toMatchObject({ kind: 'decoded', value: 'POC-06-P01' });
    expect(result.elapsed).toBeGreaterThanOrEqual(0);
  });
  it('bounds a detector that never settles and ignores late results', async () => {
    const result = await scanQr(
      { detect: () => new Promise(() => {}) },
      video,
      new AbortController().signal,
      20,
    );
    expect(result.kind).toBe('timeout');
    expect(result.value).toBe('');
  });
  it('cancels an in-flight detector without recording it as a decoded code', async () => {
    const controller = new AbortController();
    const pending = scanQr({ detect: () => new Promise(() => {}) }, video, controller.signal);
    controller.abort();
    expect((await pending).kind).toBe('cancelled');
  });
  it('does not call detect until the video has a frame; native errors become a failed attempt', async () => {
    const detect = vi.fn();
    await scanQr(
      { detect },
      { readyState: 0, videoWidth: 0 } as HTMLVideoElement,
      new AbortController().signal,
      10,
    );
    expect(detect).not.toHaveBeenCalled();
    expect(
      (
        await scanQr(
          {
            detect: async () => {
              throw Error('native unavailable');
            },
          },
          video,
          new AbortController().signal,
        )
      ).kind,
    ).toBe('error');
  });
  it('stops every media track', () => {
    const stop = vi.fn();
    stopStream({ getTracks: () => [{ stop }, { stop }] } as unknown as MediaStream);
    expect(stop).toHaveBeenCalledTimes(2);
    stopStream(null);
  });
});
const row = (extra: Partial<Result> = {}): Result => ({
  device: 'Điện thoại thử',
  os: 'OS thử',
  browser: 'Trình duyệt thử',
  mode: 'standalone',
  case_id: 'P01',
  condition: 'Giấy / đủ sáng',
  branch: 'native',
  expected: 'POC-06-P01',
  value: 'POC-06-P01',
  elapsed_ms: 100,
  outcome: 'match',
  secure: true,
  user_agent: 'Test',
  native_support: 'ready',
  ...extra,
});
describe('PoC evidence table', () => {
  it('manual results and retries never inflate first-attempt camera success; device/mode stay separate', () => {
    const result = summary([
      row({ outcome: 'mismatch' }),
      row(),
      row({ branch: 'manual', case_id: 'P02' }),
      row({ case_id: 'P03', elapsed_ms: 3001 }),
      row({ device: 'Khác' }),
      row({ mode: 'browser' }),
    ]);
    expect(result.map((s) => [s.correct, s.total])).toEqual([
      [0, 2],
      [1, 1],
      [1, 1],
    ]);
  });
  it('escapes commas/newlines/quotes and spreadsheet formulas in exported synthetic values', () => {
    const csv = resultsCsv([row({ device: '  =cmd', expected: 'a,"b"\nc', value: '@demo' })]);
    expect(csv).toContain('"\'  =cmd"');
    expect(csv).toContain('"a,""b""\nc"');
    expect(csv).toContain('"\'@demo"');
    expect(csv.startsWith('\uFEFF')).toBe(true);
  });
});
