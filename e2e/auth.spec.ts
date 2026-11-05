import { expect, test, type Page } from '@playwright/test';

// Independent expectations, not imports from the implementation under test.
const roles = [
  ['sysadmin', 'Quản trị hệ thống', 'desktop'],
  ['bql', 'Trưởng / phó ban quản lý', 'desktop'],
  ['cskh', 'Hành chính / CSKH', 'desktop'],
  ['ketoan', 'Kế toán', 'desktop'],
  ['thuquy', 'Thủ quỹ', 'desktop'],
  ['bqt', 'Ban quản trị', 'desktop'],
  ['kythuat.toa-a', 'Kỹ thuật', 'mobile'],
  ['kythuat.toa-b', 'Kỹ thuật', 'mobile'],
  ['cudan', 'Cư dân', 'mobile'],
  ['baove.toa-a', 'Bảo vệ', 'mobile'],
] as const;

async function login(page: Page, account: string) {
  await page.goto('/login');
  await page.getByLabel('Tên đăng nhập').fill(`${account}.demo@example.test`);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(process.env.E2E_SEED_PASSWORD!);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
}

for (const [account, label, layout] of roles) {
  test(`login and shell: ${account}`, async ({ page, context }) => {
    await login(page, account);
    await expect(
      page.getByRole('heading', { name: `Trang chủ · ${label}`, exact: true }),
    ).toBeVisible();
    await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout', layout);
    const cookies = await context.cookies();
    const session = cookies.find((cookie) => cookie.name === '__Host-sa_sid');
    expect({
      secure: session?.secure,
      httpOnly: session?.httpOnly,
      sameSite: session?.sameSite,
      path: session?.path,
    }).toEqual({ secure: true, httpOnly: true, sameSite: 'Lax', path: '/' });
    // Reload uses the real HttpOnly session; no storageState or mocked API response.
    await page.reload();
    await expect(
      page.getByRole('heading', { name: `Trang chủ · ${label}`, exact: true }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Đăng nhập', exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Đăng nhập', exact: true })).toBeVisible();
  });
}

test('accountant is denied account management by the API (403)', async ({ page }) => {
  await login(page, 'ketoan');
  await expect(
    page.getByRole('heading', { name: 'Trang chủ · Kế toán', exact: true }),
  ).toBeVisible();
  // The UI hides this page for non-admins, so independently exercise the actual API from the browser.
  const denied = await page.evaluate(async () => {
    const response = await fetch('/api/v1/accounts', { cache: 'no-store' });
    return { status: response.status, code: (await response.json()).code };
  });
  expect(denied).toEqual({ status: 403, code: 'FORBIDDEN' });
  await page.goto('/admin/accounts');
  await expect(
    page.getByRole('heading', { name: 'Không có quyền quản trị tài khoản', exact: true }),
  ).toBeVisible();
});
