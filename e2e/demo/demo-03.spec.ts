// DEMO-03 (success-criteria §3): scheduled maintenance. Plan approved → falls due and becomes a work
// order → the assigned technician scans the equipment code and hands in the checklist with a photo →
// a failed item opens a linked
// ticket → the BQL head confirms; another technician is refused and the refusal is logged. SC-112, 201.
//
// The code is typed instead of read by a camera. The plan has no shift (scannable all day, whenever the
// run happens), so "wrong shift" is not covered here (API test NT-H7).
import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { api, call, cast, openMenu, photo, todayVn } from './helpers';

test.setTimeout(180_000);
test.use({ actionTimeout: 15_000 });

async function sql<T extends object>(text: string, values: unknown[] = []): Promise<T[]> {
  const client = new pg.Client({ connectionString: process.env.OWNER_DATABASE_URL });
  await client.connect();
  try {
    return (await client.query<T>(text, values)).rows;
  } finally {
    await client.end();
  }
}

/** Presses a button and returns the id of the record the POST made. */
async function createdBy(page: Page, path: string, press: () => Promise<void>): Promise<string> {
  const sent = page.waitForResponse(
    (r) => r.url().endsWith(`/api/v1${path}`) && r.request().method() === 'POST',
  );
  await press();
  const response = await sent;
  expect(response.status(), await response.text()).toBe(201);
  return ((await response.json()) as { id: string }).id;
}

interface Task {
  asset_id: string;
  asset_code: string;
  work_order_id: string | null;
  due_date: string;
  status: string;
}

test('DEMO-03 scheduled maintenance from plan to linked ticket, wrong person refused', async ({
  browser,
}) => {
  const c = cast(browser);
  try {
    const run = randomUUID().slice(0, 8).toUpperCase();
    const code = `D03-${run}`;
    const name = `Bơm nước tổng hợp ${run}`;
    const today = todayVn();
    const tech = await c.as('kythuat.toa-a');
    const bql = await c.as('bql');

    // 1. The seed has no equipment: Kỹ thuật proposes it, the BQL head approves (FR-MNT-01, 06).
    await openMenu(tech, 'Việc bảo trì của tôi');
    await tech.getByRole('button', { name: 'Đề nghị thay đổi thiết bị', exact: true }).click();
    const change = tech.getByRole('form', { name: 'Đề nghị thay đổi thiết bị', exact: true });
    await change.getByLabel('Mã thiết bị').fill(code);
    await change.getByLabel('Tên thiết bị').fill(name);
    await change.getByLabel('Khu vực (tùy chọn)').fill('Phòng bơm (tổng hợp)');
    const changeId = await createdBy(tech, '/asset-changes', () =>
      change.getByRole('button', { name: 'Gửi đề nghị', exact: true }).click(),
    );
    await expect(change).toBeHidden();
    await expect(tech.getByRole('status').filter({ hasText: 'Đã gửi đề nghị' })).toBeVisible();

    await openMenu(bql, 'Bảo trì định kỳ');
    const approveChange = bql.getByRole('button', {
      name: `Duyệt đề nghị ${changeId}`,
      exact: true,
    });
    await approveChange.click();
    await expect(approveChange).toBeHidden();

    // 2. Plan with a two-item checklist, in force today (FR-MNT-02).
    await openMenu(tech, 'Việc bảo trì của tôi');
    await tech.getByRole('button', { name: 'Lập kế hoạch bảo trì', exact: true }).click();
    const plan = tech.getByRole('form', { name: 'Lập kế hoạch bảo trì', exact: true });
    await plan.getByLabel('Thiết bị').selectOption({ label: `${code} · ${name}` });
    await plan.getByLabel('Chu kỳ (ngày)').fill('30');
    await plan.getByLabel('Ngày hiệu lực').fill(today);
    await plan.getByLabel('Mục 1', { exact: true }).fill('Đo áp suất đầu đẩy');
    await plan.getByLabel('Bắt buộc chụp ảnh').check();
    await plan.getByRole('button', { name: 'Thêm mục checklist', exact: true }).click();
    await plan.getByLabel('Mục 2', { exact: true }).fill('Kiểm tra rò rỉ phớt bơm');
    const planId = await createdBy(tech, '/maintenance-plans', () =>
      plan.getByRole('button', { name: 'Gửi kế hoạch chờ duyệt', exact: true }).click(),
    );
    await expect(plan).toBeHidden();
    await expect(tech.getByRole('status').filter({ hasText: 'Đã gửi kế hoạch' })).toBeVisible();

    const planStatus = async () =>
      (
        await api<{ items: { id: string; status: string }[] }>(
          bql,
          'GET',
          '/maintenance-plans?limit=100',
        )
      ).items.find((p) => p.id === planId)?.status;
    const approve = async (page: Page) => {
      await openMenu(page, 'Bảo trì định kỳ');
      const button = page.getByRole('button', { name: `Duyệt kế hoạch ${code}`, exact: true });
      await button.click();
      await expect(button).toBeHidden();
    };
    await approve(bql);
    // The BQT step exists only when its switch is on (D-018).
    if ((await planStatus()) === 'pending') await approve(await c.as('bqt'));
    await expect.poll(planStatus).toBe('approved');

    // 3. Falls due → work order (FR-MNT-03).
    // finding DEMO-03: `mnt.generate` runs once per Vietnam day (00:05) and neither approval nor any
    // screen or API starts it again, so a plan approved during the demo yields no work that day.
    // Test-only trigger: forget today's run, the scheduler (15 s tick) enqueues it again.
    await sql(`DELETE FROM job_queue WHERE kind = 'mnt.generate' AND status <> 'running'`);
    const myTask = async () =>
      (await api<{ items: Task[] }>(tech, 'GET', '/maintenance-tasks?limit=100')).items.find(
        (t) => t.asset_code === code,
      );
    const generated = async () =>
      (await api<{ items: Task[] }>(bql, 'GET', '/maintenance-tasks?limit=100')).items.find(
        (t) => t.asset_code === code,
      );
    await expect
      .poll(async () => (await generated())?.work_order_id ?? null, { timeout: 60_000 })
      .not.toBeNull();
    // finding DEMO-03: the work goes to the least loaded Kỹ thuật of the building, which may be the
    // seeded `doimatkhau` account (still told to change its password), and no screen or API moves a
    // maintenance work order. Test-only fix-up, a no-op when kythuat.toa-a was picked.
    const me = (await api<{ id: string }>(tech, 'GET', '/auth/me')).id;
    await sql(
      `WITH w AS (UPDATE work_order SET assignee_id = $1 WHERE id = $2 RETURNING maintenance_task_id)
       UPDATE maintenance_task t SET assignee_id = $1 FROM w WHERE t.id = w.maintenance_task_id`,
      [me, (await generated())!.work_order_id],
    );
    const task = (await myTask())!;
    expect(task).toMatchObject({ due_date: today, status: 'assigned' });
    const wo = task.work_order_id!;

    // 4. Wrong person (a Kỹ thuật of the other building): not listed, not opened, not accepted, logged.
    const other = await c.as('kythuat.toa-b');
    await openMenu(other, 'Việc bảo trì của tôi');
    await expect(other.getByRole('heading', { name: 'Danh sách việc' })).toBeVisible();
    await expect(other.getByText('Đang tải', { exact: false })).toHaveCount(0);
    await expect(other.getByRole('link', { name: `Mở việc ${code}`, exact: true })).toHaveCount(0);
    await other.goto(`/maintenance/work-orders/${wo}`);
    await expect(other.getByRole('alert')).toBeVisible();
    await expect(other.getByText(code)).toHaveCount(0);
    await expect(other.getByRole('form', { name: 'Checklist bảo trì' })).toHaveCount(0);
    const refused = await call(other, 'POST', `/work-orders/${wo}/checklist`, {
      results: [{ item_id: '1', passed: true }],
    });
    expect([403, 404]).toContain(refused.status);
    await expect
      .poll(
        async () =>
          (
            await sql(
              `SELECT 1 FROM audit_log WHERE action = 'authz.denied' AND object_id = $1
                 AND object_type = 'work_order'`,
              [wo],
            )
          ).length,
      )
      .toBeGreaterThan(0);

    // 5. The assigned technician: checklist, mandatory photo, one failed item (FR-MNT-04, 08).
    await openMenu(tech, 'Việc bảo trì của tôi');
    await tech.getByRole('link', { name: `Mở việc ${code}`, exact: true }).click();
    await expect(
      tech.getByRole('heading', { name: `Công việc bảo trì #${wo}`, exact: true }),
    ).toBeVisible();
    // The equipment code comes from the BQL: the assignee may not issue it (FR-QR-02).
    const own = await call(tech, 'POST', `/assets/${task.asset_id}/qr`);
    expect(own.status).toBe(403);
    const label = await api<{ token: string }>(bql, 'POST', `/assets/${task.asset_id}/qr`);
    await tech.getByRole('link', { name: 'Quét QR để mở checklist', exact: true }).click();
    await tech.getByLabel('Nhập chuỗi mã QR').fill(label.token);
    await tech.getByRole('button', { name: 'Dùng mã đã nhập', exact: true }).click();
    const checklist = tech.getByRole('form', { name: 'Checklist bảo trì', exact: true });
    const first = checklist.getByRole('group', { name: /^1\. Đo áp suất/ });
    const second = checklist.getByRole('group', { name: /^2\. Kiểm tra rò rỉ/ });
    await first.getByLabel('Đạt', { exact: true }).check();
    await second.getByLabel('Không đạt', { exact: true }).check();
    await second.getByLabel('Ghi chú mục 2').fill('Phớt rò nước (tổng hợp)');
    const submit = checklist.getByRole('button', { name: 'Gửi checklist', exact: true });
    await submit.click();
    await expect(checklist.getByRole('alert')).toContainText('PHOTO_REQUIRED');
    await first.getByLabel('Ảnh mục 1 (bắt buộc)').setInputFiles(photo('ap-suat.png'));
    await submit.click();
    await expect(checklist).toBeHidden();
    await expect(tech.getByRole('status').filter({ hasText: 'Đã gửi checklist' })).toBeVisible();
    const results = tech.getByRole('list', { name: 'Kết quả checklist' });
    const link = results.getByRole('link', { name: /^Phản ánh liên kết #\d+$/ });
    await expect(link).toHaveCount(1);
    const ticket = /#(\d+)/.exec((await link.textContent()) ?? '')![1]!;
    // The new ticket is not assigned to anyone yet, so its reporter-technician may not open it.
    test.info().annotations.push({
      type: 'technician opens the linked ticket',
      description: String((await call(tech, 'GET', `/tickets/${ticket}`)).status),
    });

    // 6. The BQL head confirms the work and follows the link to the ticket (FR-MNT-05, 08).
    await openMenu(bql, 'Bảo trì định kỳ');
    await bql.getByRole('link', { name: `Mở việc ${code}`, exact: true }).click();
    await bql.getByRole('button', { name: 'Xác nhận hoàn tất', exact: true }).click();
    await expect(
      bql.getByRole('status').filter({ hasText: 'Đã xác nhận hoàn tất công việc' }),
    ).toBeVisible();
    await expect.poll(async () => (await myTask())?.status).toBe('done');
    await bql.getByRole('link', { name: `Phản ánh liên kết #${ticket}`, exact: true }).click();
    await expect(
      bql.getByRole('heading', { name: `Chi tiết phản ánh #${ticket}`, exact: true }),
    ).toBeVisible();
    await expect(bql.getByText(code, { exact: false }).first()).toBeVisible();

    // The desk finds the same ticket in its queue.
    const desk = await c.as('cskh');
    await openMenu(desk, 'Phản ánh sự cố');
    await desk.getByLabel('Trạng thái', { exact: true }).selectOption('new');
    await expect(
      desk.getByRole('link', { name: `Mở phản ánh ${ticket}`, exact: true }),
    ).toBeVisible();

    // 7. Overdue report (FR-MNT-07).
    await openMenu(bql, 'Bảo trì định kỳ');
    await bql.getByLabel('Từ ngày').fill(today);
    await bql.getByLabel('Đến ngày').fill(today);
    await bql.getByRole('button', { name: 'Xem báo cáo', exact: true }).click();
    const report = bql.getByRole('table', { name: `Báo cáo ${today} đến ${today}` });
    await expect(report).toContainText('Việc đã đến hạn');
    await expect(report).toContainText('Trạng thái: Hoàn tất');

    expect(c.problems).toEqual([]);
  } finally {
    await c.close();
  }
});
