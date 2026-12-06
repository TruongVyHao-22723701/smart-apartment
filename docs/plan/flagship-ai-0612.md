# Tính năng nổi bật để demo: Trung tâm điều phối sự cố thông minh (06/12/2026)

Trạng thái: PLAN của coordinator theo lời người dùng 06/12/2026: "plan và điều phối build hoàn chỉnh chức năng thông minh quản lý
chung cư, để khi demo thì demo 1 chức năng nổi bật nhất của đề tài, do your best". Ghi quyết định **D-176** (số thực tế lấy bằng `declog.py next` khi commit; không chia trước,
"tính năng nổi bật") ở PR đầu tiên của luồng W1.

## 1. Chọn gì và vì sao
**Chọn: I1 mở rộng = "Trung tâm điều phối sự cố thông minh"** (phát hiện → phân loại → gộp sự cố → điều phối → báo cư dân → học lại).
- Đúng hướng AI chính đã duyệt (D-171, audit §7.4: I1 chính, I2 phụ, I3 nếu còn giờ).
- Nằm giữa luồng nghiệp vụ trung tâm (cư dân ↔ CSKH/BQL ↔ kỹ thuật), giải đúng nỗi đau trong khảo sát BQL thật (quá tải phản ánh,
  nhiều hộ cùng báo một sự cố) → GVHD thấy "thông minh gắn nghiệp vụ", không phải chatbot.
- Đã có nền: TF-IDF+e5 trộn, bộ phân loại cặp trùng học được, đánh giá trước/sau, trang "Đánh giá mô hình" (#278/#280/#284/#289).
- #288 (dự báo + bất thường nước, học trên dữ liệu đồng hồ thật BDG2/LEAD) **không demo riêng**: thành nguồn sự cố thứ hai đổ
  vào cùng trung tâm ("AI thấy căn 1204 dùng nước gấp 3 cùng kỳ → mở phiếu rò rỉ 1 chạm"). Một câu chuyện, hai mô hình.
- Loại: I4 nợ phí (đạo đức gắn nhãn cư dân, dữ liệu sinh), I6 bảo trì dự đoán (không có cảm biến).

## 2. Kịch bản demo (≈ 4 phút, dữ liệu tổng hợp)
1. **Cư dân** (điện thoại, PWA) gõ tự nhiên, không dấu cũng được: "tran nha tam ri nuoc, chac nha tren vo ong" (+ ảnh). Ngay khi gõ:
   AI gợi ý nhóm *Cấp thoát nước*, mức *Khẩn*, đội *Kỹ thuật*, kèm **lý do** (từ/cụm quyết định, độ tin cậy) và "**3 phản ánh
   tương tự ở tầng 12–13 trong 2 giờ qua**".
2. **CSKH/BQL — Bảng điều phối**: hàng đợi xếp theo ưu tiên AI + **nguy cơ trễ hạn**; **cụm sự cố** gộp 4 phản ánh "mất nước tòa A"
   thành 1 sự cố; *Chấp nhận gợi ý* 1 chạm hoặc *Sửa nhãn* (lần sửa được lưu để mô hình học: kNN ngay + huấn luyện lại).
3. **Cảnh báo nước (#288)** hiện trong cùng bảng: căn có tiêu thụ lệch → *Tạo phiếu kiểm tra rò rỉ* → vào chính hàng đợi.
4. **Kỹ thuật** nhận sự cố, cập nhật tiến độ → **mọi cư dân trong cụm** nhận thông báo trong app (một lần, không spam).
5. **Bằng chứng**: trang "Đánh giá mô hình" (từ khóa cũ vs TF-IDF vs e5 vs trộn; confusion matrix; trùng P/R; tập thử người viết;
   kết quả âm ghi thật). **Kill switch** tắt AI → luồng thủ công vẫn chạy (ADR AI Gateway, D-050).

## 3. Phạm vi (định nghĩa xong)
| # | Hạng mục | Ghi chú |
|---|---|---|
| F1 | Gợi ý trực tiếp khi cư dân gõ (debounce), có lý do + độ tin cậy | API triage đã có; thêm giải thích (đóng góp đặc trưng TF-IDF / ví dụ gần nhất) |
| F2 | Cụm sự cố: gộp phản ánh trùng thành 1 incident (bảng mới chỉ THÊM), cha–con, gộp/tách thủ công | dùng bộ phân loại cặp #289; ngưỡng đã chọn trên val |
| F3 | Bảng điều phối CSKH/BQL: hàng đợi theo ưu tiên AI, nguy cơ trễ hạn (I5: trung vị theo nhóm → LR nếu kịp), chấp nhận/sửa 1 chạm | không thêm quyền mới nếu được; đổi grants → opus review |
| F4 | Học từ lần sửa: lưu nhãn sửa (đã che PII) → kNN tức thì; nút huấn luyện lại cho QTHT, có audit; số trước/sau | mẫu `triage/semantic.ts` |
| F5 | Thông báo trong app cho mọi cư dân trong cụm khi trạng thái sự cố đổi | dùng NTF sẵn có |
| F6 | #288: hoàn thiện, bỏ nháp; cảnh báo nước → "Tạo phiếu" vào hàng đợi | D-176 gộp; opus review đã có một lần |
| F7 | Seed kịch bản demo: ~30 phản ánh tổng hợp có cụm thật (mất nước tòa A, thang máy B tầng 5…), 1 căn rò rỉ nước | add-only như #286 |
| F8 | e2e `DEMO-FLAGSHIP` chạy đúng kịch bản §2 trên CI; ảnh chụp từng bước cho slide | e2e chạy trên `main` |
| F9 | Kịch bản thuyết trình 1 trang + số liệu chốt (đọc từ `metrics.json`) | không sửa tệp chưa commit của người dùng trong checkout gốc |

Ngoài phạm vi: LLM ngoài cho triage (Gemini dành cho trợ lý I2), mô hình ảnh, tự động phân công không qua người.

## 4. Giao việc
- **W1 (F1–F5, F7–F9)**: phiên "Chức năng thông minh nổi bật" (người dùng mở; đang có ngữ cảnh #288). Opus. Nhánh mới
  `claude/flagship-triage` từ `main`; PR theo từng phần (F7 seed + F2 bảng trước, rồi F1/F3, F4, F5, F8).
- **W2 (F6)**: cùng phiên, làm TRƯỚC (nhỏ): rebase #288 lên main, bỏ nháp, PR sẵn sàng.
- Chủ sở hữu tệp: `apps/api/src/modules/ai/triage/**`, `ai/forecast/**`, `ml/` (trừ `ml/assistant-intent`), trang phản ánh/điều phối
  phía CSKH/BQL. Phiên `qa-roles` và `gap-apps` không sửa các tệp này (báo cho W1 nếu thấy lỗi). Phiên trợ lý (`ai/assistant`)
  giữ phần của mình; trang "Đánh giá mô hình" hai phiên cùng thêm mục → mỗi phiên một component riêng, chỉ thêm dòng render.
- Coordinator: merge khi CI `checks` xanh + không còn High; sau mỗi merge báo các PR còn mở `sync:main`.

## 5. Mốc
- 06/12 tối: #288 merge; seed + bảng incident.
- 07/12 trưa: F1–F5 trên main; 07/12 tối: F8 e2e xanh, staging deploy (người dùng chạy prod).
- 08/12 trở đi: chỉ sửa lỗi.

## 6. Ràng buộc bổ sung (người dùng, 06/12/2026)
- ~~**Không LLM:** trung tâm điều phối và dự báo nước không gọi Gemini/LLM nào, kể cả nút tóm tắt. Câu giải thích sinh từ số liệu theo mẫu ("Giữ không LLM").~~
  **Thay bởi D-181 (06/12/2026, "chức năng nào cần thì cho gọi api gemini"):** gộp, gợi ý, dự báo vẫn chạy cục bộ; chỉ thêm nút
  "Giải thích bằng AI" theo nhu cầu cho một cụm sự cố và một căn nước cần kiểm tra, gửi số liệu tổng hợp, lỗi thì dùng câu cục bộ.
- #288 đã merge (nguồn cảnh báo nước); F6 chỉ còn nút "Tạo phiếu kiểm tra rò rỉ" từ trang Dự báo nước vào hàng đợi điều phối.
