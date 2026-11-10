# Slice 15 — `S14`: QR ra vào và chốt bảo vệ (module QR)

**Trạng thái:** DRAFT 10/11/2026, Claude tự viết theo D-118 (không cần người dùng duyệt). Mẫu: `slice-07-s06.md`.
**D-129 (10/11/2026):** người dùng chọn đẩy nhanh, **S14 chạy sớm, song song với S08/S13**, không chờ nghiệm thu đợt 1 (D-079 bị nới cho
S14-1/S14-2). Điều kiện: tính năng QR **tắt được** để DEMO đợt 1 vẫn chạy "không QR"; S14-3/S14-4 chờ kết quả PoC-6 trên thiết bị thật.
**Căn cứ:** plan §6 `S14`, §7 `T08-S14-1…4`; FR-QR-04…12; BR-741…749; api §8.9, §9.2; UF-R5, UF-R6, UF-H5, UF-G1…G5; DBML nhóm `access`;
data-model §4.1 (chuỗi thu hồi), §6A; AF-025 (đếm), AF-026 (cổng từ seed).

## 1. Chia PR (4 PR; phiên này làm S14-1, S14-2)
| PR | Task | Nội dung |
|---|---|---|
| 1 | S14-1 | Migration `gate`, `access_pass`, `gate_scan_log` (+enum); QR khách/shipper (hạn, lượt, cổng), giới hạn/căn (AF-025), thu hồi, hiển thị QR một lần, handler `ResidencyEnded`, cờ `qr.enabled` |
| 2 | S14-2 | `move_request` + FK `access_pass.move_request_id`; yêu cầu chuyển đồ/thi công → BQL/Hành chính duyệt → QR theo ngày/ca/cổng; handler hủy yêu cầu chờ |
| 3 | S14-3 | **Chưa làm** (chờ PoC-6): chốt bảo vệ quét hai bước, giảm lượt nguyên tử, chiều ra, nhật ký; test song song; thành phần quét FE dùng chung. opus review |
| 4 | S14-4 | **Chưa làm**: nhập bù tại chốt, báo cáo lượt QR, mục hạn chế FR-QR-12, DEMO-04 |

## 2. Thiết kế S14-1
- Module `apps/api/src/modules/qr` (L3, qua `index.ts`; dùng `auth`, `res` (UnitAreaReader), `cfg` (ConfigReader)). `ResidencyReader` (auth) cho quan hệ cư trú.
- Mã QR = 16 byte ngẫu nhiên, base64url 22 ký tự (128 bit, BR-741); DB chỉ có SHA-256 (`token_hash`). Mã trả **một lần** ở `POST /access-passes`
  (`token`), không có API lấy lại; audit không chứa mã hay tên khách. Replay cùng `Idempotency-Key` trả lại đúng phản hồi (có mã) để cư dân không mất QR khi lỗi mạng
  (đánh đổi: mã nằm trong bảng idempotency tới hết TTL, hạn QR ngắn; ghi vào PR).
- Giới hạn QR hiệu lực/căn (AF-025): đếm `status='active' AND valid_until > Clock.now() AND remaining_uses > 0` dưới khóa advisory theo căn
  (`qr.unit:<id>`); handler `ResidencyEnded` dùng cùng khóa. Trạng thái trả ra (`exhausted`/`expired`) được suy từ `Clock`, DB chỉ ghi `active`/`revoked`.
- Cấu hình (khóa `config_value`, mất khóa ⇒ dùng giá trị giữ chỗ SRS): `qr.enabled` (mặc định bật), `qr.max_active_per_unit` (5), `qr.default_valid_hours` (24),
  `qr.max_valid_hours` (168, ASSUMPTION), `qr.default_uses` (2; seed đặt 1), `qr.max_uses` (10, ASSUMPTION). Shipper luôn 1 lượt (BR-744).
- Cờ tắt (`qr.enabled=false`): tạo QR bị 409 `QR_DISABLED`; `GET /access-passes` trả `enabled:false` để FE ẩn mục QR; thu hồi vẫn cho phép.
- Thu hồi: người tạo (`revoke_own`, mọi quan hệ của cùng người) hoặc BQL (`revoke`, bắt buộc `reason` ⇒ 422 `REASON_REQUIRED`); compare-and-set, gọi lại không đổi;
  người không phải người tạo và không phải nhân sự nhận 404 (không lộ tồn tại).
- Giới hạn tốc độ (L0B-3): các thao tác ghi đi qua lớp `write` mặc định; lớp `qr_scan` (30/phút) dành cho `POST /gate/scans/check` ở S14-3.
- FE (`apps/web/src/features/qr`): danh sách QR của căn, tạo QR, hiển thị QR một lần, thu hồi. Bộ sinh ảnh QR viết tay (không thêm gói, byte mode, ECC M) có test giải mã.

## 3. Thiết kế S14-2 (tóm tắt)
`move_request` (DBML): cư dân gửi (`move_request.create`, căn của mình) ⇒ `pending`; Hành chính/BQL duyệt (`move_request.approve`, theo tòa) ⇒ cùng giao dịch cấp
`access_pass` kind `move|construction`, hạn = ngày kế hoạch (ca nếu có), gate từ yêu cầu; từ chối/hủy không có QR. Bảo vệ đọc danh sách đã duyệt hôm nay (`move_request.read`).
`ResidencyEnded` hủy yêu cầu `pending` (pass đã sinh do handler S14-1 thu hồi).

## 4. Chuẩn bị S14-3 (chưa làm; chờ PoC-6)
- API (api §9.2): `POST /gate/scans/check` (không tác dụng phụ, chịu `qr_scan`), `POST /gate/scans` (`Idempotency-Key` bắt buộc; `admit`/`deny`), mỗi lần quét đúng một dòng
  `gate_scan_log`. Giảm lượt: `UPDATE access_pass SET remaining_uses = remaining_uses - 1 WHERE token_hash=? AND status='active' AND remaining_uses>0 AND valid_until>$now
  AND valid_from<=$now AND (gate_id IS NULL OR gate_id=?) RETURNING`, thời gian từ `Clock`; trước đó `ResidencyReader.isEffective(creator_residency_id)` (khoảng hở 00:00).
  Tra mã bằng `hashToken` (đã có ở `qr.common.ts`); không thấy ⇒ `denied_unknown` + `presented_hash`. Bảng `gate_scan_log` đã có trong migration S14-1.
- FE chốt (UF-G1…G3): chọn cổng, quét camera (`BarcodeDetector`, nhánh `zxing-wasm` chỉ khi PoC-6 cho thấy iPhone thiếu), nhập mã tay luôn có, kết quả bước 1 → từ chối có lý do → kết quả cuối;
  thao tác chưa phân giải theo ui-flows §3 rule 9. Mức rủi ro cao (song song N luồng, chiều ra khi hết lượt) ⇒ opus review.
- Retention log 12 tháng qua `sa_retention` (L0B-e): cần cấp DELETE giới hạn cho `gate_scan_log` ở PR cùng job; hiện chỉ có SELECT/INSERT cho `sa_app`.

## 5. Test bắt buộc (S14-1)
Tạo QR đúng hạn/lượt/cổng; shipper một lượt; mã chỉ ở phản hồi tạo, DB chỉ có SHA-256; giới hạn 5 QR/căn (QR hết hạn/hết lượt/thu hồi không tính; tạo song song không vượt giới hạn);
thu hồi (người tạo, BQL có lý do, thiếu lý do 422, ngoài tòa 404, lặp lại không đổi); `ResidencyEnded` thu hồi pass (idempotent); cờ `qr.enabled=false` ⇒ 409 nhưng vẫn thu hồi được;
thiếu `Idempotency-Key` ⇒ 400; replay trả lại cùng QR.

## 6. Lệnh kiểm
`npm run db:migrate && npm run db:types && npm run openapi && npm run api:client`, rồi `typecheck lint format:check build test test:authz deps:check` và `scripts/check.ps1`.
Rebase `origin/main`, đổi timestamp migration sau migration mới nhất.

## 7. Câu hỏi mở
- Q1 (mặc định, không chặn): giá trị tối đa hạn/lượt (`qr.max_valid_hours` 168, `qr.max_uses` 10) là ASSUMPTION của Claude; SRS chỉ cho mặc định.
- Q2 (cần CR nhỏ nếu muốn): cư dân chọn cổng khi tạo QR cần danh sách cổng, nhưng api §8.9 `GET /gates` chỉ cho bảo vệ/BQL. Mặc định S14-1: `gate_id` tùy chọn, UI chọn "mọi cổng của tòa".
  Muốn chọn cổng ⇒ thêm `access_pass.create` vào quyền đọc `GET /gates` (đổi permission-matrix, ASK).
- Q3: `GET /access-passes` của bảo vệ (`access_pass.read_at_gate`) thuộc S14-3 (cần cổng/ca); S14-1 trả 403 cho bảo vệ.
- Q4: ảnh QR sinh bằng bộ mã hóa viết tay vì không được thêm gói; nếu PoC-6 cần zxing-wasm thì cân nhắc gói sinh QR khi xin duyệt gói đó.
