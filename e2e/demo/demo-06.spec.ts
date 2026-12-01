// DEMO-06 (success-criteria §3): correction after issue. No collection → replacement notice;
// collected → adjustment entry; then the audit log. SC-107, SC-108, SC-114 / FR-PAY-09, FR-PAY-12.
import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { api, call, cast, ensureIssued, list, openMenu, photo, todayVn, unit } from './helpers';

test.setTimeout(180_000);
test.use({ actionTimeout: 15_000 });

interface Summary {
  id: string;
  unit_id: string;
  status: string;
  total_vnd: number;
}

/** Clicks "Tải thêm" until the wanted control is on screen (the lists page at 20…50 rows). */
async function reveal(page: Page, name: string) {
  const wanted = page.getByRole('button', { name, exact: true });
  const more = page.getByRole('button', { name: 'Tải thêm' });
  await expect(wanted.or(more).first()).toBeVisible();
  while (!(await wanted.isVisible())) {
    await more.click();
    await expect(wanted.or(more).first()).toBeVisible();
  }
  return wanted;
}

test('DEMO-06 correction after issue', async ({ browser }) => {
  const c = cast(browser);
  try {
    const run = randomUUID().slice(0, 8);
    const { period, batch } = await ensureIssued(c, 'A');
    const acc = await c.as('ketoan');
    const bql = await c.as('bql');
    const free = await unit(acc, 'A-0102');
    const paid = await unit(acc, 'A-0103');
    const notices = await list<Summary>(acc, `/fee-notices?batch_id=${batch.id}`);
    const noticeOf = (unitId: string) =>
      notices.find((n) => n.unit_id === unitId && n.status === 'issued')!;
    const old = noticeOf(free.id);
    const collected = noticeOf(paid.id);

    // ---- branch 1: nothing collected → replace and issue again ------------------------------------
    await openMenu(acc, 'Thay thế thông báo phí');
    await acc.getByLabel('Kỳ thanh toán').selectOption(period.id);
    await acc.getByLabel('Tòa nhà').selectOption(free.building_id);
    const made = acc.waitForResponse(
      (r) => r.url().endsWith(`/fee-notices/${old.id}/replacement`) && r.status() < 300,
    );
    await (await reveal(acc, `Lập thay thế #${old.id}`)).click();
    const draftId = ((await (await made).json()) as { id: string }).id;
    const draft = acc.getByRole('region', { name: `Bản thay thế #${draftId}` });
    await draft.getByLabel('Khoản cần sửa').selectOption({ label: 'Phí quản lý' });
    await draft.getByLabel('Số tiền đúng (đồng)').fill('600000');
    await draft.getByLabel(/^Lý do sửa/).fill('Sai đơn giá phí quản lý (tổng hợp)');
    await draft.getByRole('button', { name: 'Lưu số tiền', exact: true }).click();
    await expect(draft.getByText('Đã lưu số tiền mới.')).toBeVisible();
    await draft.getByRole('button', { name: 'Trình duyệt', exact: true }).click();
    await expect(draft.getByText('Đã trình.')).toBeVisible();

    await openMenu(bql, 'Thay thế thông báo phí');
    await bql.getByLabel('Kỳ thanh toán').selectOption(period.id);
    await bql.getByLabel('Tòa nhà').selectOption(free.building_id);
    await (await reveal(bql, `Mở bản #${draftId}`)).click();
    const checked = bql.getByRole('region', { name: `Bản thay thế #${draftId}` });
    await checked.getByRole('button', { name: 'Xác nhận đã kiểm', exact: true }).click();
    await expect(checked.getByText('Đã kiểm.')).toBeVisible();
    await checked.getByRole('button', { name: 'Duyệt', exact: true }).click();
    await expect(checked.getByText('Đã duyệt.', { exact: true })).toBeVisible();
    await checked.getByRole('button', { name: 'Phát hành', exact: true }).click();
    await expect(checked.getByText('Đã phát hành bản thay thế.')).toBeVisible();
    await expect
      .poll(async () => (await api<Summary>(acc, 'GET', `/fee-notices/${old.id}`)).status)
      .toBe('replaced');

    // ---- branch 2: collected → replacement refused, adjustment entry instead ----------------------
    await api(acc, 'POST', '/payments', {
      unit_id: paid.id,
      building_id: paid.building_id,
      amount_vnd: 200_000,
      method: 'cash',
      reference_no: `DEMO06-${run}`,
      received_date: todayVn(),
    });
    const owedBefore = (
      await api<{ receivable_vnd: number }>(acc, 'GET', `/units/${paid.id}/credit`)
    ).receivable_vnd;
    // SC-108: a collected notice cannot be replaced, and the screen says why.
    await openMenu(acc, 'Thay thế thông báo phí');
    await acc.getByLabel('Kỳ thanh toán').selectOption(period.id);
    await acc.getByLabel('Tòa nhà').selectOption(paid.building_id);
    await (await reveal(acc, `Lập thay thế #${collected.id}`)).click();
    await expect(acc.getByRole('alert')).toContainText(/thu/i);
    const refused = await call(acc, 'GET', `/fee-notices/${collected.id}`);
    expect((refused.body as Summary).status).toBe('issued');

    await openMenu(acc, 'Điều chỉnh và hoàn tiền');
    const form = acc.getByRole('form', { name: 'Lập đề nghị' });
    await form.getByLabel('Tòa nhà').selectOption(paid.building_id);
    await form.getByLabel('Căn', { exact: true }).selectOption(paid.id);
    await form.getByLabel('Thông báo phí đã phát hành').selectOption(collected.id);
    await form.getByLabel('Số tiền điều chỉnh (đồng)').fill('50000');
    await form.getByLabel(/^Lý do/).fill('Sai đơn giá, đã thu một phần (tổng hợp)');
    await form.getByLabel('Chứng cứ (bắt buộc)').setInputFiles(photo());
    const requested = acc.waitForResponse(
      (r) => r.url().endsWith('/adjustments') && r.request().method() === 'POST',
    );
    await form.getByRole('button', { name: 'Gửi đề nghị', exact: true }).click();
    const adjustment = (await (await requested).json()) as { id: string; status: string };
    await expect(acc.getByText(/Đã gửi đề nghị, chờ người khác duyệt/)).toBeVisible();
    // The maker is offered no approval (SC-107).
    await expect(
      acc.getByRole('button', { name: `Duyệt đề nghị #${adjustment.id}`, exact: true }),
    ).toHaveCount(0);

    await openMenu(bql, 'Điều chỉnh và hoàn tiền');
    await bql.getByRole('button', { name: `Duyệt đề nghị #${adjustment.id}`, exact: true }).click();
    await expect(bql.getByText('Đã duyệt bước hiện tại.')).toBeVisible();
    await expect(
      bql.getByRole('listitem').filter({ hasText: `#${adjustment.id} · Điều chỉnh` }),
    ).toContainText('Đã duyệt và ghi sổ');
    expect(
      (await api<{ receivable_vnd: number }>(acc, 'GET', `/units/${paid.id}/credit`))
        .receivable_vnd,
    ).toBe(owedBefore - 50_000);
    // The issued notice itself is untouched.
    expect((await api<Summary>(acc, 'GET', `/fee-notices/${collected.id}`)).total_vnd).toBe(
      collected.total_vnd,
    );

    // ---- audit trail ------------------------------------------------------------------------------
    await openMenu(bql, 'Nhật ký thao tác');
    await bql.getByLabel('Hành động').fill('');
    await bql.getByRole('button', { name: 'Tra cứu', exact: true }).click();
    const log = bql.getByRole('table', { name: 'Nhật ký trong phạm vi được cấp' });
    await expect(log).toContainText(/adjustment/);
    await expect(log).toContainText(/fee_notice/);

    expect(c.problems).toEqual([]);
  } finally {
    await c.close();
  }
});
