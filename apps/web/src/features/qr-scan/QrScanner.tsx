import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Button, TextField } from '../../ui';
import { nativeDetector, scanQr, stopStream, type QrDetector } from './native';

/**
 * Shared QR reader (T08-S14-3; reused by S15-1). Decoding runs on the device with the browser's `BarcodeDetector`
 * only: no library, no CDN, no frame or code leaves the page (D-022). `zxing-wasm` 3.1.5 stays unadded until PoC-6
 * shows that the test iPhone lacks the native detector (D-101, docs/poc/poc-06-qr-v0.1.md); typing the code by hand
 * is always available (FR-QR-03), so a missing detector or a refused camera never blocks the guard.
 *
 * The camera opens only after a tap, stops after one code, when the page is hidden or left, and when the
 * component unmounts. A decoded or typed code goes to `onCode` once; this component keeps no copy of it.
 */
export interface QrScannerProps {
  /** Receives a decoded or typed code. */
  onCode: (value: string) => void;
  /** True while the caller is busy with the previous code (camera and form are held). */
  disabled?: boolean;
  /** Label of the typed-code field. */
  manualLabel?: string;
  /** Hint shown above the preview. */
  hint?: string;
}

type Support = 'checking' | 'ready' | 'missing' | 'error';
type Camera = 'off' | 'starting' | 'on';

export function QrScanner({
  onCode,
  disabled = false,
  manualLabel = 'Nhập mã tay',
  hint = 'Đưa mã vào khung',
}: QrScannerProps) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const detector = useRef<QrDetector | null>(null);
  const epoch = useRef(0);
  const control = useRef<AbortController | null>(null);
  const alive = useRef(true);
  const onCodeRef = useRef(onCode);
  onCodeRef.current = onCode;
  const [support, setSupport] = useState<Support>('checking');
  const [camera, setCamera] = useState<Camera>('off');
  const [message, setMessage] = useState('');
  const [manual, setManual] = useState('');

  const stop = useCallback(() => {
    epoch.current++;
    control.current?.abort();
    control.current = null;
    stopStream(stream.current);
    stream.current = null;
    if (video.current) video.current.srcObject = null;
    if (alive.current) setCamera('off');
  }, []);

  useEffect(() => {
    alive.current = true;
    let active = true;
    nativeDetector()
      .then((value) => {
        if (!active) return;
        detector.current = value;
        setSupport(value ? 'ready' : 'missing');
      })
      .catch(() => active && setSupport('error'));
    const hidden = () => {
      if (document.visibilityState === 'hidden') {
        stop();
        setMessage('Đã dừng camera khi trang bị ẩn.');
      }
    };
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', stop);
    return () => {
      active = false;
      alive.current = false;
      epoch.current++;
      control.current?.abort();
      stopStream(stream.current);
      stream.current = null;
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('pagehide', stop);
    };
  }, [stop]);

  // A caller that becomes busy (a result is on screen) must not keep a camera running behind it.
  useEffect(() => {
    if (disabled) stop();
  }, [disabled, stop]);

  async function loop(id: number) {
    const source = detector.current;
    const el = video.current;
    if (!source || !el) return;
    while (alive.current && id === epoch.current) {
      const controller = new AbortController();
      control.current = controller;
      const result = await scanQr(source, el, controller.signal, 3000);
      if (!alive.current || id !== epoch.current) return;
      if (result.kind === 'decoded') {
        stop();
        onCodeRef.current(result.value);
        return;
      }
      if (result.kind === 'cancelled') return;
      if (result.kind === 'error') {
        stop();
        setMessage('Không đọc được từ camera. Thử lại hoặc nhập mã tay.');
        return;
      }
      // 'timeout': nothing in the frame yet, keep looking.
    }
  }

  async function start() {
    if (camera !== 'off' || disabled) return;
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setMessage('Camera cần HTTPS và quyền camera trên trình duyệt. Có thể nhập mã tay.');
      return;
    }
    const id = ++epoch.current;
    setCamera('starting');
    setMessage('');
    try {
      const source = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' } },
      });
      if (id !== epoch.current) {
        stopStream(source);
        return;
      }
      stream.current = source;
      if (video.current) {
        video.current.srcObject = source;
        await video.current.play();
      }
      if (id !== epoch.current) return;
      setCamera('on');
      void loop(id);
    } catch {
      if (id === epoch.current) {
        stop();
        setMessage(
          'Không mở được camera. Bật quyền camera trong cài đặt trình duyệt hoặc nhập mã tay.',
        );
      }
    }
  }

  function submitManual(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const value = manual.trim();
    if (!value || disabled) return;
    setManual('');
    onCodeRef.current(value);
  }

  const cameraUsable = support === 'ready';
  return (
    <section aria-label="Quét mã QR" className="space-y-4">
      <div className="space-y-2">
        <div className="relative aspect-square max-h-80 w-full overflow-hidden rounded-control border border-slate-400 bg-slate-900">
          <video ref={video} muted playsInline className="h-full w-full object-cover" />
          {camera !== 'on' && (
            <p className="absolute inset-0 flex items-center justify-center p-4 text-center text-white">
              {camera === 'starting' ? 'Đang mở camera…' : 'Camera đang tắt'}
            </p>
          )}
        </div>
        {camera === 'on' && <p className="text-muted">{hint}</p>}
        {support === 'checking' && <p className="text-muted">Đang kiểm tra hỗ trợ camera…</p>}
        {(support === 'missing' || support === 'error') && (
          <p role="status" className="font-medium">
            Trình duyệt này chưa hỗ trợ quét bằng camera. Nhập mã tay bên dưới.
          </p>
        )}
        <p role="status" aria-live="polite" className="min-h-6 text-muted">
          {message}
        </p>
        {cameraUsable &&
          (camera === 'off' ? (
            <Button className="w-full" disabled={disabled} onClick={() => void start()}>
              Mở camera
            </Button>
          ) : (
            <Button variant="secondary" className="w-full" onClick={stop}>
              Dừng camera
            </Button>
          ))}
      </div>
      <form noValidate className="space-y-3" onSubmit={submitManual}>
        <TextField
          label={manualLabel}
          value={manual}
          onChange={(e) => setManual(e.target.value)}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          maxLength={256}
          disabled={disabled}
        />
        <Button
          type="submit"
          variant="secondary"
          className="w-full"
          disabled={disabled || manual.trim() === ''}
        >
          Dùng mã đã nhập
        </Button>
      </form>
    </section>
  );
}
