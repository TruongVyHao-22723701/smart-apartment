import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { MAX_VERSION, encodeQr } from './qrcode';

const text = (m: readonly (readonly boolean[])[]) =>
  m.map((r) => r.map((b) => (b ? '1' : '0')).join('')).join('\n');

describe('QR encoder (byte mode, levels M and L)', () => {
  it('picks the smallest version: a 22-character pass code is version 2 (25×25)', () => {
    expect(encodeQr('a')).toHaveLength(21);
    expect(encodeQr('AbCdEfGhIjKlMnOpQrStUv')).toHaveLength(25);
    expect(encodeQr('x'.repeat(26))).toHaveLength(25); // version 2-M holds 26 bytes
    expect(encodeQr('x'.repeat(27))).toHaveLength(29);
    expect(encodeQr('x'.repeat(106))).toHaveLength(MAX_VERSION * 4 + 17);
  });

  it('refuses content longer than version 6 holds', () => {
    expect(() => encodeQr('x'.repeat(107))).toThrow(RangeError);
  });

  it('draws the three finder patterns, the timing lines and the dark module', () => {
    const m = encodeQr('AbCdEfGhIjKlMnOpQrStUv');
    const n = m.length;
    const finder = ['1111111', '1000001', '1011101', '1011101', '1011101', '1000001', '1111111'];
    for (const [ox, oy] of [
      [0, 0],
      [n - 7, 0],
      [0, n - 7],
    ] as const) {
      for (let y = 0; y < 7; y++) {
        expect(
          m[oy + y]!.slice(ox, ox + 7)
            .map(Number)
            .join(''),
        ).toBe(finder[y]);
      }
    }
    for (let i = 8; i < n - 8; i++) {
      expect(m[6]![i]).toBe(i % 2 === 0);
      expect(m[i]![6]).toBe(i % 2 === 0);
    }
    expect(m[n - 8]![8]).toBe(true);
  });

  it('is deterministic and matches the matrix an independent reader (OpenCV) decoded to the same text', () => {
    const a = encodeQr('AbCdEfGhIjKlMnOpQrStUv');
    expect(text(encodeQr('AbCdEfGhIjKlMnOpQrStUv'))).toBe(text(a));
    // Golden hash of the validated matrix; versions 1–6 were decoded back to their text with OpenCV
    // QRCodeDetector (see the PR), so a change here means the encoder output changed.
    expect(createHash('sha256').update(text(a)).digest('hex')).toBe(GOLDEN);
  });

  it('level L holds a VietQR transfer string (PAY-01, D-167): up to 134 bytes in version 6', () => {
    expect(encodeQr('x'.repeat(134), 'L')).toHaveLength(MAX_VERSION * 4 + 17);
    expect(() => encodeQr('x'.repeat(135), 'L')).toThrow(RangeError);
    expect(() => encodeQr(VIETQR)).toThrow(RangeError); // too long for level M
    const m = encodeQr(VIETQR, 'L');
    expect(m).toHaveLength(41);
    // This matrix and 37 other level-L ones (30 random VietQR strings, 1–134 bytes) were decoded back
    // to their text with OpenCV 4.13 QRCodeDetector / QRCodeDetectorAruco on 04/12/2026 (see the PR).
    expect(createHash('sha256').update(text(m)).digest('hex')).toBe(GOLDEN_VIETQR);
  });
});

/** vietQr('970422', '0000000000', 1250000, 'SAABCD2345') of apps/api/src/modules/pay/gateway.config.ts. */
const VIETQR =
  '00020101021238540010A00000072701240006970422011000000000000208QRIBFTTA5303704540712500005802VN62140810SAABCD23456304967D';
const GOLDEN_VIETQR = 'c7173580dca498cb371af5f8a08b59df55d2c09c8ca379622fb1bfe058567dc1';
const GOLDEN = '1c2976ebb7616b3499f803f67f0374cd5132343b138636cea45123d84fca03a0';
