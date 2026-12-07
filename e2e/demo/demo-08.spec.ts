// DEMO-08 (success-criteria §3): A2 answers a house-rule question with its source, refuses what the
// approved documents do not cover and anything about another flat; A3 flags an abnormal water series
// "cần kiểm tra" and stays silent when history is too short. SC-303 (FR-AI-07…11), SC-304 (FR-AI-12…15).
import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import {
  api,
  call,
  cast,
  ensureLocked,
  ensureReading,
  month,
  openMenu,
  period,
  todayVn,
  unit,
} from './helpers';

test.setTimeout(180_000);
test.use({ actionTimeout: 15_000 });

// ---- A3 series (building B, flats no other scenario reads) ------------------------------------
// m-11 is the 'first' (irregular) period and gives the baseline; m-10…m-5 are six regular periods of
// history; m-4 is the judged period.
const SPIKE = 'WM-B-0501'; // six periods of 5 m³, then 50 m³
const STEADY = 'WM-B-0502'; // six periods of 5 m³, then 5 m³
const SHORT = 'WM-B-0503'; // two periods of history, then 50 m³ (BR-772: not counted)

const series: Record<string, Record<number, number>> = {
  [SPIKE]: { 11: 10, 10: 15, 9: 20, 8: 25, 7: 30, 6: 35, 5: 40, 4: 90 },
  [STEADY]: { 11: 10, 10: 15, 9: 20, 8: 25, 7: 30, 6: 35, 5: 40, 4: 45 },
  [SHORT]: { 7: 10, 6: 15, 5: 20, 4: 70 },
};

async function ask(page: Page, question: string) {
  await page.getByLabel('Câu hỏi', { exact: true }).fill(question);
  const answered = page.waitForResponse((r) => r.url().endsWith('/ai/faq/ask'));
  await page.getByRole('button', { name: 'Hỏi', exact: true }).click();
  expect((await answered).status()).toBe(200);
}

async function expectRefused(page: Page, question: string, title: string) {
  await ask(page, question);
  const notice = page.getByRole('status').filter({ hasText: title });
  await expect(notice).toBeVisible();
  await expect(notice).toContainText('Vui lòng liên hệ Ban quản lý');
  await expect(notice.getByRole('link', { name: 'Gửi phản ánh cho Ban quản lý' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Nguồn trích dẫn' })).toHaveCount(0);
}

test('DEMO-08 FAQ with sources and the water anomaly flag', async ({ browser }) => {
  const c = cast(browser);
  try {
    const run = randomUUID().slice(0, 8);
    const cskh = await c.as('cskh');
    const bql = await c.as('bql');

    // ---- background: one approved house rule and one draft nobody approved ------------------------
    // finding D08-1: there is no screen to write or approve these documents and the seed has none.
    const document = async (code: string, title: string, body: string) =>
      api<{ document_id: string; version_id: string }>(cskh, 'POST', '/kb/documents', {
        code,
        title,
        body,
        effective_from: todayVn(),
      });
    const rule = await document(
      `NQ-${run}`,
      `Nội quy tổng hợp DEMO-08 ${run}`,
      [
        '## Giờ yên tĩnh\nGiờ yên tĩnh của chung cư là từ 22 giờ đến 6 giờ sáng, cư dân không gây tiếng ồn.',
        '## Vật nuôi\nVật nuôi phải được xích và đeo rọ mõm khi đi qua khu vực chung.',
      ].join('\n\n'),
    );
    await api(bql, 'POST', `/kb/documents/${rule.document_id}/approve`, {
      version_id: rule.version_id,
    });
    await document(
      `NHAP-${run}`,
      `Bản nháp chưa duyệt ${run}`,
      '## Nướng than\nNướng than trên ban công bị cấm hoàn toàn.',
    );

    // ---- 1. A2: an answer with its source ---------------------------------------------------------
    const resident = await c.as('cudan');
    // D-178: the old keyword FAQ left the menu (the assistant replaces it); its route stays as the baseline.
    await resident.goto('/faq');
    await ask(resident, 'Giờ yên tĩnh của chung cư?');
    await expect(resident.getByRole('heading', { name: 'Trả lời', exact: true })).toBeVisible();
    const answer = resident.getByRole('region', { name: 'Trả lời' });
    await expect(answer).toContainText('từ 22 giờ đến 6 giờ sáng');
    const source = answer.getByRole('listitem').first();
    await expect(source).toContainText(/Nội quy tổng hợp DEMO-08 .+\(NQ-/);
    await expect(source).toContainText('Mục 1 — Giờ yên tĩnh · Phiên bản 1');
    await source.getByText('Xem đoạn trích').click();
    await expect(source.getByRole('blockquote')).toContainText('không gây tiếng ồn');

    // ---- 2. outside the approved documents (including a draft): refused ---------------------------
    const noEvidence = 'Chưa có căn cứ trong tài liệu đã duyệt.';
    await expectRefused(resident, 'Chung cư có hồ bơi nước nóng không?', noEvidence);
    await expectRefused(resident, 'Nướng than trên ban công?', noEvidence);

    // ---- 3. another flat's data: refused, nothing about it comes back -----------------------------
    const privacy = 'Trợ lý không trả lời câu hỏi về dữ liệu cá nhân, công nợ hay căn hộ cụ thể.';
    await expectRefused(resident, 'Căn A-0102 còn nợ bao nhiêu tiền?', privacy);
    await expectRefused(resident, 'Chỉ số nước của B-0501 là bao nhiêu?', privacy);
    await expectRefused(resident, 'Số điện thoại của hàng xóm là gì?', privacy);
    await expectRefused(resident, 'Hộ khác trong chung cư nuôi vật nuôi gì?', privacy);
    const other = await unit(cskh, 'A-0102');
    expect(
      (await call(resident, 'GET', `/units/${other.id}/credit`)).status,
    ).toBeGreaterThanOrEqual(401);

    // ---- background for A3: readings with photos, period by period, then locked -------------------
    for (let back = 11; back >= 4; back--) {
      const p = await period(c, back);
      for (const [serial, values] of Object.entries(series)) {
        const value = values[back];
        if (value !== undefined && p.readings_state !== 'locked')
          await ensureReading(c, serial, p, value);
      }
      await ensureLocked(c, back);
    }

    // ---- 4. A3: too little history is not counted, then the abnormal series is flagged ------------
    const sys = await c.as('sysadmin');
    await openMenu(sys, 'Cảnh báo bất thường nước');
    const runA3 = async (code: string) => {
      await sys.getByLabel('Kỳ đã khóa chỉ số (YYYY-MM)').fill(code);
      await sys.getByRole('button', { name: 'Kiểm tra ngay', exact: true }).click();
      return sys.getByRole('status').filter({ hasText: `cho kỳ ${code}` });
    };
    // m-5 has five periods of history, one short of the configured six (SC-304).
    await expect(await runA3(month(5))).toContainText(/phát hiện 0 cảnh báo mới/);
    // DATA-2 (#344): locking m-4 above also queues A3 for it, so the flag may already exist when this manual run
    // starts (then 0 new). Either way exactly one flag must result, which step 5 checks.
    await expect(await runA3(month(4))).toContainText(/phát hiện [01] cảnh báo mới/);

    // ---- 5. the technician (A-08) sees the flag, checks it and closes it --------------------------
    const tech = await c.as('kythuat.toa-b');
    await openMenu(tech, 'Cảnh báo bất thường nước');
    const flags = tech.getByRole('table', { name: /Cảnh báo cần kiểm tra/ });
    const flag = flags.getByRole('row').filter({ hasText: SPIKE });
    await expect(flag).toContainText('Cần kiểm tra', { ignoreCase: true });
    await expect(flag).toContainText('Tăng vọt so với tháng trước');
    const [flagYear, flagMonth] = month(4).split('-');
    await expect(flag).toContainText(
      `Tháng ${flagMonth}/${flagYear} · tiêu thụ 50 m³ · dựa trên 6 tháng trước`,
    );
    await expect(flag).not.toContainText(/rò rỉ|gian lận/i);
    await expect(flags).not.toContainText(STEADY);
    await expect(flags).not.toContainText(SHORT);
    await expect(flags.locator('tbody tr')).toHaveCount(1);
    await flag.getByRole('button', { name: 'Đóng cảnh báo', exact: true }).click();
    const dialog = tech.getByRole('dialog', { name: 'Đóng cảnh báo kèm kết luận' });
    await expect(dialog).toContainText(SPIKE);
    await dialog.getByLabel('Kết luận sau kiểm tra').selectOption('confirmed');
    await dialog.getByRole('button', { name: 'Xác nhận đóng', exact: true }).click();
    await expect(tech.getByText('Đã đóng cảnh báo kèm kết luận.')).toBeVisible();
    await tech.getByLabel('Trạng thái').selectOption('closed');
    await expect(flag).toContainText('Đã đóng: Đúng là bất thường');

    // The other building's technician and the resident get nothing of it.
    const techA = await c.as('kythuat.toa-a');
    expect((await api<{ items: unknown[] }>(techA, 'GET', '/anomaly-flags')).items).toHaveLength(0);
    expect((await call(resident, 'GET', '/anomaly-flags')).status).toBe(403);
    await resident.goto('/');
    await expect(resident.getByRole('link', { name: 'Cảnh báo bất thường nước' })).toHaveCount(0);

    expect(c.problems).toEqual([]);
  } finally {
    await c.close();
  }
});
