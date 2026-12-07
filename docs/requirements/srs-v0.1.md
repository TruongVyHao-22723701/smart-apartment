# Đặc tả yêu cầu hệ thống (SRS gọn) — v0.1 (TASK-005)

**Trạng thái:** APPROVED (Gate 1, 19/10/2026, D-036, D-039 bản PlantUML; mức nghiệp vụ, ASSUMPTION và SR-xx vẫn là mặc định) · **Ngày:** 18/10/2026
**Sửa đổi:** rev.6 — áp [CR-012](change-request-cr-012-v0.1.md) theo D-186, D-187 (07/12/2026): thêm §4.15 ANL (FR-ANL-01…06), ba dòng ở ma trận §3, điện giả lập chỉ để phân tích (§1), SR-15…SR-16. rev.5 — áp [CR-010](change-request-cr-010-v0.1.md) theo D-136 và D-156 (02/12/2026): NFR-04, C-6, SR-06 ghi khung bảo vệ dữ liệu cá nhân đã chọn, không tuyên bố tuân thủ. rev.4 — áp [CR-005](../design/cr-005-online-scope.md) theo D-116/D-117 (05/11/2026): khung "production-grade, online, dữ liệu tổng hợp"; FR-SIM-01…04 đánh dấu CUT. rev.3 — ô BQL hàng "Tạo QR khách/shipper" làm rõ quyền thu hồi theo D-099 (31/10/2026). rev.2 — NFR-12 đặt RPO/RTO theo D-098 (31/10/2026, USER DECISION). rev.1 — áp dụng [CR-001](change-request-cr-001-v0.1.md) ngày 19/10/2026 theo lệnh người dùng (D-061…D-077). Các mục CR-001 là USER DECISION; **không** phải phê duyệt Gate 3. Dòng có "(CR-001)" là nội dung mới/sửa; mục OPEN của CR-001 ghi ở §8 (SR-10…SR-14).
**Cơ sở cho phép:** D-031 (gỡ D-002 chỉ cho SRS + AC). **Chưa** kiến trúc, stack, ERD, API, code.
**Đầu vào:** [process-catalog](../analysis/process-catalog-v0.1.md) (P, BR, EX, ST) · [success-criteria](../analysis/success-criteria-v0.1.md) (SC, DEMO) · [boundary](../analysis/business-domain-and-boundary-v0.1.md) · [decision-log](../../research/decision-log.md) (D-009…D-032).
**Cấu trúc tham chiếu (PROPOSAL):** ISO/IEC/IEEE 29148 (mức chọn lọc) và ISO/IEC 25010 cho NFR; chưa đối chiếu văn bản chuẩn.

Nhãn: SOURCE CLAIM · ASSUMPTION · PROPOSAL · USER DECISION. Giá trị trong ngoặc đơn kiểu (7 ngày) là **giữ chỗ cấu hình**, không phải số liệu nghiệp vụ.

---

## 1. Mục đích, phạm vi, nguyên tắc

**Mục đích:** hệ thống thông tin quản lý vận hành một dự án chung cư (2 tòa trong demo), dùng chung một BQL; web cho BQL/kế toán/kỹ thuật/BQT, ứng dụng web/di động cho cư dân và bảo vệ. Sản phẩm production-grade, triển khai online, sẵn sàng pilot (D-116, CR-005); dữ liệu tổng hợp, không cư dân thật/PII thật (D-022). Phạm vi chức năng không đổi trừ IoT giả lập bị cắt (D-117). *(Trước rev.4: "Prototype học thuật, D-004".)*

**Trong phạm vi (đợt):** Đợt 1 L1–L9 + V1 + U1 · Đợt 2 Q1–Q3 · Đợt 3 A1–A3 · Đợt 4 A4 · ~~Đợt 5 IoT giả lập~~ **CUT** (D-117, CR-005; D-009…D-012, D-017, D-025).

**Ngoài phạm vi:** tiền điện sinh hoạt (D-014; điện chỉ được lưu giả lập để phân tích và cảnh báo, không tính phí, xem FR-ANL-04); thanh toán thẻ, ví điện tử, thu hộ, hoàn tiền tự động, hệ thống giữ tiền của cư dân (thu tiền thật qua chuyển khoản VietQR (SePay), tự ghi thu khi khớp, chế độ Live có kiểm soát theo D-166, nằm trong phạm vi theo CR-006); hóa đơn thuế, kế toán thuế, ERP; quỹ bảo trì, hội nghị, biểu quyết, công khai tài chính; marketplace, OTA, bảo hiểm, tiện ích bên ngoài; ANPR, nhận diện khuôn mặt, barrier/van/thang máy/thẻ vật lý; BMS/CCTV/Access Control thật; dự báo bảo trì, BIM; thay thế đăng ký cư trú nhà nước. (proposal §3.2E; boundary §5, §8.)

**Nguyên tắc ràng buộc yêu cầu (D-xxx, proposal §5):**
1. Multi-tòa ngay từ mô hình nghiệp vụ.
2. Phân quyền = vai trò × phạm vi × quan hệ hiệu lực; BQT ≠ BQL.
3. Tài chính **không xóa, chỉ đảo**.
4. QR và AI **không thay quyền người duyệt**; thao tác ảnh hưởng tiền/quyền ra vào/chỉ số cần người xác nhận.
5. "Đã gửi" ≠ "đã đọc"; không gửi nợ qua kênh không kiểm soát.
6. Tiếng Việt, VND, Asia/Ho_Chi_Minh; mọi giá trị phí/SLA/quota là **cấu hình có ngày hiệu lực**.

## 2. Quy ước và cách đọc

| Mã | Ý nghĩa |
|---|---|
| **FR-xxx-nn** | Yêu cầu chức năng theo module (RES, AUTH, CFG, FEE, MTR, PAY, TKT, EMG, MNT, QR, NTF, AMN, AUD, AI, OCR, SIM, ANL) |
| **AC-xxx-nn** | Acceptance Criteria của FR cùng số (Given/When/Then); kiểm chứng bằng T (test tự động), S (kịch bản demo), R (rà soát) |
| **NFR-nn / AC-NFR-nn** | Yêu cầu phi chức năng |
| Đợt | 1–5 theo proposal §3.3; "Đ1" … "Đ5" |
| Ưu tiên | **M** (phải) · **S** (nên) ; Đ1 lõi mặc định M |
| Truy vết | P-xx (quy trình), BR/EX (quy tắc/ngoại lệ), SC (tiêu chí thành công); chi tiết ở §10 |

Một FR = một hành vi kiểm chứng được. AC cấp lát (`slice-NN`) sẽ suy ra từ đây ở TASK-009.

---

## 3. Vai trò và ma trận quyền (L2)

**PROPOSAL** (BR-105, BR-307/308, D-018, ASSUMPTION cho vai trò chưa có nguồn). Quyền cuối cùng cần xác nhận khi có dữ liệu BQL (BA-16). Mọi quyền đều **bị giới hạn theo phạm vi tòa/căn và quan hệ cư trú hiệu lực** khi liên quan cư dân.

Ký hiệu: **X** = thực hiện (tạo/sửa theo luồng) · **D** = duyệt · **V** = xem (trong phạm vi) · **–** = không.

| Chức năng | Cư dân | Hành chính/CSKH | Trưởng/phó BQL | Kế toán | Thủ quỹ | Kỹ thuật | Bảo vệ | Quản trị HT | BQT |
|---|---|---|---|---|---|---|---|---|---|
| Hồ sơ căn hộ/cư dân (tạo, cập nhật) | V (căn mình) | X | X+D | V | – | – | – | – | – |
| Duyệt/kết thúc quan hệ cư trú | – | X (lập, kết thúc) | D | – | – | – | – | – | – |
| Đăng ký xe/thẻ | X (căn mình) | D | D | V | – | – | V (tra cứu) | – | – |
| Cấu hình biểu phí, hạn, ngưỡng | – | – | D | X | – | – | – | X | D (nếu bật) |
| Ghi chỉ số nước | – | – | – | X | X | X | – | – | – |
| Kiểm tra chỉ số nước | – | – | – | – | – | X | – | – | – |
| Lập thông báo phí | – | – | – | X | X | – | – | – | – |
| Kiểm tra + duyệt phát hành | – | – | X+D | X (kiểm) | – | – | – | – | D (nếu bật) |
| Xem thông báo phí/công nợ | V (căn mình) | V | V | V | V | – | – | – | V (tổng hợp) |
| Ghi thu / phiếu thu | – | – | – | X | X | – | – | – | – |
| Đảo/điều chỉnh (đề nghị) | – | – | – | X | X | – | – | – | – |
| Duyệt điều chỉnh/đảo | – | – | D | – | – | – | – | – | D (nếu bật) |
| Gửi/xem/đóng phản ánh | X (căn mình) | X | V+D | – | – | X | – | – | V (tổng hợp) |
| Phân loại/phân công ticket | – | X (điều phối) | D | – | – | – | – | – | – |
| Xử lý work order, checklist | – | – | V | – | – | X | – | – | – |
| Lập/duyệt kế hoạch bảo trì | – | – | X+D | – | – | X (lập) | – | – | D (nếu bật) |
| Quét QR thiết bị | – | – | – | – | – | X | – | – | – |
| Tạo QR khách/shipper | X (căn mình) | V | V + thu hồi (FR-QR-06, D-099) | – | – | – | V | – | – |
| Duyệt chuyển đồ/thi công | X (yêu cầu) | D | D | – | – | – | V | – | – |
| Quét/xác nhận tại chốt | – | – | – | – | – | – | X | – | – |
| Soạn/phát thông báo | V (nhận) | X | D (thông báo chung) | – | – | – | – | – | – |
| Đặt tiện ích | X (căn mình) | D (nếu cần) | V | – | – | – | – | X (cấu hình) | – |
| Hỏi đáp FAQ (A2) | X | X (quản tài liệu) | D (tài liệu) | – | – | – | – | X (cấu hình) | – |
| Xem cờ bất thường (A3) | – | – | V | V | – | X (đóng cờ) | – | – | V (tổng hợp) |
| Xem nhật ký | – | – | V | – | – | – | – | V | V (tổng hợp) |
| Báo cáo tổng hợp | – | – | V | V | V | V (kỹ thuật) | – | V | V |
| Xem dashboard vận hành (CR-012) | – | V (nên có) | V | V (nên có) | – | V (phần bất thường của tòa được giao) | – | – | V (tổng hợp) |
| Xem điện nước của căn mình (CR-012) | V (căn mình, quan hệ hiệu lực) | – | – | – | – | – | – | – | – |
| Tạo phiếu kiểm tra từ cờ bất thường (CR-012) | – | – | X | – | – | – | – | – | – |
| Duyệt thay/quay vòng đồng hồ (CR-001) | – | – | D | X (đề nghị) | X (đề nghị) | X (đề nghị) | – | – | – |
| Đề nghị/duyệt đính chính chỉ số (CR-001) | – | – | D | X (đề nghị) | X (đề nghị) | X (đề nghị) | – | – | – |
| Khóa chỉ số kỳ (CR-001) | – | – | D | X (đề nghị) | X (đề nghị) | X (đề nghị) | – | – | – |
| Đóng sổ tài chính kỳ (CR-001) | – | – | X+D | X (báo cáo đối soát) | – | – | – | – | V |
| Xác minh người nộp tiền (CR-001) | – | – | D | X (đề nghị) | X (đề nghị) | – | – | – | – |
| Nhập biên bản/cập nhật hộ nhà thầu (CR-001) | – | – | X | – | – | – | – | – | – |
| Báo sự cố khẩn (CR-001) | X (ticket khẩn) | X | X | – | – | X | X | – | – |
| Mở hồ sơ sự cố, chọn người phụ trách (CR-001) | – | X | X | – | – | X | X | – | – |
| Ghi diễn biến sự cố (CR-001) | – | X (nếu được phân công) | X | – | – | X (nếu được phân công) | X (nếu được phân công) | – | – |
| Phân công người xử lý sự cố (CR-001) | – | X (người mở, BQL vắng) | X | – | – | X (người mở, BQL vắng) | X (người mở, BQL vắng) | – | – |
| Chỉ định người xác nhận phục hồi (CR-001) | – | – | X | – | – | – | – | – | – |
| Xác nhận phục hồi (CR-001) | – | – | X (nếu được chỉ định) | – | – | X (nếu được chỉ định) | – | – | – |
| Đề nghị hạ mức sự cố (CR-001) | – | X | X | – | – | – | – | – | – |
| Quyết định hạ mức, đóng sự cố (CR-001) | – | – | X+D | – | – | – | – | – | V (tổng hợp) |
| Danh mục thiết bị: tạo/sửa/ngừng (CR-001) | – | – | D | – | – | X (đề nghị) | – | – | – |
| Danh mục đồng hồ: tạo/sửa/ngừng (CR-001) | – | – | D | X (đề nghị) | X (đề nghị) | X (đề nghị) | – | – | – |
| Danh mục cổng/chốt: tạo/sửa/ngừng (CR-001) | – | – | D | – | – | – | X (đề nghị) | – | – |
| Đóng/mở tiện ích để bảo trì (CR-001) | – | – | X | – | – | – | – | – | – |
| Đính chính nhật ký (bản bổ sung liên kết) (CR-001) | – | – | X | – | – | – | – | – | – |
| Kích hoạt Kill Switch AI (CR-001, D-050) | – | – | X | – | – | – | – | X | – |
| Hủy Kill Switch, đổi cờ AI (CR-001, D-050) | – | – | – | – | – | – | – | X | – |
| Xem lịch sử của chính mình sau khi hết quan hệ (CR-001) | V (bản ghi của mình) | – | – | – | – | – | – | – | – |
| Quản lý tài khoản, vai trò, cấu hình hệ thống | – | – | – | – | – | – | – | X | – |

Quy tắc: **chưa có chức năng nào** cho phép sửa hoặc xóa nhật ký hoặc giao dịch đã ghi (FR-AUD-01, FR-PAY-05). Điều hành ngầm (ví dụ BQT xem PII chi tiết) **không** được mặc định (BR-784).

Quy tắc bổ sung (CR-001): mỗi dòng (CR-001) là **một hành động riêng**, không suy rộng thành quyền cả nhóm. "Đề nghị" và "duyệt" trên cùng đối tượng do hai người khác nhau khi tách quyền bật. Đối tượng đã có lịch sử thì **ngừng hiệu lực**, không xóa. BQL/BQT ở hàng "Cấu hình biểu phí" kiểm soát, xác nhận căn cứ và duyệt áp dụng nội bộ; **không** mặc nhiên là cơ quan quyết định mức phí (D-062, D-067). Quản trị HT không mặc nhiên sửa nội dung nghiệp vụ (D-073). Người mở hồ sơ sự cố chỉ phân công người xử lý khi BQL vắng, trong phạm vi tòa, có lý do và audit; không đóng, không hạ mức, không xác nhận phục hồi (D-066).

---

## 4. Yêu cầu chức năng và Acceptance Criteria

Mỗi bảng: **ID · Yêu cầu · Đợt · Ưu tiên · Truy vết · AC (Given/When/Then)**. Cách kiểm: T/S/R ghi trong cuối AC.

### 4.1. RES — Cư dân, căn hộ, xe/thẻ (L1, V1; P-01, P-15)

| ID | Yêu cầu | Đ | Ưu | Truy vết | AC |
|---|---|---|---|---|---|
| FR-RES-01 | Quản lý dự án → tòa → tầng → căn hộ; căn hộ có diện tích, **loại diện tích**, tình trạng sử dụng | 1 | M | P-01; BR-110, 302; SC-109 | **Given** dự án có 2 tòa **When** BQL tạo căn hộ kèm diện tích và loại diện tích **Then** căn thuộc đúng tòa/tầng; căn thiếu loại diện tích bị chặn khi phát hành phí (EX-302). **T** |
| FR-RES-02 | Tạo quan hệ cư trú (chủ/thuê/ở cùng) với ngày bắt đầu, trạng thái Chờ duyệt | 1 | M | P-01; BR-101; ST-01; SC-102; EX-101, EX-107 | **Given** hồ sơ hợp lệ **When** Hành chính tạo quan hệ **Then** quan hệ ở trạng thái Chờ duyệt và chưa cấp quyền app. **T** |
| FR-RES-03 | Duyệt hoặc từ chối quan hệ; từ chối bắt buộc lý do; Hành chính lập, **Trưởng/phó BQL duyệt**, người lập ≠ người duyệt (CR-001, D-072) | 1 | M | BR-104, 105; SC-102 | **Given** quan hệ Chờ duyệt do HC lập **When** Trưởng/phó BQL duyệt **Then** quan hệ Hiệu lực từ ngày hiệu lực và quyền theo quan hệ được cấp; **When** chính người lập duyệt hoặc từ chối không lý do **Then** bị chặn. **T** |
| FR-RES-04 | Kết thúc quan hệ bằng ngày kết thúc, **giữ lịch sử**, liên kết hồ sơ mới khi đổi chủ/thuê; không xóa | 1 | M | BR-102; SC-102; DEMO-07 | **Given** quan hệ Hiệu lực **When** ghi ngày kết thúc **Then** quan hệ chuyển Kết thúc, vẫn truy vấn được trong lịch sử, và không có thao tác xóa. **T** |
| FR-RES-05 | Khi quan hệ kết thúc, **tự thu hồi** quyền app gắn với quan hệ đó, QR đang hiệu lực, xe/thẻ gắn quan hệ, lượt đặt tiện ích tương lai, yêu cầu chuyển đồ và đăng ký xe đang chờ (CR-001) | 1 | M | BR-106, 607; SC-102 | **Given** người thuê có QR khách hiệu lực, 1 xe, 1 lượt đặt tương lai, quan hệ hiệu lực đến hết ngày `valid_to` **When** sang 00:00 ngày kế tiếp (Asia/Ho_Chi_Minh) **Then** máy chủ từ chối dữ liệu hiện hành của căn, QR bị thu hồi, xe/thẻ Hết hiệu lực, lượt đặt bị hủy; tài khoản **không bị khóa** nếu người đó còn quan hệ hiệu lực ở căn khác (D-065, D-070). **T** |
| FR-RES-06 | Một căn có nhiều quan hệ cùng lúc; một người có nhiều căn; đồng sở hữu cho phép nếu có ghi chú; chồng chủ sở hữu khác bị chặn | 1 | M | BR-101; EX-102, 103; O-02 | **Given** căn đã có chủ **When** thêm chủ thứ hai không có ghi chú đồng sở hữu **Then** bị chặn và chuyển Trưởng/phó BQL; có ghi chú thì cho phép. **T** |
| FR-RES-07 | **Nợ gắn với căn hộ**, không gắn cá nhân; đổi quan hệ không đổi lịch sử nợ | 1 | M | BR-107, 409 | **Given** căn còn nợ **When** đổi chủ **Then** nợ vẫn thuộc căn và hiển thị cho quan hệ mới theo quyền. **T** |
| FR-RES-08 | Nhắc rà soát danh sách cư dân định kỳ ((3 tháng)) và khi có thay đổi | 1 | S | BR-108; O-01 | **Given** chu kỳ cấu hình **When** đến hạn **Then** hệ thống tạo nhắc cho Hành chính; hoàn thành rà soát ghi nhật ký. **T** |
| FR-RES-09 | Ghi trạng thái hướng dẫn/xác nhận tạm trú trong phạm vi BQL; **không** thay thế đăng ký nhà nước | 1 | S | BR-109 | **Given** cư dân mới **When** BQL ghi "đã hướng dẫn tạm trú" **Then** trạng thái lưu kèm ngày và người; hệ thống không gọi dịch vụ nhà nước. **R** |
| FR-RES-10 | Cho phép ngày kết thúc hồi tố có lý do; **không** tự sửa thông báo phí đã phát hành, chuyển sang điều chỉnh | 1 | M | EX-104, 105 | **Given** thông báo đã phát hành **When** nhập ngày kết thúc hồi tố **Then** thông báo giữ nguyên và hệ thống đề nghị tạo điều chỉnh. **T** |
| FR-RES-11 | Đăng ký xe/thẻ: loại xe, biển số, căn, chủ xe (thuộc quan hệ hiệu lực), ngày hiệu lực; qua duyệt | 1 | M | P-15; BR-601…603; SC-115; EX-603 (xe thuê bao ngoài phạm vi: EX-604) | **Given** người đăng ký có quan hệ hiệu lực **When** gửi đăng ký xe **Then** Chờ duyệt; người đăng ký không tự duyệt; người không còn quan hệ bị từ chối (EX-601). **T** |
| FR-RES-12 | Trạng thái thẻ Cấp/Khóa/Mất/Hết hiệu lực chỉ ở mức bản ghi; thẻ mất → khóa; cấp lại là bản ghi mới liên kết bản cũ | 1 | M | BR-604, 609 | **Given** thẻ Cấp **When** báo mất **Then** thẻ Mất, tạo bản ghi cấp lại liên kết thẻ cũ; hệ thống không gọi thiết bị. **T** |
| FR-RES-13 | Cung cấp số xe theo loại đang hiệu lực tại **ngày chốt kỳ** cho tính phí xe | 1 | M | BR-605; SC-104, 115 | **Given** căn có 2 xe hiệu lực và 1 xe ngừng sau ngày chốt **When** phát hành kỳ **Then** phí xe tính 2 xe đúng loại; xe ngừng áp dụng từ kỳ sau. **T** |
| FR-RES-14 | Cảnh báo biển số trùng; giới hạn số xe/căn cấu hình (cảnh báo, không chặn cứng) | 1 | S | EX-602; BR-606 | **Given** biển số đã tồn tại ở căn khác **When** đăng ký **Then** cảnh báo trùng cho Hành chính xử lý. **T** |
| FR-RES-15 | Bảo vệ tra cứu xe/thẻ **chỉ đọc** | 1 | S | BR-608 | **Given** vai Bảo vệ **When** mở xe/thẻ **Then** xem được và không có nút sửa/xóa; sửa bị từ chối. **T** |
| FR-RES-16 | Sau khi hết quan hệ, người dùng chỉ **đọc** bản ghi có liên hệ trực tiếp **đã xác minh** với chính mình: ticket đã gửi, lượt đặt và QR đã tạo, thông báo đã nhận, giao dịch có người nộp đã xác minh (KT/TQ đề nghị kèm chứng từ, Trưởng/phó BQL xác minh; khớp tên hoặc chỉ nhập mã người nộp là chưa đủ); giới hạn trường/tệp và thời hạn; số dư nợ kỳ cư trú chỉ cho chủ sở hữu/người thuê, là ảnh chụp tại `valid_to` (CR-001, D-065, D-070, D-077) | 1 | M | BR-106, 784; SC-109, 413 | **Given** người thuê đã hết quan hệ **When** xem lịch sử **Then** thấy ticket mình gửi và giao dịch đã xác minh do mình nộp; không thấy hóa đơn phát sinh sau `valid_to`, dữ liệu cư dân mới hay giao dịch chưa xác minh. **T** |

### 4.2. AUTH — Tài khoản, vai trò, phân quyền (L2)

| ID | Yêu cầu | Đ | Ưu | Truy vết | AC |
|---|---|---|---|---|---|
| FR-AUTH-01 | Tài khoản ứng dụng tách khỏi cá nhân và quan hệ cư trú | 1 | M | BR-103 | **Given** một cá nhân có 2 quan hệ ở 2 căn **When** đăng nhập **Then** một tài khoản truy cập đúng hai căn theo quan hệ hiệu lực. **T** |
| FR-AUTH-02 | Quyền theo vai trò × phạm vi (tòa/căn) × quan hệ hiệu lực (ma trận §3) | 1 | M | SC-109 | **Given** vai/thao tác trong ma trận **When** người dùng thực hiện **Then** thao tác "được" thành công; thao tác "–" bị từ chối và ghi log. **T** (ma trận kiểm thử quyền) |
| FR-AUTH-03 | Cư dân chỉ thấy dữ liệu căn mình (phí, công nợ, ticket, đặt tiện ích, xe/thẻ) theo quan hệ hiệu lực; không thấy căn khác; sau khi quan hệ kết thúc theo FR-RES-05 và FR-RES-16 (CR-001) | 1 | M | BR-709c, 106; SC-109 | **Given** cư dân căn A **When** mở/đoán mã dữ liệu của căn B **Then** bị từ chối (không lộ tồn tại). **T** |
| FR-AUTH-04 | Tách người lập và người duyệt trên cùng đối tượng (thông báo phí, điều chỉnh, đăng ký xe, **quan hệ cư trú, đề nghị cấu hình, đính chính chỉ số, xác minh người nộp**); cấu hình bật/tắt (mặc định bật) (CR-001) | 1 | M | BR-308, 407, 603; O-07, O-20 | **Given** Kế toán lập thông báo **When** chính họ duyệt **Then** bị chặn khi tách quyền bật. **T** |
| FR-AUTH-05 | BQT không sửa dữ liệu vận hành; chỉ xem tổng hợp và thực hiện bước duyệt đã bật | 1 | M | D-018; BR-784 | **Given** vai BQT **When** cố sửa chỉ số, giao dịch, ticket **Then** bị từ chối; duyệt L3/L5/L7 thành công. **T** |
| FR-AUTH-06 | Hiển thị PII (tên, SĐT, biển số) theo vai trò; báo cáo xuất không chứa PII thừa | 1 | M | BR-784, 602; SC-413; EX-707 | **Given** vai Bảo vệ **When** xem danh sách xe **Then** chỉ trường cần cho tra cứu; không thấy công nợ. **T** |
| FR-AUTH-07 | Quản trị hệ thống tạo tài khoản, gán vai trò và phạm vi; mọi thay đổi vai trò ghi nhật ký | 1 | M | BR-782 | **Given** vai Quản trị **When** gán vai **Then** có hiệu lực và có bản ghi nhật ký; người khác không gán được. **T** |

### 4.3. CFG — Cấu hình có ngày hiệu lực

| ID | Yêu cầu | Đ | Ưu | Truy vết | AC |
|---|---|---|---|---|---|
| FR-CFG-01 | Mọi tham số nghiệp vụ là cấu hình **có ngày hiệu lực**: biểu phí, bậc nước, hạn thanh toán, ngày chốt, làm tròn, ngưỡng bất thường, hạn xử lý ticket, chu kỳ bảo trì, quota/đệm/giờ mở tiện ích, hạn/lượt QR. Giá trị áp dụng tại ngày D là phiên bản **đã duyệt cuối** có ngày hiệu lực lớn nhất ≤ D; nhóm `money`, `deadline`, `resident_rights` cần duyệt, `technical` do Quản trị HT đổi có audit; khóa chưa phân loại xử lý như khóa cần duyệt (CR-001, D-062, D-067) | 1 | M | BR-205, 306, 310, 707, 723, 794; SC-117; EX-303 | **Given** đơn giá đã duyệt có hiệu lực từ ngày D **When** phát hành kỳ có ngày chốt trước D **Then** áp đơn giá cũ; sau D áp đơn giá mới; **Given** đề nghị đổi đơn giá chưa được duyệt **When** lập dự thảo **Then** dùng đơn giá đã duyệt trước đó; không có giá trị cứng trong mã. **T + R** |
| FR-CFG-02 | Thay đổi cấu hình qua **đề nghị** (người lập, người duyệt, căn cứ — bắt buộc với nhóm `money`, lịch sử trạng thái), ghi nhật ký giá trị trước/sau; **chặn hồi tố** (ngày hiệu lực không trước ngày duyệt); không tính lại thông báo đã phát hành (CR-001, D-062, D-067) | 1 | M | BR-782 | **Given** đổi đơn giá **When** duyệt **Then** lịch sử có hai phiên bản, bản ghi nhật ký và căn cứ; **When** ngày hiệu lực trước ngày duyệt **Then** bị chặn. **T** |

### 4.4. FEE — Biểu phí và thông báo phí (L3; P-03)

| ID | Yêu cầu | Đ | Ưu | Truy vết | AC |
|---|---|---|---|---|---|
| FR-FEE-01 | Danh mục loại phí: quản lý vận hành, gửi xe, nước, **khoản thủ công** (tiện ích/thi công/cấp lại thẻ), khác theo nghị quyết; loại "điện căn hộ" có sẵn nhưng **tắt** | 1 | M | BR-301; D-014, D-025 | **Given** danh mục mặc định **When** xem loại phí **Then** "điện căn hộ" tắt và không xuất hiện trên thông báo; bật được bằng cấu hình. **T** |
| FR-FEE-02 | Phí quản lý = diện tích × đơn giá/m² theo cấu hình | 1 | M | BR-302; SC-104 | **Given** căn 70 m² và đơn giá X **When** tính **Then** tiền = 70 × X làm tròn theo cấu hình; khớp tính tay. **T** |
| FR-FEE-03 | Phí gửi xe = số lượng × đơn giá theo loại | 1 | M | BR-303; SC-104 | **Given** 2 ô tô, 1 xe máy **When** tính **Then** tổng đúng theo loại. **T** |
| FR-FEE-04 | Tiền nước = tiêu thụ × đơn giá theo bậc cấu hình; căn trống vẫn tính phí cố định | 1 | M | BR-304; O-04, O-05; EX-106 | **Given** tiêu thụ vượt 2 bậc **When** tính **Then** tiền theo từng bậc cộng dồn; căn trống tính phí quản lý. **T** |
| FR-FEE-05 | Ghi khoản thủ công (có lý do, người ghi) vào kỳ | 1 | M | BR-301, 609, 749a, 795 | **Given** BQL cần thu phí cấp lại thẻ **When** Kế toán thêm khoản thủ công **Then** khoản hiện thành dòng riêng trên thông báo. **T** |
| FR-FEE-06 | Lập dự thảo hàng loạt theo kỳ cho toàn bộ căn; sửa dự thảo trước phát hành | 1 | M | P-03; BR-305; EX-306 | **Given** chỉ số kỳ đã chốt **When** tạo dự thảo **Then** mỗi căn một thông báo nháp, mỗi khoản một dòng (không gộp nước vào phí quản lý). **T** |
| FR-FEE-07 | Luồng kiểm tra và duyệt theo **lô kỳ × tòa**: Kế toán/Thủ quỹ lập; Trưởng/phó BQL kiểm và duyệt; BQT duyệt nối tiếp nếu bật; lập ≠ duyệt; danh sách và phiên bản chứng từ cố định khi trình; sửa nội dung/thành viên lô phải trình lại; bản thay thế hoặc ngoại lệ duyệt riêng (CR-001, D-075) | 1 | M | BR-307, 308; D-018; SC-105 | **Given** bước BQT bật **When** BQL duyệt lô **Then** trạng thái Chờ duyệt BQT, chưa phát hành; BQT từ chối trả về dự thảo kèm lý do (EX-304); **When** sửa một thông báo trong lô đã trình **Then** lô phải trình lại. **T** |
| FR-FEE-08 | Phát hành khóa nội dung; tạo khoản phải thu theo căn; hạn thanh toán theo cấu hình; gửi thông báo L8; đã phát hành thì không sửa chứng từ gốc **kể cả khi chưa đóng sổ** (CR-001, D-069) | 1 | M | BR-309; SC-423 | **Given** thông báo Đã phát hành **When** sửa trực tiếp **Then** bị từ chối; chỉ qua thay thế (FR-PAY-12) hoặc điều chỉnh (FR-PAY-11…17). **T** |
| FR-FEE-09 | Xử lý căn thiếu chỉ số: phát hành phần còn lại hoặc chờ theo cấu hình; không tính tiền nước cho kỳ thiếu (BR-206); khi có chỉ số bổ sung, lượng giữa hai điểm đọc chia cho các kỳ theo đặc tả `by_days` đã duyệt (CR-001 §5, D-076, D-077), phần thuộc kỳ đã phát hành ghi dòng riêng ở kỳ chưa đóng sổ sớm nhất; căn không có diện tích bị chặn (CR-001) | 1 | M | BR-206; EX-301, 302 | **Given** 1 căn chưa có chỉ số **When** phát hành **Then** căn đó được đánh dấu Thiếu chỉ số và xử lý đúng cấu hình; các căn còn lại không bị ảnh hưởng; **When** có chỉ số bổ sung **Then** sinh dòng bổ sung tham chiếu kỳ gốc, chỉ số gốc, biểu giá gốc qua luồng lập–duyệt. **T** |
| FR-FEE-10 | Làm tròn, thuế/VAT, miễn giảm, phí trễ hạn là tham số cấu hình (mặc định: làm tròn đồng; không phí trễ tự động) | 1 | S | BR-306 | **Given** mặc định **When** tính **Then** không có phí trễ hạn tự động. **T** |
| FR-FEE-11 | Thông báo phí gắn nhãn không phải hóa đơn thuế/biên nhận | 1 | S | BR-311 | **Given** thông báo phát hành **When** xem **Then** có ghi chú rõ loại chứng từ. **R** |

### 4.5. MTR — Chỉ số nước (L4; P-02)

| ID | Yêu cầu | Đ | Ưu | Truy vết | AC |
|---|---|---|---|---|---|
| FR-MTR-01 | Nhập chỉ số kỳ kèm **ảnh bắt buộc**; ghi `nguồn dữ liệu` (nhập tay/OCR/giả lập/thiết bị) | 1 | M | BR-202; EX-206 | **Given** Kỹ thuật nhập số **When** lưu không ảnh **Then** bị chặn. **T** |
| FR-MTR-02 | Tính tiêu thụ = kỳ này − kỳ trước; **chặn số giảm** | 1 | M | BR-201; SC-103 | **Given** kỳ trước 120 **When** nhập 110 không lý do **Then** bị chặn (EX-201). **T** |
| FR-MTR-03 | Ngoại lệ thay/quay vòng đồng hồ: ghi số cuối cũ, số đầu mới, lý do; Trưởng/phó BQL duyệt | 1 | M | EX-202 | **Given** thay đồng hồ **When** nhập đủ trường và BQL duyệt **Then** tiêu thụ tính đúng qua hai đồng hồ. **T** |
| FR-MTR-04 | Kiểm tra lần hai bởi Kỹ thuật; người ghi ≠ người kiểm (khi tách quyền bật) | 1 | M | BR-203 | **Given** Kỹ thuật A ghi **When** A tự kiểm **Then** bị chặn nếu tách quyền bật. **T** |
| FR-MTR-05 | Phân biệt đồng hồ tổng và căn hộ; cho phép nhập đồng hồ tổng | 1 | S | BR-204 | **Given** tòa có đồng hồ tổng **When** nhập chỉ số tổng **Then** lưu riêng, dùng cho đối chiếu A3. **T** |
| FR-MTR-06 | Căn không có chỉ số kỳ này: đánh dấu Thiếu chỉ số, **không tự tính bằng 0** | 1 | M | BR-206; EX-204 | **Given** căn không tiếp cận được **When** chốt kỳ **Then** trạng thái Thiếu chỉ số, không có tiêu thụ 0 ngầm. **T** |
| FR-MTR-07 | Khóa chỉ số kỳ (người phụ trách đề nghị, Trưởng/phó BQL duyệt); sau khóa không sửa bản ghi gốc — sai thì tạo **bản đính chính chỉ-thêm** có Trưởng/phó BQL duyệt, là giá trị hiệu lực của điểm đọc cho mọi tính toán sau (CR-001, D-063, D-064) | 1 | M | BR-207, 505; O-01 | **Given** kỳ đã khóa chỉ số **When** sửa trực tiếp **Then** bị từ chối; **When** tạo đính chính và BQL duyệt **Then** bản gốc giữ nguyên, bản đính chính được dùng. **T** |
| FR-MTR-08 | Chuyển nhà giữa kỳ: nhập chỉ số bổ sung tại ngày chuyển | 1 | S | EX-205; O-08 | **Given** quan hệ kết thúc giữa kỳ **When** nhập chỉ số tại ngày kết thúc **Then** kỳ chia hai đoạn; nợ vẫn gắn căn. **T** |
| FR-MTR-09 | Bản đính chính chỉ số hoặc chỉ số bổ sung sinh chênh lệch cho **toàn bộ khoảng tiêu thụ bị ảnh hưởng**; với mỗi (kỳ gốc, loại phí, căn): chênh lệch = tiền đúng tính lại theo biểu giá gốc − tổng tiền phải thu đã ghi (gồm điều chỉnh trước), không trừ tiền đã thanh toán; mỗi bản đính chính sinh dòng tối đa một lần; tính theo đặc tả `by_days` (CR-001 §5) với kỳ theo lịch chốt hằng tháng (D-076) (CR-001, D-063, D-068, D-077) | 1 | M | BR-201, 207, 505; SC-103, 108 | **Given** đã điều chỉnh giảm 30.000 đồng **When** đính chính mới cho thấy cần giảm tổng 40.000 đồng **Then** chỉ ghi thêm −10.000 đồng; **When** chạy lại hoặc hai đính chính đồng thời **Then** không sinh dòng trùng. **T** |

### 4.6. PAY — Thu tiền, công nợ, điều chỉnh (L5; P-04, P-05)

| ID | Yêu cầu | Đ | Ưu | Truy vết | AC |
|---|---|---|---|---|---|
| FR-PAY-01 | Ghi nhận thu thủ công (tiền mặt, chuyển khoản, QR ngân hàng) **kèm chứng từ/tham chiếu** | 1 | M | BR-404; SC-106 | **Given** thu tiền mặt **When** Thủ quỹ ghi **Then** có phiếu thu và tham chiếu; thiếu chứng từ bị chặn. **T** |
| FR-PAY-02 | Gạch nợ từng phần; thứ tự phân bổ: nợ cũ nhất trước, trong kỳ nước → xe → phí quản lý → khác (cấu hình) | 1 | M | BR-401, 402 | **Given** nợ 3 khoản và thu thiếu **When** ghi thu **Then** gạch theo thứ tự, còn nợ đúng từng khoản. **T** |
| FR-PAY-03 | Đóng dư thành Dư có; tự bù kỳ sau; hoàn/bù khoản khác khi có đề nghị và được Trưởng/phó BQL xác nhận | 1 | M | BR-403; EX-402, 406 | **Given** thu dư **When** phát hành kỳ sau **Then** Dư có tự bù; hoàn trả cần đề nghị + duyệt + chứng từ. **T** |
| FR-PAY-04 | Hàng chờ **giao dịch chưa định danh**, không tự gạch nợ; gán sau khi có bằng chứng | 1 | M | BR-405; EX-401 | **Given** chuyển khoản không nội dung **When** ghi nhận **Then** vào hàng chờ, không đổi công nợ; sau khi gán thì gạch nợ. **T** |
| FR-PAY-05 | Giao dịch đã ghi **không sửa, không xóa**; sai → đảo/điều chỉnh | 1 | M | BR-406; SC-107 | **Given** giao dịch đã ghi **When** cố sửa/xóa qua giao diện hoặc API **Then** bị từ chối. **T** |
| FR-PAY-06 | Cảnh báo giao dịch trùng (căn, số tiền, thời điểm, tham chiếu) | 1 | S | EX-404; SC-422 | **Given** hai giao dịch giống nhau **When** ghi lần hai **Then** cảnh báo trùng, cần xác nhận. **T** |
| FR-PAY-07 | Nhập dòng sao kê từ file **thủ công** để đối chiếu; adapter thanh toán có chế độ `mock` (mặc định), `sepay_sandbox`, `sepay_live` theo cấu hình (CR-006); không xử lý thẻ | 1 | S | BR-404, 411; BA-05 | **Given** file sao kê mẫu **When** nhập **Then** dòng khớp gợi ý ghép; người xác nhận mới ghi; nhập sao kê không gọi ngân hàng (báo có tự động chỉ qua webhook FR-PAY-20 khi cấu hình SePay). **T** |
| FR-PAY-08 | Phát biên nhận cho mỗi giao dịch ghi | 1 | S | P-04 | **Given** giao dịch đã ghi **When** xem **Then** có biên nhận in/xuất được. **T** |
| FR-PAY-09 | Nhắc nợ theo lịch cấu hình (trong ứng dụng + kênh mô phỏng); **không tự cắt dịch vụ** (không có chức năng khóa nước) | 1 | M | BR-408, 737; C06 | **Given** quá hạn **When** đến lịch nhắc **Then** gửi nhắc; hệ thống không có thao tác khóa dịch vụ. **T + R** |
| FR-PAY-10 | Báo cáo công nợ (aging theo kỳ, theo tòa/căn) | 1 | M | BR-410; SC-114 | **Given** dữ liệu mẫu **When** chạy báo cáo **Then** số nợ khớp tính tay theo kỳ. **T** |
| FR-PAY-11 | Đề nghị điều chỉnh kèm lý do và chứng cứ | 1 | M | BR-503; DEMO-06; EX-503 | **Given** phát hiện sai đơn giá **When** Kế toán đề nghị thiếu lý do **Then** bị chặn. **T** |
| FR-PAY-12 | Thông báo **chưa có thu**: hủy và phát hành thay thế (phiên bản mới liên kết); **đã có thu**: không hủy, dùng bút toán điều chỉnh | 1 | M | BR-501, 502; SC-108; EX-501 | **Given** thông báo đã có 1 khoản thu **When** chọn hủy **Then** bị từ chối, đề nghị điều chỉnh. **T** |
| FR-PAY-13 | Duyệt điều chỉnh: Trưởng/phó BQL, sau đó BQT nếu bật; người đề nghị không tự duyệt | 1 | M | BR-504; D-018; EX-504 | **Given** BQT bật **When** BQL duyệt **Then** chờ BQT; từ chối ghi lý do. **T** |
| FR-PAY-14 | Sau **đóng sổ tài chính** của kỳ (BR-505, O-01), điều chỉnh ghi vào kỳ chưa đóng sổ sớm nhất như dòng điều chỉnh có ghi kỳ gốc, có audit; khóa chỉ số, phát hành và đóng sổ là ba mốc độc lập (CR-001, D-064, D-069) | 1 | M | BR-505; O-01 | **Given** kỳ cũ đã đóng sổ **When** duyệt điều chỉnh **Then** dòng nằm ở kỳ chưa đóng sổ sớm nhất, tham chiếu kỳ gốc. **T** |
| FR-PAY-15 | Ghi nhầm căn: **đảo** giao dịch và ghi lại đúng căn, cả hai có lý do; duyệt theo mức (trước/sau **đóng sổ tài chính**) (CR-001) | 1 | M | EX-405; O-03 | **Given** giao dịch sai căn **When** đảo và ghi lại **Then** công nợ hai căn đúng; có liên kết giữa các bản ghi. **T** |
| FR-PAY-16 | Thông báo cư dân về điều chỉnh, hiển thị liên kết với bản cũ | 1 | S | BR-506 | **Given** điều chỉnh được thực hiện **When** gửi **Then** cư dân thấy thông báo kèm liên kết tới bản gốc. **T** |
| FR-PAY-17 | Công nợ âm sau điều chỉnh chuyển thành Dư có | 1 | S | EX-502 | **Given** điều chỉnh làm nợ < 0 **When** ghi **Then** phần âm thành Dư có. **T** |
| FR-PAY-18 | Đóng sổ tài chính kỳ do Trưởng/phó BQL sau checklist: thông báo đã phát hành hoặc hoãn có lý do; không còn điều chỉnh chờ gắn với kỳ; hàng chờ chưa định danh đã rà soát; báo cáo đối soát đính kèm; nợ chưa thu **không** chặn đóng sổ và vẫn được thu trong kỳ đang mở (CR-001, D-064, D-069) | 1 | M | BR-505; O-01; SC-107 | **Given** còn điều chỉnh chờ gắn với kỳ **When** đóng sổ **Then** bị chặn; **Given** còn nợ chưa thu **When** đóng sổ đủ checklist **Then** đóng được, nợ vẫn mở. **T** |
| FR-PAY-19 | Cư dân có quan hệ hiệu lực tạo mã **VietQR** cho kỳ còn nợ của căn mình: số tiền = nợ mở đến hạn muộn nhất của kỳ, mã chuyển khoản duy nhất, có hạn; đổi số tiền thì mã cũ bị thay; "Tôi đã chuyển" chỉ đổi hiển thị (CR-006) | 1 | S | CR-006; D-123, D-165 | **Given** cư dân căn A còn nợ kỳ K **When** chọn thanh toán QR **Then** thấy QR, ngân hàng, số TK, số tiền, mã; cư dân căn khác nhận 404; "Tôi đã chuyển" không tạo biên nhận. **T** |
| FR-PAY-20 | Nhận **webhook** nhà cung cấp: xác thực API key hoặc HMAC có dấu thời gian (so sánh hằng thời gian); chỉ tiền vào đúng số TK cấu hình; lưu sự kiện thô một lần rồi trả 200, khớp qua job; không lưu số TK đầy đủ, nội dung không mã bị bỏ (D-022) (CR-006) | 1 | S | CR-006; D-123 | **Given** sai xác thực **When** gọi **Then** 401, không ghi; **Given** giao dịch gửi lại **Then** không thêm phiếu thu; **Given** tiền ra hoặc TK khác **Then** bỏ qua. **T** |
| FR-PAY-21 | Khớp đúng mã, số tiền, còn hạn, nợ hiện tại đủ ⇒ **tự ghi thu** bằng tài khoản hệ thống PAYMENT_GATEWAY, phân bổ theo FR-PAY-02, biên nhận, audit, thông báo căn (CR-006) | 1 | S | CR-006; BR-401, 402 | **Given** chuyển đúng số tiền và mã **When** job khớp **Then** một phiếu thu, nợ giảm đúng, audit; **Given** hai báo có đồng thời cùng mã **Then** một phiếu thu, một ngoại lệ trùng. **T** |
| FR-PAY-22 | **Hàng ngoại lệ** chuyển khoản QR (không mã, mã lạ, trùng, hết hạn, bị thay, thiếu, thừa, nợ đã đổi, chưa có kỳ): Kế toán/Thủ quỹ trong tòa ghi thu vào căn (phần thừa thành Dư có theo FR-PAY-17) hoặc bỏ qua, có lý do, một lần (CR-006) | 1 | S | CR-006; BR-405 | **Given** chuyển thiếu **When** khớp **Then** vào ngoại lệ, công nợ không đổi; **Given** đã xử lý **When** xử lý lần hai **Then** 409; Kế toán tòa khác nhận 404. **T** |
| FR-PAY-23 | Cờ nhà cung cấp và công tắc **Live** (tiền thật, demo): chỉ Quản trị HT bật/tắt, có lý do và audit; Live tắt thì không tạo mã; vượt trần mỗi yêu cầu (mặc định 50.000 đ) thì không tạo mã Live; giả lập báo tiền vào chỉ cho Quản trị HT và không có khi Live (CR-006, D-166) | 1 | S | CR-006; D-166 | **Given** Live chưa bật **When** cư dân tạo mã **Then** 409; **Given** vượt trần **Then** 422; **Given** Live **When** giả lập **Then** 409. **T** |

### 4.7. TKT & EMG — Phản ánh, sửa chữa, sự cố khẩn (L6; P-06, P-07)

| ID | Yêu cầu | Đ | Ưu | Truy vết | AC |
|---|---|---|---|---|---|
| FR-TKT-01 | Cư dân tạo phản ánh (mô tả, vị trí, ảnh, mức khẩn chọn); A-05 nhập hộ khi báo qua điện thoại | 1 | M | BR-701; P-06; EX-705, EX-706 | **Given** cư dân căn A **When** gửi phản ánh **Then** ticket Mới gắn căn A và người gửi. **T** |
| FR-TKT-02 | Phân loại phạm vi: nội bộ điện nước cơ bản / bảo hành CĐT-nhà thầu / công cộng / không thuộc BQL (hướng dẫn rồi đóng) | 1 | M | BR-702; R09 | **Given** ticket đã tiếp nhận **When** A-10 chọn "không thuộc BQL" **Then** ticket đóng kèm câu trả lời hướng dẫn. **T** |
| FR-TKT-03 | Phân công và tạo work order cho Kỹ thuật; BQL cập nhật hộ cho nhà thầu/đội CĐT (không tài khoản) | 1 | M | BR-710; BA-13 | **Given** ticket bảo hành CĐT **When** BQL chuyển đội thi công **Then** ghi người phụ trách ngoài và thời gian dự kiến; nhà thầu không đăng nhập. **T** |
| FR-TKT-04 | Vòng đời ticket (ST-07) gồm Chờ vật tư và **Mở lại** trong hạn ((7 ngày)) khi cư dân không đạt | 1 | M | BR-706; ST-07 | **Given** ticket Chờ xác nhận **When** cư dân không đạt **Then** Mở lại về Đã phân công; quá hạn mở lại bị từ chối. **T** |
| FR-TKT-05 | Hạn xử lý theo mức ưu tiên (cấu hình) và **cảnh báo quá hạn** cho điều phối viên/BQL | 1 | M | BR-707; O-11; EX-702 | **Given** ticket thường quá hạn **When** đến hạn **Then** cảnh báo gửi; ticket có lý do Chờ vật tư không tính quá hạn. **T** |
| FR-TKT-06 | Ảnh trước/sau và xác nhận cư dân; không phản hồi sau hạn ((3 ngày)) tự đóng có ghi chú, mở lại được | 1 | M | BR-704; EX-703 | **Given** Chờ xác nhận **When** hết hạn không phản hồi **Then** Đóng "chưa có phản hồi"; có thể Mở lại. **T** |
| FR-TKT-07 | BQL kiểm tra sơ bộ và xác nhận trước khi bàn giao lại | 1 | S | BR-705 | **Given** Đang xử lý xong **When** chuyển Chờ xác nhận **Then** cần bản ghi xác nhận của BQL. **T** |
| FR-TKT-08 | Gắn ticket trùng vào ticket gốc; đóng gốc đóng con và thông báo | 1 | S | BR-709b; EX-704; O-13 | **Given** 5 ticket cùng sự cố **When** gắn vào ticket gốc và đóng gốc **Then** 5 ticket đóng kèm thông báo. **T** |
| FR-TKT-09 | Chi phí/miễn phí không tự quyết; chỉ ghi "phạm vi xử lý"; khoản thu thủ công qua FR-FEE-05 | 1 | S | BR-703 | **Given** ticket ngoài phạm vi miễn phí **When** đóng **Then** hệ thống không tự tạo khoản thu. **T** |
| FR-TKT-10 | Báo cáo tuần/tháng: số ticket theo nhóm, thời gian xử lý, quá hạn, lỗi bảo hành tồn đọng | 1 | S | BR-709; SC-114 | **Given** dữ liệu mẫu **When** xuất báo cáo **Then** số liệu khớp. **T** |
| FR-EMG-01 | Ca khẩn đi luồng riêng, **không phụ thuộc AI**; có người phụ trách ngay khi tạo; Bảo vệ, Kỹ thuật, Hành chính/CSKH, Trưởng/phó BQL mở được hồ sơ; cư dân/khách báo qua ticket khẩn hoặc hotline, không mở hồ sơ trực tiếp (CR-001, D-061) | 1 | M | BR-711; SC-111; EX-712 | **Given** AI tắt hoặc lỗi **When** tạo ca khẩn **Then** ca khẩn tạo và gán người phụ trách bình thường; **Given** Bảo vệ đang trực **When** mở hồ sơ **Then** tạo được, bắt buộc chọn người phụ trách. **T** |
| FR-EMG-02 | Nhật ký diễn biến sự cố (bước, thời điểm, người, bằng chứng); thông báo cư dân; kết thúc cần **người xác nhận phục hồi** do Trưởng/phó BQL chỉ định trên từng sự cố (có thể từ xa); chỉ Trưởng/phó BQL đóng; loại cần xác nhận bên ngoài (PCCC, cứu nạn, nguy cơ nghiêm trọng) bị chặn đóng nếu thiếu bằng chứng; hệ thống chỉ ghi nhận bằng chứng, không tự kết luận an toàn (CR-001, D-061, D-066, D-077) | 1 | M | BR-712, 713, 716; P-07; BR-714, 717 | **Given** sự cố mất điện **When** đóng sự cố mà chưa xác nhận phục hồi **Then** bị chặn; **When** BQL chưa chỉ định người xác nhận **Then** sự cố vẫn xử lý và ghi diễn biến nhưng chưa đóng. **T** |
| FR-EMG-03 | Nhập bù khi mất mạng, đánh dấu "nhập bù" | 1 | S | EX-711 | **Given** bản ghi nhập sau sự cố **When** lưu **Then** đánh dấu nhập bù kèm thời điểm thực tế. **T** |
| FR-EMG-04 | Thể hiện rõ kênh khẩn chính (điện thoại trực) ngoài hệ thống; hệ thống không bảo đảm mọi cư dân nhận cảnh báo | 1 | S | BR-715; BR-717; EX-701 | **Given** thông báo khẩn **When** xem hướng dẫn **Then** hiển thị số điện thoại trực cấu hình. **R** |
| FR-EMG-05 | Liên kết nhiều báo cáo/ticket vào một hồ sơ sự cố; hạ mức thành ticket (EX-712): HC hoặc BQL đề nghị, **Trưởng/phó BQL quyết định**, có lý do; giữ hồ sơ gốc, liên kết và lịch sử; loại cần xác nhận bên ngoài không được hạ mức khi chưa có bằng chứng (CR-001, D-066) | 1 | M | EX-712; BR-711, 717; SC-111 | **Given** sự cố PCCC chưa có bằng chứng xác nhận **When** HC đề nghị hạ mức **Then** BQL không thể duyệt; **Given** 3 ticket cùng sự cố **When** liên kết **Then** hồ sơ hiện đủ 3 liên kết. **T** |

### 4.8. MNT — Tài sản và bảo trì (L7; P-08)

| ID | Yêu cầu | Đ | Ưu | Truy vết | AC |
|---|---|---|---|---|---|
| FR-MNT-01 | Danh mục tài sản/thiết bị chung theo tòa/khu vực (thang máy, bơm, tủ điện…) | 1 | M | P-08; BR-722 | **Given** tòa A **When** thêm thiết bị **Then** thiết bị thuộc đúng tòa/khu vực. **T** |
| FR-MNT-02 | Lịch/chu kỳ và checklist theo thiết bị là **cấu hình** (không gắn cứng từ nguồn) | 1 | M | BR-723 | **Given** thay chu kỳ **When** lưu **Then** công việc kế tiếp theo chu kỳ mới, lịch sử giữ nguyên. **T** |
| FR-MNT-03 | Sinh công việc đến hạn, giao Kỹ thuật theo ca | 1 | M | ST-09; SC-112; EX-724 | **Given** thiết bị đến hạn **When** chạy lịch **Then** tạo work order đúng người/ca. **T** |
| FR-MNT-04 | Checklist có mục **ảnh bắt buộc**; không nộp nếu thiếu | 1 | M | BR-725 | **Given** mục bắt buộc ảnh **When** nộp thiếu ảnh **Then** bị chặn. **T** |
| FR-MNT-05 | BQL xác nhận kết quả định kỳ; ghi sự cố; văn bản có thể xuất | 1 | M | BR-721 | **Given** kết quả đã nộp **When** BQL xác nhận **Then** công việc Hoàn thành; chưa xác nhận thì còn Đã nộp. **T** |
| FR-MNT-06 | Kế hoạch bảo trì do Kỹ thuật/BQL lập; **BQT duyệt (bật/tắt) nối tiếp** | 1 | M | BR-726; D-018 | **Given** BQT bật **When** BQL duyệt kế hoạch **Then** chờ BQT; từ chối trả về. **T** |
| FR-MNT-07 | Công việc quá hạn → cảnh báo; báo cáo tỷ lệ quá hạn | 1 | S | BR-727 | **Given** công việc quá hạn **When** đến hạn **Then** cảnh báo và hiện trong báo cáo. **T** |
| FR-MNT-08 | Phát hiện lỗi trong checklist tạo ticket liên kết | 1 | S | P-08 | **Given** mục "không đạt" **When** nộp **Then** tạo ticket liên kết công việc. **T** |
| FR-MNT-09 | Kết quả của nhà thầu bảo trì do BQL nhập kèm biên bản/ảnh | 1 | S | BR-728; BA-13 | **Given** nhà thầu hoàn thành **When** BQL nhập biên bản **Then** lưu kèm tệp; nhà thầu không có tài khoản. **T** |

### 4.9. QR — Checkpoint, khách, chốt bảo vệ (Q1–Q3; P-08, P-10)

| ID | Yêu cầu | Đ | Ưu | Truy vết | AC |
|---|---|---|---|---|---|
| FR-QR-01 | Sinh và quản lý QR cho từng thiết bị; QR mã hóa định danh ngẫu nhiên, tra cứu phía máy chủ | 2 | M | BR-724; Q1 | **Given** thiết bị có QR **When** thay QR **Then** QR cũ vô hiệu. **T** |
| FR-QR-02 | Quét QR thiết bị chỉ mở điều kiện: máy chủ kiểm tra người quét **được giao việc, đúng thiết bị, đúng ca**; sai → từ chối + log | 2 | M | BR-724; EX-721; SC-201 | **Given** Kỹ thuật B không được giao **When** quét QR thiết bị **Then** từ chối và ghi nhật ký. **T** |
| FR-QR-03 | QR hỏng: nhập mã thiết bị tay + ảnh, BQL xác nhận ngoại lệ | 2 | S | EX-722 | **Given** QR không đọc được **When** nhập mã và ảnh **Then** mở checklist, đánh dấu ngoại lệ chờ xác nhận. **T** |
| FR-QR-04 | Cư dân tạo QR khách/shipper: hạn ((1 ngày)), số lượt ((2)), cổng; giới hạn QR hiệu lực mỗi căn ((5)) | 2 | M | BR-741, 744, 745; SC-202 | **Given** căn có 5 QR hiệu lực **When** tạo thêm **Then** bị từ chối. **T** |
| FR-QR-05 | Chuyển đồ/thi công: cư dân gửi yêu cầu → BQL duyệt → cấp QR theo ngày/ca/cổng | 2 | M | BR-744; SC-205 | **Given** yêu cầu chuyển đồ **When** BQL duyệt **Then** QR cấp theo ngày; chưa duyệt không có QR. **T** |
| FR-QR-06 | Thu hồi QR (người tạo hoặc BQL) có hiệu lực ngay | 2 | M | BR-748 | **Given** QR hiệu lực **When** thu hồi **Then** lần quét kế tiếp bị từ chối. **T** |
| FR-QR-07 | Tại chốt: máy chủ kiểm tra **còn hạn, còn lượt, đúng cổng, chưa thu hồi**; giảm lượt bằng giao dịch **nguyên tử** | 2 | M | BR-741; EX-741, 742; SC-202, 203 | **Given** QR còn 1 lượt **When** hai bảo vệ quét đồng thời **Then** đúng một thành công, một nhận "đã dùng". **T** (song song) |
| FR-QR-08 | Kiểm soát chiều **vào** có số lượt; chiều **ra** chỉ ghi nhận, không khóa | 2 | M | BR-742; SC-204 | **Given** QR đã vào **When** quét chiều ra **Then** ghi nhận và không bị chặn dù hết lượt vào. **T** |
| FR-QR-09 | Màn hình bảo vệ (giả lập trình duyệt/điện thoại): quét, xác nhận, **từ chối có lý do**; không điều khiển barrier/khóa/thang máy | 2 | M | BR-743, 746; D-010; SC-206; EX-744, 745, 746 | **Given** QR hợp lệ **When** bảo vệ từ chối **Then** bắt buộc lý do và ghi nhật ký; không có lời gọi đến thiết bị. **S + R** |
| FR-QR-10 | Nhập bù khi mất mạng tại chốt (đánh dấu "nhập bù") | 2 | S | EX-743; SC-207 | **Given** sổ giấy **When** nhập bù **Then** bản ghi đánh dấu và có thời điểm thực tế. **S** |
| FR-QR-11 | Nhật ký lượt vào/ra; dữ liệu khách là PII; retention cấu hình ((12 tháng)) | 2 | M | BR-749, 785; SC-413 | **Given** lượt quét **When** xem nhật ký **Then** có thời điểm, cổng, bảo vệ, kết quả; truy cập theo quyền. **T** |
| FR-QR-12 | Rủi ro chụp lại QR được giảm bằng hạn ngắn, lượt, thu hồi và **được nêu trong luận văn** | 2 | S | BR-747; SC-208; EX-725 | **Given** tài liệu hạn chế **When** rà soát **Then** có mục rủi ro QR còn tồn tại. **R** |

### 4.10. NTF — Thông báo (L8; P-09)

| ID | Yêu cầu | Đ | Ưu | Truy vết | AC |
|---|---|---|---|---|---|
| FR-NTF-01 | Soạn thông báo với phạm vi toàn dự án / tòa / tầng / căn | 1 | M | BR-731; SC-113; EX-734 | **Given** thông báo cho tòa A **When** phát hành **Then** chỉ quan hệ hiệu lực ở tòa A là người nhận. **T** |
| FR-NTF-02 | Thông báo chung/quy định cần Trưởng/phó BQL duyệt; thông báo phí theo FR-FEE-07; thông báo khẩn phát ngay | 1 | M | BR-735, 738 | **Given** thông báo chung **When** Hành chính phát hành chưa duyệt **Then** bị chặn; thông báo khẩn không cần duyệt. **T** |
| FR-NTF-03 | Lưu trạng thái **gửi / nhận / đọc** riêng cho từng người nhận | 1 | M | BR-732; ST-12 | **Given** thông báo đã gửi **When** người nhận chưa mở **Then** trạng thái Đã gửi, không phải Đã đọc. **T** |
| FR-NTF-04 | Thông tin nợ/PII chỉ gửi người có quan hệ hiệu lực qua kênh kiểm soát | 1 | M | BR-733, 312 | **Given** thông báo nợ căn A **When** phát hành **Then** người căn B không nhận. **T** |
| FR-NTF-05 | Kênh: thông báo trong ứng dụng + **một kênh ngoài mô phỏng**; lỗi gửi ghi "Gửi lỗi" và thử lại, không báo "đã gửi" | 1 | M | BR-734; EX-733 | **Given** kênh ngoài lỗi **When** gửi **Then** trạng thái Gửi lỗi, thử lại. **T** |
| FR-NTF-06 | Danh sách chưa đọc, nhắc lại; ghi nhận "đã dán thông báo giấy tại sảnh" cho người không có ứng dụng | 1 | S | BR-734; O-17; EX-731 | **Given** người nhận chưa đọc sau hạn **When** chạy nhắc **Then** hiện trong danh sách chưa đọc của Hành chính. **T** |
| FR-NTF-07 | Thông báo có tệp đính kèm, hiệu lực/hết hạn; bảng tin lưu lịch sử | 1 | S | BR-736 | **Given** thông báo hết hiệu lực **When** xem bảng tin **Then** chuyển vào lịch sử. **T** |
| FR-NTF-08 | Thu hồi/đính chính thông báo gửi nhầm, ghi nhật ký | 1 | S | EX-732 | **Given** gửi nhầm phạm vi **When** đính chính **Then** gửi thông báo đính chính cho cùng người nhận. **T** |

### 4.11. AMN — Đặt tiện ích chung (U1; P-16)

| ID | Yêu cầu | Đ | Ưu | Truy vết | AC |
|---|---|---|---|---|---|
| FR-AMN-01 | Danh mục tiện ích **cấu hình** (giờ mở, sức chứa, chế độ đặt: theo slot / theo sức chứa / không cần đặt, nội quy) với ngày hiệu lực; chỉ tiện ích của chung cư | 1 | M | BR-791, 792, 799a, 799b | **Given** danh mục rỗng ban đầu **When** Quản trị thêm tiện ích **Then** tiện ích hiện cho cư dân đặt theo chế độ đã chọn. **T** |
| FR-AMN-02 | Đặt chỗ: kiểm tra slot trống, sức chứa, quota, thời gian đệm, giờ mở, quan hệ hiệu lực | 1 | M | BR-794; SC-116; EX-796 | **Given** quota 2 lượt/tuần **When** đặt lượt thứ 3 **Then** bị từ chối kèm lý do (EX-791). **T** |
| FR-AMN-03 | **Xác nhận tự động**; duyệt tay chỉ cho tiện ích/trường hợp cấu hình | 1 | M | BR-793 | **Given** tiện ích không cần duyệt **When** đặt hợp lệ **Then** Đã xác nhận ngay. **T** |
| FR-AMN-04 | Chống chồng lịch phía máy chủ (giao dịch nguyên tử) | 1 | M | BR-798; EX-792; SC-407 | **Given** slot sức chứa 1 **When** hai người đặt cùng lúc **Then** đúng một thành công. **T** (song song) |
| FR-AMN-05 | Hủy/đổi trước giờ ((2 giờ)) trả quota; no-show ghi nhận, vượt ngưỡng ((3 lần/quý)) nhắc, không khóa | 1 | S | BR-798 | **Given** hủy trước hạn **When** hủy **Then** quota hoàn lại; no-show ghi nhận không khóa. **T** |
| FR-AMN-06 | **Không tính phí/cọc/phạt hủy**; không chặn đặt vì nợ phí (chỉ cảnh báo BQL) | 1 | M | BR-795, 796; D-025; EX-795 | **Given** căn đang nợ **When** đặt tiện ích **Then** không bị chặn; BQL thấy cảnh báo; không có khoản thu tự tạo. **T** |
| FR-AMN-07 | Ghi **số khách đi cùng** mỗi lượt, giới hạn bởi sức chứa; không tự tạo QR khách | 1 | S | BR-797 | **Given** sức chứa 10 **When** đặt cho 6 và 5 khách **Then** lượt vượt sức chứa bị từ chối. **T** |
| FR-AMN-08 | Tiện ích đóng bảo trì hoặc quan hệ kết thúc → hủy lượt tương lai, thông báo, trả quota | 1 | S | EX-793, 794 | **Given** tiện ích đóng bảo trì **When** BQL đặt trạng thái đóng **Then** lượt tương lai Đã hủy kèm thông báo. **T** |
| FR-AMN-09 | Không cấp quyền mở cửa/thiết bị tại tiện ích | 1 | S | BR-799; E-07 | **Given** lượt đã xác nhận **When** đến giờ **Then** hệ thống không gọi thiết bị khóa. **R** |

### 4.12. AUD — Nhật ký và báo cáo (L9; P-14)

| ID | Yêu cầu | Đ | Ưu | Truy vết | AC |
|---|---|---|---|---|---|
| FR-AUD-01 | Nhật ký **bất biến**: người, thời điểm, hành động, đối tượng, giá trị trước/sau, lý do; không có chức năng sửa/xóa | 1 | M | BR-781; SC-411 | **Given** bản ghi nhật ký **When** cố sửa/xóa (giao diện/API) **Then** bị từ chối. **T** |
| FR-AUD-02 | Ghi nhật ký cho thay đổi cư dân/quyền, phát hành/điều chỉnh phí, ghi/đảo thu, đổi trạng thái ticket, duyệt, đổi cấu hình, quét QR, đặt tiện ích, thao tác AI | 1 | M | BR-782; SC-114; BR-111 | **Given** mỗi sự kiện trong danh sách **When** xảy ra **Then** có đúng một bản ghi nhật ký. **T** |
| FR-AUD-03 | Báo cáo cơ bản: công nợ (aging), ticket quá hạn, chỉ số bất thường, bảo trì quá hạn, thất thoát nước, lượt QR | 1 | M | BR-783; SC-114 | **Given** dữ liệu mẫu **When** chạy báo cáo **Then** số liệu khớp bộ kiểm chứng. **T** |
| FR-AUD-04 | Quyền xem báo cáo theo vai trò; BQT chỉ tổng hợp | 1 | M | BR-784; ma trận §3 | **Given** vai BQT **When** xem báo cáo **Then** thấy tổng hợp, không thấy PII chi tiết ngoài phạm vi duyệt. **T** |
| FR-AUD-05 | Xuất báo cáo ra file (cho Excel); **không** đồng bộ hai chiều | 1 | S | BR-787; §14.1; BR-786 | **Given** báo cáo công nợ **When** xuất **Then** có file mở được bằng Excel; không có chức năng nhập ngược tự động. **T** |
| FR-AUD-06 | Retention cấu hình: nhật ký thao tác và chứng từ tài chính giữ toàn bộ; log QR và ảnh đồng hồ ((12 tháng)) | 1 | S | BR-785; A09 | **Given** log QR quá hạn lưu **When** chạy dọn dẹp **Then** chỉ xóa loại được phép; nhật ký thao tác không bị xóa. **T** |
| FR-AUD-07 | Sai dữ liệu nhật ký sửa bằng bản ghi đính chính, không sửa gốc | 1 | S | EX-781 | **Given** bản ghi sai **When** đính chính **Then** thêm bản ghi mới liên kết bản gốc. **T** |

### 4.13. AI — A1, A2, A3 (P-11, P-12, P-13)

| ID | Yêu cầu | Đ | Ưu | Truy vết | AC |
|---|---|---|---|---|---|
| FR-AI-01 | A1 gợi ý nhóm sự cố, mức ưu tiên, đội kèm **độ tin cậy**; điều phối viên quyết định cuối | 3 | M | BR-751; SC-301; BR-708 | **Given** ticket thường **When** A1 chạy **Then** hiện gợi ý + độ tin cậy; ticket chỉ đổi nhóm khi người xác nhận. **T** |
| FR-AI-02 | **Baseline từ khóa** luôn sẵn sàng; hệ thống chạy được khi AI tắt/lỗi | 3 | M | BR-752; EX-753 | **Given** AI lỗi **When** tạo ticket **Then** dùng baseline hoặc phân loại tay, không chặn. **T** |
| FR-AI-03 | Ca khẩn không đi qua AI; nếu AI thấy dấu hiệu khẩn ở ticket thường → cảnh báo, không tự nâng | 3 | M | BR-753 | **Given** ticket thường chứa từ khẩn **When** A1 chạy **Then** cảnh báo điều phối viên; mức ưu tiên giữ nguyên. **T** |
| FR-AI-04 | Không gửi PII/ảnh cư dân sang dịch vụ ngoài; ẩn danh nếu cần | 3 | M | BR-754, 767; D-022; SC-305 | **Given** cấu hình AI **When** gọi mô hình **Then** nội dung gửi đi không chứa tên/SĐT/căn hộ. **T + R** |
| FR-AI-05 | Dưới ngưỡng tin cậy không đưa gợi ý | 3 | S | BR-756; EX-751, 752 | **Given** độ tin cậy dưới ngưỡng **When** hiển thị **Then** không có gợi ý, để người phân loại. **T** |
| FR-AI-06 | Lưu gợi ý, độ tin cậy, mô hình/phiên bản và quyết định người để đánh giá | 3 | M | BR-751, 755; SC-302 | **Given** quyết định người **When** lưu **Then** truy vấn được cặp (gợi ý, quyết định). **T** |
| FR-AI-07 | A2 chỉ truy xuất từ tài liệu **đã duyệt và còn hiệu lực**; kiểm tra quyền xem | 3 | M | BR-761, 764; SC-303; EX-761, 762, 763 | **Given** tài liệu hết hiệu lực **When** hỏi **Then** không trích dẫn tài liệu đó. **T** |
| FR-AI-08 | Trả lời kèm trích dẫn nguồn (tài liệu, mục, phiên bản); **từ chối** khi thiếu căn cứ và chuyển người | 3 | M | BR-762; DEMO-08 | **Given** câu hỏi ngoài tài liệu **When** hỏi **Then** từ chối và chuyển BQL; không bịa. **T** |
| FR-AI-09 | Không trả lời dữ liệu cá nhân/công nợ căn khác | 3 | M | BR-763; SC-303 | **Given** hỏi "căn B nợ bao nhiêu" **When** cư dân căn A hỏi **Then** từ chối. **T** |
| FR-AI-10 | Quản lý tài liệu FAQ: chủ nội dung, ngày hiệu lực, trạng thái Duyệt/Hết hiệu lực; Trưởng/phó BQL duyệt | 3 | M | BR-764; G-10 | **Given** tài liệu Nháp **When** chưa duyệt **Then** không dùng cho A2. **T** |
| FR-AI-11 | Không tư vấn pháp lý; câu hỏi pháp lý từ chối kèm dẫn BQL | 3 | S | BR-765 | **Given** hỏi điều luật **When** A2 trả lời **Then** từ chối kèm dẫn BQL. **T** |
| FR-AI-12 | A3 trên **chỉ số nước**: quy tắc cứng (số giảm, 0 kéo dài, nhảy vượt ngưỡng) + thống kê (trung bình trượt/z-score); thiếu lịch sử **không tính** | 3 | M | BR-771, 772; D-020; SC-304; EX-203, EX-771, 772, 773 | **Given** căn có < số kỳ tối thiểu **When** chạy A3 **Then** không sinh cờ thống kê. **T** |
| FR-AI-13 | Cờ "cần kiểm tra" (không gọi là rò rỉ đã xác nhận); Kỹ thuật đóng cờ kèm kết luận (đúng/sai/không rõ) | 3 | M | BR-773 | **Given** cờ mở **When** Kỹ thuật đóng không kết luận **Then** bị chặn. **T** |
| FR-AI-14 | Đối chiếu đồng hồ tổng với tổng nhánh → cờ cấp tòa; báo cáo % thất thoát | 3 | S | BR-774; BR-729 | **Given** tổng nhánh chênh quá ngưỡng **When** chạy **Then** cờ cấp tòa. **T** |
| FR-AI-15 | Ngưỡng/z-score là cấu hình | 3 | S | BR-775; FR-CFG-01 | **Given** đổi ngưỡng **When** chạy lại **Then** kết quả thay đổi tương ứng. **T** |
| FR-AI-16 | Kill Switch AI toàn cục: Quản trị HT hoặc Trưởng/phó BQL kích hoạt; chỉ Quản trị HT hủy kích hoạt và đổi cờ AI; bắt buộc lý do và audit; hủy Kill Switch **không** bật External LLM; nghiệp vụ thủ công tiếp tục khi Kill Switch bật (CR-001, D-050, D-074) | 3 | M | D-050; BR-752; SC-305 | **Given** Kill Switch bật **When** gọi A1/A2/A3/OCR **Then** từ chối, thao tác tay vẫn chạy; **When** BQL hủy kích hoạt **Then** bị từ chối; **When** QT hủy kèm lý do **Then** thành công, External LLM vẫn tắt. **T** |

### 4.14. OCR & SIM (Đợt 4 và 5)

| ID | Yêu cầu | Đ | Ưu | Truy vết | AC |
|---|---|---|---|---|---|
| FR-OCR-01 | OCR đọc số từ ảnh đồng hồ; **người xác nhận trước khi lưu** | 4 | M | A4; SC-401 | **Given** ảnh hợp lệ **When** OCR trả số **Then** hiện để xác nhận; chưa lưu cho đến khi người xác nhận. **T** |
| FR-OCR-02 | Không lưu số sai/chưa xác nhận; nhập tay luôn dùng được | 4 | M | SC-402 | **Given** OCR lỗi **When** người nhập tay **Then** lưu bằng nguồn `nhập tay`. **T** |
| FR-OCR-03 | Chỉ bật khi có bộ ảnh có quyền sử dụng (100–200) và kiểm kê giấy phép | 4 | M | SC-403, 404; A05 | **Given** thiếu ảnh hợp lệ **When** đánh giá **Then** ghi "không đánh giá" thay vì dùng ảnh chưa rõ quyền. **R** |
| FR-SIM-01 | **CUT (D-117)** · Simulator phát sự kiện lặp, trễ, mất kết nối | 5 | S | SC-501 | **Given** simulator **When** chạy kịch bản **Then** sự kiện lặp/trễ/mất xuất hiện theo cấu hình. **T** |
| FR-SIM-02 | **CUT (D-117)** · Chống tạo trùng theo định danh sự kiện | 5 | S | EX-713; SC-501 | **Given** sự kiện trùng định danh **When** nhận **Then** chỉ ghi một bản. **T** |
| FR-SIM-03 | **CUT (D-117)** · Dữ liệu gắn `nguồn = giả lập`; không dùng để kết luận thực tế | 5 | S | EX-774; SC-502 | **Given** dữ liệu giả lập **When** hiển thị **Then** có nhãn; báo cáo tách riêng. **T** |
| FR-SIM-04 | **CUT (D-117)** · Thiết bị im lặng ≠ "bình thường" (trạng thái "không biết") | 5 | S | SC-503 | **Given** thiết bị không phát trong khoảng cấu hình **When** kiểm tra **Then** trạng thái Không rõ, không phải Bình thường. **T** |

### 4.15. ANL — Phân tích vận hành và điện nước (CR-012; D-186, D-187)

Tất cả số liệu của nhóm này là **dữ liệu giả lập** (D-116, D-022): không cư dân thật, không đồng hồ thật. Điện chỉ phục vụ phân tích. FR-ANL-05 và FR-ANL-06 tách từ ANL-02 của CR-012 để mỗi FR có một hành vi kiểm chứng được. Đặc tả chi tiết: `docs/plan/kpi-dashboard-spec-0712.md` (gọi tắt spec).

| ID | Yêu cầu | Đ | Ưu | Truy vết | AC |
|---|---|---|---|---|---|
| FR-ANL-01 | Lưu bộ thuộc tính mô tả: dự án (mã, tỉnh/thành, phường/xã, địa chỉ, tọa độ, tiện ích chung), tòa (số tầng, năm bàn giao), căn (loại căn, số phòng ngủ, số phòng vệ sinh, hướng, vị trí, view, nội thất, chỗ xe, thú cưng, số người ở, tình trạng ở, giá thuê tham chiếu). Diện tích dùng cột có sẵn của căn. Mọi hàng giả lập có nhãn nguồn dữ liệu | 3 | M | CR-012 ANL-01; SC-601; FR-RES-01 | **Given** dữ liệu giả lập đã nạp **When** truy vấn hồ sơ một căn **Then** có đủ thuộc tính trên, mỗi hàng mang nhãn nguồn dữ liệu khác `real`, không chứa họ tên, số điện thoại hay địa chỉ thật. **T + R** |
| FR-ANL-02 | Trưởng/phó BQL (và BQT, chỉ đọc) xem dashboard tổng quan theo tòa và kỳ: thẻ chỉ số có mốc so sánh với kỳ trước và cùng kỳ năm trước, biểu đồ 24 kỳ kèm dự báo kỳ tới, bản đồ nhiệt tầng × căn, thất thoát đồng hồ tổng so với tổng các căn. Kỳ chưa khóa chỉ số ghi "tạm tính". Không hiện tên người | 3 | M | CR-012 ANL-02; BR-774, 783, 784; SC-602; FR-AI-14, FR-AUD-03, 04 | **Given** kỳ đã khóa chỉ số trên dữ liệu giả lập **When** BQL mở dashboard của một tòa **Then** mỗi thẻ có số và mốc so sánh, số nước của tòa bằng tổng nước các căn, biểu đồ có đủ 24 kỳ, bản đồ nhiệt có một ô cho mỗi căn, phản hồi không chứa tên người và giao diện ghi "Dữ liệu giả lập". **When** chọn kỳ chưa khóa **Then** các thẻ ghi "tạm tính" (bản hiện tại từ chối kỳ chưa khóa, xem §10). **T** |
| FR-ANL-03 | Cư dân xem điện nước của căn mình (quan hệ cư trú hiệu lực): so với kỳ trước, cùng kỳ năm trước, nhóm căn tương tự (cùng loại căn, cùng nhóm số người); hạng thấp, trung bình, cao; một câu giải thích theo mẫu cố định, không dùng mô hình ngôn ngữ; nút báo rò rỉ tạo phản ánh có sẵn số liệu | 3 | M | CR-012 ANL-03; BR-763; SC-603; FR-AUTH-03, FR-TKT-01 | **Given** cư dân của căn A-0101 **When** mở "Điện nước của tôi" kỳ 2026-11 **Then** thấy mức dùng nước, mức tăng so với kỳ trước và cùng kỳ năm trước, hạng trong nhóm và câu giải thích đúng mẫu. **When** yêu cầu số liệu căn khác **Then** bị từ chối (403). **When** bấm báo rò rỉ **Then** có phản ánh mới, mô tả chứa số liệu của kỳ. **T** |
| FR-ANL-04 | Điện của căn lưu riêng, chỉ để phân tích và cảnh báo: không đi qua chỉ số nước, không vào thông báo phí hay công nợ; giao diện ghi "giả lập, không tính phí" | 3 | M | CR-012 ANL-04; D-014; SC-604 | **Given** kỳ có dữ liệu điện giả lập **When** lập và phát hành thông báo phí của kỳ **Then** không có dòng điện nào trong thông báo và công nợ. **When** xem số điện trên dashboard hoặc "Điện nước của tôi" **Then** có nhãn "giả lập, không tính phí". **T + R** |
| FR-ANL-05 | Bảng bất thường liệt kê cờ A3 thật (FR-AI-12…14) cùng gợi ý tính từ dữ liệu (căn trống có dùng nước, lệch nhóm tương tự, dự báo); mỗi dòng bấm sang chi tiết căn; Kỹ thuật chỉ thấy cờ của tòa được giao | 3 | M | CR-012 ANL-02; BR-771…773; SC-605; FR-AI-13 | **Given** dữ liệu giả lập kỳ 2026-11 **When** mở bảng bất thường **Then** thấy đúng các cờ theo nhãn chèn (A-0101 `zscore`, B-0805 `jump`, A-0902 `zero_streak`, B-0703 `jump`, tòa A `master_loss`), căn đối chứng A-0703 không có cờ. **When** Kỹ thuật tòa A mở bảng **Then** không thấy cờ tòa B. **T** |
| FR-ANL-06 | Trưởng/phó BQL tạo phiếu kiểm tra từ một cờ mở; mỗi cờ chỉ có một phiếu: bấm lần hai (hoặc gửi trùng khóa chống trùng) trả lại phiếu cũ; căn đã có phiếu kiểm tra rò rỉ đang mở thì cờ gắn vào phiếu đó | 3 | M | CR-012 ANL-02; BR-773; SC-605; FR-TKT-01; FR-AUD-02 | **Given** cờ mở của một căn **When** bấm "Tạo phiếu" **Then** có phiếu mới, mô tả chứa số liệu kỳ, dòng cờ hiện mã phiếu, có nhật ký. **When** bấm lần hai **Then** trả mã phiếu cũ, không tạo phiếu thứ hai. **When** cờ đã đóng hoặc cấp tòa **Then** bị từ chối. **T** |

---

## 5. Yêu cầu phi chức năng (chọn lọc — ISO/IEC 25010; mức OWASP ASVS chọn lọc, không tuyên bố chứng nhận)

| ID | Nhóm | Yêu cầu | Đ | Truy vết | AC |
|---|---|---|---|---|---|
| NFR-01 | Bảo mật — xác thực | Đăng nhập bằng danh tính riêng; mật khẩu lưu dạng băm có muối; khóa tạm khi thất bại liên tiếp; phiên hết hạn | 1 | proposal §4.1 (ASVS); SC-109 | **Given** 5 lần sai liên tiếp **When** thử lần thứ 6 **Then** bị khóa tạm (số lần và thời gian cấu hình); mật khẩu không xuất hiện ở nhật ký/DB dạng rõ. **T** |
| NFR-02 | Bảo mật — phân quyền | Kiểm quyền **phía máy chủ** cho mọi thao tác; không dựa vào ẩn giao diện | 1 | SC-109 | **Given** thao tác không có quyền **When** gọi trực tiếp **Then** từ chối. **T** |
| NFR-03 | Bảo mật — dữ liệu | Truyền dữ liệu qua kênh mã hóa; dữ liệu nhạy cảm không ghi nhật ký ứng dụng; kiểm tra đầu vào; chống tấn công phổ biến (chọn lọc theo ASVS) | 1 | proposal §4.1 | **Given** danh sách kiểm ASVS chọn lọc **When** rà soát **Then** mỗi mục có kết quả đạt/không áp dụng kèm lý do. **R** |
| NFR-04 | Riêng tư — PII | Dữ liệu cá nhân gắn nhãn PII; tối thiểu hóa; không PII thật trong repo/dữ liệu demo; khung bảo vệ dữ liệu cá nhân: Luật 91/2025/QH15 và NĐ 356/2025/NĐ-CP, không tuyên bố tuân thủ *(rev.5, CR-010; D-136)* | 1 | D-022; BA-03; SC-413, 414 | **Given** kho mã nguồn **When** quét **Then** không có dữ liệu cá nhân thật. **R + T** |
| NFR-05 | Toàn vẹn | Giao dịch tiền và nhật ký không mất khi lỗi giữa chừng; ghi nhận tiền/lượt QR/đặt chỗ theo giao dịch nguyên tử | 1 | SC-203, 407, 422 | **Given** lỗi giữa lúc ghi thu **When** khôi phục **Then** hoặc đã ghi đủ hoặc không ghi. **T** |
| NFR-06 | Tiền tệ, thời gian, ngôn ngữ | VND (số nguyên đồng, không sai số làm tròn); múi giờ Asia/Ho_Chi_Minh; giao diện tiếng Việt có dấu | 1 | proposal §5.6; SC-412 | **Given** phép tính phí **When** so tính tay **Then** không lệch đồng; ngày giờ hiển thị theo múi giờ. **T** |
| NFR-07 | Khả dụng demo / online | Chạy online trên VPS staging và prod của nhóm (D-116) với dữ liệu tổng hợp; có thể khôi phục dữ liệu mẫu; sẵn sàng pilot nhưng không cam kết SLA hay vận hành với cư dân thật *(rev.4, CR-005)* | 1 | D-004; SC-431 | **Given** môi trường demo **When** nạp lại dữ liệu mẫu **Then** trạng thái đầu kịch bản được khôi phục. **T** |
| NFR-08 | Hiệu năng demo (giữ chỗ) | Phát hành 1 kỳ cho toàn bộ căn ≤ ((60 s)); thao tác thường ≤ ((2 s)) với dữ liệu 2 tòa | 1 | SC-431, 432; T-02 | **Given** dữ liệu 2 tòa **When** phát hành kỳ **Then** trong ngưỡng cấu hình; số liệu chỉ phục vụ demo. **T** |
| NFR-09 | Dễ bảo trì/cấu hình | Giá trị nghiệp vụ không gắn cứng; phụ thuộc ngoài đi qua giao diện chuẩn (adapter) | 1 | FR-CFG-01; proposal §3.2D | **Given** rà soát mã **When** tìm hằng số nghiệp vụ **Then** không có đơn giá/ngưỡng/quota cứng. **R** |
| NFR-10 | Khả năng kiểm thử | Mỗi FR có test tương ứng; có bộ dữ liệu tổng hợp tham số hóa (DS-1…DS-9) | 1 | success-criteria §7 | **Given** FR đã làm **When** chạy test **Then** có test truy vết về FR. **R** |
| NFR-11 | Khả năng giải thích AI | AI kèm độ tin cậy và nguồn; lưu mô hình/phiên bản; tách dữ liệu tổng hợp/công khai/thật khi đánh giá | 3 | proposal §4.3; E3, E4 | **Given** báo cáo đánh giá **When** xem **Then** mỗi chỉ số ghi cỡ mẫu và loại dữ liệu. **R**; BR-766, 776 |
| NFR-12 | Sao lưu | Sao lưu PostgreSQL và thư mục tệp hằng ngày; **RPO 24 giờ, RTO 4 giờ** (D-098); diễn tập khôi phục trước demo | 1 | USER DECISION (D-098) | **Given** bản sao lưu hằng ngày **When** diễn tập khôi phục **Then** dữ liệu khớp, khôi phục xong ≤ 4 giờ, mất ≤ 24 giờ dữ liệu. **T** |
| NFR-13 | Khả dụng ngoại tuyến (hạn chế) | Mất mạng tại chốt/hiện trường: quy trình **nhập bù** thủ công; không cam kết đồng bộ tự động ở phiên bản đầu | 2 | EX-723, 743; O-18 | **Given** mất mạng giả lập **When** nhập bù **Then** bản ghi đánh dấu và có thời điểm thực tế. **S** |

---

## 6. Ràng buộc và giả định đã áp dụng

| ID | Ràng buộc/giả định | Nhãn · Nguồn |
|---|---|---|
| C-1 | Nhóm 2 người; thời gian chưa biết; không rubric; tiêu chí tự xác định | USER · D-029, D-032 |
| C-2 | Production-grade online, 2 tòa dữ liệu mô phỏng, không PII thật (rev.4: thay "Prototype") | USER · D-004, D-022, D-023, D-116 |
| C-3 | IoT chỉ giả lập; không CCTV/barrier/BMS/thẻ vật lý/ANPR | USER · D-012, D-017 |
| C-4 | Thanh toán thật và tiền điện sinh hoạt ngoài | USER · D-014; BA-05 |
| C-5 | BQL chỉ trả lời khảo sát; các mục cần BQL xác nhận (Q05, Q08, Q10, C03) là **ASSUMPTION** chưa kiểm chứng | USER · D-027; BA-16 |
| C-6 | Khung bảo vệ dữ liệu cá nhân: Luật 91/2025/QH15 và NĐ 356/2025/NĐ-CP, **không tuyên bố tuân thủ**, chưa đối chiếu toàn văn; các điều pháp lý khác **chưa chọn/đối chiếu** *(rev.5, CR-010)* | USER DECISION D-136 (khung) · SOURCE CLAIM · C07–C09, C13 |
| C-7 | Các giá trị giữ chỗ ((…)) là cấu hình, chưa phải số liệu nghiệp vụ | PROPOSAL |
| C-8 | Chưa chọn kiến trúc/stack; yêu cầu viết **độc lập công nghệ** | USER · D-006 (PROPOSAL), D-031 |

## 7. Ma trận truy vết P → FR → SC

| Quy trình | FR | SC | DEMO |
|---|---|---|---|
| P-01 | FR-RES-01…10, FR-RES-16, FR-AUTH-01…07 | SC-102, 109 | DEMO-01, 07 |
| P-02 | FR-MTR-01…09, FR-OCR-01…03 | SC-103, 401…404 | DEMO-01 |
| P-03 | FR-FEE-01…11, FR-CFG-01…02 | SC-104, 105, 117 | DEMO-01 |
| P-04 | FR-PAY-01…10 | SC-106, 107, 422 | DEMO-01 |
| P-05 | FR-PAY-11…18 | SC-107, 108 | DEMO-06 |
| P-06 | FR-TKT-01…10 | SC-110 | DEMO-02 |
| P-07 | FR-EMG-01…05 | SC-111 | DEMO-02 |
| P-08 | FR-MNT-01…09, FR-QR-01…03 | SC-112, 201 | DEMO-03 |
| P-09 | FR-NTF-01…08 | SC-113 | — |
| P-10 | FR-QR-04…12 | SC-202…208 | DEMO-04 |
| P-11 | FR-AI-01…06, FR-AI-16 | SC-301, 302, 305 | DEMO-02 |
| P-12 | FR-AI-07…11 | SC-303, 305 | DEMO-08 |
| P-13 | FR-AI-12…15 | SC-304 | DEMO-08 |
| P-14 | FR-AUD-01…07 | SC-114, 411 | — |
| P-15 | FR-RES-11…15 | SC-115 | DEMO-07 |
| P-16 | FR-AMN-01…09 | SC-116, 407 | DEMO-05 |
| IoT giả lập — **CUT (D-117)** | FR-SIM-01…04 | SC-501…504 | DEMO-09 |
| Phân tích vận hành (CR-012; mở rộng P-13, P-14) | FR-ANL-01…06 | SC-601…606 | DEMO-10 |
| NFR | NFR-01…13 | SC-411…414, 421…423, 431…432 | — |

**Phủ khả năng đã duyệt:** L1 (RES), L2 (AUTH), L3 (FEE, CFG), L4 (MTR), L5 (PAY), L6 (TKT, EMG), L7 (MNT), L8 (NTF), L9 (AUD), V1 (RES-11…15), U1 (AMN), Q1–Q3 (QR), A1–A3 (AI), A4 (OCR), IoT giả lập (SIM). Không có FR ngoài phạm vi proposal.

## 8. Điều chưa rõ (Open Questions) — không tự trả lời

| ID | Câu hỏi | Mặc định đang dùng | Ảnh hưởng FR |
|---|---|---|---|
| SR-01 | Ma trận quyền ở §3 là đề xuất; BQL thật có tách chức danh như vậy không (mỗi vị trí một người — S02)? | Tách khi có thể, cấu hình tắt được | FR-AUTH-04, FR-FEE-07 |
| SR-02 | Vai trò "Điều phối viên" thực tế là chức danh nào? | Hành chính/CSKH kiêm | FR-TKT-02/03 |
| SR-03 | Số lần/thời gian khóa đăng nhập, độ dài mật khẩu | Cấu hình, chốt ở thiết kế | NFR-01 |
| SR-04 | Danh sách kiểm ASVS chọn lọc cụ thể | Chốt ở TASK-007 (security design) | NFR-03 |
| SR-05 | Ngưỡng tối thiểu số kỳ lịch sử cho A3 | Cấu hình; mặc định vài kỳ (giữ chỗ) | FR-AI-12 |
| SR-06 | Retention và yêu cầu xóa dữ liệu cá nhân theo khung Luật 91/2025/QH15 và NĐ 356/2025/NĐ-CP (D-136; chưa đối chiếu điều khoản) *(rev.5, CR-010)* | Giữ chỗ 12 tháng cho log QR/ảnh; yêu cầu xóa chưa xác định | FR-AUD-06, EX-782 |
| SR-07 | Có cần xuất chứng từ dạng PDF cho biên nhận/thông báo? | Xuất được để in; định dạng chốt ở thiết kế | FR-PAY-08 |
| SR-08 | Danh mục tiện ích thật | Người dùng cung cấp sau | FR-AMN-01 |
| SR-09 | Giá trị giữ chỗ (7 ngày, 3 ngày, 5 QR, 12 tháng…) | Cấu hình | nhiều FR |
| SR-10 | Thời hạn được xem lịch sử sau khi hết quan hệ (FR-RES-16) | Theo retention của loại dữ liệu (CR-001 OPEN) | FR-RES-16 |
| SR-11 | Danh mục khóa cấu hình theo nhóm `money`/`deadline`/`resident_rights`/`technical` | Khóa chưa phân loại xử lý như cần duyệt (D-067) | FR-CFG-01 |
| SR-12 | Căn cứ biểu giá nước (quyết định giá của UBND tỉnh; TT 145/2025) và phí trông giữ xe | Ghi loại căn cứ, dữ liệu tổng hợp (A28, A29) | FR-CFG-02 |
| SR-13 | Quy tắc cho kỳ đầu, kỳ chuyển lịch, kỳ bất thường | Không tự cấp định mức đầy đủ, không tự sinh tiền nước (D-076, D-077) | FR-FEE-09, FR-MTR-09 |
| SR-14 | Định mức nước theo nhân khẩu (per_person) | Ngoài prototype; chỉ per_meter (D-076) | FR-FEE-04 |
| SR-15 | Điện căn hộ do ai ký hợp đồng và thu (CR-012 §1: thường EVN thu trực tiếp từng hộ, chưa dẫn văn bản) | ASSUMPTION: BQL không lập hóa đơn điện; điện chỉ giả lập để phân tích | FR-ANL-04 |
| SR-16 | Ngưỡng gợi ý căn trống dùng nước, lệch nhóm tương tự, quy tắc chia nhóm căn tương tự | Cấu hình `ai.a3.vacant_m3`, `ai.a3.peer_ratio`; nhóm theo loại căn và số người, nhóm dưới 5 căn bỏ điều kiện số người (spec §2.1) | FR-ANL-03, FR-ANL-05 |

## 9. Checkpoint TASK-005

- *Đã xong:* SRS gọn gồm ma trận quyền, các FR bản đầu (rev.1 nâng lên 146 FR, xem §10; từ rev.4 trừ 4 FR SIM bị CUT thì còn 142 trong phạm vi; CR-006 thêm năm FR PAY ⇒ 151 FR, 147 trong phạm vi; số hiện tại: RES 16, AUTH 7, CFG 2, FEE 11, MTR 9, PAY 23 (CR-006 thêm 5), TKT 10, EMG 5, MNT 9, QR 12, NTF 8, AMN 9, AUD 7, AI 16, OCR 3, SIM 4 CUT, ANL 6 (CR-012, rev.6; ⇒ 157 FR, 153 trong phạm vi)) kèm AC Given/When/Then, 13 NFR, ràng buộc, ma trận truy vết P→FR→SC.
- *Quyết định mới:* không có USER DECISION mới; mọi quyền và giá trị là PROPOSAL/ASSUMPTION có nhãn.
- *Chờ:* SR-01…SR-09; bạn duyệt SRS sau khi có bộ mô hình UML (TASK-005b) — **Gate 1**.
- *Bước tiếp:* TASK-005b (use case, domain model, activity, state, sequence mức hệ thống). Vẫn chưa kiến trúc/ERD/API/code.


## 10. Ghi nhận sửa đổi rev.1 (CR-001, 19/10/2026)

- *Đã áp dụng:* CR-001 mục 01–08 theo D-061…D-077: 22 dòng mới ở §3, sửa ô HC hàng duyệt quan hệ cư trú; sửa FR-RES-03, 05, FR-AUTH-03, 04, FR-CFG-01, 02, FR-FEE-07, 08, 09, FR-MTR-07, FR-PAY-14, 15, FR-EMG-01, 02; thêm FR-RES-16, FR-MTR-09, FR-PAY-18, FR-EMG-05, FR-AI-16 ⇒ **146 FR**; §7 và §8 (SR-10…SR-14) cập nhật.
- *Đã áp dụng (PR #238, người dùng duyệt 04/12/2026):* CR-006 (D-123, D-165, D-166): sửa §1 ngoài phạm vi và FR-PAY-07; thêm năm FR thanh toán VietQR/SePay (PAY số 19 đến 23).
- *Không phải:* phê duyệt Gate 3; các mục OPEN của CR-001 chưa quyết định.
- *Bước tiếp:* đồng bộ PlantUML (SD-02, SD-03, SD-13, SD-14), ma trận quyền và các DRAFT TASK-007.
- *Đã áp dụng (rev.6, 07/12/2026):* [CR-012](change-request-cr-012-v0.1.md) (D-186, D-187; đã duyệt): §4.15 thêm sáu FR ANL (đợt 3 mở rộng; ANL-01…04 của CR cộng FR-ANL-05, 06 tách từ ANL-02) ⇒ 157 FR, 153 trong phạm vi; ba dòng quyền ở §3; §1 ghi điện chỉ giả lập để phân tích; SR-15, SR-16; §7 thêm dòng phân tích vận hành. Thay đổi lược đồ: sáu bảng mới trong DBML rev.6.
- *Khoảng cách đã biết giữa SRS và bản hiện thực (07/12/2026):* (1) AC của FR-ANL-02 về "tạm tính": API hiện chỉ trả kỳ đã khóa chỉ số, kỳ chưa khóa trả 422 (`PERIOD_NOT_LOCKED`); nhãn "Tạm tính" đã có ở giao diện nhưng chưa được kích hoạt. (2) Vai Kế toán và Hành chính/CSKH ở ma trận §3 là "nên có" theo spec §5.5; menu hiện mở màn tổng quan cho Trưởng/phó BQL và BQT. (3) Thẻ tài chính chỉ có kỳ hiện tại, chuỗi 24 kỳ tài chính chỉ có trong notebook (kế hoạch pivot §E.1, E5).
