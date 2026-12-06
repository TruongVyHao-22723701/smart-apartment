// QA probe (dev DB only!): clicks every enabled button of every menu page and reports the ones
// that change nothing (no DOM mutation, no request, no navigation, no dialog).
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';
const pw = JSON.parse(process.env.QA_PASSWORDS);
const base = process.env.QA_BASE ?? 'http://localhost:5173';
const SKIP = /Đăng xuất|Đổi mật khẩu/;
const b = await chromium.launch();
const dead = [];
for (const [login, password] of Object.entries(pw)) {
  const ctx = await b.newContext({ baseURL: base, viewport: { width: 1366, height: 800 } });
  const p = await ctx.newPage();
  p.on('dialog', (d) => d.dismiss().catch(() => {}));
  await p.goto('/login');
  await p.getByLabel('Tên đăng nhập').fill(login);
  await p.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await p.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  try {
    await p.getByRole('button', { name: 'Đăng xuất', exact: true }).waitFor({ timeout: 8000 });
  } catch {
    continue;
  }
  const hrefs = [
    ...new Set(
      await p.evaluate(() =>
        [...document.querySelectorAll('nav a[href^="/"]')].map((a) => a.getAttribute('href')),
      ),
    ),
  ];
  for (const href of hrefs) {
    await p.goto(href);
    await p.waitForLoadState('networkidle').catch(() => {});
    const n = Math.min(await p.locator('main button').count(), 14);
    for (let i = 0; i < n; i++) {
      await p.goto(href);
      await p.waitForLoadState('networkidle').catch(() => {});
      await p.waitForTimeout(300);
      const btn = p.locator('main button').nth(i);
      if (!(await btn.count()) || !(await btn.isVisible()) || !(await btn.isEnabled())) continue;
      const label = (
        (await btn.innerText().catch(() => '')) ||
        (await btn.getAttribute('aria-label')) ||
        ''
      )
        .trim()
        .slice(0, 40);
      if (SKIP.test(label)) continue;
      let reqs = 0;
      const onReq = () => reqs++;
      p.on('request', onReq);
      await p.evaluate(() => {
        window.__m = 0;
        window.__o = new MutationObserver((l) => (window.__m += l.length));
        window.__o.observe(document.body, {
          subtree: true,
          childList: true,
          attributes: true,
          characterData: true,
        });
      });
      const url0 = p.url();
      await btn.click({ timeout: 3000 }).catch(() => {});
      await p.waitForTimeout(700);
      const m = await p.evaluate(() => window.__m ?? -1).catch(() => -1); // -1: page navigated
      p.off('request', onReq);
      if (m === 0 && reqs === 0 && p.url() === url0)
        dead.push({ login: login.split('.')[0], href, label });
    }
  }
  await ctx.close();
}
await b.close();
writeFileSync(process.argv[2] ?? 'dead.json', JSON.stringify(dead, null, 1));
console.log('dead buttons:', dead.length);
for (const d of dead) console.log(`${d.login} ${d.href} "${d.label}"`);
