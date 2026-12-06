// DEMO-09 (PAY-01, CR-006): the resident pays the whole open debt by VietQR. The system admin's bank
// simulator stands in for SePay (provider mock); the match job books the receipt, the debt goes to zero and
// the resident sees the receipt without any staff step. FR-PAY-19…22.
import { expect, test } from '@playwright/test';
import { api, cast, ensureIssued, openMenu, photo } from './helpers';

test.setTimeout(180_000);
test.use({ actionTimeout: 15_000 });

interface Intent {
  id: string;
  code: string;
  amount_vnd: number;
  status: string;
  receipt_no: string | null;
}

test('DEMO-09 resident pays by VietQR', async ({ browser }) => {
  const c = cast(browser);
  try {
    // The resident's flat (A-0101) has debt once the m-2 batch is issued; other specs may have paid part.
    await ensureIssued(c, 'A');

    // ---- 1. the resident asks for a QR covering every open period ---------------------------------
    const resident = await c.as('cudan');
    await openMenu(resident, 'Công nợ và biên nhận');
    const pay = resident.getByRole('button', { name: 'Thanh toán bằng QR', exact: true });
    await expect(pay.first()).toBeVisible();
    // The last period has the latest due date: its amount covers all open debt up to it.
    const created = resident.waitForResponse(
      (r) => r.request().method() === 'POST' && r.url().endsWith('/payment-intents'),
    );
    await pay.last().click();
    const response = await created;
    expect(response.status()).toBe(200);
    const intent = (await response.json()) as Intent;
    expect(intent.status).toBe('pending');
    expect(intent.code).toMatch(/^SA[0-9A-Z]{8}$/);
    await expect(resident.getByRole('img', { name: /^Mã VietQR chuyển/ })).toBeVisible();
    await expect(resident.getByText(intent.code, { exact: true })).toBeVisible();
    // P0-5 (D-171): "Tôi đã chuyển" now reports the transfer with proof; nothing is booked by it.
    await resident.getByRole('button', { name: /^Tôi đã chuyển/ }).click();
    await resident.getByLabel('Minh chứng chuyển khoản').setInputFiles(photo());
    await resident.getByRole('button', { name: 'Gửi báo chuyển khoản', exact: true }).click();
    await expect(resident.getByText(/^Đã gửi báo chuyển khoản/).first()).toBeVisible();

    // ---- 2. the bank (simulated by the system admin) reports the transfer -------------------------
    const admin = await c.as('sysadmin');
    await openMenu(admin, 'Cổng thanh toán QR');
    await admin.getByLabel('Mã thanh toán (nội dung chuyển khoản)').fill(intent.code);
    await admin.getByLabel('Số tiền (đ)').fill(String(intent.amount_vnd));
    await admin.getByRole('button', { name: 'Giả lập', exact: true }).click();
    await expect(admin.getByText(/Đã giả lập tiền vào/)).toBeVisible();

    // ---- 3. booked automatically: receipt shown, debt zero ----------------------------------------
    const done = resident.getByText(/^Đã ghi nhận .*, biên nhận \S+\.$/);
    await expect(done).toBeVisible({ timeout: 60_000 });
    const receiptNo = /biên nhận (\S+)\.$/.exec((await done.textContent()) ?? '')![1]!;
    await expect(resident.getByRole('definition').first()).toHaveText(/^0\s₫$/);
    await expect(resident.getByRole('table', { name: 'Biên nhận của căn' })).toContainText(
      receiptNo,
    );

    // ---- 4. the same code cannot be paid twice: a repeat goes to the accountant's queue -----------
    await admin.getByLabel('Mã thanh toán (nội dung chuyển khoản)').fill(intent.code);
    await admin.getByLabel('Số tiền (đ)').fill(String(intent.amount_vnd));
    await admin.getByRole('button', { name: 'Giả lập', exact: true }).click();
    await expect(admin.getByText(/Đã giả lập tiền vào/)).toBeVisible();
    const acc = await c.as('ketoan');
    await expect
      .poll(
        async () =>
          (
            await api<{ items: { code: string | null; reason: string | null }[] }>(
              acc,
              'GET',
              '/payment-exceptions?status=exception&limit=50',
            )
          ).items.find((e) => e.code === intent.code)?.reason,
        { timeout: 30_000 },
      )
      .toBe('DUPLICATE');
    await openMenu(acc, 'Ngoại lệ chuyển khoản QR');
    await expect(
      acc.getByRole('table', { name: 'Giao dịch chuyển khoản QR' }).getByText(intent.code).first(),
    ).toBeVisible();

    expect(c.problems).toEqual([]);
  } finally {
    await c.close();
  }
});
