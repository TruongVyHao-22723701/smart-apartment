// QA sweep (dev only): signs in every seeded role, opens every menu item, records console errors,
// 4xx/5xx answers, empty pages, "under construction" wording and empty-state text.
// Usage: QA_BASE=http://localhost:5173 QA_PASSWORDS=<json login->password> node scripts/qa/role-sweep.mjs out.json
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';

const base = process.env.QA_BASE ?? 'http://localhost:5173';
const pw = JSON.parse(process.env.QA_PASSWORDS ?? '{}');
const BAD =
  /đang phát triển|sẽ xuất hiện|chưa triển khai|coming soon|TODO|undefined|\[object Object\]|NaN/i;
const EMPTY = /Chưa có|Không có|Trống|chưa có dữ liệu/i;
const out = [];
const browser = await chromium.launch();

for (const [login, password] of Object.entries(pw)) {
  const ctx = await browser.newContext({
    baseURL: base,
    timezoneId: 'Asia/Ho_Chi_Minh',
    viewport: { width: 1366, height: 800 },
  });
  const page = await ctx.newPage();
  let bucket = { console: [], http: [], pageerr: [] };
  page.on('console', (m) => m.type() === 'error' && bucket.console.push(m.text().slice(0, 200)));
  page.on('pageerror', (e) => bucket.pageerr.push(e.message.slice(0, 200)));
  page.on('response', (r) => {
    if (r.status() >= 400 && !r.url().includes('/auth/me'))
      bucket.http.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`);
  });
  await page.goto('/login');
  await page.getByLabel('Tên đăng nhập').fill(login);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  try {
    await page.getByRole('button', { name: 'Đăng xuất', exact: true }).waitFor({ timeout: 10000 });
  } catch {
    out.push({ login, menu: '(login)', error: 'đăng nhập không vào được shell' });
    await ctx.close();
    continue;
  }
  await page.waitForLoadState('networkidle').catch(() => {});
  const links = await page.evaluate(() =>
    [...document.querySelectorAll('nav a[href]')].map((a) => ({
      href: a.getAttribute('href'),
      label: a.textContent.trim(),
    })),
  );
  const seen = new Set();
  for (const l of links) {
    if (!l.href || l.href.startsWith('http') || seen.has(l.href)) continue;
    seen.add(l.href);
    bucket = { console: [], http: [], pageerr: [] };
    await page.goto(l.href);
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.waitForTimeout(600);
    const info = await page.evaluate(() => {
      const main = document.querySelector('main') ?? document.body;
      const buttons = [...main.querySelectorAll('button')].filter(
        (b) => !b.disabled && b.offsetParent,
      ).length;
      return {
        text: main.innerText,
        buttons,
        tables: main.querySelectorAll('table,[role=table],[role=row]').length,
      };
    });
    const t = info.text.replace(/\s+/g, ' ');
    out.push({
      login,
      menu: l.label,
      href: l.href,
      len: t.length,
      buttons: info.buttons,
      bad: (t.match(BAD) ?? [])[0] ?? null,
      empty: (t.match(EMPTY) ?? [])[0] ?? null,
      console: [...new Set(bucket.console)],
      http: [...new Set(bucket.http)],
      pageerr: bucket.pageerr,
      snippet: t.slice(0, 160),
    });
  }
  await ctx.close();
}
await browser.close();
writeFileSync(process.argv[2] ?? 'sweep.json', JSON.stringify(out, null, 1));
console.log(`pages: ${out.length}`);
for (const r of out) {
  const flags = [
    r.error,
    r.bad && `BAD:${r.bad}`,
    r.len < 120 && 'SHORT',
    r.empty && `EMPTY:${r.empty}`,
    r.console?.length && `console:${r.console.length}`,
    r.http?.length && `http:${r.http.join('|')}`,
    r.pageerr?.length && 'PAGEERR',
  ].filter(Boolean);
  if (flags.length) console.log(`${r.login.split('.')[0]} ${r.menu}: ${flags.join(' ; ')}`);
}
