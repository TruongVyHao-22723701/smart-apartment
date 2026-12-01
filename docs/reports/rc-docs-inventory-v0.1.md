# Kiểm kê tài liệu RC 04/12 — v0.1, BẢN NHÁP chờ người dùng duyệt

**Ngày:** 01/12/2026 · **`main` khi kiểm:** `dce116f` · **Phạm vi:** phụ lục pháp lý, bảng FR → kiểm thử, quyển báo cáo.
Tài liệu chỉ kiểm kê và đề xuất. Không đổi yêu cầu hay quyết định nào; chưa viết quyển. Mọi đề xuất là PROPOSAL.

## 1. Tóm tắt

| Sản phẩm | Hiện có | Thiếu | Chặn bởi |
|---|---|---|---|
| Phụ lục pháp lý | Dẫn chiếu rải rác; danh sách văn bản kiểm ngày 01/12 (§2.3) | Chưa có tệp phụ lục; chưa đọc toàn văn; chưa xác nhận tình trạng hiệu lực | Câu 2, 3 ở §6; người đối chiếu văn bản gốc |
| Bảng FR → kiểm thử | [fr-test-matrix-v0.1.md](fr-test-matrix-v0.1.md): đủ 146 FR; 82 có test, 57 một phần, 3 chưa có, 4 cắt (D-117) | Mới soát tay 14 dòng «Có test»; chưa có người duyệt | Không |
| Quyển báo cáo | Chưa có bản thảo; nguyên liệu kỹ thuật khá đủ (§4) | Mẫu khoa, dàn ý, các chương; nhiều bằng chứng đánh giá (§4.3) | Câu 1, 5, 6 ở §6 |

## 2. Phụ lục pháp lý

### 2.1 Đang có trong repo

Chưa có tệp phụ lục. Dẫn chiếu nằm ở: `docs/plan/fable-review-13-11.md` (T7, A6, A7, Q7); quyết định D-136 mục Q7 (đóng A09:
Luật 91/2025/QH15 và NĐ 356/2025/NĐ-CP, không tuyên bố tuân thủ); giả định A27, A28, A29; `docs/audit/02-traceability.md`
(C7–C9 và §4, phần lớn nguồn thứ cấp); `docs/requirements/change-request-cr-001-v0.1.md` (dòng 100–112);
`research/proposal/de-xuat-pham-vi-v1.md` (dòng 127–136).

### 2.2 Chỗ lệch và việc còn mở

| Vấn đề | Vị trí | Đề xuất |
|---|---|---|
| Còn ghi «chưa chọn luật» hoặc để mở theo A09, trái D-136 | SRS dòng 337 (NFR-04), 359 (C-6), 397 (SR-06); `docs/design/security-design-v0.1.md` dòng 269 | SRS đã duyệt nên cần CR nhỏ; sửa cùng đợt tài liệu thiết kế |
| Hạn chế H-04 vẫn ghi luật «chưa chọn» | `docs/analysis/business-domain-and-boundary-v0.1.md` §16 | Khi viết chương hạn chế, nêu theo D-136: đã chọn khung, chưa tuyên bố tuân thủ |
| Quyền yêu cầu xóa dữ liệu so với nhật ký chỉ-thêm chưa có đường xử lý | AF-028, AQ-11 (còn mở; `gate3-closure-v0.1.md` hoãn) | Ghi là hạn chế; hướng ẩn danh hóa `person`; không làm mã trước bảo vệ |

### 2.3 Văn bản đã tra ngày 01/12/2026

Mức kiểm: **[M]** đã mở trang trên miền chính thống; **[T]** chỉ thấy trong kết quả tìm kiếm trên miền chính thống, chưa mở.
Không trang nào đã mở hiển thị «tình trạng hiệu lực», và chưa đọc toàn văn. Ngày hiệu lực dưới đây vì vậy là SOURCE CLAIM,
người dùng cần đối chiếu trên vbpl.vn trước khi đưa vào quyển. Dữ kiện do session lập bảng ngày 01/12 tra; không tra lại khi
viết bản kiểm kê này.

| Văn bản | Nội dung liên quan | Hiệu lực theo nguồn | Mức |
|---|---|---|---|
| [Luật 91/2025/QH15](https://vanban.chinhphu.vn/?pageid=27160&docid=214590) ([công báo](https://congbao.chinhphu.vn/van-ban/luat-so-91-2025-qh15-45578.htm)) | Bảo vệ dữ liệu cá nhân (D-136); ban hành 26/06/2025 | 01/01/2026 | [T] |
| [NĐ 356/2025/NĐ-CP](https://vanban.chinhphu.vn/?pageid=27160&docid=216387) | Hướng dẫn bảo vệ dữ liệu cá nhân; ngày 31/12/2025 | 01/01/2026 | [M] |
| Mới: [NĐ 330/2026/NĐ-CP](https://vanban.chinhphu.vn/?pageid=27160&docid=219266) | Xử phạt về an ninh mạng và dữ liệu cá nhân; ký 19/08/2026 | 19/08/2026 | [T] |
| [Luật An ninh mạng 116/2025/QH15](https://congbao.chinhphu.vn/van-ban/luat-so-116-2025-qh15-468678.htm) | An ninh mạng | 01/07/2026 | [T] |
| [TT 145/2025/TT-BTC](https://vanban.chinhphu.vn/?docid=216468&pageid=27160) | Định giá nước sạch (A29); ngày 31/12/2025 | 15/02/2026 | [M] |
| [VBHN 79/VBHN-VPQH](https://congbao.chinhphu.vn/van-ban/van-ban-hop-nhat-so-79-vbhn-vpqh-469209.htm) | Hợp nhất Luật Nhà ở, 26/03/2026; trang không hiện số luật gốc và luật sửa đổi. Điều 151–152 mới có chỉ dẫn thứ cấp | Chưa xác định | [M] |
| [TT 05/2024/TT-BXD](https://vanban.chinhphu.vn/?pageid=27160&docid=210819) | Quy chế quản lý, sử dụng nhà chung cư. Điều 29–30 mới có nguồn thứ cấp | Đã bị sửa đổi (hai dòng dưới) | [T] |
| TT 32/2025 ([trang](https://vanban.chinhphu.vn/?pageid=27160&docid=215947)) | Sửa TT 05/2024; theo tóm tắt tìm kiếm thì về nhà ở xã hội | Chưa xác định | [T] |
| Mới: [TT 08/2026/TT-BXD](https://vanban.chinhphu.vn/?docid=216996&pageid=27160) | Sửa tiếp TT 05/2024; vì vậy bản hợp nhất 21/VBHN-BXD (01/12/2025) mà rà soát 13/11 dẫn đã cũ hơn lần sửa này | 15/02/2026 | [T] |
| Mới: Luật 118/2025/QH15 và [TT 116/2026/TT-BCA](https://congbao.chinhphu.vn/van-ban/thong-tu-so-116-2026-tt-bca-470078.htm) | Sửa Luật Cư trú 68/2020 và hướng dẫn; liên quan FR-RES-09 (chỉ ghi nhận tạm trú) | 01/07/2026 | [T] |
| Mới: [NĐ 254/2026/NĐ-CP](https://vanban.chinhphu.vn/?pageid=27160&docid=218689) | Hóa đơn, chứng từ điện tử (theo Luật 108/2025/QH15); liên quan nhãn «không phải hóa đơn thuế» của FR-FEE-11. Chưa rõ có bãi bỏ NĐ 123/2020 và NĐ 70/2025 | 01/07/2026 | [T] |

Bản hợp nhất hiện hành của Quy chế nhà chung cư chưa xác định (25/VBHN-BXD chưa xác nhận được).

### 2.4 Cấu trúc đề xuất (1–2 trang)

(1) Câu giới hạn: hệ thống mô phỏng trên dữ liệu tổng hợp, không tuyên bố tuân thủ. (2) Bảng văn bản → điểm chạm trong hệ
thống → mức đã kiểm. (3) Việc chưa làm: xóa/ẩn danh dữ liệu, thời hạn lưu (12 tháng là giá trị giữ chỗ), hóa đơn thuế.
(4) Ngày kiểm và nguồn.

## 3. Bảng FR → kiểm thử

- Mã được ánh xạ: `534d109`; `ci` và `e2e` (lượt chạy lại) đều `success`. Từ đó đến `dce116f` chỉ đổi tài liệu kế hoạch.
  PR #205 (`432d920`) thêm một ca vào `FeePages.test.tsx`; trích dẫn vào tệp này đã kiểm lại và dời 238 → 248.
- Còn lại: soát tay các dòng «Có test» chưa soát; người dùng xem §4 của bảng (6 điểm, gồm `admin.test.ts` không chạy CI,
  FR-FEE-01 chưa có test, FR-TKT-04 lệch trạng thái, số lượt QR mặc định).
- Bảng chỉ chứng minh truy vết tới test tự động, không thay biên bản nghiệm thu.

## 4. Quyển báo cáo

### 4.1 Đã chốt

Phân công trình bày (D-136 Q9): A backend, dữ liệu, bảo mật; B giao diện, QR, đánh giá AI, kiểm thử; quyển có mục phương pháp
làm việc có AI. Khoa không có rubric, tiêu chí do nhóm tự xác định (D-029). Chưa có bản thảo (fable T10).

### 4.2 Dàn ý đề xuất và nguyên liệu

| Chương (đề xuất) | Nguyên liệu sẵn có | Còn thiếu |
|---|---|---|
| 1. Mở đầu: bối cảnh, mục tiêu, phạm vi | `research/proposal/`, boundary | Viết mới; nói rõ dữ liệu tổng hợp, chưa pilot |
| 2. Khảo sát, phân tích nghiệp vụ | `docs/analysis/` (boundary, process-catalog) | Rút gọn; giữ nhãn giả định |
| 3. Yêu cầu và tiêu chí | SRS; success-criteria (còn ghi DRAFT) | Đồng bộ trạng thái tiêu chí |
| 4. Phân tích và thiết kế | `docs/models/puml` và `docs/diagrams/svg` (55 tệp trong thư mục SVG); `docs/design/` và DBML; ADR; `docs/architecture/diagrams/ar-01…08` | Chọn hình; xuất ảnh cho quyển; kiểm hình khớp mã |
| 5. Cài đặt và triển khai | `docs/poc/`, plan, `ops/`, CI | Ảnh màn hình; trạng thái triển khai thật (VPS hay LAN) |
| 6. Thành phần thông minh | A1: `docs/reports/a1-evaluation-v0.1.md`; A2: `apps/api/src/modules/ai/kb/evaluation.md`; A3: `docs/analysis/a3-evaluation-v0.1.md`; OCR: `docs/evaluation/ocr-synthetic-v0.1.md` | Bảng tổng hợp; nêu giới hạn (A2 Recall@5 thấp hơn baseline; mọi bộ dữ liệu tự soạn hoặc tổng hợp) |
| 7. Kiểm thử và đánh giá | Bảng FR → test; CI; e2e DEMO-01…08; `qa-findings-0312.md` (mục «Phạm vi chưa phủ»); `docs/reviews/` | Biên bản nghiệm thu, số đo (§4.3) |
| 8. Hạn chế, hướng phát triển | boundary §16; fable §2.E; hạn chế QR trong `docs/evaluation/demo-03-04-qr-v0.1.md` | Gộp thành một bảng; thêm các mục §4.3 chưa làm |
| 9. Phương pháp làm việc có AI, phân công | `docs/process/`, `docs/plan/usage-ledger.md`, review chéo | Bằng chứng phân công hai thành viên |

### 4.3 Bằng chứng đánh giá còn thiếu

Phạm vi tìm: từ khóa trong `docs/plan`, `docs/reports`, `docs/evaluation`, `docs/poc`, `docs/audit`, `ops/`. «Chưa thấy» không
khẳng định là chưa từng làm ngoài repo.

| Bằng chứng | Tình trạng (01/12) |
|---|---|
| Biên bản nghiệm thu DEMO (S13-3) | Chưa thấy. Spec DEMO-01…08 chạy tự động, không thay biên bản; kịch bản DEMO-03/04 tự ghi chưa có biên bản |
| Biên bản diễn tập khôi phục (RPO 24h, RTO 4h) | Chưa thấy trên `main`; mẫu ở `ops/backup/README.md` §5 còn trống. Lúc soạn có một session riêng (nhãn `restore-lan`) đang chạy, kiểm lại trước khi chốt |
| Hiệu năng NFR-08, phát hành kỳ phí ≤ 60 s | **Một phần:** mô tả PR #121 (06/11) ghi 1000 căn trên máy local, tác giả ghi là nhiễu: chunk 10 = 46 s, 50 = 63 s, 100 = 30 s; mặc định hiện là 10 sau review. Chưa đo lại trên mã hiện tại hoặc cấu hình đích (SOURCE CLAIM của tác giả PR) |
| Hiệu năng NFR-08, thao tác thường ≤ 2 s | Chưa thấy số đo tổng hợp. Cùng PR chỉ ghi độ trễ ghi thu mô phỏng khi chạy đua (chunk 10: p95 103 ms, tối đa 2,25 s) |
| Buổi thử 5 người, thang SUS (D-136 Q11, 24–26/11) | Chưa thấy kết quả |
| Đo thao tác tay làm baseline (fable A1) | Chưa thấy |
| PoC-6 trên iPhone và Android thật | Chưa chạy (`docs/poc/poc-06-qr-v0.1.md` §3: NOT RUN) |
| Slide, video demo dự phòng | Chưa thấy |
| Phân công hai thành viên | Chưa thấy tài liệu; lịch sử commit chưa thể hiện phần việc của từng người (fable T10) |

Ghi chú nhỏ: `kb/evaluation.md` còn nói bộ test A2 cần lệnh riêng ngoài CI; nay CI chạy qua `test:modules` (xem bảng FR → test §2).

## 5. Thứ tự đề xuất trước 04/12 (PROPOSAL)

| Hạn | Việc | Ai | Ước lượng |
|---|---|---|---|
| 02/12 | Trả lời §6; PR nhỏ đưa `admin.test.ts` vào CI | Người dùng; agent | 0,5 giờ + 1 giờ |
| 03/12 trước đóng băng | Diễn tập khôi phục có biên bản; đo lại NFR-08; chạy DEMO có ghi nhận kết quả; sửa test thiếu nếu muốn (FR-FEE-01, FR-TKT-02) | Agent chạy, người dùng xác nhận | 3–5 giờ |
| 03/12 | Thử thiết bị thật (PoC-6); buổi thử người dùng nếu còn kịp | Người dùng | 2–3 giờ |
| 03–04/12 | Phụ lục pháp lý 1–2 trang; người dùng đối chiếu văn bản gốc | Agent soạn, người dùng duyệt | 2 giờ + đối chiếu |
| 04/12 | Dàn ý quyển, viết chương từ tài liệu có sẵn (ưu tiên 4, 6, 7, 8); CR đồng bộ SRS | Cả nhóm | 1–2 ngày công, rủi ro cao nhất |

Bảo vệ ≈ 05/12 nên quyển là đường găng. Nếu khoa nộp quyển sớm hơn, đảo việc viết quyển lên trước diễn tập và đo.

## 6. Câu hỏi cần người dùng chốt (kèm mặc định)

| Câu | Nội dung | Mặc định đề xuất | Trạng thái 02/12 |
|---|---|---|---|
| 1 | Khoa hoặc GVHD có mẫu quyển, số trang, hạn nộp? Phân công D-136 Q9 còn đúng? | Dàn ý §4.2, giữ Q9 | Còn mở |
| 2 | Phụ lục pháp lý chỉ liệt kê và nêu phạm vi, không tuyên bố tuân thủ, gồm cả văn bản «Mới»? | Có | **Chốt: có** (D-156) |
| 3 | Duyệt CR sửa NFR-04, C-6, SR-06 của SRS theo D-136? | Có, CR nhỏ | **Chốt: có** (D-156); đã áp: [CR-010](../requirements/change-request-cr-010-v0.1.md) |
| 4 | Đưa `admin.test.ts` vào CI trước tối 03/12? | Có | Đã có trong mã: `test:modules` chạy cấu hình `src/auth/admin` và CI gọi lệnh này |
| 5 | Buổi thử SUS và đo baseline đã làm chưa? | Chưa, ghi vào hạn chế | **Chốt: chưa làm, ghi hạn chế** (D-156, DR-13); đo baseline chưa thấy kết quả |
| 6 | Ai chạy diễn tập khôi phục, trên VPS hay máy LAN? | LAN nếu chưa có VPS, ghi hạn chế | Đã diễn tập trên máy dev 01/12 ([biên bản](restore-drill-0112.md)); chưa đo trên VPS |
| 7 | Số lượt QR mặc định khi demo: 1 (seed) hay 2 (placeholder SRS)? | Giữ seed, ghi rõ là tham số cấu hình | **Chốt: giữ seed**, ghi rõ là tham số cấu hình (D-156) |

## Checkpoint

- **Đã xong:** kiểm kê ba sản phẩm; soát tay 14 dòng của bảng FR → test; bản nháp phụ lục pháp lý [legal-appendix-v0.1.md](legal-appendix-v0.1.md) (02/12, 13 văn bản, không tuyên bố tuân thủ).
- **Chưa làm:** quyển, slide; đọc toàn văn văn bản luật; xác nhận tình trạng hiệu lực trên vbpl.vn (không trang đã mở nào hiển thị trường này); mở moc.gov.vn để xác định bản hợp nhất Quy chế nhà chung cư; đo hay diễn tập bất kỳ mục nào.
- **Quyết định (02/12):** D-156 (câu 2, 3, 5, 7).
- **Bước tiếp:** câu 1 còn mở; soạn phụ lục pháp lý theo câu 2. Dòng NFR-04, C-6, SR-06 ở §2.2 đã sửa (CR-010); mục security-design và H-04 chưa sửa.
