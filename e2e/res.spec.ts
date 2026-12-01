import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';

async function login(page: Page, account: string) {
  await page.goto('/login');
  await page.getByLabel('Tên đăng nhập').fill(`${account}.demo@example.test`);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(process.env.E2E_SEED_PASSWORD!);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Đăng xuất', exact: true })).toBeVisible();
}

test('HC creates a residency and a different BQL user approves it (DEMO-07)', async ({
  page,
  browser,
}) => {
  await login(page, 'cskh');
  await page.getByRole('link', { name: 'Hồ sơ căn và cư trú' }).click();
  await page.getByRole('button', { name: 'Cá nhân', exact: true }).click();
  await page.getByRole('button', { name: 'Tạo cá nhân', exact: true }).click();
  await page
    .getByLabel('Họ tên', { exact: true })
    .fill(`Cá nhân tổng hợp ${randomUUID().slice(0, 8)}`);
  const personResponse = page.waitForResponse(
    (r) => r.url().endsWith('/persons') && r.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
  const person = (await (await personResponse).json()) as { id: string };
  await expect(page.getByText('Máy chủ đã lưu thay đổi.')).toBeVisible();
  await page.getByRole('button', { name: 'Căn hộ', exact: true }).click();
  const unit = page
    .getByRole('region', { name: 'Danh sách căn', exact: true })
    .getByRole('button')
    .first();
  await unit.click();
  await page.getByRole('button', { name: 'Tạo quan hệ cư trú', exact: true }).click();
  await page.getByLabel('Mã cá nhân', { exact: true }).fill(person.id);
  await page.getByLabel('Loại quan hệ', { exact: true }).selectOption('cohabitant');
  await page.getByLabel('Từ ngày', { exact: true }).fill('2026-01-01');
  const response = page.waitForResponse(
    (r) => r.url().endsWith('/residencies') && r.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
  const created = await response;
  expect(created.status()).toBe(201);
  const relation = (await created.json()) as { id: string; status: string };
  expect(relation.status).toBe('pending');

  const context = await browser.newContext({
    baseURL: process.env.E2E_BASE_URL,
    ignoreHTTPSErrors: true,
  });
  try {
    const checker = await context.newPage();
    await login(checker, 'bql');
    await checker.getByRole('link', { name: 'Hồ sơ căn và cư trú' }).click();
    // The pending list is paged (25, oldest first): page on until the new relation shows.
    const approve = checker.getByRole('button', { name: `Duyệt #${relation.id}`, exact: true });
    const more = checker.getByRole('button', { name: 'Tải thêm', exact: true });
    await expect(approve.or(more)).toBeVisible();
    while (!(await approve.isVisible())) {
      await more.click();
      await expect(approve.or(more)).toBeVisible();
    }
    await approve.click();
    // This step failed once without a cause on record (run 46639197626): say what the server answered.
    const decided = checker.waitForResponse((r) =>
      r.url().endsWith(`/residencies/${relation.id}/approve`),
    );
    await checker.getByRole('button', { name: 'Xác nhận', exact: true }).click();
    const decision = await decided;
    expect(decision.status(), await decision.text()).toBe(200);
    await expect(checker.getByText('Máy chủ đã lưu thay đổi.')).toBeVisible();
    await expect(
      checker.getByRole('button', { name: `Duyệt #${relation.id}`, exact: true }),
    ).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test('resident chooses a unit explicitly and reads only their own history', async ({ page }) => {
  await login(page, 'cudan');
  await expect(page.getByLabel('Chọn căn', { exact: true })).toHaveValue('');
  await page.getByRole('link', { name: 'Lịch sử của tôi', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Lịch sử của tôi', exact: true })).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Quan hệ cư trú của tôi — chỉ đọc', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: /Tạo|Duyệt|Kết thúc/ })).toHaveCount(0);
});
