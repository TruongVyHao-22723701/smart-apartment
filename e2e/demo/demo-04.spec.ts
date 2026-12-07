// DEMO-04 (success-criteria §3): getting in. Guest QR → first scan admitted → used up and blocked →
// revoke → a moving request needs approval → parallel scans admit only the uses left. SC-202…207.
import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { api, cast, list, openMenu, todayVn } from './helpers';

test.setTimeout(180_000);
test.use({ actionTimeout: 15_000 });

interface Gate {
  id: string;
  code: string;
}
interface Pass {
  id: string;
  unit_id: string;
  status: string;
  remaining_uses: number;
}
interface Move {
  id: string;
  status: string;
  token: string | null;
  pass: Pass | null;
}
interface Outcome {
  result: string;
}

const resultRegion = (page: Page) => page.getByRole('region', { name: 'Kết quả kiểm tra' });
const checkLine = (page: Page) => page.getByTestId('check-headline');
const finalLine = (page: Page) => page.getByTestId('final-headline');

/** A resident creates a pass on the screen; the code is what the guard types (no camera here). */
async function createPass(page: Page, label: string, gate: string, uses?: number) {
  await openMenu(page, 'QR khách và shipper');
  // The form is a dialog opened from the top of the pass list (UX-9).
  await page.getByRole('button', { name: 'Tạo QR mới', exact: true }).click();
  const form = page.getByRole('dialog', { name: 'Tạo QR mới', exact: true });
  await form.getByLabel('Cổng', { exact: true }).selectOption(gate);
  // A suggest field: after the first guest a chip group "Khách đã mời (Tên khách …)" also matches a
  // loose label, and the input turns from textbox into combobox; an exact label picks only the input.
  await form.getByLabel('Tên khách (không bắt buộc)', { exact: true }).fill(label);
  // A select since the less-typing forms change (options 1, 2, 3, 5, 10).
  if (uses !== undefined) await form.getByLabel('Số lượt vào').selectOption(String(uses));
  const created = page.waitForResponse(
    (r) => r.url().endsWith('/api/v1/access-passes') && r.request().method() === 'POST',
  );
  await form.getByRole('button', { name: 'Tạo QR', exact: true }).click();
  const response = await created;
  expect(response.status()).toBe(201);
  const id = ((await response.json()) as { id: string }).id;
  const shown = page.getByRole('region', { name: 'QR vừa tạo', exact: true });
  await expect(shown.getByRole('img', { name: /Mã QR/ })).toBeVisible();
  const token = (await shown.locator('code').innerText()).trim();
  expect(token.length).toBeGreaterThan(10);
  return { id, token };
}

async function openGate(page: Page, gate: string, direction: 'Vào' | 'Ra' = 'Vào') {
  await openMenu(page, 'Quét QR tại chốt');
  await page.getByLabel('Chốt (cổng)').selectOption(gate);
  await page.getByRole('button', { name: direction, exact: true }).click();
}

/** Step 1 by manual entry: the system's answer, nothing written yet. */
async function typeCode(page: Page, token: string) {
  await page.getByLabel('Nhập mã tay').fill(token);
  await page.getByRole('button', { name: 'Dùng mã đã nhập', exact: true }).click();
  await expect(resultRegion(page)).toBeVisible();
}

async function press(page: Page, name: string, expected: string) {
  await resultRegion(page).getByRole('button', { name, exact: true }).click();
  await expect(finalLine(page)).toContainText(expected);
}

async function refuse(page: Page, button: string, reason: string) {
  await resultRegion(page).getByRole('button', { name: button, exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Lý do (bắt buộc)').fill(reason);
  await dialog.getByRole('button', { name: 'Xác nhận', exact: true }).click();
  await expect(finalLine(page)).toContainText('Từ chối đã ghi nhận');
}

/** "Quét tiếp"; the card also goes back by itself after 3 s, so a missing button is fine. */
async function nextScan(page: Page) {
  await page
    .getByRole('button', { name: 'Quét tiếp', exact: true })
    .click({ timeout: 2_000 })
    .catch(() => undefined);
  await expect(page.getByLabel('Nhập mã tay')).toBeVisible();
}

const scan = (page: Page, gateId: string, token: string) =>
  api<Outcome>(page, 'POST', '/gate/scans', {
    token,
    gate_id: gateId,
    direction: 'in',
    decision: 'admit',
  });

test('DEMO-04 guest and moving passes at the gate', async ({ browser }) => {
  const c = cast(browser);
  try {
    const run = randomUUID().slice(0, 8);
    const resident = await c.as('cudan');
    const guard = await c.as('baove.toa-a');
    const cskh = await c.as('cskh');
    const bql = await c.as('bql');
    const gates = (await api<{ items: Gate[] }>(guard, 'GET', '/gates')).items;
    const g1 = gates.find((g) => g.code.endsWith('G1'))!;
    const g2 = gates.find((g) => g.code.endsWith('G2'))!;
    expect(g1, JSON.stringify(gates)).toBeTruthy();
    expect(g2, JSON.stringify(gates)).toBeTruthy();
    // A unit holds a limited number of live passes: free the slots an earlier run left behind.
    for (const p of await list<Pass>(resident, '/access-passes'))
      if (p.status === 'active') await api(resident, 'POST', `/access-passes/${p.id}/revoke`, {});
    const remaining = async (id: string) =>
      (await list<Pass>(resident, '/access-passes')).find((p) => p.id === id)!;
    const passRow = (page: Page, label: string) =>
      page.getByRole('table', { name: 'Danh sách QR' }).getByRole('row').filter({ hasText: label });

    // ---- 1. a guest pass: wrong gate, first use, used up, exit (SC-202, 204, 206) --------------
    const label = `Khách một lượt ${run}`;
    const one = await createPass(resident, label, g1.id, 1);
    await expect(passRow(resident, label)).toContainText('1/1');

    await openGate(guard, g2.id);
    await typeCode(guard, one.token);
    await expect(checkLine(guard)).toContainText('Mã không dùng cho cổng này');
    await expect(
      resultRegion(guard).getByRole('button', { name: 'Cho vào', exact: true }),
    ).toHaveCount(0);

    await openGate(guard, g1.id);
    await typeCode(guard, one.token);
    await expect(checkLine(guard)).toContainText('CÓ THỂ CHO VÀO');
    await expect(resultRegion(guard)).toContainText('A-0101');
    // Step 1 takes nothing.
    expect((await remaining(one.id)).remaining_uses).toBe(1);
    await press(guard, 'Cho vào', 'Đã cho vào — còn 0 lượt');
    await nextScan(guard);

    await typeCode(guard, one.token);
    await expect(checkLine(guard)).toContainText('Mã đã hết lượt');
    await refuse(guard, 'Ghi nhận không cho vào', 'Mã đã hết lượt');
    await nextScan(guard);
    // A client that insists on admitting is refused by the server too (BR-741, EX-741).
    expect((await scan(guard, g1.id, one.token)).result).toBe('denied_no_uses');

    await guard.getByRole('button', { name: 'Ra', exact: true }).click();
    await typeCode(guard, one.token);
    await expect(checkLine(guard)).toContainText('GHI NHẬN CHIỀU RA');
    await press(guard, 'Ghi nhận ra', 'Đã ghi nhận chiều ra');
    expect((await remaining(one.id)).remaining_uses).toBe(0);
    await nextScan(guard);
    await guard.getByRole('button', { name: 'Vào', exact: true }).click();

    // An unknown code.
    await typeCode(guard, `khong-ton-tai-${run}`);
    await expect(checkLine(guard)).toContainText('Mã không hợp lệ');
    await resultRegion(guard).getByRole('button', { name: 'Hủy, quét lại', exact: true }).click();

    // ---- 2. the guard may refuse a good pass, with a reason (SC-206) ---------------------------
    const refusedLabel = `Khách bị từ chối ${run}`;
    const refused = await createPass(resident, refusedLabel, g1.id, 2);
    await typeCode(guard, refused.token);
    await refuse(guard, 'Từ chối', 'Khách không khớp tên (tổng hợp)');
    expect((await remaining(refused.id)).remaining_uses).toBe(2);
    await nextScan(guard);

    // ---- 3. revoke takes effect at once, also between check and admit (SC-205) -----------------
    await typeCode(guard, refused.token);
    await expect(checkLine(guard)).toContainText('CÓ THỂ CHO VÀO');
    await openMenu(resident, 'QR khách và shipper');
    await passRow(resident, refusedLabel)
      .getByRole('button', { name: 'Thu hồi', exact: true })
      .click();
    await expect(resident.getByRole('status').filter({ hasText: 'Đã thu hồi QR' })).toBeVisible();
    await expect(passRow(resident, refusedLabel)).toContainText('Đã thu hồi');
    await press(guard, 'Cho vào', 'Hệ thống từ chối: mã đã bị thu hồi');
    await nextScan(guard);

    const headLabel = `Khách BQL thu hồi ${run}`;
    const byHead = await createPass(resident, headLabel, g1.id, 2);
    await openMenu(bql, 'Thu hồi QR trong tòa');
    await passRow(bql, headLabel).getByRole('button', { name: 'Thu hồi', exact: true }).click();
    const dialog = bql.getByRole('dialog');
    await dialog.getByLabel('Lý do (bắt buộc)').fill('Nghi ngờ chia sẻ mã (tổng hợp)');
    await dialog.getByRole('button', { name: 'Xác nhận', exact: true }).click();
    await expect(passRow(bql, headLabel)).toContainText('Đã thu hồi');
    await typeCode(guard, byHead.token);
    await expect(checkLine(guard)).toContainText('Mã đã bị thu hồi');
    await resultRegion(guard).getByRole('button', { name: 'Hủy, quét lại', exact: true }).click();

    // ---- 4. moving goods: no code before the approval (SC-205) ---------------------------------
    // The all-day window is 07:00–18:00: late in the day the request has to be for tomorrow.
    const hour = Number(
      new Intl.DateTimeFormat('en-GB', {
        hour: '2-digit',
        hourCycle: 'h23',
        timeZone: 'Asia/Ho_Chi_Minh',
      }).format(new Date()),
    );
    const date =
      hour < 17
        ? todayVn()
        : new Date(Date.parse(`${todayVn()}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    const openNow = date === todayVn() && hour >= 7;
    await openMenu(resident, 'QR khách và shipper');
    const moves = resident.getByRole('region', { name: 'Chuyển đồ và thi công', exact: true });
    await moves.getByLabel('Loại yêu cầu').selectOption('move');
    await moves.getByLabel('Ngày dự kiến').fill(date);
    await moves.getByLabel('Ca', { exact: true }).selectOption('all_day');
    await moves.getByLabel('Cổng', { exact: true }).selectOption(g1.id);
    await moves.getByLabel('Nội dung (không bắt buộc)').fill(`Chuyển tủ ${run}`);
    // Suggest field too: exact label so a saved-values chip group never matches.
    await moves.getByLabel('Đơn vị vận chuyển', { exact: true }).fill('Vận chuyển tổng hợp');
    await moves.getByRole('checkbox', { name: /đồng ý nội quy chuyển đồ/ }).check();
    const requested = resident.waitForResponse(
      (r) => r.url().endsWith('/api/v1/move-requests') && r.request().method() === 'POST',
    );
    await moves.getByRole('button', { name: 'Gửi yêu cầu', exact: true }).click();
    const move = (await (await requested).json()) as Move;
    expect(move.status).toBe('pending');
    expect(move.pass).toBeNull();
    expect(move.token).toBeNull();
    await expect(moves.getByRole('status').filter({ hasText: 'đang chờ' })).toBeVisible();
    // Newest first.
    const newest = (page: Page) =>
      page.getByRole('table', { name: 'Yêu cầu chuyển đồ và thi công' }).getByRole('row').nth(1);
    await expect(newest(resident)).toContainText('Chờ duyệt');
    await expect(newest(resident)).toContainText('Chưa có QR');

    // finding: the approver's table shows neither the flat, the gate nor the note of a request.
    await openMenu(cskh, 'Duyệt chuyển đồ, thi công');
    await expect(newest(cskh)).toContainText('Chờ duyệt');
    await newest(cskh).getByRole('button', { name: 'Duyệt và cấp QR', exact: true }).click();
    await expect(cskh.getByRole('status').filter({ hasText: 'Đã duyệt và cấp QR' })).toBeVisible();
    await expect(newest(cskh)).toContainText('Đã duyệt');
    // Staff never receive the code.
    await expect(newest(cskh).locator('code')).toHaveCount(0);
    const approved = (await list<Move>(resident, '/move-requests')).find((m) => m.id === move.id)!;
    expect(approved.status).toBe('approved');

    await openMenu(resident, 'QR khách và shipper');
    await expect(newest(resident)).toContainText('Đã duyệt');
    const moveToken = (await newest(resident).locator('code').innerText()).trim();
    expect(moveToken).toBe(approved.token);
    await openGate(guard, g1.id);
    await typeCode(guard, moveToken);
    if (openNow) {
      await expect(checkLine(guard)).toContainText('CÓ THỂ CHO VÀO');
      await expect(resultRegion(guard)).toContainText('Chuyển đồ');
      await press(guard, 'Cho vào', 'Đã cho vào');
      await nextScan(guard);
    } else {
      // Outside the approved window the code does not open yet.
      await expect(checkLine(guard)).toContainText('KHÔNG THỂ CHO VÀO');
      await resultRegion(guard).getByRole('button', { name: 'Hủy, quét lại', exact: true }).click();
    }
    // Revoked by the head, it stops at once.
    await api(bql, 'POST', `/access-passes/${approved.pass!.id}/revoke`, {
      reason: 'Hoãn chuyển đồ (tổng hợp)',
    });
    await typeCode(guard, moveToken);
    await expect(checkLine(guard)).toContainText('Mã đã bị thu hồi');
    await resultRegion(guard).getByRole('button', { name: 'Hủy, quét lại', exact: true }).click();

    // ---- 5. two guard screens, one last use (SC-203) -------------------------------------------
    const raceLabel = `Khách quét đồng thời ${run}`;
    const race = await createPass(resident, raceLabel, g1.id, 1);
    const second = await guard.context().newPage();
    second.on('pageerror', (error) => c.problems.push(`guard 2: ${error.message}`));
    second.on('response', (r) => {
      if (r.status() >= 500) c.problems.push(`guard 2: ${r.status()} ${r.url()}`);
    });
    for (const page of [guard, second]) {
      await openGate(page, g1.id);
      await typeCode(page, race.token);
      await expect(checkLine(page)).toContainText('CÓ THỂ CHO VÀO');
    }
    const answers = await Promise.all(
      [guard, second].map(async (page) => {
        await resultRegion(page).getByRole('button', { name: 'Cho vào', exact: true }).click();
        // Read at once: the card returns to scanning by itself after 3 s.
        return finalLine(page).innerText();
      }),
    );
    expect(answers.filter((text) => text.includes('Đã cho vào'))).toHaveLength(1);
    expect(answers.filter((text) => text.includes('mã đã hết lượt'))).toHaveLength(1);
    await second.close();

    // N parallel requests on k remaining uses admit exactly k (SC-421). On the other gate: the scan
    // rate limit counts per guard and gate (30 a minute), so a quick re-run stays below it.
    const many = await createPass(resident, `Khách nhiều lượt ${run}`, g2.id, 3);
    const burst = await Promise.all(
      Array.from({ length: 8 }, () => scan(guard, g2.id, many.token)),
    );
    expect(burst.filter((o) => o.result === 'allowed')).toHaveLength(3);
    expect(burst.filter((o) => o.result === 'denied_no_uses')).toHaveLength(5);
    expect((await remaining(many.id)).remaining_uses).toBe(0);

    // SC-207 (gate offline back-fill, FR-QR-10) has no screen on this branch: not covered here.
    expect(c.problems).toEqual([]);
  } finally {
    await c.close();
  }
});
