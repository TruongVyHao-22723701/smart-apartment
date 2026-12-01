// DEMO-02 (success-criteria §3): a ticket from report to closed, with one reopening, triaged once
// with the A1 suggestion and once with AI stopped; an emergency takes its own path. SC-110, 111, 301.
import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { api, call, cast, openMenu, photo } from './helpers';

test.setTimeout(180_000);
test.use({ actionTimeout: 15_000 });

const heading = (page: Page, id: string) =>
  page.getByRole('heading', { name: `Chi tiết phản ánh #${id}`, exact: true });
const detail = (page: Page, id: string) =>
  page.locator('section').filter({ has: heading(page, id) });
const done = (page: Page, text: string) =>
  expect(page.getByRole('status').filter({ hasText: text })).toBeVisible();

/** The staff way to one ticket: menu, status filter, the row link. */
async function openTicket(page: Page, menu: string, id: string, status?: string) {
  await openMenu(page, menu);
  if (status !== undefined)
    await page.getByLabel('Trạng thái', { exact: true }).selectOption(status);
  await page.getByRole('link', { name: `Mở phản ánh ${id}`, exact: true }).click();
  await expect(heading(page, id)).toBeVisible();
}

const statusOf = async (page: Page, id: string) =>
  (await api<{ status: string }>(page, 'GET', `/tickets/${id}`)).status;

async function sendTicket(page: Page, description: string): Promise<string> {
  await openMenu(page, 'Phản ánh của tôi');
  await page.getByRole('button', { name: 'Gửi phản ánh mới', exact: true }).click();
  const form = page.getByRole('form', { name: 'Gửi phản ánh', exact: true });
  await form.getByLabel('Mô tả sự cố').fill(description);
  await form.getByLabel('Vị trí (tùy chọn)').fill('Bếp (tổng hợp)');
  await form.getByLabel('Ảnh 1 (tùy chọn)').setInputFiles(photo());
  const sent = page.waitForResponse(
    (r) => r.url().endsWith('/api/v1/tickets') && r.request().method() === 'POST',
  );
  await form.getByRole('button', { name: 'Gửi phản ánh', exact: true }).click();
  const response = await sent;
  expect(response.status()).toBe(201);
  await expect(form).toBeHidden();
  return ((await response.json()) as { id: string }).id;
}

async function assign(page: Page, techId: string) {
  // finding: no screen gives Hành chính the technicians; the numeric account id has to be typed.
  await page.getByLabel('Chọn Kỹ thuật').selectOption(techId);
  await page.getByRole('button', { name: 'Phân công', exact: true }).click();
  await done(page, 'Đã phân công');
}

async function repair(tech: Page, id: string, result: string) {
  await openTicket(tech, 'Việc được giao', id);
  await tech.getByRole('button', { name: 'Bắt đầu xử lý', exact: true }).click();
  await done(tech, 'Đã bắt đầu xử lý');
  await tech.getByLabel('Ảnh trước khi sửa').setInputFiles(photo('truoc.png'));
  await tech.getByLabel('Ảnh sau khi sửa').setInputFiles(photo('sau.png'));
  await tech.getByLabel('Kết quả xử lý').fill(result);
  await tech.getByRole('button', { name: 'Báo hoàn tất', exact: true }).click();
  await done(tech, 'Đã báo hoàn tất');
}

async function handover(bql: Page, id: string) {
  await openTicket(bql, 'Phản ánh sự cố', id);
  await bql.getByRole('button', { name: 'Đạt', exact: true }).click();
  await done(bql, 'Đã kiểm tra đạt');
}

test('DEMO-02 ticket to closed with reopening, AI off and an emergency', async ({ browser }) => {
  const c = cast(browser);
  let sys: Page | undefined;
  let killed = false;
  try {
    const run = randomUUID().slice(0, 8);
    const resident = await c.as('cudan');
    const cskh = await c.as('cskh');
    const bql = await c.as('bql');
    const tech = await c.as('kythuat.toa-a');
    sys = await c.as('sysadmin');
    const techId = (await api<{ id: string }>(tech, 'GET', '/auth/me')).id;
    const bqlId = (await api<{ id: string }>(bql, 'GET', '/auth/me')).id;
    // A previous run that stopped half way may have left the switch on.
    if ((await api<{ kill_switch: boolean }>(sys, 'GET', '/ai/status')).kill_switch)
      await api(sys, 'DELETE', '/ai/control/killswitch', { reason: 'Dọn trước DEMO-02' });

    // ---- 1. the resident reports, with a photo ------------------------------------------------
    const id = await sendTicket(resident, `Vòi nước bồn rửa bị rò rỉ, nước chảy ra sàn bếp ${run}`);
    await expect(
      resident.getByRole('link', { name: `Mở phản ánh ${id}`, exact: true }),
    ).toBeVisible();

    // ---- 2. triage with the A1 suggestion; the person decides (SC-301) ------------------------
    await openTicket(cskh, 'Phản ánh sự cố', id);
    await expect(
      detail(cskh, id).getByRole('link', { name: 'Ảnh đính kèm 1', exact: true }),
    ).toBeVisible();
    const suggestion = cskh.getByRole('group', { name: 'Gợi ý AI', exact: true });
    await expect(suggestion).toBeVisible();
    await expect(suggestion).toContainText('Độ tin cậy');
    test.info().annotations.push({ type: 'a1', description: await suggestion.innerText() });
    await suggestion.getByRole('button', { name: 'Dùng gợi ý', exact: true }).click();
    await expect(cskh.getByLabel('Nhóm sự cố')).not.toHaveValue('');
    // The suggestion only fills the form; nothing is saved before the person does it.
    expect(await statusOf(cskh, id)).toBe('new');
    await cskh.getByLabel('Phạm vi', { exact: true }).selectOption('internal');
    await cskh.getByLabel('Ưu tiên', { exact: true }).selectOption('high');
    await cskh.getByRole('button', { name: 'Lưu phân loại', exact: true }).click();
    await done(cskh, 'Đã tiếp nhận');
    await expect(detail(cskh, id)).toContainText('Cao');
    await assign(cskh, techId);

    // ---- 3. repair, check, the resident refuses (SC-110) --------------------------------------
    await repair(tech, id, 'Đã thay gioăng vòi (tổng hợp)');
    await handover(bql, id);
    await openTicket(resident, 'Phản ánh của tôi', id);
    await resident.getByRole('button', { name: 'Chưa đạt', exact: true }).click();
    const dialog = resident.getByRole('dialog');
    await dialog.getByLabel('Lý do (bắt buộc)').fill(`Vẫn còn rỉ nước ${run}`);
    await dialog.getByRole('button', { name: 'Xác nhận', exact: true }).click();
    await done(resident, 'Đã gửi yêu cầu mở lại');
    expect(await statusOf(resident, id)).toBe('reopened');

    // ---- 4. assigned again, repaired again, confirmed ------------------------------------------
    await openTicket(cskh, 'Phản ánh sự cố', id, 'reopened');
    await assign(cskh, techId);
    await repair(tech, id, 'Đã thay cả vòi mới (tổng hợp)');
    await handover(bql, id);
    await openTicket(resident, 'Phản ánh của tôi', id);
    await resident.getByRole('button', { name: 'Xác nhận hoàn tất', exact: true }).click();
    await done(resident, 'Đã xác nhận hoàn tất');
    expect(await statusOf(resident, id)).toBe('closed');
    const history = resident.getByRole('list', { name: 'Lịch sử trạng thái' });
    await expect(history).toContainText('Mở lại');
    await expect(history).toContainText(`Vẫn còn rỉ nước ${run}`);
    await expect(history.getByRole('listitem').last()).toContainText('Đóng');

    // ---- 5. AI stopped: the manual flow still works (SC-301) -----------------------------------
    await openMenu(sys, 'Điều khiển AI');
    await sys.getByRole('button', { name: 'Kích hoạt Kill Switch', exact: true }).click();
    const reason = sys.getByRole('dialog');
    await reason.getByLabel('Lý do (bắt buộc)').fill('Trình diễn tắt AI (DEMO-02)');
    killed = true;
    await reason.getByRole('button', { name: 'Xác nhận', exact: true }).click();
    await expect(sys.getByRole('heading', { name: 'Kill Switch: ĐANG KÍCH HOẠT' })).toBeVisible();

    const manual = await sendTicket(resident, `Đèn hành lang trước cửa căn không sáng ${run}`);
    await openTicket(cskh, 'Phản ánh sự cố', manual);
    await done(cskh, 'Trợ lý AI đang tạm dừng. Hãy phân loại thủ công.');
    await expect(cskh.getByRole('group', { name: 'Gợi ý AI', exact: true })).toHaveCount(0);
    await cskh.getByLabel('Phạm vi', { exact: true }).selectOption('internal');
    await cskh.getByLabel('Ưu tiên', { exact: true }).selectOption('normal');
    await cskh.getByLabel('Nhóm sự cố').selectOption('electric');
    await cskh.getByRole('button', { name: 'Lưu phân loại', exact: true }).click();
    await done(cskh, 'Đã tiếp nhận');
    await assign(cskh, techId);
    expect(await statusOf(cskh, manual)).toBe('assigned');

    // ---- 6. the emergency path, still with AI stopped (SC-111) ---------------------------------
    await resident.goto('/');
    await expect(resident.getByRole('complementary', { name: 'Kênh khẩn chính' })).toBeVisible();
    await resident
      .getByRole('button', { name: 'Báo sự cố khẩn qua ứng dụng', exact: true })
      .click();
    const urgentForm = resident.getByRole('form', { name: 'Báo sự cố khẩn', exact: true });
    await urgentForm.getByLabel('Mô tả ngắn').fill(`Ống nước vỡ, ngập hành lang ${run}`);
    const reported = resident.waitForResponse(
      (r) => r.url().endsWith('/incident-reports') && r.request().method() === 'POST',
    );
    await urgentForm.getByRole('button', { name: 'Gửi báo khẩn', exact: true }).click();
    const answer = await reported;
    expect(answer.status()).toBe(201);
    await done(resident, 'Đã gửi. Nhân viên đã được cảnh báo');
    const urgent = (await answer.json()) as { id?: string; ticket_id?: string };
    const urgentId = (urgent.ticket_id ?? urgent.id)!;

    // Staff are alerted at once, without any triage and without AI.
    await openMenu(bql, 'Cảnh báo nhân viên');
    await expect(bql.getByRole('listitem').filter({ hasText: `#${urgentId}` })).toContainText(
      'Báo cáo khẩn',
    );
    const building = (await api<{ building_id: string }>(bql, 'GET', `/tickets/${urgentId}`))
      .building_id;
    await openMenu(bql, 'Sự cố khẩn');
    await bql.getByRole('button', { name: 'Mở hồ sơ sự cố', exact: true }).click();
    const open = bql.getByRole('form', { name: 'Mở hồ sơ sự cố', exact: true });
    // finding: a project-wide head has to type the numeric building id.
    await open.getByLabel(/^(Mã tòa nhà|Tòa nhà)$/).fill(building);
    await open.getByLabel('Loại sự cố').selectOption('flood');
    await open.getByLabel('Vị trí').fill(`Hành lang tầng 1 ${run}`);
    const opened = bql.waitForResponse(
      (r) => r.url().endsWith('/api/v1/incidents') && r.request().method() === 'POST',
    );
    await open.getByRole('button', { name: 'Mở hồ sơ', exact: true }).click();
    const incident = (await (await opened).json()) as { id: string; lead_user_id: string };
    expect(incident.lead_user_id).toBe(bqlId);
    await bql.getByRole('link', { name: `Mở sự cố ${incident.id}`, exact: true }).click();
    const log = bql.getByRole('form', { name: 'Ghi diễn biến', exact: true });
    await log.getByLabel('Bước vừa làm').fill(`Khóa van tổng tầng 1 ${run}`);
    await log.getByRole('button', { name: 'Ghi diễn biến', exact: true }).click();
    await done(bql, 'Đã ghi diễn biến.');
    // finding: the confirmer is also chosen by typing a numeric account id.
    await bql.getByLabel('Mã người xác nhận phục hồi').fill(techId);
    await bql.getByRole('button', { name: 'Chỉ định', exact: true }).click();
    await done(bql, 'Đã chỉ định người xác nhận.');

    await openMenu(tech, 'Sự cố khẩn');
    await tech.getByRole('link', { name: `Mở sự cố ${incident.id}`, exact: true }).click();
    await tech.getByRole('button', { name: 'Xác nhận đã phục hồi', exact: true }).click();
    await done(tech, 'Đã xác nhận phục hồi.');

    await openMenu(bql, 'Sự cố khẩn');
    await bql.getByRole('link', { name: `Mở sự cố ${incident.id}`, exact: true }).click();
    await bql.getByRole('button', { name: 'Đóng hồ sơ', exact: true }).click();
    await done(bql, 'Đã đóng hồ sơ.');
    expect((await api<{ status: string }>(bql, 'GET', `/incidents/${incident.id}`)).status).toBe(
      'closed',
    );

    // ---- 7. AI back on, by the system admin ------------------------------------------------------
    await openMenu(sys, 'Điều khiển AI');
    await sys.getByRole('button', { name: 'Hủy kích hoạt Kill Switch', exact: true }).click();
    const back = sys.getByRole('dialog');
    await back.getByLabel('Lý do (bắt buộc)').fill('Kết thúc trình diễn DEMO-02');
    await back.getByRole('button', { name: 'Xác nhận', exact: true }).click();
    await expect(sys.getByRole('heading', { name: 'Kill Switch: ĐANG TẮT' })).toBeVisible();
    killed = false;

    expect(c.problems).toEqual([]);
  } finally {
    if (killed && sys)
      await call(sys, 'DELETE', '/ai/control/killswitch', { reason: 'Dọn sau DEMO-02' });
    await c.close();
  }
});
