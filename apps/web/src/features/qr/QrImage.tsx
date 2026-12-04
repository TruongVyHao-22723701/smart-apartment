import { useMemo } from 'react';
import { type QrLevel, encodeQr } from './qrcode';

const QUIET_ZONE = 4;

/**
 * Draws `value` as a QR code in inline SVG: black on white with the 4-module quiet zone the scanners need, so it
 * stays readable in dark mode. The code is encoded in the browser and never sent anywhere (BR-741).
 */
export function QrImage({
  value,
  label,
  size = 240,
  level = 'M',
}: {
  value: string;
  label: string;
  size?: number;
  /** 'L' for long content such as a VietQR transfer string (PAY-01). */
  level?: QrLevel;
}) {
  const matrix = useMemo(() => encodeQr(value, level), [value, level]);
  const total = matrix.length + QUIET_ZONE * 2;
  const path = useMemo(() => {
    const parts: string[] = [];
    matrix.forEach((row, y) => {
      let x = 0;
      while (x < row.length) {
        if (!row[x]) {
          x += 1;
          continue;
        }
        let run = 1;
        while (x + run < row.length && row[x + run]) run += 1;
        parts.push(`M${x + QUIET_ZONE} ${y + QUIET_ZONE}h${run}v1h${-run}z`);
        x += run;
      }
    });
    return parts.join('');
  }, [matrix]);
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${total} ${total}`}
      width={size}
      height={size}
      shapeRendering="crispEdges"
      className="max-w-full rounded-control border border-slate-300 bg-white"
    >
      <rect width={total} height={total} fill="#ffffff" />
      <path d={path} fill="#000000" />
    </svg>
  );
}
