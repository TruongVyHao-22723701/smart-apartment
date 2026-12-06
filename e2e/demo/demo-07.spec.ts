// DEMO-07 (success-criteria §3): moving in the middle of a period. End the residency → app, QR and
// card rights are withdrawn → new residency → the debt stays with the flat. SC-102, SC-115.
import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { api, call, cast, ensureIssued, list, openMenu, todayVn, unit } from './helpers';

test.setTimeout(180_000);
test.use({ actionTimeout: 15_000 });

const dayBefore = (iso: string) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

test('DEMO-07 move out and in during a period', async ({ browser }) => {
  const c = cast(browser);
  const own = await browser.newContext({
    baseURL: process.env.E2E_BASE_URL,
    ignoreHTTPSErrors: true,
    timezoneId: 'Asia/Ho_Chi_Minh',
  });
  try {
    const run = randomUUID().slice(0, 8);
    await ensureIssued(c, 'A');
    const sys = await c.as('sysadmin');
    const cskh = await c.as('cskh');
    const bql = await c.as('bql');
    const acc = await c.as('ketoan');
    const flat = await unit(cskh, 'A-0201');
    const debtOf = async () =>
      (await api<{ receivable_vnd: number }>(acc, 'GET', `/units/${flat.id}/credit`))
        .receivable_vnd;
    const debt = await debtOf();
    expect(debt).toBeGreaterThan(0);

    // ---- background: the resident who is about to leave, with an account of their own -------------
    const person = await api<{ id: string }>(cskh, 'POST', '/persons', {
      full_name: `Người chuyển đi tổng hợp ${run}`,
    });
    const old = await api<{ id: string }>(cskh, 'POST', '/residencies', {
      person_id: person.id,
      unit_id: flat.id,
      type: 'owner',
      valid_from: '2026-01-01',
    });
    await api(bql, 'POST', `/residencies/${old.id}/approve`);
    const login = `demo07.${run}@example.test`;
    const { account } = await api<{ account: { id: string } }>(sys, 'POST', '/accounts', {
      person_id: person.id,
      login_id: login,
    });
    const { temporary_password } = await api<{ temporary_password: string }>(
      sys,
      'PATCH',
      `/accounts/${account.id}`,
      { reset_password: true },
    );
    const leaver = await own.newPage();
    leaver.on('pageerror', (error) => c.problems.push(`leaver: ${error.message}`));
    leaver.on('response', (r) => {
      if (r.status() >= 500) c.problems.push(`leaver: ${r.status()} ${r.url()}`);
    });
    const password = `Demo-07 ${randomUUID()}`;
    await leaver.goto('/login');
    await leaver.getByLabel('Tên đăng nhập').fill(login);
    await leaver.getByLabel('Mật khẩu', { exact: true }).fill(temporary_password);
    await leaver.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await leaver.getByLabel('Mật khẩu hiện tại', { exact: true }).fill(temporary_password);
    await leaver.getByLabel('Mật khẩu mới', { exact: true }).fill(password);
    await leaver.getByLabel('Nhập lại mật khẩu mới', { exact: true }).fill(password);
    await leaver.getByRole('button', { name: 'Đổi mật khẩu', exact: true }).click();
    await expect(leaver.getByRole('button', { name: 'Đăng xuất', exact: true })).toBeVisible();

    // The leaver holds a vehicle with a card and a guest QR.
    const plate = `30A-${run.slice(0, 5).toUpperCase()}`;
    // A resident added through the app gets the resident shell (QA-11). Register over the API.
    await expect(
      leaver.getByRole('heading', { name: 'Trang chủ · Cư dân', exact: true }),
    ).toBeVisible();
    await api(leaver, 'POST', '/vehicles', {
      unit_id: flat.id,
      vehicle_type: 'motorbike',
      plate_no: plate,
    });
    await openMenu(cskh, 'Xe và thẻ');
    const row = cskh.getByRole('row').filter({ hasText: plate });
    await row.getByRole('button', { name: 'Duyệt', exact: true }).click();
    await expect(cskh.getByText('Đã duyệt xe')).toBeVisible();
    const showStatus = async (status: string) => {
      const filter = cskh.locator('form').filter({ has: cskh.getByLabel('Trạng thái') });
      await filter.getByLabel('Trạng thái').selectOption(status);
      await filter.getByRole('button').click();
    };
    await showStatus('active');
    await row.getByLabel('Số thẻ').fill(`THE-${run}`);
    await row.getByRole('button', { name: 'Cấp thẻ', exact: true }).click();
    await expect(cskh.getByText('Đã cấp thẻ')).toBeVisible();
    const pass = await api<{ id: string; status: string }>(leaver, 'POST', '/access-passes', {
      unit_id: flat.id,
      kind: 'guest',
      valid_hours: 24,
      uses: 1,
    });
    expect(pass.status).toBe('active');

    // ---- 1. end the residency ---------------------------------------------------------------------
    const openFlat = async () => {
      await openMenu(cskh, 'Hồ sơ căn và cư trú');
      await cskh.getByLabel('Tòa', { exact: true }).selectOption({ label: 'Tòa A (tổng hợp)' });
      await cskh.getByLabel('Tầng', { exact: true }).fill('2');
      await cskh.getByRole('button', { name: 'Lọc', exact: true }).click();
      await cskh.getByRole('button', { name: 'A-0201', exact: true }).click();
    };
    await openFlat();
    await cskh.getByRole('button', { name: `Kết thúc #${old.id}`, exact: true }).click();
    await cskh.getByLabel('Đến hết ngày', { exact: true }).fill(dayBefore(todayVn()));
    await cskh.getByLabel('Lý do hồi tố').fill('Đã chuyển đi hôm trước (tổng hợp)');
    // LC-05 (D-177): the flat still owes, so ending the relation needs a reason; the debt stays with the unit.
    await cskh.getByLabel('Lý do khi căn còn công nợ').fill('Chủ hộ cam kết thanh toán (tổng hợp)');
    await cskh.getByRole('button', { name: 'Xác nhận', exact: true }).click();
    await expect(cskh.getByText('Máy chủ đã lưu thay đổi.')).toBeVisible();

    // ---- 2. app, QR and card rights are withdrawn -------------------------------------------------
    await expect
      .poll(async () => (await call(leaver, 'GET', `/units/${flat.id}/credit`)).status, {
        timeout: 30_000,
      })
      .toBeGreaterThanOrEqual(401);
    await openMenu(cskh, 'Xe và thẻ');
    await expect
      .poll(
        async () => {
          const found = (
            await list<{ plate_no: string; status: string; cards: { status: string }[] }>(
              cskh,
              '/vehicles',
            )
          ).find((v) => v.plate_no === plate)!;
          return `${found.status}/${found.cards.map((k) => k.status).join()}`;
        },
        { timeout: 30_000 },
      )
      .toMatch(/^ended\/(locked|expired)$/);
    await showStatus('ended');
    await expect(row).toBeVisible();
    await openMenu(bql, 'Thu hồi QR trong tòa');
    await expect
      .poll(
        async () =>
          (await list<{ id: string; status: string }>(bql, '/access-passes')).find(
            (p) => p.id === pass.id,
          )?.status,
        { timeout: 30_000 },
      )
      .toBe('revoked');
    // The same session can no longer open anything of the flat.
    expect(
      (await call(leaver, 'POST', '/access-passes', { unit_id: flat.id, kind: 'guest' })).status,
    ).toBeGreaterThanOrEqual(401);

    // ---- 3. the new resident (maker ≠ approver) ---------------------------------------------------
    const next = await api<{ id: string }>(cskh, 'POST', '/persons', {
      full_name: `Người chuyển đến tổng hợp ${run}`,
    });
    await openFlat();
    await cskh.getByRole('button', { name: 'Tạo quan hệ cư trú', exact: true }).click();
    await cskh.getByLabel('Mã cá nhân', { exact: true }).fill(next.id);
    await cskh.getByLabel('Loại quan hệ', { exact: true }).selectOption('tenant');
    await cskh.getByLabel('Từ ngày', { exact: true }).fill(todayVn());
    const created = cskh.waitForResponse(
      (r) => r.url().endsWith('/residencies') && r.request().method() === 'POST',
    );
    await cskh.getByRole('button', { name: 'Xác nhận', exact: true }).click();
    const incoming = (await (await created).json()) as { id: string };
    await openMenu(bql, 'Hồ sơ căn và cư trú');
    await bql.getByRole('button', { name: `Duyệt #${incoming.id}`, exact: true }).click();
    await bql.getByRole('button', { name: 'Xác nhận', exact: true }).click();
    await expect(bql.getByText('Máy chủ đã lưu thay đổi.')).toBeVisible();
    // SC-102: the ended relation stays in the history.
    await openFlat();
    const history = cskh.getByRole('table', { name: 'Quan hệ của căn' });
    await expect(history).toContainText('Kết thúc');
    await expect(history).toContainText(`#${next.id}`);

    // ---- 4. the debt stays with the flat ----------------------------------------------------------
    expect(await debtOf()).toBe(debt);
    await openMenu(acc, 'Công nợ');
    await acc.getByLabel('Tòa nhà').selectOption(flat.building_id);
    await acc.getByLabel('Xem công nợ của căn').selectOption(flat.id);
    const section = acc.getByRole('region', { name: 'Công nợ của căn' });
    await expect(section.getByRole('definition').first()).toContainText(/[1-9][\d.]*\s₫/);
    await expect(section.getByRole('table', { name: 'Lịch sử nợ của căn' })).toContainText(
      'Chủ sở hữu',
    );

    expect(c.problems).toEqual([]);
  } finally {
    await own.close();
    await c.close();
  }
});
