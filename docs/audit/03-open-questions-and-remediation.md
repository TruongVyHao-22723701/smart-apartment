# Audit độc lập TASK-007 — 03. Câu hỏi mở và kế hoạch sửa

**Ngày:** 19/10/2026. Mọi mục dưới đây là **PROPOSAL**; không có gì được ghi là APPROVED. Không ghi vào `research/decision-log.md` — các mục D/A đề xuất ở cuối chỉ là văn bản.

## 1. Câu hỏi cho người dùng / bên liên quan

### Ưu tiên 1 — chặn hoàn thiện TASK-007
> **Cập nhật 19/10/2026:** người dùng đã gửi đề xuất cho AQ-01…AQ-05 (trạng thái "Proposed Business Rule — chờ xác nhận"). Đánh giá và **đề xuất chốt** ở §4; bảng dưới giữ nguyên mặc định ban đầu để truy vết.

| ID | Câu hỏi | Mặc định an toàn | Mức | Finding |
|---|---|---|---|---|
| AQ-01 | Ai mở, ghi diễn biến, xác nhận phục hồi và đóng sự cố khẩn? | Mở + ghi: Bảo vệ, Kỹ thuật, Hành chính/CSKH, Trưởng/phó BQL; xác nhận phục hồi + đóng: Trưởng/phó BQL. Thêm hàng SRS §3 qua change request | ASK | AF-004 |
| AQ-02 | Khóa cấu hình nào phải qua duyệt BQL (và BQT nếu bật) trước khi có hiệu lực? | Đơn giá phí quản lý, phí xe, bậc nước, hạn thanh toán; các tham số kỹ thuật khác chỉ Quản trị HT, có audit | ASK | AF-002 |
| AQ-03 | Khoản nước của căn thiếu chỉ số (có số sau phát hành) và khoản chênh do đính chính chỉ số ghi vào đâu? | Dòng riêng ở kỳ kế tiếp, ghi kỳ gốc, đi luồng lập/duyệt thường; đính chính chỉ số là bản ghi chỉ-thêm có duyệt BQL | ASK | AF-001 |
| AQ-04 | "Khóa kỳ" ở FR-PAY-14/15 là đóng sổ tài chính (BR-505) hay khóa chỉ số? Ai khóa? | Tách hai mốc; đóng sổ tài chính do Trưởng/phó BQL (theo O-01) | ASK | AF-005 |
| AQ-05 | Sau khi quan hệ cư trú kết thúc, người đó còn xem gì? (FR-RES-05 "từ ngày kết thúc" vs FR-AUTH-03 "từ kỳ sau") | Mất mọi quyền xem dữ liệu căn từ ngày sau `valid_to`; không xem lịch sử | ASK | AF-006 |

### Ưu tiên 2 — cần trước Gate 3
| ID | Câu hỏi | Mặc định an toàn | Mức | Finding |
|---|---|---|---|---|
| AQ-06 | BQL/BQT duyệt thông báo phí theo từng căn hay theo lô kỳ × tòa? | Theo lô; duyệt lẻ chỉ cho bản thay thế/ngoại lệ | PROPOSE (ASK nếu sửa SD-03) | AF-008 |
| AQ-07 | Tách quyền lập/duyệt có áp cho quan hệ cư trú? Ai duyệt (HC theo SRS §3 hay BQL theo AC FR-RES-03)? | Áp; HC lập, BQL (hoặc HC khác) duyệt | ASK | AF-015 |
| AQ-08 | Khi căn còn nợ của người ở trước, khoản thu của người ở mới được phân bổ thế nào? | Giữ nợ gắn căn (D-026); cảnh báo khi đổi quan hệ; cho phép ghi thu chỉ định khoản trước khi áp thứ tự mặc định | ASK | AF-018 |
| AQ-09 | "Đúng ca" kiểm theo lịch trực từng người hay chỉ cửa sổ giờ ca? | Chỉ cửa sổ giờ ca (cấu hình) + người được giao | ASK | AF-012 |
| AQ-10 | Đổi SD-08: QR thiết bị chỉ bắt buộc cho WO bảo trì có thiết bị; thêm trạng thái tạm hoãn/hủy? | Đồng ý; change request mô hình | ASK | AF-016 |
| AQ-11 | Ghi nhận áp dụng Luật 91/2025/QH15 + NĐ 356/2025 thay cho A09 "chưa chọn"? Xử lý yêu cầu xóa dữ liệu thế nào khi nhật ký chỉ-thêm? | Ghi là SOURCE CLAIM đã kiểm thứ cấp; ẩn danh hóa `person` thay vì xóa; không tuyên bố tuân thủ | ASK | AF-028 |
| AQ-12 | Quota đặt tiện ích tính theo căn hay theo người? | Theo căn | ASK | AF-027 |

### Mặc định tự áp được (AUTO/PROPOSE, không cần hỏi)
AF-007 (thêm `round` vào khóa duyệt), AF-010 (adjustment `refund`), AF-011 (`staff_alert`), AF-013 (quy tắc phạm vi qua bảng cha, `amenity_booking.building_id NOT NULL`), AF-014 (quy tắc id tham chiếu), AF-019, AF-020, AF-022, AF-023, AF-024, AF-025, AF-026.

## 2. Kế hoạch sửa theo thứ tự

| # | Hạng mục | Artifact | Phụ thuộc | Cách kiểm lại |
|---|---|---|---|---|
| 1 | Người dùng trả lời AQ-01…AQ-05 | — | — | Câu trả lời ghi qua `declog.py` |
| 2 | Change request SRS §3 gộp: hàng sự cố, thiết bị/đồng hồ/kỳ/cổng, đóng tiện ích, đính chính nhật ký, `meter_replacement`, `contractor_record` (D-060); khớp ô HC vs AC FR-RES-03 | SRS (cần đồng ý vì đã APPROVED), `perm_build.py` nguồn, `permission-matrix.json` | 1 | `perm_build.py` sinh lại; NT-A1 đếm cặp mới; trace_lint 0 ERROR |
| 3 | Mô hình kỳ: tách `reading_locked_at` / `financial_closed_at`, định nghĩa "kỳ hiện tại" | DBML, data-model §5.2, api §8.4 | 1 (AQ-04) | ca test: bút toán sau đóng sổ ghi kỳ mở sớm nhất |
| 4 | Đính chính chỉ số + khoản bổ sung | DBML (`meter_reading_correction`), data-model §5–§6, api §8.4–8.6 | 3, AQ-03 | ca test chuỗi 3 kỳ: ghi nhầm cao/thấp, căn thiếu chỉ số |
| 5 | Duyệt cấu hình gắn vào tra cứu giá trị hiệu lực | DBML (`config_change_request` hoặc quy tắc join), data-model §3, api §8.3 | AQ-02 | ca test: giá chưa duyệt không được dùng khi lập dự thảo |
| 6 | Luồng thay thế thông báo + đơn vị duyệt + `approval_request.round` | DBML (UNIQUE, enum), data-model §5.3, api §8.5, đề xuất CR cho SD-03 nếu cần | AQ-06 | ca test: thay thế đi đủ bước; race với ghi thu dưới cùng khóa căn; gửi lại sau từ chối |
| 7 | Sổ cái: đảo khi Dư có đã dùng; adjustment `refund` | data-model §5.2–5.4, DBML enum | — | ca test bất biến `unit_credit ≥ 0` |
| 8 | Vòng đời cư trú: job áp `valid_to`, mở rộng chuỗi thu hồi | data-model §4, security §3–§4, api §8.2 | AQ-05 | NT-C1 mở rộng: đặt chỗ tương lai, yêu cầu chuyển đồ chờ |
| 9 | Quyền sự cố và action riêng (sau CR #2) | security §5.2, api §8.7, JSON | 2 | NT-A cho `incident.*`; bảo vệ mở được ca khẩn |
| 10 | Phạm vi tòa + id tham chiếu + tệp | data-model N4 (+ bảng "phạm vi qua cha"), security §4/§14 (NT-B7/B8), DBML | — | ca phủ định gắn `file_id` người khác; pass tòa A tại cổng tòa B |
| 11 | `staff_alert`, ca làm việc, trạng thái WO (`on_hold`, `cancelled`) | DBML, api, đề xuất CR SD-08 | AQ-09, AQ-10 | ca test quá hạn ticket tạo cảnh báo cho điều phối; giao lại hủy WO cũ |
| 12 | Đồ thị phụ thuộc module + mẫu ngữ cảnh giao dịch | sequence #4, ADR-P01 ghi chú (không đổi quyết định) | 3–8 | PoC SQL-first: giao dịch kết thúc cư trú xuyên module, luật CI không vòng |
| 13 | Dọn P3 (AF-019…AF-027) | các tài liệu tương ứng | — | script Pass 1 chạy lại: số đếm, ánh xạ SD→enum |
| 14 | Chạy lại Pass 1 + trace_lint; Codex review chéo các phần đã sửa | `docs/reviews/` | 2–13 | 0 ERROR; không còn P1/P2 mở hoặc có quyết định DEFER |

## 3. Đề xuất mục nhật ký (chỉ văn bản, chưa ghi)
- D-xxx (đề xuất): "Sự cố khẩn có action riêng `incident.*`; Bảo vệ/Kỹ thuật/HC/BQL mở và ghi; BQL xác nhận phục hồi và đóng." — chờ AQ-01.
- D-xxx (đề xuất): "Tham số phí chỉ có hiệu lực sau duyệt cuối; tra cứu giá trị hiệu lực chỉ đọc dòng đã duyệt." — chờ AQ-02.
- D-xxx (đề xuất): "Tách khóa chỉ số và đóng sổ tài chính; đóng sổ do Trưởng/phó BQL." — chờ AQ-04.
- Axx (đề xuất): "Luật 91/2025/QH15 (hiệu lực 01/01/2026) và NĐ 356/2025 là khung dữ liệu cá nhân hiện hành; nguồn thứ cấp, chưa đọc công báo." — thay A09 khi người dùng đồng ý.
- Axx (đề xuất): "Quy tắc chuyển nợ khi đổi chủ chưa có nguồn tầng 1/2." — bổ sung cho D-026.

## 4. Phản hồi của người dùng (19/10/2026) cho AQ-01…AQ-05 và đề xuất chốt

Nhãn: nội dung người dùng gửi = **PROPOSED BUSINESS RULE** (chưa xác nhận). Phần "Đề xuất chốt" là PROPOSAL của người rà soát; chỉ thành USER DECISION khi người dùng đồng ý từng dòng, rồi mới ghi `declog.py`.

### 4.1. AQ-01 — Sự cố khẩn
**Đồng ý** phần lớn. Bốn điểm cần làm rõ để thiết kế được:
1. "Kỹ thuật trưởng / người có thẩm quyền chuyên môn" **không có** trong 9 vai trò cố định (DBML `role`, `:310`). Thêm vai trò mới phải sửa SRS §3. Đề xuất không thêm vai trò: khi mở hoặc phân công, BQL/người mở **chỉ định người xác nhận phục hồi** trên chính sự cố (`incident.recovery_confirmer_id`, là KY hoặc BQL); Policy kiểm "người gọi = người được chỉ định". Như vậy "theo lĩnh vực" là dữ liệu của từng sự cố, không phải quyền chung.
2. "Nhân sự xử lý được phân công" ghi diễn biến ⇒ cần bảng `incident_responder(incident_id, user_id, assigned_by, assigned_at)`; quyền ghi = lead, responder hoặc BQL. Hiện chỉ có `lead_user_id`.
3. Tránh hồ sơ trùng: cư dân/khách **không** mở hồ sơ sự cố trực tiếp (FR-EMG-01 đòi có người phụ trách ngay khi tạo, cư dân không làm được). Cư dân báo qua hotline (BR-715) hoặc ticket mức khẩn, ticket sinh cảnh báo nhân viên (AF-011); nhân viên mở sự cố và **liên kết** các ticket/báo cáo vào sự cố (`ticket.incident_id`, theo mẫu FR-TKT-08).
4. PCCC/cứu nạn/nguy cơ nghiêm trọng: loại sự cố cấu hình `requires_external_clearance`; đóng bị chặn nếu chưa đính kèm bằng chứng xác nhận an toàn của bên có thẩm quyền. Hệ thống chỉ ghi nhận, không tuyên bố an toàn (BR-717).

**Đề xuất chốt:**
| Hành động | Ai | Điều kiện |
|---|---|---|
| Báo sự cố | Bất kỳ ai, ngoài hệ thống (hotline) hoặc ticket khẩn | không tạo hồ sơ sự cố trực tiếp |
| Mở hồ sơ (`incident.open`) | Bảo vệ, Kỹ thuật, Hành chính/CSKH, Trưởng/phó BQL | bắt buộc chọn người phụ trách khi tạo |
| Phân công, chỉ định người xác nhận (`incident.assign`) | Trưởng/phó BQL; người mở (khi BQL vắng) | audit |
| Ghi diễn biến (`incident.log`) | lead, responder, BQL | hỗ trợ nhập bù (FR-EMG-03), đính kèm bằng chứng |
| Xác nhận phục hồi (`incident.confirm_recovery`) | người được chỉ định trên sự cố | khác người đóng nếu tách quyền bật |
| Đóng (`incident.close`) | Trưởng/phó BQL | đã có xác nhận phục hồi; loại cần xác nhận ngoài ⇒ có tệp bằng chứng |
| Hạ mức thành ticket (`incident.downgrade`) | Trưởng/phó BQL, HC | EX-712 |
Cần change request thêm hàng "Sự cố khẩn" vào SRS §3. Mức: ASK (chỉ cần bạn đồng ý bảng trên).

### 4.2. AQ-02 — Duyệt cấu hình
**Đồng ý** nguyên tắc; bổ sung kiểm chứng và một điểm phản biện.
- Kiểm chứng (tầng 2, nguồn thứ cấp, chưa đọc văn bản gốc): Điều 151 Luật Nhà ở 2023 — trước hội nghị nhà chung cư lần đầu, giá dịch vụ QLVH theo hợp đồng mua bán/thuê mua; sau đó do đơn vị QLVH và Hội nghị nhà chung cư thỏa thuận; **giá dịch vụ QLVH không gồm** trông giữ xe, nước sinh hoạt, bảo trì… ([thuvienphapluat — không bao gồm](https://thuvienphapluat.vn/phap-luat-nha-dat/gia-dich-vu-quan-ly-van-hanh-nha-chung-cu-khong-bao-gom-nhung-kinh-phi-nao-8603.html), [— quy định hiện nay](https://thuvienphapluat.vn/phap-luat-nha-dat/hien-nay-kinh-phi-quan-ly-van-hanh-nha-chung-cu-duoc-quy-dinh-nhu-the-nao-8633.html)). Hệ quả: **mỗi loại phí có loại căn cứ khác nhau** (QLVH: hợp đồng hoặc nghị quyết hội nghị; xe, nước: căn cứ riêng — **UNVERIFIED**, chưa tìm văn bản). Thiết kế không được giả định một cơ quan duyệt chung.
- Hệ quả cho D-018: trong hệ thống, bước BQL/BQT là **xác nhận căn cứ đã có** (kiểm soát nội bộ), không phải thẩm quyền định giá. Đây là làm rõ, không đảo D-018; cần ghi lại câu chữ của D-018 nếu bạn đồng ý.
- **Phản biện vòng đời 5 trạng thái:** lưu `ACTIVE`/`SUPERSEDED` thành trạng thái thì phải có job đổi trạng thái lúc 00:00 và phải UPDATE bảng đang chỉ-thêm. Đề xuất: chỉ lưu vòng đời **đề nghị** (`draft → pending_approval → approved | rejected | withdrawn`) trong `config_change_request`; khi duyệt cuối mới INSERT `config_value`. "Đang hiệu lực/đã bị thay" **tính** từ `effective_from` và phiên bản duyệt mới hơn. Kết quả hiển thị y như 5 trạng thái, nhưng không có điểm hỏng do job.
- Không hồi tố: duyệt bị từ chối nếu `effective_from` < ngày duyệt (trừ khi đánh dấu hồi tố có lý do); khoản đã phát hành không tính lại (khớp FR-RES-10, FR-FEE-08).

**Đề xuất chốt:** danh mục khóa `config_key(key, category, requires_approval, basis_required)` dạng seed: `money` (đơn giá QLVH, phí xe, bậc nước, khoản cố định), `deadline` (hạn thanh toán, ngày chốt), `resident_rights` (quota, hạn mở lại, hạn/lượt QR) ⇒ cần duyệt, người lập ≠ người duyệt khi tách quyền bật; `money` bắt buộc tệp căn cứ (`basis_document_file_id`) và loại căn cứ (`contract`, `conference_resolution`, `tariff`, `other`); `technical` ⇒ chỉ Quản trị HT, có audit. Mức: ASK (danh mục khóa) + PROPOSE (cơ chế).

### 4.3. AQ-03 — Thiếu chỉ số và đính chính
**Đồng ý** hướng "không sửa số đã chốt, khoản chênh vào kỳ mở kế tiếp". Ba điểm phản biện:
1. **Trường hợp A phụ thuộc giá bậc thang.** 25 m³ tính trong một tháng vượt bậc nhiều hơn 12,5 m³ × 2 tháng, nên quy tắc chia làm thay đổi số tiền. Mặc định BR-206 đã ghi "không tính tiền nước, chờ bổ sung rồi điều chỉnh" — khớp đề xuất của bạn. Cần chọn một quy tắc chia (cấu hình): `by_days` (theo số ngày giữa hai lần đọc, mỗi đoạn áp biểu giá/bậc **của kỳ đó**), `all_in_later_period`, hoặc `manual` (BQL nhập, có lý do). Đề xuất mặc định `by_days`, dòng sinh ra vẫn đi luồng lập/duyệt.
2. **Trường hợp B ảnh hưởng hai kỳ, không phải một.** Đính chính chỉ số tháng 2 từ 115 xuống 112 làm tiêu thụ tháng 2 giảm 3 m³ **và** tiêu thụ tháng 3 (tính từ 115) tăng 3 m³ nếu tháng 3 đã phát hành. Bản đính chính phải sinh chênh lệch cho mọi kỳ đã phát hành bị ảnh hưởng, mỗi kỳ tính theo biểu giá gốc (`fee_notice_line.basis`), không theo giá hiện tại.
3. **"Không mặc định chuyển nợ sang người mới" mâu thuẫn với artifact đã duyệt.** FR-RES-07 (SRS Gate 1, `srs:97`) và D-026/BR-107 quy định nợ gắn căn và hiển thị cho quan hệ mới; BR-107 ghi truy thu giữa chủ cũ và mới nằm ngoài hệ thống. Muốn gắn khoản điều chỉnh với "chủ thể chịu trách nhiệm" phải có **change request SRS** và thêm cột người chịu trách nhiệm vào `receivable` (đổi lược đồ, đổi phân bổ). Hai phương án:
   - (a) **Giữ D-026** (đề xuất cho prototype): nợ vẫn gắn căn; mỗi dòng điều chỉnh lưu `consumption_from/to` và hệ thống hiển thị cho BQL **quan hệ cư trú trong khoảng tiêu thụ** để truy thu ngoài hệ thống; cảnh báo khi đổi quan hệ còn nợ (AF-018).
   - (b) Change request: `receivable.responsible_residency_id`, phân bổ và hiển thị theo người chịu trách nhiệm.

**Đề xuất chốt:** bản đính chính chỉ-thêm `meter_reading_correction` có BQL duyệt; chênh lệch tính lại cho mọi kỳ đã phát hành bị ảnh hưởng theo biểu giá gốc, ghi thành dòng riêng ở kỳ tài chính mở sớm nhất, tham chiếu kỳ gốc, chỉ số gốc, bản đính chính, lý do, bằng chứng; căn thiếu chỉ số không tính nước đến khi có số, chia theo `by_days`; phương án (a). Mức: ASK (chọn a/b và quy tắc chia).

### 4.4. AQ-04 — Khóa chỉ số và đóng sổ
**Đồng ý.** Kết quả kiểm: BR-505 và O-01 đã được người dùng xác nhận ngày 18/10/2026 (process-catalog `:4`), nên "đóng sổ do Trưởng/phó BQL sau khi xác nhận báo cáo kỳ" là mặc định đã xác nhận. BR-505 **không** nêu điều kiện về công nợ chưa thu (`:284`), nên đóng sổ không có nghĩa là mọi khoản đã trả: khoản chưa thu vẫn mở và tuổi nợ tiếp tục tính; sổ cái theo từng receivable không bị ảnh hưởng khi đóng sổ.

**Đề xuất chốt — thứ tự mốc của một kỳ:** mở kỳ → ghi/kiểm chỉ số → **khóa chỉ số** (KT/TQ/KY đề nghị, Trưởng/phó BQL duyệt, người đề nghị ≠ người duyệt; khớp guard SD-02) → lập dự thảo → duyệt → **phát hành** (mốc riêng) → thu → **đóng sổ tài chính** (Trưởng/phó BQL). Điều kiện đóng sổ (checklist, mặc định): (1) mọi thông báo của kỳ đã phát hành hoặc hoãn có lý do; (2) không còn điều chỉnh đang chờ gắn với kỳ (duyệt/từ chối hoặc chuyển kỳ sau); (3) hàng chờ giao dịch chưa định danh đã rà soát (không bắt buộc rỗng, được liệt kê trong báo cáo); (4) báo cáo đối soát phải thu ↔ sổ cái ↔ thu tiền được lập và đính kèm. "Kỳ hiện tại" để ghi điều chỉnh = kỳ chưa đóng sổ sớm nhất. Mức: PROPOSE (checklist); phần ai khóa đã có căn cứ O-01.

### 4.5. AQ-05 — Quyền xem sau khi hết quan hệ cư trú
**Đồng ý**, và thay mặc định ban đầu của audit (cấm toàn bộ lịch sử). Kiểm chứng (tầng 2, thứ cấp, chỉ thấy một phần điều luật): Luật 91/2025/QH15 Điều 4 khoản 1 ghi quyền của chủ thể được xem, chỉnh sửa và đề nghị cung cấp dữ liệu của mình ([thuvienphapluat — Luật 91/2025/QH15](https://thuvienphapluat.vn/van-ban/Bo-may-hanh-chinh/Luat-Bao-ve-du-lieu-ca-nhan-2025-so91-2025-QH15-625628.aspx)). Quyền này thực hiện được qua yêu cầu tới BQL, không bắt buộc qua đăng nhập; tra cứu tự phục vụ là một lựa chọn thiết kế.

Hai điều chỉnh với finding:
- **Mốc `valid_to`:** data-model `:79` (`valid_to >= D`) đã đúng nghĩa bạn đề xuất — hiệu lực đến hết ngày `valid_to`, hết từ 00:00 ngày kế tiếp (Asia/Ho_Chi_Minh). Chỗ lệch là câu chữ AC FR-RES-05 ("từ ngày kết thúc"), cần change request câu chữ. Policy đọc `residency` mỗi request nên phiên còn sống không giữ được quyền.
- **Thiếu dữ liệu để quyết định theo quan hệ với chứng từ** ⇒ mở **AF-029**: `payment_txn` chỉ có `payer_name` (văn bản), không có `payer_person_id`; thông báo phí gắn căn, không gắn người; theo D-026 không có "công nợ của một người".

**Đề xuất chốt** (chế độ "lịch sử của chính mình", chỉ đọc, action riêng `*.read_history_own`):
| Dữ liệu | Sau khi hết quan hệ | Căn cứ trong dữ liệu |
|---|---|---|
| Dữ liệu hiện hành của căn, cư dân mới, hóa đơn phát sinh sau `valid_to`, đặt tiện ích/QR mới | Không | — |
| Ticket mình đã gửi | Có | `ticket.reporter_residency_id` thuộc người đó |
| Lượt đặt chỗ, QR mình đã tạo | Có | `residency_id`, `creator_residency_id` |
| Thông báo (kể cả thông báo phí) đã gửi tới mình | Có | `notice_delivery.person_id` |
| Giao dịch/biên nhận mình đã nộp | Có | **cần thêm** `payment_txn.payer_person_id` (nullable, nhập lúc ghi thu) |
| Số còn nợ của kỳ trong thời gian mình cư trú | Có điều kiện: chỉ loại chủ sở hữu/người thuê (không áp "ở cùng"); hiển thị số còn nợ **tại ngày `valid_to`**, không lộ thanh toán của người sau | ledger theo receivable + mốc ngày |
| Dữ liệu cá nhân người khác | Không | — |
Giới hạn thời gian theo retention cấu hình; không có thao tác ghi. Chủ sở hữu có quan hệ `owner` riêng vẫn giữ quyền khi người thuê kết thúc (các quan hệ độc lập). Tiền cọc thuê nhà nằm ngoài phạm vi (SRS §1: thanh toán thật ngoài; FR-AMN-06 không cọc) nên không thêm. Mức: ASK.

### 4.6. Việc cần bạn xác nhận để ghi nhật ký quyết định
1. AQ-01: bảng §4.1 (gồm "người xác nhận phục hồi được chỉ định trên từng sự cố" thay cho vai trò mới).
2. AQ-02: vòng đời đề nghị + giá trị hiệu lực tính toán; danh mục khóa và loại căn cứ; làm rõ câu chữ D-018.
3. AQ-03: phương án (a) hay (b); quy tắc chia `by_days`.
4. AQ-04: checklist đóng sổ.
5. AQ-05: bảng §4.5 và thêm `payer_person_id`.
Khi bạn đồng ý, các mục được ghi qua `declog.py` (D-061…) và mở change request SRS gộp (hàng sự cố ở §3, câu chữ FR-RES-05, các hàng ở mục 2 kế hoạch §2).

## 5. Checkpoint
- *Đã xong:* audit độc lập 5 lượt trên các DRAFT TASK-007: kiểm cơ học bằng script (FR/NFR, endpoint ↔ ma trận ↔ vai trò, bảng ↔ API ↔ miền, state ↔ enum, cột phạm vi tòa) và trace_lint mốc (0 ERROR, 2 WARN); rà sâu luồng tiền, định danh/phạm vi, vòng đời, ranh giới AI; 18 kịch bản đối kháng; kiểm chứng trực tuyến luật dữ liệu cá nhân và TT 05/2024 (thứ cấp); 28 finding (P1 4, P2 14, P3 10), sau đó thêm AF-029 (P2) khi đánh giá phản hồi AQ-05 ⇒ 29; đối chiếu lại 5 bằng chứng bằng cách mở lại nguồn (api `:229`, `:190`; DBML `:379`, `:1016`; data-model `:84`).
- *Quyết định đề xuất (chưa được đưa ra):* §3 ở trên; mọi sửa đổi trong §2 là PROPOSAL.
- *Câu hỏi mở:* AQ-01…AQ-12.
- *Cập nhật 19/10/2026:* người dùng đã gửi đề xuất AQ-01…AQ-05; đánh giá và đề xuất chốt ở §4 (AQ-03 có điểm mâu thuẫn FR-RES-07/D-026 cần chọn phương án a/b), chờ xác nhận §4.6.
- *Cập nhật 19/10/2026 (2):* người dùng xác nhận có điều kiện AQ-01…AQ-05 ⇒ ghi qua `declog.py`: D-061…D-065, A27 (Luật 91/2025, thứ cấp), A28 (căn cứ giá xe/nước chưa xác định); soạn [CR-001](../requirements/change-request-cr-001-v0.1.md) (DRAFT, chưa sửa SRS) kèm đặc tả `by_days` (PROPOSAL). Còn mở: AQ-06…AQ-12; chi tiết OPEN ghi trong D-061…D-065.
- *Bước tiếp (cũ, giữ để truy vết):* người dùng xác nhận §4.6, ghi `declog.py`, rồi tác giả DRAFT sửa theo §2 mục 2–9 trước khi Codex re-check và trước khi viết sequence #4.
- *Cập nhật 19/10/2026 (3):* CR-001 đã áp dụng (D-078). Finding được xử lý trong DRAFT: AF-001, AF-002, AF-003 (bản thay thế thành dự thảo đi luồng duyệt), AF-004, AF-005, AF-007, AF-008, AF-015, AF-019, AF-021, AF-029; AF-006 xử lý phần mốc ngày và chuỗi thu hồi ở SRS (thiết kế job áp `valid_to` còn mở). Các finding còn lại vẫn mở; cần Codex re-check.
