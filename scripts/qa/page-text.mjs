// QA helper: node scripts/qa/page-text.mjs <login> <path> [shot.png]  (QA_PASSWORDS json, QA_BASE)
import { chromium } from '@playwright/test';
const [login, path, shot] = process.argv.slice(2);
const pw = JSON.parse(process.env.QA_PASSWORDS)[login];
const b = await chromium.launch();
const p = await (
  await b.newContext({
    baseURL: process.env.QA_BASE ?? 'http://localhost:5173',
    viewport: { width: 1366, height: 900 },
  })
).newPage();
const net = [];
p.on('response', (r) => r.status() >= 400 && net.push(`${r.status()} ${r.url()}`));
await p.goto('/login');
await p.getByLabel('Tên đăng nhập').fill(login);
await p.getByLabel('Mật khẩu', { exact: true }).fill(pw);
await p.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
await p.getByRole('button', { name: 'Đăng xuất', exact: true }).waitFor();
await p.goto(path);
await p.waitForLoadState('networkidle');
await p.waitForTimeout(800);
console.log((await p.locator('main').first().innerText()).replace(/\n+/g, '\n'));
console.log('NET:', net);
if (shot) await p.screenshot({ path: shot, fullPage: true });
await b.close();
