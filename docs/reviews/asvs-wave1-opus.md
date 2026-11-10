# Review — ASVS đợt 1, T08-L0B-12 (Claude opus-architect, 10/11/2026)

**Scope:** `docs/reviews/asvs-wave1.md` đối chiếu mã: `apps/api/src/app.setup.ts`, `auth/auth.guard.ts`, `auth/auth.controller.ts`, `auth/session.service.ts`, `auth/auth.config.ts`, `auth/password.ts`, `auth/auth.service.ts` (khóa tạm, đổi phiên), `auth/policy/policy.guard.ts`, `files/*` (controller, service, rules, storage), `platform/errors/problem.filter.ts`, `platform/logging/logger.params.ts`, `platform/ratelimit` (lướt), `ops/deploy/Caddyfile.app`, `ops/deploy/edge/*`, `ops/deploy/compose.app.yaml`, `Dockerfile` (dòng ENV), `ops/https/Caddyfile`, `apps/web/index.html`, `apps/web/src` (tìm mẫu phá CSP), `e2e/run.mjs`. Chạy lại `npm audit --omit=dev --json` ở gốc repo.
**Branch + commit SHA reviewed:** `claude/l0b-12-asvs@e8efc03291ed4f675d98d5c50610a696182fd4cd`.
**Not reviewed:** resolver kiểm quyền tải tệp của từng module (`FileAccessRegistry.register` ở CFG/MTR/PAY/TKT/MNT/NTF) — đã review theo lát; không chạy NT-A/NT-F hay trình duyệt; không đối chiếu văn bản ASVS gốc.
**Rule:** do not edit APPROVED documents. Report findings here; the author responds; the user decides.

## Đã kiểm bằng mã và xác nhận "Đạt" (FACT)
- Hết hạn phiên **được thực thi** ở SQL: `session.service.ts:79-85` lọc `revoked_at`, `idle_expires_at > now`, `absolute_expires_at > now`, `u.status='active'`, `created_at >= password_changed_at`; idle trượt nhưng bị chặn bởi `least(..., absolute)`.
- CSRF: header `X-CSRF-Token` so khớp băm trong DB bằng `timingSafeEqual` (`session.service.ts:118-123`); Origin/Sec-Fetch-Site kiểm trước cả route `@Public` (`auth.guard.ts:70-71,107-115`); `same-site` bị từ chối nên staging (cùng site với prod) không CSRF được prod.
- Đăng nhập cấp token mới, thu hồi phiên cũ của trình duyệt (`auth.service.ts:162-163`); đổi mật khẩu thu hồi hết.
- argon2id 19 MiB/t=2/p=1, NFC, verify giả (`password.ts`).
- Tải tệp: id phải là bigint, 404 chung cho thiếu/xóa/không có quyền; khóa lưu trữ qua regex chống thoát thư mục (`file-storage.ts:18,66`); multer chạy sau guard (interceptor); Caddy `/files/*` → 404.
- `APP_ORIGINS` bắt buộc trong compose; `NODE_ENV=production`, `FILE_STORAGE_DIR` đặt trong `Dockerfile`; edge chỉ nhận dải Cloudflare, ghi đè `X-Forwarded-For`.
- `npm audit --omit=dev`: 0 Critical, 0 High, 3 Moderate — khớp báo cáo.
- Web: không thấy script/style nội tuyến, `innerHTML`, `eval`, `ScrollRestoration`, `<style>` trong `apps/web/src` và `index.html` (tìm tĩnh).

## Findings
| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| RV-01 | Low | báo cáo §3 H4, §5 "Mở" | `npm audit` đề xuất **hạ** `node-pg-migrate` 9.0.0 → 7.6.1 (`fixAvailable.version=7.6.1`, `isSemVerMajor`), không phải "nâng" như §5 viết. Ngoài ra `node-pg-migrate` nằm trong `dependencies` của `apps/api` nên có trong ảnh api runtime, không chỉ ảnh migrate. | FACT: `npm audit --omit=dev --json`; `apps/api/package.json` | Sửa chữ "nâng" thành "hạ cấp (không khuyến nghị)"; mặc định chấp nhận rủi ro Moderate; phương án thay thế (cần đồng ý): `overrides` glob/minimatch lên bản vá, hoặc chuyển `node-pg-migrate` ra khỏi runtime api |
| RV-02 | Low | `auth/policy/enforcer.ts:118`; báo cáo §1 "Lỗi và nhật ký" | Báo cáo nói "lỗi DB chỉ tên + SQLSTATE", nhưng enforcer ghi nguyên `err.message` khi audit `authz.denied` lỗi; thông điệp `pg` có thể trích giá trị đầu vào. | FACT (mã); ASSUMPTION: thông điệp chứa dữ liệu người dùng trong một số lỗi | Ghi `name` + `code` như `ProblemFilter`; hoặc ghi hạn chế trong báo cáo |
| RV-03 | Low | `problem.filter.ts:70,92`; báo cáo §1 | "Nguyên nhân vào log" nói quá: log chỉ có `name`/`code`, không message/stack. An toàn nhưng chẩn đoán 5xx khó. | FACT | Sửa câu chữ; cân nhắc log stack (không message) ở mức debug |
| RV-04 | Low | `auth.guard.ts:16`, `auth.controller.ts:69`; báo cáo §1 "Phiên" | Bản sao CSRF token trong cookie **không HttpOnly** `__Host-sa_csrf` (web đọc `document.cookie`) không được ghi trong báo cáo. Thiết kế chấp nhận được (server so với băm DB, `__Host-` chặn cookie tossing), nhưng XSS đọc được token. | FACT | Ghi rõ vào hàng "Phiên" + lý do chấp nhận |
| RV-05 | Low | `ops/deploy/Caddyfile.app` (CSP); báo cáo §1 dòng 25 | `'wasm-unsafe-eval'` có trong CSP nhưng `zxing-wasm` chưa cài/không dùng (chỉ `BarcodeDetector`, `features/qr-poc/native.ts`) — nới CSP không cần thiết. | FACT: không có `zxing` trong `package.json` nào | Bỏ `'wasm-unsafe-eval'` đến khi thật sự thêm zxing-wasm (chủ `ops/` quyết) |
| RV-06 | Low | báo cáo §3 H2; `e2e/run.mjs:172-186` | CSP chưa từng được thực thi với SPA thật: E2E phục vụ bản build bằng server tĩnh riêng, không qua Caddy, nên "Đạt" của hàng Cấu hình chỉ dựa trên đọc mã. Tìm tĩnh không thấy mẫu phá CSP. | FACT (E2E), ASSUMPTION (không có vi phạm khi chạy) | Giữ H2, cụ thể hơn: E2E (hoặc smoke staging) gửi đúng header CSP của `Caddyfile.app` và bắt `securitypolicyviolation` |
| RV-07 | Low | báo cáo §1 "Tệp", "Mật mã lưu trữ" | (a) magic bytes chỉ xét 16 byte đầu: tệp đa định dạng / PDF có JS / EXIF (GPS) ảnh không bị loại — giảm nhẹ nhờ `attachment` + `sandbox` + dữ liệu giả; (b) mục §15 "băm mã QR" không được nhắc — hiện không có bảng mã QR bí mật nên nên ghi "không áp dụng + lý do". | FACT (mã, schema không có cột mã QR băm) | Ghi hai hạn chế này; không sửa mã trong MVP |

## Author response (filled by the other agent, one row per finding)
| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| RV-01 | ACCEPT | Xác minh: package.json ghim 9.0.0, bản sửa là hạ cấp | Báo cáo sửa H4; mặc định chấp nhận rủi ro, chờ người dùng |
| RV-02 | ACCEPT | Xác minh enforcer.ts:118 | Ghi H5, sửa mã ở PR riêng |
| RV-03 | ACCEPT | Xác minh problem.filter.ts | Sửa câu chữ báo cáo |
| RV-04 | ACCEPT | Xác minh auth.controller.ts:69 (httpOnly=false) | Báo cáo ghi rõ mô hình double-submit |
| RV-05 | DEFER | CSP nằm ở ops/, ngoài phạm vi L0B-12 | Ghi H6; chủ ops/ bỏ khi PoC-6 xong |
| RV-06 | DEFER | Cần staging/E2E qua Caddy | Ghi H6, H2 |
| RV-07 | ACCEPT | Hạn chế thật | Báo cáo ghi 16 byte đầu |

## Re-check (reviewer, after fixes)
| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| RV-01 | | |

## Needs the user
- RV-01: xử lý 3 Moderate qua `node-pg-migrate`. Mặc định: chấp nhận rủi ro (không hạ cấp, không `npm audit fix`), ghi lý do; Q12 vẫn đạt.
- RV-05: bỏ `'wasm-unsafe-eval'` khỏi CSP. Mặc định: bỏ, thêm lại khi cài zxing-wasm.

## Checkpoint
Xong: kiểm mã các khẳng định "Đạt"; 0 High, 0 Medium, 7 Low. Quyết định: không có gì chặn merge. Mở: RV-01, RV-05 (người dùng/chủ `ops/`). Tiếp: tác giả điền Author response, sửa câu chữ báo cáo.
