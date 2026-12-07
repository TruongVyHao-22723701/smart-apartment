// DEMO-AN (pivot 07/12, plan §I, spec §8 AC-01, AC-05, AC-13): the head of the management board reads the
// operations overview on the simulated data, finds the leaking flat A-0101 through the heatmap and the
// anomaly table, and that flat's resident sees the same facts about their own home. Read-only: the
// ticket-from-flag action (AC-06) is covered by unit tests, so this spec leaves no data behind.
import { expect, test } from '@playwright/test';
import { cast, openMenu } from './helpers';

test.setTimeout(120_000);
test.use({ actionTimeout: 15_000 });

test('DEMO-AN analytics overview, flagged flat and resident usage', async ({ browser }) => {
  const c = cast(browser);
  try {
    // ---- AC-01: seven KPI cards with arrows and the "simulated data" label -------------------------
    const bql = await c.as('bql');
    await openMenu(bql, 'Tổng quan vận hành');
    await expect(bql.getByRole('heading', { name: 'Tổng quan vận hành', level: 1 })).toBeVisible();
    await expect(bql.getByText('Dữ liệu giả lập').first()).toBeVisible();
    await bql.getByLabel('Kỳ', { exact: true }).selectOption('2026-11');
    const cards = bql.getByRole('list', { name: 'Bảy chỉ số chính' }).getByRole('listitem');
    await expect(cards).toHaveCount(7);
    await expect(cards.filter({ hasText: /[▲▼→]/ }).first()).toBeVisible();

    // ---- AC-05: the real flag of A-0101 is in the anomaly table, a suggestion is marked as such -----
    const table = bql.getByRole('region', { name: 'Căn và tòa cần kiểm tra' });
    await expect(table.getByRole('row', { name: /A-0101/ }).first()).toContainText('Cờ');

    // ---- the heatmap cell of the flat opens its detail -----------------------------------------------
    await bql.getByRole('button', { name: /^A-0101: .*cảnh báo$/ }).click();
    await expect(bql).toHaveURL(/\/analytics\/units\/\d+/);
    await expect(bql.getByRole('heading', { name: 'Căn A-0101', level: 1 })).toBeVisible();
    await expect(bql.getByRole('img', { name: /^Nước căn A-0101, \d+ kỳ/ })).toBeVisible();

    // ---- AC-13: the resident of A-0101 sees the figure, both comparisons, the badge and the sentence -
    const resident = await c.as('cudan');
    await openMenu(resident, 'Điện nước của tôi');
    await expect(
      resident.getByRole('heading', { name: /Điện nước của tôi · A-0101/ }),
    ).toBeVisible();
    await expect(resident.getByText('Dữ liệu giả lập').first()).toBeVisible();
    await expect(resident.getByText(/so với cùng kỳ/)).toBeVisible();
    await expect(resident.getByRole('listitem', { current: true })).toContainText('Cao');
    await expect(resident.getByText(/kiểm tra rò rỉ/i).first()).toBeVisible();
    expect(c.problems).toEqual([]);
  } finally {
    await c.close();
  }
});
