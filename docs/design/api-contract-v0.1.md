# Hợp đồng API — v0.1 (TASK-007 #3)

**Trạng thái:** DRAFT (chưa Gate 3) · **Ngày:** 19/10/2026
**Phụ thuộc:** [data-model-v0.1](data-model-v0.1.md) · [security-design-v0.1](security-design-v0.1.md) (đã sửa theo review RV-01/RV-02; Codex re-check còn chờ) · [permission-matrix.json](permission-matrix.json) · [SRS](../requirements/srs-v0.1.md) · ADR-P01, P04, P07, P13, P14.
**Nhãn:** FACT · SOURCE CLAIM · ASSUMPTION · PROPOSAL · APPROVED. Toàn bộ nội dung là **PROPOSAL** ở mức thiết kế (không mã, không OpenAPI chạy được). Không thêm yêu cầu ngoài SRS; chỗ SRS không có hàng quyền tương ứng được ghi ở Open Questions (§12).

---

## 1. Nguyên tắc

| # | Nguyên tắc | Căn cứ |
|---|---|---|
| A1 | API là **cổng duy nhất** vào nghiệp vụ; quyền quyết định ở Policy phía máy chủ theo **action** (security §5.2), không dựa cookie hay giao diện. | NFR-02, ADR-P04 |
| A2 | Mỗi endpoint khai báo: action cần có, phạm vi, idempotency, lỗi nghiệp vụ. Endpoint không có action → mặc định **từ chối**. | S1 |
| A3 | Không có endpoint sửa/xóa giao dịch, sổ cái, nhật ký, thông báo phí đã phát hành; sai thì endpoint **đảo/điều chỉnh**. | FR-PAY-05, FR-AUD-01, FR-FEE-08 |
| A4 | Ghi nghiệp vụ + audit + việc nền trong **một giao dịch DB**; phản hồi chỉ trả sau khi commit. | N6 data-model |
| A5 | AI chỉ tư vấn: endpoint AI không ghi dữ liệu nghiệp vụ; quyết định cuối do endpoint của con người. | FR-AI-01, S5 |
| A6 | Phiên bản hóa theo đường dẫn (`/api/v1`); thay đổi phá vỡ ⇒ `/api/v2`, bản cũ chạy song song cho client đang dùng. | ADR-P04 (API có phiên bản) |
| A7 | Một instance API (ADR-P13): giới hạn tốc độ trong tiến trình; cấm nhiều bản sao khi chưa có kho dùng chung. | ADR-P13 |

## 2. Quy ước chung

| Hạng mục | Quy ước (PROPOSAL) |
|---|---|
| Giao thức | HTTPS (bắt buộc cho camera/PWA); JSON UTF-8; `Content-Type: application/json`; tệp qua `multipart/form-data` ở `POST /files`. |
| Đường dẫn | `/api/v1/<tài-nguyên-số-nhiều>`; hành động nghiệp vụ không CRUD là `POST /<tài-nguyên>/{id}/<hành-động>` (approve, reject, revoke…). |
| Tên trường | `snake_case` trong JSON (khớp cột DB). |
| Định danh | `id` là **chuỗi** (bigint → string, tránh mất chính xác ở JS); mã QR là chuỗi ngẫu nhiên riêng, không phải `id`. |
| Tiền | số nguyên đồng, hậu tố `_vnd` (`amount_vnd: 1250000`); không số thực (NFR-06). Tối đa 2^53−1 (đủ cho demo). |
| Số đo | số nguyên nhân hệ số, ghi rõ trong tên trường (`value_m3_x1000`); hiển thị do client chia. |
| Ngày/giờ | ngày nghiệp vụ `YYYY-MM-DD` (giờ Việt Nam); thời điểm ISO 8601 có offset (`2026-10-19T08:30:00+07:00`). |
| Tiêu đề | `X-Request-Id` (máy chủ trả, dùng làm `correlation_id`); `Idempotency-Key`; `X-CSRF-Token` cho mọi ghi; `If-Match` (§6). |
| Xác thực | cookie phiên `HttpOnly`/`Secure`/`SameSite`; API **không** nhận quyền từ cookie ngoài danh tính phiên. Endpoint `public`: `/auth/login`, `/health`, `/ready`. Dịch vụ giả lập IoT dùng khóa dịch vụ riêng. |
| Ngữ cảnh căn | Tài khoản cư dân có thể có nhiều căn (FR-AUTH-01). Mọi endpoint của cư dân tác động lên một căn (`POST /tickets`, `/access-passes`, `/move-requests`, `/vehicles`, `/amenity-bookings`; GET lọc `unit_id`) nhận **`unit_id` tường minh**; `GET /auth/me` trả danh sách căn hiệu lực để client chọn. Máy chủ **không tin** `residency_id` từ client: tự suy quan hệ hiệu lực của người gọi trên `unit_id`; không có ⇒ 404; nhiều quan hệ hiệu lực cùng căn ⇒ 422 `RESIDENCY_AMBIGUOUS` (client gửi `residency_id`, máy chủ vẫn kiểm thuộc người gọi). Không mặc định "căn đầu tiên". |
| Ngôn ngữ | thông điệp lỗi tiếng Việt cho người dùng, kèm `code` ổn định để client dịch/xử lý. |

## 3. Định dạng lỗi

Dạng `application/problem+json` (RFC 9457; SOURCE CLAIM, chưa đối chiếu văn bản). Không lộ stack, SQL, tên bảng hay tồn tại của đối tượng ngoài phạm vi (S3, S7).

```json
{
  "type": "https://smart-apartment.local/errors/reading-decrease",
  "title": "Chỉ số mới nhỏ hơn chỉ số kỳ trước",
  "status": 422,
  "code": "READING_DECREASE",
  "detail": "Chỉ số 110 nhỏ hơn kỳ trước 120. Dùng quy trình thay đồng hồ nếu có.",
  "request_id": "req_9c1f",
  "errors": [{"field": "value_m3_x1000", "code": "min_value"}]
}
```

| HTTP | Khi nào | Ví dụ `code` |
|---|---|---|
| 400 | đầu vào sai định dạng | `BAD_REQUEST` |
| 401 | chưa đăng nhập/phiên hết hạn/thu hồi/tài khoản khóa tạm | `UNAUTHENTICATED` |
| 403 | thiếu action trong phạm vi hợp lệ; sai CSRF | `FORBIDDEN`, `CSRF_INVALID`, `SEPARATION_OF_DUTIES`, `AI_STOPPED`, `PASSWORD_CHANGE_REQUIRED` (cờ buộc đổi mật khẩu đang bật; chỉ `POST /auth/password`, `POST /auth/logout`, `GET /auth/me` được; CR-004) |
| 404 | không tồn tại **hoặc ngoài phạm vi/quan hệ cư trú** (không phân biệt) | `NOT_FOUND` |
| 405 | không có thao tác sửa/xóa (sổ cái, nhật ký) | `METHOD_NOT_ALLOWED` |
| 409 | xung đột trạng thái/đồng thời; cảnh báo trùng cần xác nhận | `SLOT_TAKEN`, `CAPACITY_FULL`, `PAYMENT_DUPLICATE_WARNING`, `PASS_NO_USES`, `STATE_CONFLICT`, `PERIOD_LOCKED`, `BATCH_NOT_APPROVED` (lô chưa duyệt hoặc nội dung/phiên bản đổi so với bản đã duyệt) |
| 412 | `If-Match` không khớp phiên bản | `VERSION_MISMATCH` |
| 422 | đầu vào hợp lệ về cú pháp nhưng sai quy tắc nghiệp vụ | `READING_DECREASE`, `PHOTO_REQUIRED`, `QUOTA_EXCEEDED`, `IDEMPOTENCY_MISMATCH`, `REASON_REQUIRED`, `EVIDENCE_REQUIRED` (thiếu chứng từ/chứng cứ bắt buộc), `AREA_MISSING`, `FILE_TYPE_NOT_ALLOWED` (loại/MIME/magic bytes không khớp `purpose`), `FILE_TOO_LARGE` (vượt giới hạn của `purpose`), `PASSWORD_INVALID` (`POST /auth/password`: mật khẩu hiện tại sai, tài khoản đang khóa tạm, hoặc mật khẩu mới không đạt chính sách; CR-004) |
| 429 | vượt giới hạn tốc độ | `RATE_LIMITED` (kèm `Retry-After`; dùng cả ở quét QR, seq-01) |
| 5xx | lỗi hệ thống; chi tiết chỉ trong log (không PII) | `INTERNAL` |

Thân yêu cầu quá lớn hoặc `Content-Type` không hỗ trợ ngoài `POST /files` ⇒ 400 `BAD_REQUEST` (CR-003 A5).

Đăng nhập thất bại vì bất kỳ lý do nào, kể cả khóa tạm, trả 401 `UNAUTHENTICATED` với cùng thông điệp, nhắc khả năng đang tạm khóa; không tiết lộ tài khoản có tồn tại hay đang khóa (NFR-01; D-093a, CR-003 B1).

Ba mã `EVIDENCE_REQUIRED`, `BATCH_NOT_APPROVED`, `CAPACITY_FULL` được suy ra từ sequence-detailed §7.1 và bổ sung ở rev.3 (PROPOSAL, SQ-5); `BATCH_REVOKED` chỉ là mã lỗi nội bộ của job (`last_error`), không phải mã HTTP.
Rev.4 (PROPOSAL) thêm: 409 `CREDIT_ALREADY_APPLIED` (đảo/chuyển khi `credit_in` đã tiêu, AF-009); `REFUND_EXCEEDS_CREDIT` (422 lúc đề nghị, 409 lúc duyệt, AF-010).

Quy tắc phân biệt 403/404: đối tượng cư dân không thuộc quan hệ hiệu lực, hoặc ngoài tòa được gán ⇒ **404** (FR-AUTH-03); đã thấy được đối tượng nhưng thiếu action ⇒ **403**. Cả hai ghi `authz.denied` (không nội dung), có giới hạn tần suất theo (người, action, loại đối tượng) trong một cửa sổ cấu hình; số lần bị gộp ghi ở `suppressed` của bản ghi kế tiếp, log ứng dụng ghi đủ mọi lần (D-103, CR-003 B4).

## 4. Phân trang, lọc, sắp xếp

- Danh sách dùng **keyset (cursor)**: `?limit=25&cursor=<opaque>` (mặc định 25, tối đa 100); phản hồi `{"items":[…],"next_cursor":"…"|null}`. Không trả tổng số cho vai trò cư dân (không lộ quy mô ngoài phạm vi). Báo cáo tổng hợp trả toàn bộ nhóm đã tính.
- Lọc: chỉ tham số trong danh sách trắng của từng endpoint (`building_id`, `unit_id`, `period`, `status`, `from`, `to`); tham số vượt phạm vi bị bỏ/404, **không** làm lệch phạm vi (NT-B5/B6).
- Sắp xếp cố định theo endpoint (thường `id` hoặc `occurred_at` giảm dần); không cho sắp xếp tùy ý theo cột nhạy cảm.
- Truy vấn danh sách luôn áp phạm vi ở tầng repository (security §4).

## 5. Idempotency (khớp data-model §5.5, FR-PAY-06)

| Loại | Cách làm |
|---|---|
| **Phát lại kỹ thuật** | Header `Idempotency-Key` (chuỗi ngẫu nhiên do client sinh, ≤ 80 ký tự). Lưu `(key, user_id, endpoint, request_hash, response)` ở `idempotency_key`, TTL ((24 giờ), cấu hình). **Quy tắc binding (PROPOSAL, AF-023):** replay (trả `response_body` đã lưu) CHỈ khi khớp đồng thời (a) `user_id` của người gọi, (b) `endpoint` chuẩn hóa = method + route kèm id đối tượng cụ thể (ví dụ `POST /adjustments/{id}/approve` với id thật, không phải mẫu route), (c) `request_hash` của nội dung chuẩn hóa. Khớp cả ba ⇒ **trả đúng phản hồi đã lưu**, không tác dụng phụ. Sai bất kỳ điều nào (khác user, khác endpoint/id/action, khác nội dung) ⇒ 422 `IDEMPOTENCY_MISMATCH` và **KHÔNG trả `response_body`** (không lộ phản hồi của người khác; hai đường approve body rỗng không nhận nhầm nhau). |
| **Chiếm key** (PROPOSAL) | `INSERT idempotency_key (key, user_id, endpoint, request_hash) ON CONFLICT (key) DO NOTHING RETURNING key` TRONG giao dịch nghiệp vụ; 0 hàng ⇒ `SELECT user_id, endpoint, request_hash, response_*` rồi so sánh ba điều kiện trên TRƯỚC khi trả bất cứ gì. Khóa vật lý giữ `PRIMARY KEY (key)` toàn cục; kiểm user/endpoint ở tầng service (lựa chọn đã chọn, thay vì khóa tổng hợp `(key, user_id, endpoint)`: khóa tổng hợp cho phép hai người dùng chung chuỗi key và làm mơ hồ `payment_txn.idempotency_key UNIQUE`). Không dựa vào độ khó đoán của key. |
| **UNIQUE dự phòng** | `payment_txn.idempotency_key UNIQUE` (data-model §5.5) chỉ là lớp chống ghi hai bản thu cùng key nếu tầng trên lỗi; **không** dùng để phát lại phản hồi và không thay kiểm binding. |
| **Bắt buộc** | `POST /payments`, `POST /units/{id}/refund-requests`, `POST /adjustments*`, `POST /gate/scans`, `POST /amenity-bookings`, `POST /access-passes`, `POST /fee-batches/{id}/issue`, `POST /meter-reading-corrections/{id}/approve`. Thiếu key ⇒ 400. |
| **Hỗ trợ** (cột `I` ở §8) | các `POST` ghi khác chấp nhận header và dedupe như trên; không bắt buộc. |
| **Ingest IoT** | khóa chống trùng là `event_id` trong thân (FR-SIM-02), không dùng header. |
| **Trùng nghiệp vụ** (khác key, cùng căn/số tiền/tham chiếu/ngày) | `POST /payments` trả **409 `PAYMENT_DUPLICATE_WARNING`** kèm bản ghi nghi trùng; client gửi lại với **key mới** và `"confirm_duplicate": true` + lý do ⇒ ghi `duplicate_confirmed_by`. Phát lại kỹ thuật **không** bao giờ rơi vào nhánh này. |

## 6. Đồng thời phía client

- Tài nguyên có thể sửa nhiều người (dự thảo thông báo phí, ticket, tiện ích) trả `ETag` (số phiên bản); `PATCH` yêu cầu `If-Match`, sai ⇒ 412. Phạm vi MVP: PROPOSAL, chỉ áp dụng cho `PATCH` các tài nguyên có cột phiên bản (cần thêm `row_version` ở bước implement; **chưa có trong DBML v0.1**, ghi API-05).
- Các bất biến quan trọng **không** dựa `ETag` mà dựa ràng buộc DB (data-model §6): giảm lượt QR, chống chồng slot, ghi thu theo căn.

## 7. Phân quyền theo endpoint, giới hạn tốc độ, CSRF

- Cột "Quyền" ở §8 liệt kê **các action** mà một trong số đó đủ để gọi (vai trò khác nhau dùng action khác nhau, ví dụ `fee_notice.read` và `fee_notice.read_own`). Kết quả thực tế = giao của action, phạm vi (building/unit) và trạng thái đối tượng. Ma trận action × vai trò: [security §5.2](security-design-v0.1.md).
- `session` = chỉ cần phiên hợp lệ; `public` = không phiên; `service key` = khóa dịch vụ IoT; `theo đối tượng` = kiểm quyền theo đối tượng sở hữu tệp.
- Giới hạn tốc độ trong tiến trình (ADR-P13), theo lớp: đăng nhập (chặt, theo IP+tài khoản); quét QR (theo bảo vệ/cổng); hỏi A2 (theo người dùng); ghi chung; đọc. Giá trị là cấu hình.
- Mọi `POST/PUT/PATCH/DELETE` yêu cầu `X-CSRF-Token` (trừ `/auth/login`, `/iot/events`).
- Kill Switch kiểm ở cổng AI Gateway: endpoint đi qua Gateway (`/ai/faq/ask` → `ai.run.a2`, gợi ý A1, `/ai/a3/run`, OCR; ánh xạ ở security §5) trả 403 `AI_STOPPED` khi kích hoạt; `/ai/control/*` **không bị chặn** (security §5, RV-02).

## 8. Danh mục endpoint

Cơ sở `/api/v1`. Cột **Idem**: `I` = hỗ trợ `Idempotency-Key` (một số endpoint bắt buộc, §5); `-` = không áp dụng (đọc hoặc tự idempotent). Cột **FR** = yêu cầu SRS được thực thi. Tổng cộng 200 endpoint (rev.1: 198; rev.4 +3 −1: `POST /units/{id}/refund-requests` thay `POST /payments/{id}/refund`, `GET /me/alerts`, `POST /me/alerts/{id}/read`).

### 8.1. Xác thực và tài khoản (AUTH)

| Endpoint | Mô tả | Quyền (action) | Idem | FR |
|---|---|---|---|---|
| `POST /auth/login` | Đăng nhập, cấp phiên + CSRF; trả `must_change_password` (CR-004) | public (giới hạn tốc độ) | - | NFR-01 |
| `POST /auth/logout` | Đăng xuất, thu hồi phiên | session | - | NFR-01 |
| `GET /auth/me` | Thông tin phiên, vai trò, căn hiệu lực; trả `must_change_password` (CR-004) | session | - | FR-AUTH-01, FR-AUTH-03 |
| `POST /auth/password` | Đổi mật khẩu của mình: thân `{ current_password, new_password }`; thành công tắt cờ buộc đổi, thu hồi mọi phiên, cấp phiên mới, trả 200 `{ csrf_token, must_change_password: false }`; 422 `PASSWORD_INVALID`, 409 `STATE_CONFLICT` khi bị đặt lại đồng thời (CR-004) | session | - | NFR-01 |
| `GET /accounts` | Danh sách tài khoản | `account.manage` | - | FR-AUTH-07 |
| `POST /accounts` | Tạo tài khoản (gán person); **không trả mật khẩu**, bật cờ buộc đổi; mật khẩu tạm đầu tiên lấy bằng đặt lại (CR-004) | `account.manage` | I | FR-AUTH-01, FR-AUTH-07 |
| `PATCH /accounts/{id}` | Khóa/mở khóa, đặt lại mật khẩu (máy chủ sinh mật khẩu tạm, trả **một lần**, `Cache-Control: no-store`; thu hồi mọi phiên; bật cờ buộc đổi; không áp cho chính người gọi ⇒ 403 `FORBIDDEN`; CR-004) | `account.manage` | - | FR-AUTH-07 |
| `GET /accounts/{id}/roles` | Vai trò và phạm vi | `role.assign` | - | FR-AUTH-02 |
| `POST /accounts/{id}/roles` | Gán vai trò + phạm vi (audit) | `role.assign` | I | FR-AUTH-02, FR-AUTH-07 |
| `DELETE /accounts/{id}/roles/{rid}` | Kết thúc gán (đặt valid_to) | `role.assign` | - | FR-AUTH-07 |

### 8.2. Không gian và cư dân (RES)

| Endpoint | Mô tả | Quyền (action) | Idem | FR |
|---|---|---|---|---|
| `GET /buildings` | Dự án, tòa | `unit.read` | - | FR-RES-01 |
| `GET /units` | Danh sách căn (lọc tòa, tầng) | `unit.read`, `unit.read_own` | - | FR-RES-01 |
| `POST /units` | Tạo căn (diện tích, loại diện tích) | `unit.write` | I | FR-RES-01 |
| `PATCH /units/{id}` | Cập nhật căn | `unit.write` | - | FR-RES-01 |
| `GET /persons` | Tìm cá nhân (trường tối thiểu) | `person.read_min`, `person.read` | - | FR-AUTH-06 |
| `POST /persons` | Tạo cá nhân | `person.write` | I | FR-RES-02 |
| `GET /persons/{id}` | Hồ sơ cá nhân (che PII theo vai trò) | `person.write`, `person.read_own` | - | FR-AUTH-06 |
| `PATCH /persons/{id}` | Sửa hồ sơ (audit, PII không vào audit) | `person.write` | - | FR-RES-02 |
| `GET /residencies` | Danh sách quan hệ cư trú | `unit.read`, `unit.read_own` | - | FR-RES-02, FR-RES-04 |
| `POST /residencies` | Tạo quan hệ (Chờ duyệt) | `residency.create` | I | FR-RES-02, FR-RES-06 |
| `POST /residencies/{id}/approve` | Duyệt quan hệ | `residency.approve` | I | FR-RES-03 |
| `POST /residencies/{id}/reject` | Từ chối kèm lý do | `residency.reject` | I | FR-RES-03 |
| `POST /residencies/{id}/end` | Kết thúc (kể cả hồi tố), thu hồi quyền/QR/xe | `residency.end` | I | FR-RES-04, FR-RES-05, FR-RES-10 |
| `GET /units/{id}/debt-history` | Nợ gắn căn qua các quan hệ | `receivable.read` | - | FR-RES-07 |
| `POST /residency-reviews` | Ghi hoàn thành rà soát danh sách | `residency.create` | I | FR-RES-08 |
| `PATCH /residencies/{id}/tenancy-note` | Ghi hướng dẫn/xác nhận tạm trú | `residency.create` | - | FR-RES-09 |
| `GET /vehicles` | Danh sách xe (Bảo vệ: trường tối thiểu, chỉ đọc) | `vehicle.read`, `vehicle.read_own`, `vehicle.lookup` | - | FR-RES-11, FR-RES-15, FR-AUTH-06 |
| `POST /vehicles` | Đăng ký xe (Chờ duyệt, cảnh báo trùng biển) | `vehicle.register` | I | FR-RES-11, FR-RES-14 |
| `POST /vehicles/{id}/approve` | Duyệt đăng ký xe | `vehicle.approve` | I | FR-RES-11 |
| `POST /vehicles/{id}/end` | Ngừng xe | `vehicle.approve` | I | FR-RES-11 |
| `GET /units/{id}/vehicle-counts` | Số xe theo loại tại ngày chốt | `vehicle.read` | - | FR-RES-13 |
| `POST /cards` | Yêu cầu/cấp thẻ | `card.request`, `card.issue` | I | FR-RES-12 |
| `PATCH /cards/{id}` | Khóa, báo mất, cấp lại (bản mới liên kết) | `card.issue` | - | FR-RES-12 |
| `POST /payments/{id}/payer-links` | Đề nghị liên kết giao dịch ↔ người nộp kèm chứng từ (CR-001) | `payment.payer_link_request` | I | FR-RES-16 |
| `GET /payer-links` | Danh sách/chi tiết đề nghị liên kết người nộp (người đề nghị: của mình; BQL: bản chờ cùng tòa), gồm giao dịch, người nộp đề nghị, chứng từ, lý do | `payment.payer_link_read` | - | FR-RES-16 |
| `GET /payer-links/{id}` | Chi tiết một đề nghị (cùng giới hạn) | `payment.payer_link_read` | - | FR-RES-16 |
| `POST /payer-links/{id}/verify` | BQL xác minh/từ chối liên kết người nộp; người đề nghị ≠ người xác minh | `payment.payer_verify` | I | FR-RES-16, FR-AUTH-04 |
| `GET /me/history` | Lịch sử của chính mình sau khi hết quan hệ (bản ghi liên hệ trực tiếp đã xác minh; số dư ảnh chụp tại `valid_to`) | `history.read_own` | - | FR-RES-16 |

### 8.3. Cấu hình (CFG)

| Endpoint | Mô tả | Quyền (action) | Idem | FR |
|---|---|---|---|---|
| `GET /config/values` | Giá trị cấu hình theo ngày hiệu lực + lịch sử | `config.fee.write`, `config.fee.read`, `config.system` | - | FR-CFG-01, FR-CFG-02 |
| `POST /config/change-requests` | Đề nghị thay đổi cấu hình/bộ bậc nước kèm căn cứ; bộ bậc gửi trong thân (`tiers[]`) và lưu ở `water_tier_draft`, bất biến sau khi trình (nhóm `money` bắt buộc); `technical` do QT (CR-001) | `config.fee.write`, `config.system` (chỉ khóa `technical`) | I | FR-CFG-01, FR-CFG-02 |
| `POST /config/change-requests/{id}/approve` | Duyệt (BQL, rồi BQT nếu bật); duyệt cuối mới INSERT `config_value`/`water_tier`; chặn hồi tố; người lập ≠ người duyệt | `config.fee.approve`, `config.fee.approve_bqt` | I | FR-CFG-01, FR-CFG-02, FR-AUTH-04 |
| `GET /config/water-tiers` | Bậc nước theo ngày hiệu lực | `config.fee.write` | - | FR-FEE-04 |
| `GET /config/change-requests` | Danh sách/chi tiết đề nghị và trạng thái, gồm bộ bậc nước dự thảo (`water_tier_draft`) và căn cứ | `config.fee.write`, `config.fee.read`, `config.system` | - | FR-CFG-02 |
| `GET /fee-types` | Danh mục loại phí | `fee_notice.read` | - | FR-FEE-01 |
| `PATCH /fee-types/{id}` | Bật/tắt loại phí (điện căn hộ mặc định tắt) | `config.system` | - | FR-FEE-01 |

### 8.4. Chỉ số nước (MTR)

| Endpoint | Mô tả | Quyền (action) | Idem | FR |
|---|---|---|---|---|
| `GET /billing-periods` | Kỳ thanh toán, trạng thái khóa | `meter_reading.record`, `fee_notice.read`, `period_close_summary.read` | - | FR-MTR-07 |
| `POST /billing-periods` | Mở kỳ theo lịch chốt hằng tháng (một ngày chốt cho dự án, `cutoff_date` thuộc tháng của mã kỳ) | `config.system` | I | FR-MTR-07 |
| `POST /billing-periods/{id}/lock-readings` | Đề nghị khóa chỉ số kỳ (CR-001) | `billing_period.lock_readings_request` | I | FR-MTR-07 |
| `POST /billing-periods/{id}/lock-readings/approve` | BQL duyệt khóa chỉ số | `billing_period.lock_readings_approve` | I | FR-MTR-07, FR-AUTH-04 |
| `POST /billing-periods/{id}/reconciliation` | Lập báo cáo đối soát kỳ | `billing_period.reconciliation_prepare` | I | FR-PAY-18 |
| `POST /billing-periods/{id}/close` | Đóng sổ tài chính (checklist 4 điều kiện; nợ chưa thu không chặn) | `billing_period.close` | I | FR-PAY-14, FR-PAY-18 |
| `GET /meters` | Đồng hồ (tổng/căn hộ) | `meter_reading.record` | - | FR-MTR-05 |
| `POST /meter-changes` | Đề nghị tạo/sửa/ngừng đồng hồ (CR-001) | `meter.request` | I | FR-MTR-05 |
| `GET /meter-changes` | Đề nghị thay đổi đồng hồ (người đề nghị: của mình; BQL: bản chờ) | `meter.change_read` | - | FR-MTR-05 |
| `POST /meter-changes/{id}/approve` | BQL duyệt thay đổi đồng hồ | `meter.approve` | I | FR-MTR-05, FR-AUTH-04 |
| `GET /meter-readings` | Chỉ số theo kỳ, trạng thái | `meter_reading.record`, `meter_reading.verify` | - | FR-MTR-01 |
| `POST /meter-readings` | Nhập chỉ số kèm ảnh (chặn giảm), kể cả bản giữa kỳ | `meter_reading.record` | I | FR-MTR-01, FR-MTR-02, FR-MTR-05, FR-MTR-06, FR-MTR-08 |
| `POST /meter-readings/{id}/verify` | Kiểm lần hai (người ghi ≠ người kiểm) | `meter_reading.verify` | I | FR-MTR-04 |
| `POST /meter-replacements` | Đề nghị thay/quay vòng đồng hồ (chờ BQL duyệt) | `meter_replacement.request` | I | FR-MTR-03 |
| `GET /meter-replacements` | Hồ sơ thay/quay vòng đồng hồ (người đề nghị: của mình; BQL: bản chờ duyệt) | `meter_replacement.request`, `meter_replacement.read_pending` | - | FR-MTR-03 |
| `POST /meter-replacements/{id}/approve` | Trưởng/phó BQL duyệt thay đồng hồ | `meter_replacement.approve` | I | FR-MTR-03 |
| `POST /meter-reading-corrections` | Đề nghị đính chính chỉ số đã khóa (chỉ-thêm, lý do, chứng cứ; một bản chờ mỗi điểm đọc) | `meter_reading_correction.request` | I | FR-MTR-07, FR-MTR-09 |
| `GET /meter-reading-corrections` | Danh sách/chi tiết đính chính: điểm đọc gốc, giá trị đề nghị, phạm vi ảnh hưởng (kỳ, căn, số tiền chênh dự kiến), lý do, chứng cứ (người đề nghị: của mình; BQL: bản chờ cùng tòa) | `meter_reading_correction.read` | - | FR-MTR-09 |
| `GET /meter-reading-corrections/{id}` | Chi tiết một đính chính (cùng giới hạn) | `meter_reading_correction.read` | - | FR-MTR-09 |
| `POST /meter-reading-corrections/{id}/approve` | BQL duyệt; sinh dòng chênh lệch theo CR-001 §5 dưới **khóa chung theo căn** (data-model §6), không trùng | `meter_reading_correction.approve` | I | FR-MTR-07, FR-MTR-09, FR-FEE-09 |
| `POST /meter-reading-corrections/{id}/reject` | BQL từ chối bản chờ, lý do bắt buộc (PROPOSAL S08-4) | `meter_reading_correction.approve` | I | FR-MTR-07 |
| `POST /ocr/attempts` | Gửi ảnh OCR (Đợt 4), trả số gợi ý | `meter_reading.record` | I | FR-OCR-01 |
| `POST /ocr/attempts/{id}/confirm` | Người xác nhận/sửa số trước khi lưu | `meter_reading.record` | I | FR-OCR-01, FR-OCR-02, FR-OCR-03 |

#### 8.4a. Duyệt đính chính chỉ số (FR-MTR-07, FR-MTR-09, D-077, D-127; S08-4, PROPOSAL)

Route duyệt do FEE phục vụ (data-model §6A cơ chế A: FEE điều phối MTR → PAY trong một giao dịch). Khóa: kỳ ghi sổ (shared, tăng dần) → căn → đồng hồ. Kỳ bị ảnh hưởng = kỳ của điểm đọc được đính chính và kỳ của điểm đọc kế tiếp; lượng thuộc kỳ của điểm đọc như lúc phát hành (không chia `by_days`). Mỗi kỳ trả `outcome`: `not_issued` (chưa có thông báo; nháp sau đọc lượng hiệu lực), `no_difference`, `posted` (Δ = tiền nước đúng theo biểu giá/làm tròn tại cutoff kỳ gốc − tổng `netCharge` của khoản phải thu nước; ghi một `adjustment` `adjust_notice` đã duyệt, `source_correction_id`, vào kỳ chưa đóng sổ sớm nhất; Δ âm vượt số còn nợ ⇒ Dư có). Lỗi: `409 NOTICE_IN_PROGRESS` (thông báo kỳ bị ảnh hưởng đang nháp/duyệt), `409 ADJUSTMENT_PENDING` (thông báo có điều chỉnh đang chờ duyệt), `409 MANUAL_REQUIRED` (thông báo gốc không có dòng nước, hoặc đoạn tiêu thụ trải qua kỳ thiếu chỉ số chốt — dự phòng plan §6 S08), `409 NOT_PENDING`, `409 CORRECTION_CHANGED`, `409 NO_OPEN_PERIOD`/`PERIOD_CLOSED`; người đề nghị không tự duyệt (`SEPARATION_OF_DUTIES`). `POST /meter-readings` chặn giảm theo giá trị **hiệu lực** của điểm đọc trước.

### 8.5. Biểu phí và thông báo phí (FEE)

| Endpoint | Mô tả | Quyền (action) | Idem | FR |
|---|---|---|---|---|
| `POST /fee-notices/draft-batch` | Lập dự thảo hàng loạt theo kỳ (job) | `fee_notice.draft` | I | FR-FEE-06, FR-FEE-02, FR-FEE-03, FR-FEE-04 |
| `POST /fee-batches/{id}/submit` | Trình lô kỳ × tòa (cố định danh sách + phiên bản; `round` tăng khi trình lại) | `fee_notice.submit` | I | FR-FEE-07 |
| `POST /fee-batches/{id}/review` | Kế toán/BQL kiểm lô | `fee_notice.review` | I | FR-FEE-07 |
| `POST /fee-batches/{id}/approve` | BQL duyệt lô | `fee_notice.approve` | I | FR-FEE-07 |
| `POST /fee-batches/{id}/approve-bqt` | BQT duyệt lô (nếu bật) | `fee_notice.approve_bqt` | I | FR-FEE-07 |
| `POST /fee-batches/{id}/reject` | Trả lô về dự thảo kèm lý do | `fee_notice.review`, `fee_notice.approve`, `fee_notice.approve_bqt` | I | FR-FEE-07 |
| `POST /fee-batches/{id}/issue` | Phát hành lô đã duyệt cuối (sinh khoản phải thu, thông báo) | `fee_notice.approve` | I | FR-FEE-08, FR-FEE-09, FR-FEE-10 |
| `GET /fee-notices` | Danh sách thông báo phí | `fee_notice.read`, `fee_notice.read_own`, `fee_summary.read`, `fee_notice.read_for_approval` | - | FR-FEE-06, FR-FEE-11 |
| `GET /fee-notices/{id}` | Chi tiết (có nhãn "không phải hóa đơn thuế") | `fee_notice.read`, `fee_notice.read_own`, `fee_notice.read_for_approval` | - | FR-FEE-11 |
| `PATCH /fee-notices/{id}` | Sửa dự thảo (chỉ khi draft) | `fee_notice.draft` | - | FR-FEE-06 |
| `POST /fee-notices/{id}/lines` | Thêm khoản thủ công (lý do) | `fee_notice.draft` | I | FR-FEE-05 |
| `POST /fee-notices/{id}/submit` | Trình riêng bản thay thế/ngoại lệ (không thuộc lô) | `fee_notice.submit` | I | FR-FEE-07 |
| `POST /fee-notices/{id}/review` | Kế toán/BQL kiểm | `fee_notice.review` | I | FR-FEE-07 |
| `POST /fee-notices/{id}/approve` | BQL duyệt | `fee_notice.approve` | I | FR-FEE-07 |
| `POST /fee-notices/{id}/approve-bqt` | BQT duyệt nối tiếp (nếu bật) | `fee_notice.approve_bqt` | I | FR-FEE-07 |
| `POST /fee-notices/{id}/reject` | Trả về dự thảo kèm lý do | `fee_notice.review`, `fee_notice.approve`, `fee_notice.approve_bqt` | I | FR-FEE-07 |
| `POST /fee-notices/{id}/issue` | Phát hành bản thay thế/ngoại lệ đã duyệt; cùng giao dịch: kiểm lại chưa có thu dưới khóa căn, đảo receivable cũ, bản cũ → `replaced` | `fee_notice.approve` | I | FR-FEE-08, FR-PAY-12 |
| `POST /fee-notices/{id}/replacement` | Lập **dự thảo** bản thay thế (chưa có thu); bản cũ giữ `issued` đến khi bản mới duyệt và phát hành (CR-001 D-075; sửa AF-003) | `fee_notice.draft` | I | FR-PAY-12 |

### 8.6. Thu tiền, công nợ, điều chỉnh (PAY)

| Endpoint | Mô tả | Quyền (action) | Idem | FR |
|---|---|---|---|---|
| `POST /payments` | Ghi thu (chứng từ bắt buộc, phân bổ, Dư có); cảnh báo trùng nghiệp vụ | `payment.record` | I (bắt buộc) | FR-PAY-01, FR-PAY-02, FR-PAY-03, FR-PAY-06 |
| `POST /payments/{id}/assign` | Gán giao dịch chưa định danh vào căn | `payment.assign` | I | FR-PAY-04 |
| `GET /payments` | Danh sách giao dịch, hàng chờ chưa định danh | `payment.record` | - | FR-PAY-04, FR-PAY-05 |
| `GET /payments/{id}/receipt` | Biên nhận in/xuất | `payment.record` | - | FR-PAY-08 |
| `POST /statement-imports` | Nhập sao kê từ tệp (mô phỏng) | `payment.record` | I | FR-PAY-07 |
| `POST /statement-lines/{id}/confirm` | Xác nhận ghép dòng sao kê → ghi thu | `payment.record` | I | FR-PAY-07 |
| `GET /receivables` | Khoản phải thu, số còn nợ (view) | `receivable.read`, `receivable.read_own` | - | FR-RES-07, FR-PAY-10 |
| `GET /units/{id}/credit` | Dư có | `receivable.read`, `receivable.read_own` | - | FR-PAY-03, FR-PAY-17 |
| `POST /units/{id}/refund-requests` | Đề nghị hoàn tiền từ Dư có (`adjustment kind=refund`, số tiền ≤ Dư có, chứng từ; duyệt cuối sinh `payment_txn kind=refund`); thay `POST /payments/{id}/refund` (AF-010, PROPOSAL) | `adjustment.request` | I | FR-PAY-03 |
| `POST /adjustments` | Đề nghị điều chỉnh/đảo/chuyển căn (lý do + chứng cứ) | `adjustment.request` | I | FR-PAY-11, FR-PAY-12, FR-PAY-15, FR-PAY-17 |
| `POST /adjustments/{id}/approve` | Duyệt (BQL), rồi BQT nếu bật; sinh bút toán | `adjustment.approve`, `adjustment.approve_bqt` | I | FR-PAY-13, FR-PAY-14, FR-PAY-15, FR-PAY-16 |
| `POST /adjustments/{id}/reject` | Từ chối kèm lý do | `adjustment.approve`, `adjustment.approve_bqt` | I | FR-PAY-13 |
| `GET /adjustments` | Danh sách điều chỉnh | `adjustment.request`, `adjustment.approve`, `adjustment.read_for_approval` | - | FR-PAY-11 |
| `POST /debt-reminders/run` | Chạy nhắc nợ theo lịch (job) | `payment.record` | I | FR-PAY-09 |
| `GET /reports/debt-aging` | Aging công nợ theo kỳ/tòa/căn | `report.read` | - | FR-PAY-10, FR-AUD-03 |

### 8.7. Phản ánh và sự cố khẩn (TKT, EMG)

| Endpoint | Mô tả | Quyền (action) | Idem | FR |
|---|---|---|---|---|
| `POST /tickets` | Tạo phản ánh (cư dân hoặc nhập hộ) | `ticket.create`, `ticket.create_on_behalf` | I | FR-TKT-01 |
| `GET /tickets` | Danh sách (lọc theo phạm vi; `intake=true`: chỉ Mới và Mở lại, QA-15) | `ticket.read`, `ticket.read_own`, `ticket.read_assigned`, `ticket_summary.read` | - | FR-TKT-01, FR-TKT-05 |
| `GET /tickets/{id}` | Chi tiết + lịch sử + gợi ý AI | `ticket.read`, `ticket.read_own`, `ticket.read_assigned` | - | FR-TKT-04, FR-AI-01 |
| `PATCH /tickets/{id}` | Phân loại phạm vi xử lý, cập nhật | `ticket.update`, `ticket.triage` | - | FR-TKT-02, FR-TKT-09 |
| `GET /tickets/{id}/assignees` | Kỹ thuật phân công được: mã tài khoản, họ tên (D-140) | `ticket.assign` | - | FR-TKT-03 |
| `POST /tickets/{id}/assign` | Phân công/tạo work order; nhập hộ nhà thầu | `ticket.assign` | I | FR-TKT-03 |
| `POST /tickets/{id}/assign-approve` | BQL duyệt phân công | `ticket.assign_approve` | I | FR-TKT-03 |
| `POST /tickets/{id}/progress` | Kỹ thuật cập nhật tiến độ, chờ vật tư, ảnh trước/sau | `ticket.update_progress` | I | FR-TKT-04, FR-TKT-06 |
| `POST /tickets/{id}/handover-check` | BQL kiểm sơ bộ trước bàn giao; ticket giao đơn vị ngoài: kiểm từ Đã phân công, cần biên bản nhà thầu của lần giao đó (BR-710) | `ticket.confirm_handover` | I | FR-TKT-07 |
| `POST /tickets/{id}/confirm` | Cư dân xác nhận đạt | `ticket.confirm` | I | FR-TKT-06 |
| `POST /tickets/{id}/reopen` | Mở lại trong hạn | `ticket.reopen` | I | FR-TKT-04 |
| `POST /tickets/{id}/merge` | Gắn vào ticket gốc | `ticket.triage` | I | FR-TKT-08 |
| `GET /reports/tickets` | Báo cáo tuần/tháng, quá hạn | `report.read`, `report.read_technical` | - | FR-TKT-10 |
| `POST /tickets/{id}/contractor-records` | BQL nhập biên bản/cập nhật hộ nhà thầu | `contractor_record.write` | I | FR-TKT-03, FR-MNT-09 |
| `GET /incidents` | Danh sách/chi tiết sự cố theo phạm vi (BQT: tổng hợp) | `incident.open`, `incident.log`, `incident.log_assigned`, `incident_summary.read` | - | FR-EMG-02 |
| `POST /incidents` | Mở hồ sơ sự cố, bắt buộc người phụ trách; không qua AI | `incident.open` | I | FR-EMG-01 |
| `POST /incidents/{id}/log` | Ghi diễn biến (lead/responder/BQL; nhập bù; bằng chứng) | `incident.log`, `incident.log_assigned` | I | FR-EMG-02, FR-EMG-03 |
| `POST /incidents/{id}/confirm-recovery` | Xác nhận phục hồi (chỉ người được chỉ định) | `incident.confirm_recovery` | I | FR-EMG-02 |
| `POST /incidents/{id}/close` | Đóng (BQL; chặn nếu chưa xác nhận phục hồi hoặc thiếu bằng chứng xác nhận ngoài) | `incident.close` | I | FR-EMG-02 |
| `POST /incident-reports` | Cư dân/nhân viên báo khẩn (tạo ticket khẩn + cảnh báo nhân viên), không mở hồ sơ | `incident.report` | I | FR-EMG-01 |
| `POST /incidents/{id}/responders` | Phân công người xử lý (BQL; người mở khi BQL vắng: cùng tòa, lý do bắt buộc) | `incident.assign`, `incident.assign_when_bql_absent` | I | FR-EMG-02 |
| `GET /incidents/{id}/confirmers` | BQL/Kỹ thuật chỉ định xác nhận được: mã tài khoản, họ tên (QA-13, theo mẫu D-140) | `incident.designate_confirmer` | - | FR-EMG-02 |
| `POST /incidents/{id}/recovery-confirmer` | BQL chỉ định người xác nhận phục hồi (có thể từ xa) | `incident.designate_confirmer` | I | FR-EMG-02 |
| `POST /incidents/{id}/links` | Liên kết ticket/báo cáo vào hồ sơ | `incident.log` | I | FR-EMG-05 |
| `POST /incidents/{id}/downgrade-request` | Đề nghị hạ mức kèm lý do | `incident.downgrade_request` | I | FR-EMG-05 |
| `POST /incidents/{id}/downgrade` | BQL quyết định hạ mức (chặn nếu cần xác nhận ngoài mà thiếu bằng chứng) | `incident.downgrade_decide` | I | FR-EMG-05 |
| `GET /emergency-contact` | Số điện thoại trực (cấu hình) | session | - | FR-EMG-04 |

### 8.8. Bảo trì (MNT)

| Endpoint | Mô tả | Quyền (action) | Idem | FR |
|---|---|---|---|---|
| `GET /assets` | Danh mục thiết bị | `work_order.read`, `maintenance_plan.write` | - | FR-MNT-01 |
| `POST /asset-changes` | Đề nghị tạo/sửa/ngừng thiết bị (CR-001) | `asset.request` | I | FR-MNT-01 |
| `GET /asset-changes` | Đề nghị thay đổi thiết bị (người đề nghị: của mình; BQL: bản chờ) | `asset.change_read` | - | FR-MNT-01 |
| `POST /asset-changes/{id}/approve` | BQL duyệt thay đổi thiết bị | `asset.approve` | I | FR-MNT-01, FR-AUTH-04 |
| `POST /assets/{id}/qr` | Sinh/thay QR thiết bị | `maintenance_plan.write` | I | FR-QR-01 |
| `POST /asset-scans` | Quét QR thiết bị (kiểm giao việc/đúng thiết bị/đúng ca = cửa sổ giờ `shift.<mã>`, AF-012); sai ca ⇒ từ chối + audit | `asset_qr.scan` | - | FR-QR-02 |
| `POST /asset-scans/manual` | QR hỏng: nhập mã + ảnh, chờ BQL xác nhận | `asset_qr.scan` | I | FR-QR-03 |
| `GET /maintenance-plans` | Kế hoạch bảo trì | `maintenance_plan.write`, `maintenance_plan.approve`, `maintenance_plan.read_for_approval` | - | FR-MNT-02 |
| `POST /maintenance-plans` | Lập kế hoạch (chu kỳ, checklist, hiệu lực) | `maintenance_plan.write` | I | FR-MNT-02 |
| `POST /maintenance-plans/{id}/approve` | BQL duyệt; BQT nối tiếp nếu bật | `maintenance_plan.approve`, `maintenance_plan.approve_bqt` | I | FR-MNT-06 |
| `GET /maintenance-tasks` | Công việc bảo trì theo ca/hạn | `work_order.read` | - | FR-MNT-03, FR-MNT-07 |
| `GET /work-orders/{id}` | Work order + checklist | `work_order.read` | - | FR-MNT-03 |
| `POST /work-orders/{id}/checklist` | Nộp kết quả (ảnh bắt buộc, lỗi sinh ticket) | `checklist.submit`, `work_order.execute` | I | FR-MNT-04, FR-MNT-08 |
| `POST /work-orders/{id}/confirm` | BQL xác nhận kết quả | `ticket.confirm_handover` | I | FR-MNT-05 |
| `POST /work-orders/{id}/contractor-records` | BQL nhập biên bản nhà thầu bảo trì | `contractor_record.write` | I | FR-MNT-09 |
| `GET /reports/maintenance` | Tỷ lệ quá hạn | `report.read`, `report.read_technical` | - | FR-MNT-07, FR-AUD-03 |

### 8.9. QR ra vào và chốt bảo vệ (QR)

| Endpoint | Mô tả | Quyền (action) | Idem | FR |
|---|---|---|---|---|
| `GET /access-passes` | QR của căn / tại chốt (cư dân chỉ thấy bản ghi tạo trong thời gian cư trú của mình, QA2526-01) | `access_pass.read`, `access_pass.read_own`, `access_pass.read_at_gate` | - | FR-QR-04 |
| `POST /access-passes` | Tạo QR khách/shipper (giới hạn QR hiệu lực/căn) | `access_pass.create` | I | FR-QR-04 |
| `POST /access-passes/{id}/revoke` | Thu hồi, hiệu lực ngay | `access_pass.revoke`, `access_pass.revoke_own` | I | FR-QR-06 |
| `POST /move-requests` | Yêu cầu chuyển đồ/thi công | `move_request.create` | I | FR-QR-05 |
| `POST /move-requests/{id}/approve` | Duyệt → cấp QR theo ngày/ca/cổng | `move_request.approve` | I | FR-QR-05 |
| `POST /move-requests/{id}/reject` | Từ chối yêu cầu `pending` (lý do bắt buộc 1…300 ký tự, không cấp QR, giữ nguyên `note`; cư dân của căn đọc `reject_reason`; trạng thái khác: 409; chạy cả khi tính năng QR tắt; QA-26) | `move_request.approve` | I | FR-QR-05 |
| `GET /move-requests` | Danh sách yêu cầu (cư dân chỉ thấy bản ghi tạo trong thời gian cư trú của mình, QA2526-01) | `move_request.read`, `move_request.approve` | - | FR-QR-05 |
| `POST /gate/scans/check` | **Kiểm tra không tác dụng phụ**: trả kết quả dự kiến (hạn/lượt/cổng/thu hồi), không giảm lượt, không ghi nhật ký | `gate.scan` | - | FR-QR-07, FR-QR-09 |
| `POST /gate/scans` | **Quyết định cuối của bảo vệ** (`decision` = admit hoặc deny): admit kiểm lại và giảm lượt nguyên tử + ghi log cùng giao dịch; deny chỉ ghi log kèm lý do, không giảm lượt; chiều ra chỉ ghi | `gate.scan`, `gate.deny` (khi deny) | I (bắt buộc) | FR-QR-07, FR-QR-08, FR-QR-09 |
| `POST /gate/backfill` | Nhập bù khi mất mạng (đánh dấu) | `gate.scan` | I | FR-QR-10 |
| `GET /gate/scan-logs` | Nhật ký ra vào (PII theo quyền; bảo vệ: log của chốt mình) | `access_pass.read`, `gate.scan`, `audit.read` | - | FR-QR-11, FR-QR-12 |
| `GET /gates` | Danh mục cổng/chốt và trạng thái. Cư dân: `?unit_id=` (căn của mình) trả cổng đang hoạt động của tòa chứa căn (CR-008, D-130) | `gate.scan`, `gate.request_change`, `gate.approve_change`, `gate.list_own` | - | FR-QR-07, FR-QR-04 |
| `POST /gate-changes` | Bảo vệ đề nghị thay đổi danh mục/trạng thái cổng | `gate.request_change` | I | FR-QR-07 |
| `GET /gate-changes` | Đề nghị thay đổi cổng (người đề nghị: của mình; BQL: bản chờ) | `gate.change_read` | - | FR-QR-07 |
| `POST /gate-changes/{id}/approve` | BQL duyệt | `gate.approve_change` | I | FR-QR-07, FR-AUTH-04 |

### 8.10. Thông báo (NTF)

| Endpoint | Mô tả | Quyền (action) | Idem | FR |
|---|---|---|---|---|
| `POST /announcements` | Soạn thông báo (phạm vi dự án/tòa/tầng/căn, đính kèm) | `announcement.write` | I | FR-NTF-01, FR-NTF-07 |
| `POST /announcements/{id}/approve` | BQL duyệt thông báo chung | `announcement.approve` | I | FR-NTF-02 |
| `POST /announcements/{id}/publish` | Phát hành (khẩn không cần duyệt); sinh bản gửi | `announcement.publish` | I | FR-NTF-02, FR-NTF-04, FR-NTF-05 |
| `POST /announcements/{id}/correct` | Thu hồi/đính chính | `announcement.publish` | I | FR-NTF-08 |
| `GET /announcements` | Bảng tin, lịch sử; bản chờ duyệt | `announcement.read_own`, `announcement.write`, `announcement.read_pending` | - | FR-NTF-07 |
| `GET /announcements/{id}/deliveries` | Trạng thái gửi/nhận/đọc từng người | `announcement.write` | - | FR-NTF-03, FR-NTF-06 |
| `POST /announcements/{id}/read` | Ghi nhận đã đọc | `announcement.read_own` | - | FR-NTF-03 |
| `POST /announcements/{id}/paper-posted` | Ghi nhận đã dán giấy tại sảnh | `announcement.publish` | I | FR-NTF-06 |
| `GET /me/notifications` | Thông báo của tôi, chưa đọc | `announcement.read_own` | - | FR-NTF-03, FR-NTF-05 |
| `GET /me/alerts` | Cảnh báo cho nhân viên của tôi (AF-011): quá hạn ticket/bảo trì, báo khẩn, gợi ý AI, nhắc rà soát, cảnh báo nợ đặt chỗ; chỉ dòng của người gọi | session | - | FR-TKT-05, FR-MNT-07, FR-RES-08, FR-AMN-06, FR-AI-03 |
| `POST /me/alerts/{id}/read` | Đánh dấu đã đọc cảnh báo của mình | session | - | FR-TKT-05 |

### 8.11. Tiện ích (AMN)

| Endpoint | Mô tả | Quyền (action) | Idem | FR |
|---|---|---|---|---|
| `GET /amenities` | Danh mục tiện ích. Cư dân: tiện ích của tòa mình và tiện ích chung; Trưởng BQL: chỉ đọc, tòa trong phạm vi và tiện ích chung (QA-34) | `amenity_booking.read_own`, `amenity.configure`, `amenity.read` | - | FR-AMN-01 |
| `POST /amenities` | Thêm tiện ích | `amenity.configure` | I | FR-AMN-01 |
| `POST /amenities/{id}/rules` | Thêm phiên bản cấu hình (có ngày hiệu lực) | `amenity.configure` | I | FR-AMN-01 |
| `POST /amenities/{id}/maintenance-close` | BQL đóng/mở tiện ích để bảo trì (hủy lượt tương lai, thông báo, trả quota) | `amenity.close_for_maintenance` | I | FR-AMN-08 |
| `GET /amenities/{id}/availability` | Slot/chỗ trống | `amenity_booking.read_own` | - | FR-AMN-02 |
| `POST /amenity-bookings` | Đặt chỗ (xác nhận tự động, chống chồng, quota, số khách, không phí) | `amenity_booking.create` | I | FR-AMN-02, FR-AMN-03, FR-AMN-04, FR-AMN-06, FR-AMN-07 |
| `POST /amenity-bookings/{id}/cancel` | Hủy/đổi trước giờ | `amenity_booking.cancel_own` | I | FR-AMN-05 |
| `POST /amenity-bookings/{id}/approve` | Duyệt tay (tiện ích cấu hình) | `amenity_booking.approve` | I | FR-AMN-03 |
| `POST /amenity-bookings/{id}/reject` | Từ chối lượt `requested` (trả chỗ và quota; CR-007) | `amenity_booking.reject` | I | FR-AMN-03 |
| `POST /amenity-bookings/{id}/no-show` | Ghi nhận không đến cho lượt đã qua giờ bắt đầu (không hoàn quota; CR-007) | `amenity_booking.mark_no_show` | I | FR-AMN-05 |
| `GET /amenity-bookings` | Danh sách (kèm mã căn `unit_code`) + cảnh báo nợ cho BQL | `amenity_booking.read`, `amenity_booking.read_own`, `amenity_booking.read_pending` | - | FR-AMN-06, FR-AMN-09 |

### 8.12. Nhật ký và báo cáo (AUD)

| Endpoint | Mô tả | Quyền (action) | Idem | FR |
|---|---|---|---|---|
| `GET /audit-logs` | Nhật ký thao tác (chỉ đọc) | `audit.read`, `audit_summary.read` | - | FR-AUD-01, FR-AUD-02 |
| `POST /audit-logs/{id}/corrections` | Bản đính chính bổ sung liên kết, không sửa/xóa gốc | `audit.correct` | I | FR-AUD-07 |
| `GET /reports/{name}` | Báo cáo tổng hợp theo vai trò | `report.read`, `report.read_summary`, `report.read_technical` | - | FR-AUD-03, FR-AUD-04 |
| `POST /reports/{name}/export` | Xuất tệp (cho Excel), không PII thừa | `report.read` | - | FR-AUD-05 |
| `POST /retention/run` | Chạy dọn dẹp retention (job, vai trò sa_retention) | `config.system` | I | FR-AUD-06 |

### 8.13. AI và AI Gateway (AI)

| Endpoint | Mô tả | Quyền (action) | Idem | FR |
|---|---|---|---|---|
| `GET /tickets/{id}/ai-suggestions` | Gợi ý A1 (nhóm, ưu tiên, độ tin cậy) | `ticket.triage` | - | FR-AI-01, FR-AI-02, FR-AI-03, FR-AI-05 |
| `POST /ai-suggestions/{id}/decision` | Người quyết định cuối, lưu cặp gợi ý/quyết định | `ticket.triage` | I | FR-AI-01, FR-AI-06 |
| `POST /ai/faq/ask` | Hỏi đáp A2 (trích dẫn, từ chối khi thiếu căn cứ) | `ai.faq.ask` | - | FR-AI-07, FR-AI-08, FR-AI-09, FR-AI-11, FR-AI-04 |
| `GET /kb/documents` | Tài liệu nội quy/FAQ | `kb.manage`, `kb.read` | - | FR-AI-10 |
| `POST /kb/documents` | Tạo/sửa phiên bản tài liệu | `kb.manage` | I | FR-AI-10 |
| `POST /kb/documents/{id}/approve` | Trưởng/phó BQL duyệt | `kb.approve` | I | FR-AI-10 |
| `GET /anomaly-flags` | Cờ bất thường A3 | `anomaly_flag.read`, `anomaly_summary.read` | - | FR-AI-12, FR-AI-14 |
| `POST /anomaly-flags/{id}/close` | Đóng cờ kèm kết luận | `anomaly_flag.close` | I | FR-AI-13 |
| `POST /ai/a3/run` | Chạy A3 (job) | `config.system` | I | FR-AI-12, FR-AI-14, FR-AI-15 |
| `GET /ai/status` | Trạng thái AI hiện hành | `ai.faq.configure`, `ai.control.killswitch_activate` | - | FR-AI-02 |
| `POST /ai/control/killswitch` | Kích hoạt Kill Switch (lý do) | `ai.control.killswitch_activate` | I | FR-AI-02, FR-AI-16 |
| `DELETE /ai/control/killswitch` | Hủy kích hoạt (chỉ QT, lý do) | `ai.control.killswitch_release` | I | FR-AI-02, FR-AI-16 |
| `PUT /ai/control/flags/{key}` | Đổi cờ AI cục bộ/External LLM/tính năng | `ai.control.flags_write` | I | FR-AI-02, FR-AI-16 |

### 8.14. Giả lập IoT (SIM)

| Endpoint | Mô tả | Quyền (action) | Idem | FR |
|---|---|---|---|---|
| `POST /iot/events` | Ingest sự kiện (khóa dịch vụ, event_id chống trùng) | service key | I (event_id) | FR-SIM-01, FR-SIM-02, FR-SIM-03 |
| `GET /iot/devices` | Thiết bị và trạng thái (Không rõ ≠ Bình thường) | `report.read_technical` | - | FR-SIM-04 |

### 8.15. Tệp

| Endpoint | Mô tả | Quyền (action) | Idem | FR |
|---|---|---|---|---|
| `POST /files` | Tải tệp (kiểm loại/kích thước) | session | I | FR-MTR-01, FR-TKT-01 |
| `GET /files/{id}` | Tải xuống qua kiểm quyền đối tượng | theo đối tượng | - | NFR-04 |

Quy tắc id tham chiếu (AF-014): `file_id` trong thân yêu cầu chỉ gắn được khi `uploaded_by` = người gọi và tệp chưa gắn; sai ⇒ 404 (không phân biệt). `POST /gate/scans` kiểm `access_pass.building_id = gate.building_id`.
### 8.16. Vận hành

| Endpoint | Mô tả | Quyền (action) | Idem | FR |
|---|---|---|---|---|
| `GET /health` | Còn sống | public | - | ADR-P14 |
| `GET /ready` | Sẵn sàng (DB) | public | - | ADR-P14 |

### 8.17. Việc nền

| Endpoint | Mô tả | Quyền (action) | Idem | FR |
|---|---|---|---|---|
| `GET /jobs/{id}` | Trạng thái việc nền do mình khởi tạo (202 → poll) | theo người tạo job | - | FR-FEE-06, FR-FEE-08, FR-PAY-09 |

Thân 200 của `GET /jobs/{id}`: `id`, `kind`, `status`, `result`, `children{total,active,done,failed,dead}`, `created_at`, `finished_at`. Chỉ người đã yêu cầu job xem được; người khác và job hệ thống (cron) ⇒ 404 `NOT_FOUND` để không dò được id (CR-003 A9).

Ghi chú: các endpoint `(job)` (lập dự thảo hàng loạt, phát hành kỳ, nhắc nợ, A3, retention) chạy bằng hàng đợi PostgreSQL và trả **202** kèm `job_id`; client poll `GET /jobs/{id}`. **Trạng thái tổng hợp (PROPOSAL rev.3, SEQ-F1):** với job cha (vd phát hành lô), `GET /jobs/{id}` trả `status` tổng hợp từ các job con theo `job_queue.parent_job_id`: `running` nếu còn con `queued/running`; `failed`/`dead` nếu có con lỗi (kèm số con lỗi); `done` chỉ khi mọi con `done`; `result` = cộng dồn `job_queue.result` của con (số phát hành, `missing_reading`, bị chặn; không PII). Việc ghi tiền/QR/đặt chỗ **không** đi qua hàng đợi (đồng bộ, NFR-05).

## 9. Hợp đồng chi tiết cho các endpoint rủi ro cao

Chỉ là phác thảo thân yêu cầu/phản hồi; lược đồ đầy đủ sinh từ công cụ ở §10.

### 9.1. `POST /payments` — ghi thu (FR-PAY-01…06)

Yêu cầu (`Idempotency-Key` bắt buộc):

```json
{ "unit_id": "412", "amount_vnd": 1000000, "method": "cash",
  "reference_no": "PT-2026-000123", "received_date": "2026-10-19",
  "payer_name": "Nguyễn Văn A", "confirm_duplicate": false }
```

Phản hồi `201`:

```json
{ "id": "9001", "receipt_no": "BN-2026-000123", "status": "recorded",
  "allocations": [{"receivable_id": "77", "amount_vnd": 800000}],
  "credit_in_vnd": 200000, "unit_balance_vnd": 0 }
```

| Tình huống | Kết quả |
|---|---|
| Thiếu `reference_no` | 422 `REFERENCE_REQUIRED` |
| Không có `unit_id` | 201, `status: "unidentified"`, không phân bổ (FR-PAY-04) |
| Cùng key, cùng nội dung | 200/201 trả lại đúng phản hồi cũ (không bản ghi mới) |
| Khác key, trùng nghiệp vụ | 409 `PAYMENT_DUPLICATE_WARNING` (kèm bản nghi trùng) |
| Sai căn đã ghi | **không sửa**; dùng `POST /adjustments` (`kind: move_payment`) |

Kiểm thử: ghi thu rồi kill giữa chừng ⇒ đủ hoặc không có gì (NFR-05); phân bổ nợ cũ nhất trước (FR-PAY-02).

### 9.2. Quét tại chốt: hai bước kiểm tra → quyết định (FR-QR-07/08/09)

Sửa theo API-RV-02: bảo vệ có thể từ chối cả QR hợp lệ, nên **việc giảm lượt chỉ xảy ra ở lệnh quyết định cuối**; bước kiểm tra không có tác dụng phụ. `gate_scan_log` chỉ-thêm nên mỗi lần quét có **đúng một** dòng kết quả cuối.

1. `POST /gate/scans/check` `{"token","gate_id","direction"}` ⇒ 200 `{"would_allow":true,"reason":"ok|expired|no_uses|gate|revoked|unknown","guest_label":"…","unit_label":"…"}`. Không đổi dữ liệu, không ghi log, chỉ trả thông tin tối thiểu cho bảo vệ; chịu giới hạn tốc độ (chống dò mã).
2. `POST /gate/scans` (`Idempotency-Key` bắt buộc) `{"token","gate_id","direction","decision":"admit","deny_reason":null,"scanned_at"}`; `decision` là `admit` hoặc `deny`:

| `decision` | Hành vi | `result` ghi |
|---|---|---|
| `admit`, chiều vào | **kiểm tra lại** trong giao dịch và giảm lượt nguyên tử (`UPDATE … WHERE remaining_uses>0 …`); không đạt ⇒ 200 `decision:"denied"` kèm lý do hệ thống | `allowed` hoặc `denied_expired` / `denied_no_uses` / `denied_gate` / `denied_revoked` / `denied_unknown` |
| `admit`, chiều ra | chỉ ghi nhận, không trừ lượt | `recorded_out` |
| `deny` | `deny_reason` bắt buộc (422 `REASON_REQUIRED`); **không** giảm lượt | `denied_by_guard` |

Retry cùng `Idempotency-Key` trả đúng kết quả cũ (không ghi dòng thứ hai). Hai bảo vệ cùng chốt lượt cuối: đúng một `allowed`, bên còn lại nhận `denied_no_uses`. "Bị từ chối" không dùng 4xx (không nhầm với lỗi hệ thống). Không điều khiển thiết bị (FR-QR-09). Ca nghiệm thu: QR hợp lệ + `deny` ⇒ lượt không đổi, một dòng `denied_by_guard`; gọi `check` nhiều lần ⇒ lượt không đổi.

### 9.3. `POST /amenity-bookings` — đặt tiện ích (FR-AMN-02…07)

```json
{ "amenity_id": "5", "unit_id": "412", "start_at": "2026-10-20T18:00:00+07:00", "end_at": "2026-10-20T19:00:00+07:00", "guests": 2 }
```

`unit_id` (căn đặt cho) là **bắt buộc**; máy chủ suy ra `residency_id` = quan hệ cư trú **hiệu lực hôm nay** của người gọi trên căn đó (§2 "Ngữ cảnh căn"). 201 `{"id","status":"confirmed"}` (tự động xác nhận); 409 `SLOT_TAKEN` (chế độ slot); 409 `CAPACITY_FULL` (chế độ sức chứa); 422 `QUOTA_EXCEEDED`; không có trường phí/cọc (FR-AMN-06). Căn đang nợ **không** bị chặn.

### 9.4. `POST /adjustments` và `/adjustments/{id}/approve` (FR-PAY-11…17)

Yêu cầu tạo: `{"kind":"adjust_notice"|"reverse_payment"|"move_payment"|"negative_to_credit","unit_id","target_notice_id"|"target_txn_id","target_receivable_id"?,"amount_vnd","reason","evidence_file_id"}`; thiếu `reason`/`evidence_file_id` ⇒ 422. `target_receivable_id` (tùy chọn, D-127) là khoản phải thu (dòng thông báo) nhận bút toán `adjust_notice`; bỏ trống khi thông báo chỉ có một dòng; thông báo nhiều dòng mà bỏ trống ⇒ 422 `TARGET_RECEIVABLE_REQUIRED`, khoản không thuộc thông báo ⇒ 422 `TARGET_RECEIVABLE_MISMATCH`. Duyệt: người duyệt ≠ người đề nghị (403 `SEPARATION_OF_DUTIES` khi tách quyền bật); bước BQT chỉ khi bật. Hiệu lực tài chính = các `ledger_entry` sinh **cùng giao dịch** với bước duyệt cuối; phản hồi liệt kê id bút toán.

### 9.4a. Hoàn tiền và chặn đảo (rev.4, AF-009/AF-010; PROPOSAL)

`POST /units/{id}/refund-requests` `{"amount_vnd","reason","evidence_file_id","target_txn_id"?}` + `Idempotency-Key` ⇒ tạo `adjustment kind=refund` (`pending`). 422 `REFUND_EXCEEDS_CREDIT` nếu `amount_vnd` > Dư có − hoàn đang chờ; 422 `EVIDENCE_REQUIRED`/`REASON_REQUIRED`. Duyệt qua `POST /adjustments/{id}/approve`: bước cuối đọc lại Dư có dưới khóa căn, vượt ⇒ 409 `REFUND_EXCEEDS_CREDIT`, đủ ⇒ sinh `payment_txn kind=refund` + `ledger_entry type=refund`. `POST /adjustments` với `reverse_payment`/`move_payment` mà phần `credit_in` của giao dịch gốc đã tiêu ⇒ **409 `CREDIT_ALREADY_APPLIED`** (cả lúc đề nghị và lúc duyệt), xử lý tay (data-model §5.3.1).
### 9.5. `POST /meter-readings` (FR-MTR-01/02/08)

`{"meter_id","period_id","value_m3_x1000","photo_file_id","reading_kind":"period_close"|"mid_period","measured_on"}`. Không ảnh ⇒ 422 `PHOTO_REQUIRED`; số giảm ⇒ 422 `READING_DECREASE`; kỳ đã khóa ⇒ 409 `PERIOD_LOCKED`. `mid_period` cho chuyển nhà giữa kỳ (FR-MTR-08).

### 9.6. `POST /fee-batches/{id}/issue` (FR-FEE-08/09, rev.1: phát hành theo lô đã duyệt)

Trả `202 {"job_id"}`. Kết quả job: số thông báo phát hành, số căn `missing_reading`, số căn bị chặn do thiếu diện tích/loại diện tích (EX-302). Chạy lại với cùng key hoặc cùng `(period_id)` không nhân đôi (`UNIQUE(unit_id, period_id)` một phần). Lô chưa duyệt hoặc đã đổi nội dung ⇒ 409 `BATCH_NOT_APPROVED` (không tạo job). **Trạng thái lô khi đang phát hành (PROPOSAL rev.3):** `GET /fee-batches/{id}` trả thêm `issue_state` = `issuing` từ lúc job cha được tạo; `issued` chỉ khi mọi job con `done` (lúc đó đặt `issued_at`); `partially_failed` nếu có con `failed/dead` (chunk đã commit vẫn `issued`, không sửa tại chỗ, INV-6). Tiến độ chi tiết lấy từ `GET /jobs/{job_id}`.

### 9.6a. Thay thế thông báo chưa có thu (FR-PAY-12, AF-003, D-075; S08-2, PROPOSAL)

`POST /fee-notices/{id}/replacement` (thông báo `issued`) ⇒ `201` bản **nháp** riêng (`batch_id` null, `replaces_notice_id`, `version`+1, chép dòng và hạn); sửa bằng `PATCH /fee-notices/{id}` và `POST …/lines`. Chuỗi `submit` → `review` → `approve` (→ `approve-bqt`) chạy trên `approval_request` (`subject_type=fee_notice`); trạng thái thêm `approved` (đã duyệt, chưa phát hành). Người lập/người trình không kiểm và không duyệt khi tách quyền bật (409/403 `SEPARATION_OF_DUTIES`); `reject {reason}` trả về nháp. `POST /fee-notices/{id}/issue` (bắt buộc `Idempotency-Key`) ⇒ `200`, **một giao dịch**: khóa kỳ (shared) → khóa căn → kiểm lại bản cũ còn `issued`, kỳ chưa đóng, không có `allocation` còn hiệu lực, không có `adjustment` chờ/đã duyệt ⇒ đảo mọi dòng còn hiệu lực của khoản phải thu cũ (`charge`, hai chân `credit_apply`: Dư có đã bù quay lại) ⇒ bản cũ `replaced` ⇒ khoản phải thu mới, bù Dư có, thông báo cư dân. Mã lỗi 409: `NOTICE_NOT_ISSUED`, `NOTICE_COLLECTED` (đã có thu: dùng điều chỉnh §9.4), `NOTICE_HAS_ADJUSTMENT`, `PERIOD_CLOSED`, `REPLACEMENT_EXISTS`, `NOTICE_NOT_APPROVED`, `NOTICE_IN_BATCH` (thông báo thuộc lô duyệt theo lô). DB: một bản `issued` và tối đa một bản mở (`draft…approved`) mỗi (căn, kỳ). `POST /fee-notices/{id}/cancel {reason}` (PROPOSAL, review S82-01; `fee_notice.draft` hoặc `fee_notice.approve`) hủy bản thay thế chưa phát hành, bản cũ giữ nguyên; 409 `NOTICE_NOT_CANCELLABLE`. `submit`/`approve` kiểm lại sớm `NOTICE_COLLECTED`/`NOTICE_HAS_ADJUSTMENT`. Dòng chép giữ `source_correction_id` trong `basis` (cột để trống vì khóa một-dòng-mỗi-đính-chính vẫn ở dòng cũ).

### 9.7. Điều khiển AI (ADR-P15, D-050)

- `GET /ai/status` ⇒ `{"kill_switch":false,"local_ai":true,"external_llm":"L0","features":{"a1":true,"a2":true,"a3":true,"ocr":false}}`.
- `POST /ai/control/killswitch` `{"reason":"…"}` (QT, BQL) ⇒ ghi `ai_control_event` + audit; phản hồi trạng thái mới.
- `DELETE /ai/control/killswitch` `{"reason":"…"}` (chỉ QT) — lý do bắt buộc (`DELETE` có thân; thay thế `POST …/killswitch/release` nếu proxy cắt thân: API-06).
- `PUT /ai/control/flags/{key}` `{"value":"…","reason":"…"}` (chỉ QT). Giá trị `external_llm` ≠ `L0` bị từ chối 422 `NOT_APPROVED` cho đến khi có phê duyệt riêng (Payload Approval Policy, nhà cung cấp, ngân sách — **chưa duyệt**).

## 10. Lựa chọn kỹ thuật (PROPOSAL, chốt ở Gate 3)

### 10.1. Thư viện kiểm tra đầu vào và cách sinh/mô tả OpenAPI

Ràng buộc (options §11.2): kiểm tra mọi đầu vào ở biên; lỗi không lộ nội bộ; mô tả được bằng OpenAPI; chia sẻ kiểu với frontend nếu có thể; chi phí học thấp cho 2 người.

| Tiêu chí | Decorator (`class-validator` + `class-transformer`) + `@nestjs/swagger` | Schema-first Zod (hoặc tương đương) + sinh OpenAPI từ schema |
|---|---|---|
| Hợp với NestJS | tài liệu NestJS hướng dẫn mặc định (SOURCE CLAIM, chưa kiểm phiên bản hiện hành) | cần lớp tích hợp (pipe/gói bên thứ ba): mức hoạt động UNKNOWN |
| Chia sẻ kiểu với React/TS | khó (lớp + decorator gắn backend) | dễ (schema/kiểu dùng chung trong monorepo) |
| Sinh OpenAPI | `@nestjs/swagger` chính thức (SOURCE CLAIM) | cần công cụ chuyển đổi (UNKNOWN chất lượng, chưa kiểm) |
| Rủi ro | thấp, nhiều ví dụ | trung bình: phụ thuộc gói ngoài, hai nguồn sự thật nếu hợp đồng viết tay |
| Công cho 2 người | thấp | thấp–trung bình |

**Khuyến nghị (PROPOSAL, bằng chứng mỏng, chưa chạy PoC):** bắt đầu bằng **phương án chính thức (class-validator + `@nestjs/swagger`)** vì rủi ro thấp; xem xét Zod chỉ nếu PoC cho thấy chia sẻ kiểu với frontend đáng giá. Cổng chấp nhận: PoC với 3 endpoint (ghi thu, quét QR, đặt tiện ích) sinh OpenAPI + kiểm lỗi kiểm tra đầu vào trả 400 đúng định dạng §3 (D-160). Tên gói/phiên bản **chưa kiểm** (UNKNOWN); không chốt ở đây.

### 10.2. Khác

- **Hợp đồng làm nguồn:** PROPOSAL dùng OpenAPI **sinh từ mã/schema** (một nguồn sự thật) thay vì viết tay song song; tài liệu này là thiết kế, OpenAPI là sản phẩm implement.
- **Cursor vs offset:** cursor vì số dòng sổ cái/nhật ký lớn và bảng chỉ-thêm.
- **Không dùng GraphQL/WebSocket/SSE** ở MVP (không có yêu cầu real-time trong SRS); thông báo qua poll `GET /me/notifications`.

## 11. Truy vết

- **FR → endpoint:** cột FR ở §8 phủ **146/146 FR** (rev.1), trừ FR-AUTH-04 (lập ≠ duyệt) và FR-AUTH-05 (BQT không sửa vận hành), là **quy tắc Policy áp lên nhiều endpoint** (cột Quyền và §7), không có endpoint riêng. (Kiểm bằng script khi soạn.)
- **NFR:** NFR-01 `/auth/*`; NFR-02 cột Quyền; NFR-03 §2–§3, §10; NFR-04 `/files`, che PII; NFR-05 §5, §8 ghi chú; NFR-06 §2; NFR-13 `/gate/backfill`, `/incidents/{id}/log`.
- **SC:** SC-109 (ma trận → mọi endpoint), SC-203/407/422 (§9.1–9.3), SC-411 (không endpoint sửa nhật ký).
- **Action ↔ endpoint:** mọi action trong security §5.2 xuất hiện ở ít nhất một endpoint, trừ `profile.approve` (SRS không nói đối tượng duyệt: SEC-08/API-02).

## 12. Open Questions (kèm mặc định)

| ID | Câu hỏi | Mặc định đang dùng |
|---|---|---|
| API-01 | SRS §3 không có hàng quyền cho **sự cố khẩn, danh mục thiết bị, nhà thầu, cổng/đồng hồ**; ánh xạ vào action nào? | Dùng action gần nhất (`ticket.*`, `maintenance_plan.write`, `config.system`); đề nghị bổ sung hàng ở SRS qua change request |
| API-02 | `profile.approve` (ô D hàng 1) duyệt cái gì? | Chưa có endpoint; chờ xác nhận (SEC-08) |
| API-03 | Báo cáo xuất tệp: định dạng (CSV/XLSX/PDF — SR-07)? | CSV mở được bằng Excel; PDF biên nhận chốt khi implement |
| API-04 | Thời hạn lưu `Idempotency-Key` | (24 giờ) cấu hình |
| API-05 | Cần cột `row_version` cho `ETag/If-Match`; chưa có trong DBML | Thêm ở bước implement nếu giữ cơ chế này; không ảnh hưởng bất biến DB |
| API-06 | `DELETE` có thân (Kill Switch release) | Giữ, hoặc đổi sang `POST …/release` nếu proxy/Client không hỗ trợ |
| API-08 | `contractor_record.write` và `meter_replacement.approve` chưa có trong SRS §3: có cho Hành chính/CSKH nhập biên bản nhà thầu? | **ĐÃ CHỌN (USER DECISION 19/10/2026, D-060): chỉ Trưởng/phó BQL** (theo chữ FR-TKT-03/FR-MNT-09/FR-MTR-03). Vẫn cần thêm hàng vào SRS §3 qua change request (chưa làm; SRS chưa đổi) |
| API-07 | OCR (Đợt 4) và A2/A1 qua LLM ngoài | Chỉ cục bộ; LLM ngoài chưa duyệt |
| API-09 | Giữ `POST /payments/{id}/refund` song song endpoint mới? | Không: thay bằng `POST /units/{id}/refund-requests` (hoàn trừ vào Dư có của căn) |

## 13. Điểm mở rộng và mục chưa duyệt

MFA/TOTP (không có endpoint; thêm `POST /auth/mfa/*` khi được duyệt), Web Push (không có `/push/subscriptions`), LLM ngoài/Payload Approval Policy/ngân sách (chỉ cờ `external_llm=L0`), khóa QR theo số lần sai (không có), RPO/RTO (không), webhook/Redis/MQTT (không). Không thêm endpoint cho các mục này.

## 14. Checkpoint

- *Đã xong:* quy ước chung (lỗi, phân trang, idempotency, đồng thời), danh mục 198 endpoint kèm action/Idem/FR (rev.1; phủ 146 FR trừ hai quy tắc Policy), hợp đồng chi tiết 7 endpoint rủi ro, lựa chọn kỹ thuật (PROPOSAL, UNKNOWN nêu rõ), Open Questions API-01…07.
- *Quyết định:* không có APPROVED mới.
- *Sau review Codex #3:* sửa API-RV-01…04 (action đúng mục đích, quét QR hai bước, quyền đọc cho người lập/duyệt, ngữ cảnh căn); chờ Codex re-check.
- *Chưa làm:* OpenAPI máy đọc được; PoC thư viện kiểm tra đầu vào; lược đồ thân đầy đủ từng endpoint (sinh ở implement); Codex review #3.
- *Bước tiếp:* chờ Codex re-check #1/#2 và review #3; sau đó sequence-detailed (#4) khi người dùng cho tiếp.
- *rev.1 (19/10/2026):* áp dụng CR-001 (D-061…D-077): 191 endpoint; cấu hình qua đề nghị–duyệt; lô thông báo phí; bản thay thế là dự thảo đi luồng duyệt (sửa AF-003); khóa chỉ số/đóng sổ; đính chính chỉ số; sự cố theo action `incident.*`; liên kết người nộp và lịch sử của chính mình; danh mục thiết bị/đồng hồ/cổng qua đề nghị–duyệt. Không phải Gate 3.
- *rev.2 (30/10/2026):* REV1-05 thêm đường đọc cho payer-link, đính chính chỉ số, đề nghị đồng hồ/thiết bị/cổng; bộ bậc nước dự thảo trong `POST /config/change-requests`; duyệt đính chính dưới khóa chung theo căn (REV1-03). Tổng 198 endpoint.
- *rev.4 (30/10/2026, D-081):* 200 endpoint (+`refund-requests`, `GET /me/alerts`, `POST /me/alerts/{id}/read`, −`POST /payments/{id}/refund`); mã lỗi `CREDIT_ALREADY_APPLIED`, `REFUND_EXCEEDS_CREDIT`; không thêm action.
