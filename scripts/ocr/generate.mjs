#!/usr/bin/env node
// S19 (D-139): synthetic water/electricity meter photos with ground truth. No real image, no PII.
// Usage: node scripts/ocr/generate.mjs [--count 100] [--seed 20261202] [--out var/ocr/eval]
// Output: <out>/*.jpg + <out>/labels.json. The same seed gives the same set on the same machine (OS fonts).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const count = Number(arg('--count', '100'));
const seed = Number(arg('--seed', '20261202'));
const out = resolve(arg('--out', 'var/ocr/eval'));

/** Runs inside Chromium: draws one meter photo on a canvas and returns it with its label. */
function drawMeter({ seed, index }) {
  let state = (seed * 2654435761 + index * 40503) >>> 0;
  const rnd = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const between = (a, b) => a + (b - a) * rnd();
  const int = (a, b) => Math.floor(between(a, b + 1));
  const pick = (list) => list[int(0, list.length - 1)];

  const W = 960;
  const H = 720;
  const type = index % 2 === 0 ? 'water' : 'electric';
  const integerDigits = type === 'water' ? 5 : pick([5, 6]);
  const value = Array.from({ length: integerDigits }, (_, i) =>
    // Real meters mostly show leading zeros.
    i === 0 && rnd() < 0.7 ? 0 : int(0, 9),
  ).join('');
  const decimals = type === 'water' ? pick([0, 2, 3]) : pick([0, 1]);
  const fraction = Array.from({ length: decimals }, () => int(0, 9)).join('');
  const font = pick(['Arial', 'Bahnschrift', 'Verdana', 'Tahoma', 'Franklin Gothic Medium']);
  const distortion = {
    rotation_deg: +between(-12, 12).toFixed(1),
    shear: +between(-0.08, 0.08).toFixed(3),
    scale: +between(0.75, 1.15).toFixed(2),
    blur_px: +(rnd() < 0.25 ? 0 : between(0.3, 2.4)).toFixed(2),
    noise_sigma: +between(0, 18).toFixed(1),
    brightness: +between(0.55, 1.3).toFixed(2),
    contrast: +between(0.7, 1.15).toFixed(2),
    glare: rnd() < 0.3,
    jpeg_quality: +between(0.55, 0.92).toFixed(2),
  };

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d', { willReadFrequently: true });

  const hue = int(0, 360);
  const wall = g.createLinearGradient(0, 0, W, H);
  wall.addColorStop(0, `hsl(${hue} 12% ${int(35, 70)}%)`);
  wall.addColorStop(1, `hsl(${hue} 10% ${int(20, 55)}%)`);
  g.fillStyle = wall;
  g.fillRect(0, 0, W, H);
  // Pipes behind the meter.
  g.fillStyle = `hsl(${int(15, 40)} 25% ${int(25, 45)}%)`;
  g.fillRect(0, H / 2 - 35 + between(-40, 40), W, 70);

  g.save();
  g.translate(W / 2 + between(-70, 70), H / 2 + between(-50, 50));
  g.rotate((distortion.rotation_deg * Math.PI) / 180);
  g.transform(1, 0, distortion.shear, 1, 0, 0);
  g.scale(distortion.scale, distortion.scale);

  // Body and face.
  g.fillStyle = `hsl(${int(190, 230)} 15% ${int(25, 45)}%)`;
  g.beginPath();
  if (type === 'water') g.arc(0, 0, 310, 0, Math.PI * 2);
  else g.roundRect(-330, -300, 660, 600, 30);
  g.fill();
  g.fillStyle = `hsl(${int(30, 60)} ${int(5, 20)}% ${int(86, 96)}%)`;
  g.beginPath();
  if (type === 'water') g.arc(0, 0, 270, 0, Math.PI * 2);
  else g.roundRect(-295, -265, 590, 530, 18);
  g.fill();

  const text = (s, x, y, px, color = '#222') => {
    g.fillStyle = color;
    g.font = `${px}px Arial`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(s, x, y);
  };
  text(type === 'water' ? 'SA WATER METER' : 'SA ENERGY METER', 0, -185, 30);
  text(`No. ${int(1000000, 9999999)}`, 0, -138, 22);
  text(type === 'water' ? 'Qn 2.5  Class B  DN15' : '220V  5(20)A  50Hz', 0, 135, 20);
  text(type === 'water' ? 'SYNTHETIC SAMPLE' : '900 imp/kWh', 0, 175, 18, '#555');

  // Digit window.
  const cw = integerDigits + decimals > 7 ? 50 : 60;
  const ch = 96;
  const unitWidth = 70;
  const total = (integerDigits + decimals) * cw;
  const x0 = -(total + unitWidth) / 2;
  const y0 = -ch / 2 - 15;
  const dark = type === 'electric';
  g.fillStyle = '#333';
  g.fillRect(x0 - 12, y0 - 12, total + 24, ch + 24);
  for (let i = 0; i < integerDigits + decimals; i++) {
    const isFraction = i >= integerDigits;
    const x = x0 + i * cw;
    const wheel = g.createLinearGradient(0, y0, 0, y0 + ch);
    const stops = dark
      ? isFraction
        ? ['#7d1212', '#c62222', '#7d1212']
        : ['#050505', '#262626', '#050505']
      : ['#b9b9b9', '#fbfbfb', '#b9b9b9'];
    stops.forEach((c, k) => wheel.addColorStop(k / 2, c));
    g.fillStyle = wheel;
    g.fillRect(x + 2, y0, cw - 4, ch);
    const digit = isFraction ? fraction[i - integerDigits] : value[i];
    g.fillStyle = dark ? '#f2f2f2' : isFraction ? '#c41414' : '#111';
    g.font = `bold 66px "${font}"`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const drift = i === integerDigits + decimals - 1 ? between(-5, 5) : between(-1.5, 1.5);
    g.fillText(digit, x + cw / 2, y0 + ch / 2 + drift);
  }
  text(type === 'water' ? 'm³' : 'kWh', x0 + total + unitWidth / 2 + 8, y0 + ch / 2, 32);
  g.restore();

  // Camera: blur, light, glare, sensor noise.
  const shot = document.createElement('canvas');
  shot.width = W;
  shot.height = H;
  const s = shot.getContext('2d', { willReadFrequently: true });
  s.filter = `blur(${distortion.blur_px}px) brightness(${distortion.brightness}) contrast(${distortion.contrast})`;
  s.drawImage(canvas, 0, 0);
  s.filter = 'none';
  if (distortion.glare) {
    const gx = between(W * 0.25, W * 0.75);
    const gy = between(H * 0.2, H * 0.8);
    const light = s.createRadialGradient(gx, gy, 5, gx, gy, between(90, 220));
    light.addColorStop(0, `rgba(255,255,255,${between(0.35, 0.65).toFixed(2)})`);
    light.addColorStop(1, 'rgba(255,255,255,0)');
    s.fillStyle = light;
    s.fillRect(0, 0, W, H);
  }
  const image = s.getImageData(0, 0, W, H);
  for (let p = 0; p < image.data.length; p += 4) {
    const n =
      Math.sqrt(-2 * Math.log(rnd() || 1e-9)) *
      Math.cos(2 * Math.PI * rnd()) *
      distortion.noise_sigma;
    for (let c = 0; c < 3; c++) image.data[p + c] += n;
  }
  s.putImageData(image, 0, 0);

  return {
    data: shot.toDataURL('image/jpeg', distortion.jpeg_quality),
    label: { type, value, fraction, font, distortion },
  };
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  mkdirSync(out, { recursive: true });
  const items = [];
  for (let index = 0; index < count; index++) {
    const { data, label } = await page.evaluate(drawMeter, { seed, index });
    const file = `meter-${String(index + 1).padStart(3, '0')}-${label.type}.jpg`;
    writeFileSync(join(out, file), Buffer.from(data.split(',')[1], 'base64'));
    items.push({ file, ...label });
  }
  writeFileSync(
    join(out, 'labels.json'),
    `${JSON.stringify({ generator: 'scripts/ocr/generate.mjs', synthetic: true, seed, count, items }, null, 2)}\n`,
  );
  console.log(`${count} synthetic meter images (seed ${seed}) -> ${out}`);
} finally {
  await browser.close();
}
