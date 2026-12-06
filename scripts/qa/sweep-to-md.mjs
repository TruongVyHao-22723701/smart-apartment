// Turns the JSON of role-sweep.mjs into the Vai trò × Mục menu table (stdout). Dev only.
import { readFileSync } from 'node:fs';
const rows = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const ROLE = {
  sysadmin: 'SYSADMIN',
  bql: 'BQL_HEAD',
  cskh: 'ADMIN_CSKH',
  ketoan: 'ACCOUNTANT',
  thuquy: 'TREASURER',
  bqt: 'BQT_REP',
  kythuat: 'TECH',
  cudan: 'RESIDENT',
  baove: 'GUARD',
  doimatkhau: 'GUARD (đổi MK)',
};
console.log('| Vai trò | Mục menu | Đường dẫn | Kết quả | Lỗi / ghi chú |\n|---|---|---|---|---|');
for (const r of rows) {
  const k = r.login.split('.')[0];
  const notes = [];
  if (r.error) notes.push(r.error);
  if (r.http?.length) notes.push(`HTTP: ${r.http.join(', ')}`);
  if (r.pageerr?.length) notes.push('lỗi JS chưa bắt');
  if (r.bad && r.bad.toLowerCase() !== 'nan') notes.push(`chữ lạ: ${r.bad}`);
  const ok = !r.error && !r.pageerr?.length && !(r.bad && r.bad.toLowerCase() !== 'nan');
  console.log(
    `| ${ROLE[k] ?? k} | ${r.menu} | ${r.href ?? ''} | ${ok ? (r.http?.length ? 'Chạy (403 dự phòng)' : 'Chạy') : 'LỖI'} | ${notes.join('; ') || '—'} |`,
  );
}
