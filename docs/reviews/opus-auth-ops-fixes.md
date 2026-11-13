# Review — auth/PII của commit sửa S13 + QR replay (Claude opus-architect, 13/11/2026)

**Scope:** chỉ auth/PII/bảo mật của `e54c381`: `qr.common.ts` (`passToken`), `qr.idempotency.ts`, `access-pass.service.ts`,
`ops/report.service.ts`, `ops.common.ts` (`maskAuditData`), `ops/audit.service.ts`, `mtr/reading.service.ts`
(`noteBlockedDecrease`), hai migration `20261113170000_*`, `20261113170100_*`, `ops/https/Caddyfile`; ngoài diff:
`receivable.read_own` (`auth/policy/grants.ts:135`, `policy.service.ts:85-123`, `pay/debt.service.ts:64-93,149-158,239-245`,
`tests/authz/fixtures/fee.json`, `apps/api/test/pay/debt.test.ts`).
**Branch + commit SHA reviewed:** `claude/auth-ops-fixes@e54c381`.
**Not reviewed:** chỉ đọc mã, không chạy test; không đọc nội dung các tệp test mới (`access-pass.test.ts`, `ops-reports.test.ts`,
`metering.test.ts`); không kiểm migration trước đó về quyền UPDATE trên `audit_log`; phần chức năng ngoài auth/PII bỏ qua.
**Rule:** do not edit APPROVED documents. Report findings here; the author responds; the user decides.

Kết luận: **không có finding High hay Medium.** 8 finding Low (tài liệu, phòng thủ chiều sâu, độ phủ test).

## Trả lời các câu hỏi
- **1a. Đoán/dựng lại mã QR:** FACT: `passToken` = HMAC-SHA256(AUTH_HASH_KEY, `qr.pass:userId:createdAtISO:idempotencyKey`),
  cắt 128 bit. Không có khóa thì không dựng lại được (HMAC là PRF). Có khóa thì còn cần `idempotencyKey` do client sinh (thường
  UUID) và mốc ms: chỉ người đọc được bảng `idempotency_key` (24 h) hoặc chính client mới có. Tiền tố `qr.pass:` khác `qr.move:`,
  định dạng các trường cố định nên không va chạm miền. Xem RV-02.
- **1b. Replay đúng user:** FACT: `idempotency.service.ts:80-82` chỉ trả body khi trùng `user_id`, `endpoint`, `request_hash`;
  khác thì 422 không kèm body. `restore` dùng `actor.userId` = người đã lưu. Đạt.
- **1c. Dùng lại khóa sau 24 h:** FACT: `onConflict` chỉ thay hàng đã hết hạn (`:64-68`); lần mới có `createdAt` khác (≥ 24 h
  sau) nên mã khác, không va chạm `token_hash`. Hai yêu cầu song song cùng khóa bị tuần tự hóa bởi claim. Nhánh
  `idempotencyKey ?? ''` không tới được vì `required = true`.
- **1d. `valid_from`:** FACT: lúc tạo dùng `now.toISOString()`; DTO dùng `row.valid_from.toISOString()` của RETURNING
  (`access-pass.service.ts:200,394`). Date JS chỉ có ms, timestamptz (µs) lưu đúng ms, nên chuỗi trùng nhau. ASSUMPTION: Clock
  luôn trả `Date` và DTO không đổi định dạng. Nếu sau này đổi, replay sẽ trả mã sai mà không báo lỗi (RV-03).
- **1e. Tài liệu còn nói "một lần":** RV-01.
- **1f. Mô hình rủi ro khi lộ khóa:** so với trước (bảng idempotency giữ mã thô 24 h) thì tốt hơn hẳn: lộ riêng bảng không còn
  lộ mã. Lộ AUTH_HASH_KEY thì vốn đã nghiêm trọng (move token dựng lại được chỉ từ `request_id` tuần tự). Mức thêm: **Low**.
- **2. Báo cáo:** không thấy đường rò. `detail` ⊆ `visible` (cùng danh sách action). `building_id` yêu cầu ngoài `detail` thì
  `buildingFilter` trả `false` cho phần chi tiết; phần còn lại có `AND building_id <> ALL(detail)` nên một tòa không xuất hiện
  hai lần. Tham số đã ràng buộc (`sql.val`). Export dùng `visible` của `report.read` làm `detail`, không gộp tổng của tòa ngoài
  phạm vi. Totals cộng các dòng đã được phép xem, bỏ qua `'*'`. Hàng `building_id NULL` bị loại ở cả hai nhánh, nên chỉ có thể
  thiếu số chứ không lộ.
- **3, 4, 5, 6:** xem RV-04…RV-08. Mục 6: không có lỗ hổng.

## Findings
| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| RV-01 | Low | `access-pass.service.ts:74-76`; `access-pass.controller.ts:61` (và `openapi.json`, `apps/web/src/api/schema.ts:2616`); `apps/web/src/features/qr/AccessPassPage.tsx:50,261`; `docs/design/ui-flows-v0.1.md` UI-07, UI-18 | Tài liệu mâu thuẫn với mã. Comment vẫn ghi "128 random bits" (nay là HMAC). Summary OpenAPI ghi "mã chỉ trả một lần", trong khi description DTO nói replay trong 24 h trả lại mã. UI-18 (cache idempotency có giữ mã không) đã được mã trả lời nhưng tài liệu vẫn ghi "Chưa xác định". UI-07 ghi rằng phương án khác "cần quyết định bảo mật". | FACT (grep) | Sửa comment và summary. Cập nhật UI-18 thành "không giữ mã; replay dựng lại bằng HMAC". UI-07 xem mục "Needs the user". |
| RV-02 | Low | `qr.common.ts:89-99`; `app.module.ts:86` | Dùng chung AUTH_HASH_KEY cho auth, move token và pass token. Miền đã tách bằng tiền tố, nhưng xoay khóa thì mọi replay trong 24 h trả mã sai mà không báo lỗi, và bán kính ảnh hưởng của một khóa rộng hơn. | FACT (mã); ASSUMPTION: chưa có quy trình xoay khóa | Dẫn xuất khóa con: `HKDF(AUTH_HASH_KEY, 'qr.pass')`. Làm cùng RV-03. |
| RV-03 | Low | `access-pass.service.ts:125-131` | `restore` không kiểm mã dựng lại có khớp `access_pass.token_hash` không. Nếu `valid_from`/định dạng/khóa lệch thì client nhận một mã chết với HTTP 201. | FACT (mã); hiện tại chuỗi vẫn khớp (1d) | Khi replay: so `hashToken(token)` với hàng `access_pass` (theo `id` trong body đã lưu); lệch thì trả 409 `PASS_CODE_UNAVAILABLE` (thu hồi rồi tạo mới). |
| RV-04 | Low | `ops.common.ts:43-45` | `PII_KEY` bỏ sót tên camelCase (`guestPhone`, `ownerEmail`) và các khóa dạng `*_name` (`payer_name`, `guest_name`, `owner_name`, `display_name`). Che thừa nhưng vô hại: `email_verified`, `address_id`, `nationality`, và `{changed:true}` của `full_name/phone/email` thành `[ẩn]` (vẫn cho biết trường đã đổi vì trường không đổi bị bỏ). Hiện **không có rò rỉ**: `payer_name` đã che lúc ghi (`pay/payment.service.ts:298` `pii`), PII của person bị redact (`person.service.ts:34`), biển số không ghi (`vehicle.service.ts:237`), access_pass không ghi `guest_label`. | FACT (grep các `audit.record` có `after:`/`pii:`); kết quả grep có giới hạn | Thêm `_name$` (không dùng `^name`, vì sẽ che tên tiện ích và tên báo cáo) và ranh giới camelCase `(?<=[a-z])(Phone\|Email\|Plate\|Address)`. Thêm unit test cho regex. |
| RV-05 | Low | `20261113170000_audit_correction_guard.sql:6-20` | Trigger chỉ chạy BEFORE INSERT. Quy tắc chỉ đứng vững nếu `sa_app` không được UPDATE `corrects_audit_id`. Hàm SECURITY INVOKER, không ghim `search_path` (rủi ro thấp vì chạy dưới quyền của chính người gọi). Về cạnh tranh: bản ghi đích phải đã commit (hoặc nằm cùng tx) mới thấy được id, nên thực tế không có đường lách. | FACT (SQL); ASSUMPTION: `audit_log` chỉ cho phép append với `sa_app` (chưa kiểm) | Xác nhận đã REVOKE UPDATE/DELETE trên `audit_log` (hoặc có trigger chặn). Tùy chọn: `SET search_path = public` cho hàm. |
| RV-06 | Low | `reading.service.ts:387-389,404-429`; `20261113170100_report_blocked_decrease.sql:31-36` | Audit được ghi sau `authorizeObject` (`:260`) và sau khi `loadPeriod` xác nhận kỳ tồn tại (`:298`), nên không có IDOR, không dò được đồng hồ. `after` chỉ chứa id và số đọc, không có PII. Tuy vậy, mỗi lần thử lại đều sinh một dòng: AS-08 đếm số lần thử chứ không đếm số trường hợp, và người có quyền ghi có thể làm phình số đếm và audit. Ép kiểu `::bigint` an toàn cho writer hiện tại (CASE chặn các action khác, `period_id` đã khớp `ID` và tồn tại), nhưng nếu sau này có writer ghi `period_id` không phải số thì toàn bộ view hỏng (từ chối dịch vụ báo cáo). View giữ đủ 5 cột và không có unit/meter. | FACT (mã, SQL); ASSUMPTION: rate limit chung áp cho route này | Đếm `count(DISTINCT (after_data->>'meter_id', after_data->>'period_id'))`, hoặc chống trùng theo (meter, period, value). Chặn ép kiểu: `CASE WHEN a.action = … AND a.after_data->>'period_id' ~ '^[0-9]{1,18}$' THEN …`. |
| RV-07 | Low | `ops/https/Caddyfile:27-40` và `ops/deploy/Caddyfile.app:19-20,50-52` | Chuỗi CSP, `X-Frame-Options`, `Permissions-Policy` khớp từng ký tự. Khác biệt: `.app` đặt `nosniff` và `Referrer-Policy` ở cấp site (áp cả `/api`), còn bản demo chỉ đặt trong `handle` của SPA. | FACT (grep); ASSUMPTION: phạm vi khối dòng 19-20 của `.app` | Chuyển `nosniff`/`Referrer-Policy` của demo lên cấp site cho giống `.app`. |
| RV-08 | Low | `tests/authz/fixtures/fee.json:579-650`; `apps/api/test/pay/debt.test.ts` | Hành vi của `receivable.read_own` đúng (xem Checkpoint) nhưng chưa có test cho: quan hệ cư trú đã kết thúc hoặc chuyển đi, cư dân ở nhiều căn, người vừa là nhân viên tòa A vừa là cư dân tòa B. Fixture có 10 dòng (unit allow, other-unit 404, building/project deny). | FACT (grep không thấy `ended`/`moved` trong debt.test) | Thêm 3 case vào `debt.test.ts` (căn đã kết thúc → 404 ở `/units/{id}/credit` và danh sách rỗng). |

## Author response (filled by the other agent, one row per finding)
| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| RV-01 | ACCEPT (code) / DEFER (docs) | grep | Sửa comment và summary controller. UI-07/UI-18 trong ui-flows là tài liệu thiết kế: chờ người dùng quyết (mục Needs the user) |
| RV-02 | DEFER | chưa có quy trình xoay khóa | Làm cùng RV-03 (khóa con HKDF) nếu người dùng muốn |
| RV-03 | DEFER | chuỗi hiện khớp (opus 1d) | Follow-up: so `hashToken` với hàng `access_pass` khi replay, 409 khi lệch |
| RV-04 | ACCEPT | regex thêm `_name$` và camelCase; test `payer_name`, `guestPhone` | Đã sửa `ops.common.ts` |
| RV-05 | ACCEPT (đã kiểm) | `sa_app` chỉ có SELECT, INSERT trên `audit_log` (migration 20261030150200) và trigger `sa_append_only_row` chặn UPDATE/DELETE | Không cần đổi |
| RV-06 | ACCEPT một phần | Đã thêm điều kiện regex trước ép kiểu `::bigint`; số đếm theo lần thử là chủ ý (đo số lần bị chặn) | Ghi trong PR; không dedupe |
| RV-07 | ACCEPT | Đã chuyển `nosniff`/`Referrer-Policy` lên cấp site của demo; `caddy validate` OK | `ops/https/Caddyfile` |
| RV-08 | DEFER | hành vi đã đúng (opus mục 6) | Follow-up: 3 ca trong `debt.test.ts` |

## Re-check (reviewer, after fixes)
| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| RV-01 | | |

## Needs the user
- **UI-07 / mã QR dựng lại được trong 24 h:** server giữ "khả năng tái tạo" mã (khóa + hàng idempotency) chứ không giữ mã. Đây
  là thay đổi về thuộc tính bảo mật mà UI-07 nói cần quyết định. **Mặc định đề xuất:** chấp nhận (an toàn hơn hẳn bản trước,
  vốn lưu mã thô) kèm RV-03. Phương án chặt hơn: replay trả body không có `token` và client buộc phải thu hồi rồi tạo lại.

## Checkpoint
- **Đã xong:** review auth/PII của `e54c381`; trả lời câu 1a–f, 2–6. Không có High/Medium.
- **Mục 6 (FACT):** scope của RESIDENT chỉ lấy các căn có quan hệ `isEffective` (status `active` và hôm nay nằm trong
  [from, to], `residency.ts:20-21`), nên người đã chuyển đi hoặc quan hệ hết hạn không còn thấy. Nhiều căn: lấy hợp các căn.
  `unit_id`/`building_id` trên query chỉ được AND thêm vào `filter`, không nới phạm vi. `/units/{id}/credit` và `/receipts` đi
  qua `visibleUnit` và trả 404 khi ngoài phạm vi. `debt-history` chỉ dành cho nhân viên.
- **Mở:** RV-01…RV-08 (Low). Cần kiểm `audit_log` có REVOKE UPDATE với `sa_app` (RV-05).
- **Người dùng quyết:** UI-07 (mặc định: chấp nhận + RV-03).
- **Bước tiếp:** tác giả trả lời bảng Author response; có thể merge vì không còn High/Medium (D-110), các Low làm tiếp sau.
