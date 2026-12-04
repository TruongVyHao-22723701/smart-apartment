# Audit chuyên gia độc lập: đối chiếu vận hành thực tế — v0.1

**Ngày:** 04/12/2026 · **Nhánh:** `claude/expert-audit` (tách từ `origin/main` @ `990d4b2`, #233) · **Đề bài:** `docs/plan/prompt-audit-expert.md`
**Vai:** BA vận hành chung cư VN + Senior QA + Security Tester · **Phạm vi:** chỉ đọc và kiểm tra, không sửa code/test/seed/SRS.
**Nhãn:** FACT (đọc trong repo/nguồn chính) · SOURCE CLAIM (nguồn thứ cấp, quảng cáo) · ASSUMPTION/Nghi vấn (chưa có bằng chứng đủ).

---

## 1. Tóm tắt điều hành

1. **Đánh giá tổng thể:** phần lõi nghiệp vụ (cư trú lập ≠ duyệt, chỉ số nước có ảnh và kiểm lần hai, lô phí qua duyệt, sổ cái chỉ-thêm, đảo bút toán, phản ánh → work order → nghiệm thu, sự cố khẩn, bảo trì có QR, thông báo qua duyệt, audit) **đúng hướng và chặt hơn mức thường thấy** ở phần mềm quản lý chung cư thương mại. Kiểm mã nhóm rủi ro cao (xác thực, tiền, phân quyền, AI, QR, nước, upload, triển khai) **không thấy lỗi High về bảo mật hay tiền**.
2. Khoảng trống lớn nằm ở **"đi ra ngoài đời"**: tiền vẫn thu và đối chiếu bằng tay (VietQR/SePay hoãn), nhắc nợ/cảnh báo khẩn chỉ tới người đang mở app (Web Push tắt mặc định, chưa thử thiết bị thật), chưa chạy online trên VPS, không có hóa đơn điện tử, tiền điện và định mức nước theo nhân khẩu ngoài phạm vi, không có sổ chi/công khai thu–chi, sổ giao ca.
3. **Số finding:** High **2** · Medium **9** · Low **11** · Nghi vấn **2** (tổng 24, §5.3).
4. **5 việc nên làm ngay (trước 18h 05/12):** (1) chốt VPS + domain hoặc phương án demo LAN có video cho buổi GVHD 22h (EA-01); (2) thử camera QR, cài PWA, Web Push trên một Android + một iPhone (EA-04); (3) ghi rõ trong slide/quyển: thu tiền điện tử và kênh ngoài là "thiết kế + mô phỏng" (EA-02, EA-03); (4) ghi RPO thực tế khi mất VPS (EA-11); (5) chuẩn bị 10 câu hỏi lại chị quản lý (§7.3).
5. **5 việc trước phản biện (06–08/12):** (1) SePay sandbox + VietQR theo thiết kế sẵn (đề xuất (a), cần CR-006); (2) gợi ý định danh giao dịch chưa định danh, cục bộ (đề xuất (d)); (3) báo cáo tổng thu theo kỳ xuất được, làm nền công khai tài chính (EA-08); (4) sao lưu ngoài máy tự động (EA-11, DR-16); (5) buổi thử SUS với 5–8 người dùng tài khoản giả.
6. **"Phần mềm đã giúp được chị quản lý chưa?"** — **Giúp được một phần đáng kể ở khâu ghi chép, kiểm soát và minh bạch nội bộ** (hồ sơ cư dân có lịch sử, chỉ số có ảnh, phí có duyệt, công nợ theo căn, phản ánh có hạn và người chịu trách nhiệm, nhật ký). **Chưa giúp được ở hai nỗi đau tốn công nhất hằng tháng**: đối soát tiền chuyển khoản và đưa nhắc nợ/thông báo tới cư dân qua kênh họ thực sự dùng. Chưa chạy thử với dữ liệu thật hay người dùng thật nên chưa thể nói "dùng được hằng ngày".

---

## 2. Phương pháp, nguồn, công cụ

- **Nguồn nghiệp vụ gốc** (Opus đọc toàn bộ): tài liệu quy trình BQL (`research/orginal/Quy_trinh_lam_viec_BQL…md`, 430 dòng) và phản hồi khảo sát KS-001 (`research/orginal/Phản hồi khảo sát…md`, phần 0, A, B; **phần C trở đi trống**). Trích dẫn bằng số dòng, không chép đoạn dài; thư mục này không được commit.
- **Tài liệu dự án:** SRS rev.5, use-cases, process-catalog, `docs/reports/fr-test-matrix-v0.1.md` (RC 04/12), `docs/reports/legal-appendix-v0.1.md` (02/12), `docs/reports/restore-drill-0112.md`, `docs/plan/kickoff-review-v0.1.md` §C.5/§D, `declog.py show` D-014, D-076, D-098, D-117, D-122, D-123, D-135, D-136, D-139, D-141.
- **Mã:** đọc trực tiếp `apps/api/src/auth/**`, `modules/fee/fee.calc.ts`, `modules/pay/payment.service.ts`, `modules/ai/**`, `modules/tkt/ticket.service.ts`, `modules/ops/report.*`, `ops/backup/**`; danh sách route và UI routes bằng script.
- **Giao việc:** `haiku-scout` ×4 (trích SRS/UC, app tham khảo qua bản tổng hợp, pháp luật web, route + ma trận authz + lỗi cũ + CI), `sonnet-engineer` ×1 (nhóm 2: QR, nước, thông báo, đầu vào, audit, toàn vẹn, triển khai). Opus duyệt và kiểm lại các finding Medium trở lên.
- **CI:** `ci` và `e2e` **xanh** trên `main` #233 (02/12/2026 03:55 giờ VN, `gh run list --branch main`). Không chạy test cục bộ (D-137).
- **Không cài skill/plugin nào** (không có khoảng trống năng lực thật: checklist ASVS đã có ở `docs/reviews/asvs-wave1*.md`).

---

## 3. Phần I — Đối chiếu với quy trình BQL thật

### 3.1 Bảng đối chiếu quy trình/việc

Cột "Code/UI" ghi module API và route web đã thấy (FACT, kiểm 04/12). Mức: **Đủ / Một phần / Chưa có / Ngoài phạm vi (có lý do)**.

| # | Quy trình/việc trong tài liệu BQL (dòng) | Vai trò | Đầu vào → đầu ra | SRS | Code/UI | Mức | Ghi chú |
|---|---|---|---|---|---|---|---|
| 1 | Cập nhật danh sách cư dân 3 tháng/lần, cung cấp chính quyền khi cần (52); khảo sát A6: cập nhật khi có thay đổi | Trưởng BQL, HC | Thông tin cư dân → danh sách | FR-RES-08, UC-05 | `res`, `/res`, nhắc rà soát trong `ntf` | Một phần | Có nhắc rà soát; **không có xuất danh sách** cho chính quyền (EA-14) |
| 2 | Khai báo chủ/thuê mới, nhiều nguồn (A1), giữ lịch sử khi đổi chủ (A3b) | HC, Trưởng BQL | Hồ sơ → quan hệ cư trú | FR-RES-02…04, 10, 16 | `res`, `/res`, `/history` | Đủ | Lập ≠ duyệt luôn bật (D-072); kết thúc giữ lịch sử |
| 3 | Hỗ trợ đăng ký tạm trú (40; A7) | Trưởng BQL | Hướng dẫn, xác nhận trong phạm vi | FR-RES-09 | `res/people` (trường tạm trú) | Đủ | Không thay đăng ký nhà nước, đúng pháp lý |
| 4 | Xe/thẻ, phí xe theo loại (A2, B2b) | HC, Bảo vệ, Kế toán | Đăng ký → duyệt → số xe chốt kỳ | FR-RES-11…15, FR-FEE-03 | `/vehicles`, `fee.calc.ts` `parkingExact` | Đủ | |
| 5 | Ghi chỉ số điện–nước (67; B3, B4a: Kế toán/Thủ quỹ/Kỹ thuật ghi; B4b: Kỹ thuật kiểm) | Kế toán, Kỹ thuật | Đồng hồ → chỉ số | FR-MTR-01…09 | `/meters`, grant `meter_reading.record` = ACCOUNTANT, TREASURER, TECH; `verify` = TECH | Một phần | **Nước đủ, khớp khảo sát. Điện: ngoài phạm vi (D-014)**, mâu thuẫn B1 (EA-06) |
| 6 | Phát hành thông báo phí đến từng căn (67); lập: Kế toán; kiểm: Trưởng/Kế toán/BQT; duyệt: Trưởng/BQT (B5) | Kế toán → Trưởng BQL → BQT | Chỉ số + biểu phí → thông báo | FR-FEE-01…09, UC-15…18 | `/fee-batches`, `/my-fees` | Đủ | Phí quản lý theo m² (B2a), nước bậc (B2c) đúng; **định mức theo nhân khẩu không có** (EA-07) |
| 7 | Sai sót sau phát hành: thu hồi và phát hành lại (B9a); ai duyệt điều chỉnh (B9b) | Kế toán, Trưởng BQL | Thông báo sai → bản thay thế | FR-PAY-11…17, FR-MTR-09 | `/fee-replacements`, `/adjustments` | Đủ | B9b cho Kế toán duyệt; hệ thống để Trưởng/phó BQL duyệt (lập ≠ duyệt) — chặt hơn, hợp lý |
| 8 | Thu phí từng hộ, tiền mặt + ngoài giờ (68, 73–77; B6) | Thủ quỹ | Tiền → biên nhận → công nợ | FR-PAY-01…03, 05, 06, 08 | `/payments`, `payment.service.ts` | Đủ | Idempotency + cảnh báo trùng dưới khóa căn |
| 9 | Xác nhận tiền chuyển khoản: sao kê thủ công, thông báo ngân hàng, đối soát tự động (B7) | Kế toán | Sao kê → ghép khoản thu | FR-PAY-04, 07 | `statement-imports`, hàng chờ chưa định danh | Một phần | **Chỉ nhập file tay; không đối soát tự động** (EA-02) |
| 10 | CK không nội dung, đóng thiếu/dư (B8a–c) | Kế toán | Giao dịch → phân bổ/Dư có | FR-PAY-02…04 | `ledger.service.ts` | Đủ | Gợi ý ghép tự động còn thô (đề xuất (d)) |
| 11 | Nhắc phí quá hạn: gọi, tin nhắn, email/app, giấy, tự động theo lịch (B10b) | Kế toán | Nợ quá hạn → nhắc | FR-PAY-09 | `reminder.service.ts`, `ntf`, Web Push (tắt) | Một phần | Có lịch nhắc trong app; **không SMS/Zalo/email** (EA-03) |
| 12 | Khóa nước sau hạn, đề nghị cắt điện nước hộ nợ (50–51) | Trưởng BQL, Kỹ thuật | Nợ → khóa nước | FR-PAY-09 ("không tự cắt") | Không có | Ngoài phạm vi (có lý do) | Đúng: chỉ hợp lệ khi quy chế/hợp đồng cho phép (SOURCE CLAIM, §6) — EA-12 |
| 13 | Công khai thu–chi đầu tháng; công khai tài chính ngày 5–10 (85, 109, 113) | Trưởng BQL, Kế toán | Thu–chi → bảng công khai | Ngoài phạm vi (SRS §1) | Chỉ báo cáo nợ, khóa kỳ | Chưa có | **Không có sổ chi**, không có báo cáo tổng thu theo kỳ để công khai (EA-08) |
| 14 | Thủ quỹ chi điện công cộng, nước, chi phí phát sinh (76) | Thủ quỹ | Chi → chứng từ | Ngoài phạm vi | Không có | Chưa có | Cùng EA-08 |
| 15 | Báo cáo cuối tháng theo quy định (70) | Kế toán | Sổ → báo cáo | FR-PAY-10, 18; FR-AUD-03 | `/reports` (6 loại), `/period-close` | Một phần | Có tuổi nợ, khóa kỳ; thiếu báo cáo thu theo kỳ/loại phí |
| 16 | Phiếu yêu cầu sửa chữa, phân loại điện–nước cơ bản xử lý trong ngày (319–323) | Cư dân, CSKH, Kỹ thuật | Phiếu → ticket → work order | FR-TKT-01…05 | `/tickets`, A1 gợi ý phân loại | Đủ | |
| 17 | Bảo hành CĐT: chuyển đội thi công, chữ ký cư dân, ảnh trước/sau (325) | CSKH, Trưởng BQL | Ticket → nhà thầu → nghiệm thu | FR-TKT-04, 06, 09, FR-MNT-09 | `ticket_scope = warranty`, `contractor-records`, `work_order.before/after_file_id` | Đủ | Nhà thầu không là người dùng; BQL nhập kết quả thay |
| 18 | BQL kiểm tra trước bàn giao, cư dân ký xác nhận (335) | Trưởng BQL, Cư dân | Hoàn tất → xác nhận/mở lại | FR-TKT-04, 06 | `handover-check`, `confirm`, `reopen` | Đủ | Trạng thái mở lại lệch AC (EA-16) |
| 19 | Báo cáo CĐT ý kiến cư dân/lỗi xây dựng tuần/tháng/quý (55, 327) | Trưởng BQL | Ticket → thống kê | FR-TKT-10, FR-AUD-03 | `ticket-report.service.ts` (`warranty_open`), `overdue-tickets` | Một phần | Không có vai CĐT; xuất báo cáo cho CĐT làm tay (EA-10) |
| 20 | Sự cố thang máy kẹt người (183–185) | Kỹ thuật, Bảo vệ | Sự cố → ứng cứu → biên bản | FR-EMG-01…05 | `/incidents`, người ứng cứu, nhật ký | Đủ | Không phụ thuộc AI (FR-EMG-01) |
| 21 | Mất điện: thông báo cư dân liên tục (189–199) | Kỹ thuật, Trưởng BQL | Sự cố → cảnh báo cư dân | FR-NTF (cảnh báo khẩn), FR-EMG | `alert.service.ts`, `/alerts` | Một phần | Cảnh báo chỉ tới người mở app khi push tắt (EA-03) |
| 22 | Hotline 24/24 (89–91) | Bảo vệ | Gọi → ghi nhận | FR-EMG-04 | `GET /emergency-contact` | Đủ | Không cam kết tổng đài |
| 23 | Kế hoạch bảo dưỡng; kiểm tra định kỳ có văn bản và xác nhận BQL (133, 173) | Kỹ thuật, Trưởng BQL | Kế hoạch → việc → xác nhận | FR-MNT-01…07 | `/maintenance`, `interval_days`, duyệt | Đủ | |
| 24 | Checklist bơm cứu hỏa, báo cháy FM200, cấp nước (209–313) | Kỹ thuật | Checklist → kết quả | FR-MNT-03, 04, 08; QR-01…03 | `/maintenance/scan`, checklist lỗi → ticket | Đủ | QR checkpoint thiết bị |
| 25 | Kiểm định định kỳ: nước, chống sét, diễn tập PCCC 6 tháng; thang máy; đồng hồ nước (57, 155) | Trưởng BQL, nhà thầu | Lịch → biên bản kiểm định | FR-MNT-06, 09 | Kế hoạch theo `interval_days`, nhập kết quả nhà thầu | Một phần | Không có hạn giấy chứng nhận/hồ sơ kiểm định (EA-13) |
| 26 | Sổ nhật trình, bàn giao ca 12h (126, 141); báo cáo kỹ thuật hằng ngày (147) | Kỹ thuật, Bảo vệ | Ca → nhật ký → bàn giao | Không có FR | Chỉ có `shift.<code>` cho QR đúng ca | Chưa có | EA-09 |
| 27 | Đánh giá % thất thoát nước–điện hằng tháng (165) | Kỹ thuật | Đồng hồ tổng vs căn | FR-MTR-05, FR-AI-14 | báo cáo `water-loss` | Một phần | Nước có; điện ngoài phạm vi |
| 28 | Dán thông báo, quy định lên bảng tin sảnh; gỡ thông báo không phép (46–49) | Trưởng BQL | Nội dung → duyệt → phát | FR-NTF-01…08 | `/staff/notices`, `/notices` | Đủ | Thông báo qua duyệt, người duyệt ≠ người soạn |
| 29 | Thông báo nội quy cho người mới ở (46–47) | Trưởng BQL | Nội quy → cư dân | FR-AI-07…11 (A2), FR-NTF | `/faq`, `/staff/faq-documents` | Đủ | Hỏi đáp trích nguyên văn, có kill switch |
| 30 | Khách, chuyển đồ (lễ tân/an ninh A1) | Cư dân, Bảo vệ | QR → quét tại chốt | FR-QR-04…12 | `/access-passes`, `/gate`, `/gate/logs` | Đủ | Quét bằng trình duyệt, không điều khiển barrier (QR-09) |
| 31 | Tiện ích, sự kiện lễ tết (62) | Cư dân, HC | Đặt chỗ | FR-AMN-01…09 | `/amenities` | Một phần | Đặt tiện ích có; sự kiện cộng đồng ngoài phạm vi |
| 32 | Lịch trực vệ sinh, tiêu chuẩn ngày/tuần/tháng/quý (344–393); phun thuốc 6 tháng (426) | Tổ trưởng VS | Lịch → kiểm tra | Không có FR | Không có | Chưa có | EA-15 (có thể dùng lại kế hoạch bảo trì) |
| 33 | Ngân sách, 3 bộ phương án, họp tuần/tháng với CĐT (27, 35, 58–61, 107–111) | Trưởng BQL | Kế hoạch → duyệt CĐT | Ngoài phạm vi | — | Ngoài phạm vi | Văn phòng, không phải vận hành hằng ngày |
| 34 | Khai thác cho thuê khu vực chung (30, 75) | Trưởng BQL, Thủ quỹ | Hợp đồng → khoản thu | FR-FEE-05 (khoản thủ công) | Dòng phí thủ công | Một phần | Thu được bằng khoản thủ công, không quản hợp đồng |
| 35 | Nhân sự, đánh giá chất lượng, PCCC cơ sở, tập huấn quý (32–37, 56) | Trưởng BQL | — | Ngoài phạm vi | — | Ngoài phạm vi | HR/đào tạo |
| 36 | Giám sát nhà thầu (26, 145, 155, 331–333) | Trưởng BQL, Kỹ thuật | Hợp đồng → nghiệm thu | FR-MNT-09, FR-TKT-09 | nhập kết quả nhà thầu | Một phần | Không có danh mục nhà thầu/hợp đồng |

### 3.2 Ánh xạ sơ đồ tổ chức → vai trò hệ thống

| Chức danh trong tài liệu (dòng 9–18) | Vai trò hệ thống (`auth/policy/roles.ts`) | Nhận xét |
|---|---|---|
| Trưởng BQL (kiêm Giám sát) | `BQL_HEAD` | Khớp. Duyệt cư trú, lô phí, điều chỉnh, kế hoạch bảo trì |
| Kế toán – Hành chính (01) | `ACCOUNTANT` + `ADMIN_CSKH` | Tài liệu gộp một người; hệ thống tách hai vai, gán được cả hai cho một tài khoản. Khi một người giữ cả hai, lập ≠ duyệt vẫn đúng vì duyệt là Trưởng BQL |
| Thủ quỹ (01) | `TREASURER` | Khớp (thu tiền, ghi chỉ số theo khảo sát B4a) |
| Kỹ thuật – Bảo trì (02, ca 12h) | `TECH` | Khớp; thiếu sổ giao ca (EA-09) |
| Bảo vệ (13) | `GUARD` | Khớp; chỉ đọc xe/thẻ, quét QR, mở sự cố |
| Vệ sinh (07; bảng nhân sự ghi 06), Cảnh quan (01), Tổ trưởng VS | Không có | Không cần tài khoản cho MVP; nếu làm lịch trực thì cần vai `CLEANING_LEAD` (EA-15). Chênh 7/6 người: hỏi lại |
| Chủ đầu tư (CĐT) và giám sát viên CĐT 3 nhóm (95–103) | Không có | Khảo sát A4a–c, B5b–c, B9b ghi "Ban quản trị/chủ đầu tư" được tạo/xác nhận/cập nhật hồ sơ và duyệt phí. Hệ thống chỉ có `BQT_REP` (chỉ đọc tổng hợp, duyệt khi bật). Đúng theo luật (BQT không làm vận hành, FR-AUTH-05) nhưng **lệch thực tế khi tòa chưa có BQT và CĐT còn điều hành** (EA-10) |
| Quản trị hệ thống | `SYSADMIN` | Không có trong sơ đồ BQL; thực tế thường là nhân viên IT của công ty quản lý |
| Ai ngừng hiệu lực hồ sơ cư dân (A4d: "hồ sơ quản lý xuyên suốt") | HC lập, Trưởng BQL duyệt kết thúc quan hệ; không xóa | Khớp ý câu trả lời (không xóa, giữ xuyên suốt) |

### 3.3 Chỗ tài liệu thiếu, mơ hồ hoặc đã cũ

| Điểm | Vấn đề | Đối chiếu bên ngoài | Độ tin cậy | Hỏi lại chị? |
|---|---|---|---|---|
| Căn cứ "NĐ 08/2005/NĐ-CP" (dòng 25) | Văn bản quy chế nhà chung cư cũ là QĐ 08/2008/QĐ-BXD, sau đó TT 02/2016/TT-BXD, hiện là Quy chế ban hành kèm TT 05/2024/TT-BXD (sửa bởi TT 09/2025, TT 32/2025) | Kết quả tìm thấy QĐ 08/2008 và TT 02/2016 trên thuvienphapluat; TT 05/2024 trên vanban.chinhphu.vn (phụ lục pháp lý §3.2) | SOURCE CLAIM cho chuỗi thay thế | Có: BQL đang áp quy chế nào |
| Khóa nước khi nợ (51) | Chỉ hợp lệ nếu quy chế hoặc hợp đồng dịch vụ quy định; tranh chấp kinh phí QLVH do UBND tỉnh giải quyết | PLO (ý kiến luật sư), công văn 239/BXD-QLN 2019 qua kết quả tìm kiếm | SOURCE CLAIM | Có |
| Số nhân sự vệ sinh 7 vs 6 (16, 348) | Chênh giữa sơ đồ và bảng | — | FACT (tài liệu tự mâu thuẫn) | Có |
| Khảo sát phần C trở đi trống | Không có dữ liệu thực tế cho phản ánh, bảo trì, thông báo, an ninh, tiện ích | `research/gptwork-synthesis/03-gaps-and-decisions.md` (C01–C13, Q01–Q12 còn mở) | FACT | Có (§7.3) |
| B8d "thu nhầm căn" | Người trả lời nói câu hỏi không rõ | — | FACT | Có |
| Thuế/hóa đơn với phí QLVH | Tài liệu không nói; nguồn báo chí nói đơn vị QLVH phải lập hóa đơn, kê khai GTGT | VCCI, Thời báo Tài chính (Cục Thuế TP.HCM) | SOURCE CLAIM | Có |

### 3.4 Top 10 nỗi đau vận hành và mức phần mềm giải quyết

| # | Nỗi đau (nguồn) | Phần mềm giải quyết bằng | Mức | Còn thiếu để dùng hằng ngày |
|---|---|---|---|---|
| 1 | Xác nhận tiền chuyển khoản: đối chiếu sao kê thủ công, CK không nội dung (B7, B8c; Thủ quỹ 73–77) | Nhập sao kê, hàng chờ chưa định danh, ghép tay (`/payments`) | Một phần (40%) | VietQR có mã CK duy nhất + webhook tự ghi (đề xuất (a)); gợi ý ghép (d) |
| 2 | Theo dõi công nợ và nhắc nợ (B10a–b; 50–51) | Công nợ theo căn, tuổi nợ, lịch nhắc trong app | Một phần (55%) | Kênh tới cư dân: Web Push thật, Zalo/SMS/email (EA-03) |
| 3 | Ghi chỉ số và lập thông báo phí hằng tháng (67; B3–B5) | Ghi chỉ số có ảnh, kiểm lần hai, lô phí tự tính, duyệt, phát hành | Đủ (85%) | Điện (EA-06), định mức nhân khẩu (EA-07), OCR tắt |
| 4 | Sửa sai sau phát hành (B9a–b) | Thay thế thông báo, đính chính chỉ số, điều chỉnh có duyệt | Đủ (85%) | — |
| 5 | Hồ sơ cư dân thay đổi liên tục, nhiều biểu mẫu, Excel (A5, A6, A8) | Quan hệ cư trú có hiệu lực, lịch sử, duyệt | Đủ (75%) | Nhập hàng loạt từ Excel lúc chuyển đổi; xuất danh sách (EA-14) |
| 6 | Xử lý yêu cầu sửa chữa nhanh, bảo hành CĐT, xác nhận cư dân (315–337) | Ticket, work order, ảnh trước/sau, nghiệm thu, mở lại, hạn | Đủ (85%) | Thông báo cập nhật tới cư dân ngoài app |
| 7 | Sự cố khẩn 24/24, thông báo cư dân khi mất điện (89–91, 183–199) | Hồ sơ sự cố, người ứng cứu, cảnh báo khẩn | Một phần (60%) | Cảnh báo phải tới máy cư dân (push/SMS) |
| 8 | Bảo trì định kỳ có xác nhận, giám sát nhà thầu, kiểm định (133–173, 205–313) | Kế hoạch, QR checkpoint, checklist, nhập kết quả nhà thầu | Đủ (75%) | Hạn kiểm định/giấy chứng nhận (EA-13) |
| 9 | Công khai minh bạch thu–chi, báo cáo CĐT hằng tháng (85, 107–113, 55) | Báo cáo nợ, khóa kỳ, nhật ký | Chưa có (20%) | Sổ chi, báo cáo thu theo kỳ/loại phí, mẫu công khai (EA-08) |
| 10 | Bàn giao ca, sổ nhật trình, báo cáo ngày (126, 141, 147) | — | Chưa có (0%) | Sổ giao ca kỹ thuật/bảo vệ (EA-09) |

Phần trăm là ước lượng chuyên gia (ASSUMPTION), dùng để xếp thứ tự, không phải số đo.

---

## 4. Phần II — Khoảng trống "giả lập / hoãn / cắt"

### 4.1 Bảng thành phần

| Thành phần | Quyết định | Hiện trạng (bằng chứng) | Ngoài đời cần gì | Đề xuất | Công | Rủi ro | Cần người dùng? |
|---|---|---|---|---|---|---|---|
| Thanh toán VietQR + SePay | D-123 duyệt, D-136 Q4 hoãn; CR-006 chưa có; DR-09 chưa duyệt | Không có code SePay (chỉ nhắc trong chú thích `pay/ledger.service.ts`); thiết kế ở kickoff-review §C.5 | QR có mã CK duy nhất, webhook ghi thu, ngoại lệ cho Kế toán | **Sandbox** trước phản biện; Live chỉ sau kiểm pháp lý tài khoản | 2–3 ngày | Secret, pháp lý tài khoản nhận, trùng webhook (đã có thiết kế UNIQUE) | Có (CR-006, tài khoản SePay) |
| Nhập sao kê, adapter ngân hàng | FR-PAY-07 "mô phỏng" | `POST /statement-imports`, ghép xác nhận tay | Đối soát tự động hằng ngày | Giữ làm đường dự phòng của (a) | — | — | Không |
| Kênh ngoài thông báo | FR-NTF-05 "mô phỏng"; D-135 Web Push tối thiểu, tắt mặc định | `ntf/push.*`, payload không PII; chưa thử thiết bị thật | Push hoạt động trên Android/iPhone (iOS cần cài PWA); Zalo OA/SMS là kênh VN phổ biến | Bật push trên staging + thử thiết bị; Zalo/SMS là hướng phát triển | 0,5 ngày thử; Zalo OA 3–5 ngày | iOS chỉ nhận khi đã cài PWA; chi phí SMS | Có (chi phí kênh) |
| Biên nhận thay hóa đơn điện tử | FR-PAY-08, FR-FEE-11 | Biên nhận + nhãn "không phải hóa đơn thuế" | HĐĐT qua nhà cung cấp (MISA, Viettel, VNPT…) | Giữ; hướng phát triển: xuất tệp sang phần mềm HĐĐT | 1–2 ngày (xuất CSV/XML) | Nghĩa vụ thuế của đơn vị QLVH (EA-05) | Có |
| OCR chỉ số | D-139: tắt mặc định, ảnh tổng hợp | `mtr/ocr.gate.ts`; đánh giá trên ảnh tổng hợp | Ảnh thực địa, ánh sáng xấu | Giữ tắt; ghi hạn chế | — | Sai số không đo trên ảnh thật | Không |
| LLM ngoài (Gemini) | D-122: tùy chọn, tắt | Gateway local + baseline từ khóa; kill switch chặn ở gateway | — | Giữ tắt; xem đề xuất (b), (c) | — | PII, chi phí | Có (trần ngân sách) |
| IoT giả lập | D-117 cắt | FR-SIM-01…04 CUT | — | Giữ cắt | — | — | Không |
| Thiết bị thật | L0B-11, PoC-6 chờ | STATE "Chờ người dùng" | Camera QR, cài PWA, push trên máy thật | **Làm ngay** | 2–3 giờ | Luồng DEMO quét QR hỏng khi trình diễn | Có (máy) |
| Sao lưu ngoài máy | D-098; DR-16 chưa chốt | `ops/backup/README.md` §4: người dùng kéo bản về **mỗi tuần**, tay | Bản ngoài máy hằng ngày, mã hóa | Timer `rclone` lên R2/B2 hoặc ghi rõ RPO thực tế | 3–4 giờ | Mất VPS = mất tới 7 ngày dữ liệu (EA-11) | Có (chi phí kho) |
| Diễn tập khôi phục | D-098 | `docs/reports/restore-drill-0112.md`: ĐẠT trên máy nhóm, 82 s | Diễn tập trên VPS thật | Làm lại khi có VPS | 1 giờ | — | Không |
| Triển khai online | D-116, D-141 | Workflow `deploy` có; **chưa chạy trên VPS** (STATE) | VPS + domain + Cloudflare | **Làm ngay** hoặc demo LAN | 2–4 giờ sau khi có VPS | Buổi GVHD online 05/12 22h (EA-01) | Có |
| Quét QR tại chốt | FR-QR-09 giả lập trình duyệt | `/gate` | Thiết bị cầm tay/tablet tại chốt; barrier ngoài phạm vi | Giữ; ghi hạn chế | — | — | Không |
| Tiền điện sinh hoạt | D-014, SRS §1 | Loại phí "điện căn hộ" tắt (FR-FEE-01, chưa có test) | Khảo sát B1: BQL có thu tiền điện | Hỏi lại chị; nếu cần thì bật loại phí + đồng hồ điện (giống nước) | 2–3 ngày | Tính sai tiền nếu bật vội | Có |
| Định mức nước theo nhân khẩu | SR-14 ngoài prototype | Chỉ `per_meter` (`fee.calc.ts` `waterExact`) | Tùy quyết định giá nước của tỉnh (ASSUMPTION) | Hỏi lại chị; mô hình `per_person` là hướng phát triển | 1–2 ngày | Sai tiền nước hộ đông người (EA-07) | Có |
| Quỹ bảo trì 2%, hội nghị, biểu quyết, công khai tài chính | SRS §1 ngoài phạm vi | — | Kinh phí bảo trì do BQT quản lý tài khoản riêng (SOURCE CLAIM) | Giữ ngoài phạm vi; công khai thu làm tối thiểu (EA-08) | — | — | Không |
| Đánh giá người dùng (SUS) | DR-13 | Chưa làm (STATE) | 5–8 người thử | Trước phản biện | 0,5 ngày | Không có số liệu khả dụng | Có (người thử) |

### 4.2 Đánh giá các đề xuất chờ CR và xếp hạng cùng khoảng trống khác

| Hạng | Việc | Giải quyết nỗi đau | So với thị trường | Rủi ro | Công | Khuyến nghị |
|---|---|---|---|---|---|---|
| 1 | Triển khai VPS + thử thiết bị thật (EA-01, EA-04) | Điều kiện cho mọi nỗi đau | — | Phụ thuộc người dùng mua VPS | 0,5–1 ngày | **Sửa ngay** |
| 2 | **(a) SePay sandbox + VietQR** | #1, #2 | App cư dân VN quảng cáo thanh toán phí online (CyHome, Eurohome — SOURCE CLAIM) | Webhook giả mạo (Apikey so constant-time), trùng (UNIQUE), pháp lý tài khoản (chỉ sandbox) | 2–3 ngày: sổ cái, idempotency, hàng ngoại lệ, job queue đã có; web đã có bộ mã hóa QR (`apps/web/src/features/qr/qrcode.ts`) nên có thể không cần gói DR-09 | **Trước phản biện**, cần CR-006 |
| 3 | **(d) Gợi ý định danh giao dịch chưa định danh (cục bộ)** | #1 | Phổ biến trong phần mềm đối soát | Gợi ý sai → vẫn cần người xác nhận (đã có) | 0,5–1 ngày (khớp mã căn trong nội dung, số tiền = nợ mở, thời điểm) | **Trước phản biện**; giá trị kể cả khi (a) chưa xong |
| 4 | Web Push bật thử + ghi hạn chế iOS | #2, #6, #7 | Ứng dụng cư dân đều có push | iOS cần PWA | 0,5 ngày | Trước phản biện |
| 5 | Báo cáo tổng thu theo kỳ/loại phí, xuất CSV (nền công khai tài chính) | #9 | Có ở ACMan, HomeID (SOURCE CLAIM) | Thấp | 0,5–1 ngày | Trước phản biện hoặc hướng phát triển |
| 6 | Sao lưu ngoài máy tự động | Rủi ro vận hành | — | Chi phí kho | 3–4 giờ | Trước phản biện (hoặc ghi RPO thật) |
| 7 | **(c) AI soạn nháp thông báo cho BQL** | #10 (soạn văn bản, dòng 42) | Một số sản phẩm quảng cáo chatbot (SOURCE CLAIM) | Nội dung sai vẫn qua duyệt FR-NTF-02; không PII | 1 ngày | Hướng phát triển |
| 8 | Sổ giao ca kỹ thuật/bảo vệ | #10 (bàn giao ca) | Ít sản phẩm có | Thấp | 1–2 ngày | Hướng phát triển |
| 9 | **(b) RAG + Gemini cho hỏi đáp A2** | Phụ (nội quy) | — | Ảo giác pháp lý, chi phí, gửi nội dung ra ngoài; hệ thống đã có truy xuất + trích nguyên văn | 2–3 ngày + đánh giá | **Đề xuất bỏ hoặc để hướng phát triển**; truy xuất nguyên văn hiện có an toàn hơn cho nội quy |

---

## 5. Phần III — Kiểm thử nghiệp vụ, logic, bảo mật

### 5.1 Luồng end-to-end theo actor

Dựa trên đọc mã + spec e2e DEMO-01…08 (xanh trên `main`). **Không đi thử trên localhost** (xem §8). "Đứt gãy" = dữ liệu không tới người cần.

**Thu phí hằng tháng (nỗi đau #1–#3):**

```mermaid
sequenceDiagram
  actor KT as Kỹ thuật/Kế toán
  actor KTo as Kế toán
  actor BQL as Trưởng BQL
  actor CD as Cư dân
  actor TQ as Thủ quỹ
  participant S as Hệ thống
  KT->>S: Ghi chỉ số + ảnh (MTR-01, không giảm, kỳ mở)
  KT->>S: Kiểm lần hai, khóa kỳ (MTR-04, 07)
  KTo->>S: Tạo lô dự thảo (FEE-06: m², xe, nước bậc, làm tròn một lần/dòng)
  KTo->>S: Trình lô
  BQL->>S: Duyệt (lập ≠ duyệt) → phát hành, khóa nội dung (FEE-07, 08)
  S-->>CD: Thông báo phí trong app (push nếu bật)
  CD->>TQ: Trả tiền mặt / chuyển khoản
  TQ->>S: Ghi thu (Idempotency-Key, cảnh báo trùng dưới khóa căn) → biên nhận
  KTo->>S: Nhập sao kê, ghép dòng chưa định danh (PAY-04, 07)
  S-->>CD: Nhắc nợ theo lịch (in-app/push), không khóa dịch vụ (PAY-09)
  KTo->>S: Đề nghị điều chỉnh → BQL duyệt (PAY-11…17) → khóa kỳ (PAY-18)
```

Đứt gãy: (1) chuyển khoản không tự vào hệ thống, Kế toán nhập sao kê (EA-02); (2) nhắc nợ không tới cư dân không mở app khi push tắt (EA-03); (3) tiền điện không có trong thông báo (EA-06).

| Luồng | Các bước chính (actor → thao tác → kiểm → trạng thái → ai được báo) | Đứt gãy/nhận xét |
|---|---|---|
| Cư dân vào ở | HC tạo quan hệ → Chờ duyệt → Trưởng BQL duyệt (≠ người lập) → Hiệu lực → cư dân thấy căn, phí, nợ của căn | Không có nhập hàng loạt khi chuyển đổi từ Excel (A5) |
| Cư dân chuyển đi | HC đề nghị kết thúc (có thể lùi ngày) → duyệt → quyền tự thu hồi (RES-05), QR khách/ đăng ký push bị thu hồi, nợ ở lại căn (RES-07), chỉ số chuyển đi (MTR-08) | Ổn; chuyển đồ ra cần QR chuyển đồ được duyệt |
| Xe/thẻ | Cư dân đăng ký → HC duyệt → số xe chốt kỳ vào phí xe; Bảo vệ tra cứu chỉ đọc | Ổn |
| Phản ánh | Cư dân gửi → CSKH phân loại (A1 gợi ý) → phân công Kỹ thuật (chọn theo tên, D-140) → tiến độ → kiểm tra bàn giao → cư dân xác nhận/mở lại | Cập nhật tới cư dân chỉ trong app/push; trạng thái mở lại lệch AC (EA-16) |
| Sự cố khẩn | Bảo vệ/Kỹ thuật mở → người ứng cứu → nhật ký → xác nhận phục hồi → đóng; cảnh báo khẩn tới cư dân tòa | Cảnh báo cư dân phụ thuộc push (EA-03) |
| Bảo trì định kỳ + QR | Kỹ thuật lập kế hoạch (`interval_days`) → BQL duyệt → sinh việc → quét QR thiết bị đúng ca → checklist → lỗi thành ticket → BQL xác nhận | Không có hạn kiểm định (EA-13) |
| Chuyển đồ | Cư dân yêu cầu → BQL duyệt/từ chối có lý do (QA-26 đã sửa) → QR → Bảo vệ quét | Ổn |
| Đặt tiện ích | Cư dân đặt → (duyệt nếu bật) → không thu phí, không chặn vì nợ (AMN-06) | Ổn |
| Thông báo chung | HC soạn → Trưởng BQL duyệt → phát → cư dân đọc | Ổn; kênh ngoài như trên |
| Hỏi đáp nội quy A2 | Cư dân hỏi → truy xuất FAQ đã duyệt → trích nguyên văn; kill switch → từ chối | Ổn |
| Ra vào | Cư dân tạo QR khách (chọn cổng, CR-008) → Bảo vệ quét → trừ lượt có điều kiện → nhật ký | Ổn; xem EA-20, EA-23 |

### 5.2 Nhóm 1 (Opus tự soi) — kết quả kiểm

| Hạng mục | Đã kiểm (bằng chứng) | Kết luận |
|---|---|---|
| Phân quyền / IDOR | Toàn cục `AuthGuard` + `PolicyGuard` (`auth/auth.module.ts:46-47`); 212 route: 107 `@RequireAction`, 102 `@SessionOnly` (kiểm đối tượng trong service qua `enforcer.authorizeObject`, ví dụ `modules/tkt/ticket.service.ts:340-389` trả 404 khi ngoài phạm vi), 3 `@Public` (`/health`, `/ready`, `/auth/login`). Ma trận `permission-matrix.json` và fixture `tests/authz` cùng 149 action | Không thấy route thiếu guard. 85 action chỉ kiểm trong service: ma trận NT-A trong CI là bằng chứng chính |
| Xác thực, phiên | argon2 ngoài transaction; khóa 5 lần sai/15 phút, một thông báo cho sai mật khẩu và khóa (`auth.service.ts:48-160`); cookie phiên HttpOnly, Secure, SameSite=Lax + CSRF token riêng (`auth.controller.ts:33-72`); thu hồi phiên khi đăng xuất, đăng nhập lại, đổi/đặt lại mật khẩu, đổi trạng thái, đổi vai (`admin.service.ts:297-451`, `auth.service.ts:168-277`); hết hạn nhàn rỗi 30 phút, tuyệt đối 12 giờ (`auth.config.ts:3`) | Vững. Ngưỡng là PROPOSAL (ASVS H3, đã biết) |
| Tiền | Số học BigInt hữu tỉ, làm tròn một lần mỗi dòng sau VAT (`fee/fee.calc.ts`); phí quản lý = m² × đơn giá; nước bậc lũy tiến; xe = số xe × giá loại; không phí trễ tự động (FR-FEE-10); ghi thu: Idempotency-Key bắt buộc, khóa căn, đọc lại trùng nghiệp vụ dưới khóa, chứng từ bắt buộc, UNIQUE backstop (`pay/payment.service.ts:142-320`); kỳ khóa chỉ sửa bằng điều chỉnh có duyệt | Vững. Rủi ro tiền còn lại là **mô hình giá** (EA-06, EA-07), không phải lỗi tính |
| Kinh phí bảo trì 2% | Không mô hình hóa; SRS §1 để ngoài phạm vi | Đúng phạm vi: quỹ do BQT quản lý tài khoản riêng (SOURCE CLAIM), không nằm trong phí QLVH |
| Cư trú | Lập ≠ duyệt luôn bật (D-072); quyền cư dân lấy từ `residency`, không từ `role_assignment` (`admin.service.ts:370`) | Vững |
| Vòng đời trạng thái | TKT `assertAssignable`, EMG đóng/mở lại/hạ mức có vai riêng, AMN chống chồng slot bằng EXCLUDE (audit TASK-007) | Một lệch AC (EA-16) |
| AI | Kill switch kiểm ở gateway trước khi chạy và khi phục vụ kết quả đã lưu (`ai/gateway/gateway.service.ts:24-177`), A3 cũng ghi `refused_kill_switch` (`ai/anomaly/anomaly.service.ts:91`); không có lời gọi LLM ngoài trong mã; OCR qua cổng cờ + người xác nhận | Vững |

### 5.3 Bảng finding

| Mã | Mức | Nhóm | Mô tả | Bằng chứng | Bước tái hiện | FR/UC | Đề xuất sửa | Công | Thời điểm |
|---|---|---|---|---|---|---|---|---|---|
| EA-01 | High | Triển khai | Chưa chạy online trên VPS; buổi GVHD 05/12 22h cần hệ thống online (D-116) | `docs/plan/STATE.md` "DEP chờ VPS"; D-141 "chưa chạy trên VPS thật" | Mở domain: chưa có | NFR triển khai, D-116 | Mua VPS/domain trước trưa 05/12 và chạy `ops/deploy/README.md`; không kịp thì demo LAN (`ops/https/README.md`) + video dự phòng, báo GVHD trước | 2–4 giờ sau khi có VPS | Sửa ngay (trước 18h 05/12) |
| EA-02 | High | Nghiệp vụ tiền | Nỗi đau #1 chưa giải quyết: không có thanh toán điện tử có đối soát tự động; Kế toán vẫn nhập sao kê tay | Không có mã SePay; FR-PAY-07 "adapter mô phỏng"; D-136 Q4 hoãn; khảo sát B6–B8c | Cư dân CK → không có gì tự vào hệ thống | FR-PAY-04, 07; UC-21 | SePay sandbox theo kickoff-review §C.5 + CR-006; tối thiểu làm (d) | 2–3 ngày | Trước phản biện (06–08/12) |
| EA-03 | Medium | Thông báo | Nhắc nợ, cảnh báo khẩn, cập nhật ticket chỉ tới cư dân đang mở app: Web Push tắt mặc định, chưa thử thiết bị; không SMS/Zalo/email (khảo sát B10b) | D-135; FR-NTF-05 "mô phỏng"; `ntf/push.*` | Tắt app → không nhận nhắc nợ | FR-NTF-05, FR-PAY-09; UC-22, 38 | Bật push trên staging, thử Android + iPhone (PWA); Zalo OA hướng phát triển | 0,5 ngày | Trước phản biện |
| EA-04 | Medium | Triển khai | Chưa nghiệm thu thiết bị thật: camera QR, cài PWA, push | STATE "Chờ người dùng: L0B-11, PoC-6" | — | FR-QR-07…09, NFR PWA | Thử trên 2 máy theo `docs/plan/demo-checklist.md` | 2–3 giờ | Sửa ngay |
| EA-05 | Medium | Pháp lý | Biên nhận không thay hóa đơn; báo chí dẫn Cục Thuế: đơn vị QLVH phải lập hóa đơn, kê khai GTGT cho phí QLVH | FR-FEE-11, FR-PAY-08; VCCI, Thời báo Tài chính (SOURCE CLAIM, §6) | — | FR-PAY-08, FR-FEE-11 | Ghi hạn chế trong quyển; hướng phát triển: xuất dữ liệu sang phần mềm HĐĐT | 1–2 ngày | Hướng phát triển |
| EA-06 | Medium | Nghiệp vụ | Khảo sát B1 nói BQL thu tiền điện; SRS loại (D-014), loại phí "điện căn hộ" tắt và chưa có test | SRS §1; FR-FEE-01 "Chưa có" test (`docs/reports/fr-test-matrix-v0.1.md`) | — | FR-FEE-01 | Hỏi lại chị; nếu đúng thì mô hình đồng hồ điện như nước | 2–3 ngày | Hướng phát triển |
| EA-07 | Medium (Nghi vấn giá) | Nghiệp vụ tiền | Nước chỉ tính bậc theo đồng hồ; nhiều địa phương tính bậc theo định mức nhân khẩu (ASSUMPTION, chưa tra quyết định giá của tỉnh) | SR-14; `fee.calc.ts` `waterExact`; TT 145/2025/TT-BTC: UBND tỉnh đặt nhóm khách hàng | Hộ 6 người bị tính bậc cao như hộ 1 người | FR-FEE-04 | Hỏi lại chị; thêm `per_person` ở hướng phát triển | 1–2 ngày | Hướng phát triển |
| EA-08 | Medium | Nghiệp vụ | Không có sổ chi và báo cáo tổng thu theo kỳ/loại phí để công khai tài chính ngày 5–10 và báo cáo CĐT | Tài liệu BQL dòng 85, 109, 113; SRS §1 "công khai tài chính" ngoài phạm vi; `ops/report.dto.ts` có 6 loại, không có thu theo kỳ | — | FR-AUD-03, FR-PAY-10 | Báo cáo tổng thu theo kỳ, loại phí, tỉ lệ thu (xuất CSV); sổ chi để hướng phát triển | 0,5–1 ngày | Trước phản biện |
| EA-09 | Medium | Nghiệp vụ | Không có sổ nhật trình/bàn giao ca cho Kỹ thuật (ca 12h) và Bảo vệ, không có báo cáo kỹ thuật hằng ngày | Tài liệu BQL dòng 126, 141, 147; grep không thấy | — | Không có FR | Sổ giao ca đơn giản (ghi chú + sự cố mở + việc dở) | 1–2 ngày | Hướng phát triển |
| EA-10 | Medium | Phân quyền nghiệp vụ | Không có vai CĐT; khảo sát A4, B5, B9b cho BQT/CĐT tạo, cập nhật, duyệt; hệ thống cho BQT chỉ đọc tổng hợp | `roles.ts`; FR-AUTH-05; khảo sát A4a–c, B5c | — | FR-AUTH-05; UC-17 | Giữ (đúng luật khi có BQT); ghi rõ giả định; nếu tòa chưa có BQT thì cấu hình vai CĐT dùng quyền `BQT_REP` | 0,5 ngày tài liệu | Trước phản biện (tài liệu) |
| EA-11 | Medium | Vận hành | Sao lưu ngoài máy làm tay mỗi tuần, nên khi mất VPS RPO thực tế tới 7 ngày, không phải 24 giờ (NFR-12, D-098) | `ops/backup/README.md:75-84`; DR-16 chưa chốt | Giả định VPS hỏng ngày thứ 6 sau lần kéo | NFR-12 | Timer `rclone`/`restic` mã hóa lên R2/B2; hoặc ghi RPO thật vào quyển | 3–4 giờ | Trước phản biện |
| EA-12 | Low | Pháp lý | Tài liệu BQL dẫn căn cứ cũ (NĐ 08/2005) và thực hành khóa nước; SRS đúng hướng nhưng chưa ghi căn cứ vì sao không khóa | Tài liệu BQL dòng 25, 51; FR-PAY-09; §3.3 | — | FR-PAY-09 | Thêm một dòng căn cứ vào quyển (quy chế/hợp đồng mới cho phép) | 0,5 giờ | Trước phản biện |
| EA-13 | Low | Nghiệp vụ | Không có hạn kiểm định/giấy chứng nhận cho thang máy, PCCC, chống sét, nước | Tài liệu BQL dòng 57, 155; `mnt/plan.service.ts` chỉ `interval_days` | — | FR-MNT-06, 09 | Trường "hạn kiểm định" + cảnh báo trước 30 ngày | 1 ngày | Hướng phát triển |
| EA-14 | Low | Nghiệp vụ | Không xuất danh sách cư dân (rà soát 3 tháng, cung cấp chính quyền) | Tài liệu BQL dòng 52; không thấy export trong `modules/res` | — | FR-RES-08 | Xuất có kiểm soát (vai, audit, che cột), theo CR-010 | 0,5 ngày | Hướng phát triển |
| EA-15 | Low | Nghiệp vụ | Không có lịch trực/checklist vệ sinh cho 7 nhân sự | Tài liệu BQL dòng 344–393 | — | Không có FR | Dùng lại kế hoạch bảo trì + QR khu vực | 1 ngày | Hướng phát triển |
| EA-16 | Low | Trạng thái | Mở lại ticket: AC ghi về "Đã phân công", mã dùng `reopened` | `docs/reports/fr-test-matrix-v0.1.md` §4 mục 5 | Cư dân mở lại ticket đã xong | FR-TKT-04; UC-29 | Chốt một cách và sửa AC hoặc mã | 0,5 giờ | Trước phản biện |
| EA-17 | Low | Cấu hình | Số lượt QR khách mặc định: SRS 2, seed 1 | `fr-test-matrix-v0.1.md` §4 mục 6; `db/seed/cfg-data.mjs` | — | FR-QR-04 | Người dùng chốt giá trị demo | 0,2 giờ | Sửa ngay |
| EA-18 | Low | Kiểm thử | FR-FEE-01 (điện căn hộ tắt mặc định) chưa có test | `fr-test-matrix-v0.1.md` §4 mục 2 | — | FR-FEE-01 | Thêm một test | 1 giờ | Trước phản biện |
| EA-19 | Low | Triển khai | Container `web` (Caddy) chạy root, không `read_only`; `db` thiếu `no-new-privileges` | `Dockerfile` target `web`; `ops/deploy/compose.app.yaml` | Đọc tệp | NFR bảo mật | `read_only` + tmpfs, bỏ `cap_add`; `security_opt` cho `db` | 1–2 giờ | Hướng phát triển |
| EA-20 | Low | QR | Quét mã tòa khác trả lý do `gate`, mã bịa trả `unknown`: lộ việc mã tồn tại (token 128-bit nên chỉ lý thuyết) | `modules/qr/gate-scan.service.ts` (~437) | Quét mã tòa B tại cổng tòa A | FR-QR-07 | Trả `unknown`, hoặc ghi chấp nhận | 1 giờ | Hướng phát triển |
| EA-21 | Low | Đầu vào | Upload không có hạn mức theo người dùng; tệp chưa gắn dọn sau 24 giờ; VPS 4 GB có thể đầy | `apps/api/src/files/file-rules.ts`; `file.service.ts:234-236` | Lặp POST `/files` 5 MB trong giới hạn rate limit (chưa chạy thử) | NFR | Hạn mức tệp chưa gắn/người; cảnh báo dung lượng trong `status.sh` | 2 giờ | Trước phản biện |
| EA-22 | Low | Triển khai | HSTS khác nhau giữa SPA (Caddy, 1 năm) và `/api` (helmet mặc định) trên cùng origin | `ops/deploy/Caddyfile.app`; `app.setup.ts:25` | Đọc header | NFR | Thống nhất một giá trị | 0,5 giờ | Hướng phát triển |
| EA-23 | Nghi vấn | QR | `POST /gate/backfill` không có rate limit `qr_scan`, ghi `allowed` mà không kiểm hiệu lực tại thời điểm đó (có audit `qr.backfill`, cờ `is_backfill`) | `qr/gate-log.controller.ts:31`; `gate-scan.service.ts` ~230–325 | Gọi liên tiếp | FR-QR-10 | Xác nhận chủ đích; thêm `@RateLimit('qr_scan')` | 0,5 giờ | Hướng phát triển |
| EA-24 | Nghi vấn | Thông báo | Đăng ký push trùng endpoint chuyển chủ sang tài khoản mới mà không ghi audit thu hồi cho chủ cũ (endpoint bí mật, khó khai thác) | `ntf/push.service.ts` ~138–144 | Cần biết endpoint của máy khác | FR-NTF-05 | Ghi audit khi chuyển chủ | 1 giờ | Hướng phát triển |

**Đã kiểm, không thấy vấn đề (nhóm 2, `sonnet-engineer`, Opus duyệt):** QR hết hạn/replay/sai cổng/thu hồi, token 128-bit lưu SHA-256, trừ lượt bằng UPDATE có điều kiện; chỉ số nước không giảm (trừ thay đồng hồ đã duyệt), UNIQUE kỳ, `FOR UPDATE`, kỳ khóa; payload push không PII, chỉ cư dân hiệu lực, thông báo phải duyệt; không có `dangerouslySetInnerHTML`, không `sql.raw`, upload theo magic bytes, tải xuống `nosniff` + sandbox CSP; audit đủ cho tiền, cư trú, vai, mật khẩu, kill switch, xuất báo cáo, retention; `Clock` dùng nhất quán; `db`/`api` không mở cổng ra host, Caddy edge chỉ nhận dải Cloudflare, CSP chặt, `api` non-root + read_only, deploy chạy tay chỉ từ `main` có cổng D-098.

### 5.4 Độ đầy đủ UC-01…50

"Chức năng" = có API + màn hình (route web) đã thấy; "Test" lấy từ `docs/reports/fr-test-matrix-v0.1.md` (Đủ = mọi FR của UC "Có test"; Một phần = có FR chỉ kiểm một phần AC). Không đi thử tay từng UC.

| UC | Tên ngắn | Chức năng | Test | Ghi chú |
|---|---|---|---|---|
| UC-01 | Khai báo quan hệ cư trú | Có (`/res`) | Một phần | RES-06, 09 |
| UC-02 | Duyệt/từ chối quan hệ | Có | Một phần | |
| UC-03 | Kết thúc quan hệ | Có | Một phần | RES-05, 07, 10 |
| UC-04 | Dự án/tòa/tầng/căn | Có | Một phần | EX-302 chưa kiểm |
| UC-05 | Rà soát cư dân định kỳ | Có (nhắc) | Một phần | EA-14 |
| UC-06 | Đăng ký xe/thẻ | Có (`/vehicles`) | Một phần | |
| UC-07 | Duyệt xe/thẻ, khóa, mất | Có | Một phần | |
| UC-08 | Bảo vệ tra cứu xe/thẻ | Có | Đủ | |
| UC-09 | Tài khoản, vai | Có (`/admin/accounts`) | Một phần | `admin.test.ts` nay đã chạy trong `test:modules` |
| UC-10 | Đăng nhập, xem căn mình | Có | Một phần | |
| UC-11 | Cấu hình tham số | Có (`/admin/config`) | Một phần | |
| UC-12 | Nhập chỉ số + ảnh | Có (`/meters`) | Một phần | OCR tắt |
| UC-13 | Duyệt thay đồng hồ | Có | Đủ | |
| UC-14 | Kiểm lần hai, khóa kỳ | Có | Đủ | |
| UC-15 | Lập dự thảo phí | Có (`/fee-batches`) | Một phần | EA-18 |
| UC-16 | Duyệt phát hành | Có | Một phần | |
| UC-17 | BQT duyệt nối tiếp (tùy chọn) | Có | Một phần | EA-10 |
| UC-18 | Phát hành thông báo phí | Có | Một phần | |
| UC-19 | Cư dân xem phí/nợ | Có (`/my-fees`, `/my-debts`) | Một phần | |
| UC-20 | Ghi thu | Có (`/payments`) | Một phần | |
| UC-21 | Giao dịch chưa định danh, sao kê | Có (nhập tay) | Một phần | EA-02 |
| UC-22 | Nhắc nợ theo lịch | Có (in-app) | Một phần | EA-03 |
| UC-23 | Báo cáo công nợ | Có (`/debts`, `/reports`) | Đủ | |
| UC-24 | Đề nghị điều chỉnh | Có (`/adjustments`) | Một phần | |
| UC-25 | Duyệt điều chỉnh | Có | Một phần | |
| UC-26 | Gửi phản ánh | Có (`/tickets`) | Đủ | |
| UC-27 | Phân loại, gộp | Có | Một phần | |
| UC-28 | Phân công | Có | Một phần | |
| UC-29 | Xác nhận/mở lại | Có | Một phần | EA-16 |
| UC-30 | Hạn, báo cáo ticket | Có | Một phần | |
| UC-31 | Sự cố khẩn | Có (`/incidents`) | Một phần | |
| UC-32 | Thiết bị, kế hoạch bảo trì | Có (`/maintenance`) | Một phần | EA-13 |
| UC-33 | Thực hiện bảo trì, quét QR | Có (`/maintenance/scan`) | Đủ | |
| UC-34 | Xác nhận, quá hạn bảo trì | Có | Một phần | |
| UC-35 | QR khách | Có (`/access-passes`) | Đủ | EA-17 |
| UC-36 | Chuyển đồ | Có | Đủ | |
| UC-37 | Quét tại chốt, nhập bù | Có (`/gate`) | Một phần | Giả lập trình duyệt; EA-23 |
| UC-38 | Soạn, duyệt, phát thông báo | Có (`/staff/notices`) | Một phần | EA-03 |
| UC-39 | Nhận, đọc thông báo | Có (`/notices`, `/notifications`) | Một phần | |
| UC-40 | Danh mục tiện ích | Có | Một phần | |
| UC-41 | Đặt/hủy tiện ích | Có (`/amenities`) | Một phần | |
| UC-42 | Duyệt lượt đặt | Có | Đủ | |
| UC-43 | Gợi ý phân loại A1 | Có | Một phần | |
| UC-44 | Hỏi đáp A2 | Có (`/faq`) | Đủ | |
| UC-45 | Quản lý FAQ | Có (`/staff/faq-documents`) | Đủ | |
| UC-46 | Cờ bất thường A3 | Có (`/anomalies`) | Đủ | |
| UC-47 | OCR đọc số | Có, tắt mặc định | Một phần | D-139 |
| UC-48 | Mô phỏng IoT | Cắt (D-117) | — | |
| UC-49 | Xem nhật ký | Có (`/audit-logs`) | Một phần | |
| UC-50 | Báo cáo, retention | Có (`/reports`) | Một phần | |

Tổng: chức năng có 49/49 UC trong phạm vi; test Đủ 12, Một phần 37; không UC nào "Chưa có" hay "Sai so với SRS" (trừ lệch nhỏ EA-16, EA-17). Theo nhóm FR: 82 Có test, 57 Một phần, 3 Chưa có, 4 Cắt (`fr-test-matrix-v0.1.md` §3).

---

## 6. Nguồn internet đã dùng (truy cập 04/12/2026)

| Nguồn | Nội dung dùng | Nhãn | Hiệu lực (nếu là văn bản luật) |
|---|---|---|---|
| `docs/reports/legal-appendix-v0.1.md` (nhóm kiểm 02/12 trên vanban.chinhphu.vn, congbao) | Luật 91/2025/QH15, NĐ 356/2025/NĐ-CP, NĐ 330/2026/NĐ-CP, TT 05/2024/TT-BXD và các thông tư sửa, TT 145/2025/TT-BTC, NĐ 254/2026/NĐ-CP | FACT (tiêu đề, ngày); nội dung chưa đọc toàn văn | Theo phụ lục: hiệu lực từ ngày ghi, trạng thái "chưa xác nhận" |
| https://plo.vn/cat-nuoc-chung-cu-va-quyen-cua-ban-quan-ly-post473298.html | Cắt nước chỉ khi quy chế/hợp đồng cho phép | SOURCE CLAIM (ý kiến luật sư) | — |
| https://thuvienphapluat.vn/van-ban/bat-dong-san/thong-tu-02-2016-tt-bxd-quy-che-quan-ly-su-dung-nha-chung-cu-282744.aspx | Quy chế cũ TT 02/2016 | SOURCE CLAIM | Đã bị thay bởi TT 05/2024 (SOURCE CLAIM) |
| https://thuvienphapluat.vn/van-ban/Bat-dong-san/Quyet-dinh-08-2008-QD-BXD-Quy-che-quan-ly-su-dung-nha-chung-cu-66308.aspx | Quy chế cũ QĐ 08/2008 (căn cứ cũ mà tài liệu BQL có thể muốn nhắc) | SOURCE CLAIM | Hết hiệu lực (SOURCE CLAIM) |
| https://www.vcci.com.vn/tin-tuc/tp-ho-chi-minh-chong-that-thu-thue-trong-quan-ly-van-hanh-chung-cu | Đơn vị QLVH phải lập hóa đơn, kê khai thuế | SOURCE CLAIM | — |
| https://thoibaotaichinhvietnam.vn/tp-ho-chi-minh-chong-that-thu-thue-trong-quan-ly-van-hanh-chung-cu-172039-172039.html | Phí quản lý phải xuất hóa đơn, kê khai GTGT | SOURCE CLAIM | — |
| https://www.meinvoice.vn/tin-tuc/31439/nghi-dinh-70-2025-nd-cp-sua-doi-nghi-dinh-123/ | NĐ 70/2025 sửa NĐ 123/2020, hiệu lực 01/06/2025 | SOURCE CLAIM | Quan hệ với NĐ 254/2026 chưa rõ |
| https://thuvienphapluat.vn/phap-luat-nha-dat/viec-su-dung-kinh-phi-bao-tri-cua-nha-chung-cu-co-nhieu-chu-so-huu-duoc-quy-dinh-the-nao-8990.html | Kinh phí bảo trì: tài khoản riêng, chuyển BQT | SOURCE CLAIM | Luật Nhà ở 2023, hiệu lực 01/01/2025 (SOURCE CLAIM) |
| https://thuvienphapluat.vn/phap-luat-nha-dat/gia-dich-vu-quan-ly-van-hanh-chung-cu-da-bao-gom-kinh-phi-bao-tri-chua-10826.html | Giá dịch vụ QLVH không gồm kinh phí bảo trì | SOURCE CLAIM | Như trên |
| https://luatvietnam.vn/tai-nguyen/thong-tu-145-2025-tt-btc-huong-dan-dinh-gia-nuoc-sach-do-nha-nuoc-dinh-gia-423159-d1.html | UBND tỉnh đặt nhóm khách hàng, hệ số giá nước | SOURCE CLAIM | Hiệu lực 15/02/2026 |
| https://thuvienphapluat.vn/TCVN/Xay-dung/QCVN-02-2019-BLDTBXH-An-toan-lao-dong-doi-voi-thang-may-918876.aspx | QCVN 02:2019/BLĐTBXH thang máy | SOURCE CLAIM | Chu kỳ kiểm định chưa kiểm |
| https://znews.vn/tu-17-chung-cu-5-tang-tro-len-phai-co-bao-hiem-chay-no-post1555633.html | Bảo hiểm cháy nổ bắt buộc cho chung cư (NĐ 105/2025) | SOURCE CLAIM | NĐ 347/2026 sửa NĐ 105/2025 (chưa kiểm) |
| https://developer.sepay.vn/vi/sepay-webhooks/tao-qr-va-form-thanh-toan | Tạo VietQR có nội dung CK | SOURCE CLAIM (tài liệu nhà cung cấp) | — |
| https://apps.apple.com/app/id1473586687 (CyHome) · https://apps.apple.com/us/app/eurohome/id6450070506 | Thanh toán phí online trong app cư dân | SOURCE CLAIM (quảng cáo) | — |
| https://vietnam.zonestartups.com/?p=1289 (PiHome) | Nền web cho cư dân và BQL | SOURCE CLAIM | — |

App tham khảo HomeID, SaLink, Sity, Loevd: chỉ đối chiếu qua `research/gptwork-synthesis/01-source-inventory.md` (S08–S12); không mở tệp gốc.

---

## 7. Đối chiếu lỗi cũ, câu hỏi, hạn chế

### 7.1 Lỗi cũ

- **QA-01…QA-38** (`docs/plan/qa-findings-0312.md`): đã sửa/xử lý hết trừ **QA-10** (theo dõi), QA-23, QA-29 (theo thiết kế), QA-37 (người dùng quyết định không sửa). Vùng QR (QA-25/26/28/29/36/38) và nước (QA-01/03/04): không thấy tái phát trong mã.
- **ASVS wave 1** (`docs/reviews/asvs-wave1.md`, `asvs-wave1-opus.md`): H1–H6 đều Low; RV-01…04, 07 chấp nhận, RV-05/06 hoãn; còn mở theo tài liệu. Không chạy lại `npm audit` trong audit này (lần trước: 0 Critical, 0 High, 3 Moderate).
- **Audit TASK-007** (`docs/audit/`, 19/10): AF-001…AF-004 đã giải quyết trong thiết kế/mã (đính chính chỉ số, duyệt biểu phí, thay thế thông báo qua duyệt, sự cố mở được bởi Bảo vệ/Kỹ thuật).
- `fr-test-matrix-v0.1.md` §4 mục 1 (`admin.test.ts` không chạy trong CI): **đã sửa**, `apps/api/package.json` `test:modules` nay gồm `src/auth/admin/vitest.config.mts`.

### 7.2 Câu hỏi cho người dùng (kèm mặc định)

| # | Câu hỏi | Mặc định đề xuất |
|---|---|---|
| U1 | Có VPS + domain trước trưa 05/12 không? | Không có thì demo LAN + video dự phòng, báo trước GVHD (EA-01) |
| U2 | Làm SePay sandbox trước phản biện (cần CR-006, tài khoản SePay của người dùng)? | Có, chỉ sandbox; Live không làm |
| U3 | Duyệt (d) gợi ý định danh cục bộ? | Có (rẻ, không cần dịch vụ ngoài) |
| U4 | (b) RAG Gemini và (c) AI soạn nháp | Bỏ (b); (c) để hướng phát triển |
| U5 | Sao lưu ngoài máy: kho R2/B2 (DR-16) hay ghi RPO thực tế? | Ghi RPO thực tế ngay; R2 khi có VPS |
| U6 | Hóa đơn điện tử | Ghi hạn chế + hướng phát triển "xuất sang phần mềm HĐĐT" |
| U7 | Giá trị lượt QR khách khi demo (SRS 2, seed 1) | 2 theo SRS |

### 7.3 Câu hỏi nên hỏi lại chị quản lý

1. Tiền điện căn hộ: BQL thu hộ qua đồng hồ tổng hay điện lực ký hợp đồng từng hộ? Giá áp dụng thế nào?
2. Nước: công ty cấp nước tính định mức theo nhân khẩu hay một bậc theo đồng hồ? BQL có thu lại theo giá khác không?
3. Hóa đơn: đơn vị đang xuất hóa đơn điện tử cho phí quản lý, gửi xe, nước bằng phần mềm nào, hay chỉ phiếu thu?
4. Khóa nước khi nợ: căn cứ nào (quy chế, hợp đồng dịch vụ, nghị quyết hội nghị)? Hiện còn làm không?
5. Tòa đã có BQT chưa? Thực tế ai duyệt thông báo phí, CĐT có cần xem báo cáo trên phần mềm không?
6. Mẫu sổ giao ca, báo cáo ngày của kỹ thuật và bảo vệ đang dùng?
7. Khảo sát phần C trở đi (phản ánh, bảo trì, thông báo, an ninh, tiện ích) đang trống: chị trả lời tiếp được không?
8. Cư dân liên lạc với BQL qua kênh nào nhiều nhất (nhóm Zalo, Zalo OA, SMS, app)? Tỉ lệ cư dân chịu cài app?
9. B8d: khi ghi thu nhầm căn, chị xử lý thế nào (chị nói câu hỏi chưa rõ)?
10. Chu kỳ và hồ sơ kiểm định thang máy, PCCC, chống sét, nước cần lưu; nhân sự vệ sinh là 6 hay 7 người?

### 7.4 Hạn chế của audit

- **Không đi thử luồng trên localhost**: DB local dùng chung với session đang bấm demo; dựng DB riêng tốn thời gian so với hạn. Bằng chứng luồng dựa trên mã + e2e DEMO-01…08 xanh trên `main`. Đề xuất một buổi thử tay theo §5.1 trên staging.
- Không chạy `/security-review`, `code-review` (hai công cụ này soát thay đổi đang chờ, không có diff mã trong nhánh này); thay bằng đọc mã nhóm 1 và giao nhóm 2.
- Không đọc toàn văn văn bản luật; nhiều điểm là SOURCE CLAIM. Không mở tệp gốc của app tham khảo.
- Phần trăm ở §3.4 là ước lượng chuyên gia. Khảo sát chỉ có một người trả lời (KS-001), phần C trở đi trống.
- Công cụ: `haiku-scout` ×4, `sonnet-engineer` ×1, WebSearch (từ khóa chung, không tên người/chung cư). Không cài skill/plugin.

---

## Checkpoint

- **Xong:** báo cáo đủ Tóm tắt, Phần I, II, III, nguồn, đối chiếu lỗi cũ, câu hỏi, hạn chế.
- **Quyết định:** không có (audit không tự quyết; mọi đề xuất chờ người dùng phân loại).
- **Câu hỏi mở:** §7.2 (U1–U7), §7.3 (10 câu).
- **Bước tiếp:** người dùng phân loại EA-01…EA-24, giao session sửa; trả lời U1 trước 12h 05/12.
