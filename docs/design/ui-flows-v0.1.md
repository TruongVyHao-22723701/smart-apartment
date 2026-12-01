# Luồng màn hình — v0.1 (TASK-007 #5)

**Trạng thái:** DRAFT (chưa Gate 3) · **Ngày:** 30/10/2026
**Phụ thuộc:** [api-contract-v0.1](api-contract-v0.1.md) (§2 ngữ cảnh căn, §3 lỗi, §7 phân quyền, §8 danh mục, §9 hợp đồng rủi ro cao) · [security-design-v0.1](security-design-v0.1.md) (§2 chủ thể, §3 Policy, §5.2 action theo vai trò, §7 QR) · [data-model-v0.1](data-model-v0.1.md) §10 (nhập bù) · [SRS](../requirements/srs-v0.1.md) · [sequence-detailed-v0.1](sequence-detailed-v0.1.md) (nhánh `claude/design-sequence`, chưa vào `main`; chỉ tham khảo trạng thái lỗi).
**Nhãn:** FACT · SOURCE CLAIM · ASSUMPTION · PROPOSAL · APPROVED. Toàn bộ tài liệu là **PROPOSAL** ở mức thiết kế (wireframe văn bản, không mockup đồ họa, không mã). Không thêm yêu cầu ngoài SRS; chỗ lệch hoặc thiếu hợp đồng API ghi ở §11 (Open Questions).

---

## 1. Nguyên tắc và giả định UX

| # | Nguyên tắc | Căn cứ |
|---|---|---|
| U1 | Giao diện chỉ là **tiện lợi**; quyền quyết định ở Policy phía máy chủ. Menu và nút ẩn theo vai trò để giảm nhầm lẫn, **không** thay cho kiểm quyền; mọi 403/404 vẫn phải hiển thị đúng (§5). | API A1, NFR-02 |
| U2 | Mỗi màn hình ghi nhận hành động nào cũng đi qua một endpoint trong api-contract §8; màn hình không có endpoint tương ứng thì **không vẽ** (ghi Open Questions). | API A2 |
| U3 | Không có nút sửa/xóa giao dịch, nhật ký, thông báo phí đã phát hành; sai thì đi đường **đề nghị đảo/điều chỉnh**. | FR-PAY-05, FR-AUD-01, SC-107, SC-423 |
| U4 | Ghi tiền, quét QR, đặt tiện ích là thao tác **đồng bộ**: nút bị khóa khi đang gửi, hiển thị kết quả chỉ sau khi máy chủ trả lời (đã commit). Mỗi lần mở biểu mẫu sinh **một** `Idempotency-Key`; gửi lại do lỗi mạng dùng lại đúng key đó; biểu mẫu mới hoặc xác nhận trùng nghiệp vụ dùng key mới. | API §5, NFR-05 |
| U5 | AI chỉ tư vấn; mọi màn hình có AI phải chạy được khi AI tắt (Kill Switch/lỗi) và ca khẩn **không đi qua AI**. | FR-AI-02, FR-EMG-01, SC-111 |
| U6 | Không có bản đồng bộ ngoại tuyến tự động; mất mạng thì **nhập bù thủ công** có đánh dấu (§8). | NFR-13 |
| U7 | Không đưa PII vào URL/query, không lưu PII ở `localStorage`/IndexedDB/cache của service worker. | NFR-04, D-022 (tinh thần), API §2 |

**Phong cách UX/UI — ASSUMPTION (dùng mặc định, người dùng sửa được):**

| Hạng mục | Mặc định |
|---|---|
| Ngôn ngữ | tiếng Việt có dấu, một ngôn ngữ (NFR-06); ngày `dd/mm/yyyy`, giờ 24h múi giờ Việt Nam; tiền `1.250.000 ₫` (số nguyên đồng) |
| Thiết bị chủ đạo | **mobile-first** (≥ 360 px): Cư dân, Bảo vệ, Kỹ thuật. **desktop-first** (≥ 1280 px, vẫn dùng được trên máy tính bảng): Trưởng/phó BQL, Kế toán/Thủ quỹ, Hành chính/CSKH, Quản trị HT, BQT |
| Cỡ chữ | tối thiểu 16 px; Bảo vệ và Kỹ thuật 18 px; tiêu đề 22–28 px |
| Vùng chạm | tối thiểu 48 × 48 px trên mobile; nút chính chiếm cả chiều ngang ở màn hình bảo vệ |
| Tương phản | chữ/nền ≥ 4.5:1, nút chính và trạng thái cho/từ chối ≥ 7:1; không chỉ dùng màu để phân biệt Cho vào/Từ chối (luôn kèm chữ và biểu tượng) |
| Bố cục | một cột trên mobile; thanh tab dưới (Cư dân) hoặc menu ngăn kéo (nhân viên); desktop: thanh bên trái + bảng dữ liệu; mỗi màn hình có một hành động chính |
| Trạng thái | mọi danh sách có 4 trạng thái: đang tải (khung chờ), rỗng (câu giải thích + hành động gợi ý), lỗi (mã lỗi §5), có dữ liệu |
| Hiệu năng cảm nhận | thao tác thường ≤ 2 s (NFR-08, số giữ chỗ): quá 1 s hiện khung chờ, quá 8 s hiện "Đang xử lý lâu hơn bình thường" |
| Danh sách | cursor, nút "Tải thêm" (API §4); Cư dân không thấy tổng số bản ghi |

---

## 2. Bản đồ vai trò → khu vực màn hình

Vai trò theo security §2/§5.2: RES Cư dân · HC Hành chính/CSKH · BQL Trưởng/phó BQL · KT Kế toán · TQ Thủ quỹ · KY Kỹ thuật · BV Bảo vệ · QT Quản trị HT · BQT. Mã màn hình: `RS` Cư dân, `HC`, `BL` BQL, `BT` BQT, `KE` Kế toán/Thủ quỹ, `KY` Kỹ thuật, `GD` Bảo vệ (guard), `XS` luồng chung (sự cố), `QT`.

| Vai trò | Thiết bị chủ đạo | Khu vực (shell) | Ghi chú theo ma trận quyền |
|---|---|---|---|
| RES | mobile | thanh tab: Trang chủ · Phí & nợ · Phản ánh · QR & tiện ích · Thêm | chỉ dữ liệu của **căn đang chọn** (quan hệ hiệu lực); khi hết mọi quan hệ chỉ còn `RS-23` (chỉ đọc); còn căn khác thì dùng bình thường và vào `RS-23` từ Thêm → Lịch sử |
| HC | desktop | hồ sơ căn/cư dân, xe/thẻ, ticket, thông báo, duyệt chuyển đồ/tiện ích, tài liệu FAQ | không duyệt tài chính; `residency.end` có, `residency.approve` không |
| BQL | desktop | hộp việc chờ duyệt, duyệt tài chính/cấu hình/danh mục, sự cố, báo cáo, nhật ký | duyệt bước 1; kích hoạt Kill Switch (không hủy được) |
| BQT | desktop/máy tính bảng | bảng tổng hợp, việc chờ bước duyệt BQT (chỉ khi bật) | **không PII chi tiết, không ghi dữ liệu vận hành** (FR-AUTH-05) |
| KT / TQ | desktop | kỳ phí, thông báo phí dự thảo, ghi thu, công nợ, điều chỉnh | TQ và KT cùng ghi thu/lập phí; KT thêm kiểm lô (`fee_notice.review`) và `config.fee.write` |
| KY | mobile | việc của tôi, quét QR thiết bị, chỉ số nước, cờ bất thường, thiết bị | quét QR thiết bị chỉ khi được giao đúng thiết bị, đúng ca |
| BV | mobile | chốt (cổng), quét QR, nhập bù, tra cứu xe, nhật ký chốt | tra cứu xe **chỉ đọc, trường tối thiểu, không công nợ** |
| QT | desktop | tài khoản/vai trò, cấu hình hệ thống, loại phí, tiện ích, trạng thái AI | không tự có quyền nghiệp vụ tài chính/vận hành |

Đăng nhập chung một màn hình; sau đăng nhập `GET /auth/me` trả vai trò và căn hiệu lực, client chọn shell. Tài khoản nhiều vai trò (nhân viên cũng là cư dân) thấy bộ chọn "Vào với tư cách…" (tab Cư dân gắn căn riêng, FR-AUTH-01). Mặc định mở shell của vai trò đứng đầu theo thứ tự bảng này (nhân viên kiêm cư dân vào Cư dân trước); người dùng đổi bằng bộ chọn. Chọn tòa/căn cụ thể làm ở lát RES (S01). Lọc shell chỉ là tiện lợi UI (U1), quyền vẫn do máy chủ kiểm (D-100, CR-003 A11).

---

## 3. Quy ước màn hình dùng chung

1. **Chọn căn (Cư dân):** thanh trên cùng hiển thị `Căn A-1204 ▾`. Tài khoản một căn: cố định; nhiều căn: bộ chọn từ `GET /auth/me`. Mọi lệnh ghi và đọc theo căn gửi `unit_id` tường minh; **không** mặc định "căn đầu tiên" (api §2). Nhiều quan hệ hiệu lực cùng căn (`RESIDENCY_AMBIGUOUS`): hộp thoại "Bạn đang có hai quan hệ cư trú với căn này, chọn một" rồi gửi lại với `residency_id`.
2. **Chip nhãn trạng thái** thống nhất: Dự thảo · Chờ duyệt · Đã duyệt · Đã phát hành · Đã thay thế · Từ chối · Đã đảo. Người dùng thấy rõ ai lập, ai duyệt (tách lập/duyệt, FR-AUTH-04).
3. **Hành động cần lý do** (từ chối, đảo, hủy QR của người khác, hạ mức sự cố…) dùng một hộp thoại có ô lý do bắt buộc; thiếu lý do báo `REASON_REQUIRED` ngay trên ô, không đóng hộp thoại.
4. **Tệp/ảnh:** chọn ảnh từ camera hoặc thư viện, xem trước, giới hạn loại/kích thước theo `POST /files` (422 nếu sai); ảnh xem lại qua `GET /files/{id}` (kiểm quyền theo đối tượng).
5. **Che PII theo vai trò:** hiển thị phần che (`***1234`) theo bảng PII; BQT và Bảo vệ chỉ thấy trường tối thiểu (FR-AUTH-06, SC-413). Xuất báo cáo không có cột PII thừa (FR-AUD-05).
6. **Nhãn "không phải hóa đơn thuế/biên nhận"** trên mọi chi tiết thông báo phí (FR-FEE-11).
7. **Việc nền (202):** màn hình tiến độ gọi `GET /jobs/{id}` (poll 3 s, tối đa 5 phút rồi báo "Vẫn đang chạy, quay lại sau"); không chặn thao tác ghi thu/QR vì các thao tác này không đi qua hàng đợi.
8. **Hết phiên và đăng nhập lại (UI-RV-02):** 401 `UNAUTHENTICATED` mở hộp thoại đăng nhập lại **trên cùng màn hình**. Dữ liệu biểu mẫu và thao tác đang chờ (mục 9) chỉ nằm trong bộ nhớ trang và **gắn với người gọi ban đầu**: id người dùng, `unit_id`/quan hệ, endpoint, nội dung, `Idempotency-Key`. Hộp thoại điền sẵn và khóa tên đăng nhập của người ban đầu; nút "Đăng nhập bằng tài khoản khác" **xóa trước** mọi nháp và thao tác chờ khỏi giao diện và bộ nhớ rồi mới hiện giao diện của người mới. Sau khi đăng nhập, client gọi `GET /auth/me` rồi so sánh:
   - *khác id người dùng* (kể cả khi người dùng cố tình nhập tài khoản khác ở ô tên): xóa nháp và thao tác chờ của người cũ trước khi hiển thị bất cứ màn hình nào của người mới; **không** tự gửi lại; thông báo "Phiên mới thuộc tài khoản khác, dữ liệu chưa gửi đã bị xóa";
   - *cùng người nhưng căn/quan hệ không còn hiệu lực hoặc vai trò đổi* (`unit_id` không còn trong danh sách căn của `/auth/me`): bỏ thao tác chờ, giữ lại phần mô tả đọc được để người dùng nhập lại, không gửi;
   - *cùng người, ngữ cảnh còn hợp lệ*: khôi phục biểu mẫu để người dùng xem lại; việc gửi vẫn do người bấm, dùng đúng `Idempotency-Key` cũ; máy chủ vẫn kiểm quyền lại.
   Ca kiểm: kế toán A hết phiên → B đăng nhập ở hộp thoại → không thấy và không gửi được ghi thu của A; A đăng nhập lại sau khi căn bị gỡ → thao tác chờ bị bỏ.
9. **Thao tác chưa phân giải — trạng thái CHƯA RÕ (UI-RV-01):** mỗi lệnh ghi (quét QR, ghi thu, ghi diễn biến…) là một *thao tác* giữ trong RAM. Kết quả được phân loại:
   - *Đã ghi:* phản hồi 2xx (kể cả phản hồi được phát lại từ cùng key).
   - *Chắc chắn không ghi:* phản hồi 400/401/403/404/405/409/412/422/429 của ứng dụng (api §3, lỗi trước khi commit).
   - **CHƯA RÕ:** timeout, mất kết nối, không đọc được phản hồi và **mọi 5xx** (kể cả 502/503/504 từ proxy, có thể đã commit). Giao diện **không** gọi là "chưa ghi nhận" và không suy ra từ số lần thử.
   Cách phân giải, theo thứ tự: (a) khi có mạng, "Thử lại" với **cùng** `Idempotency-Key` và cùng nội dung (api §5: trả phản hồi cũ, không ghi lần hai) cho tới khi có phản hồi xác định; (b) nếu thao tác đã mất khỏi RAM (đóng tab, tải lại, hỏng máy): **đối soát bằng đọc** — bảo vệ xem nhật ký chốt (`GET /gate/scan-logs`), sự cố xem diễn biến, kế toán xem `GET /payments`; (c) chỉ khi đối soát thấy chưa có bản ghi tương ứng mới được **nhập bù** (§8). Số "thao tác chưa phân giải" đếm theo thao tác logic (nhiều lần thử một thao tác = 1). Không đồng bộ ngầm, không lưu PII xuống đĩa.
   Ca kiểm: (1) máy chủ chưa nhận lệnh; (2) đã commit nhưng mất phản hồi; (3) proxy 5xx sau commit; (4) nhiều lần thử cùng key; (5) có mạng lại; (6) đóng tab mất thao tác. Ở (2)–(4) chỉ có **một** dòng log; ở (6) bảo vệ thấy dòng log trong nhật ký chốt và **không** nhập bù.

---

## 4. Luồng theo vai trò

Cột **Endpoint** dùng tên trong api-contract §8 (action trong ngoặc khi cần). Cột **FR/NFR** là yêu cầu SRS được thực thi; **SC** là tiêu chí thành công liên quan. Đợt triển khai (1–5) lấy theo SRS; AI (Đợt 3), OCR (Đợt 4), IoT (Đợt 5) chỉ hiện khi cờ AI/tính năng bật.

### 4.1. Cư dân (RES) — mobile-first

| Luồng | Màn hình | Endpoint | FR/NFR | SC |
|---|---|---|---|---|
| UF-R1 Đăng nhập, chọn căn, trang chủ | RS-01 Đăng nhập (+ đổi mật khẩu; `must_change_password` bật ⇒ vào thẳng màn hình đổi mật khẩu dùng chung mọi vai trò, không mở shell, chỉ có nút đăng xuất, CR-004) → RS-02 Chọn căn → RS-03 Trang chủ (thông báo chưa đọc, số còn nợ, QR sắp hết hạn, nút Báo khẩn, số điện thoại trực) | `POST /auth/login`, `GET /auth/me`, `POST /auth/password`, `POST /auth/logout`, `GET /me/notifications`, `GET /emergency-contact` | NFR-01, FR-AUTH-01, FR-AUTH-03, FR-RES-06, FR-EMG-04 | SC-109 |
| UF-R2 Xem phí, công nợ, Dư có | RS-04 Danh sách thông báo phí → RS-05 Chi tiết (từng dòng, nhãn không phải hóa đơn, liên kết bản thay thế) → RS-06 Công nợ & Dư có | `GET /fee-notices`, `GET /fee-notices/{id}`, `GET /receivables`, `GET /units/{id}/credit` (`fee_notice.read_own`, `receivable.read_own`) | FR-FEE-11, FR-PAY-03, FR-PAY-16, FR-PAY-17, FR-RES-07, FR-AUTH-03 | SC-104, SC-109, SC-423 |
| UF-R3 Phản ánh | RS-07 Tạo phản ánh (mô tả, vị trí, ảnh, mức khẩn tự chọn) → RS-08 Danh sách → RS-09 Chi tiết (tiến độ, ảnh trước/sau, Xác nhận đạt / Mở lại trong hạn) | `POST /tickets`, `GET /tickets`, `GET /tickets/{id}`, `POST /tickets/{id}/confirm`, `POST /tickets/{id}/reopen`, `POST /files` | FR-TKT-01, FR-TKT-04, FR-TKT-06, FR-TKT-08 | SC-110 |
| UF-R4 Báo khẩn | RS-10 Báo khẩn (mô tả ngắn, vị trí; **số điện thoại trực nổi bật, nút gọi trước**) → xác nhận đã gửi | `POST /incident-reports` (`incident.report`), `GET /emergency-contact` | FR-EMG-01, FR-EMG-04, FR-AI-03 | SC-111 |
| UF-R5 QR khách/shipper | RS-11 Danh sách QR của căn → RS-12 Tạo QR (hạn, lượt, cổng) → RS-13 Hiển thị QR (một lần, §7.5) / Thu hồi | `GET /access-passes` (`access_pass.read_own`), `POST /access-passes`, `POST /access-passes/{id}/revoke` (`access_pass.revoke_own`) | FR-QR-04, FR-QR-06, FR-QR-12 | SC-202, SC-208 |
| UF-R6 Chuyển đồ/thi công | RS-14 Yêu cầu (ngày, ca, cổng, nội dung) → trạng thái Chờ BQL duyệt → nhận QR theo ngày/ca/cổng | `POST /move-requests`, `GET /move-requests` | FR-QR-05 | SC-205 |
| UF-R7 Tiện ích | RS-15 Danh mục → RS-16 Chọn ngày/slot (còn chỗ, còn quota) → RS-17 Xác nhận đặt (số khách) → RS-18 Lượt của tôi (Hủy/đổi trước giờ) | `GET /amenities`, `GET /amenities/{id}/availability`, `POST /amenity-bookings`, `POST /amenity-bookings/{id}/cancel`, `GET /amenity-bookings` | FR-AMN-01…07, FR-AMN-09 | SC-116, SC-407 |
| UF-R8 Xe/thẻ | RS-19 Danh sách xe/thẻ → RS-20 Đăng ký xe (loại, biển số; cảnh báo trùng biển) → trạng thái Chờ duyệt; yêu cầu thẻ | `GET /vehicles` (`vehicle.read_own`), `POST /vehicles`, `POST /cards` (`card.request`) | FR-RES-11, FR-RES-12, FR-RES-14 | SC-115 |
| UF-R9 Bảng tin & thông báo | RS-21 Bảng tin (lọc chưa đọc, hiệu lực/hết hạn, đính kèm) → chi tiết tự ghi "đã đọc" | `GET /announcements` (`announcement.read_own`), `POST /announcements/{id}/read`, `GET /me/notifications` | FR-NTF-03, FR-NTF-05, FR-NTF-07, FR-NTF-08 | SC-113 |
| UF-R10 Hỏi đáp FAQ (A2) | RS-22 Hỏi đáp: ô hỏi → câu trả lời **kèm trích dẫn** (tài liệu, mục, phiên bản) hoặc "Chưa có căn cứ, xin liên hệ BQL"; khi Kill Switch: thông báo tạm dừng + liên hệ BQL | `POST /ai/faq/ask` (`ai.faq.ask`) | FR-AI-07, FR-AI-08, FR-AI-09, FR-AI-11, FR-AI-02 | SC-303, SC-305 |
| UF-R11 Lịch sử của tôi | RS-23 Lịch sử sau khi hết quan hệ (chỉ đọc; số dư ảnh chụp tại `valid_to`) — là shell duy nhất khi không còn quan hệ hiệu lực nào; khi còn căn khác, vào từ Thêm → Lịch sử và chọn căn đã hết (chỉ bản ghi đúng phạm vi `history.read_own`, UI-17) | `GET /me/history` (`history.read_own`) | FR-RES-16, FR-RES-05 | SC-102 |

### 4.2. Hành chính/CSKH (HC) — desktop-first

| Luồng | Màn hình | Endpoint | FR/NFR | SC |
|---|---|---|---|---|
| UF-H1 Hồ sơ căn, cư dân, quan hệ cư trú | HC-01 Danh sách căn (lọc tòa/tầng) → HC-02 Hồ sơ căn (quan hệ hiệu lực + lịch sử + nhãn tạm trú) → HC-03 Tạo/sửa cá nhân → HC-04 Tạo quan hệ (Chờ duyệt) → HC-05 Kết thúc quan hệ (kể cả hồi tố, lý do) → HC-06 Rà soát danh sách định kỳ | `GET/POST/PATCH /units`, `/persons`, `GET/POST /residencies`, `POST /residencies/{id}/end`, `POST /residency-reviews`, `PATCH /residencies/{id}/tenancy-note` | FR-RES-01…10, FR-AUTH-06, FR-AUD-02 | SC-102 |
| UF-H2 Xe/thẻ | HC-07 Hàng chờ đăng ký xe → duyệt/ngừng; HC-08 Cấp/khóa/báo mất/cấp lại thẻ; số xe theo loại tại ngày chốt | `GET /vehicles`, `POST /vehicles/{id}/approve`, `POST /vehicles/{id}/end`, `POST /cards`, `PATCH /cards/{id}`, `GET /units/{id}/vehicle-counts` | FR-RES-11…14 | SC-115 |
| UF-H3 Tiếp nhận & phân loại ticket | HC-09 Hàng chờ ticket (cảnh báo quá hạn) → HC-10 Chi tiết: phân loại phạm vi xử lý, **gợi ý A1 (nhóm, ưu tiên, độ tin cậy)** + quyết định của người, gộp trùng, phân công/work order; HC-11 Nhập hộ cư dân | `GET /tickets`, `PATCH /tickets/{id}`, `POST /tickets/{id}/assign`, `POST /tickets/{id}/merge`, `POST /tickets` (`ticket.create_on_behalf`), `GET /tickets/{id}/ai-suggestions`, `POST /ai-suggestions/{id}/decision` | FR-TKT-01, FR-TKT-02, FR-TKT-03, FR-TKT-05, FR-TKT-08, FR-TKT-09, FR-AI-01, FR-AI-05, FR-AI-06 | SC-110, SC-301 |
| UF-H4 Thông báo | HC-12 Soạn (phạm vi dự án/tòa/tầng/căn, đính kèm, hiệu lực) → trình duyệt (khẩn không cần duyệt) → HC-13 Trạng thái gửi/nhận/đọc từng người, "đã dán giấy tại sảnh", thu hồi/đính chính | `POST /announcements`, `POST /announcements/{id}/publish`, `GET /announcements/{id}/deliveries`, `POST /announcements/{id}/paper-posted`, `POST /announcements/{id}/correct` | FR-NTF-01, FR-NTF-02, FR-NTF-04…08 | SC-113 |
| UF-H5 Duyệt chuyển đồ, đặt tiện ích tay | HC-14 Hàng chờ yêu cầu chuyển đồ/thi công (duyệt → cấp QR); HC-15 Đặt tiện ích chờ duyệt (chỉ tiện ích cấu hình duyệt tay) | `GET /move-requests`, `POST /move-requests/{id}/approve`, `GET /amenity-bookings`, `POST /amenity-bookings/{id}/approve` | FR-QR-05, FR-AMN-03 | SC-205 |
| UF-H6 Tài liệu FAQ | HC-16 Danh sách tài liệu (chủ nội dung, hiệu lực, trạng thái) → soạn phiên bản → chờ BQL duyệt | `GET/POST /kb/documents` (`kb.manage`) | FR-AI-10 | SC-303 |

### 4.3. Trưởng/phó BQL — desktop-first

| Luồng | Màn hình | Endpoint | FR/NFR | SC |
|---|---|---|---|---|
| UF-B1 Hộp việc chờ duyệt | BL-01 Hộp tổng hợp theo loại (quan hệ cư trú, xe, lô phí, điều chỉnh/hoàn, cấu hình, khóa/đính chính chỉ số, thay đồng hồ, danh mục thiết bị/đồng hồ/cổng, liên kết người nộp, kế hoạch bảo trì, thông báo, tài liệu FAQ, chuyển đồ) với số lượng; mỗi dòng mở màn hình duyệt tương ứng. Client gọi song song các `GET` đọc có giới hạn (Open Question UI-02) | các `GET …` có `*.read_pending`/`*.change_read` trong §8 | FR-AUTH-02, FR-AUTH-04 | SC-105, SC-109 |
| UF-B2 Duyệt và phát hành lô thông báo phí | BL-02 Danh sách lô kỳ × tòa → BL-03 Chi tiết lô (danh sách thông báo, căn `missing_reading`/thiếu diện tích, vòng `round`) → Duyệt / Trả về (lý do) → (BQT nếu bật) → Phát hành → BL-04 Tiến độ việc nền | `POST /fee-batches/{id}/approve`, `/reject`, `/issue` (202), `GET /jobs/{id}` | FR-FEE-07, FR-FEE-08, FR-FEE-09, FR-FEE-10, FR-PAY-12 | SC-105, SC-423, SC-431 |
| UF-B3 Duyệt điều chỉnh, đảo, chuyển căn, hoàn tiền | BL-05 Danh sách đề nghị → BL-06 Chi tiết (lý do, chứng cứ, bút toán dự kiến) → Duyệt/Từ chối; BL-07 Xác minh liên kết người nộp | `GET /adjustments`, `POST /adjustments/{id}/approve`, `/reject`, `GET /payer-links`, `POST /payer-links/{id}/verify` | FR-PAY-11…17, FR-RES-16, FR-AUTH-04 | SC-107, SC-108 |
| UF-B4 Chỉ số nước: khóa, đính chính, thay đồng hồ | BL-08 Khóa chỉ số kỳ (xem số căn thiếu chỉ số) · BL-09 Đính chính (điểm đọc gốc, giá trị mới, **tiền chênh dự kiến**) · BL-10 Thay/quay vòng đồng hồ | `POST /billing-periods/{id}/lock-readings/approve`, `GET /meter-reading-corrections`, `POST …/{id}/approve`, `GET /meter-replacements`, `POST …/{id}/approve` | FR-MTR-03, FR-MTR-07, FR-MTR-09, FR-FEE-09 | SC-103 |
| UF-B5 Đóng sổ tài chính kỳ | BL-11 Đối soát và checklist 4 điều kiện (nợ chưa thu **không chặn**) → Đóng sổ | `POST /billing-periods/{id}/close` | FR-PAY-14, FR-PAY-18 | SC-107 |
| UF-B6 Duyệt cấu hình | BL-12 Đề nghị đổi biểu phí/hạn/ngưỡng/bộ bậc nước (hiệu lực từ ngày, căn cứ; chặn hồi tố) → Duyệt | `GET /config/change-requests`, `POST /config/change-requests/{id}/approve` | FR-CFG-01, FR-CFG-02, FR-AUTH-04 | SC-117 |
| UF-B7 Duyệt cư trú | BL-13 Quan hệ cư trú chờ duyệt → Duyệt / Từ chối (lý do) | `POST /residencies/{id}/approve`, `/reject` | FR-RES-03 | SC-102 |
| UF-B8 Duyệt danh mục & kế hoạch | BL-14 Thiết bị/đồng hồ/cổng (đề nghị–duyệt), kế hoạch bảo trì (BQT nối tiếp nếu bật), nhập biên bản nhà thầu hộ, xác nhận kết quả work order, kiểm sơ bộ bàn giao ticket | `POST /asset-changes/{id}/approve`, `/meter-changes/{id}/approve`, `/gate-changes/{id}/approve`, `/maintenance-plans/{id}/approve`, `POST /tickets/{id}/contractor-records`, `/work-orders/{id}/confirm`, `/tickets/{id}/handover-check` | FR-MNT-01, FR-MNT-05, FR-MNT-06, FR-MNT-09, FR-TKT-03, FR-TKT-07, FR-MTR-05, FR-QR-07 | SC-112 |
| UF-B9 Tiện ích | BL-15 Đóng/mở tiện ích để bảo trì (xem trước số lượt tương lai sẽ hủy) ; danh sách đặt kèm cảnh báo nợ chỉ để BQL tham khảo | `POST /amenities/{id}/maintenance-close`, `GET /amenity-bookings` | FR-AMN-06, FR-AMN-08 | SC-116 |
| UF-B10 Báo cáo, nhật ký | BL-16 Báo cáo (aging, ticket, bảo trì, chỉ số bất thường, thất thoát) + Xuất tệp · BL-17 Nhật ký thao tác (chỉ đọc; bản đính chính bổ sung) | `GET /reports/{name}`, `POST /reports/{name}/export`, `GET /audit-logs`, `POST /audit-logs/{id}/corrections` | FR-AUD-01…05, FR-AUD-07, FR-PAY-10, FR-TKT-10, FR-MNT-07, FR-AI-14 | SC-114, SC-411 |
| UF-B13 Thu hồi QR khách/shipper trong tòa | BL-19 Danh sách QR của tòa mình → [Thu hồi ngay] (QR do người khác tạo); tòa khác không thấy (404); Hành chính/CSKH không có nút (D-099) | `GET /access-passes` (`access_pass.read`), `POST /access-passes/{id}/revoke` (`access_pass.revoke`) | FR-QR-06 | – |
| UF-B11 Kill Switch (kích hoạt) | BL-18 Trạng thái AI (Kill Switch, AI cục bộ, External LLM `L0`, tính năng) + nút **Kích hoạt** kèm lý do; **không có nút hủy** (chỉ QT) | `GET /ai/status`, `POST /ai/control/killswitch` | FR-AI-02, FR-AI-16 | SC-301 |
| UF-B12 Sự cố | xem UF-X | | | |

### 4.4. BQT — desktop/máy tính bảng, chỉ xem tổng hợp và bước duyệt BQT

| Luồng | Màn hình | Endpoint | FR/NFR | SC |
|---|---|---|---|---|
| UF-T1 Bảng tổng hợp | BT-01 Chỉ số tổng hợp: thông báo phí, ticket, sự cố, cờ bất thường, kết quả đóng sổ; **không có danh sách PII, không có nút ghi** | `GET /fee-notices` (`fee_summary.read`), `GET /tickets` (`ticket_summary.read`), `GET /incidents` (`incident_summary.read`), `GET /anomaly-flags` (`anomaly_summary.read`), `GET /audit-logs` (`audit_summary.read`), `GET /reports/{name}` (`report.read_summary`), `GET /billing-periods` | FR-AUTH-05, FR-AUD-04 | SC-109 |
| UF-T2 Bước duyệt BQT (chỉ khi cấu hình bật) | BT-02 Việc chờ bước 2: lô thông báo phí, điều chỉnh, thay đổi cấu hình, kế hoạch bảo trì → xem bản tóm tắt cho duyệt (`*.read_for_approval`) → Duyệt / Trả về. Khi cấu hình tắt: không có bước mới; bước đã tạo lúc bật vẫn hiện để quyết định | `POST /fee-batches/{id}/approve-bqt`, `POST /adjustments/{id}/approve`, `POST /config/change-requests/{id}/approve`, `POST /maintenance-plans/{id}/approve` | FR-FEE-07, FR-PAY-13, FR-CFG-02, FR-MNT-06, FR-AUTH-05 | SC-105 |

### 4.5. Kế toán / Thủ quỹ — desktop-first

| Luồng | Màn hình | Endpoint | FR/NFR | SC |
|---|---|---|---|---|
| UF-K1 Lập và trình thông báo phí | KE-01 Chọn kỳ × tòa → KE-02 Dự thảo hàng loạt (job; cảnh báo `missing_reading`, `AREA_MISSING`) → KE-03 Sửa dự thảo/thêm khoản thủ công (lý do) → Trình lô; KT kiểm lô (`fee_notice.review`) | `POST /fee-notices/draft-batch` (202), `PATCH /fee-notices/{id}`, `POST /fee-notices/{id}/lines`, `POST /fee-batches/{id}/submit`, `POST /fee-batches/{id}/review` | FR-FEE-01…07, FR-FEE-09, FR-FEE-10 | SC-104, SC-105 |
| UF-K2 Ghi thu | KE-04 Biểu mẫu ghi thu (căn, số tiền, hình thức, **số tham chiếu bắt buộc**, ngày nhận) → KE-05 Kết quả phân bổ (nợ cũ nhất trước, Dư có) + biên nhận → (nếu 409 trùng) hộp xác nhận trùng nghiệp vụ | `POST /payments`, `GET /payments/{id}/receipt` | FR-PAY-01, FR-PAY-02, FR-PAY-03, FR-PAY-05, FR-PAY-06, FR-PAY-08 | SC-106, SC-107, SC-422 |
| UF-K3 Chưa định danh, sao kê | KE-06 Hàng chờ giao dịch chưa định danh → Gán vào căn (chứng cứ) · KE-07 Nhập sao kê từ tệp, ghép dòng, xác nhận từng dòng | `GET /payments`, `POST /payments/{id}/assign`, `POST /statement-imports`, `POST /statement-lines/{id}/confirm` | FR-PAY-04, FR-PAY-07 | SC-106 |
| UF-K4 Công nợ và nhắc nợ | KE-08 Công nợ theo căn/tòa (aging), lịch sử nợ gắn căn qua các quan hệ, chạy nhắc nợ (job); **không có nút cắt dịch vụ** | `GET /receivables`, `GET /reports/debt-aging`, `GET /units/{id}/debt-history`, `POST /debt-reminders/run` | FR-PAY-09, FR-PAY-10, FR-RES-07 | SC-114 |
| UF-K5 Đề nghị đảo/điều chỉnh/hoàn | KE-09 Đề nghị (loại, đối tượng, số tiền, **lý do + chứng cứ bắt buộc**) → Chờ BQL duyệt; KE-10 Xác minh người nộp (đề nghị liên kết kèm chứng từ) | `POST /adjustments`, `POST /payments/{id}/refund`, `POST /fee-notices/{id}/replacement`, `POST /payments/{id}/payer-links` | FR-PAY-11, FR-PAY-12, FR-PAY-15, FR-PAY-17, FR-RES-16 | SC-107, SC-108 |
| UF-K6 Đối soát kỳ, cấu hình phí (KT) | KE-11 Lập báo cáo đối soát kỳ · KE-12 Đề nghị đổi cấu hình phí (không tự áp dụng, chờ duyệt) | `POST /billing-periods/{id}/reconciliation`, `POST /config/change-requests` | FR-PAY-18, FR-CFG-01, FR-CFG-02 | SC-117 |

Ghi chú: ghi chỉ số nước dùng chung màn hình `KY-05` (UF-Y3); KT/TQ thấy bản bố cục desktop (nhập hàng loạt theo đồng hồ), KY thấy bản mobile.

### 4.6. Kỹ thuật (KY) — mobile-first

| Luồng | Màn hình | Endpoint | FR/NFR | SC |
|---|---|---|---|---|
| UF-Y1 Việc của tôi | KY-01 Danh sách việc theo ca/hạn (ticket được giao + công việc bảo trì; quá hạn nổi bật) → KY-02 Chi tiết ticket: cập nhật tiến độ, chờ vật tư, ảnh trước/sau → KY-03 Work order + checklist (ảnh bắt buộc; mục lỗi sinh ticket liên kết) | `GET /tickets` (`ticket.read_assigned`), `POST /tickets/{id}/progress`, `GET /maintenance-tasks`, `GET /work-orders/{id}`, `POST /work-orders/{id}/checklist` | FR-TKT-04, FR-TKT-06, FR-MNT-03, FR-MNT-04, FR-MNT-07, FR-MNT-08 | SC-110, SC-112 |
| UF-Y2 Quét QR thiết bị | KY-04 Quét → kết quả: mở đúng checklist, hoặc từ chối (sai người/thiết bị/ca) → "QR hỏng" nhập mã tay + ảnh, chờ BQL xác nhận | `POST /asset-scans`, `POST /asset-scans/manual` | FR-QR-01, FR-QR-02, FR-QR-03 | SC-201 |
| UF-Y3 Chỉ số nước | KY-05 Chọn đồng hồ/kỳ → nhập số + **ảnh bắt buộc** (nút OCR chỉ khi Đợt 4 bật; người xác nhận trước khi lưu) → KY-06 Kiểm lần hai (chỉ KY, ≠ người ghi) → KY-07 Đề nghị khóa chỉ số / đính chính / thay đồng hồ | `GET /meters`, `GET /meter-readings`, `POST /meter-readings`, `POST /meter-readings/{id}/verify`, `POST /ocr/attempts`, `/ocr/attempts/{id}/confirm`, `POST /billing-periods/{id}/lock-readings`, `POST /meter-reading-corrections`, `POST /meter-replacements` | FR-MTR-01, FR-MTR-02, FR-MTR-04…09, FR-OCR-01, FR-OCR-02, FR-OCR-03 (nút OCR ẩn khi cờ tắt) | SC-103, SC-401, SC-402 |
| UF-Y4 Cờ bất thường | KY-08 Danh sách cờ "cần kiểm tra" (không gọi là rò rỉ) → Đóng cờ kèm kết luận | `GET /anomaly-flags`, `POST /anomaly-flags/{id}/close` | FR-AI-12, FR-AI-13, FR-AI-14 | SC-304 |
| UF-Y5 Thiết bị IoT (mô phỏng), danh mục | KY-09 Trạng thái thiết bị: **"Không rõ" khác "Bình thường"**, nhãn "giả lập" · KY-10 Đề nghị thiết bị/đồng hồ mới · KY-11 Lập kế hoạch bảo trì | `GET /iot/devices`, `POST /asset-changes`, `POST /meter-changes`, `POST /maintenance-plans`, `POST /assets/{id}/qr` | FR-SIM-03, FR-SIM-04, FR-MNT-01, FR-MNT-02, FR-QR-01 | SC-502, SC-503 |

### 4.7. Bảo vệ (BV) — mobile-first

| Luồng | Màn hình | Endpoint | FR/NFR | SC |
|---|---|---|---|---|
| UF-G1 Vào ca, chọn chốt | GD-01 Chọn cổng/chốt (nhớ lựa chọn trong phiên) | `GET /gates` | FR-QR-07 | SC-206 |
| UF-G2 **Quét QR hai bước** | GD-02 Quét → GD-03 Kết quả kiểm tra (bước 1, không tác dụng phụ) → GD-04 Từ chối có lý do (nếu từ chối) → GD-05 Kết quả cuối (bước 2); chi tiết §7 | `POST /gate/scans/check`, `POST /gate/scans` (`gate.scan`, `gate.deny`) | FR-QR-07, FR-QR-08, FR-QR-09, FR-QR-12 | SC-202, SC-203, SC-204, SC-206 |
| UF-G3 Mất mạng, nhập bù | GD-06 Biểu mẫu nhập bù (§8) | `POST /gate/backfill` | FR-QR-10, NFR-13 | SC-207 |
| UF-G4 Tra cứu xe/thẻ | GD-07 Tìm theo biển số/căn → hiển thị trường tối thiểu (biển số, căn, trạng thái thẻ), **chỉ đọc, không công nợ** | `GET /vehicles` (`vehicle.lookup`) | FR-RES-15, FR-AUTH-06 | SC-413 |
| UF-G5 Nhật ký chốt, chuyển đồ hôm nay | GD-08 Nhật ký ra vào của chốt mình (tìm theo thời gian) · GD-09 Danh sách chuyển đồ/thi công đã duyệt hôm nay (chỉ đọc) | `GET /gate/scan-logs`, `GET /move-requests` (`move_request.read`) | FR-QR-05, FR-QR-11 | SC-205 |
| UF-G6 Đề nghị đổi danh mục cổng | GD-10 Đề nghị (thêm/sửa/ngừng cổng) → chờ BQL duyệt | `POST /gate-changes`, `GET /gate-changes` | FR-QR-07 | SC-206 |

### 4.8. Sự cố khẩn — luồng chung (HC, BQL, KY, BV; Cư dân chỉ báo)

| Luồng | Màn hình | Endpoint | FR/NFR | SC |
|---|---|---|---|---|
| UF-X1 Mở hồ sơ, giao người phụ trách | XS-01 Mở hồ sơ sự cố (**bắt buộc chọn người phụ trách**; không có bước AI) → XS-02 Phân công người xử lý, chỉ định người xác nhận phục hồi (BQL; người mở khi BQL vắng: cùng tòa + lý do) | `POST /incidents`, `POST /incidents/{id}/responders`, `POST /incidents/{id}/recovery-confirmer` | FR-EMG-01, FR-EMG-02 | SC-111 |
| UF-X2 Ghi diễn biến (kể cả nhập bù) | XS-03 Nhật ký diễn biến: thêm bước (thời điểm thực tế, ghi chú, bằng chứng); chế độ **Nhập bù** khi mất mạng (§8); liên kết ticket/báo cáo | `POST /incidents/{id}/log`, `POST /incidents/{id}/links`, `GET /incidents` | FR-EMG-02, FR-EMG-03, FR-EMG-05, NFR-13 | SC-111 |
| UF-X3 Phục hồi, hạ mức, đóng | XS-04 Xác nhận phục hồi (chỉ người được chỉ định) · XS-05 Đề nghị/quyết định hạ mức thành ticket · XS-06 Đóng hồ sơ (chặn nếu thiếu xác nhận phục hồi hoặc bằng chứng ngoài) | `POST /incidents/{id}/confirm-recovery`, `/downgrade-request`, `/downgrade`, `/close` | FR-EMG-02, FR-EMG-05 | SC-111 |

### 4.9. Quản trị hệ thống (QT) — desktop

| Luồng | Màn hình | Endpoint | FR/NFR | SC |
|---|---|---|---|---|
| UF-Q1 Tài khoản và vai trò | QT-01 Danh sách tài khoản (khóa/mở khóa, đặt lại mật khẩu: hiện mật khẩu tạm **một lần** kèm cảnh báo, không lưu trong cache; không có nút cho chính mình; tạo tài khoản không hiện mật khẩu, CR-004) → QT-02 Gán vai trò + phạm vi tòa, kết thúc gán; mọi thay đổi có nhật ký | `GET/POST/PATCH /accounts`, `GET/POST /accounts/{id}/roles`, `DELETE …/roles/{rid}` | FR-AUTH-01, FR-AUTH-02, FR-AUTH-07 | SC-109 |
| UF-Q2 Cấu hình hệ thống | QT-03 Kỳ thanh toán (mở kỳ, một ngày chốt cho dự án) · QT-04 Loại phí (bật/tắt; điện căn hộ mặc định tắt) · QT-05 Giá trị cấu hình `technical` (đề nghị–duyệt) · QT-06 Retention · QT-07 Chạy A3 | `POST /billing-periods`, `PATCH /fee-types/{id}`, `POST /config/change-requests`, `POST /retention/run`, `POST /ai/a3/run` | FR-MTR-07, FR-FEE-01, FR-CFG-01, FR-CFG-02, FR-AUD-06, FR-AI-15 | SC-117 |
| UF-Q3 Tiện ích | QT-08 Danh mục tiện ích + phiên bản cấu hình có ngày hiệu lực (giờ mở, sức chứa, chế độ slot/sức chứa, quota, đệm, duyệt tay) | `POST /amenities`, `POST /amenities/{id}/rules` | FR-AMN-01 | SC-117 |
| UF-Q4 Điều khiển AI | QT-09 Trạng thái AI + cờ (AI cục bộ, External LLM, tính năng); Kích hoạt và **Hủy** Kill Switch (lý do). External LLM khác `L0` bị từ chối `NOT_APPROVED` | `GET /ai/status`, `POST/DELETE /ai/control/killswitch`, `PUT /ai/control/flags/{key}` | FR-AI-02, FR-AI-16 | SC-301, SC-305 |

---

## 5. Trạng thái lỗi — ánh xạ mã lỗi (api-contract §3) sang giao diện

Quy tắc chung: mọi lỗi hiển thị `title`/`detail` tiếng Việt từ máy chủ; client **dùng `code`** để chọn hành vi dưới đây; luôn hiện `request_id` ở dòng nhỏ ("Mã hỗ trợ: req_9c1f") để nhân viên tra log; không lộ stack/SQL.

| HTTP / `code` | Hành vi giao diện |
|---|---|
| 400 `BAD_REQUEST` | Báo lỗi cạnh trường nếu có `errors[].field`; không đóng biểu mẫu |
| 401 `UNAUTHENTICATED` | Hộp thoại đăng nhập lại tại chỗ, khóa theo tài khoản ban đầu; đổi tài khoản thì xóa nháp và thao tác chờ, không tự gửi lại (§3.8) |
| 401 `UNAUTHENTICATED` ở `POST /auth/login` | Màn hình đăng nhập hiện đúng thông điệp máy chủ ("…hoặc tài khoản đang tạm khóa. Hãy thử lại sau"); không có màn hình khóa riêng và không đếm ngược (D-093a, CR-003 B1) |
| 403 `FORBIDDEN` | "Bạn không có quyền thực hiện thao tác này" + ẩn nút ở lần hiển thị sau; không gợi ý quyền nào thiếu |
| 403 `CSRF_INVALID` | Lấy lại phiên (`GET /auth/me`) rồi thử lại **một lần** với đúng `Idempotency-Key`; vẫn lỗi thì yêu cầu đăng nhập lại |
| 403 `PASSWORD_CHANGE_REQUIRED` | Chuyển về màn hình đổi mật khẩu (RS-01); không hiện lỗi quyền (CR-004) |
| 403 `SEPARATION_OF_DUTIES` | "Bạn là người lập, cần người khác duyệt" tại nút Duyệt; nút bị vô hiệu cho đối tượng đó |
| 403 `AI_STOPPED` | Thẻ AI hiển thị "Trợ lý AI đang tạm dừng"; chức năng thủ công (phân loại tay, đọc tài liệu qua BQL) vẫn chạy; **không** chặn các màn hình nghiệp vụ khác và `ai.control.*` |
| 404 `NOT_FOUND` | "Không tìm thấy" (không phân biệt không tồn tại với ngoài phạm vi/quan hệ cư trú — FR-AUTH-03); quay về danh sách |
| 405 `METHOD_NOT_ALLOWED` | Không xảy ra từ giao diện chuẩn (không có nút sửa/xóa sổ cái, nhật ký); nếu gặp: lỗi hệ thống kèm `request_id` |
| 409 `SLOT_TAKEN` / `CAPACITY_FULL` | Tải lại `availability`; hiện "Khung giờ vừa được đặt, chọn khung khác"; giữ nguyên lựa chọn khác của người dùng (số khách) |
| 409 `PAYMENT_DUPLICATE_WARNING` | Hộp xác nhận hiển thị **bản nghi trùng** (số tiền, ngày, tham chiếu, người ghi); hai nút "Hủy" / "Vẫn ghi (lý do)" → gửi lại với **key mới** + `confirm_duplicate: true` + lý do. Phát lại do mạng **không** hiện hộp này (cùng key trả đúng phản hồi cũ) |
| 409 `PASS_NO_USES` | Bảo vệ: dùng như lý do "hết lượt" ở §7; Cư dân: chip "Hết lượt" trên RS-13 |
| 409 `STATE_CONFLICT` | "Trạng thái đã thay đổi" + tải lại đối tượng + hiển thị trạng thái mới; không tự thử lại |
| 409 `PERIOD_LOCKED` | KY/KT: "Kỳ đã khóa chỉ số — dùng đề nghị đính chính" kèm liên kết tới KY-07/BL-09; KT: đã đóng sổ → ghi vào kỳ chưa đóng theo FR-PAY-14 |
| 412 `VERSION_MISMATCH` | "Người khác vừa sửa" + tải lại và hiện chênh lệch; chỉ áp dụng khi dùng `ETag` (API-05 chưa có `row_version`) |
| 422 `READING_DECREASE` | Báo cạnh ô số: "Chỉ số mới nhỏ hơn kỳ trước (120). Dùng quy trình thay đồng hồ nếu có" + nút mở KY-07 |
| 422 `PHOTO_REQUIRED` | Khung ảnh viền cảnh báo; không cho gửi |
| 422 `QUOTA_EXCEEDED` | "Đã hết lượt đặt trong kỳ" + hiển thị quota còn lại; vẫn xem được các khung giờ khác |
| 422 `IDEMPOTENCY_MISMATCH` | Lỗi lập trình/khóa dùng lại sai: sinh key mới, yêu cầu người dùng xem lại nội dung rồi gửi lại (không tự gửi lại ngầm) |
| 422 `REASON_REQUIRED` / `REFERENCE_REQUIRED` | Báo ngay cạnh ô lý do/tham chiếu |
| 422 `AREA_MISSING` | KT: danh sách căn thiếu diện tích/loại diện tích (EX-302), liên kết sang HC-02 để bổ sung; phát hành vẫn chạy với phần còn lại theo cấu hình |
| 422 `RESIDENCY_AMBIGUOUS` | Hộp chọn quan hệ cư trú (§3.1) |
| 422 `NOT_APPROVED` | QT-09: "Chưa được phê duyệt" cho External LLM khác `L0`; không cho lưu |
| 429 `RATE_LIMITED` | Khóa nút, đếm ngược theo `Retry-After`; ở GD-02 hiện "Quét quá nhanh, chờ N giây" |
| 5xx `INTERNAL` | "Hệ thống gặp sự cố, chưa rõ thao tác đã được ghi hay chưa" (trạng thái CHƯA RÕ, §3.9; mọi 5xx đều có thể đã commit) + `request_id`; với thao tác ghi, nút "Thử lại" dùng đúng `Idempotency-Key` cũ; **không** báo thành công khi chưa có phản hồi |
| Không có phản hồi (mất mạng/timeout) | Với thao tác ghi: "Chưa biết kết quả" + thử lại cùng key (an toàn); nếu vẫn không có mạng: giữ trạng thái CHƯA RÕ (§3.9) và hiện băng ngoại tuyến §8; **không** chuyển sang nhập bù cho tới khi đối soát được |

---

## 6. Wireframe văn bản (màn hình trọng yếu)

Ký hiệu: `[ ]` nút, `( )` lựa chọn, `____` ô nhập, `▾` danh sách thả xuống, `⚠` cảnh báo. Wireframe chỉ cố định **bố cục và nội dung**, không cố định hình thức.

### 6.1. RS-03 Trang chủ Cư dân (mobile)

```
┌──────────────────────────────────┐
│ Căn A-1204 ▾        🔔 3   ⋮    │
├──────────────────────────────────┤
│ ⚠ Báo khẩn   Gọi trực: 0xxx xxx  │   (nút lớn, đỏ + chữ)
├──────────────────────────────────┤
│ Phí tháng 10/2026                │
│ Còn nợ: 1.250.000 ₫   Dư có: 0 ₫ │
│ Hạn: 15/11/2026      [Xem chi tiết]
│ (Thông báo phí, không phải hóa đơn thuế)
├──────────────────────────────────┤
│ QR của căn: 1 còn hiệu lực       │
│ [Tạo QR khách]                   │
├──────────────────────────────────┤
│ Thông báo mới (3)                │
│ • Cắt nước 22/10 – Tòa A  [Đọc]  │
├──────────────────────────────────┤
│ Trang chủ│Phí&nợ│Phản ánh│QR&TI│Thêm
└──────────────────────────────────┘
```

Trạng thái: mất mạng → băng vàng "Đang ngoại tuyến, dữ liệu có thể cũ" và ẩn nút ghi (trừ Báo khẩn: hiển thị số điện thoại trực, FR-EMG-04). Căn có nợ vẫn dùng được tiện ích (FR-AMN-06).

### 6.2. RS-12 / RS-13 Tạo và hiển thị QR khách

```
Tạo QR khách/shipper                  QR đã tạo
┌─────────────────────────┐          ┌─────────────────────────┐
│ Căn: A-1204 ▾           │          │      ▓▓▓▓▓▓▓▓▓▓         │
│ Loại: (•)Khách ( )Shipper          │      ▓  (mã QR) ▓        │
│ Tên khách (tuỳ chọn): ___│          │      ▓▓▓▓▓▓▓▓▓▓         │
│ Hiệu lực: 1 ngày ▾ (mặc định cấu hình)│ Khách Nguyễn B · Cổng 1 │
│ Số lượt: 2 ▾ (mặc định cấu hình)    │ Hết hạn 31/10 18:00      │
│ Cổng: Tất cả ▾          │          │ Còn 2/2 lượt             │
│ ⚠ Căn đã có 3/3 QR hiệu lực│        │ [Chia sẻ] [Lưu ảnh]      │
│ [Tạo QR]                │          │ [Thu hồi ngay]           │
└─────────────────────────┘          └─────────────────────────┘
```

Lỗi: vượt số QR hiệu lực/căn → thông điệp máy chủ (giới hạn cấu hình, FR-QR-04); hết lượt → chip "Hết lượt"; thu hồi có hiệu lực ngay (FR-QR-06). Mã QR chỉ hiển thị ngay sau khi tạo (§7.5, UI-07).

### 6.3. RS-17 Đặt tiện ích

```
Phòng gym · 20/10/2026
┌───────────────────────────────┐
│ ( ) 17:00–18:00  còn 3 chỗ    │
│ (•) 18:00–19:00  còn 1 chỗ    │
│ ( ) 19:00–20:00  ĐẦY (xám)    │
│ Số khách đi cùng: [ 1 ▾ ]     │
│ Quota tháng: còn 4/6 lượt     │
│ Không thu phí, không đặt cọc. │
│ [Xác nhận đặt]                │
└───────────────────────────────┘
```

`409 SLOT_TAKEN` → tải lại khung giờ; thành công → "Đã xác nhận" (tự động, FR-AMN-03).

### 6.4. RS-22 Hỏi đáp FAQ (A2)

```
Hỏi về nội quy, quy định tòa nhà
[ Giờ yên tĩnh của tòa nhà là mấy giờ? ____ ] [Hỏi]
─────────────────────────────────────────
Trả lời: Từ 22:00 đến 06:00 …
Nguồn: Nội quy chung cư · Điều 5 · phiên bản 3 (hiệu lực 01/09/2026)
Độ tin cậy: cao        [Hữu ích] [Không]
─────────────────────────────────────────
Khi thiếu căn cứ: "Chưa tìm thấy trong tài liệu đã duyệt. Vui lòng liên hệ BQL: …"
Câu hỏi pháp lý / về căn khác: từ chối kèm hướng dẫn liên hệ BQL.
Khi Kill Switch: "Trợ lý AI đang tạm dừng. Liên hệ BQL: …"
```

### 6.5. KY-05 Nhập chỉ số nước (mobile; KT/TQ bản desktop là bảng)

```
Đồng hồ: Căn A-1204 · Kỳ 10/2026
Chỉ số kỳ trước: 120,000 m³
┌───────────────────────────────┐
│ Chỉ số mới (m³): [ 125,350 ]   │  → tiêu thụ 5,350 m³ (hiển thị, tính lại ở máy chủ)
│ Loại: (•)Chốt kỳ ( )Giữa kỳ   │
│ Ảnh đồng hồ (bắt buộc): [Chụp]│
│ [OCR gợi ý số]  (chỉ khi bật) │
│ [Lưu]                         │
└───────────────────────────────┘
```

`READING_DECREASE`, `PHOTO_REQUIRED`, `PERIOD_LOCKED` theo §5. OCR: số gợi ý hiện ở ô nhập với nhãn "Gợi ý — kiểm tra lại"; chỉ lưu khi người bấm xác nhận (FR-OCR-01/02). Ô hiển thị số lấy từ `value_m3_x1000` chia 1000 ở client; gửi lại là số nguyên (api §2).

### 6.6. KE-04 Ghi thu và KE-05 Cảnh báo trùng

```
Ghi thu
┌─────────────────────────────────────────┐
│ Căn: ____ (bỏ trống = chưa định danh)   │
│ Số tiền (₫): [1.000.000]  Hình thức: ▾  │
│ Số tham chiếu (bắt buộc): [PT-2026-000123]
│ Ngày nhận: [19/10/2026]  Người nộp: ____│
│ [Ghi thu]                                │
└─────────────────────────────────────────┘
⚠ Có thể trùng với giao dịch 9000 (1.000.000 ₫, 19/10, PT-2026-000123, do Lan ghi)
   Lý do vẫn ghi: [________]   [Hủy]  [Vẫn ghi]
Kết quả: Biên nhận BN-2026-000123 · phân bổ: Phí T10 800.000 ₫ · Dư có +200.000 ₫  [In] [Ghi tiếp]
```

Không có nút Sửa/Xóa trên giao dịch đã ghi: chỉ "Đề nghị đảo/điều chỉnh" (→ KE-09).

### 6.7. BL-03 Duyệt lô thông báo phí (desktop)

```
Lô T10/2026 · Tòa A · vòng 1            Trạng thái: Chờ BQL duyệt
Lập: Hà (KT) · Kiểm: Minh (KT) · Duyệt BQL: (bạn) · Duyệt BQT: (tắt)
┌─────┬────────┬───────────┬───────────┬───────────┬──────────┐
│ Căn │ Quản lý│ Gửi xe    │ Nước      │ Tổng      │ Cảnh báo │
├─────┼────────┼───────────┼───────────┼───────────┼──────────┤
│1204 │ 580.000│ 200.000   │ 470.000   │ 1.250.000 │          │
│1205 │ 600.000│   0       │ —         │ 600.000   │ Thiếu CS │
└─────┴────────┴───────────┴───────────┴───────────┴──────────┘
Tổng: 112 căn · 3 thiếu chỉ số · 1 thiếu diện tích
[Trả về (lý do)]   [Duyệt]     (Phát hành chỉ sáng sau khi duyệt cuối)
```

Người lập = người đang xem: nút Duyệt vô hiệu + "Cần người khác duyệt". Phát hành → 202 + màn tiến độ, kết quả: số đã phát hành, số `missing_reading`, số bị chặn do thiếu diện tích (api §9.6). Thông báo đã phát hành chỉ xem (SC-423).

### 6.8. BL-06 Duyệt điều chỉnh

```
Đề nghị #AD-231 · Chuyển giao dịch sang căn đúng
Lập bởi: Hà (KT) · 19/10/2026 · Lý do: ghi nhầm căn · Chứng cứ: [xem ảnh]
Trước: A-1204 +1.000.000 ₫   Sau: A-1402 +1.000.000 ₫   (bút toán đảo + ghi lại, cùng giao dịch)
[Từ chối (lý do)]   [Duyệt]  (Duyệt sinh bút toán; BQT nối tiếp nếu bật)
```

### 6.9. KY-03 Work order và checklist (mobile)

```
Bơm tầng hầm B1 · Ca chiều · Hạn 20/10
☐ Kiểm tra áp suất   [Ảnh bắt buộc: Chụp]
☐ Kiểm tra rò rỉ     [Ảnh bắt buộc: Chụp]
☐ Có lỗi? → [Tạo ticket liên kết]
[Nộp kết quả]   (thiếu ảnh → 422 PHOTO_REQUIRED)
```

### 6.10. XS-03 Nhật ký diễn biến sự cố

```
Sự cố #IC-12 · Mất điện tòa A · Mức: Khẩn · Phụ trách: Tuấn (BQL)
Dòng thời gian:  20:05 Tuấn: ngắt cầu dao tổng · 20:12 Nam (KY): kiểm tra tủ điện [ảnh]
Thêm bước:  Thời điểm: [20:20] ▾  Nội dung: ______  Bằng chứng: [Đính kèm]
            ☐ Nhập bù (mất mạng, thời điểm thực tế đã xảy ra trước đó)
[Ghi]
Người xác nhận phục hồi (chỉ định): Nam (KY) từ xa   [Xác nhận phục hồi] (chỉ người này thấy)
```

### 6.11. QT-09 Trạng thái AI

```
Kill Switch: ĐANG TẮT        AI cục bộ: BẬT       External LLM: L0 (tắt, chưa được duyệt)
Tính năng: A1 ☑  A2 ☑  A3 ☑  OCR ☐ (Đợt 4)
[Kích hoạt Kill Switch… (lý do)]   [Hủy kích hoạt… (lý do)]  ← chỉ QT; BQL chỉ thấy nút Kích hoạt
Lịch sử thay đổi (ai_control_event, chỉ đọc)
```

---

## 7. Quét QR tại chốt: hai bước kiểm tra → quyết định (FR-QR-07/08/09, api §9.2)

### 7.1. Màn hình bảo vệ (mobile) và trạng thái

```
GD-02  Quét QR · Cổng 1 · Chiều: (•)Vào ( )Ra
┌─────────────────────────────┐
│   [khung camera]            │   hướng dẫn: "Đưa mã vào khung"
│                             │
└─────────────────────────────┘
Camera bị từ chối → hướng dẫn bật quyền camera trong cài đặt trình duyệt

GD-03  Kết quả kiểm tra (CHƯA có tác dụng phụ)
┌─────────────────────────────┐
│ ✔ CÓ THỂ CHO VÀO            │   hoặc  ✖ KHÔNG THỂ CHO VÀO — Hết lượt
│ Khách: Nguyễn B  · Căn A-1204│   (chỉ nhãn khách + nhãn căn, tối thiểu)
│ Cổng 1 · Vào                │
│ [ CHO VÀO ]   [ TỪ CHỐI ]   │
└─────────────────────────────┘

GD-04  Từ chối: Lý do (bắt buộc): [______]  [Xác nhận từ chối]

GD-05  Kết quả cuối:  ✔ Đã cho vào — còn 1 lượt   |  ✖ Từ chối ghi nhận   |  ✖ Hệ thống từ chối: Hết lượt
```

### 7.2. Máy trạng thái màn hình

| Trạng thái | Hành động bảo vệ/hệ thống | Gọi API | Chuyển sang |
|---|---|---|---|
| Sẵn sàng quét | camera giải mã được chuỗi QR (giải mã phía client, §9.2) | — | Đang kiểm tra |
| Đang kiểm tra | gửi `token`, `gate_id`, `direction` | `POST /gate/scans/check` | GD-03 (200), Lỗi (429/5xx/không phản hồi) |
| GD-03, `would_allow=true` | nút chính "Cho vào"; nút phụ "Từ chối" | — | Đang ghi quyết định |
| GD-03, `would_allow=false` | hiển thị lý do hệ thống (`expired`, `no_uses`, `gate`, `revoked`, `unknown`); nút chính "Ghi nhận không cho vào" gửi `deny` (UI-03) | — | GD-04 hoặc Đang ghi quyết định |
| Đang ghi quyết định | sinh **một** `Idempotency-Key` mới cho lần quét này; khóa nút; gửi `decision` | `POST /gate/scans` | GD-05 |
| GD-05 | hiển thị `result`; tự quay về quét sau 3 s hoặc khi bấm "Quét tiếp" | — | Sẵn sàng quét |
| Không rõ kết quả | mất mạng/timeout giữa chừng: **thử lại cùng key** (tối đa 3 lần); tự thử lại tối đa 3 lần rồi chờ người dùng; vẫn lỗi → trạng thái **CHƯA RÕ** ("Chưa biết lượt quét này đã được ghi hay chưa"), giữ key trong RAM, nút "Thử lại" khi có mạng; **không** mở GD-06 (§3.9, §8) | `POST /gate/scans` (cùng key) | GD-05 khi có phản hồi; GD-06 chỉ sau khi đối soát `GET /gate/scan-logs` thấy chưa có bản ghi |

### 7.3. Quy tắc

1. **Bước 1 (`check`) không có tác dụng phụ:** quét lại cùng mã nhiều lần không đổi lượt, không sinh log (SC-203 nghiệm thu "gọi `check` nhiều lần ⇒ lượt không đổi"). Giao diện **không** hiển thị "đã trừ lượt" ở GD-03.
2. **Bước 2 là quyết định cuối của bảo vệ:** `admit` (kiểm lại + trừ lượt nguyên tử + ghi log cùng giao dịch) hoặc `deny` (lý do bắt buộc, không trừ lượt). Mỗi lần quét có **đúng một** dòng log, nên GD-03 không được tự động gửi bước 2; phải có thao tác người.
3. **Kết quả cuối có thể khác bước 1** (hai bảo vệ cùng chốt lượt cuối: một `allowed`, một `denied_no_uses`): GD-05 hiển thị kết quả của bước 2 chứ không dùng kết quả bước 1; bảo vệ nhận `denied_no_uses` thấy ngay "Hệ thống từ chối: Hết lượt" (SC-203).
4. **Chiều ra** (`direction=out`): bước 2 chỉ ghi nhận, không trừ lượt, không chặn (FR-QR-08); GD-03 chiều ra luôn hiển thị nút "Ghi nhận ra" (result `recorded_out`).
5. Kết quả "bị từ chối" trả 200 với `decision`/`result`, **không** là lỗi 4xx; giao diện phân biệt rõ "bị từ chối" (nghiệp vụ) với lỗi hệ thống (§5).
6. **Không điều khiển barrier/thiết bị** (FR-QR-09, SC-206): màn hình chỉ ghi nhận; không có nút "mở cửa".
7. Không khóa QR theo số lần quét sai: **chưa duyệt** (RV-02); chỉ có giới hạn tốc độ (429) và hiển thị chung, không gợi ý mã đúng một phần (NFR-03).
8. Hạn chế đã biết: QR có thể bị chụp lại; giảm bằng hạn ngắn, lượt, thu hồi và được **nêu rõ là rủi ro còn lại** trong luận văn (FR-QR-12, SC-208). Hiển thị nhắc bảo vệ đối chiếu khách với `guest_label`/căn khi cần.

### 7.4. Hiển thị lý do hệ thống (`reason` ở bước 1, `result` ở bước 2)

| `reason`/`result` | Nhãn cho bảo vệ |
|---|---|
| `ok` / `allowed` | Cho vào |
| `expired` / `denied_expired` | Mã đã hết hạn |
| `no_uses` / `denied_no_uses` | Mã đã hết lượt |
| `gate` / `denied_gate` | Mã không dùng cho cổng này |
| `revoked` / `denied_revoked` | Mã đã bị thu hồi |
| `unknown` / `denied_unknown` | Mã không hợp lệ |
| `denied_by_guard` | Bảo vệ từ chối (kèm lý do) |
| `recorded_out` | Ghi nhận chiều ra |

### 7.5. Hiển thị QR cho khách (phía Cư dân)

DB chỉ lưu SHA-256 của mã (security §7), nên mã **chỉ có thể hiển thị ngay lúc tạo**; màn hình danh sách QR (RS-11) chỉ hiện nhãn, hạn, lượt còn, trạng thái, không dựng lại ảnh QR. Nếu cư dân làm mất ảnh, cách duy nhất là thu hồi và tạo mới (tính vào giới hạn QR hiệu lực/căn). Ghi UI-07.

---

## 8. Ngoại tuyến và nhập bù (NFR-13, FR-QR-10, FR-EMG-03)

**Phạm vi (SRS):** mất mạng tại chốt hoặc hiện trường → quy trình **nhập bù thủ công**; **không** cam kết đồng bộ tự động ở phiên bản đầu. Thiết kế không thêm hàng đợi ngoại tuyến.

| Chủ đề | Thiết kế (PROPOSAL) |
|---|---|
| Phát hiện mất mạng | Không dựa riêng `navigator.onLine` (không đáng tin). Coi là ngoại tuyến khi một lệnh API thất bại do mạng hoặc `GET /health` thất bại 2 lần liên tiếp (cách nhau 5 s). Hiện băng vàng cố định "Mất mạng — dữ liệu không được ghi" |
| Hành vi khi ngoại tuyến | Các nút ghi bị khóa; **không** xếp hàng thao tác để gửi sau (tránh lệch quy tắc nghiệp vụ/đồng thời). Màn hình đã tải vẫn xem được trong bộ nhớ trang; **không** lưu dữ liệu API vào cache đĩa |
| Chuyển sang nhập bù | Khi có mạng lại, hiện lời nhắc "Có N thao tác chưa rõ kết quả": thử lại cùng key hoặc đối soát nhật ký (§3.9) **trước**; chỉ sự kiện đối soát thấy chưa có bản ghi mới được đưa sang nhập bù. N đếm theo thao tác logic, giữ trong RAM của phiên |
| Bảo vệ — GD-06 | Biểu mẫu nhập bù: chiều (vào/ra), cổng, **thời điểm thực tế** (bắt buộc, không sau hiện tại, không quá cũ theo ngưỡng cấu hình), người/khách (`guest_label` tối thiểu), căn, lý do/ghi chú, có/không có mã QR. Gửi `POST /gate/backfill` (`Idempotency-Key`); bản ghi lưu cờ `is_backfill`, `occurred_at` (thực tế) khác `recorded_at` (data-model §10); **không ghi đè** bản ghi thật |
| Sự cố — XS-03 | Hộp "Nhập bù" trong `POST /incidents/{id}/log`: cùng cơ chế `is_backfill` + thời điểm thực tế |
| Hiển thị bản ghi nhập bù | Mọi danh sách (nhật ký chốt, diễn biến sự cố) hiển thị nhãn **"Nhập bù"** và hai mốc: "xảy ra lúc" và "ghi lúc"; báo cáo/xuất tệp có cột đánh dấu nhập bù |
| Điều kiện được nhập bù | Chỉ cho sự kiện **đã đối soát là chưa có bản ghi** (§3.9) hoặc sự kiện chưa bao giờ được gửi đi vì không có mạng từ đầu. Biểu mẫu GD-06 hiển thị các dòng nhật ký gần thời điểm thực tế đã nhập và buộc xác nhận "Đã đối soát, chưa có bản ghi" trước khi gửi. Hiện api-contract **không** nối lệnh nhập bù với lệnh quét gốc nên không tự khử trùng ở máy chủ (UI-16) |
| Không nhập bù thay quét | Nhập bù **không** trừ lượt QR và không thay quyết định ở bước 2; chỉ là bản ghi sự kiện đã xảy ra (xem UI-04) |
| Dữ liệu cục bộ | Bản nháp chỉ giữ trong bộ nhớ trang; đóng tab thì mất, có cảnh báo `beforeunload` ("Còn N thao tác chưa rõ kết quả; đóng tab sẽ mất, hãy kiểm nhật ký trước"). Không dùng IndexedDB/`localStorage` cho PII (U7; UI-06) |
| Ca kiểm thử nghiệm thu | Giả lập mất mạng (tắt mạng trong trình duyệt) → quét không gửi được → trạng thái CHƯA RÕ → có mạng, thử lại cùng key hoặc đối soát nhật ký → chỉ khi thật sự chưa có bản ghi mới nhập bù, bản ghi đánh dấu nhập bù có `occurred_at` thực tế; ca lost-ACK (đã commit, mất phản hồi) chỉ để lại **một** dòng log (NFR-13, SC-207) |

---

## 9. PWA

**Cơ sở:** React + TypeScript + Tailwind, ứng dụng web đáp ứng/PWA (ADR-P01…P15, APPROVED). Chi tiết dưới đây là PROPOSAL.

| Chủ đề | Thiết kế |
|---|---|
| Có thể cài đặt | `manifest` (tên, biểu tượng, `display: standalone`, `lang: vi`, `start_url` theo vai trò sau đăng nhập); HTTPS bắt buộc (cũng là điều kiện cho camera, security §7/ADR-P08) |
| Service worker | Chỉ **cache vỏ ứng dụng** (HTML, JS, CSS, phông chữ, biểu tượng) theo chiến lược "stale-while-revalidate" cho tài sản tĩnh; **không cache** phản hồi `/api/*`, `GET /files/*` (đối tượng nhạy cảm, PII) và không bao giờ cache lệnh ghi |
| Phản hồi API | `Cache-Control: no-store` đối với `/api/*` (đề xuất cho api-contract, ghi UI-08) để trình duyệt/SW không giữ PII |
| Cập nhật | Khi có phiên bản mới: băng "Có bản mới — [Tải lại]"; không tự tải lại giữa lúc đang nhập (đặc biệt GD-02 và biểu mẫu ghi thu) |
| Phiên | Cookie phiên `HttpOnly`/`Secure`/`SameSite`; token CSRF giữ trong bộ nhớ; đăng xuất hoặc đổi tài khoản (kể cả đăng nhập lại sau 401 bằng tài khoản khác, §3.8) → xóa toàn bộ bộ nhớ trang, nháp và thao tác chờ **trước** khi hiện giao diện của người mới; tài sản tĩnh không chứa PII nên có thể giữ |
| Camera | `getUserMedia` (HTTPS) cho GD-02, KY-04, ảnh đồng hồ/phản ánh/checklist; mặc định camera sau; luôn có đường chọn ảnh từ thư viện thay cho chụp trực tiếp (ảnh thiếu thì 422) |
| Thông báo | Thông báo **trong ứng dụng** qua poll `GET /me/notifications` (khi mở ứng dụng, khi quay lại tiêu điểm, và mỗi 60 giây khi đang mở — ASSUMPTION) + kênh ngoài mô phỏng theo FR-NTF-05 |
| **Web Push** | **CHƯA DUYỆT** (AGENTS.md § Active constraints). Không có màn hình đăng ký nhận push, không có endpoint `/push/subscriptions`, không đưa vào yêu cầu; chỉ chừa điểm mở rộng ở `RS-21`/cài đặt thông báo khi được duyệt. Kiểm tra Web Push trên iOS ở mức PWA đã cài đặt là việc **chưa làm** (STATE: "Verify Web Push and QR scanning on iOS") |
| iOS | Thêm vào Màn hình chính là **thủ công** (không có lời nhắc cài đặt tự động); màn hình hướng dẫn "Cài ứng dụng" (Safari → Chia sẻ → Thêm vào Màn hình chính) hiển thị cho BV/KY lần đầu. Hành vi camera ở chế độ cài đặt (standalone) **UNKNOWN**, xem §10.2 và UI-09 |
| Hiệu quả tải | Tách mã theo vai trò (route-based) để Bảo vệ/Kỹ thuật chỉ tải phần cần; mục tiêu thao tác ≤ 2 s (NFR-08) đo ở bước implement |

---

## 10. Lựa chọn kỹ thuật (PROPOSAL, chốt ở Gate 3)

Ràng buộc cố định (APPROVED): React + TypeScript + Tailwind, Responsive Web/PWA (D-053/ADR-P01…); Node.js ≥ 22.12. Các lựa chọn dưới đây **chưa được duyệt**; ngày kiểm số liệu: **30/10/2026** (đọc `registry.npmjs.org`, caniuse qua tìm kiếm). Mọi mục không kiểm được ghi **UNKNOWN**.

### 10.1. Công cụ build frontend

Tiêu chí: hỗ trợ React + TS + Tailwind; hỗ trợ PWA (manifest + service worker); chạy trên Node ≥ 22.12; giấy phép tự do; chi phí học thấp cho 2 người; không cần SSR (ứng dụng sau đăng nhập, không cần SEO; không có yêu cầu SRS về SSR).

| Tiêu chí | Vite (+ plugin React) + `vite-plugin-pwa` | Công cụ khác (Next.js, Rsbuild, Parcel…) |
|---|---|---|
| Node ≥ 22.12 | Vite 8.3.5: `engines.node` là 20.19 trở lên hoặc 22.12 trở lên (FACT, npm registry 30/10/2026) | UNKNOWN (chưa kiểm) |
| PWA | `vite-plugin-pwa` 2.0.0, `peerDependencies`: vite `^3.1 … ^8.0`, workbox `^7.4.1` (FACT, registry 30/10/2026) | Next.js: PWA cần gói bên thứ ba, mức hoạt động UNKNOWN |
| Giấy phép | MIT (Vite, vite-plugin-pwa) | UNKNOWN |
| Phù hợp SPA không SSR | Có | Next.js hướng SSR/RSC: thừa cho phạm vi này |
| Tailwind | tích hợp qua plugin Vite hoặc PostCSS (SOURCE CLAIM, chưa kiểm phiên bản Tailwind hiện hành) | UNKNOWN |
| Rủi ro | Phụ thuộc plugin PWA bên thứ ba; Workbox cấu hình tay cho chiến lược cache | — |

**Khuyến nghị (PROPOSAL):** **Vite + `@vitejs/plugin-react` + `vite-plugin-pwa`**. Bằng chứng: phiên bản/engine/peer dependency đã đọc từ registry; chưa chạy PoC. Cổng chấp nhận (PoC khi được phép làm mã): build chạy trên Node 22.12+, cài được PWA trên Android Chrome và iOS Safari, tài sản tĩnh được cache còn `/api/*` thì không, bảng ghi trạng thái ngoại tuyến hoạt động như §8. Không chọn trước Gate 3.

### 10.2. Thư viện giải mã QR (quét tại chốt, quét QR thiết bị)

Tiêu chí: chạy trên **iOS Safari** (WebKit) và Android Chrome; giải mã **phía client** (không gửi ảnh/khung hình đi đâu, phù hợp D-022 và NFR-04); giấy phép tương thích; còn được bảo trì; kích thước; khả năng đọc khi lóa/nghiêng; ghép được với `getUserMedia`; tương thích CSP.

| Phương án | Bằng chứng (30/10/2026) | Đánh giá sơ bộ |
|---|---|---|
| `BarcodeDetector` gốc của trình duyệt | caniuse: Safari iOS 17.0–26.5 ghi **"Disabled by default"**, trước 17 là không hỗ trợ; Chrome Android hỗ trợ; chỉ ở ngữ cảnh bảo mật (HTTPS) (SOURCE CLAIM từ tìm kiếm, chưa mở trực tiếp trang) | **Không dùng làm đường duy nhất** vì iOS; có thể là đường tăng tốc nếu `"BarcodeDetector" in window` |
| `jsQR` | npm: bản mới nhất 1.4.0 phát hành 24/04/2021; trường `time.modified` 13/11/2025 (chỉ siêu dữ liệu); Apache-2.0 (FACT) | Thuần JS, chỉ giải mã ảnh (không lo camera); đã không có bản phát hành từ 2021: rủi ro bảo trì **trung bình**; chưa đo tốc độ/độ chính xác |
| `zxing-wasm` | npm: bản mới nhất 3.1.6; MIT; "ZXing-C++ WebAssembly as an ES module with types" (FACT); ngày phát hành bản này **UNKNOWN** (phản hồi bị cắt) | Giải mã WASM, đa định dạng; cần phục vụ tệp `.wasm` và CSP cho WASM (UNKNOWN cấu hình cụ thể); chưa đo |
| `@zxing/browser`/`@zxing/library`, `qr-scanner`, `html5-qrcode` | tình trạng bảo trì và giấy phép **UNKNOWN** (chưa kiểm registry) | Chưa đánh giá; chỉ đưa vào danh sách PoC nếu hai phương án trên không đạt |

**Khuyến nghị (PROPOSAL, bằng chứng mỏng):** PoC hai phương án — (1) `BarcodeDetector` khi có, dự phòng bằng **`zxing-wasm`**; (2) `jsQR` làm phương án nhẹ đối chứng. Chọn theo bộ ca đo: ≥ 20 mã QR thật (in giấy, màn hình, lóa nắng, nghiêng, nhỏ) × iPhone (Safari) × Android (Chrome), đo tỉ lệ đọc được và thời gian đến khi đọc được. Cổng chấp nhận do nhóm đặt (UNKNOWN: chưa có số liệu cơ sở).
**Kiểm iOS camera/PWA (bắt buộc trước khi chốt):** WebKit có báo lỗi `getUserMedia` ở chế độ cài đặt (standalone/Màn hình chính) từ iOS 13.4.1 đến các báo cáo 2024 (bugs.webkit.org 212040, 273938; firt.dev "iOS PWA Compatibility"); **chưa có bằng chứng** cho phiên bản iOS hiện hành. PoC phải thử **cả hai**: trang trong Safari và PWA đã cài trên iPhone thật; nếu PWA lỗi thì bảo vệ dùng Safari (UI-09).

### 10.3. Dựng ảnh QR để hiển thị cho khách (RS-13, KY-04 in QR thiết bị)

Cần một bộ **sinh** QR (khác bộ giải mã). Tiêu chí: tạo phía client (mã không đi đâu), MIT/Apache, kích thước nhỏ, xuất được ảnh để "Lưu ảnh/Chia sẻ". Ứng viên: UNKNOWN (chưa kiểm registry). Khuyến nghị: chọn lúc PoC; sinh mã bằng thư viện nhỏ thay vì dịch vụ ngoài (không gửi mã ra ngoài).

### 10.4. Khác

- Quản lý trạng thái máy chủ phía client, thư viện biểu mẫu, bộ ảnh biểu tượng: chưa chọn (UNKNOWN, không cần chốt ở Gate 3 nếu nhóm không muốn).
- Kiểu dữ liệu chia sẻ với backend (từ OpenAPI sinh ra): quyết định cùng lựa chọn kiểm tra đầu vào ở api-contract §10.1.

---

## 11. Open Questions (kèm mặc định)

| ID | Câu hỏi | Mặc định đang dùng |
|---|---|---|
| UI-01 | `GET /auth/me` có trả danh sách action để ẩn nút không? api-contract chỉ nói vai trò và căn hiệu lực | Ẩn menu theo bản đồ vai trò §2; máy chủ vẫn là nguồn quyết định, giao diện xử lý 403/404 (U1). Có thể thêm `actions` vào `/auth/me` qua thay đổi hợp đồng |
| UI-02 | Không có endpoint "hộp việc chờ duyệt" tổng hợp cho BL-01 | Client gọi song song các `GET` đọc có giới hạn của §8, hiển thị số lượng; mỗi nhóm lấy từ đúng `GET` ghi ở §4.3 (trường tối thiểu, theo quyền đọc có giới hạn); chưa có benchmark nên không kết luận là chậm; chỉ nếu đo thực tế > 2 s mới đề xuất endpoint tổng hợp qua change request (chưa thêm) |
| UI-03 | Bước 2 khi bước 1 đã báo `would_allow=false`: gửi `deny` hay `admit`? api-contract không có kênh ghi "hệ thống từ chối" mà không phải gọi `admit` | Gửi `deny` kèm `deny_reason` điền sẵn từ lý do hệ thống (an toàn: không bao giờ trừ lượt khi bảo vệ đã định từ chối), kết quả log là `denied_by_guard`. **USER DECISION 30/10/2026: dùng mặc định `deny`.** api §9.2 đã quy định `deny` → `denied_by_guard` (lý do bắt buộc, không trừ lượt), nên không cần quy tắc log mới. `deny_reason` điền sẵn giữ được chữ lý do nhưng **không** phải nguyên nhân do máy chủ xác minh; nguyên nhân ở bước 1 là ảnh chụp tại thời điểm check, có thể khác lúc ghi quyết định. Giới hạn: báo cáo chỉ phân loại theo `result` + `deny_reason`. Nếu sau này cần thống kê theo nguyên nhân kiểm tra: PROPOSAL cho #3 (tách kết quả quyết định và nguyên nhân do máy chủ xác định, có mốc thời gian); chưa chọn tên cột/enum |
| UI-04 | Thân yêu cầu của `POST /gate/backfill` chưa có trong api-contract; nhập bù có được dùng thay cho quét (trừ lượt) không? | Các trường ở §8; nhập bù **không** trừ lượt (FR-QR-10 chỉ nói "ghi bù và đánh dấu") |
| UI-05 | Bảo vệ không quét được (camera hỏng/QR nhàu): có cho nhập tay mã QR khách không? SRS chỉ cho nhập tay với QR **thiết bị** (FR-QR-03) | Không nhập tay mã khách (mã dài ngẫu nhiên, dễ dò); bảo vệ nhờ cư dân tạo QR mới hoặc dùng nhập bù + ghi chú |
| UI-06 | Có lưu bản nháp nhập bù cục bộ (IndexedDB) khi mất mạng lâu không? | Không (PII trên máy, NFR-04; SRS không yêu cầu); chỉ nháp trong bộ nhớ trang |
| UI-07 | Mã QR khách chỉ hiển thị một lần vì DB chỉ lưu băm; cư dân có thể muốn xem lại | Hiển thị một lần + chia sẻ/lưu ảnh; xem lại thì thu hồi và tạo mới. Phương án khác (lưu mã mã hóa) cần quyết định bảo mật, không thêm ở đây. **Đã chốt 13/11/2026 (người dùng, PR #175):** ngoại lệ duy nhất là gửi lại cùng Idempotency-Key trong 24 giờ, nhận lại đúng mã (dựng bằng HMAC, không lưu mã) |
| UI-08 | Cần quy ước `Cache-Control: no-store` cho `/api/*` và `/files/*` trong api-contract | Đề xuất bổ sung ở #3; PWA §9 giả định có |
| UI-09 | Camera của PWA đã cài trên iOS hiện hành có ổn định không (WebKit báo lỗi đến 2024)? | UNKNOWN; PoC trên iPhone thật; nếu lỗi: Bảo vệ/Kỹ thuật dùng Safari tab (không cài); Web Push vẫn chưa duyệt |
| UI-10 | BQT dùng máy tính bảng/desktop hay có bản mobile? | Responsive từ máy tính bảng; không tối ưu mobile riêng (ASSUMPTION) |
| UI-11 | Tần suất poll thông báo (chưa có yêu cầu thời gian thực; SRS không có SSE/WebSocket) | 60 giây khi đang mở ứng dụng (ASSUMPTION) |
| UI-12 | Quyền theo loại quan hệ (chủ/thuê/ở cùng) chưa xác định (F-12/security §3) | Giao diện **không** ẩn theo loại quan hệ; hiển thị mọi chức năng và để máy chủ trả 403/404; cư dân "ở cùng" có thể gặp lỗi khi đăng ký xe |
| UI-13 | `profile.approve` (ô D hàng 1 của BQL) không có endpoint (SEC-08/API-02) | Không vẽ màn hình duyệt hồ sơ cho BQL |
| UI-14 | Nhập bù có áp dụng cho ghi thu/chỉ số không (cột `is_backfill` đã có ở `payment_txn`, `meter_reading`)? SRS chỉ nêu QR và sự cố | **Không** có giao diện nhập bù cho ghi thu/chỉ số (không có FR); chỉ giữ cột dữ liệu |
| UI-15 | Phong cách UX/UI (§1 cuối) | ASSUMPTION mặc định; người dùng sửa được |
| UI-16 | Lệnh nhập bù (`/gate/backfill`, ghi diễn biến) chưa có trường tương quan với lệnh quét/ghi gốc (ví dụ khóa idempotency gốc) nên máy chủ không tự khử trùng khi phản hồi gốc bị mất (UI-RV-01) | Giao diện đối soát bằng đọc rồi mới cho nhập bù (§3.9, §8); đề nghị #3 cân nhắc trường tương quan hoặc kiểm trùng phía máy chủ qua change request, chưa thêm endpoint/trường ở đây |
| UI-17 | Cư dân hết quan hệ ở căn A nhưng còn căn B: vào lịch sử căn A thế nào, đúng phạm vi nào? | Vào từ Thêm → Lịch sử, chọn căn đã hết; phạm vi do nhánh `history.read_own` của Policy (security §3 bước 6) quyết định, giao diện chỉ hiển thị phần máy chủ trả; cần ca kiểm: dùng căn B hiện hành và xem lịch sử A không lẫn dữ liệu |
| UI-18 | Bộ nhớ đệm idempotency của `POST /access-passes` có giữ phản hồi chứa mã QR không (bảo mật của toàn bộ phản hồi, không chỉ bảng `access_pass`)? | Đã chốt 13/11/2026 (PR #175): cache idempotency không giữ mã; body lưu đã lược `token`, replay dựng lại bằng HMAC. Giữ UI-07 (hiển thị một lần) |

---

## 12. Mục chưa duyệt (không đưa vào như yêu cầu)

MFA/TOTP (không có màn hình mã xác thực; thêm khi được duyệt) · Web Push (§9) · nhà cung cấp và ngân sách LLM, Payload Approval Policy (chỉ hiển thị cờ `external_llm = L0`) · khóa QR theo số lần quét sai (§7.3) · RPO/RTO (không màn hình sao lưu/khôi phục; NFR-12 chỉ là giữ chỗ) · FR cho Kill Switch ngoài FR-AI-16 đã có trong SRS rev.1 · mọi thay đổi ngoài SRS.

---

## 13. Truy vết

- **Vai trò → màn hình:** §2 và §4 (mỗi dòng luồng có vai trò, màn hình, endpoint, FR/NFR, SC).
- **Endpoint → màn hình:** mọi endpoint ở §4 nằm trong api-contract §8; endpoint không có màn hình riêng (hạ tầng): `GET /health`, `GET /ready`, `POST /iot/events`, `GET /jobs/{id}` (dùng ở màn tiến độ), `POST /files`/`GET /files/{id}` (thành phần dùng chung).
- **Lỗi → giao diện:** §5 phủ mọi `code` trong api-contract §3 và các mã ở §9 (`CAPACITY_FULL`, `REFERENCE_REQUIRED`, `RESIDENCY_AMBIGUOUS`, `NOT_APPROVED`).
- **NFR:** NFR-01 (UF-R1, QT), NFR-02 (§1 U1), NFR-03 (§7.3), NFR-04 (U7, §3.5), NFR-05 (U4), NFR-06 (§1), NFR-08 (§1), NFR-13 (§8), NFR-12/RPO/RTO không có màn hình.
- **SC chính:** SC-109 (phân quyền → §2, UF-R1, UF-T1), SC-203/204/206/207/208 (§7, §8), SC-407/422 (UF-R7, UF-K2), SC-411 (UF-B10, không có nút sửa/xóa), SC-423 (UF-B2).
- **FR không có màn hình riêng:** danh sách chính xác do `scripts/fr_matrix.py` sinh ra ở [fr-design-matrix-v0.1](fr-design-matrix-v0.1.md) (hiện chỉ FR-AI-04, FR-SIM-01, FR-SIM-02). Các FR dưới đây là quy tắc hoặc tính toán phía máy chủ nhưng vẫn được nêu ở luồng liên quan: FR-AUTH-04, FR-AUTH-05 (quy tắc Policy, hiển thị ở §3), FR-FEE-02/03/04/10 (tính toán), FR-AUD-01/02/06 (ghi nhật ký/retention), FR-SIM-01 và FR-SIM-02 (simulator, ingest bằng khóa dịch vụ), FR-AI-04, FR-AI-06 (nằm sau màn hình đã nêu), FR-MNT-08 nằm trong KY-03.

---

## 14. Checkpoint

- *Đã xong:* bản đồ vai trò → màn hình (§2); quy ước chung (§3); luồng theo vai trò (§4) kèm endpoint/FR/NFR/SC; ánh xạ mã lỗi (§5); 11 wireframe văn bản (§6); quét QR hai bước (§7); ngoại tuyến/nhập bù (§8); PWA (§9); lựa chọn kỹ thuật PROPOSAL (§10); Open Questions UI-01…UI-15.
- *Quyết định:* không có APPROVED mới. Phong cách UX/UI là ASSUMPTION mặc định. Web Push ghi CHƯA DUYỆT.
- *Chưa làm / không chắc:* chưa chạy PoC (Vite+PWA, QR trên iPhone/Android, camera PWA iOS); thân yêu cầu của `POST /gate/backfill` và `POST /access-passes` chưa có trong api-contract; chưa vẽ mockup đồ họa (ngoài phạm vi, K1); chưa kiểm trực tiếp trang caniuse/WebKit ngoài kết quả tìm kiếm.
- *Phát hiện cho tài liệu trước (chưa sửa ở PR này):* (1) api-contract chưa có biểu diễn nguyên nhân kiểm tra do máy chủ xác minh cho quyết định `deny` (UI-03) và chưa nối nhập bù với lệnh gốc (UI-16); (2) thiếu thân `POST /gate/backfill`, `POST /access-passes` (UI-04, UI-07); (3) thiếu quy ước `Cache-Control` cho API (UI-08); (4) thiếu endpoint tổng hợp việc chờ duyệt (UI-02).
- *Sửa theo review Codex (30/10/2026, snapshot 6630268):* UI-RV-01 (High): thêm trạng thái CHƯA RÕ và đối soát trước khi nhập bù (§3.9, §5, §7.2, §8, UI-16); UI-RV-02 (Medium): đăng nhập lại gắn với người ban đầu, đổi tài khoản thì xóa nháp (§3.8, §9); UI-RV-03 (Low): `RS-21` → `RS-23` (§2, UF-R11, UI-17). UI-03 giữ `deny`, làm rõ giới hạn. Chờ Codex re-check.
- *Bước tiếp:* Codex review `ui-flows` (worktree riêng theo AGENTS.md); sau đó người dùng quyết định Gate 3. Không bắt đầu TASK-008 khi chưa có "APPROVED Gate 3".
