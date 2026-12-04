/**
 * Minimal QR Code encoder (ISO/IEC 18004): byte mode, error correction level M (up to 106 bytes) or L (up to 134
 * bytes), versions 1–6. Written in place because no package may be added (AGENTS.md § Active constraints); it draws
 * the pass codes of S14 (22 characters, level M, version 2) and the VietQR transfer strings of PAY-01 (about 120–131
 * bytes, level L, version 6; D-167). The result is checked by decoding with an independent reader (see
 * qrcode.test.ts and the PR). Pure and synchronous: nothing leaves the browser.
 */

export type QrLevel = 'L' | 'M';

/** Error-correction codewords per block and number of blocks per level, versions 1…6 (ISO/IEC 18004 table 9). */
const ECC_PER_BLOCK: Record<QrLevel, readonly number[]> = {
  L: [0, 7, 10, 15, 20, 26, 18],
  M: [0, 10, 16, 26, 18, 24, 16],
};
const NUM_BLOCKS: Record<QrLevel, readonly number[]> = {
  L: [0, 1, 1, 1, 1, 1, 2],
  M: [0, 1, 1, 1, 2, 2, 4],
};
/** Format information level indicator (L = 01, M = 00). */
const LEVEL_BITS: Record<QrLevel, number> = { L: 1, M: 0 };
export const MAX_VERSION = 6;

const getBit = (x: number, i: number): boolean => ((x >>> i) & 1) !== 0;

/** Modules available for data and error correction in a version (no function patterns). */
function rawDataModules(ver: number): number {
  let result = (16 * ver + 128) * ver + 64;
  if (ver >= 2) {
    const numAlign = Math.floor(ver / 7) + 2;
    result -= (25 * numAlign - 10) * numAlign - 55;
  }
  return result;
}
const dataCodewords = (ver: number, level: QrLevel): number =>
  Math.floor(rawDataModules(ver) / 8) -
  (ECC_PER_BLOCK[level][ver] as number) * (NUM_BLOCKS[level][ver] as number);

// --- Reed–Solomon over GF(2^8), polynomial 0x11D

function gfMultiply(x: number, y: number): number {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z;
}

function rsDivisor(degree: number): number[] {
  const result = new Array<number>(degree).fill(0);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < result.length; j++) {
      result[j] = gfMultiply(result[j] as number, root);
      if (j + 1 < result.length) result[j] = (result[j] as number) ^ (result[j + 1] as number);
    }
    root = gfMultiply(root, 0x02);
  }
  return result;
}

function rsRemainder(data: readonly number[], divisor: readonly number[]): number[] {
  const result = divisor.map(() => 0);
  for (const b of data) {
    const factor = b ^ (result.shift() as number);
    result.push(0);
    divisor.forEach((coef, i) => {
      result[i] = (result[i] as number) ^ gfMultiply(coef, factor);
    });
  }
  return result;
}

// --- Data, blocks, interleaving

function utf8(text: string): number[] {
  return [...new TextEncoder().encode(text)];
}

function dataBits(bytes: readonly number[], ver: number, level: QrLevel): number[] {
  const bits: number[] = [];
  const put = (value: number, length: number) => {
    for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  put(0b0100, 4); // byte mode
  put(bytes.length, 8); // character count, 8 bits for versions 1…9
  for (const b of bytes) put(b, 8);
  const capacityBits = dataCodewords(ver, level) * 8;
  put(0, Math.min(4, capacityBits - bits.length)); // terminator
  put(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < capacityBits; pad ^= 0xec ^ 0x11) put(pad, 8);
  return bits;
}

function codewords(bytes: readonly number[], ver: number, level: QrLevel): number[] {
  const bits = dataBits(bytes, ver, level);
  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | (bits[i + j] as number);
    data.push(byte);
  }
  const numBlocks = NUM_BLOCKS[level][ver] as number;
  const eccLen = ECC_PER_BLOCK[level][ver] as number;
  const raw = Math.floor(rawDataModules(ver) / 8);
  const numShort = numBlocks - (raw % numBlocks);
  const shortLen = Math.floor(raw / numBlocks);
  const divisor = rsDivisor(eccLen);
  const blocks: number[][] = [];
  for (let i = 0, k = 0; i < numBlocks; i++) {
    const dat = data.slice(k, k + shortLen - eccLen + (i < numShort ? 0 : 1));
    k += dat.length;
    const ecc = rsRemainder(dat, divisor);
    if (i < numShort) dat.push(0); // placeholder so every block has the same length; skipped below
    blocks.push([...dat, ...ecc]);
  }
  const result: number[] = [];
  const first = blocks[0] as number[];
  for (let i = 0; i < first.length; i++) {
    blocks.forEach((block, j) => {
      if (i !== shortLen - eccLen || j >= numShort) result.push(block[i] as number);
    });
  }
  return result;
}

// --- Matrix

function alignmentPositions(ver: number): number[] {
  if (ver === 1) return [];
  const num = Math.floor(ver / 7) + 2;
  const size = ver * 4 + 17;
  const step = Math.ceil((ver * 4 + 4) / (num * 2 - 2)) * 2;
  const result = [6];
  for (let pos = size - 7; result.length < num; pos -= step) result.splice(1, 0, pos);
  return result;
}

class Grid {
  readonly modules: boolean[][];
  readonly fixed: boolean[][];
  readonly size: number;
  constructor(size: number) {
    this.size = size;
    this.modules = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
    this.fixed = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  }
  setFunction(x: number, y: number, dark: boolean): void {
    (this.modules[y] as boolean[])[x] = dark;
    (this.fixed[y] as boolean[])[x] = true;
  }
}

function drawFunctionPatterns(g: Grid, ver: number): void {
  const { size } = g;
  for (let i = 0; i < size; i++) {
    g.setFunction(6, i, i % 2 === 0);
    g.setFunction(i, 6, i % 2 === 0);
  }
  const finder = (cx: number, cy: number) => {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        const x = cx + dx;
        const y = cy + dy;
        if (x >= 0 && x < size && y >= 0 && y < size) g.setFunction(x, y, dist !== 2 && dist !== 4);
      }
    }
  };
  finder(3, 3);
  finder(size - 4, 3);
  finder(3, size - 4);
  const align = alignmentPositions(ver);
  const last = align.length - 1;
  align.forEach((ax, i) =>
    align.forEach((ay, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          g.setFunction(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
    }),
  );
  drawFormat(g, 'M', 0); // reserves the format areas; redrawn with the chosen mask
}

/** Format bits for the level (L 01, M 00) and a mask: 5 data bits + 10 BCH bits, XOR 0x5412. */
function drawFormat(g: Grid, level: QrLevel, mask: number): void {
  const { size } = g;
  const data = (LEVEL_BITS[level] << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  const bits = ((data << 10) | rem) ^ 0x5412;
  for (let i = 0; i <= 5; i++) g.setFunction(8, i, getBit(bits, i));
  g.setFunction(8, 7, getBit(bits, 6));
  g.setFunction(8, 8, getBit(bits, 7));
  g.setFunction(7, 8, getBit(bits, 8));
  for (let i = 9; i < 15; i++) g.setFunction(14 - i, 8, getBit(bits, i));
  for (let i = 0; i < 8; i++) g.setFunction(size - 1 - i, 8, getBit(bits, i));
  for (let i = 8; i < 15; i++) g.setFunction(8, size - 15 + i, getBit(bits, i));
  g.setFunction(8, size - 8, true); // the always-dark module
}

function drawCodewords(g: Grid, data: readonly number[]): void {
  const { size } = g;
  let i = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        if (!(g.fixed[y] as boolean[])[x] && i < data.length * 8) {
          (g.modules[y] as boolean[])[x] = getBit(data[i >>> 3] as number, 7 - (i & 7));
          i++;
        }
      }
    }
  }
}

const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

function applyMask(g: Grid, mask: number): void {
  const test = MASKS[mask] as (x: number, y: number) => boolean;
  for (let y = 0; y < g.size; y++) {
    for (let x = 0; x < g.size; x++) {
      if (!(g.fixed[y] as boolean[])[x] && test(x, y)) {
        (g.modules[y] as boolean[])[x] = !(g.modules[y] as boolean[])[x];
      }
    }
  }
}

/** Penalty of ISO/IEC 18004 §7.8.3 (runs, 2×2 blocks, finder-like patterns, dark balance). */
function penalty(m: readonly (readonly boolean[])[]): number {
  const n = m.length;
  const at = (x: number, y: number) => (m[y] as readonly boolean[])[x] as boolean;
  let score = 0;
  for (const horizontal of [true, false]) {
    for (let a = 0; a < n; a++) {
      let run = 1;
      for (let b = 1; b <= n; b++) {
        const same = b < n && (horizontal ? at(b, a) === at(b - 1, a) : at(a, b) === at(a, b - 1));
        if (same) run++;
        else {
          if (run >= 5) score += 3 + (run - 5);
          run = 1;
        }
      }
      const line = Array.from({ length: n }, (_, b) => (horizontal ? at(b, a) : at(a, b)));
      for (let b = 0; b + 11 <= n; b++) {
        const s = line
          .slice(b, b + 11)
          .map(Number)
          .join('');
        if (s === '10111010000' || s === '00001011101') score += 40;
      }
    }
  }
  for (let y = 0; y < n - 1; y++) {
    for (let x = 0; x < n - 1; x++) {
      const c = at(x, y);
      if (c === at(x + 1, y) && c === at(x, y + 1) && c === at(x + 1, y + 1)) score += 3;
    }
  }
  const dark = m.reduce((sum, row) => sum + row.filter(Boolean).length, 0);
  const k = Math.ceil(Math.abs(dark * 20 - n * n * 10) / (n * n)) - 1;
  return score + k * 10;
}

/** A square matrix of modules, `true` = dark. */
export type QrMatrix = readonly (readonly boolean[])[];

/**
 * Encodes `text` (UTF-8, byte mode, level M by default) in the smallest version that fits. Throws when it is longer
 * than version 6 holds at that level. Chooses the mask with the lowest penalty.
 */
export function encodeQr(text: string, level: QrLevel = 'M'): QrMatrix {
  const bytes = utf8(text);
  let ver = 1;
  while (ver <= MAX_VERSION && 4 + 8 + bytes.length * 8 > dataCodewords(ver, level) * 8) ver++;
  if (ver > MAX_VERSION) throw new RangeError('Nội dung quá dài cho mã QR');
  const words = codewords(bytes, ver, level);
  let best: boolean[][] | undefined;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const g = new Grid(ver * 4 + 17);
    drawFunctionPatterns(g, ver);
    drawCodewords(g, words);
    applyMask(g, mask);
    drawFormat(g, level, mask);
    const score = penalty(g.modules);
    if (score < bestScore) {
      bestScore = score;
      best = g.modules;
    }
  }
  return best as boolean[][];
}
