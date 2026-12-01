// DEMO-05 (success-criteria §3): amenity booking. Book a court → the same slot cannot be booked twice
// → the quota runs out → cancelling gives it back → closing for maintenance cancels what is booked.
// SC-116 (FR-AMN-01…08, no fee, no debt gate), SC-407 (one winner for one place).
import { expect, test, type Browser, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { api, call, cast, ensureIssued, openMenu, todayVn, unit, type Cast } from './helpers';

test.setTimeout(180_000);
test.use({ actionTimeout: 15_000 });

const tomorrow = () =>
  new Date(Date.parse(`${todayVn()}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/**
 * A second household with its own account (background). It signs in with the temporary password and
 * replaces it, as a person would. It gets no resident menu (finding QA-11), so it acts over the API.
 */
async function newResident(browser: Browser, c: Cast, unitCode: string, run: string) {
  const cskh = await c.as('cskh');
  const sys = await c.as('sysadmin');
  const flat = await unit(cskh, unitCode);
  const person = await api<{ id: string }>(cskh, 'POST', '/persons', {
    full_name: `Cư dân tiện ích tổng hợp ${run} ${unitCode}`,
  });
  const residency = await api<{ id: string }>(cskh, 'POST', '/residencies', {
    person_id: person.id,
    unit_id: flat.id,
    type: 'owner',
    valid_from: '2026-01-01',
  });
  await api(await c.as('bql'), 'POST', `/residencies/${residency.id}/approve`);
  const login = `demo05.${unitCode.toLowerCase()}.${run}@example.test`;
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
  const context = await browser.newContext({
    baseURL: process.env.E2E_BASE_URL,
    ignoreHTTPSErrors: true,
    timezoneId: 'Asia/Ho_Chi_Minh',
  });
  const page = await context.newPage();
  watch(c, page, unitCode);
  const password = `Demo-05 ${randomUUID()}`;
  await page.goto('/login');
  await page.getByLabel('Tên đăng nhập').fill(login);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(temporary_password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await page.getByLabel('Mật khẩu hiện tại', { exact: true }).fill(temporary_password);
  await page.getByLabel('Mật khẩu mới', { exact: true }).fill(password);
  await page.getByLabel('Nhập lại mật khẩu mới', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Đổi mật khẩu', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Đăng xuất', exact: true })).toBeVisible();
  return { page, context, unitId: flat.id };
}

function watch(c: Cast, page: Page, who: string) {
  page.on('pageerror', (error) => c.problems.push(`${who}: ${error.message}`));
  page.on('response', (r) => {
    if (r.status() >= 500) c.problems.push(`${who}: ${r.status()} ${r.url()}`);
  });
}

test('DEMO-05 amenity booking, quota and maintenance closing', async ({ browser }) => {
  const c = cast(browser);
  const households: Awaited<ReturnType<typeof newResident>>[] = [];
  try {
    const run = randomUUID().slice(0, 8);
    const day = tomorrow();

    // ---- background: flats with an unpaid notice, the catalogue, two more households ---------------
    await ensureIssued(c, 'A');
    const sys = await c.as('sysadmin');
    const buildingId = (await unit(await c.as('cskh'), 'A-0905')).building_id;
    // finding D05-1: there is no screen to create amenities or rules, and the seed has none.
    const amenity = async (name: string, quota?: number) => {
      const created = await api<{ id: string }>(sys, 'POST', '/amenities', {
        name,
        building_id: buildingId,
      });
      await api(sys, 'POST', `/amenities/${created.id}/rules`, {
        effective_from: todayVn(),
        mode: 'slot',
        open_time: '08:00',
        close_time: '22:00',
        slot_minutes: 60,
        ...(quota ? { quota_count: quota, quota_period: 'month' } : {}),
      });
      return { id: created.id, name };
    };
    const court = await amenity(`Sân cầu lông tổng hợp ${run}`, 2);
    const hall = await amenity(`Phòng sinh hoạt tổng hợp ${run}`);
    for (const code of ['A-0905', 'A-0906'])
      households.push(await newResident(browser, c, code, run));

    // ---- 1. book a court through the screen --------------------------------------------------------
    const resident = await c.as('cudan');
    const openBooking = async (page: Page, amenityName: string) => {
      await openMenu(page, 'Đặt tiện ích');
      const select = page.getByLabel('Tiện ích', { exact: true });
      await select.selectOption({ label: amenityName });
      await page.getByLabel('Ngày', { exact: true }).fill(day);
    };
    const slot = (page: Page, time: string) =>
      page.getByRole('radio', { name: new RegExp(`^${time}`) });
    const confirm = async (page: Page, time: string) => {
      await slot(page, time).check();
      await page.getByRole('button', { name: 'Xác nhận đặt', exact: true }).click();
    };
    const booked = (page: Page) => page.getByText('Đã đặt chỗ thành công.');
    const mine = (time: string) =>
      resident
        .getByRole('table', { name: 'Danh sách lượt đặt' })
        .getByRole('row')
        .filter({ hasText: court.name })
        .filter({ hasText: time });

    await openBooking(resident, court.name);
    await expect(resident.getByText('Mỗi căn tối đa 2 lượt mỗi tháng.')).toBeVisible();
    // A second tab of the same person, opened before the booking: its free slots go stale.
    const stale = await resident.context().newPage();
    watch(c, stale, 'cudan (tab 2)');
    await openBooking(stale, court.name);
    await slot(stale, '09:00–10:00').check();

    await confirm(resident, '09:00–10:00');
    await expect(booked(resident)).toBeVisible();
    await expect(mine('09:00–10:00')).toContainText('Đã xác nhận');

    // ---- 2. the same slot cannot be booked twice ---------------------------------------------------
    await stale.getByRole('button', { name: 'Xác nhận đặt', exact: true }).click();
    await expect(stale.getByRole('alert')).toContainText('Chọn khung giờ khác');
    await expect(booked(stale)).toHaveCount(0);
    await expect(slot(stale, '09:00–10:00')).toBeDisabled();
    await expect(slot(resident, '09:00–10:00')).toBeDisabled();
    await stale.close();

    // ---- 3. the quota runs out ---------------------------------------------------------------------
    await confirm(resident, '10:00–11:00');
    await expect(booked(resident)).toBeVisible();
    await expect(mine('10:00–11:00')).toContainText('Đã xác nhận');
    await expect(slot(resident, '10:00–11:00')).toBeDisabled();
    await confirm(resident, '11:00–12:00');
    await expect(resident.getByRole('alert')).toContainText('Căn được đặt tối đa 2 lượt mỗi tháng');
    await expect(mine('11:00–12:00')).toHaveCount(0);
    await expect(slot(resident, '11:00–12:00')).toBeEnabled();

    // ---- 4. cancelling gives the place and the quota back ------------------------------------------
    await mine('10:00–11:00').getByRole('button', { name: 'Hủy lượt', exact: true }).click();
    const cancel = resident.getByRole('dialog', { name: 'Hủy lượt?' });
    await expect(cancel).toContainText('Chỗ và lượt trong kỳ được trả lại.');
    await cancel.getByRole('button', { name: 'Xác nhận', exact: true }).click();
    await expect(resident.getByText('Đã hủy lượt đặt.')).toBeVisible();
    await expect(mine('10:00–11:00')).toContainText('Đã hủy');
    await expect(slot(resident, '10:00–11:00')).toBeEnabled();
    await confirm(resident, '11:00–12:00');
    await expect(booked(resident)).toBeVisible();
    await expect(mine('11:00–12:00')).toContainText('Đã xác nhận');

    // ---- 5. several households, one place, at once (SC-407) ----------------------------------------
    const at = (hour: number) => ({
      start_at: `${day}T${hour}:00:00+07:00`,
      end_at: `${day}T${hour + 1}:00:00+07:00`,
    });
    const own = (
      await api<{ items: { unit_id: string }[] }>(
        resident,
        'GET',
        `/amenity-bookings?amenity_id=${court.id}`,
      )
    ).items[0]!.unit_id;
    const racers = [{ page: resident, unitId: own }, ...households];
    const race = await Promise.all(
      racers.map((r) =>
        call<{ code?: string }>(r.page, 'POST', '/amenity-bookings', {
          amenity_id: hall.id,
          unit_id: r.unitId,
          ...at(18),
        }),
      ),
    );
    expect(race.map((r) => r.status).sort()).toEqual([201, 409, 409]);
    expect(race.filter((r) => r.status === 409).map((r) => r.body.code)).toEqual([
      'SLOT_TAKEN',
      'SLOT_TAKEN',
    ]);

    // A flat in debt is not refused (FR-AMN-06); staff see the warning for information only.
    const debtor = households[0]!;
    expect(
      (
        await api<{ receivable_vnd: number }>(
          await c.as('ketoan'),
          'GET',
          `/units/${debtor.unitId}/credit`,
        )
      ).receivable_vnd,
    ).toBeGreaterThan(0);
    await api(debtor.page, 'POST', '/amenity-bookings', {
      amenity_id: court.id,
      unit_id: debtor.unitId,
      ...at(14),
    });
    // The admin clerk only gets bookings waiting for approval; the head sees every booking.
    const bql = await c.as('bql');
    await openMenu(bql, 'Quản lý đặt tiện ích');
    // finding D05-2: staff may not read the catalogue, so the screen names amenities and flats by id.
    const staffRow = (page: Page, time: string) =>
      page
        .getByRole('table', { name: 'Danh sách lượt đặt' })
        .getByRole('row')
        .filter({ hasText: `Tiện ích ${court.id}` })
        .filter({ hasText: time });
    await expect(staffRow(bql, '14:00–15:00')).toContainText('Căn đang nợ phí (không chặn đặt)');

    // ---- 6. closing for maintenance cancels the bookings -------------------------------------------
    await bql
      .getByRole('button', { name: `Đóng để bảo trì: Tiện ích ${court.id}`, exact: true })
      .click();
    const close = bql.getByRole('dialog');
    // 09:00 and 11:00 of the seeded resident, 14:00 of the second household.
    await expect(close).toContainText('Đóng sẽ hủy 3 lượt đặt sắp tới');
    await close.getByLabel(/^Lý do/).fill('Thay mặt sân (tổng hợp)');
    await close.getByRole('button', { name: 'Đóng tiện ích', exact: true }).click();
    await expect(bql.getByText(`Đã đóng Tiện ích ${court.id}, hủy 3 lượt đặt.`)).toBeVisible();
    for (const time of ['09:00–10:00', '11:00–12:00', '14:00–15:00'])
      await expect(staffRow(bql, time)).toContainText('Đã hủy');

    await openBooking(resident, `${court.name} (đang bảo trì)`);
    await expect(resident.getByText('Tiện ích đang đóng để bảo trì.')).toBeVisible();
    await expect(resident.getByRole('radio')).toHaveCount(0);
    for (const time of ['09:00–10:00', '11:00–12:00'])
      await expect(mine(time)).toContainText('Đã hủy');
    const refused = await call<{ code: string }>(resident, 'POST', '/amenity-bookings', {
      amenity_id: court.id,
      unit_id: own,
      ...at(16),
    });
    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe('AMENITY_CLOSED');
    await openMenu(resident, 'Thông báo của tôi');
    await expect(resident.getByText('Tiện ích đóng để bảo trì').first()).toBeVisible();

    // Reopened: the cancelled bookings did not use up the quota.
    await openMenu(bql, 'Quản lý đặt tiện ích');
    await bql.getByRole('button', { name: `Mở lại: Tiện ích ${court.id}`, exact: true }).click();
    await expect(bql.getByText(`Đã mở lại Tiện ích ${court.id}.`)).toBeVisible();
    await openBooking(resident, court.name);
    await confirm(resident, '16:00–17:00');
    await expect(booked(resident)).toBeVisible();

    expect(c.problems).toEqual([]);
  } finally {
    for (const h of households) await h.context.close();
    await c.close();
  }
});
