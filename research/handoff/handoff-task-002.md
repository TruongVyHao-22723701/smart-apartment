# Handoff — TASK-002: Business Domain & System Boundary Mapping

**Ngày:** 18/10/2026 · **Trạng thái:** DRAFT · Dùng để mở session mới mà không cần đọc lại lịch sử hội thoại.

---

## 1. Bối cảnh (đọc trước)

- Đề tài: Hệ thống thông tin quản lý chung cư thông minh (đồ án tốt nghiệp CNTT, học thuật).
- Giai đoạn: Discovery đã xong (TASK-001). Đang chuyển sang Business Analysis.
- Quy tắc làm việc: xem [CLAUDE.md](../../CLAUDE.md). Điểm chính: không code, không tự chốt MVP/stack/kiến trúc; phân biệt FACT / SOURCE CLAIM / ASSUMPTION / PROPOSAL / APPROVED; không bịa bằng chứng.
- Không tạo BRD, SRS, ERD trong TASK-002.

## 2. Quyết định đã được phê duyệt

Nguồn đầy đủ: [decision-log.md](../decision-log.md).

| ID | Nội dung |
|---|---|
| D-009 | Lõi nghiệp vụ L1–L9 làm hoàn chỉnh, không cắt |
| D-010 | QR Q1–Q3 trong phạm vi ban đầu (QR checkpoint thiết bị; QR khách/shipper/chuyển đồ có thời hạn; xác nhận tại chốt, giả lập) |
| D-011 | AI A1–A3 trong phạm vi ban đầu; OCR A4 làm sau, có nhập tay dự phòng |
| D-012 | IoT chỉ mô phỏng; thiết bị thật là mở rộng |
| D-013 | Chỉ cắt phạm vi khi người dùng yêu cầu |
| D-014 | Tiền điện sinh hoạt: cư dân trả EVN trực tiếp (giả định làm việc, cần xác nhận lại với khảo sát B1) |

**Chưa phê duyệt:** số tòa demo (D-003, OPEN); các DEC01–DEC06 trong [03-gaps-and-decisions.md](../gptwork-synthesis/03-gaps-and-decisions.md) — trừ những mục đã được D-009 đến D-014 trả lời một phần.

## 3. Đọc theo thứ tự này (không đọc lại toàn bộ folder)

1. [proposal/de-xuat-pham-vi-v1.md](../proposal/de-xuat-pham-vi-v1.md) — phạm vi đã duyệt (mục 3.2 là ranh giới chức năng).
2. [gptwork-synthesis/02-discovery-synthesis.md](../gptwork-synthesis/02-discovery-synthesis.md) — domain D01–D08, actor (§2), external systems (§4).
3. [gptwork-synthesis/03-gaps-and-decisions.md](../gptwork-synthesis/03-gaps-and-decisions.md) — C01–C13, Q01–Q12, DEC01–DEC06.
4. [gptwork-synthesis/01-source-inventory.md](../gptwork-synthesis/01-source-inventory.md) — chỉ khi cần truy nguồn Sxx.
5. Tham chiếu theo nhu cầu (không đọc toàn bộ):
   - Ma trận vai trò và quyền: ChatGPT báo cáo chuyên sâu, mục "Stakeholder & Actor Matrix" (dòng ~98–113 trong [file gốc](../orginal/Research%20ChatGPT/Nghiên%20cứu%20chuyên%20sâ-%20Hệ%20thống%20thông%20tin%20quản%20lý%20chung%20cư%20thông%20minh.md)).
   - Vai trò ứng dụng: [SaLink §6.2](../orginal/SaLink%20App/SaLink_Tai_lieu_tham_khao_nghiep_vu_tinh_gon.md), [Sity §5.4](../orginal/Sity%20App/Sity_Tong_quan_tham_khao_do_an_chung_cu_thong_minh.md).
   - Quy trình BQL thực tế: [Quy trình làm việc BQL](../orginal/Quy_trinh_lam_viec_BQL_Do%20chị%20Lisa%20Ha%20làm%20việc%20trong%20bộ%20phận%20quản%20lý%20chung%20cư%20cung%20cấp.md) (chỉ phần tổ chức nhân sự và phương án vận hành).

## 4. Mục tiêu TASK-002

Đầu ra: một tài liệu duy nhất `research/task-002/boundary.md` gồm:

1. **Glossary** (thuật ngữ tiếng Việt và tiếng Anh, có định nghĩa, nguồn Sxx nếu có). Ví dụ: căn hộ, chủ sở hữu, người thuê, thành viên, quan hệ cư trú, BQT, BQL, CĐT, phần sở hữu chung/riêng, thông thủy, ticket, work order, checkpoint QR, QR ra/vào.
2. **Actor catalogue**: mỗi actor có trách nhiệm, tương tác với hệ thống, và ghi chú "không mặc định có quyền" theo mẫu ChatGPT. Ghi nhãn mỗi actor là FACT (có trong khảo sát/quy trình) hay PROPOSAL.
3. **Context diagram** (sơ đồ bối cảnh): hệ thống ở giữa, actor và hệ thống bên ngoài xung quanh. Hệ thống bên ngoài đánh dấu TBD nếu chưa rõ (xem mục 5).
4. **Ranh giới trong/ngoài**: bảng liệt kê từng khả năng (L1–L9, Q1–Q3, A1–A4, IoT) và ghi "trong hệ thống", "tích hợp", hoặc "ngoài phạm vi".
5. **Domain map**: D01–D08 gắn với module đề xuất (không phải danh sách module đã duyệt).
6. **Danh sách điểm trao đổi dữ liệu** (external systems) với trạng thái TBD: cổng thanh toán, email/SMS/Zalo, nhà cung cấp điện nước (EVN, cấp nước), camera/barrier, thiết bị IoT (giả lập).
7. **Mục mở**: các câu hỏi còn lại (xem mục 6) và ảnh hưởng của chúng tới ranh giới.

Tiêu chí hoàn thành:
- Mọi module trong proposal mục 3.2 đều có vị trí trong ranh giới.
- Mọi actor có nguồn hoặc được đánh dấu PROPOSAL.
- Mọi mục TBD đều có câu hỏi tương ứng trong mục 6.
- Không có chức năng nào mới ngoài proposal; nếu phát hiện, ghi vào mục mở chứ không tự thêm.

## 5. Ràng buộc đã biết cho ranh giới

- **Số tòa:** chưa chốt (D-003). Vẽ theo mô hình multi-tòa, ghi giả định "demo có thể một hoặc hai tòa".
- **Tiền điện:** BQL không thu tiền điện sinh hoạt (D-014). Điện công cộng vẫn là chi phí BQL. Ghi là giả định.
- **Bảo vệ dữ liệu cá nhân:** hai báo cáo AI mâu thuẫn về luật áp dụng (Nghị định 13/2023 hay Luật 91/2025). Ranh giới phải ghi "PII" cho dữ liệu cư dân, không chọn luật cụ thể.
- **Cơ quan nhà nước:** không mặc định có API hay tài khoản. Đăng ký cư trú không thay thế được bằng hệ thống này.
- **Thanh toán:** là dịch vụ bên ngoài (adapter), không tự xử lý thẻ và không làm trung gian thanh toán.
- **IoT:** chỉ giả lập. Thiết bị thật nằm ngoài boundary.

## 6. Câu hỏi còn mở (ảnh hưởng ranh giới)

| ID | Câu hỏi | Ảnh hưởng | Ai trả lời |
|---|---|---|---|
| DEC01 / D-003 | Số tòa demo; prototype hay pilot | Số đơn vị trong boundary | Người dùng |
| DEC04 | Bên giữ bản chính dữ liệu cư dân và phí | Ranh giới với hệ thống kế toán và Excel hiện có | Người dùng + BQL |
| Q05 | Ai xác minh chủ/thuê và khi chuyển đi thì quyền kết thúc lúc nào | Quan hệ cư trú (L1) | BQL |
| Q09 | Thông báo: kênh nào, ai xem camera/dữ liệu cá nhân, giữ bao lâu | Ranh giới với kênh bên ngoài và PII | BQL + người phụ trách dữ liệu |
| Q08 | Quy trình khách, shipper, chuyển đồ, thi công thực tế | Phạm vi Q2–Q3 | Bảo vệ/BQL |
| C03 | Tiền điện (đã có D-014, cần xác nhận khảo sát) | Ranh giới phí điện | Người dùng |
| Q10 | Quỹ bảo trì 2% và BQT: có nằm trong hệ thống không | Ranh giới với quản trị tài chính | BQT/BQL |

## 7. Nguồn bổ sung người dùng cung cấp (18/10/2026)

Người dùng gửi 3 đường dẫn Scribd. Kết quả đọc giới hạn, chỉ dùng làm ngữ cảnh, không phải nguồn xác minh:

- **Thông báo phí tháng 10/2025 của một tòa (389 Dream Home):** cho thấy thông báo phí gồm mã căn hộ, tên cư dân, nợ kỳ trước và hạn thanh toán (05 hàng tháng). Thanh toán bằng chuyển khoản hoặc tiền mặt. Văn bản có thông tin cá nhân của cư dân; không sao chép vào hồ sơ dự án.
- **"Bảng mô tả quy trình quản lý thu phí":** không đọc được nội dung (trang bị cắt, cần đăng nhập). Cần người dùng dán nội dung nếu muốn sử dụng.
- **Hợp đồng BQT sửa ngày 25/01/2026 (Bcons Garden, bên B là công ty dịch vụ):** cho thấy mô hình BQT ký hợp đồng với công ty dịch vụ để quản lý tài chính, cư dân, bảo vệ; BQT phê duyệt kế hoạch. Chỉ đọc được trang 1 trên tổng 71 trang. Cần bản đầy đủ để lấy điều khoản phí, bảo trì và chấm dứt hợp đồng.

**Ý nghĩa cho TASK-002:** mô hình "BQT ký hợp đồng với đơn vị vận hành" là một actor/ranh giới cần đưa vào boundary (đơn vị vận hành là bên ngoài BQT). Ghi là SOURCE CLAIM, chưa đối chiếu nhiều nguồn.

## 8. Cách làm việc để không lặp lại

- Không đọc lại các file Gemini hay ChatGPT để tìm lại nội dung đã tóm tắt trong file 02 và 03. Chỉ mở đúng dòng cần trích.
- Mỗi kết luận có nhãn và liên kết tới Sxx hoặc tới proposal.
- Ghi câu hỏi mới vào mục 6, không tự trả lời.
- Khi xong, cập nhật [decision-log.md](../decision-log.md) và báo lại người dùng các mục đang chờ.
