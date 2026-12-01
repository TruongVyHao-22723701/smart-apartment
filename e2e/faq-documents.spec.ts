// FR-AI-10 / UF-H6: the document screen against the real API — HC writes a version, BQL approves
// exactly that version, a later version waits as a draft and leaves the approved one as it is.
import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { cast, openMenu } from './demo/helpers';

test.use({ actionTimeout: 15_000 });

async function openDocuments(page: Page) {
  const loaded = page.waitForResponse((r) => r.url().includes('/kb/documents'));
  await openMenu(page, 'Tài liệu hỏi đáp');
  expect((await loaded).status()).toBe(200);
}

test('HC writes a FAQ document and BQL approves it on screen (FR-AI-10)', async ({ browser }) => {
  const c = cast(browser);
  try {
    const run = randomUUID().slice(0, 8);
    const code = `MH-${run}`;
    const save = async (page: Page, version: number) => {
      await page.getByRole('button', { name: 'Lưu và gửi duyệt', exact: true }).click();
      await expect(
        page.getByText(`Đã lưu ${code} phiên bản ${version}, đang chờ Trưởng/phó BQL duyệt.`),
      ).toBeVisible();
    };
    const row = (page: Page, version: number) =>
      page.getByRole('row').filter({ hasText: `${code} · Phiên bản ${version}` });

    const cskh = await c.as('cskh');
    await openDocuments(cskh);
    await cskh.getByRole('button', { name: 'Soạn tài liệu', exact: true }).click();
    await cskh.getByLabel('Mã tài liệu', { exact: true }).fill(code);
    await cskh.getByLabel('Tiêu đề', { exact: true }).fill(`Tài liệu màn hình ${run}`);
    await cskh.getByLabel('Phạm vi', { exact: true }).selectOption({ label: 'Toàn dự án' });
    // Words no DEMO-08 question uses.
    await cskh.getByLabel('Nội dung', { exact: true }).fill(`## Kiểm thử\nMã kiểm thử qzx${run}.`);
    await cskh.getByLabel('Hiệu lực từ', { exact: true }).fill('2026-01-01');
    await save(cskh, 1);
    await expect(row(cskh, 1)).toContainText('Chờ BQL duyệt');
    await expect(row(cskh, 1)).toContainText('Toàn dự án');
    await expect(
      cskh.getByRole('button', { name: `Xem và duyệt ${code} phiên bản 1` }),
    ).toHaveCount(0);

    const bql = await c.as('bql');
    await openDocuments(bql);
    await bql.getByRole('button', { name: `Xem và duyệt ${code} phiên bản 1` }).click();
    await expect(bql.getByRole('region', { name: 'Nội dung tài liệu' })).toContainText(`qzx${run}`);
    await bql.getByRole('button', { name: 'Duyệt phiên bản này', exact: true }).click();
    await expect(bql.getByText(`Đã duyệt ${code} phiên bản 1.`)).toBeVisible();
    await expect(row(bql, 1)).toContainText('Đã duyệt');

    await openDocuments(cskh);
    await cskh.getByRole('button', { name: `Soạn phiên bản mới từ ${code} phiên bản 1` }).click();
    await cskh.getByLabel('Hiệu lực từ', { exact: true }).fill('2026-01-01');
    await save(cskh, 2);
    await expect(row(cskh, 2)).toContainText('Chờ BQL duyệt');
    await expect(row(cskh, 1)).toContainText('Đã duyệt');

    expect(c.problems).toEqual([]);
  } finally {
    await c.close();
  }
});
