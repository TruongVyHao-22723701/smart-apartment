import { expect, test } from '@playwright/test';

// Independent expectation of the L0B-7 allowlist (ui-flows §9): the app shell only.
const shell =
  /^\/(index\.html|assets\/[^/]+\.(js|css|woff2?)|manifest\.webmanifest|icon-(192|512)\.png)$/;

test('production service worker caches only the app shell, never API or files', async ({
  page,
}) => {
  await page.goto('/login');
  await page.getByLabel('Tên đăng nhập').fill('cudan.demo@example.test');
  await page.getByLabel('Mật khẩu', { exact: true }).fill(process.env.E2E_SEED_PASSWORD!);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Trang chủ · Cư dân', exact: true }),
  ).toBeVisible();

  const result = await page.evaluate(async () => {
    const timeout = new Promise<'timeout'>((resolve) =>
      setTimeout(() => resolve('timeout'), 15_000),
    );
    const ready = await Promise.race([navigator.serviceWorker.ready, timeout]);
    if (ready === 'timeout') {
      const error = await navigator.serviceWorker.register('/sw.js', { scope: '/' }).then(
        () => 'none',
        (reason: unknown) => String(reason),
      );
      const reg = await navigator.serviceWorker.getRegistration();
      return {
        registered: false,
        error,
        states: [reg?.installing?.state, reg?.waiting?.state, reg?.active?.state],
      } as const;
    }
    // clients.claim() makes this page controlled; wait for it, then exercise API/file/unknown URLs.
    for (let i = 0; i < 50 && !navigator.serviceWorker.controller; i++)
      await new Promise((resolve) => setTimeout(resolve, 100));
    const me = await fetch('/api/v1/auth/me');
    await fetch('/api/v1/health');
    await fetch('/files/synthetic-object').catch(() => undefined);
    await fetch('/assets/does-not-exist.js').catch(() => undefined);
    const urls: string[] = [];
    for (const name of await caches.keys())
      for (const request of await (await caches.open(name)).keys())
        urls.push(new URL(request.url).pathname + new URL(request.url).search);
    return {
      registered: true,
      controlled: Boolean(navigator.serviceWorker.controller),
      meCacheControl: me.headers.get('cache-control'),
      urls,
    } as const;
  });

  expect(result.registered, 'service worker must register: ' + JSON.stringify(result)).toBe(true);
  if (!result.registered) return;
  expect(result.controlled).toBe(true);
  // API responses are never persisted by the browser/SW (api-contract, ui-flows §9).
  expect(result.meCacheControl).toBe('no-store');
  expect(result.urls).toContain('/index.html');
  expect(result.urls.filter((url) => !shell.test(url))).toEqual([]);
});
