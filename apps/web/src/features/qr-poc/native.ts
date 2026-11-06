/** Only native QR detection. No CDN, library import, network request or image upload. */
export interface QrDetector {
  detect(source: HTMLVideoElement): Promise<{ rawValue: string; format: string }[]>;
}
interface DetectorConstructor {
  new (options: { formats: string[] }): QrDetector;
  getSupportedFormats(): Promise<string[]>;
}
export async function nativeDetector(): Promise<QrDetector | null> {
  const Constructor = (globalThis as typeof globalThis & { BarcodeDetector?: DetectorConstructor })
    .BarcodeDetector;
  if (!Constructor || !(await Constructor.getSupportedFormats()).includes('qr_code')) return null;
  return new Constructor({ formats: ['qr_code'] });
}

export type Scan =
  | { kind: 'decoded'; value: string; elapsed: number }
  | { kind: 'timeout' | 'cancelled' | 'error'; value: ''; elapsed: number };
export async function scanQr(
  detector: QrDetector,
  video: HTMLVideoElement,
  signal: AbortSignal,
  budget = 3000,
): Promise<Scan> {
  const start = performance.now();
  const elapsed = () => Math.round(performance.now() - start);
  const abort = Symbol('abort');
  const timeout = Symbol('timeout');
  const remaining = () => budget - (performance.now() - start);
  try {
    while (!signal.aborted && remaining() > 0) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      let cancel = () => {};
      try {
        const result = await Promise.race([
          // The video must have an actual frame; do not count the permission prompt as scan time.
          video.readyState >= 2 && video.videoWidth > 0
            ? detector.detect(video)
            : Promise.resolve([]),
          new Promise<typeof timeout>((resolve) => {
            timer = setTimeout(() => resolve(timeout), Math.max(1, remaining()));
          }),
          new Promise<typeof abort>((resolve) => {
            cancel = () => resolve(abort);
            signal.addEventListener('abort', cancel, { once: true });
          }),
        ]);
        if (result === abort || signal.aborted)
          return { kind: 'cancelled', value: '', elapsed: elapsed() };
        if (result === timeout || remaining() < 0)
          return { kind: 'timeout', value: '', elapsed: elapsed() };
        const qr = result.find(
          (row) =>
            row.format === 'qr_code' &&
            typeof row.rawValue === 'string' &&
            row.rawValue.length > 0 &&
            row.rawValue.length <= 4096,
        );
        if (qr) return { kind: 'decoded', value: qr.rawValue, elapsed: elapsed() };
      } finally {
        clearTimeout(timer);
        signal.removeEventListener('abort', cancel);
      }
      await new Promise((resolve) => setTimeout(resolve, Math.min(100, Math.max(0, remaining()))));
    }
    return { kind: signal.aborted ? 'cancelled' : 'timeout', value: '', elapsed: elapsed() };
  } catch {
    return { kind: signal.aborted ? 'cancelled' : 'error', value: '', elapsed: elapsed() };
  }
}

export function stopStream(stream: MediaStream | null) {
  stream?.getTracks().forEach((track) => track.stop());
}
