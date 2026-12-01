# Handoff: e2e DEMO-01…08 (QA 03/12)

## Trạng thái bàn giao (01/12, session đầu dừng vì ngữ cảnh 250k)
- Xong và đã commit trên nhánh `claude/sleepy-diffie-7660e2` (đã merge main đến #197): helpers, spec DEMO-01/06/07
  (đạt khi chạy riêng và chạy chung **trước** khi merge #197), sửa FE QA-03/04/05, `docs/plan/qa-findings-0312.md`
  (QA-01…11). Sau merge: web typecheck và `MeterPage` test PASS (9/9); **chưa chạy lại e2e** (S19 OCR đổi `MeterPage`).
- Đã kiểm lại trong mã: QA-11 đúng (`auth/admin/admin.service.ts` ~371 từ chối cấp `RESIDENT`; `auth.service.ts` `me`
  chỉ đọc `role_assignment`) ⇒ cư dân tạo mới không có menu. Auth: cần session riêng + opus review (D-137), không sửa ở đây.
- Chưa viết: DEMO-08, 05, 02, 03, 04. Giao `sonnet-engineer`, mỗi agent 2 spec (giới hạn 30 lượt/đợt, tiếp một lần bằng
  SendMessage; 3 spec mất ~40 phút). Chạy song song thì mỗi agent cần cổng DB/tên container/tệp env riêng.
- Runner tạm: chép `_dev.mjs`, `_one.mjs` từ thư mục ghi chú chung `...\side-session-notes\local_3663ec27-...\qa-demo-runner`
  vào `e2e/` (đã loại trong `.git/info/exclude`; xong việc thì xóa 3 dòng `_dev*`/`_one` đó). `_dev.mjs` dùng `docker run`
  container `sa-qa-e2e` vì Compose hết dải mạng; chạy: `npm exec --offline -c "node e2e/_dev.mjs"` (nền). API chết khi reset
  DB lúc đang chạy (QA-09): khởi động lại stack. `npm ci` lỗi EPERM argon2 = còn tiến trình node của worktree.
- Worktree mới: `npm ci` trước (ổ C còn ~1,5 GB).
- Cuối task: báo coordinator ≤ 400 ký tự mở đầu bằng link PR + số lỗi chặn (hiện 2: QA-11, QA-02).

## Mục tiêu
Một spec Playwright cho mỗi DEMO trong `e2e/demo/demo-0N.spec.ts` (định nghĩa: `docs/analysis/success-criteria-v0.1.md` §3
dòng 101–110; tiêu chí SC ở §2). Mục tiêu chính: **phát hiện lỗi chặn demo** trên màn FE vừa merge (#189, #191, #192).
Lỗi nhỏ, rõ ràng: sửa trong cùng PR. Lỗi lớn, cần quyết định, hoặc thuộc module đang có session khác sửa (QR S14-4/S15-1,
Web Push `ntf`, S19 OCR): ghi `docs/plan/qa-findings-0312.md` (mức độ Chặn/Cao/Vừa/Thấp, bước tái hiện, tệp liên quan),
không sửa. Không đổi quy tắc nghiệp vụ, quyền, bảo mật; không thêm package; không merge.

## Chạy (một spec mỗi lần, không chạy cả bộ — D-137)
- Stack đang chạy nền: `node e2e/_dev.mjs` (DB docker `sa-qa-e2e` cổng 55448, API + HTTPS, ghi `e2e/_dev-env.json`).
- Chạy: `node e2e/_one.mjs demo-01` (reset DB + seed rồi chạy spec); `--keep` giữ DB.
- Sửa web: `npm run build -w @sa/web` (dist được phục vụ trực tiếp). Sửa API: cần dựng lại stack (báo phiên chính).
- Lỗi test: Playwright in đường dẫn `error-context.md` (ảnh chụp cây trang). `E2E_OUTPUT_DIR` nằm ở thư mục temp.
- `e2e/_*` là tệp tạm (đã loại trong `.git/info/exclude`), **không commit**; `_dev-env.json` chứa mật khẩu tạm.
- Kiểm: `npx tsc -p e2e/tsconfig.json`, `npx eslint e2e`, `npx prettier --write e2e`.

## Hỗ trợ có sẵn (`e2e/demo/helpers.ts`, đọc trước)
`cast(browser)` (mỗi tài khoản một context, gom `problems` = pageerror + 5xx; **mỗi spec phải
`expect(c.problems).toEqual([])`** và `c.close()` trong `finally`), `openMenu`, `api`/`call`/`list`, `photo()`/`upload`,
`building`/`unit`/`meter`, `ensurePeriods`/`ensureReading`/`ensureLocked`/`ensureIssued`. Helpers đã typecheck, chưa chạy.
Spec đặt `test.setTimeout(180_000)`. Bước chính của kịch bản làm qua UI; dữ liệu nền chuẩn bị qua API.

## Dữ liệu và ràng buộc
- Tài khoản: `<mã>.demo@example.test`: sysadmin, bql, cskh, ketoan, thuquy, bqt, kythuat.toa-a, kythuat.toa-b, cudan
  (chủ căn A-0101), baove.toa-a (`db/seed/data.mjs`). Cư dân có sẵn ở A-0102 (chủ + thuê), A-0103/B-0103 không tài khoản.
- Đồng hồ `WM-<căn>`, tổng `WM-A-MASTER`. Cổng G1/G2 mỗi tòa. Cấu hình: `db/seed/cfg-data.mjs`.
- DB dùng chung khi CI chạy cả bộ, thứ tự: auth, demo/01…08, pwa, res. **Không** đổi mật khẩu/vai/quan hệ của tài khoản
  seed (res.spec và pwa.spec cần cudan còn căn A-0101; res.spec bấm căn đầu danh sách). DEMO-07 tạo cư dân/tài khoản mới
  trên căn khác (ví dụ A-0201). Mỗi spec phải chạy được một mình và chạy sau spec trước.
- Dòng thời gian kỳ: m-11 mốc đầu (kỳ 'first' = irregular), m-10…m-4 chuỗi A3 (DEMO-08, tòa B, chỉ tính kỳ **đã khóa**,
  cần ≥ 6 kỳ lịch sử); m-3 mốc, m-2 kỳ lập phí đã quá hạn (hạn = ngày chốt + 15) cho DEMO-01/06/07; tháng hiện tại để mở.
  Ngày đo = `cutoff_date` của kỳ; chỉ số cùng đồng hồ phải tăng theo ngày (`READING_DECREASE`). CI chạy ngày thật.
- Lô phí: ACCOUNTANT lập + trình; BQL_HEAD "Xác nhận đã kiểm" → "Duyệt lô" → "Phát hành" (job nền chạy trong API);
  BQT chỉ khi trạng thái `pending_bqt`.
- Giới hạn đăng nhập đã nới cho e2e trong `e2e/run.mjs`.
- Thân request: xem `apps/api/openapi.json`; mọi POST ghi dùng header `Idempotency-Key` (helper tự gắn).
- Màn: `apps/web/src/features/*`; menu theo vai: `apps/web/src/app/RoleShell.tsx` (người nhiều vai có ô "Vào với tư cách…").

## Nghi vấn đã thấy khi đọc mã (cần xác nhận bằng spec)
1. `features/meter/MeterPage.tsx` gọi `GET /meters` chỉ `limit: 100` trong khi seed có 122 đồng hồ ⇒ kế toán (toàn dự án)
   không chọn được đồng hồ phần cuối tòa B và nhãn hiện `#id`. Sửa nhỏ: đi hết `next_cursor`.
2. `fee/ResidentFeePage.tsx` hiện "Kỳ {period_id}", `FeeBatchPage` hiện "Căn {unit_id}" (mã số thay vì mã căn/kỳ) — Thấp,
   chỉ sửa nếu API đã trả hoặc vai đó đọc được mã.

## Việc còn lại
1. Viết + chạy `demo-01…08`. 2. Ghi `docs/plan/qa-findings-0312.md` (kể cả khi không có lỗi chặn: nêu phạm vi chưa phủ).
3. Cập nhật `e2e/README.md` một đoạn ngắn; `e2e.yml` `timeout-minutes` 15 → 25 nếu cần (đã có `workflow_dispatch`).
4. Code-review medium, `npm run sync:main -- --push`, PR theo template, `gh workflow run e2e.yml --ref <nhánh>`.
