// QA UI checks (dev only): the GVHD complaints, verified on screen (element inside the viewport).
import { chromium } from '@playwright/test';
const pw = JSON.parse(process.env.QA_PASSWORDS);
const base = process.env.QA_BASE ?? 'http://localhost:5173';
const b = await chromium.launch();
const out = [];
const rec = (n, ok, d = '') => {
  out.push({ n, ok, d });
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${n} ${d}`);
};
async function as(name, viewport = { width: 1366, height: 800 }) {
  const login = `${name}.demo@example.test`;
  const p = await (await b.newContext({ baseURL: base, viewport })).newPage();
  await p.goto('/login');
  await p.getByLabel('Tên đăng nhập').fill(login);
  await p.getByLabel('Mật khẩu', { exact: true }).fill(pw[login]);
  await p.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await p.getByRole('button', { name: 'Đăng xuất', exact: true }).waitFor();
  await p.waitForLoadState('networkidle');
  return p;
}
const inView = async (loc) => {
  const bb = await loc.first().boundingBox();
  const vp = loc.page().viewportSize();
  return !!bb && bb.y >= 0 && bb.y + Math.min(bb.height, 40) <= vp.height;
};

// QR khách: create, QR shows in viewport
{
  const p = await as('cudan');
  await p.goto('/access-passes');
  await p.waitForLoadState('networkidle');
  const forms = await p.locator('main button').allInnerTexts();
  rec('QR: nút trên trang', forms.length > 0, forms.slice(0, 8).join(' | '));
  await p.getByRole('button', { name: 'Tạo QR mới', exact: true }).click(); // form opens as a dialog
  const create = p.getByRole('dialog').getByRole('button', { name: 'Tạo QR', exact: true });
  const lab = p.getByLabel(/Tên khách|Nhãn|Khách/).first();
  if (await lab.count()) await lab.fill('QA UI Khách');
  await create.scrollIntoViewIfNeeded();
  await create.click();
  await p.waitForTimeout(1500);
  const img = p
    .locator(
      'main canvas, main svg[role=img], main img[alt*="QR"], main [aria-label*="QR"] svg, main canvas',
    )
    .first();
  rec('QR: ảnh QR hiện sau khi tạo', (await img.count()) > 0, '');
  if (await img.count())
    rec(
      'QR: ảnh QR nằm trong màn hình',
      await inView(img),
      JSON.stringify(await img.boundingBox()),
    );
  rec(
    'QR: có nút tải/lưu',
    (await p.getByRole('button', { name: /Tải|Lưu|Download/ }).count()) +
      (await p.getByRole('link', { name: /Tải|Lưu/ }).count()) >
      0,
  );
  await p.close();
}
// Phản ánh: click row opens detail in view
{
  const p = await as('cudan');
  await p.goto('/tickets');
  await p.waitForLoadState('networkidle');
  const row = p.locator('main tbody tr').first();
  rec('Phản ánh: có dòng', (await row.count()) > 0);
  if (await row.count()) {
    await row.click();
    await p.waitForTimeout(1200);
    const hd = p.getByRole('heading', { name: /Phản ánh #|Chi tiết/ }).first();
    rec(
      'Phản ánh: bấm dòng mở chi tiết',
      (await hd.count()) > 0 || p.url().includes('/tickets/'),
      p.url(),
    );
    if (await hd.count()) rec('Phản ánh: chi tiết trong màn hình', await inView(hd));
  }
  await p.close();
}
// Chuông thông báo cư dân
{
  const p = await as('cudan');
  const bell = p.locator('[aria-label^="Thông báo"]').first();
  rec('Chuông thông báo hiện cho cư dân', (await bell.count()) > 0);
  if (await bell.count()) {
    await bell.click();
    await p.waitForTimeout(800);
    rec(
      'Chuông mở danh sách có nội dung',
      (await p
        .locator('[role=dialog],[role=menu],aside,div')
        .filter({ hasText: /Nhắc thanh toán|Phản ánh có cập nhật|Đã xác nhận/ })
        .count()) > 0,
    );
  }
  await p.close();
}
// Kế toán: màn chờ xác nhận có hành động
{
  const p = await as('ketoan');
  await p.goto('/payment-claims');
  await p.waitForLoadState('networkidle');
  const t = await p.locator('main').innerText();
  rec(
    'Kế toán: màn chờ xác nhận chuyển khoản',
    /Chờ xác nhận chuyển khoản/.test(t) &&
      (await p.getByRole('button', { name: /Xác nhận|Từ chối|Xem/ }).count()) > 0,
  );
  await p.close();
}
// Trang chủ mỗi vai trò: không còn câu "chọn chức năng trong menu"
for (const n of [
  'cudan',
  'cskh',
  'bql',
  'bqt',
  'ketoan',
  'thuquy',
  'kythuat.toa-a',
  'baove.toa-a',
  'sysadmin',
]) {
  const p = await as(n);
  await p.goto('/');
  await p.waitForLoadState('networkidle');
  await p.waitForTimeout(800);
  const t = (await p.locator('main').innerText()).replace(/\s+/g, ' ');
  rec(
    `Trang chủ ${n}`,
    t.length > 200 && !/Chọn một chức năng|sẽ xuất hiện|đang phát triển/i.test(t),
    `len=${t.length}`,
  );
  await p.close();
}
await b.close();
console.log(`\n${out.filter((x) => !x.ok).length} FAIL / ${out.length}`);
