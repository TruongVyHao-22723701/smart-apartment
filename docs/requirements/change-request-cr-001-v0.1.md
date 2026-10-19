# Change request SRS gộp CR-001 — v0.3

**Trạng thái:** **ĐÃ ÁP DỤNG 19/10/2026 (D-078)** vào SRS rev.1, PlantUML, ma trận quyền và DRAFT TASK-007 — không phải Gate 3. Trước đó: DRAFT v0.3 — §5 và bảng mặc định §6 **đã phê duyệt (D-077)**, Q-1 đã chốt (D-076); mục OPEN chưa duyệt; **chưa áp dụng** CR vào SRS/PlantUML/DRAFT (chờ lệnh riêng); không phải Gate 3. v0.2: người dùng đã xem xét v0.1 và **chấp nhận có điều kiện** mục 01–07, chọn phương án cho mục 08 (19/10/2026; D-066…D-075). **Chưa sửa** `srs-v0.1.md` (APPROVED Gate 1, D-036/D-039): việc sửa SRS, PlantUML và các DRAFT TASK-007 chỉ làm khi người dùng cho lệnh áp dụng CR.
**Nguồn:** audit [docs/audit/](../audit/00-summary-and-readiness.md); D-060…D-075; A27…A29.
**Nhãn:** USER DECISION = người dùng đã chọn; PROPOSAL = câu chữ/đặc tả đề xuất; OPEN = chưa quyết định. Mã FR mới chỉ là **mã đề xuất** viết không tiền tố (ví dụ "RES-16").
**Lịch sử:** v0.1 (19/10/2026) bản đầu · v0.2 (19/10/2026) áp điều kiện của người dùng; sửa căn cứ giá nước (TT 44/2021 đã hết hiệu lực); sửa quy tắc chênh lệch lũy kế ở mục 04 · v0.3 (19/10/2026) đưa đề xuất của người dùng vào §5 (`by_days`, phương án i, 8 quy tắc) và §6 (mặc định cho điểm mở); nêu xung đột kỳ ↔ tháng lịch (Q-1).

---

## 1. Tóm tắt

| Mục | Phần SRS bị ảnh hưởng | Kết quả xem xét | Quyết định | Finding |
|---|---|---|---|---|
| CR-001-01 | §3 thêm hàng "Sự cố khẩn" | Đồng ý sau chỉnh sửa | D-061, D-066 | AF-004 |
| CR-001-02 | FR-EMG-01, FR-EMG-02, thêm EMG-05 | Đồng ý sau chỉnh sửa | D-061, D-066 | AF-004 |
| CR-001-03 | FR-CFG-01, FR-CFG-02; §3 "Cấu hình biểu phí" | Đồng ý nguyên tắc | D-062, D-067 | AF-002 |
| CR-001-04 | FR-FEE-09, FR-MTR-07, thêm MTR-09 | Đồng ý cơ chế; **công thức chưa duyệt** | D-063, D-068 | AF-001 |
| CR-001-05 | FR-MTR-07, FR-PAY-14, FR-PAY-15; §3 thêm hàng | Đồng ý sau làm rõ | D-064, D-069 | AF-005 |
| CR-001-06 | FR-RES-05, FR-AUTH-03, thêm RES-16 | Đồng ý thu hồi; lịch sử có điều kiện | D-065, D-070 | AF-006, AF-029 |
| CR-001-07 | §3 hàng thay đồng hồ, nhà thầu | Giữ BQL-only theo D-060 | D-060, D-071 | API-08 |
| CR-001-08 | FR-RES-03/§3; hàng quyền thiếu; FR Kill Switch; FR-FEE-07 | Đã chọn phương án | D-072…D-075 | AF-015, AF-021, AF-008, DM-04 |

## 2. Chi tiết

### CR-001-01 — §3: hàng "Sự cố khẩn" (D-061, D-066)
Mỗi dòng là một hành động riêng (D-073: không gộp một hàng quyền chung).

| Hành động | Cư dân | HC | BQL | KT | TQ | KY | BV | QT | BQT |
|---|---|---|---|---|---|---|---|---|---|
| Báo sự cố khẩn | X (ticket khẩn/hotline) | X | X | – | – | X | X | – | – |
| Mở hồ sơ, chọn người phụ trách | – | X | X | – | – | X | X | – | – |
| Ghi diễn biến | – | X¹ | X | – | – | X¹ | X¹ | – | – |
| Phân công người xử lý | – | X² | X | – | – | X² | X² | – | – |
| Chỉ định người xác nhận phục hồi | – | – | X | – | – | – | – | – | – |
| Xác nhận phục hồi | – | – | X³ | – | – | X³ | – | – | – |
| Đề nghị hạ mức | – | X | X | – | – | – | – | – | – |
| Quyết định hạ mức | – | – | D | – | – | – | – | – | – |
| Đóng sự cố | – | – | X+D | – | – | – | – | – | V (tổng hợp) |

¹ chỉ khi là người phụ trách hoặc được phân công trên sự cố đó. ² **chỉ người mở hồ sơ, khi BQL vắng**: giao người xử lý trong **phạm vi tòa** của sự cố, bắt buộc lý do, ghi audit; quy tắc áp như nhau cho HC/KY/BV; không vì thế được đóng, hạ mức hay xác nhận phục hồi. ³ chỉ người được BQL chỉ định trên sự cố đó; người xác nhận phục hồi ≠ người đóng. "Người xác nhận phục hồi" không phải vai trò cố định (D-061).
Khi BQL vắng: vẫn Trưởng/phó BQL chỉ định (có thể từ xa); chưa liên hệ được thì xử lý và ghi diễn biến, chưa đóng (đề xuất §6, chưa phê duyệt).

### CR-001-02 — FR-EMG-01, FR-EMG-02, thêm EMG-05 (D-066)
- FR-EMG-01 thêm AC: "**Given** Bảo vệ hoặc Kỹ thuật đang trực **When** mở hồ sơ sự cố **Then** hồ sơ tạo được, bắt buộc chọn người phụ trách; cư dân không mở hồ sơ trực tiếp, báo qua ticket khẩn hoặc hotline và báo cáo được liên kết vào hồ sơ."
- FR-EMG-02 thêm: "Người xác nhận phục hồi do BQL chỉ định trên từng sự cố; chỉ Trưởng/phó BQL đóng; loại sự cố cấu hình cần xác nhận bên ngoài (PCCC, cứu nạn, nguy cơ nghiêm trọng) bị chặn đóng nếu chưa đính kèm bằng chứng. Hệ thống **chỉ ghi nhận bằng chứng**, không tự kết luận an toàn."
- **EMG-05 (mã đề xuất):** "Liên kết nhiều báo cáo/ticket vào một hồ sơ sự cố. Hạ mức thành ticket (EX-712): HC hoặc BQL đề nghị, **Trưởng/phó BQL quyết định**, có lý do; hồ sơ gốc, liên kết ticket và lịch sử được giữ. Sự cố thuộc loại cần xác nhận bên ngoài **không** được hạ mức khi chưa có bằng chứng xác nhận an toàn (hạ mức không là đường vòng né bước này)." AC dạng T.

### CR-001-03 — FR-CFG-01, FR-CFG-02 (D-062, D-067)
- FR-CFG-01 thêm: "Giá trị áp dụng tại ngày D là phiên bản **đã duyệt cuối** có ngày hiệu lực lớn nhất ≤ D. Nhóm `money`, `deadline`, `resident_rights` cần duyệt; `technical` do Quản trị HT đổi, có audit. **Khóa chưa phân loại xử lý như khóa cần duyệt** (không mặc nhiên là `technical`)." AC: đề nghị chưa duyệt không được dùng khi lập dự thảo.
- FR-CFG-02 thêm: "Mỗi đề nghị lưu người lập, người duyệt, căn cứ (bắt buộc với `money`), lịch sử trạng thái; người lập ≠ người duyệt khi tách quyền bật. **Chặn hồi tố**: ngày hiệu lực không được trước ngày duyệt; không tính lại thông báo đã phát hành. Quy trình ngoại lệ hồi tố chưa có thì không được mở bằng cờ hay lý do."
- Hàng §3 "Cấu hình biểu phí": giữ X/D; ghi chú "BQL/BQT kiểm soát, xác nhận căn cứ và duyệt áp dụng nội bộ; không mặc nhiên là cơ quan quyết định mức phí". Quản trị HT **không** mặc nhiên sửa nội dung nghiệp vụ (D-073).
- **OPEN:** danh mục khóa cụ thể; căn cứ cho phí xe và tiền nước (A28, A29); quy trình ngoại lệ hồi tố (nếu sau này cần).

### CR-001-04 — FR-FEE-09, FR-MTR-07, thêm MTR-09 (D-063, D-068)
- FR-FEE-09 thêm: "Căn thiếu chỉ số không tính tiền nước trong kỳ (BR-206). Khi có chỉ số bổ sung, lượng tiêu thụ giữa hai điểm đọc hợp lệ được chia cho các kỳ theo quy tắc cấu hình **đã duyệt**; phần thuộc kỳ đã phát hành ghi thành dòng riêng ở kỳ tài chính chưa đóng sớm nhất, tham chiếu kỳ gốc, chỉ số gốc, biểu giá gốc, đi luồng lập–duyệt."
- FR-MTR-07 thay "sửa sau khóa chỉ qua điều chỉnh" bằng: "Sau khóa chỉ số, không sửa bản ghi gốc; sai thì tạo **bản đính chính chỉ-thêm** có Trưởng/phó BQL duyệt; bản đính chính là giá trị hiệu lực của điểm đọc cho mọi tính toán sau."
- **MTR-09 (mã đề xuất), sửa theo người dùng:**
  - Xét **toàn bộ khoảng tiêu thụ bị ảnh hưởng** (mọi kỳ có đoạn ngày nằm giữa các điểm đọc liên quan), không giới hạn hai kỳ.
  - Với mỗi (kỳ, loại phí, căn): **chênh lệch = số tiền đúng tính lại − tổng tiền hiệu lực đã ghi**, trong đó tổng hiệu lực = tiền trên thông báo + mọi dòng điều chỉnh/bổ sung đã ghi trước cho cùng (kỳ gốc, loại phí, căn). Ví dụ: đã giảm 30.000 đồng; tính lại cho thấy cần giảm tổng 40.000 đồng ⇒ chỉ ghi thêm −10.000 đồng.
  - **Chống ghi trùng:** mỗi bản đính chính chỉ sinh dòng một lần cho mỗi (kỳ gốc, loại phí, căn); chạy lại hoặc bấm lại không tạo dòng mới (khóa duy nhất theo bản đính chính).
  - Không sửa thông báo đã phát hành; nợ vẫn gắn căn (D-026, phương án a); dòng ghi khoảng tiêu thụ.
  - AC: (i) đính chính khi nhiều kỳ đã phát hành; (ii) đính chính lần hai sau một điều chỉnh trước; (iii) chạy lặp không sinh dòng thứ hai.
- **Chưa duyệt — điều kiện trước khi áp dụng tính tiền:** công thức `by_days`, định mức cho kỳ ngắn/dài, làm tròn, đổi giá giữa các kỳ (§5). Đến khi duyệt, hệ thống chỉ ghi nhận chỉ số/đính chính và **không tự sinh tiền** cho phần phải chia.

### CR-001-05 — Ba mốc của kỳ (D-064, D-069)
- Thứ tự: **khóa chỉ số → phát hành → đóng sổ tài chính** (ba mốc độc lập).
- FR-MTR-07: khóa chỉ số do KT/TQ/KY đề nghị, Trưởng/phó BQL duyệt.
- FR-FEE-08 nhấn mạnh: **đã phát hành thì không sửa chứng từ gốc, kể cả khi chưa đóng sổ**; sai thì thay thế (chưa có thu, FR-PAY-12) hoặc điều chỉnh.
- FR-PAY-14 thay "Sau khóa kỳ" bằng "Sau **đóng sổ tài chính** (BR-505, O-01), điều chỉnh ghi vào kỳ chưa đóng sổ sớm nhất, tham chiếu kỳ gốc, có audit".
- FR-PAY-15: "duyệt theo mức (trước/sau **đóng sổ tài chính**)".
- §3 thêm hàng "Khóa chỉ số kỳ" (KT, TQ, KY: X đề nghị; BQL: D) và "Đóng sổ tài chính kỳ" (BQL: X+D; KT: X lập báo cáo đối soát; BQT: V).
- Đóng sổ (mã đề xuất PAY-18): checklist 4 điều kiện (D-064); **nợ chưa thu không chặn đóng sổ**; sau đóng sổ vẫn ghi thu, phân bổ vào nợ của kỳ đã đóng trong kỳ đang mở.

### CR-001-06 — FR-RES-05, FR-AUTH-03, thêm RES-16 (D-065, D-070)
- FR-RES-05 AC thay "từ ngày kết thúc…" bằng: "Quan hệ hiệu lực đến hết ngày `valid_to`; từ 00:00 ngày kế tiếp (Asia/Ho_Chi_Minh) thu hồi quyền hiện hành **của quan hệ đó**; tài khoản **không bị khóa** nếu người đó còn quan hệ hiệu lực ở căn khác. Kiểm ở máy chủ mỗi yêu cầu." Chuỗi thu hồi thêm: lượt đặt tương lai, yêu cầu chuyển đồ chờ, đăng ký xe chờ.
- FR-AUTH-03 bỏ "từ kỳ sau", tham chiếu FR-RES-05 và RES-16.
- **RES-16 (mã đề xuất):** "Sau khi hết quan hệ, chỉ đọc bản ghi có **liên hệ trực tiếp đã xác minh** với chính mình: ticket đã gửi, lượt đặt và QR đã tạo, thông báo đã nhận, giao dịch có người nộp **đã xác minh**; giới hạn trường và tệp hiển thị; trong thời hạn cấu hình và retention. Số dư nợ của kỳ cư trú chỉ cho chủ sở hữu/người thuê, là **ảnh chụp tại `valid_to`**. Không thấy dữ liệu người khác, cư dân mới hay phát sinh sau `valid_to`."
- Xác minh người nộp: khớp tên hoặc chỉ nhập `payer_person_id` **không đủ**; giao dịch chưa xác minh không hiển thị trong lịch sử. Phương thức xác minh: đề xuất §6 (KT/TQ đề nghị kèm chứng từ, BQL xác minh; xác nhận trong ứng dụng chỉ là bằng chứng bổ sung); ghi `verified_by`, `verified_at`, phương thức, audit. Thời hạn xem lịch sử: OPEN.
- AC: ma trận loại quan hệ (chủ/thuê/ở cùng) × loại dữ liệu × trạng thái xác minh × retention; người còn căn khác vẫn dùng bình thường căn đó.

### CR-001-07 — §3 theo D-060 (D-071)
- "Đề nghị thay/quay vòng đồng hồ" (FR-MTR-03): KT, TQ, KY: X (giữ phạm vi đề nghị hiện có); "Duyệt" và "đọc hồ sơ chờ duyệt": chỉ BQL.
- "Nhập biên bản/cập nhật hộ nhà thầu" (FR-TKT-03, FR-MNT-09): chỉ BQL.
- Sửa câu v0.1 "KY: X đề nghị; còn lại –" vì đó là thu hẹp mới D-060 không quyết định.

### CR-001-08 — Lựa chọn của người dùng
| Mục | Quyết định | Ảnh hưởng SRS |
|---|---|---|
| Duyệt quan hệ cư trú (D-072) | HC lập – **Trưởng/phó BQL duyệt**, tách người lập/duyệt; không mở "HC khác duyệt" | §3 hàng "Duyệt/kết thúc quan hệ cư trú": HC đổi từ D sang X (lập/đề nghị), BQL giữ D; FR-AUTH-04 thêm "quan hệ cư trú" vào danh sách tách quyền |
| Chức năng thiếu hàng quyền (D-073) | Mỗi hành động một dòng riêng; BQL đóng/mở tiện ích bảo trì; đính chính nhật ký là bản bổ sung liên kết, không sửa/xóa gốc; QT không mặc nhiên sửa nội dung nghiệp vụ | §3 thêm dòng: thiết bị, đồng hồ, mở kỳ, cổng, đóng tiện ích (BQL), đính chính nhật ký; vai trò cho thiết bị/đồng hồ/cổng: đề xuất §6 (KY / KT-TQ-KY / BV đề nghị, BQL duyệt; ngừng hiệu lực thay vì xóa) |
| FR Kill Switch (D-074) | Đúng D-050: QT/BQL kích hoạt; chỉ QT hủy kích hoạt và đổi cờ; lý do + audit; hủy Kill Switch **không** bật External LLM | Thêm AI-16 (mã đề xuất) |
| Duyệt thông báo phí (D-075) | Theo **lô kỳ × tòa**; danh sách và phiên bản chứng từ cố định khi trình; sửa nội dung/thành viên lô phải trình lại; bản thay thế/ngoại lệ duyệt riêng; giữ bước BQT nếu bật | FR-FEE-07 sửa câu chữ; SD-03 cập nhật (đối tượng duyệt là lô) |

## 3. Ảnh hưởng truy vết khi áp dụng
- SRS §7: P-07 + EMG-05; P-02 + MTR-09; P-01 + RES-16; P-04/P-05 + PAY-18; P-11/P-12 + AI-16.
- PlantUML: SD-03 (lô), SD-13 (ba mốc), SD-14 (hạ mức có quyết định BQL, xác nhận ngoài), SD-02 (đính chính).
- Thiết kế TASK-007: `perm_build.py` → `permission-matrix.json`; DBML thêm `config_change_request`, `config_key`, `meter_reading_correction` (+ khóa duy nhất chống ghi trùng), `incident_responder`, `fee_batch`, `billing_period.financial_closed_at`, `payment_txn.payer_person_id` + trường xác minh.
- Kiểm: `trace_lint.py` 0 ERROR; `declog.py check` 0 lỗi.

## 4. Căn cứ đã kiểm (19/10/2026)
| Nội dung | Loại | Nguồn |
|---|---|---|
| Thông tư 145/2025/TT-BTC (Bộ Tài chính) hướng dẫn nội dung đặc thù khi định giá nước sạch; ban hành 31/12/2025, **hiệu lực 15/02/2026** | FACT (nguồn chính thống) | [Cổng văn bản Chính phủ](https://vanban.chinhphu.vn/?docid=216468&pageid=27160) |
| TT 145/2025 Điều 9.2: **Thông tư 44/2021/TT-BTC hết hiệu lực** từ 15/02/2026; Điều 7 bậc giá theo m³/đồng hồ/tháng; không có quy tắc chia theo ngày trong kỳ | SOURCE CLAIM (trích văn bản qua [LuatVietnam](https://luatvietnam.vn/tai-nguyen/thong-tu-145-2025-tt-btc-huong-dan-dinh-gia-nuoc-sach-do-nha-nuoc-dinh-gia-423159-d1.html)); người dùng đối chiếu CSDL VBPL cùng kết quả | chưa đọc toàn văn bản chính thống |
| v0.1 dẫn TT 44/2021 là căn cứ hiện hành | **Đính chính: lỗi thời** | thay bằng TT 145/2025 + quyết định giá của UBND tỉnh nơi có chung cư (chưa xác định địa phương) |
| Điều 151 Luật Nhà ở 2023 (giá dịch vụ QLVH; không gồm trông giữ xe, nước sinh hoạt) | SOURCE CLAIM (thứ cấp) | thuvienphapluat — cần đối chiếu vbpl.vn |
| Luật 91/2025/QH15 Điều 4 (quyền xem, đề nghị cung cấp dữ liệu) | SOURCE CLAIM (thứ cấp) — A27 | thuvienphapluat |
| Chia theo ngày (`by_days`) | **Không phải quy định pháp luật**; PROPOSAL thiết kế | không tìm thấy quy định |
Hệ quả: căn cứ biểu giá nước trong hệ thống là **quyết định giá của UBND tỉnh** (và hợp đồng/văn bản liên quan) được đính kèm khi duyệt cấu hình; prototype dùng dữ liệu tổng hợp nên chỉ cần ghi loại căn cứ, không khẳng định mức giá thật.

## 5. Đặc tả `by_days` — **ĐÃ PHÊ DUYỆT ở mức đặc tả (D-077, 19/10/2026)**; chưa áp dụng vào SRS/PlantUML/DRAFT; không phải Gate 3
Phạm vi: phân bổ **lượng** nước đã đo cho các kỳ khi thiếu chỉ số hoặc khi có bản đính chính. Đây là quy tắc thiết kế, **không** phải quy định pháp luật (A29: TT 145/2025 không có quy tắc chia theo ngày).

**Đầu vào:** hai điểm đọc hợp lệ liền kề của cùng một đồng hồ, đã áp bản đính chính đã duyệt: `(d0, v0)`, `(d1, v1)`; `Q = v1 − v0` (đơn vị nguyên 0,001 m³); các kỳ `k` có đoạn ngày giao `(d0, d1]`.

1. **Kiểm tra đầu vào (chặn):** `d1 > d0`; `Q ≥ 0`. Số giảm, thay đồng hồ hoặc quay vòng **không** đi công thức này mà đi luồng thay/quay vòng (FR-MTR-03); đoạn qua điểm thay đồng hồ được tách thành hai đoạn của hai đồng hồ.
2. **Chia lượng theo ngày:** `n = d1 − d0`; `n_k` = số ngày của `(d0, d1]` thuộc kỳ `k`; `q_k = floor(Q × n_k / n)` (số nguyên 0,001 m³); phần dư `Q − Σ q_k` dồn vào kỳ cuối. Kiểm: `Σ q_k = Q` chính xác.
3. **Gộp trước khi tính bậc:** với mỗi (căn, kỳ), cộng mọi lượng thuộc kỳ đó — các đoạn đọc trong kỳ, đoạn của đồng hồ cũ và đồng hồ mới khi thay giữa kỳ, đoạn đọc bổ sung chuyển nhà (FR-MTR-08) — thành `L_k`, rồi tính bậc **một lần** trên `L_k`. Ví dụ hai đoạn 8 và 7 m³ ⇒ tính bậc trên 15 m³. Thay đồng hồ giữa kỳ không đặt lại định mức.
4. **Định mức — phương án (i):** mỗi kỳ dùng định mức bậc **tháng đầy đủ**; `by_days` chỉ phân bổ lượng, không chia hay cấp lại định mức cho từng đoạn. Biểu giá là bộ bậc **đã duyệt** hiệu lực tại ngày chốt của kỳ `k` (kỳ gốc); lưu id phiên bản biểu giá đã dùng (`fee_notice_line.basis`).
5. **Làm tròn:** tính bằng số nguyên: `T_k_milli = Σ_bậc (lượng_bậc[0,001 m³] × đơn giá[đồng/m³])`; tiền dòng nước kỳ `k` = `floor((T_k_milli + 500) / 1000)` (làm tròn tới đồng, từ 0,5 lên), **sau khi** cộng các bậc; không làm tròn từng đoạn đọc hay từng bậc.
6. **Chênh lệch (MTR-09):** `Δ_k = tiền đúng tính lại − tổng tiền phải thu đã ghi cho (kỳ gốc k, loại phí nước, căn)`, trong đó tổng đã ghi = dòng trên thông báo + mọi dòng điều chỉnh/bổ sung trước. **Không** trừ tiền cư dân đã thanh toán (thanh toán chỉ ảnh hưởng số còn nợ qua sổ cái). `Δ_k = 0` ⇒ không ghi dòng.
7. **Chống trùng và đồng thời:** xử lý đính chính/bổ sung trong một giao dịch có khóa theo đồng hồ (và căn); tối đa **một** bản đính chính đang chờ duyệt cho mỗi điểm đọc; mỗi bản đính chính sinh dòng tối đa một lần cho mỗi (kỳ gốc, loại phí, căn) (khóa duy nhất). Vì `Δ_k` tính lại so với tổng đã ghi tại thời điểm giữ khóa, hai bản đính chính khác nhau xử lý nối tiếp không tạo chênh lệch trùng.
8. **Ghi sổ:** dòng `Δ_k` ghi vào kỳ tài chính chưa đóng sổ sớm nhất, tham chiếu kỳ gốc, điểm đọc gốc, bản đính chính, phiên bản biểu giá, khoảng tiêu thụ; đi luồng lập–duyệt; nợ gắn căn (D-026).

**Điều kiện áp dụng phương án (i) (sửa theo D-076):** "tháng tính bậc" là **kỳ theo lịch chốt hằng tháng đã duyệt** (sau ngày chốt tháng trước đến hết ngày chốt tháng này), **không bắt buộc trùng tháng lịch**; độ dài 28–31 ngày chỉ là **kiểm tra bổ sung**. Định mức tháng đầy đủ chỉ cấp cho **kỳ thường**. **Kỳ đầu, kỳ chuyển lịch và kỳ bất thường không tự được cấp định mức tháng đầy đủ** khi chưa có quy tắc được duyệt; các kỳ đó không tự sinh tiền nước, chờ quy tắc (không nhập tiền tùy ý). Ở prototype, kỳ đầu thành kỳ thường khi có chỉ số nền tại ngày chốt trước (D-076 R-4).

**Ca kiểm thử tối thiểu:** (a) thiếu một kỳ, cùng giá; (b) thiếu một kỳ, đổi biểu giá giữa hai kỳ; (c) gộp vượt bậc nhưng chia không vượt; (d) nhiều đoạn cùng kỳ (8 + 7 m³ tính trên 15 m³); (e) thay đồng hồ giữa kỳ, không reset định mức; (f) đính chính khi nhiều kỳ đã phát hành; (g) đính chính lần hai sau điều chỉnh trước (lũy kế); (h) hai bản đính chính đồng thời ⇒ không trùng; (i) chạy lặp ⇒ không trùng; (j) đính chính sau đóng sổ; (k) đổi chủ trong khoảng tiêu thụ; (l) phần dư chia hết/không chia hết; (m) làm tròn đúng 0,5 đồng; (n) đầu vào không hợp lệ bị chặn (`d1 ≤ d0`, `Q < 0`). Người dùng đã kiểm các ví dụ toán tổng hợp; **chưa** kiểm trên ứng dụng hay biểu giá thật.

## 6. Mặc định cho các điểm mở — **bảng mặc định ĐÃ PHÊ DUYỆT (D-077)**; các mục ghi OPEN **không** thuộc lần phê duyệt này
| Điểm | Mặc định đề xuất | Ghi chú |
|---|---|---|
| BQL vắng: ai chỉ định người xác nhận phục hồi (mục 01) | Vẫn Trưởng/phó BQL, có thể chỉ định từ xa; chưa liên hệ được thì tiếp tục xử lý, ghi diễn biến nhưng chưa đóng; **không** chuyển quyền cho HC/BV/người mở | khớp D-066 |
| Xác minh người nộp (mục 06) | KT/TQ đề nghị liên kết giao dịch ↔ người nộp kèm chứng từ; Trưởng/phó BQL xác minh (người đề nghị ≠ người xác minh); xác nhận trong ứng dụng chỉ là bằng chứng bổ sung; chưa đủ bằng chứng ⇒ giữ "chưa xác minh", không hiện trong lịch sử cá nhân | khớp D-070 |
| Thiết bị (mục 08) | KY đề nghị tạo/sửa/ngừng; BQL duyệt | |
| Đồng hồ (mục 08) | KT/TQ/KY đề nghị; BQL duyệt và đọc hồ sơ chờ | khớp D-071 |
| Cổng (mục 08) | BV đề nghị thay đổi danh mục/trạng thái vận hành; BQL duyệt; QT chỉ cấu hình kỹ thuật | khớp D-073 |
| Quy tắc chung | Đối tượng đã có lịch sử thì **ngừng hiệu lực**, không xóa; người lập không tự duyệt khi tách quyền bật | |

**Câu hỏi cần người dùng quyết định trước khi phê duyệt §5:**
- **Q-1 (kỳ và định mức) — ĐÃ CHỐT D-076, xem §8:** coi "tháng tính bậc" là **một kỳ giữa hai ngày chốt liên tiếp** khi độ dài kỳ nằm trong khoảng cấu hình (đề xuất 28–31 ngày); ngoài khoảng ⇒ không tự tính, chuyển nhập/duyệt tay. Phương án khác: buộc ngày chốt là ngày cuối tháng ở prototype. Mặc định đề xuất: phương án đầu.

**Còn OPEN (chưa có đề xuất chốt):**
| Điểm | Trạng thái |
|---|---|
| Thời hạn được xem lịch sử sau khi hết quan hệ (RES-16) | OPEN; đề xuất tạm: bằng thời hạn retention của loại dữ liệu, cấu hình theo nhóm `resident_rights` |
| Danh mục khóa cấu hình cụ thể (`money`, `deadline`, `resident_rights`, `technical`) | OPEN; khóa chưa phân loại xử lý như cần duyệt (D-067) |
| Căn cứ biểu giá nước | OPEN: quyết định giá của UBND tỉnh nơi có chung cư (chưa xác định địa phương); TT 145/2025 (A29) |
| Căn cứ phí trông giữ xe | OPEN (A28); chưa tìm văn bản |
| Định nghĩa kỳ khi không là tháng lịch | đã chốt D-076 |
| Quy tắc kỳ chuyển tiếp khi đổi ngày chốt | OPEN, chỉ cần nếu sau này cho phép đổi ngày neo (D-076 R-4) |

## 8. Đối chiếu đề xuất trả lời Q-1 của Codex (19/10/2026)
Người đối chiếu: Claude. Đề xuất Codex (khuyến nghị thiết kế, chưa phê duyệt): tháng tính bậc = **kỳ theo lịch chốt hằng tháng đã duyệt** `(ngày chốt tháng trước, ngày chốt tháng này]`; 28–31 ngày chỉ là **kiểm tra**, không phải định nghĩa; sinh kỳ theo lịch tháng (không cộng 28/30 ngày); ngày neo 29/30/31 lấy ngày cuối tháng rồi quay lại ngày neo; tính bậc một lần/căn/kỳ; thiếu hai kỳ vẫn chia về hai kỳ; kỳ đầu/đổi ngày chốt/kỳ bất thường không tự cấp định mức; nhập muộn không đổi ranh giới kỳ.

**Đánh giá: đồng ý phần lõi**, có căn cứ trong dự án: ngày chốt là cấu hình (FR-CFG-01 `srs:123`, BR-205); kỳ tạo theo `billing_period.cutoff_date` (DBML `:486`); lập luận "cộng 28 ngày ⇒ 13 kỳ/364 ngày" đúng số học. Việc "Advisor Astra đồng ý" không phải bằng chứng; hai agent đồng ý không thay phê duyệt của người dùng (AGENTS.md).

**Phản biện — cần thêm trước khi chốt:**
| # | Mức | Vấn đề | Bằng chứng | Đề xuất |
|---|---|---|---|---|
| R-1 | Cao | **Thiếu quy tắc ngày đọc lệch ngày chốt.** Đọc chỉ số thường diễn ra trong vài ngày quanh ngày chốt. Nếu ranh giới kỳ là đúng ngày chốt, gần như mọi căn có `measured_on ≠ cutoff` sẽ phải chia `by_days` hằng tháng — trái với câu "by_days chỉ dùng khi thiếu điểm đọc". | Không có "cửa sổ đọc" trong SRS/process-catalog (tìm BR-201…207, P-02); DBML chỉ có `reading_kind=period_close` + `measured_on` (`:520–521`) | Thêm tham số `reading_window_days` (giữ chỗ, ví dụ ±3 ngày): bản `period_close` có `measured_on` trong cửa sổ được coi là tại ngày chốt, không chia; ngoài cửa sổ ⇒ chia `by_days` hoặc gắn cờ cần kiểm. PROPOSE |
| R-2 | Cao | **Định mức có thể theo nhân khẩu, không theo căn.** Ít nhất TP.HCM tính định mức 4 m³/người/tháng theo nhân khẩu đăng ký trên một đồng hồ; khi đó "một định mức tháng đầy đủ mỗi căn" sai, và số người đổi giữa kỳ lại ảnh hưởng ngưỡng bậc. TT 145/2025 (qua LuatVietnam) ghi bậc theo m³/đồng hồ/tháng ⇒ cách tính phụ thuộc biểu giá địa phương. | SOURCE CLAIM báo chí: [SGGP](https://www.sggp.org.vn/don-gia-nuoc-sinh-hoat-ho-gia-dinh-tinh-theo-dinh-muc-post787873.html), [PLO](https://plo.vn/dau-nam-2022-tphcm-dieu-chinh-gia-nuoc-sinh-hoat-va-dich-vu-thoat-nuoc-post660809.html) (QĐ 25/2019/QĐ-UBND TP.HCM, chưa đọc văn bản gốc); A29 | Biểu giá có thuộc tính `norm_basis` (`per_meter` hoặc `per_person`). Prototype chỉ hỗ trợ `per_meter` với dữ liệu tổng hợp; `per_person` ghi là **giới hạn** trong luận văn (thiết kế hiện không lưu số nhân khẩu đăng ký định mức). ASK (phạm vi) |
| R-3 | Trung bình | **Ngày chốt cấp tòa vs kỳ cấp dự án.** `config_value` cho phép giá trị theo `building_id`, nhưng `billing_period` chỉ có một `cutoff_date` theo dự án; hai tòa chốt khác ngày sẽ không biểu diễn được. | data-model §3 `:68`; DBML `:482–493` | Prototype: một ngày chốt cho cả dự án (khóa cấu hình cấp dự án). AUTO/PROPOSE |
| R-4 | Trung bình | **Kỳ đầu và đổi ngày chốt không có đường tính.** "Không tự cấp định mức, cần quy tắc ngoại lệ" nhưng chưa có quy tắc ⇒ kỳ đó không lập được tiền nước. | — | Kỳ đầu: bắt buộc chỉ số nền tại ngày chốt trước (seed) ⇒ kỳ đầu là kỳ thường. Đổi ngày chốt: prototype **không cho đổi** ngày neo sau khi đã có kỳ phát hành; nếu sau này cần, kỳ chuyển tiếp chọn một trong hai quy tắc định sẵn (một định mức đủ / định mức theo tỷ lệ ngày) và BQL duyệt. ASK (chỉ phần cho đổi ngày chốt) |
| R-5 | Thấp | Chống 13 kỳ/năm phần lớn đã có (`UNIQUE(project_id, code 'YYYY-MM')`), nhưng chưa ràng buộc `cutoff_date` thuộc tháng của `code`. | DBML `:485–490` | Thêm CHECK/kiểm service: `cutoff_date` = ngày neo (hoặc cuối tháng) của tháng `code`; kỳ liên tiếp không chồng/không hở. AUTO |
| R-6 | Thấp | Chuyển nhà giữa kỳ: "không nhân định mức" khớp D-026, nhưng EX-205 (ASSUMPTION) ghi "phí tính theo từng quan hệ". Hai cách hiểu cần một câu thống nhất. | process-catalog `:129` | Một định mức/căn/kỳ; phần tiền theo quan hệ chỉ để tham chiếu cho BQL (D-063 a). PROPOSE, ghi vào CR khi áp dụng |

**Kết quả (19/10/2026): người dùng chấp nhận — D-076** (Codex + R-1, R-3, R-4, R-5; R-2: prototype chỉ `per_meter`, `per_person` là giới hạn luận văn). Phần dưới giữ để truy vết.

**Khuyến nghị trả lời Q-1 (trước khi chốt):** chấp nhận đề xuất Codex **kèm R-1, R-3, R-4, R-5** (mặc định nêu trên) và quyết định phạm vi R-2 (đề xuất: prototype chỉ `per_meter`, ghi giới hạn). Vẫn là khuyến nghị; chưa ghi decision log, chưa áp dụng CR.

## 7. Việc còn cần người dùng
1. ~~Phê duyệt §5 và §6~~ — xong (D-077); câu điều kiện §5 đã sửa theo D-076. Còn: quyết định các mục OPEN ở §6 (khi đó ghi decision log).
2. ~~Lệnh áp dụng CR-001~~ — đã áp dụng (D-078). Ghi chú áp dụng: thêm hàng §3 "đề nghị/duyệt đính chính chỉ số" (thiếu ở v0.3, trong phạm vi D-063); dùng bảng `payment_payer_link` thay cột `payment_txn.payer_person_id` (bảng chỉ-thêm); đề nghị thay đổi thiết bị/đồng hồ/cổng lưu ở `master_data_change`. Phê duyệt các lựa chọn **không** đồng nghĩa sửa SRS/PlantUML hay duyệt Gate 3.
