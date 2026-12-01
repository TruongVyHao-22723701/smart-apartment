#!/usr/bin/env node
// S19 (SC-403, success-criteria §5.4): scores the app's own OCR code (apps/web/src/features/meter/ocr) on a
// labelled set, inside Chromium under the app's CSP. Any request leaving the local origin fails the run.
// Usage: node scripts/ocr/evaluate.mjs [--set var/ocr/eval] [--out docs/evaluation/ocr-synthetic-results.json]
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const set = resolve(arg('--set', 'var/ocr/eval'));
const out = arg('--out', '');
const labels = JSON.parse(readFileSync(join(set, 'labels.json'), 'utf8'));

const webRoot = resolve('apps/web');
const require = createRequire(join(webRoot, 'package.json'));
const { createServer } = await import(pathToFileURL(require.resolve('vite')).href);
process.chdir(webRoot);
const server = await createServer({
  root: webRoot,
  configFile: join(webRoot, 'vite.config.ts'),
  logLevel: 'error',
  optimizeDeps: { include: ['tesseract.js'] },
  server: { host: '127.0.0.1', port: 5199, strictPort: false },
});
await server.listen();
const origin = new URL(server.resolvedUrls.local[0]).origin;

// The SPA policy of ops/deploy/Caddyfile.app.
const csp = /Content-Security-Policy "([^"]+)"/.exec(
  readFileSync(resolve(webRoot, '../../ops/deploy/Caddyfile.app'), 'utf8'),
)[1];

const browser = await chromium.launch();
const results = [];
const external = [];
try {
  const context = await browser.newContext();
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) {
      external.push(url.origin);
      return route.abort();
    }
    if (url.pathname === '/__ocr-eval') {
      return route.fulfill({
        contentType: 'text/html',
        headers: { 'Content-Security-Policy': csp },
        body: '<!doctype html><title>ocr eval</title>',
      });
    }
    return route.continue();
  });
  const page = await context.newPage();
  await page.goto(`${origin}/__ocr-eval`);
  for (const item of labels.items) {
    const base64 = readFileSync(join(set, item.file)).toString('base64');
    const run = await page.evaluate(async (data) => {
      const { readMeterPhoto } = await import('/src/features/meter/ocr/engine.ts');
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const started = performance.now();
      try {
        const found = await readMeterPhoto(new Blob([bytes], { type: 'image/jpeg' }));
        return { found, ms: Math.round(performance.now() - started) };
      } catch (error) {
        return { found: null, ms: Math.round(performance.now() - started), error: String(error) };
      }
    }, base64);
    if (run.error) throw new Error(`${item.file}: ${run.error}`);
    results.push({
      file: item.file,
      type: item.type,
      expected: item.value,
      read: run.found?.digits ?? null,
      confidence: run.found ? Math.round(run.found.confidence) : null,
      ms: run.ms,
      rotation_deg: item.distortion.rotation_deg,
      blur_px: item.distortion.blur_px,
      noise_sigma: item.distortion.noise_sigma,
      brightness: item.distortion.brightness,
      glare: item.distortion.glare,
    });
  }
} finally {
  await browser.close();
  await server.close();
}
if (external.length > 0) throw new Error(`external requests: ${[...new Set(external)].join(', ')}`);

const percent = (n, d) => (d === 0 ? 0 : Math.round((n / d) * 1000) / 10);
const score = (rows) => {
  const exact = rows.filter((r) => r.read === r.expected).length;
  const sameNumber = rows.filter((r) => r.read !== null && Number(r.read) === Number(r.expected));
  const none = rows.filter((r) => r.read === null).length;
  return {
    images: rows.length,
    exact,
    exact_pct: percent(exact, rows.length),
    same_number: sameNumber.length,
    same_number_pct: percent(sameNumber.length, rows.length),
    no_suggestion: none,
    wrong_suggestion: rows.length - none - sameNumber.length,
  };
};
const times = results.map((r) => r.ms).sort((a, b) => a - b);
const groups = {
  all: () => true,
  water: (r) => r.type === 'water',
  electric: (r) => r.type === 'electric',
  'rotation <= 5': (r) => Math.abs(r.rotation_deg) <= 5,
  'rotation > 5': (r) => Math.abs(r.rotation_deg) > 5,
  'blur <= 1.2px': (r) => r.blur_px <= 1.2,
  'blur > 1.2px': (r) => r.blur_px > 1.2,
  'dim (< 0.8)': (r) => r.brightness < 0.8,
  glare: (r) => r.glare,
};
const summary = Object.fromEntries(
  Object.entries(groups).map(([name, keep]) => [name, score(results.filter(keep))]),
);
const latency = {
  median_ms: times[times.length >> 1],
  p95_ms: times[Math.ceil(times.length * 0.95) - 1],
};
console.table(summary);
console.log(latency, 'external requests: 0');
if (out) {
  writeFileSync(
    resolve('../..', out),
    `${JSON.stringify({ synthetic: true, seed: labels.seed, summary, latency, external_requests: 0, results }, null, 1)}\n`,
  );
}
