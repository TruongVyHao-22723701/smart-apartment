// S19 (FR-OCR-01): finds the digit row of a meter photo and redraws it as clean black-on-white glyphs,
// which is what the OCR engine reads well. Pure code on pixel arrays: no DOM, no network.

/** RGBA pixels, as `ImageData` gives them. */
export interface Raster {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

export interface DigitStrip {
  /** One byte per pixel, 0 = ink, 255 = paper. */
  gray: Uint8ClampedArray;
  width: number;
  height: number;
  glyphs: number;
}

interface Glyph {
  pixels: Int32Array;
  cx: number;
  cy: number;
  w: number;
  h: number;
}

const GLYPH_HEIGHT = 48;
const GAP = 14;
const MARGIN = 24;
/** Local-contrast step a pixel needs to count as ink. */
const OFFSET = 22;

function toGray({ data, width, height }: Raster): Uint8Array {
  const raw = new Uint8Array(width * height);
  for (let i = 0; i < raw.length; i++) {
    raw[i] = (data[i * 4]! * 54 + data[i * 4 + 1]! * 183 + data[i * 4 + 2]! * 19) >> 8;
  }
  // 3x3 mean against sensor noise.
  const out = new Uint8Array(raw);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      let sum = 0;
      for (let dy = -width; dy <= width; dy += width) {
        sum += raw[i + dy - 1]! + raw[i + dy]! + raw[i + dy + 1]!;
      }
      out[i] = (sum / 9) | 0;
    }
  }
  return out;
}

/** Ink mask by comparing each pixel with the mean of its neighbourhood (integral image). */
function threshold(gray: Uint8Array, width: number, height: number, lightInk: boolean): Uint8Array {
  const stride = width + 1;
  const integral = new Float64Array(stride * (height + 1));
  for (let y = 0; y < height; y++) {
    let row = 0;
    for (let x = 0; x < width; x++) {
      row += gray[y * width + x]!;
      integral[(y + 1) * stride + x + 1] = integral[y * stride + x + 1]! + row;
    }
  }
  const r = Math.max(8, Math.round(Math.min(width, height) / 18));
  const mask = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const top = Math.max(0, y - r);
    const bottom = Math.min(height, y + r + 1);
    for (let x = 0; x < width; x++) {
      const left = Math.max(0, x - r);
      const right = Math.min(width, x + r + 1);
      const mean =
        (integral[bottom * stride + right]! -
          integral[top * stride + right]! -
          integral[bottom * stride + left]! +
          integral[top * stride + left]!) /
        ((bottom - top) * (right - left));
      const value = gray[y * width + x]!;
      mask[y * width + x] = (lightInk ? value > mean + OFFSET : value < mean - OFFSET) ? 1 : 0;
    }
  }
  return mask;
}

const isRed = (data: Uint8ClampedArray, i: number) =>
  data[i * 4]! - Math.max(data[i * 4 + 1]!, data[i * 4 + 2]!) > 55;

/** Connected shapes that could be a printed digit; red wheels (decimals) are left out. */
function glyphCandidates(image: Raster, mask: Uint8Array): Glyph[] {
  const { width, height, data } = image;
  const ref = Math.min(width, height);
  const seen = new Uint8Array(mask.length);
  const queue = new Int32Array(mask.length);
  const found: Glyph[] = [];
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || seen[start]) continue;
    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    seen[start] = 1;
    let minX = width;
    let maxX = 0;
    let minY = height;
    let maxY = 0;
    while (head < tail) {
      const i = queue[head++]!;
      const x = i % width;
      const y = (i / width) | 0;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const n = ny * width + nx;
          if (mask[n] && !seen[n]) {
            seen[n] = 1;
            queue[tail++] = n;
          }
        }
      }
    }
    const w = maxX - minX + 1;
    const h = maxY - minY + 1;
    if (h < ref * 0.035 || h > ref * 0.3 || w < h * 0.12 || w > h * 1.05) continue;
    if (minX === 0 || minY === 0 || maxX === width - 1 || maxY === height - 1) continue;
    const fill = tail / (w * h);
    if (fill < 0.15 || fill > 0.88) continue;
    const pad = Math.round(h * 0.12);
    let red = 0;
    let area = 0;
    for (let y = Math.max(0, minY - pad); y <= Math.min(height - 1, maxY + pad); y++) {
      for (let x = Math.max(0, minX - pad); x <= Math.min(width - 1, maxX + pad); x++) {
        area++;
        if (isRed(data, y * width + x)) red++;
      }
    }
    let ownRed = 0;
    for (let k = 0; k < tail; k++) if (isRed(data, queue[k]!)) ownRed++;
    if (red / area > 0.3 || ownRed / tail > 0.4) continue;
    found.push({
      pixels: queue.slice(0, tail),
      cx: (minX + maxX) / 2,
      cy: (minY + maxY) / 2,
      w,
      h,
    });
  }
  return found;
}

const median = (values: number[]) =>
  [...values].sort((a, b) => a - b)[values.length >> 1] as number;

interface Row {
  row: Glyph[];
  score: number;
}

/** The longest, tallest left-to-right run of similar shapes: the meter's digits beat the small print. */
function bestRow(glyphs: Glyph[]): Row {
  const sorted = [...glyphs].sort((a, b) => a.cx - b.cx);
  let best: Row = { row: [], score: 0 };
  for (let s = 0; s < sorted.length; s++) {
    const row = [sorted[s]!];
    for (let j = s + 1; j < sorted.length; j++) {
      const next = sorted[j]!;
      const first = row[0]!;
      const last = row[row.length - 1]!;
      const h = median(row.map((g) => g.h));
      const dx = next.cx - last.cx;
      if (dx > h * 2.1) break;
      if (dx < h * 0.45 || next.h < h * 0.8 || next.h > h * 1.25) continue;
      const slope = row.length > 1 ? (last.cy - first.cy) / (last.cx - first.cx) : 0;
      const off = Math.abs(next.cy - (last.cy + slope * dx));
      if (off > (row.length > 1 ? h * 0.22 : dx * 0.33)) continue;
      row.push(next);
    }
    const score = row.length * median(row.map((g) => g.h)) ** 2;
    if (row.length >= 3 && score > best.score) best = { row, score };
  }
  return best;
}

/** Redraws the row level, at one height, with even spacing on white. */
function redraw(row: Glyph[], width: number): DigitStrip {
  const n = row.length;
  const meanX = row.reduce((a, g) => a + g.cx, 0) / n;
  const meanY = row.reduce((a, g) => a + g.cy, 0) / n;
  const angle = Math.atan(
    row.reduce((a, g) => a + (g.cx - meanX) * (g.cy - meanY), 0) /
      row.reduce((a, g) => a + (g.cx - meanX) ** 2, 0),
  );
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const boxes = row.map((glyph) => {
    const set = new Set<number>();
    let minU = Infinity;
    let maxU = -Infinity;
    let minV = Infinity;
    let maxV = -Infinity;
    for (const i of glyph.pixels) {
      set.add(i);
      const x = i % width;
      const y = (i / width) | 0;
      const u = x * cos + y * sin;
      const v = y * cos - x * sin;
      minU = Math.min(minU, u);
      maxU = Math.max(maxU, u);
      minV = Math.min(minV, v);
      maxV = Math.max(maxV, v);
    }
    return { set, minU, minV, w: maxU - minU + 1, h: maxV - minV + 1 };
  });
  const scale = GLYPH_HEIGHT / median(boxes.map((b) => b.h));
  const widths = boxes.map((b) => Math.ceil(b.w * scale));
  const outW = MARGIN * 2 + widths.reduce((a, w) => a + w, 0) + GAP * (n - 1);
  const tall = Math.ceil(Math.max(...boxes.map((b) => b.h)) * scale);
  const outH = tall + MARGIN * 2;
  const gray = new Uint8ClampedArray(outW * outH).fill(255);
  let left = MARGIN;
  boxes.forEach((box, k) => {
    const top = MARGIN + Math.round((tall - box.h * scale) / 2);
    const ink = (x: number, y: number) => (box.set.has(y * width + x) ? 1 : 0);
    for (let py = 0; py < Math.ceil(box.h * scale); py++) {
      for (let px = 0; px < widths[k]!; px++) {
        const u = box.minU + px / scale;
        const v = box.minV + py / scale;
        const x = u * cos - v * sin;
        const y = u * sin + v * cos;
        const x0 = Math.floor(x);
        const y0 = Math.floor(y);
        const fx = x - x0;
        const fy = y - y0;
        const cover =
          ink(x0, y0) * (1 - fx) * (1 - fy) +
          ink(x0 + 1, y0) * fx * (1 - fy) +
          ink(x0, y0 + 1) * (1 - fx) * fy +
          ink(x0 + 1, y0 + 1) * fx * fy;
        gray[(top + py) * outW + left + px] = 255 * (1 - cover);
      }
    }
    left += widths[k]! + GAP;
  });
  return { gray, width: outW, height: outH, glyphs: n };
}

/**
 * A light wheel on a dark frame also looks like a row of shapes (the wheels, digits as holes). When the
 * other printing has a smaller row sitting inside those shapes, that inner row is the digits.
 */
function holds(outer: Glyph[], inner: Glyph[]): boolean {
  if (inner.length < 3) return false;
  const inside = inner.filter((g) =>
    outer.some(
      (o) => g.h < o.h * 0.85 && Math.abs(g.cx - o.cx) < o.w / 2 && Math.abs(g.cy - o.cy) < o.h / 2,
    ),
  );
  return inside.length >= Math.max(3, Math.ceil(inner.length * 0.6));
}

/** Both printings are tried: dark digits on a light wheel (water) and light digits on a dark one. */
export function extractDigitStrip(image: Raster): DigitStrip | null {
  const gray = toGray(image);
  const found = [false, true].map((lightInk) =>
    glyphCandidates(image, threshold(gray, image.width, image.height, lightInk)),
  );
  const [dark, light] = found.map(bestRow) as [Row, Row];
  let winner = dark.score >= light.score ? dark : light;
  const other = winner === dark ? light : dark;
  if (holds(winner.row, other.row)) winner = other;
  return winner.score === 0 ? null : redraw(winner.row, image.width);
}
