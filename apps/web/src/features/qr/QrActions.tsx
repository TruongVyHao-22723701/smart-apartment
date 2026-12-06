import { useState } from 'react';
import { Button } from '../../ui';
import { encodeQr } from './qrcode';

const QUIET_ZONE = 4;
const CELL = 12;

/** The same black-on-white drawing as QrImage, as a PNG made in the browser; nothing is sent anywhere (BR-741). */
function qrPng(value: string): Promise<Blob> {
  const matrix = encodeQr(value, 'M');
  const side = (matrix.length + QUIET_ZONE * 2) * CELL;
  const canvas = document.createElement('canvas');
  canvas.width = side;
  canvas.height = side;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.reject(new Error('canvas'));
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, side, side);
  ctx.fillStyle = '#000000';
  matrix.forEach((row, y) =>
    row.forEach((dark, x) => {
      if (dark) ctx.fillRect((x + QUIET_ZONE) * CELL, (y + QUIET_ZONE) * CELL, CELL, CELL);
    }),
  );
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('png'))), 'image/png'),
  );
}

const canShareFiles = () =>
  typeof navigator.share === 'function' &&
  typeof navigator.canShare === 'function' &&
  navigator.canShare({ files: [new File([], 'qr.png', { type: 'image/png' })] });

/** Save or share the QR picture; the code cannot be fetched again, so this is the way to keep it. */
export function QrActions({ value, filename }: { value: string; filename: string }) {
  const [note, setNote] = useState('');

  const download = async () => {
    setNote('');
    try {
      const url = URL.createObjectURL(await qrPng(value));
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.click();
      // Safari/iOS needs the URL alive until the download starts.
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNote('Đã tải ảnh QR.');
    } catch {
      setNote('Không tạo được ảnh. Hãy chụp màn hình mã QR.');
    }
  };

  const share = async () => {
    setNote('');
    try {
      const file = new File([await qrPng(value)], filename, { type: 'image/png' });
      await navigator.share({ files: [file], title: 'Mã QR ra vào' });
    } catch (error) {
      // Closing the share sheet is not a failure.
      if ((error as Error).name !== 'AbortError') {
        setNote('Không chia sẻ được. Hãy tải ảnh QR rồi gửi cho khách.');
      }
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => void download()}>Tải ảnh QR (PNG)</Button>
        {canShareFiles() && (
          <Button variant="secondary" onClick={() => void share()}>
            Chia sẻ
          </Button>
        )}
      </div>
      {note && (
        <p role="status" className="text-muted">
          {note}
        </p>
      )}
    </div>
  );
}
