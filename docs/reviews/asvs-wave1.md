# Rà ASVS chọn lọc — đợt 1 (T08-L0B-12)

**Ngày:** 10/11/2026. **Nhánh:** `claude/l0b-12-asvs` từ `origin/main` (sau #149). **Người rà:** Claude (Sonnet). **Opus review:** xem cuối tệp.
**Cơ sở:** security-design §15 (SOURCE CLAIM, không tuyên bố chứng nhận ASVS). Ngưỡng Q12: không còn High/Critical trong `npm audit --omit=dev` hoặc có lý do; mỗi mục §15 có đạt / không áp dụng.
**Phương pháp:** đọc mã và cấu hình tại `main` (R); đối chiếu test hiện có (T). Không chạy lại NT-A/NT-F trong PR này vì PR **không đổi mã ứng dụng** (chỉ tài liệu); hai bộ này chạy trong CI trên mọi PR.
**Kết quả chung:** không có phát hiện High/Medium cần sửa mã; 4 hạn chế ghi ở §3.

## 1. Kết quả theo mục §15

| Chủ đề | Kết quả | Bằng chứng (R) |
|---|---|---|
| Xác thực | **Đạt** (MFA: **không áp dụng**, rủi ro §2) | argon2id 19 MiB/2/1, tham số lưu trong hash, rehash khi đăng nhập (`auth/password.ts`); NFC; verify giả khi sai tên (chống dò thời gian, NT-F3); khóa tạm theo `auth.config.ts` (5 lần/15 phút, placeholder); lỗi đăng nhập chung; seed sinh mật khẩu ngẫu nhiên, bật `must_change_password`, không in khi CI (`db/seed`) |
| Phiên | **Đạt** | token ngẫu nhiên, DB chỉ giữ SHA-256 (`session.service.ts`); cookie `__Host-sa_sid` HttpOnly, Secure, SameSite=Lax, path `/`; CSRF token riêng (băm trong DB; cookie CSRF cố ý không HttpOnly để SPA đọc và gửi lại qua header, đúng mô hình double-submit; giá trị chỉ có tác dụng cùng phiên) bắt buộc với POST/PUT/PATCH/DELETE; Origin/Sec-Fetch-Site kiểm ở guard (`auth.guard.ts`); thu hồi (`revoked_at`), cấp phiên mới sau đổi mật khẩu; hạn idle 30 phút / tuyệt đối 12 giờ (placeholder) |
| Kiểm soát truy cập | **Đạt** | guard toàn cục, từ chối mặc định (`route-access.ts`, `@SessionOnly`), Policy trung tâm; NT-A…D trong CI |
| Kiểm tra đầu vào / mã hóa đầu ra | **Đạt** | ValidationPipe toàn cục (`platform/errors/validation.ts`); Kysely tham số hóa, `sql` template chỉ nội suy tham số; web không dùng `dangerouslySetInnerHTML`/`innerHTML`/`eval`; không lưu gì vào `localStorage`/`sessionStorage` |
| Lỗi và nhật ký | **Đạt** | `ProblemFilter`: 5xx chỉ trả mã chung (log chỉ giữ name/code, không giữ nguyên nhân); lỗi DB chỉ tên + SQLSTATE; một dòng log `authz.denied audit failed` ghi `err.message` (`auth/policy/enforcer.ts:118`, hạn chế H5); pino bỏ header (cookie, authorization, CSRF), path/query, body (`logger.params.ts`); audit qua module AUD |
| Bảo vệ dữ liệu | **Đạt** | TLS kết thúc ở edge (Cloudflare Full strict + Origin cert ngoài repo); `Cache-Control: no-store` cho `/api` (app + Caddy); tệp `private, no-store`; secret scan trong `check.ps1`; dữ liệu giả (D-116) |
| Mật mã lưu trữ | **Đạt** | mật khẩu argon2id; mã phiên/CSRF SHA-256; khóa/bí mật chỉ ở GitHub Environments / VPS |
| Logic nghiệp vụ | **Đạt** | tách lập–duyệt, idempotency, sổ cái bất biến, chống chồng: test từng lát (S06–S08, S12); không xét lại ở đây |
| Tệp | **Đạt** | multer bộ nhớ, trần 10 MB; whitelist MIME theo `purpose`; kiểm **magic bytes** trong 16 byte đầu (`file-rules.ts`; không quét sâu nội dung); tên gốc không lưu, tên sinh `file-<id>.<ext>`; lưu ở `FILE_STORAGE_DIR` ngoài web root (volume); tải xuống `attachment` + `nosniff` + `CSP: sandbox; default-src 'none'`; kiểm quyền theo đối tượng; Caddy chặn `/files/*` công khai (404); edge giới hạn thân 25 MB |
| API | **Đạt** | mọi route qua guard; giới hạn tốc độ tự viết theo lớp (`platform/ratelimit`); tiền tố `/api/v1`; Swagger UI không được phục vụ (chỉ sinh tệp `openapi.json`) |
| Cấu hình | **Đạt**, có hạn chế H1, H2 | `helmet()` toàn API (nosniff, HSTS, frame-ancestors, CSP mặc định…); Caddy app đặt CSP cho SPA: `script-src 'self' 'wasm-unsafe-eval'` (không `unsafe-inline`), `style-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, `base-uri`/`form-action 'self'`, Permissions-Policy `camera=(self)`; `-Server`; không secret trong repo; phiên bản gói ghim chính xác |
| Mật mã khóa công khai, chữ ký số, WebAuthn, OAuth/OIDC | **Không áp dụng** | ngoài phạm vi MVP (security §15, §17) |

`wasm-unsafe-eval` có mặt vì QR L0B-8 dùng `zxing-wasm` dự phòng (D-101).

## 2. MFA — không áp dụng + rủi ro
Chưa duyệt (security §17, R-13). Rủi ro: lộ mật khẩu một tài khoản đặc quyền (SYSADMIN, kế toán) là đủ để chiếm quyền. Biện pháp thay thế đang có: argon2id, khóa tạm, giới hạn tốc độ, phiên ngắn, audit, buộc đổi mật khẩu lần đầu. Nâng cấp cần CR SRS (điểm mở rộng `auth_session.mfa_verified_at`). Không triển khai.

## 3. Hạn chế và đề xuất (không High/Medium)

| ID | Mức | Nội dung | Đề xuất |
|---|---|---|---|
| H1 | Low | `ops/https/Caddyfile` (profile `demo`, chỉ LAN) không đặt CSP/Permissions-Policy cho SPA như `ops/deploy/Caddyfile.app`. Staging/prod dùng `Caddyfile.app` nên không bị ảnh hưởng. Ngoài phạm vi sửa của L0B-12 | Nếu cần nghiệm thu thiết bị trên demo với cùng CSP, sao khối `header` sang; người sở hữu `ops/` quyết |
| H2 | Low | CSP `style-src 'self'` cấm `<style>` và thuộc tính `style=""` ở HTML thô (React đặt style qua CSSOM nên không bị chặn). Chưa kiểm bằng trình duyệt trên bản build | L0B-13 (E2E, Chromium) thêm kiểm "không có vi phạm CSP trong console" trên `/`, `/login`, trang QR |
| H6 | Low | `wasm-unsafe-eval` trong CSP của `Caddyfile.app` hiện thừa: `zxing-wasm` chưa được cài (chỉ cần nếu thiết bị thật thiếu `BarcodeDetector`). CSP chưa từng chạy với SPA thật qua Caddy (E2E không đi qua Caddy). Opus RV-05/06 | Bỏ khỏi CSP nếu PoC-6 không cần wasm; kiểm CSP ở staging đầu tiên |
| H3 | Low | Ngưỡng phiên/khóa/giới hạn tốc độ và giới hạn tệp là placeholder/PROPOSAL chưa duyệt (security §6, `file-rules.ts`) | Giữ cấu hình qua env; chốt giá trị ở nghiệm thu |
| H5 | Low | `auth/policy/enforcer.ts:118` ghi `err.message` của lỗi ghi audit vào log (có thể chứa chi tiết driver). Opus RV-02 | Chỉ ghi name/SQLSTATE; sửa ở PR mã riêng (ngoài phạm vi báo cáo) |
| H4 | Low | `npm audit --omit=dev`: **0 Critical, 0 High, 3 Moderate** (glob 9.0.0–14.0.1 GHSA-3g3m-2fjr-6pw4; minimatch 7.0.0–11.0.0 GHSA-g3hv-75wg-m249; cả hai qua `node-pg-migrate`). Công cụ migrate chỉ chạy lúc triển khai trên tệp trong repo, không nhận glob từ đầu vào người dùng. Bản "vá" của npm audit là **hạ** `node-pg-migrate` từ 9.0.0 xuống 7.6.1 (breaking); gói này cũng nằm trong ảnh api chạy thật. Mặc định đề xuất chấp nhận rủi ro, không hạ | **Không chạy `npm audit fix`.** Đạt Q12 (không High/Critical). Đổi phiên bản `node-pg-migrate` cần người dùng đồng ý; chờ bản 9.x vá |

## 4. Đã chạy
- `npm audit --omit=dev` → 3 moderate (H4).
- Đọc mã: `app.setup.ts`, `auth/*`, `files/*`, `platform/errors`, `platform/logging`, `platform/ratelimit`, `ops/deploy/Caddyfile.app`, `ops/deploy/edge/Caddyfile`, `ops/https/Caddyfile`, `apps/web/index.html`.
- Không đổi mã ⇒ không chạy lại typecheck/test; CI trên PR chạy NT-A, NT-F.

## 5. Checkpoint
- Xong: rà đủ 12 hàng §15; không sửa mã vì không có phát hiện cần sửa.
- Quyết định: không thêm header trùng (helmet + Caddy đã đủ); không chạm `ops/`.
- Mở: H4 (chấp nhận rủi ro hoặc hạ `node-pg-migrate` — người dùng quyết), H1 (chủ `ops/`), H2 (L0B-13).
- Tiếp: opus-architect review, sửa High/Medium nếu có; sau đó S13.
