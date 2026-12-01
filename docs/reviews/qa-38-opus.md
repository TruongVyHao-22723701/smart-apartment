# Review — QA-38: cư dân chỉ thấy bản ghi trong thời gian cư trú của mình (Claude opus-architect, 01/12/2026)

**Scope:** PR #222, bảo mật/riêng tư (auth/PII, D-137). `apps/api/src/modules/qr/qr.common.ts` (`residentWindows`,
`resolveResidency`), `access-pass.service.ts` (`create`, `revoke`, `isCreator`, `list`, `dto`),
`move-request.service.ts` (`create`, `approve`, `list`, `dto`), `apps/api/src/auth/policy/policy.service.ts`
(`scopeFor`, nhánh RESIDENT), `auth/policy/residency.ts`, `modules/res/people/pg-residency.reader.ts`,
`residency-end.service.ts` (cách kết thúc quan hệ), Kysely 0.29.6 `parseFilterList`, hai test mới và fixture
(`newResident`, `seedPass`), các controller QR (danh sách route).
**Branch + commit SHA reviewed:** `claude/qa-resident-window-2@72fc18f9f86bc4e1005edbd6a5866406bbb9f998`.
**Not reviewed:** `qr.idempotency.ts` (giả định khóa idempotency gắn với người gọi, như trước PR), gate/scan-log,
thông báo (NTF) có thể chứa `guest_label`; không chạy test (CI `checks` là cổng kiểm thử).
**Rule:** do not edit APPROVED documents. Report findings here; the author responds; the user decides.

## Kết luận nhanh
Không có finding High hay Medium. Thay đổi đạt đúng ý D-146 / QA2526-01 cho nhánh cư dân; nhánh nhân viên và bảo vệ
không đổi. Các điểm đã kiểm (FACT, đọc mã):
- `eb.or([])` khi `windows` rỗng sinh `1 = 0` (Kysely `parseFilterList`, `dist/parser/binary-operation-parser.js:37-38`),
  tức là đóng an toàn, không khớp mọi hàng và không lỗi.
- `PgResidencyReader.forPerson` trả mọi quan hệ, mọi trạng thái, ngày dạng `YYYY-MM-DD`; `localInstant` nhận đúng dạng đó.
  Quan hệ `ended` luôn có `valid_to` (`residency-end.service.ts:129,234`); quan hệ chờ duyệt bị loại.
- Biên cửa sổ khớp quy tắc quyền: từ 00:00 ngày `valid_from` giờ VN tới 00:00 ngày sau `valid_to` (`residency.ts`
  `isEffective`); UTC+7 không có giờ mùa hè nên cộng 86 400 000 ms là đúng.
- `create` chỉ chạy khi quan hệ hiệu lực hôm nay (`resolveResidency`), và nay ghi `created_at` từ Clock, nên bản ghi
  của chính cư dân luôn nằm trong cửa sổ của họ. Không có seed hay module khác chèn `access_pass`/`move_request`.
- Không có route chi tiết `GET /…/{id}`. `revoke` chỉ trả DTO (có `guest_label`) cho người tạo hoặc nhân viên; cư dân
  khác gặp 404. Phân trang theo `id` với bộ lọc áp trước `limit`, bộ lọc `status`/`unit_id` là AND: không mở rộng phạm vi.
- Hai test mới: quan hệ `2026-11-01` → biên `2026-10-31T17:00Z`; các mốc 16:59:59Z (ẩn) và 17:00Z (hiện) đúng; căn
  mới mỗi test nên thứ tự `id desc` của nhân viên đúng. Dự kiến qua CI (ASSUMPTION, chưa chạy).

## Findings
| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| QA38-01 | Low | `move-request.service.ts:471-475` | Mã QR chuyển đồ (`tokenKey`) vẫn cấp theo `ownUnits` (mọi căn hiệu lực), không theo cửa sổ. Người có cả vai trò nhân viên duyệt (BQL_HEAD/ADMIN_CSKH) lẫn RESIDENT của căn đó thấy hàng của hộ trước qua nhánh nhân viên và nhận luôn mã QR còn hiệu lực của họ, điều nhân viên thường không thấy. | FACT: `scopeFor` gộp vai trò (`policy.service.ts:99-121`), `dto` dùng `ownUnits.has`. ASSUMPTION: một tài khoản có thể giữ cả hai vai trò. | Chỉ cấp `tokenKey` khi hàng khớp một `window` (cùng điều kiện với WHERE), không theo `ownUnits`. |
| QA38-02 | Low | `qr.common.ts:96-115` | Cửa sổ tính cho mọi loại quan hệ. Chủ hộ cho thuê (quan hệ `owner` từ trước) vẫn thấy `guest_label`/`note`/`reject_reason` của hộ thuê đang ở cùng lúc. Trước PR cũng vậy; D-146 nói "thời gian cư trú của mình", không nói rõ chủ không ở có tính không. | FACT: không lọc theo `type`. ASSUMPTION: chủ không ở có quan hệ `owner` hiệu lực trên căn đã cho thuê. | Hỏi người dùng (xem dưới); mặc định giữ như hiện tại. |
| QA38-03 | Low | `qr.common.ts:107-112` | Phụ thuộc dữ liệu nhập: quan hệ khai lùi ngày (`valid_from` trước ngày hộ trước rời đi) mở cửa sổ phủ lên thời gian của hộ trước. Ngược lại, kết thúc lùi ngày rồi gia hạn bằng quan hệ mới để hở một khoảng: bản ghi chính người đó tạo trong khoảng hở bị ẩn với họ. | ASSUMPTION: chưa kiểm luật chồng lấn trong `residency.service.ts:408` giữa hai người khác nhau trên cùng căn. | Không sửa mã; ghi vào ghi chú vận hành rằng ngày hiệu lực quyết định phạm vi xem. |
| QA38-04 | Low | `apps/api/test/qr/access-pass.test.ts:152-170`, `move-request.test.ts:427` | Các test cũ chèn hàng không đặt `created_at` (mặc định `now()` của DB, giờ thật) trong khi Clock giả là `2026-11-02` và quan hệ bắt đầu `2026-11-01`. Danh sách của cư dân chỉ đúng khi giờ thật của CI sau `2026-10-31T17:00Z`. Hôm nay thỏa, nên không gãy, nhưng test phụ thuộc đồng hồ thật. | FACT: `seedPass` không đặt `created_at`; migration `created_at DEFAULT now()`. | Cho `seedPass` ghi `created_at = NOW` (follow-up, không chặn merge). |
| QA38-05 | Low | hành vi theo D-146 | Thành viên vào ở sau trong cùng hộ không thấy (và không thu hồi được, 404) QR khách còn hiệu lực do người cùng hộ tạo trước ngày họ vào. Đây là hệ quả đúng của lựa chọn A, không phải lỗ hổng; chỉ ghi lại để demo không bất ngờ. | FACT: `isCreator` theo `creator_residency_id`; RESIDENT không có `access_pass.revoke`. | Không đổi. |

## Author response (filled by the other agent, one row per finding)
| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| QA38-01 | DEFER | Đã đọc lại `move-request.service.ts` `list`: `tokenKey` cấp theo `ownUnits`, đúng như mô tả; chỉ xảy ra khi một tài khoản vừa duyệt chuyển đồ vừa là cư dân của căn. | Đã làm 02/12 ở nhánh `claude/gallant-brahmagupta-fdb20e`: `inWindows` + test QA38-01. |
| QA38-02 | DEFER | Hành vi có từ trước; SRS không có quy tắc tách chủ/người thuê cho QR, chưa tự đặt luật. | Giữ như hiện tại; người dùng quyết nếu muốn đổi. |
| QA38-03 | DEFER | Hệ quả của việc lấy ngày hiệu lực làm phạm vi (D-146); không kiểm thêm luật chồng lấn. | Không đổi mã. |
| QA38-04 | DEFER | `seedPass` không đặt `created_at`; hiện giờ thật đã sau mốc nên test không gãy. | Đã làm 02/12: `seedPass` và test `move_request` ghi `created_at = NOW`. |
| QA38-05 | REJECT | Đúng ý phương án A (D-146), không phải lỗi. | Không đổi. |

## Re-check (reviewer, after fixes)
| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| QA38-01 | N/A | Low, không sửa trong PR này; không chặn merge. |
| QA38-02 | N/A | Low, không sửa trong PR này; không chặn merge. |
| QA38-03 | N/A | Low, không sửa trong PR này; không chặn merge. |
| QA38-04 | N/A | Low, không sửa trong PR này; không chặn merge. |
| QA38-05 | N/A | Low, không sửa trong PR này; không chặn merge. |

## Needs the user
- QA38-02: chủ hộ không ở (quan hệ `owner`) có được xem tên khách/ghi chú của hộ thuê đang ở không? Mặc định: giữ
  như hiện tại (được xem, giống trước PR), vì SRS không có quy tắc tách chủ/người thuê cho QR.

## Checkpoint
Done: review bảo mật PR #222 tại `72fc18f`. Không có High/Medium → không chặn merge (D-110/D-137). Quyết định: không.
Câu hỏi mở: QA38-02. Bước tiếp: tác giả trả lời; QA38-01 và QA38-04 có thể sửa nhỏ trong PR hoặc làm follow-up.
