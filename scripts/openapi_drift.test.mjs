import test from 'node:test';
import assert from 'node:assert/strict';
import { parseContract, parseOpenapi, compare } from './openapi_drift.mjs';

const md = [
  '## 7. Khác',
  '| `GET /ignored` | ngoài §8 | session | - | - |',
  '## 8. Danh mục endpoint',
  '### 8.1. Xác thực (AUTH)',
  '| Endpoint | Mô tả | Quyền | Idem | FR |',
  '|---|---|---|---|---|',
  '| `POST /auth/login` | Đăng nhập | public | - | NFR-01 |',
  '| `PATCH /accounts/{id}` | Đặt lại; không áp cho chính mình ⇒ 403 `FORBIDDEN` | `account.manage` | - | FR-AUTH-07 |',
  '| `GET /units/{uid}/credit` | Dư có | `receivable.read` | - | FR-PAY-03 |',
  '| `GET /only-in-doc` | chưa làm | session | - | - |',
  '## 9. Hợp đồng',
  '| `POST /after` | ngoài §8 | - | - | - |',
].join('\n');

const api = {
  paths: {
    '/auth/login': { post: { responses: { 200: {}, 401: {} } } },
    '/accounts/{accountId}': { patch: { responses: { 200: {} } }, delete: { responses: { 204: {} } } },
    '/units/{id}/credit': { get: { responses: { 200: {} } }, parameters: [] },
  },
};

test('parseContract chỉ đọc §8 và rút mã trạng thái', () => {
  const c = parseContract(md);
  assert.deepEqual(c.map((e) => e.key), ['post /auth/login', 'patch /accounts/{}', 'get /units/{}/credit', 'get /only-in-doc']);
  assert.deepEqual(c[1].statuses, ['403']);
});

test('parseOpenapi bỏ khóa không phải phương thức', () => {
  assert.equal(parseOpenapi(api).length, 4);
});

test('compare báo thiếu, thừa, lệch mã; tên tham số không quan trọng', () => {
  const r = compare(parseContract(md), parseOpenapi(api));
  assert.deepEqual(r.missing.map((e) => e.path), ['/only-in-doc']);
  assert.deepEqual(r.extra.map((e) => `${e.method} ${e.path}`), ['delete /accounts/{accountId}']);
  assert.equal(r.status.length, 1);
  assert.deepEqual(r.status[0].lack, ['403']);
  assert.equal(r.matched, 3);
});
