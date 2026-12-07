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
    // ---- AC-01: the main figures with arrows and the "simulated data" label -------------------------
    const bql = await c.as('bql');
    await openMenu(bql, 'Tổng quan vận hành');
    await expect(bql.getByRole('heading', { name: 'Tổng quan vận hành', level: 1 })).toBeVisible();
    await expect(bql.getByText('Dữ liệu giả lập').first()).toBeVisible();
    // The simulated data (A-0101, 24 months) comes from `npm run seed:demo`. The e2e database has the base seed
    // only, because seed:demo fills the units that DEMO-01/06/07 need empty: without the data the screens are
    // covered by the unit tests and this spec stops here, visibly skipped, instead of failing on missing rows.
    await bql.waitForLoadState('networkidle');
    const month = bql.getByLabel('Tháng xem số liệu');
    const hasSim = (await month.locator('option[value="2026-11"]').count()) > 0;
    test.skip(!hasSim, 'needs the simulated data of seed:demo (not in the e2e database)');
    await month.selectOption('2026-11');
    // UX-2 (D-190): three tabs; "Tổng quan" is open first and holds the figures, the notice and the table.
    const tabs = bql.getByRole('tablist', { name: 'Các phần của trang' });
    await expect(tabs.getByRole('tab')).toHaveText(['Tổng quan', 'Từng căn', 'Xu hướng']);
    await expect(tabs.getByRole('tab', { name: 'Tổng quan' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    // UX-1 (D-189): four main figures first, the other figures in a second list below.
    const cards = bql.getByRole('list', { name: 'Bốn số liệu chính' }).getByRole('listitem');
    await expect(cards).toHaveCount(4);
    await expect(bql.getByRole('list', { name: 'Số liệu khác' })).toBeVisible();
    await expect(bql.getByText(/Số liệu mới nhất đã khóa sổ: tháng 11\/2026/)).toBeVisible();
    const allCards = bql.locator('#chi-so-chinh li');
    await expect(allCards.filter({ hasText: /[▲▼→]/ }).first()).toBeVisible();
    // Plain words: each card says what to compare with, and the page opens with the sentences to notice.
    await expect(cards.first()).toContainText('Cảnh báo đang mở');
    // The notice names the flats in one line and points to the table instead of repeating its rows.
    const notice = bql.getByRole('region', { name: 'Điều đáng chú ý tháng này' });
    await expect(notice).toContainText('A-0101');
    await expect(notice.getByRole('link', { name: 'Xem chi tiết' }).first()).toBeVisible();
    await expect(cards.first().getByText('Số liệu này là gì?')).toBeVisible();

    // ---- AC-05: the real flag of A-0101 is in the anomaly table, a suggestion is marked as such -----
    // (the table is in the open tab, so no tab is chosen first)
    const table = bql.getByRole('region', { name: 'Căn và tòa cần kiểm tra' });
    await expect(table.getByRole('row', { name: /A-0101/ }).first()).toContainText('Cảnh báo');

    // UX-5: the debt card opens the debt list.
    await expect(
      bql
        .getByRole('list', { name: 'Số liệu khác' })
        .getByRole('link', { name: 'Tổng tiền còn nợ' }),
    ).toHaveAttribute('href', '/debts');

    // ---- the trend tab: the loss is a line with the 20% mark (UX-4) ---------------------------------
    await tabs.getByRole('tab', { name: 'Xu hướng' }).click();
    await expect(bql).toHaveURL(/[?&]tab=xu-huong/);
    await expect(
      bql.getByRole('img', { name: /^Phần trăm nước thất thoát của tòa/ }),
    ).toBeVisible();

    // ---- the heatmap cell of the flat opens its detail -----------------------------------------------
    await tabs.getByRole('tab', { name: 'Từng căn' }).click();
    await expect(bql).toHaveURL(/[?&]tab=tung-can/);
    await bql.getByRole('button', { name: /^A-0101: .*cảnh báo$/ }).click();
    await expect(bql).toHaveURL(/\/analytics\/units\/\d+/);
    await expect(bql.getByRole('heading', { name: 'Căn A-0101', level: 1 })).toBeVisible();
    await expect(bql.getByRole('img', { name: /^Nước căn A-0101, \d+ tháng/ })).toBeVisible();

    // ---- AC-13: the resident of A-0101 sees the figure, both comparisons, the badge and the sentence -
    const resident = await c.as('cudan');
    await openMenu(resident, 'Điện nước của tôi');
    await expect(
      resident.getByRole('heading', { name: /Điện nước của tôi · A-0101/ }),
    ).toBeVisible();
    await expect(resident.getByText('Dữ liệu giả lập').first()).toBeVisible();
    await expect(resident.getByText(/so với cùng tháng năm ngoái/).first()).toBeVisible();
    await expect(resident.locator('li[aria-current="true"]')).toContainText('Cao');
    await expect(resident.getByText(/kiểm tra rò rỉ/i).first()).toBeVisible();
    expect(c.problems).toEqual([]);
  } finally {
    await c.close();
  }
});
