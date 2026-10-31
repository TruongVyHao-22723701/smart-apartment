# CR-004 — Buộc đổi mật khẩu sau khi Quản trị HT đặt lại

**Trạng thái:** DRAFT — chờ người dùng duyệt. Chưa sửa tài liệu APPROVED, chưa có migration hay code.
**Ngày:** 31/10/2026 · **Nhánh:** `claude/cr-004-password-change` (từ `main`) · **Tác giả:** Claude (Opus 5.5)
**Đánh số:** CR-001/002 (SRS, `docs/requirements/`), CR-003 (`docs/design/cr-003-l0a-deviations.md`); grep `CR-004` = 0 kết quả trước khi tạo.
**Gốc:** bộ `docs/design/*` APPROVED (D-084) chỉ sửa qua CR có người dùng duyệt (`AGENTS.md`). Đụng DBML (APPROVED) và bảo mật ⇒ mức **ASK**.

## 1. Vấn đề

| Nguồn | Nội dung | Nhãn |
|---|---|---|
| `security-design-v0.1.md` §6, dòng "Đặt lại mật khẩu" (dòng 215) | "do Quản trị HT thực hiện, buộc đổi lần đăng nhập đầu; không quy trình email tự phục vụ ở MVP" | PROPOSAL; Open Question SEC-02 (dòng 472) |
| `docs/design/dbml/smart-apartment.dbml` `user_account` (dòng 333–345) | không có cột nào ghi "phải đổi mật khẩu" | APPROVED (D-084) — FACT |
| `api-contract-v0.1.md` §8.1 dòng 118 | `POST /auth/password` "Đổi mật khẩu của mình", quyền `session` | APPROVED — chưa có code (FACT: `apps/api/src/auth/auth.controller.ts` chỉ có `login`, `logout`, `me`) |
| `ui-flows-v0.1.md` dòng 87 | RS-01 "Đăng nhập (+ đổi mật khẩu)" | APPROVED, chưa có màn hình |

Hệ quả: `T08-L0B-1` (`PATCH /accounts/{id}` "đặt lại mật khẩu buộc đổi lần đầu", brief `slice-01-l0b.md` §6) không làm trọn được nếu
không thêm cột và migration — trong khi chuỗi migration thuộc làn A và DBML là APPROVED. Đã tách: Codex làm L0B-1 **trừ cờ**
(PR #73 sửa `queue-l0b.md` §3.3), gọi điểm nối `PasswordChangeFlag.require(tx, userId)` (bản giữ chỗ không làm gì). CR này xin duyệt phần còn lại.

Không đổi SRS: buộc đổi là biện pháp thiết kế của NFR-01/FR-AUTH-07 đã ghi trong security §6, không phải FR mới.
Không có MFA, email, đổi mật khẩu định kỳ (security §6 dòng 212 giữ "không buộc đổi định kỳ").

## 2. Đề xuất (loại B — đổi hành vi, bảo mật, dữ liệu)

| # | Thay đổi | Chi tiết | Tài liệu bị sửa khi duyệt |
|---|---|---|---|
| C1 | Cột mới | `user_account.must_change_password boolean NOT NULL DEFAULT false`. Migration mới trong chuỗi làn A (`db/migrations/<ts>_auth_must_change_password.sql`), `db:types` sinh lại. Seed tổng hợp giữ `false` (Q6) | DBML `user_account`, data-model §3 (bảng AUTH), `platform/db/schema.ts` (sinh) |
| C2 | Đặt cờ | `PasswordChangeFlag.require(tx, userId)` đặt cờ `true` trong cùng transaction với: đặt lại mật khẩu (`PATCH /accounts/{id}`) và tạo tài khoản có mật khẩu ban đầu (`POST /accounts`, Q2). Thay bản giữ chỗ `NoPasswordChangeFlag` | security §6 |
| C3 | Báo cờ cho client | `POST /auth/login` (200) và `GET /auth/me` thêm trường `must_change_password: boolean`. Đăng nhập vẫn thành công khi cờ bật (không phải lỗi; lỗi đăng nhập vẫn 401 chung theo D-093/CR-003 B1) | api §8.1, OpenAPI (sinh), `api:client` (sinh) |
| C4 | Chặn khi cờ bật | Trong `AuthGuard`, sau khi nạp phiên và trước `PolicyGuard`: nếu cờ bật, chỉ cho route gắn `@AllowWhilePasswordChange()` = `POST /auth/password`, `POST /auth/logout`, `GET /auth/me` (route `@Public` không bị ảnh hưởng). Route khác ⇒ **403 `PASSWORD_CHANGE_REQUIRED`** (problem+json). Cờ đọc từ DB cùng truy vấn kiểm phiên (`session.service.ts`), không cache trong phiên, nên đặt/tắt cờ có hiệu lực ngay | api §3 (mã mới ở hàng 403), security §6, §3 (thứ tự guard) |
| C5 | `POST /auth/password` | Thân `{ current_password, new_password }`, cần CSRF như mọi ghi. Kiểm: `current_password` đúng (argon2 `verifyPassword`, cùng đường thời gian); `new_password` theo chính sách hiện hành (độ dài tối thiểu (12), SR-03) và khác mật khẩu hiện tại. Sai `current_password` ⇒ 422 `PASSWORD_INVALID` và **tính vào `failed_count`/khóa tạm** như đăng nhập sai (Q4); tài khoản đang khóa ⇒ 422 cùng mã. Thành công, trong **một** transaction: băm mới, `password_changed_at = clock.now()`, `must_change_password = false`, xóa `failed_count`/`locked_until`, audit `auth.password_changed`; mọi phiên cũ (kể cả phiên hiện tại) mất hiệu lực qua `created_at >= password_changed_at`; cấp **phiên mới** cho trình duyệt hiện tại (cookie `__Host-` + CSRF mới, Q5). Phản hồi 204 + Set-Cookie | api §8.1 (thân/phản hồi/lỗi), §3, security §6, §8 |
| C6 | Mật khẩu tạm | Đặt lại = máy chủ sinh mật khẩu tạm ngẫu nhiên ≥ 16 ký tự, trả **một lần** trong thân phản hồi `PATCH /accounts/{id}` (`Cache-Control: no-store`); không log, không audit, không lưu rõ. Không có thời hạn riêng cho mật khẩu tạm (Q3) | api §8.1, security §6 |
| C7 | Audit | Thêm `auth.password_reset` (người thực hiện = Quản trị HT, đối tượng `user_account`) và `auth.password_changed` (người thực hiện = chính chủ); không mật khẩu, không tên đăng nhập | security §8 |
| C8 | Giao diện | Đăng nhập xong mà `must_change_password = true` ⇒ chuyển thẳng tới màn hình đổi mật khẩu (thuộc RS-01 "+ đổi mật khẩu"; dùng chung cho mọi vai trò), không mở shell vai trò; mọi route khác của SPA quay về màn hình này; nút đăng xuất luôn có. 403 `PASSWORD_CHANGE_REQUIRED` từ API ⇒ cũng chuyển về màn hình này. QT-02 hiện mật khẩu tạm một lần kèm cảnh báo "chỉ hiện một lần" | ui-flows §4 (RS-01, QT-02), §5 (bảng lỗi) |
| C9 | Ca kiểm thử | Thêm NT-F8…F11 vào security §14.2 (bảng §2.1 dưới) | security §14.2 |

### 2.1. Ca kiểm thử đề xuất

| ID | Ca | Kỳ vọng |
|---|---|---|
| NT-F8 | Cờ bật, gọi `GET` một route nghiệp vụ bất kỳ và `POST` có CSRF đúng | 403 `PASSWORD_CHANGE_REQUIRED`; `GET /auth/me`, `POST /auth/logout` vẫn được |
| NT-F9 | Đặt lại mật khẩu khi người dùng đang có 2 phiên | cả hai phiên 401; đăng nhập bằng mật khẩu tạm được, cờ = true; audit `auth.password_reset` không chứa mật khẩu |
| NT-F10 | `POST /auth/password` với `current_password` sai 5 lần | 422 mỗi lần; khóa tạm như NT-F1; mật khẩu không đổi |
| NT-F11 | Đổi thành công khi có thêm một phiên khác | cờ = false; phiên khác 401; trình duyệt hiện tại dùng phiên mới (cookie mới, CSRF mới), cookie cũ 401; mật khẩu tạm không đăng nhập được nữa. Kèm test biên AUTH-RV-01 (phiên tạo cùng mốc `password_changed_at`) |

## 3. Triển khai sau khi duyệt

| Bước | Ai | Phạm vi |
|---|---|---|
| 1 | Claude (làn A, sau khi PR L0B-1 của Codex merge để không đụng `auth.module.ts` cùng lúc) | Áp văn bản C1–C9 vào DBML/data-model/api/security/ui-flows (PR tài liệu, parse DBML bằng `@dbml/core`), rồi PR code `feat(auth): force password change after reset`: migration, `db:types`, `PasswordChangeFlag` thật, guard, `POST /auth/password`, DTO/OpenAPI/`api:client`, màn hình đổi mật khẩu trong `apps/web`, NT-F8…F11 |
| 2 | opus-architect | Review PR code (auth, D-101 Q11); Claude trả lời; opus re-check |
| 3 | Người dùng | Merge (D-106) |

Không cần gói mới. Ước lượng: 1 migration, ~250–350 dòng API + test, 1 màn hình web.

## 4. Rủi ro và phương án đã cân nhắc

| Phương án | Kết luận |
|---|---|
| Không làm cờ, chỉ thu hồi phiên khi đặt lại (giữ như L0B-1 hiện tại) | Mật khẩu tạm Quản trị HT biết sẽ dùng mãi ⇒ Quản trị HT đăng nhập thay người dùng được, phá tính quy trách nhiệm của audit (FR-AUD-02). Không chọn |
| Lưu cờ trong `auth_session` thay vì `user_account` | Đặt lại khi người dùng chưa có phiên thì không có chỗ ghi. Không chọn |
| Suy ra từ `password_changed_at` + cột "người đổi" | Cần thêm cột khác và luật suy luận khó kiểm. Một boolean rõ hơn |
| Chặn ở frontend thôi | API vẫn dùng được bằng mật khẩu tạm; không đạt deny-by-default. Không chọn |
| Thời hạn cho mật khẩu tạm (vd 72 giờ) | Hợp lý ở hệ thật; prototype 2 tòa, dữ liệu tổng hợp ⇒ để ngoài (Q3). Có thể thêm cột `temp_password_expires_at` sau |

Rủi ro còn lại: chưa có giới hạn tốc độ (L0B-3) cho `POST /auth/password`; khóa tạm theo `failed_count` (C5) bù phần dò mật khẩu.

## 5. Câu hỏi cho người dùng (mặc định đề xuất)

| Q | Câu hỏi | Mặc định |
|---|---|---|
| Q1 | Duyệt CR-004 (C1–C9)? | Duyệt |
| Q2 | Tài khoản mới tạo (`POST /accounts`) cũng phải đổi mật khẩu lần đầu? | Có — mật khẩu ban đầu cũng do Quản trị HT biết |
| Q3 | Mật khẩu tạm do máy chủ sinh, hiện một lần; không có thời hạn riêng? | Có; thời hạn để sau MVP |
| Q4 | Nhập sai mật khẩu hiện tại ở `POST /auth/password` tính vào khóa tạm? | Có |
| Q5 | Đổi xong cấp phiên mới cho trình duyệt hiện tại (thay vì giữ phiên cũ)? | Có (xoay phiên khi đổi thông tin xác thực) |
| Q6 | Tài khoản seed tổng hợp để cờ `false`? | Có — seed in mật khẩu một lần ở dev, buộc đổi chỉ làm chậm demo |

## 6. Checkpoint

Done: CR-004 DRAFT. Decisions: không (chờ người dùng; khi duyệt ghi `declog.py add-decision`). Open: Q1–Q6.
Next: người dùng duyệt ⇒ ghi decision-log, áp văn bản, rồi PR code (bước §3).
