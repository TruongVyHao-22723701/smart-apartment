// DEMO-01 (success-criteria §3): one whole fee period.
// SC-101, SC-103…108, SC-113, SC-114 / FR-RES-02, FR-MTR-02, FR-MTR-07, FR-FEE-*, FR-PAY-*,
// FR-DEBT-*, FR-NTF-*, FR-RPT-*.
import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { api, building, cast, ensureReading, openMenu, period, photo, unit } from './helpers';

test.setTimeout(180_000);
test.use({ actionTimeout: 15_000 });

test('DEMO-01 one fee period from residency to debt report', async ({ browser }) => {
  const c = cast(browser);
  try {
    const run = randomUUID().slice(0, 8);

    // ---- 1. declare a resident (maker ≠ approver) -----------------------------------------------
    const cskh = await c.as('cskh');
    const name = `Cư dân tổng hợp ${run}`;
    await openMenu(cskh, 'Hồ sơ căn và cư trú');
    await cskh.getByRole('button', { name: 'Cá nhân', exact: true }).click();
    await cskh.getByRole('button', { name: 'Tạo cá nhân', exact: true }).click();
    await cskh.getByLabel('Họ tên', { exact: true }).fill(name);
    await cskh.getByRole('button', { name: 'Xác nhận', exact: true }).click();
    await expect(cskh.getByText('Máy chủ đã lưu thay đổi.')).toBeVisible();
    await cskh.getByLabel('Tìm họ tên').fill(name);
    await cskh.getByRole('button', { name: 'Lọc', exact: true }).click();
    const personCell = cskh.getByRole('cell', { name: new RegExp(`^#\\d+ · ${name}$`) });
    await expect(personCell).toBeVisible();
    const personId = /#(\d+)/.exec(await personCell.innerText())![1]!;

    await cskh.getByRole('button', { name: 'Căn hộ', exact: true }).click();
    await cskh.getByLabel('Tòa', { exact: true }).selectOption({ label: 'Tòa A (tổng hợp)' });
    await cskh.getByLabel('Tầng', { exact: true }).fill('3');
    await cskh.getByRole('button', { name: 'Lọc', exact: true }).click();
    await cskh.getByRole('button', { name: 'A-0302', exact: true }).click();
    await cskh.getByRole('button', { name: 'Tạo quan hệ cư trú', exact: true }).click();
    await cskh.getByLabel('Mã cá nhân', { exact: true }).fill(personId);
    await cskh.getByLabel('Loại quan hệ', { exact: true }).selectOption('owner');
    await cskh.getByLabel('Từ ngày', { exact: true }).fill('2026-01-01');
    const created = cskh.waitForResponse(
      (r) => r.url().endsWith('/residencies') && r.request().method() === 'POST',
    );
    await cskh.getByRole('button', { name: 'Xác nhận', exact: true }).click();
    const relation = (await (await created).json()) as { id: string; status: string };
    expect(relation.status).toBe('pending');

    const bql = await c.as('bql');
    await openMenu(bql, 'Hồ sơ căn và cư trú');
    await bql.getByRole('button', { name: `Duyệt #${relation.id}`, exact: true }).click();
    await bql.getByRole('button', { name: 'Xác nhận', exact: true }).click();
    await expect(bql.getByText('Máy chủ đã lưu thay đổi.')).toBeVisible();

    // ---- 2. water readings with photos; a decreasing reading is blocked --------------------------
    const baseline = await period(c, 3);
    await ensureReading(c, 'WM-A-0101', baseline, 100);
    await ensureReading(c, 'WM-A-0102', baseline, 100);
    await ensureReading(c, 'WM-A-MASTER', baseline, 1000);
    const billed = await period(c, 2);

    const tech = await c.as('kythuat.toa-a');
    await openMenu(tech, 'Chỉ số nước');
    await tech.getByLabel('Kỳ thanh toán').selectOption(billed.id);
    const meterSelect = tech.getByLabel('Đồng hồ', { exact: true });
    const value = tech.getByLabel('Số đọc (m³)', { exact: true });
    const picture = tech.getByLabel('Ảnh đồng hồ (bắt buộc)');
    const save = tech.getByRole('button', { name: 'Lưu chỉ số', exact: true });
    await expect(tech.getByLabel('Ngày đo')).toHaveValue(billed.cutoff_date);
    await meterSelect.selectOption({ label: 'Căn · WM-A-0101' });
    await value.fill('90');
    await picture.setInputFiles(photo());
    await save.click();
    await expect(tech.getByRole('alert')).toContainText('Số đọc nhỏ hơn kỳ trước');
    await value.fill('115');
    await save.click();
    await expect(tech.getByText('Đã lưu chỉ số')).toBeVisible();
    await expect(tech.getByText(/tiêu thụ 15 m³/)).toBeVisible();
    // The next entry starts clean: the previous photo is not left on screen as if it were chosen.
    await expect(tech.getByRole('img', { name: 'Ảnh đã chọn, chưa tải lên' })).toHaveCount(0);
    for (const [serial, m3] of [
      ['Căn · WM-A-0102', '112'],
      ['Tổng · WM-A-MASTER', '1040'],
    ] as const) {
      await meterSelect.selectOption({ label: serial });
      await value.fill(m3);
      await picture.setInputFiles(photo());
      await save.click();
      await expect(value).toHaveValue('');
    }

    const acc = await c.as('ketoan');
    await openMenu(acc, 'Chỉ số nước');
    await acc.getByLabel('Kỳ thanh toán').selectOption(billed.id);
    // Project-wide role: all 122 meters must be selectable, and every reading must be named.
    await expect(
      acc.getByLabel('Đồng hồ', { exact: true }).getByRole('option', { name: 'Căn · WM-B-1006' }),
    ).toBeAttached();
    await expect(acc.getByRole('paragraph').filter({ hasText: 'Căn · WM-A-0102' })).toBeVisible();
    await acc.getByRole('button', { name: 'Đề nghị khóa chỉ số', exact: true }).click();
    await expect(acc.getByText('Đã gửi đề nghị khóa chỉ số')).toBeVisible();
    await openMenu(bql, 'Chỉ số nước');
    await bql.getByLabel('Kỳ thanh toán').selectOption(billed.id);
    await bql.getByRole('button', { name: 'Duyệt khóa chỉ số', exact: true }).click();
    await expect(bql.getByText('Đã duyệt khóa chỉ số')).toBeVisible();
    await expect(bql.getByText('Đã khóa', { exact: true }).first()).toBeVisible();

    // ---- 3. draft, submit, review, approve, issue -------------------------------------------------
    const towerA = await building(bql, 'A');
    const flat = await unit(bql, 'A-0101');
    await openMenu(acc, 'Thông báo phí');
    await acc.getByLabel('Kỳ thanh toán').selectOption(billed.id);
    await acc.getByLabel('Tòa nhà').selectOption(towerA.id);
    const draftAnswer = acc.waitForResponse(
      (r) => r.url().endsWith('/fee-notices/draft-batch') && r.request().method() === 'POST',
    );
    await acc.getByRole('button', { name: 'Lập dự thảo thông báo phí', exact: true }).click();
    const batchId = ((await (await draftAnswer).json()) as { batch_id: string }).batch_id;
    await expect(acc.getByText('Đã lập xong dự thảo.')).toBeVisible({ timeout: 60_000 });
    await acc.getByRole('button', { name: 'Sửa căn A-0101', exact: true }).click();
    const notice = acc.getByRole('region', { name: 'Thông báo căn A-0101' });
    // SC-104: 68.50 m² × 9 500 and 15 m³ in tiers (10 × 6 000 + 5 × 7 500), one line each.
    await expect(notice.getByText('650.750 ₫')).toBeVisible();
    await expect(notice.getByText('97.500 ₫')).toBeVisible();
    await expect(notice.getByText('Tổng: 748.250 ₫')).toBeVisible();
    await acc.getByRole('button', { name: 'Trình lô', exact: true }).click();
    await expect(acc.getByText('Đã trình lô')).toBeVisible();

    await openMenu(bql, 'Thông báo phí');
    await bql.getByLabel('Kỳ thanh toán').selectOption(billed.id);
    await bql.getByLabel('Tòa nhà').selectOption(towerA.id);
    await bql.getByRole('button', { name: `Xem lô #${batchId}`, exact: true }).click();
    await bql.getByRole('button', { name: 'Xác nhận đã kiểm', exact: true }).click();
    await expect(bql.getByText('Đã kiểm lô')).toBeVisible();
    await bql.getByRole('button', { name: 'Duyệt lô', exact: true }).click();
    await expect(bql.getByText('Đã duyệt lô')).toBeVisible();
    // BQT approval is off in the seed configuration, so the batch is ready to issue.
    await bql.getByRole('button', { name: 'Phát hành', exact: true }).click();
    await expect(bql.getByText('Trạng thái: Đã phát hành')).toBeVisible({ timeout: 60_000 });
    // SC-105: an issued notice is locked.
    await openMenu(acc, 'Thông báo phí');
    await acc.getByLabel('Kỳ thanh toán').selectOption(billed.id);
    await acc.getByLabel('Tòa nhà').selectOption(towerA.id);
    await acc.getByRole('button', { name: `Xem lô #${batchId}`, exact: true }).click();
    await acc.getByRole('button', { name: 'Xem căn A-0101', exact: true }).click();
    await expect(notice.getByText('Tổng: 748.250 ₫')).toBeVisible();
    await expect(notice.getByRole('button', { name: 'Lưu chỉnh sửa' })).toHaveCount(0);

    // finding QA-02: the BQT representative gets 403 on the period and building lists, so the
    // screen offers no batch to open or approve. Read it over the API until that is fixed.
    const bqt = await c.as('bqt');
    await openMenu(bqt, 'Thông báo phí');
    await expect(bqt.getByRole('alert').first()).toContainText('không có quyền', {
      ignoreCase: true,
    });
    expect((await api<{ status: string }>(bqt, 'GET', `/fee-batches/${batchId}`)).status).toBe(
      'issued',
    );

    // ---- 4. the resident sees it ------------------------------------------------------------------
    const resident = await c.as('cudan');
    await openMenu(resident, 'Thông báo phí của tôi');
    await resident.getByRole('button', { name: /^Xem chi tiết kỳ / }).click();
    const detail = resident.getByRole('region', { name: 'Chi tiết thông báo phí' });
    await expect(detail.getByText('Tổng cộng: 748.250 ₫')).toBeVisible();
    await expect(detail.getByText(/không phải hóa đơn thuế/).first()).toBeVisible();

    // ---- 5. partial receipt, remaining debt -------------------------------------------------------
    await openMenu(acc, 'Ghi thu');
    await acc.getByLabel('Tòa nhà').selectOption(towerA.id);
    await acc.getByLabel('Căn', { exact: true }).selectOption(flat.id);
    await acc.getByLabel('Số tiền (đồng)').fill('500000');
    await acc.getByLabel('Hình thức').selectOption('bank_transfer');
    await acc.getByLabel('Số tham chiếu (bắt buộc)').fill(`DEMO01-${run}`);
    await acc.getByRole('button', { name: 'Ghi thu', exact: true }).click();
    const receipt = acc.getByRole('region', { name: 'Biên nhận' });
    await expect(receipt.getByText(/Đã ghi thu · Biên nhận/)).toBeVisible();
    await expect(receipt.getByText(/Còn nợ: 248\.250\s₫/)).toBeVisible();
    // SC-107: a recorded receipt offers neither edit nor delete.
    await expect(acc.getByRole('button', { name: /^(Sửa|Xóa)/ })).toHaveCount(0);

    await openMenu(resident, 'Công nợ và biên nhận');
    await expect(resident.getByRole('definition').first()).toHaveText('248.250 ₫');
    await expect(resident.getByRole('table', { name: 'Biên nhận của căn' })).toContainText(
      '500.000 ₫',
    );

    // ---- 6. reminder ------------------------------------------------------------------------------
    await openMenu(acc, 'Công nợ');
    await acc.getByLabel('Tòa nhà').selectOption(towerA.id);
    await acc.getByLabel('Xem công nợ của căn').selectOption(flat.id);
    await expect(acc.getByRole('region', { name: 'Công nợ của căn' })).toContainText('248.250 ₫');
    const started = Date.now();
    await acc.getByRole('button', { name: 'Chạy nhắc nợ', exact: true }).click();
    await expect(acc.getByText(/Đã nhắc \d+ căn/)).toBeVisible({ timeout: 60_000 });
    console.log(`reminder run ${Date.now() - started} ms`);
    // The daily schedule may have reminded first, so the proof is the notice the resident received.
    await expect
      .poll(
        async () =>
          JSON.stringify(await api<unknown>(resident, 'GET', '/me/notifications?limit=50')),
        { timeout: 30_000 },
      )
      .toMatch(/nợ|quá hạn/i);
    await openMenu(resident, 'Thông báo của tôi');
    await expect(resident.getByText(/nợ|quá hạn/i).first()).toBeVisible();

    // ---- 7. debt report and export, audit trail ---------------------------------------------------
    await expect(
      acc.getByRole('table', { name: 'Tuổi nợ' }).getByRole('cell', { name: 'A-0101' }),
    ).toBeVisible();
    await openMenu(acc, 'Báo cáo vận hành');
    await expect(acc.getByRole('table', { name: 'Công nợ theo tuổi nợ' })).toBeVisible();
    const download = acc.waitForEvent('download');
    await acc.getByRole('button', { name: 'Tải CSV', exact: true }).click();
    expect((await download).suggestedFilename()).toMatch(/\.csv$/);

    await openMenu(bql, 'Nhật ký thao tác');
    await bql.getByRole('button', { name: 'Tra cứu', exact: true }).click();
    await expect(bql.getByRole('table', { name: 'Nhật ký trong phạm vi được cấp' })).toBeVisible();

    expect(c.problems).toEqual([]);
  } finally {
    await c.close();
  }
});
