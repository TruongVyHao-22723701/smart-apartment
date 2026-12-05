import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Button, DataRegion, DataTable, SelectField, StatusBadge, TextField } from '../../ui';
import { useSession } from '../auth/session';
import { nativeDetector, scanQr, stopStream, type QrDetector } from '../qr-scan/native';
import { OUTCOMES, resultsCsv, summary, type Profile, type Result } from './results';

/** Direct test URL only. This tool has no business API or gate admission operation. */
export function QrPocPage() {
  const { user } = useSession();
  const allowed =
    import.meta.env.DEV ||
    user?.roles.some((r) => r.role_code === 'SYSADMIN' && r.scope === 'global');
  if (!allowed)
    return (
      <main className="p-6">
        <h1 className="text-4xl">Trang thử chỉ dành cho dev / Quản trị hệ thống</h1>
        <Link
          to="/"
          className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
        >
          Về trang chủ
        </Link>
      </main>
    );
  return <QrExperiment key={user?.id ?? 'dev'} />;
}

export function QrExperiment() {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const epoch = useRef(0);
  const scan = useRef<AbortController | null>(null);
  const detector = useRef<QrDetector | null>(null);
  const alive = useRef(true);
  const [support, setSupport] = useState<'checking' | 'ready' | 'missing' | 'error'>('checking');
  const [camera, setCamera] = useState<'off' | 'starting' | 'on'>('off');
  const [scanning, setScanning] = useState(false);
  const [message, setMessage] = useState('');
  const [rows, setRows] = useState<Result[]>([]);
  const [profile, setProfile] = useState<Omit<Profile, 'mode'>>({
    device: '',
    os: '',
    browser: '',
  });
  const [caseId, setCaseId] = useState('');
  const [expected, setExpected] = useState('');
  const [condition, setCondition] = useState('Giấy / đủ sáng');
  const [manual, setManual] = useState('');
  const secure = window.isSecureContext;
  const mode =
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone
      ? 'standalone'
      : 'browser';
  function stop() {
    epoch.current++;
    scan.current?.abort();
    stopStream(stream.current);
    stream.current = null;
    if (video.current) video.current.srcObject = null;
    setCamera('off');
  }
  useEffect(() => {
    alive.current = true;
    let active = true;
    nativeDetector()
      .then((value) => {
        if (active) {
          detector.current = value;
          setSupport(value ? 'ready' : 'missing');
        }
      })
      .catch(() => {
        if (active) setSupport('error');
      });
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
      scan.current?.abort();
      stopStream(stream.current);
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('pagehide', stop);
    };
  }, []);
  async function start() {
    if (camera !== 'off') return;
    if (!secure || !navigator.mediaDevices?.getUserMedia) {
      setMessage('Camera cần HTTPS và quyền camera trên trình duyệt.');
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
      if (id === epoch.current) setCamera('on');
    } catch {
      if (id === epoch.current) {
        stop();
        setMessage('Không mở được camera. Kiểm tra quyền hoặc thiết bị; nhập tay vẫn dùng được.');
      }
    }
  }
  function row(
    branch: Result['branch'],
    value: string,
    elapsed: number | null,
    outcome: Result['outcome'],
  ): Result {
    return {
      ...profile,
      mode,
      case_id: caseId.trim(),
      condition,
      branch,
      expected,
      value,
      elapsed_ms: elapsed,
      outcome,
      secure,
      user_agent: navigator.userAgent,
      native_support: support,
    };
  }
  async function capture(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (scanning || !detector.current || !video.current || camera !== 'on' || rows.length >= 500)
      return;
    if (
      !profile.device.trim() ||
      !profile.os.trim() ||
      !profile.browser.trim() ||
      !caseId.trim() ||
      !expected.trim()
    ) {
      setMessage('Điền thiết bị, OS, trình duyệt, mã ca và nội dung mong đợi trước.');
      return;
    }
    if (video.current.readyState < 2 || video.current.videoWidth === 0) {
      setMessage('Camera chưa có hình. Chờ hình xem trước rồi thử lại.');
      return;
    }
    // Snapshot the case before awaiting detection; edits cannot change the recorded comparison.
    const snapshot = row('native', '', null, 'error');
    const controller = new AbortController();
    scan.current = controller;
    setScanning(true);
    setMessage('');
    const result = await scanQr(detector.current, video.current, controller.signal);
    if (!alive.current || scan.current !== controller) return;
    const next: Result = {
      ...snapshot,
      value: result.value,
      elapsed_ms: result.elapsed,
      outcome:
        result.kind === 'decoded'
          ? result.value === snapshot.expected
            ? 'match'
            : 'mismatch'
          : result.kind,
    };
    setRows((old) => [...old, next]);
    setMessage(OUTCOMES[next.outcome]);
    setScanning(false);
    scan.current = null;
  }
  function recordManual(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (scanning || rows.length >= 500) return;
    if (
      !profile.device.trim() ||
      !profile.os.trim() ||
      !profile.browser.trim() ||
      !caseId.trim() ||
      !expected
    ) {
      setMessage('Điền thiết bị, OS, trình duyệt, mã ca và nội dung mong đợi trước.');
      return;
    }
    const value = manual;
    setRows((old) => [
      ...old,
      row('manual', value, null, value === expected ? 'match' : 'mismatch'),
    ]);
    setMessage('Đã ghi nhập tay — không tính vào tỷ lệ camera.');
  }
  function download() {
    const url = URL.createObjectURL(
      new Blob([resultsCsv(rows)], { type: 'text/csv;charset=utf-8' }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = 'poc-06-qr.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
  const busy = scanning;
  return (
    <main className="mx-auto max-w-5xl space-y-6 p-6 text-ink">
      <Link
        className="kicker inline-flex min-h-12 items-center underline-offset-4 hover:underline"
        to="/"
      >
        Về trang chủ
      </Link>
      <h1 className="text-4xl">Thử giải mã QR · PoC-6</h1>
      <p>
        Chỉ dùng mã tổng hợp. Ảnh và kết quả nằm trong bộ nhớ trang; tải lại sẽ mất. Trang này không
        xác nhận QR vào cổng.
      </p>
      <p>
        HTTPS: {secure ? 'Có' : 'Không'} · Chế độ: {mode} · Bộ giải mã:{' '}
        <StatusBadge tone={support === 'ready' ? 'success' : 'warning'}>
          {
            {
              checking: 'Đang kiểm tra',
              ready: 'BarcodeDetector / QR',
              missing: 'Không có hỗ trợ QR native',
              error: 'Lỗi kiểm tra hỗ trợ',
            }[support]
          }
        </StatusBadge>
      </p>
      {(support === 'missing' || support === 'error') && (
        <p>
          Ghi lại thiết bị/OS/trình duyệt và trạng thái này. Nhập tay vẫn dùng được. Nhánh WASM chưa
          cài; cần kết quả trên iPhone thử theo D-101 trước khi bật dự phòng.
        </p>
      )}
      <p role="status" aria-live="polite">
        {message}
      </p>
      <form id="qr-case" onSubmit={capture} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-3">
          {(['device', 'os', 'browser'] as const).map((key) => (
            <TextField
              key={key}
              label={
                { device: 'Thiết bị', os: 'Phiên bản OS', browser: 'Trình duyệt / phiên bản' }[key]
              }
              required
              maxLength={120}
              value={profile[key]}
              disabled={busy}
              onChange={(e) => setProfile((old) => ({ ...old, [key]: e.target.value }))}
            />
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Mã ca (P01…P20)"
            required
            maxLength={40}
            value={caseId}
            disabled={busy}
            onChange={(e) => setCaseId(e.target.value)}
          />
          <SelectField
            label="Điều kiện"
            value={condition}
            disabled={busy}
            onChange={(e) => setCondition(e.target.value)}
          >
            {[
              'Giấy / đủ sáng',
              'Màn hình / đủ sáng',
              'Giấy / ánh sáng yếu',
              'Màn hình / ánh sáng yếu',
            ].map((value) => (
              <option key={value}>{value}</option>
            ))}
          </SelectField>
        </div>
        <TextField
          label="Nội dung QR mong đợi"
          required
          maxLength={4096}
          value={expected}
          disabled={busy}
          onChange={(e) => setExpected(e.target.value)}
          autoComplete="off"
        />
        <video
          ref={video}
          aria-label="Xem trước camera"
          muted
          playsInline
          className="aspect-video w-full max-w-xl rounded-control bg-sidebar object-contain"
        />
        <div className="flex flex-wrap gap-3">
          <Button variant="secondary" onClick={start} disabled={camera !== 'off' || busy}>
            {camera === 'starting' ? 'Đang xin quyền camera…' : 'Mở camera sau'}
          </Button>
          <Button variant="secondary" onClick={stop} disabled={camera === 'off' && !scanning}>
            Dừng camera
          </Button>
          <Button
            type="submit"
            disabled={camera !== 'on' || support !== 'ready' || busy || rows.length >= 500}
          >
            {busy ? 'Đang đọc…' : 'Đọc QR (tối đa 3 giây)'}
          </Button>
        </div>
        <p>
          Chờ hình xem trước rồi đưa mã vào khung. Thời gian đo từ nút Đọc QR, không gồm xin
          quyền/mở camera. Giữ ca riêng cho mỗi mã vật lý; mọi lần thử đều xuất trong CSV.
        </p>
      </form>
      <section aria-labelledby="manual-title" className="space-y-4 border-t border-line pt-6">
        <h2 id="manual-title" className="text-3xl">
          Nhập mã tay
        </h2>
        <form onSubmit={recordManual} className="space-y-4">
          <TextField
            label="Mã nhập tay"
            value={manual}
            onChange={(e) => setManual(e.target.value)}
            required
            maxLength={4096}
            disabled={busy}
          />
          <Button type="submit" variant="secondary" disabled={busy || rows.length >= 500}>
            Ghi nhập tay
          </Button>
        </form>
      </section>
      <section aria-labelledby="results-title" className="space-y-4 border-t border-line pt-6">
        <h2 id="results-title" className="text-3xl">
          Kết quả ({rows.length}/500)
        </h2>
        {summary(rows).map((s) => (
          <p key={s.label}>
            {s.label}: {s.correct}/{s.total} ca đọc đúng trong 3 giây (lần thử đầu, không tính nhập
            tay).
          </p>
        ))}
        <DataRegion
          state={
            rows.length
              ? { kind: 'ready' }
              : {
                  kind: 'empty',
                  message: 'Chưa có lần thử nào. Chưa có kết luận PoC trên thiết bị thật.',
                }
          }
        >
          <DataTable
            caption="Kết quả từng lần thử"
            rows={rows.map((r, index) => ({ ...r, index }))}
            rowKey={(r) => String(r.index)}
            columns={[
              {
                key: 'case',
                header: 'Ca / điều kiện',
                render: (r) => (
                  <>
                    {r.case_id}
                    <br />
                    {r.condition}
                  </>
                ),
              },
              {
                key: 'device',
                header: 'Thiết bị / chế độ',
                render: (r) => (
                  <>
                    {r.device}
                    <br />
                    {r.mode}
                  </>
                ),
              },
              {
                key: 'branch',
                header: 'Nhánh',
                render: (r) => (r.branch === 'manual' ? 'Nhập tay' : 'Native'),
              },
              {
                key: 'time',
                header: 'Thời gian',
                render: (r) => (r.elapsed_ms === null ? 'Không đo' : `${r.elapsed_ms} ms`),
              },
              { key: 'outcome', header: 'Kết quả', render: (r) => OUTCOMES[r.outcome] },
            ]}
          />
        </DataRegion>
        <div className="flex flex-wrap gap-3">
          <Button variant="secondary" disabled={!rows.length || busy} onClick={download}>
            Xuất CSV
          </Button>
          <Button
            variant="secondary"
            disabled={!rows.length || busy}
            onClick={() => {
              setRows([]);
              setMessage('Đã xóa bảng trong bộ nhớ trang.');
            }}
          >
            Xóa bảng thử
          </Button>
        </div>
        <p>
          Mục tiêu D-101 Q10: ít nhất 20 mã mỗi thiết bị (iPhone và Android), ít nhất 19/20 đọc đúng
          trong 3 giây, chạy PWA qua HTTPS. Bảng này không tự nghiệm thu thay người dùng.
        </p>
      </section>
    </main>
  );
}
