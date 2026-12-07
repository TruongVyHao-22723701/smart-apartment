# Tiêu chí thành công & Kế hoạch đánh giá — v0.1 (TASK-004)

**Trạng thái:** DRAFT — NOT APPROVED · **Ngày:** 18/10/2026
**Đầu vào:** [process-catalog v0.1](process-catalog-v0.1.md) · [boundary v0.1](business-domain-and-boundary-v0.1.md) (§13–§16) · [proposal](../../research/proposal/de-xuat-pham-vi-v1.md) §3.3, §4.3 · [decision-log](../../research/decision-log.md) (D-009…D-030).
**Không phải** SRS/ERD/API/kiến trúc/code. Không sinh dữ liệu ở bước này, chỉ mô tả.

> **Điều quan trọng phải nêu trong luận văn (D-029, H-12):** khoa **không có rubric** cụ thể; toàn bộ tiêu chí dưới đây do nhóm **tự xác định** theo cách làm BA → phân tích → thiết kế → prototype có kiểm chứng. Nhóm 2 người, thời gian còn lại chưa biết (D-013: không tự cắt phạm vi).

Nhãn: SOURCE CLAIM · ASSUMPTION · PROPOSAL · USER DECISION. **Mọi con số ngưỡng ở đây là PROPOSAL/giữ chỗ**, cần giảng viên hoặc bạn xác nhận (xem §10).

---

## 1. Nguyên tắc đánh giá

| # | Nguyên tắc | Cơ sở |
|---|---|---|
| E1 | Ba cấp tiêu chí: **cấp đợt** (tài liệu này, SC-xx) → **cấp yêu cầu** (AC-xx Given/When/Then ở SRS, TASK-005) → **cấp lát** (nghiệm thu từng `slice-NN`, TASK-009). Cấp dưới phải suy ra được cấp trên | workflow §4b |
| E2 | Mỗi chức năng trong phạm vi có ít nhất một tiêu chí kiểm chứng được và **bằng chứng** (log, ảnh chụp, báo cáo test) | TASK-004 tiêu chí xong |
| E3 | Mỗi chỉ số AI có **baseline**; so sánh với baseline, không báo một con số "độ chính xác hệ thống" | proposal §4.3, §4.3 quy tắc chung |
| E4 | Tách dữ liệu **tổng hợp / công khai / thật đã ẩn danh**; tách tập học–thử theo thời gian, tránh câu gần trùng | proposal §4.3 |
| E5 | Mô phỏng không chứng minh thiết bị/mạng thật (IoT, barrier, offline) — ghi rõ phạm vi kết luận | D-012; H-07, H-08 |
| E6 | Thành công **nghiệp vụ trước, AI sau**: Đợt 1 phải đạt trước khi đánh giá AI | proposal §6, §3.3 |
| E7 | Mọi thao tác có ảnh hưởng tiền/quyền ra vào/chỉ số phải có **xác nhận người** và nhật ký | proposal §5.4 |
| E8 | Không dùng PII thật trong repo và demo; dữ liệu tổng hợp gắn nhãn | D-022; BA-14 |

---

## 2. Tiêu chí theo đợt (proposal §3.3)

Cột "Cách kiểm chứng": **T** = test tự động · **S** = kịch bản demo thủ công có người chấm · **R** = rà soát tài liệu/log. "Ưu tiên cắt" theo D-013: chỉ cắt khi người dùng yêu cầu.

### 2.1. Đợt 1 — Lõi (L1–L9, V1, U1 tạm xếp sau V1) — **không cắt**

| ID | Tiêu chí | Quy trình | Cách | Bằng chứng |
|---|---|---|---|---|
| SC-101 | **Vòng nghiệp vụ khép kín chạy được:** cư dân → chỉ số nước → thông báo phí → ghi thu → báo cáo nợ (DEMO-01) | P-01…P-05 | S | Kịch bản + ảnh/log |
| SC-102 | Quan hệ cư trú có hiệu lực theo thời gian; kết thúc giữ lịch sử; kết thúc **tự thu hồi** quyền app/QR/thẻ (BR-102, BR-106, BR-607) | P-01 | T | Test + dữ liệu trước/sau |
| SC-103 | **Chặn số giảm** chỉ số nước; ngoại lệ thay đồng hồ cần lý do và duyệt (BR-201, EX-201/202) | P-02 | T | Test ca âm |
| SC-104 | Thông báo phí tính đúng theo biểu phí cấu hình (phí quản lý, xe, nước bậc giá); mỗi khoản một dòng (BR-302…305) | P-03 | T | So kết quả tính tay trên bộ ví dụ (§7) |
| SC-105 | Luồng duyệt lập–duyệt khác người; BQT duyệt bật/tắt được; thông báo đã phát hành bị khóa (BR-307, 308, 309) | P-03 | T + S | Test quyền + kịch bản |
| SC-106 | Ghi thu thủ công có chứng từ; gạch nợ **từng phần**; đóng thiếu/dư xử lý đúng (BR-401, 403) | P-04 | T | Test các ca EX-401…407 |
| SC-107 | **Không xóa/sửa** giao dịch đã ghi; mọi sai sót qua điều chỉnh/đảo có lý do, người duyệt (BR-406, 503) | P-04, P-05 | T | Test cố sửa/xóa bị từ chối |
| SC-108 | Hủy thông báo chỉ khi chưa có thu; đã có thu thì điều chỉnh (BR-501, 502) | P-05 | T | Test hai nhánh |
| SC-109 | Phân quyền theo vai trò × tòa/căn × quan hệ hiệu lực (L2): cư dân **không xem được** dữ liệu căn khác; BQT không sửa dữ liệu vận hành (§4) | P-01…P-16 | T | Ma trận kiểm thử quyền |
| SC-110 | Phản ánh → phân công → xử lý → xác nhận → đóng → mở lại; hạn xử lý và cảnh báo quá hạn (BR-706, 707) | P-06 | T + S | Test + DEMO-02 |
| SC-111 | Ca khẩn đi luồng riêng, **không phụ thuộc AI** (BR-711) | P-07 | T | Test khi AI tắt |
| SC-112 | Lịch bảo trì sinh công việc đến hạn; checklist kèm ảnh bắt buộc; BQT duyệt kế hoạch bật/tắt (BR-721…726) | P-08 | T + S | Test + DEMO-03 (phần không QR) |
| SC-113 | Thông báo theo phạm vi tòa/tầng/căn; lưu trạng thái gửi/nhận/đọc **riêng**; PII chỉ gửi đến người liên quan (BR-731…733) | P-09 | T | Test phạm vi + trạng thái |
| SC-114 | Nhật ký bất biến cho thao tác trong BR-782; báo cáo công nợ aging, ticket quá hạn, chỉ số bất thường, bảo trì quá hạn xuất được (BR-781, 783, 787) | P-14 | T + R | Log + file báo cáo |
| SC-115 | Đăng ký xe/thẻ: đăng ký–duyệt–ngừng; thẻ Cấp/Khóa/Mất ở mức bản ghi; số xe theo loại vào phí xe (BR-601…607) | P-15 | T | Test + SC-104 |
| SC-116 | Đặt tiện ích: xác nhận tự động, quota, thời gian đệm, chống chồng lịch phía máy chủ; không tính phí; không chặn vì nợ (BR-791…798) | P-16 | T | Test đồng thời (SC-407) |
| SC-117 | Cấu hình (biểu phí, hạn, ngưỡng, quota, danh mục tiện ích) có **ngày hiệu lực**, không gắn cứng trong mã (BR-205, 310, 794) | P-02, P-03, P-16 | R + T | Rà mã/cấu hình + test đổi hiệu lực |

### 2.2. Đợt 2 — QR (Q1–Q3) + U1 hoàn chỉnh — **Q1, Q2 không cắt**

| ID | Tiêu chí | Quy trình | Cách | Bằng chứng |
|---|---|---|---|---|
| SC-201 | Quét QR checkpoint chỉ mở **đúng checklist đúng thiết bị đang được giao**; sai người/thiết bị/ca bị từ chối và ghi log (BR-724, EX-721) | P-08 | T | Test + DEMO-03 |
| SC-202 | QR khách/shipper: hết hạn, hết lượt, thu hồi, sai cổng bị chặn; dùng lại sau hết lượt bị chặn (BR-741, EX-741) | P-10 | T | Test từng ca |
| SC-203 | **Hai bảo vệ quét cùng QR cùng lượt cuối: chỉ một thành công** (kiểm thử đồng thời) (EX-742) | P-10 | T | Test song song (§4.3) |
| SC-204 | Chiều vào kiểm soát lượt; chiều ra chỉ ghi nhận (BR-742) | P-10 | T | Test |
| SC-205 | Chuyển đồ/thi công: yêu cầu → BQL duyệt → QR theo ngày; thu hồi có hiệu lực ngay (BR-744, 748) | P-10 | T + S | DEMO-04 |
| SC-206 | Màn hình bảo vệ (giả lập): quét, xác nhận, từ chối có lý do; không điều khiển barrier/thiết bị (BR-746; D-010) | P-10 | S | DEMO-04 |
| SC-207 | Mất mạng giả lập tại chốt: ghi bù và đánh dấu "nhập bù" (EX-743) | P-10 | S | Kịch bản + log |
| SC-208 | Rủi ro **chụp lại QR** được giảm bằng hạn ngắn, giới hạn lượt, thu hồi (BR-747) và được **nêu rõ là còn tồn tại** trong luận văn | P-10 | R | Mục hạn chế |

### 2.3. Đợt 3 — AI A1–A3 (chỉ số ở §5)

| ID | Tiêu chí | Quy trình | Cách | Bằng chứng |
|---|---|---|---|---|
| SC-301 | A1 chạy cùng baseline từ khóa; hệ thống **vẫn chạy khi AI tắt**; gợi ý kèm độ tin cậy, người quyết định cuối (BR-751…753) | P-11 | T | Test bật/tắt AI |
| SC-302 | A1 đạt chỉ số §5.1 so với baseline | P-11 | T | Báo cáo đánh giá |
| SC-303 | A2 trả lời **kèm nguồn**; từ chối đúng khi thiếu căn cứ; không rò dữ liệu căn khác (BR-761…763) | P-12 | T | Báo cáo §5.2 |
| SC-304 | A3 gắn cờ "cần kiểm tra", **không** gọi là rò rỉ; thiếu lịch sử thì không tính (BR-772, 773) | P-13 | T | Báo cáo §5.3 |
| SC-305 | Không có PII gửi ra dịch vụ ngoài khi dùng AI (BR-754, 767; D-022) | P-11, P-12 | R + T | Kiểm tra nội dung gọi ra |

### 2.4. Đợt 4 — OCR (A4) — **sau A1–A3**

| ID | Tiêu chí | Cách | Bằng chứng |
|---|---|---|---|
| SC-401 | OCR đọc số từ ảnh; **người xác nhận trước khi lưu**; nhập tay (L4) luôn dùng được làm dự phòng | T + S | Test + DEMO-01 biến thể |
| SC-402 | Không lưu số sai chưa xác nhận | T | Test |
| SC-403 | Đạt chỉ số §5.4 trên bộ ảnh đã kiểm kê; có giấy phép dùng ảnh và mô hình (A05) | R | Bảng kiểm kê + báo cáo |
| SC-404 | Điều kiện bắt đầu: **100–200 ảnh có quyền sử dụng**; nếu không có thì A4 **không đánh giá** và ghi rõ vì sao | R | Bảng kiểm kê |

### 2.5. Đợt 5 — IoT giả lập — **cắt đầu tiên nếu thiếu thời gian**

| ID | Tiêu chí | Cách | Bằng chứng |
|---|---|---|---|
| SC-501 | **CUT (D-117)** · Simulator phát sự kiện **lặp, trễ, mất kết nối**; hệ thống có cơ chế **chống tạo trùng** theo định danh sự kiện (EX-713) | T | Test chuỗi sự kiện |
| SC-502 | **CUT (D-117)** · Dữ liệu gắn `nguồn = giả lập`; không dùng để kết luận thực tế (EX-774) | R | Dữ liệu mẫu |
| SC-503 | **CUT (D-117)** · Không có "bình thường" thay cho "không biết" khi thiết bị im lặng ([S13] §4.4) | T | Test im lặng |
| SC-504 | **CUT (D-117)** · Ghi rõ trong luận văn: simulator **không chứng minh** mạng/cảm biến thật | R | Mục hạn chế |

### 2.6. Mở rộng Đợt 3 — Phân tích vận hành và điện nước (CR-012, D-186, D-187)

Dữ liệu là **giả lập** (D-116, D-022); các tiêu chí dưới đây kiểm tính đúng của phép tính và phạm vi xem, không kiểm chất lượng dự báo trên dữ liệu thật.

| ID | Tiêu chí | Quy trình | Cách | Bằng chứng |
|---|---|---|---|---|
| SC-601 | Hồ sơ dự án, tòa, căn đầy đủ thuộc tính; mọi hàng mang nhãn nguồn dữ liệu khác `real`; không họ tên, số điện thoại hay địa chỉ thật (FR-ANL-01; D-022) | P-14 | T + R | Truy vấn hồ sơ + rà seed |
| SC-602 | Dashboard tổng quan: mỗi thẻ có mốc kỳ trước và cùng kỳ năm trước; số nước tòa bằng tổng các căn; phản hồi không có tên người (FR-ANL-02; BR-784) | P-13, P-14 | T | Test API và e2e dashboard |
| SC-603 | Cư dân chỉ xem căn mình (căn khác bị 403); có so sánh, hạng và câu giải thích theo mẫu; báo rò rỉ tạo phản ánh có số liệu (FR-ANL-03; BR-763) | P-13 | T | Test API + e2e |
| SC-604 | Điện không xuất hiện trong thông báo phí, công nợ; giao diện ghi "giả lập, không tính phí" (FR-ANL-04) | P-03 | T + R | Test + rà giao diện |
| SC-605 | Bảng bất thường khớp nhãn chèn của dữ liệu giả lập; tạo phiếu từ cờ không trùng; Kỹ thuật chỉ thấy tòa được giao (FR-ANL-05, 06; BR-773) | P-13 | T | Test API + e2e |
| SC-606 | Báo cáo phân tích (notebook): precision, recall, F1 của luật A3 so với baseline "gấp đôi kỳ trước"; MAE dự báo chia theo thời gian so với naive và seasonal naive; **nêu rõ cỡ mẫu nhỏ và dữ liệu giả lập** | P-13 | R | `ml/sim/analysis.html` |

---

## 3. Kịch bản demo end-to-end

Chạy trên dữ liệu tổng hợp 2 tòa (§7). Mỗi kịch bản có người đóng vai, kết quả mong đợi và bằng chứng. Là **đầu vào của sequence diagram ở TASK-005b** và của AC ở TASK-005.

| ID | Kịch bản | Vai | Kết quả mong đợi | Đợt |
|---|---|---|---|---|
| DEMO-01 | **Một kỳ phí trọn vẹn:** khai báo cư dân → nhập chỉ số nước (có ảnh) → phát hiện số giảm → lập thông báo phí → BQL duyệt → (BQT duyệt) → phát hành → cư dân xem → ghi thu thiếu → còn nợ → nhắc nợ → báo cáo công nợ | A-05, A-08, A-06, A-04, A-13, A-01 | SC-101, 103…108, 113, 114 | 1 |
| DEMO-02 | **Phản ánh đến đóng, có mở lại:** cư dân gửi → phân loại (có/không A1) → giao kỹ thuật → sửa → cư dân từ chối → mở lại → đóng; một ca khẩn đi luồng riêng | A-01, A-05, A-10, A-08 | SC-110, 111, 301 | 1, 3 |
| DEMO-03 | **Bảo trì theo lịch với QR:** kế hoạch được duyệt → đến hạn sinh việc → quét QR → checklist + ảnh → phát hiện lỗi → ticket liên kết; thử người sai ca bị từ chối | A-08, A-04, A-13 | SC-112, 201 | 1, 2 |
| DEMO-04 | **Ra vào:** cư dân tạo QR khách; bảo vệ quét lượt 1 thành công; lượt hết bị chặn; thu hồi; chuyển đồ cần duyệt; quét đồng thời | A-01, A-09, A-05 | SC-202…207 | 2 |
| DEMO-05 | **Đặt tiện ích:** đặt sân; đặt trùng slot bị chặn; hết quota; hủy trả quota; tiện ích đóng bảo trì hủy lượt | A-01, A-05 | SC-116, 407 | 1/2 |
| DEMO-06 | **Điều chỉnh sau phát hành:** phát hiện sai đơn giá; chưa thu → hủy và phát hành thay thế; đã thu → bút toán điều chỉnh; tra nhật ký | A-06, A-04, A-13 | SC-107, 108, 114 | 1 |
| DEMO-07 | **Chuyển nhà giữa kỳ:** kết thúc quan hệ → quyền app/QR/thẻ thu hồi → quan hệ mới → nợ vẫn gắn căn | A-05, A-04 | SC-102, 115 | 1 |
| DEMO-08 | **A2 và A3:** hỏi nội quy có nguồn; câu hỏi ngoài tài liệu bị từ chối; hỏi dữ liệu căn khác bị từ chối; chuỗi chỉ số bất thường gắn cờ | cư dân, A-08 | SC-303, 304 | 3 |
| DEMO-09 | **CUT (D-117)** · **IoT giả lập (nếu làm):** phát sự kiện trùng/trễ/mất; không tạo trùng | simulator | SC-501…503 | 5 |
| DEMO-10 | **Phân tích vận hành (CR-012):** BQL mở dashboard tòa A kỳ 2026-11, thấy thất thoát tăng, bấm vào căn bất thường, tạo phiếu kiểm tra (bấm lần hai không tạo thêm); cư dân căn đó mở "Điện nước của tôi" và báo rò rỉ | A-04, A-01 | SC-602, 603, 605 | 3 |

---

## 4. Tiêu chí phi chức năng và bảo mật (chọn lọc, mức OWASP ASVS — proposal §4.1)

Không tuyên bố đạt chứng nhận. Chọn các nhóm phù hợp prototype; mỗi mục có cách kiểm.

### 4.1. Phân quyền (ma trận kiểm thử quyền — SC-109)

| Vai trò | Phải làm được (mẫu) | Phải **bị chặn** (mẫu) |
|---|---|---|
| Cư dân (chủ/thuê/thành viên) | Xem phí–công nợ–ticket của **căn mình** theo quan hệ hiệu lực; tạo QR khách; đặt tiện ích | Xem căn khác; xem sau khi quan hệ kết thúc (kỳ mới); sửa thông báo phí |
| Kế toán | Lập thông báo phí, ghi thu | Tự duyệt thông báo mình lập (BR-308); sửa giao dịch đã ghi |
| Trưởng/phó BQL | Duyệt phát hành, điều chỉnh, quan hệ cư trú | Sửa nhật ký |
| BQT | Duyệt L3/L5/L7 (bật); xem báo cáo tổng hợp | Sửa dữ liệu vận hành; xem PII chi tiết ngoài phạm vi duyệt |
| Kỹ thuật | Ghi/kiểm chỉ số; xử lý work order | Phát hành phí; quan hệ cư trú |
| Bảo vệ | Quét QR; tra cứu xe/thẻ | Sửa quan hệ cư trú; xem công nợ |
| Quản trị hệ thống | Cấu hình, tài khoản, nội dung FAQ | Xem/sửa giao dịch tài chính (mặc định) — ASSUMPTION |

Kiểm thử: với mỗi vai trò × mỗi nhóm thao tác, có test "được" và "bị chặn"; chấp nhận khi **không có** ca bị chặn nào đi qua. PROPOSAL (ma trận chính thức ở SRS).

### 4.2. Nhật ký, dữ liệu, tiền tệ

| ID | Tiêu chí | Cách |
|---|---|---|
| SC-411 | Nhật ký ghi đủ trường (BR-781), không sửa/xóa được qua giao diện hoặc API | T |
| SC-412 | Giá trị tiền dùng số thập phân/đồng nguyên không sai số làm tròn; VND, múi giờ Asia/Ho_Chi_Minh; tiếng Việt có dấu | T |
| SC-413 | Dữ liệu cá nhân: biển số, tên, SĐT chỉ hiển thị theo vai trò; xuất báo cáo không chứa PII thừa | T + R |
| SC-414 | Không dữ liệu thật trong repo; dữ liệu mẫu gắn nhãn tổng hợp | R |

### 4.3. Đồng thời và toàn vẹn

| ID | Tiêu chí | Cách |
|---|---|---|
| SC-421 (≡ SC-203) | QR: N yêu cầu quét đồng thời cùng QR còn k lượt → đúng k thành công | T (song song) |
| SC-407 | Đặt tiện ích: N người đặt cùng slot sức chứa 1 → đúng 1 thành công | T |
| SC-422 | Ghi thu hai lần cùng tham chiếu → cảnh báo trùng (EX-404) | T |
| SC-423 | Thông báo phí đã phát hành bị khóa; sửa trực tiếp bị từ chối (BR-309) | T |

### 4.4. Hiệu năng (chỉ ở mức demo — ASSUMPTION)

| ID | Tiêu chí | Giữ chỗ |
|---|---|---|
| SC-431 | Phát hành 1 kỳ cho toàn bộ căn trong dữ liệu 2 tòa | Hoàn tất trong thời gian chấp nhận được khi demo (giữ chỗ ≤ 60 giây); không là yêu cầu vận hành thật |
| SC-432 | Thao tác thường ngày (xem, quét QR) | Phản hồi cảm nhận tức thời (giữ chỗ ≤ 2 giây) |

---

## 5. Đánh giá AI — chỉ số, baseline, dữ liệu

Quy tắc chung (E3, E4): chỉ số **riêng từng chức năng**; baseline bắt buộc; không gộp một con số; báo cáo kèm cỡ mẫu và loại dữ liệu (tổng hợp/công khai/thật).

### 5.1. A1 — Phân loại phản ánh

| Mục | Nội dung |
|---|---|
| Chỉ số | **Macro-F1** theo nhóm; **recall ca khẩn cấp (quan trọng nhất)**; tỷ lệ người sửa gợi ý |
| Baseline | Quy tắc từ khóa |
| Dữ liệu | Bộ phản ánh tiếng Việt **tự soạn và gán nhãn** (không có tập chung cư công khai — §13.2 boundary); tách theo thời gian; có tập riêng ca khẩn; loại câu gần trùng giữa học và thử |
| Tiêu chí đạt (PROPOSAL, giữ chỗ) | Recall khẩn **không thấp hơn baseline** và không có ca khẩn bị chặn bởi AI; macro-F1 **cải thiện so với baseline** hoặc nêu rõ không cải thiện và nguyên nhân. Ngưỡng tuyệt đối do nhóm/giảng viên đặt sau khi biết cỡ dữ liệu |
| Ghi chú | Kết luận về A1 chỉ áp dụng cho dữ liệu tự soạn; không suy ra hiệu quả thực tế |

### 5.2. A2 — Hỏi đáp có trích dẫn

| Mục | Nội dung |
|---|---|
| Chỉ số | **Recall@K**, **MRR** (truy xuất); tỷ lệ trả lời đúng nguồn; tỷ lệ **từ chối đúng** câu không có đáp án; tỷ lệ **rò dữ liệu căn khác** |
| Baseline | Tìm kiếm từ khóa trong tài liệu |
| Dữ liệu | Bộ tài liệu nội quy/FAQ mẫu (tự soạn, có ngày hiệu lực) + bộ câu hỏi có đáp án, có câu **không có đáp án**, có câu hỏi **về dữ liệu căn khác** |
| Tiêu chí đạt | **Rò dữ liệu căn khác = 0** trong bộ thử (điều kiện cứng); từ chối đúng không thấp hơn baseline; Recall@K cải thiện hơn baseline hoặc nêu lý do |

### 5.3. A3 — Bất thường chỉ số nước

| Mục | Nội dung |
|---|---|
| Chỉ số | Precision, recall trên sự cố **đã gán nhãn**; **số cảnh báo giả mỗi căn mỗi kỳ** |
| Baseline | Ngưỡng cố định (ví dụ tăng >200%) — chỉ là baseline thử |
| Dữ liệu | **Chuỗi tiêu thụ tổng hợp có nhãn** (§7): số giảm, 0 kéo dài, nhảy đột ngột, rò rỉ rỉ rả, thay đồng hồ, căn trống; dữ liệu công khai chỉ để kiểm chéo (boundary §13.1) |
| Tiêu chí đạt | Cải thiện precision hoặc recall so với baseline **mà không tăng cảnh báo giả đáng kể**; thiếu lịch sử thì **không tính** (không báo cảnh giả) |
| Ghi chú | Nhãn "cần kiểm tra", không phải kết luận rò rỉ |

### 5.4. A4 — OCR số đồng hồ nước (đợt 4)

| Mục | Nội dung |
|---|---|
| Chỉ số | Tỷ lệ **khớp đúng toàn chuỗi**; tỷ lệ phải sửa; **không lưu số sai mà không xác nhận** |
| Baseline | Nhập tay (đo thời gian và lỗi) |
| Dữ liệu | **100–200 ảnh có quyền sử dụng**; kiểm kê giấy phép; nếu không đủ thì không đánh giá (SC-404) |
| Tiêu chí đạt | Số chưa xác nhận **không bao giờ** được lưu (điều kiện cứng); khớp đúng/thời gian báo cáo so với nhập tay |

---

## 6. Đo "tối ưu quy trình" (boundary §15)

**Giới hạn (H-07):** không có BQL để quan sát trước/sau; đo trên **mô phỏng**. Kết luận chỉ là "chứng minh khả thi trên dữ liệu mô phỏng", không phải hiệu quả vận hành thật.

| Chỉ số | Cách đo | Baseline "công cụ văn phòng" | Quy trình |
|---|---|---|---|
| Số bước thủ công để hoàn thành một tác vụ | Đếm bước theo mô tả quy trình as-reported (S01/S02) so với bước trong hệ thống (từ process-catalog) | Mô tả từ S01 B3–B10, S02 L65–70 (SOURCE CLAIM) | P-02…P-05 |
| Thời gian hoàn thành tác vụ | 2 thành viên làm cùng bộ ví dụ (§7) trên **bảng tính mẫu** và trên **hệ thống**; ≥ 3 lần mỗi người; ghi thời gian | Bảng tính tự dựng theo mô tả khảo sát (nêu rõ do nhóm dựng, ASSUMPTION) | P-03, P-04 |
| Số lỗi được hệ thống chặn/phát hiện | Bộ dữ liệu **có lỗi chèn sẵn** (số giảm, trùng ghi thu, sai căn): bao nhiêu lỗi bị bắt so với bảng tính | Bảng tính không kiểm tra | P-02, P-04 |
| Thời gian tạo báo cáo nợ | Đo từ dữ liệu có sẵn đến báo cáo | Lập thủ công từ bảng tính | P-04 |
| Tính đúng sau điều chỉnh | Số khoản phải thu/dư sau điều chỉnh khớp tính tay | — | P-05 |
| Thời gian vòng đời ticket mô phỏng | Chạy kịch bản có trạng thái; so với phiếu giấy mô tả | S02 L315–337 | P-06 |
| Độ phủ/trạng thái đọc thông báo | Số người nhận được/đọc trong mô phỏng | Thông báo giấy (không có trạng thái) | P-09 |

Chấp nhận (PROPOSAL): mỗi chỉ số có **giá trị đo được và phương pháp ghi lại**; không yêu cầu mức cải thiện cụ thể, nhưng **nêu trung thực** nếu không cải thiện.

---

## 7. Mô tả bộ dữ liệu tổng hợp cần có (chưa sinh)

| Bộ | Nội dung | Tham số (giữ chỗ) | Dùng cho |
|---|---|---|---|
| DS-1 Cấu trúc | 2 tòa; số tầng, số căn/tầng, diện tích, loại căn; mã căn | 2 tòa × (tầng, căn/tầng) tham số hóa; vài chục đến vài trăm căn | Mọi SC |
| DS-2 Cư dân | Cá nhân giả (tên, SĐT giả), quan hệ cư trú (chủ/thuê/ở cùng), chuyển nhà giữa kỳ, nhiều căn/người | Tỷ lệ thuê, tỷ lệ biến động (giữ chỗ) | SC-102, DEMO-07 |
| DS-3 Biểu phí | Phí quản lý/m², phí xe theo loại, bậc nước, hạn thanh toán, ngày hiệu lực | Giá trị giả định gắn nhãn | SC-104 |
| DS-4 Chỉ số nước | Chuỗi nhiều kỳ theo căn; ảnh giả (hoặc ảnh tự chụp có đồng ý); lỗi chèn: số giảm, 0 kéo dài, nhảy, thay đồng hồ, căn trống, thiếu chỉ số | Số kỳ ≥ 12 (giữ chỗ) | SC-103, A3, SC-401 |
| DS-5 Giao dịch | Thu đủ/thiếu/dư, chuyển khoản không nội dung, trùng, ghi nhầm căn | Tỷ lệ lỗi chèn | SC-106, 107 |
| DS-6 Ticket | Phản ánh tiếng Việt, nhóm, mức khẩn, ca khẩn; **tự soạn** | Cỡ mẫu theo nhóm (giữ chỗ vài trăm) | A1 |
| DS-7 Tài liệu FAQ | Nội quy mẫu có ngày hiệu lực; bộ câu hỏi (có/không đáp án, rò căn khác) | — | A2 |
| DS-8 Xe/thẻ, tiện ích, QR | Xe theo loại, thẻ, danh mục tiện ích (người dùng cung cấp sau), lượt QR | — | SC-115, 116, 202 |
| DS-9 Sự kiện IoT giả lập | Chuỗi có lặp/trễ/mất | — | SC-501 |

Nguyên tắc: mọi bộ gắn nhãn `tổng hợp`; tách riêng dữ liệu thật đã ẩn danh nếu BQL có (H8); **không PII thật**; sinh dữ liệu là việc ở giai đoạn thực hiện.

---

## 8. Điều kiện hoàn thành (Definition of Done) và cắt phạm vi

### 8.1. Hoàn thành từng đợt

| Đợt | Điều kiện | Bằng chứng tối thiểu |
|---|---|---|
| 1 | SC-101…117 đạt; DEMO-01, 02(phần không AI), 03(không QR), 05, 06, 07 chạy được; ma trận quyền không lọt | Báo cáo test + biên bản demo |
| 2 | SC-201…208 đạt; DEMO-03, 04 chạy; kiểm thử đồng thời đạt | Báo cáo test song song |
| 3 | SC-301…305 đạt; §5.1–5.3 có số liệu so baseline; rò dữ liệu = 0 | Báo cáo đánh giá AI |
| 4 | SC-401…404 (hoặc ghi rõ không làm vì thiếu ảnh hợp lệ) | Bảng kiểm kê ảnh |
| 5 | SC-501…504 | Báo cáo simulator |
| 3 (mở rộng, CR-012) | SC-601…606; DEMO-10 chạy được trên dữ liệu giả lập | Test + notebook HTML |

### 8.2. Cắt phạm vi khi thiếu thời gian (D-013: chỉ cắt khi người dùng yêu cầu)

Thứ tự đề xuất (từ boundary §14.3, proposal §3.3): **IoT → A4 → A3 → A2 → U1 → Q3 → A1**. **Không cắt:** L1–L9, V1, Q1, Q2. Khi cắt một đợt: ghi vào decision-log, cập nhật SC bị bỏ (không xóa, đánh dấu "không thực hiện") và đưa vào hạn chế luận văn. Mỗi đợt phải **chạy được độc lập** để cắt không làm hỏng đợt trước (E6).

Với nhóm 2 người và chưa biết thời gian, đề xuất **mốc kiểm tra**: sau Đợt 1 (nghiệp vụ lõi chạy + DEMO-01…07) bạn quyết định tiếp tục Đợt 2–3 hay chỉ hoàn thiện đợt đã có.

---

## 9. Truy vết nhanh

| Quy trình | Tiêu chí |
|---|---|
| P-01 | SC-102, 109 · DEMO-01, 07 |
| P-02 | SC-103, 401 · DEMO-01 |
| P-03 | SC-104, 105, 117, 604 · DEMO-01 |
| P-04 | SC-106, 107 · DEMO-01 |
| P-05 | SC-107, 108 · DEMO-06 |
| P-06 | SC-110 · DEMO-02 |
| P-07 | SC-111 · DEMO-02 |
| P-08 | SC-112, 201 · DEMO-03 |
| P-09 | SC-113 |
| P-10 | SC-202…208 · DEMO-04 |
| P-11 | SC-301, 302, 305 · DEMO-02 |
| P-12 | SC-303, 305 · DEMO-08 |
| P-13 | SC-304, 602, 603, 605, 606 · DEMO-08, 10 |
| P-14 | SC-114, 411, 601, 602 · DEMO-10 |
| P-15 | SC-115 |
| P-16 | SC-116, 407 · DEMO-05 |

Kiểm tra phủ: mọi P-01…P-16 có ít nhất một SC (bảng trên); mọi L1–L9, Q1–Q3, A1–A4, V1, U1, IoT giả lập có ít nhất một SC ở §2.

## 10. Mục mở và xác nhận cần có

| ID | Câu hỏi | Mặc định đang dùng |
|---|---|---|
| T-01 | Ngưỡng đạt tuyệt đối cho A1–A4 (macro-F1, recall, precision) | Chưa đặt; dùng "không thấp hơn/ cải thiện so baseline" + điều kiện cứng (rò = 0, số OCR chưa xác nhận không lưu, recall khẩn không giảm) |
| T-02 | Tiêu chí hiệu năng (SC-431/432) | Giữ chỗ ≤ 60 giây / ≤ 2 giây cho demo; không phải yêu cầu vận hành |
| T-03 | Cỡ dữ liệu tổng hợp (số căn, số kỳ, số ticket) | Tham số hóa, chốt ở thiết kế |
| T-04 | Giảng viên có yêu cầu thêm tiêu chí/định dạng báo cáo? | Chưa có rubric (D-029) |
| T-05 | Đo thời gian hai người trên bảng tính vs hệ thống — chấp nhận dùng làm bằng chứng tối ưu? | Có, nêu rõ là mô phỏng và do nhóm dựng bảng tính (H-07) |
| T-06 | Mốc kiểm tra sau Đợt 1 để quyết định tiếp (§8.2) | Có |
| T-07 | Danh mục tiện ích thật ảnh hưởng SC-116 | Người dùng cung cấp sau; tạm cấu hình |
| T-08 | Các mục O-11…O-20 của process-catalog chưa xác nhận; ảnh hưởng SC-110, SC-205, SC-116 | Mặc định, giá trị giữ chỗ |

## 11. Checkpoint TASK-004

- *Đã xong:* 5 đợt tiêu chí (48 SC), 9 kịch bản DEMO, ma trận kiểm thử quyền, tiêu chí đồng thời, chỉ số + baseline A1–A4, phương pháp đo tối ưu quy trình, mô tả 9 bộ dữ liệu tổng hợp, DoD và quy tắc cắt, truy vết P→SC.
- *Quyết định mới:* không có USER DECISION mới; mọi ngưỡng là PROPOSAL/giữ chỗ.
- *Chờ:* T-01…T-08; bạn duyệt tiêu chí (cuối giai đoạn BA).
- *Bước tiếp:* TASK-005 (SRS gọn + AC Given/When/Then) — **cần bạn cho phép gỡ D-002** trước khi bắt đầu.
