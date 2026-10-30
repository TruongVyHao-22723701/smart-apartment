# Audit độc lập TASK-007 — 01. Danh sách finding

**Ngày:** 19/10/2026 · **Người rà soát:** Claude (Opus 5.5), độc lập với người soạn DRAFT · **Nhánh:** `claude/design-data-model` (HEAD `cb70589`, cây làm việc chỉ thêm `docs/audit/` và tệp prompt chưa track).
**Phạm vi:** `docs/design/data-model-v0.1.md`, `dbml/smart-apartment.dbml`, `security-design-v0.1.md`, `api-contract-v0.1.md`, `permission-matrix.json`, đối chiếu SRS, mô hình UML (PlantUML `docs/models/puml/`), ADR §6, process-catalog.
**Quy ước:** P0 nghiêm trọng / P1 cao / P2 trung bình / P3 thấp. DEFECT = mâu thuẫn hoặc khoảng trống có bằng chứng; RISK = hợp lý nhưng cần xác nhận. "PRELIMINARY" = finding chỉ dựa trên api-contract (còn DRAFT). Không có mã nên **không** khẳng định khai thác được; các điểm bảo mật là điểm yếu thiết kế. Nhãn mức quyết định: AUTO / PROPOSE / ASK.

Không finding nào đạt P0: chưa thấy mâu thuẫn khiến hai artifact đã duyệt không thể cùng thỏa mãn, và mỗi lỗ hổng tiền/quyền dưới đây còn một lớp kiểm soát khác (duyệt thông báo phí, audit) nên không phải "hỏng toàn vẹn theo thiết kế".

Tổng: **29 finding** — P0: 0 · P1: 4 · P2: 15 · P3: 10 (DEFECT 20, RISK 9). AF-029 thêm ngày 19/10/2026 sau phản hồi AQ-05.

---

## P1 — cao

### AF-001 · P1 · DEFECT · Tiền/Quy trình · không PRELIMINARY
**Thay đổi chỉ số nước sau khi thông báo phí đã phát hành (sửa sai, bổ sung căn thiếu chỉ số) không có đường xử lý nhất quán.**
- Bằng chứng: SRS `srs-v0.1.md:152` (FR-MTR-07: sau khóa chỉ qua điều chỉnh), `:138` (FR-FEE-09: phát hành phần còn lại khi căn thiếu chỉ số); DBML `smart-apartment.dbml:535` (sau khóa kỳ UPDATE bị trigger chặn; sửa qua adjustment), `:517` (`prev_reading_id`), `:567` (UNIQUE một phần `(unit_id, period_id)` gồm `issued`); data-model `:148` (chuỗi `prev_reading_id`, chặn số giảm trừ `meter_replacement` đã duyệt). Vắng: tìm "corrects_reading", "supplement", "bổ sung" trong data-model, DBML, api-contract — không có.
- Kịch bản: kỳ 10 ghi nhầm 200 (đúng 150), kỳ khóa, phát hành, cư dân trả một phần. Kế toán lập `adjustment` giảm 50 m³. Kỳ 11 đọc 180: `prev_reading` vẫn là 200 ⇒ `READING_DECREASE` (bị chặn) hoặc nếu nhập qua `meter_replacement` thì phải giả "thay đồng hồ". Ngược lại, nếu ghi nhầm thấp, kỳ sau tự thu phần chênh **và** điều chỉnh lại thu thêm ⇒ tính trùng. Căn `missing_reading`: khi có số, không tạo được thông báo thứ hai cùng kỳ (UNIQUE), chỉ còn đường `adjustment` (bắt buộc chứng cứ, duyệt hai cấp) cho một khoản phát sinh bình thường.
- Nguyên nhân gốc: thiết kế coi "điều chỉnh tiền" là đủ, nhưng chuỗi đồng hồ là dữ liệu đo, cần bản đính chính riêng; SRS cũng không nói khoản nước bổ sung ghi vào đâu.
- Sửa nhỏ nhất: (1) bảng chỉ-thêm `meter_reading_correction(reading_id, corrected_value, reason, approval)` và quy tắc "giá trị hiệu lực của một điểm đọc = bản đính chính mới nhất đã duyệt", dùng làm `prev` cho kỳ sau; điều chỉnh tiền sinh tự động, liên kết bản đính chính. (2) Đường "khoản nước bổ sung" cho FR-FEE-09: dòng ở kỳ hiện tại có `adjust_origin_period_id` (đã có cột) qua luồng lập/duyệt thường, không qua `adjustment`. Artifact: DBML, data-model §5–§6, api §8.4–8.6, sequence (#4). Mức: PROPOSE cơ chế; **ASK** quy tắc nghiệp vụ tính khoản bổ sung (mặc định: dòng riêng ở kỳ kế tiếp, ghi kỳ gốc).
- Độ tin cậy: cao. Kiểm bằng ca test chuỗi 3 kỳ có đính chính.

### AF-002 · P1 · DEFECT · Tiền/Phân quyền · không PRELIMINARY
**Biểu phí và bậc nước có hiệu lực ngay khi được chèn, không phụ thuộc bước duyệt BQL/BQT.**
- Bằng chứng: SRS `:54` (ô "Cấu hình biểu phí": BQL **D**, BQT **D (nếu bật)**), D-018 (BQT duyệt L3 biểu phí); data-model `:68` ("giá trị áp dụng tại ngày D = dòng có `effective_from` lớn nhất ≤ D", không điều kiện duyệt); DBML `:452–479` (`config_value`, `water_tier` chỉ-thêm, không cột trạng thái); api `:151` có `POST /config/values/{id}/approve` nhưng **không** có endpoint duyệt cho `water-tiers` (`:152–153`).
- Kịch bản: Kế toán thêm đơn giá quản lý mới hiệu lực từ ngày 01; BQL chưa duyệt; ngày 02 job lập dự thảo đọc dòng mới nhất ⇒ thông báo dùng giá chưa duyệt. Bậc nước còn không có đường duyệt nào. Lớp kiểm soát còn lại chỉ là BQL soát từng thông báo phí — dễ lọt vì số tiền mỗi căn đều "hợp lý".
- Nguyên nhân gốc: bảng chỉ-thêm không thể đổi trạng thái; luồng duyệt gắn ngoài (`approval_request`) nhưng quy tắc tra cứu không nối vào.
- Sửa: tra cứu chỉ lấy dòng đã duyệt (join `approval_request` approved theo bước cuối) hoặc tách `config_change_request` → khi duyệt cuối mới INSERT `config_value`; bậc nước theo "bộ" (`tier_set_id`) duyệt nguyên bộ; liệt kê khóa nào cần duyệt (phí, bậc nước, hạn thanh toán) và khóa nào chỉ QT. Ghi chú bối cảnh: theo TT 05/2024 (nguồn thứ cấp, xem 02 §4) giá dịch vụ do Hội nghị nhà chung cư thông qua, nên duyệt trong hệ thống là **kiểm soát nội bộ ghi nhận** quyết định đó. Mức: PROPOSE cơ chế; ASK danh sách khóa cần duyệt (mặc định: `fee.*`, bậc nước, `fee.due_days`).
- Độ tin cậy: cao.

### AF-003 · P1 · DEFECT · Tiền/Tách quyền · một phần PRELIMINARY
**`POST /fee-notices/{id}/replace` cho một người BQL tự hủy và phát hành bản thay, bỏ qua lập ≠ duyệt, bỏ qua bước BQT, xung đột chỉ mục duy nhất và có race với ghi thu.**
- Bằng chứng: api `:190` (action duy nhất `fee_notice.approve`, mô tả "hủy và phát hành bản thay"); SRS `:57` (Lập thông báo phí: BQL "–"), `:114` (FR-AUTH-04), `:136` (FR-FEE-07 có BQT nối tiếp), `:170` (FR-PAY-12); DBML `:567` (UNIQUE một phần gồm `draft…issued` ⇒ bản thay ở trạng thái nháp không thể tồn tại song song bản `issued`); data-model `:118` (đảo receivable cũ), `:145` (khóa tư vấn theo căn chỉ nêu cho ghi thu).
- Kịch bản: BQL tạo bản thay với số tiền khác rồi phát hành ngay — không ai khác kiểm, BQT (nếu bật) bị bỏ qua. Đồng thời, thủ quỹ ghi thu cho căn đó trong lúc kiểm "chưa có thu" ⇒ tiền phân bổ vào receivable sắp bị đảo.
- Nguyên nhân gốc: thiết kế API thu gọn luồng thay thế thành một lệnh; data-model không mô tả trạng thái trung gian.
- Sửa: bản thay = phiên bản nháp mới (`replaces_notice_id`) đi qua `submit → approve (→ approve_bqt)`; bản cũ giữ `issued` đến khi bản mới được duyệt; khi phát hành bản mới, trong **một** giao dịch có `pg_advisory_xact_lock(unit_id)` (cùng khóa với ghi thu): kiểm lại không có phân bổ, đảo receivable cũ, chuyển cũ → `replaced`. Đổi UNIQUE: một bản `issued` và tối đa một bản mở (nháp/chờ duyệt) mỗi `(unit, period)`. Mức: PROPOSE (AUTO cho chỉ mục).
- Độ tin cậy: cao.

### AF-004 · P1 · DEFECT · Phân quyền/Quy trình · một phần PRELIMINARY
**Chỉ Hành chính/CSKH mở được sự cố khẩn; Bảo vệ, Kỹ thuật, Trưởng/phó BQL không mở được; Bảo vệ không ghi được diễn biến.**
- Bằng chứng: api `:229–232` (`POST /incidents` cần `ticket.create_on_behalf` hoặc `ticket.assign`); script Pass 1 (02 §1.3): `POST /incidents` → chỉ **HC**; `/incidents/{id}/log` → HC, KY; process-catalog `:548–549` (P-07 actor: A-09 Bảo vệ, A-08 Kỹ thuật, A-05, A-04; trigger "bảo vệ phát hiện"); nguồn tầng 1 S02 (quy trình BQL, mục sự cố thang máy/mất điện: NVKT phối hợp bảo vệ xử lý, ghi diễn biến, báo BQL); SRS `:191` (FR-EMG-01, M); api `:461` (API-01 đã tự nêu thiếu hàng SRS §3).
- Kịch bản: 23:00 kẹt thang máy, ca trực chỉ có bảo vệ và kỹ thuật ⇒ không ai trong ca mở được bản ghi sự cố; FR-EMG-01/02 không đạt trong đúng tình huống mà chúng tồn tại.
- Nguyên nhân gốc: SRS §3 không có hàng cho sự cố; thiết kế mượn action ticket.
- Sửa: action riêng `incident.open`, `incident.log`, `incident.confirm_recovery`, `incident.close`, `incident.downgrade`; mặc định cấp open+log cho BV, KY, HC, BQL; confirm/close cho BQL (và KY xác nhận phục hồi kỹ thuật nếu người dùng muốn). Thêm hàng SRS §3 qua change request. Mức: **ASK** (quyền, thay đổi ngoài SRS) với mặc định trên.
- Độ tin cậy: cao.

---

## P2 — trung bình

### AF-005 · P2 · DEFECT · Quy trình/Dữ liệu
**"Khóa kỳ" bị thu về một mốc `reading_locked_at` do Quản trị HT khóa; không có định nghĩa kỳ tài chính mở/hiện tại.**
- Bằng chứng: process-catalog `:284` (BR-505: khóa sau khi báo cáo tài chính kỳ chốt), `:454` (O-01: Trưởng/phó BQL khóa), `:1003` (ST-13); `sd-02.puml` (khóa kỳ [BQL xác nhận báo cáo kỳ]); DBML `:482–493`; api `:162–163` (`config.system` ⇒ chỉ QT); data-model `:109` (`period_id` = "kỳ hiện tại", không nói xác định thế nào); SRS `:172–173` (FR-PAY-14/15 phân "trước/sau khóa kỳ").
- Kịch bản: QT khóa kỳ chỉ số trước khi lập phí; mọi điều chỉnh sau đó đều "sau khóa" ⇒ phân biệt mức duyệt FR-PAY-15 vô nghĩa; khi hai kỳ cùng chưa khóa, bút toán ghi vào kỳ nào không xác định.
- Nguyên nhân: SRS dùng "khóa kỳ" cho cả chốt chỉ số và đóng sổ tài chính.
- Sửa: tách `reading_locked_at` và `financial_closed_at (+closed_by)`; "kỳ hiện tại" = kỳ chưa đóng sổ sớm nhất; action `billing_period.close` cho BQL. Mức: ASK (ai khóa — mặc định theo O-01: BQL).
- Độ tin cậy: cao.

### AF-006 · P2 · DEFECT · Vòng đời/Phân quyền
**Kết thúc quan hệ cư trú: chuỗi thu hồi thiếu và mốc hiệu lực mâu thuẫn.**
- Bằng chứng: data-model `:84` (chỉ thu hồi `access_pass`, `vehicle`, `card`); SRS `:251` (FR-AMN-08: quan hệ kết thúc → hủy lượt đặt tương lai, trả quota); data-model `:79` (`valid_to >= D` ⇒ còn quyền **trong** ngày kết thúc) vs SRS `:95` (FR-RES-05: "từ ngày kết thúc … không đăng nhập xem dữ liệu căn"); SRS `:113` (FR-AUTH-03: "không thấy … từ kỳ sau"); security `:60` ("sau khi kết thúc không thấy kỳ sau") vs `:44` (bước 6: không có residency active ⇒ 404 mọi thứ). Vắng: không có job áp dụng `valid_to` tương lai.
- Kịch bản: người thuê báo chuyển đi ngày 30; HC ghi kết thúc ngày 20 với `valid_to=30` ⇒ hoặc thu hồi ngay (sai 10 ngày) hoặc không có cơ chế nào thu hồi đúng ngày 30. Lượt đặt hồ bơi ngày 05 tháng sau và yêu cầu chuyển đồ đang chờ vẫn còn; duyệt sau đó cấp QR cho quan hệ đã kết thúc.
- Nguyên nhân: SRS FR-RES-05 và FR-AUTH-03 khác nhau; thiết kế chưa chọn.
- Sửa: ASK quy tắc xem dữ liệu sau kết thúc (mặc định an toàn: hết quyền từ ngày sau `valid_to`, không xem lịch sử). Thêm job `residency.apply_end`; mở rộng chuỗi thu hồi: `amenity_booking` tương lai, `move_request` chờ, `vehicle` chờ duyệt.
- **Cập nhật 19/10/2026 (sau phản hồi AQ-05):** quy tắc `valid_to >= D` của data-model **đúng** với ý người dùng (hiệu lực đến hết ngày `valid_to`, hết từ 00:00 ngày kế tiếp); phần mâu thuẫn còn lại là câu chữ AC FR-RES-05 ⇒ change request câu chữ. Mặc định "không xem lịch sử" được thay bằng chế độ lịch sử của chính mình — xem AF-029 và 03 §4.5.
- Độ tin cậy: cao.

### AF-007 · P2 · DEFECT · Dữ liệu
**`approval_request UNIQUE(subject_type, subject_id, step)` chặn gửi duyệt lại sau khi bị từ chối.**
- Bằng chứng: DBML `:379`; SRS `:136` (FR-FEE-07: BQT từ chối trả về dự thảo), `:205` (FR-MNT-06 "từ chối trả về"), `sd-03.puml` (`choduyetbqt --> duthao`).
- Kịch bản: thông báo bị BQT từ chối, kế toán sửa và gửi lại ⇒ INSERT bước 1 trùng khóa; muốn chạy phải UPDATE dòng cũ, làm mất lịch sử lần từ chối trong bảng duyệt.
- Sửa: thêm `round smallint` vào khóa duy nhất (mỗi lần gửi một vòng). Mức: AUTO.
- Độ tin cậy: cao.

### AF-008 · P2 · DEFECT · Quy trình/State · một phần PRELIMINARY
**Trạng thái và đơn vị duyệt thông báo phí không khớp giữa state diagram, DBML và API.**
- Bằng chứng: `sd-03.puml` (BQL đồng ý [BQT tắt] ⇒ **Đã phát hành** trực tiếp); api `:186` (duyệt từng thông báo) + `:189` (`issue-batch` riêng); DBML enum `notice_status` (`:75–82`) không có trạng thái "đã duyệt, chờ phát hành"; `approval_request` theo từng `subject_id` ⇒ BQT phải duyệt từng căn.
- Kịch bản: 2 tòa × vài trăm căn ⇒ BQL/BQT bấm duyệt hàng trăm lần; sau khi duyệt, thông báo nằm ở trạng thái nào trước `issue-batch` là không xác định.
- Sửa: chọn một — (a) duyệt theo lô `(period, building)` (bảng `fee_batch`), thông báo lẻ chỉ duyệt khi có ngoại lệ; hoặc (b) thêm `approved` vào enum và cập nhật SD-03 bằng change request. Mức: PROPOSE (mặc định a); ASK nếu đổi SD-03.
- Độ tin cậy: cao.

### AF-009 · P2 · DEFECT · Tiền
**Đảo giao dịch thu có phần Dư có đã được dùng (`credit_apply`) làm `unit_credit` âm; không có quy tắc.**
- Bằng chứng: data-model `:106–108` (`credit_apply` không mang `txn_id`), `:116` (đảo từng dòng gốc theo `txn_id`), `:127` (bất biến "không vượt số dư `unit_credit` trước đó").
- Kịch bản: thu 100.000 nhầm căn B (gạch 80.000, dư 20.000); kỳ sau `credit_apply` 20.000 vào nợ mới của B; phát hiện nhầm, đảo ⇒ −20.000 trên `unit_credit` của B ⇒ Dư có âm, nợ kỳ sau của B được giảm bằng tiền không thuộc B.
- Sửa: khi đảo, phần `credit_in` đã tiêu được chuyển thành bút toán "thu hồi Dư có" tăng lại receivable đã nhận `credit_apply` (truy theo FIFO), hoặc chặn `move_payment` cho đến khi xử lý tay. Thêm ca test. Mức: PROPOSE.
- Độ tin cậy: cao.

### AF-010 · P2 · DEFECT · Tiền/Dữ liệu
**Đề nghị hoàn tiền không có đối tượng lưu trữ khi đang chờ duyệt.**
- Bằng chứng: DBML `adjustment_kind` (`:106–111`) không có `refund`; data-model `:119` (`payment_txn kind=refund` chỉ tạo **sau** duyệt); `approval_request.subject_id NOT NULL` (`:368`); api `:204` gắn hoàn tiền vào một `payment` dù hoàn tiền trừ vào Dư có của căn (SRS `:161`).
- Sửa: thêm `adjustment.kind = refund` (số tiền ≤ Dư có, chứng từ); duyệt cuối sinh `payment_txn kind=refund` + `ledger_entry refund`; endpoint `POST /units/{id}/refund-requests`. Mức: AUTO/PROPOSE.
- Độ tin cậy: cao.

### AF-011 · P2 · DEFECT · Dữ liệu/API
**Không có kênh cảnh báo cho nhân viên.**
- Bằng chứng: DBML `:1016` (`notice_delivery.residency_id NOT NULL`); api `:281` (`GET /me/notifications` chỉ `announcement.read_own` ⇒ chỉ RES); SRS cần cảnh báo cho nhân viên: FR-TKT-05 (`:185`), FR-MNT-07 (`:206`), FR-RES-08 (`:98`), FR-AMN-06 (`:249`), FR-AI-03 (`:272`). Job `ticket.overdue` có (`:1287`) nhưng không có nơi đích.
- Sửa: bảng `staff_alert(user_id | role+building, kind, object_type, object_id, created_at, read_at)` + `GET /me/alerts`. Mức: PROPOSE.
- Độ tin cậy: cao.

### AF-012 · P2 · DEFECT · Dữ liệu/Phân quyền
**"Đúng ca" không được mô hình hóa.**
- Bằng chứng: SRS `:215` (FR-QR-02, M: được giao, đúng thiết bị, **đúng ca**), `:202` (FR-MNT-03: đúng người/ca); DBML chỉ có `shift varchar(20)` (`:766`, `:878`, `:932`); security `:52` dùng "đúng ca" nhưng không nói đối chiếu với gì. Vắng: không có định nghĩa ca (giờ bắt đầu/kết thúc) hay lịch trực.
- Sửa: định nghĩa ca trong `config_value` (mã, giờ) + `work_order.scheduled_date`; kiểm "đúng ca" = thời điểm quét nằm trong cửa sổ ca của WO. ASK có cần lịch trực theo người (mặc định: không, chỉ cửa sổ ca).
- Độ tin cậy: cao.

### AF-013 · P2 · DEFECT · Dữ liệu/Bảo mật
**Quy tắc cột phạm vi tòa (N4) không đúng với lược đồ; ngữ nghĩa `building_id NULL` chưa định nghĩa.**
- Bằng chứng: data-model `:17` ("Mọi bảng có phạm vi tòa mang `building_id`"); script (02 §1.5): 18 bảng có phạm vi nhưng không có `building_id` (ví dụ `meter_replacement`, `maintenance_plan`, `contractor_record`, `ai_suggestion`, `ocr_attempt`, `statement_line`), 9 bảng `building_id` nullable; `amenity_booking.building_id` nullable dù `unit_id NOT NULL` (`:1085`); `payment_txn.building_id` NULL khi chưa định danh (`:610`); security `:68` (lọc phạm vi ở repository).
- Kịch bản: kế toán gán theo tòa không thấy hàng chờ giao dịch chưa định danh (NULL), hoặc nếu quy ước NULL = toàn dự án thì kế toán tòa A thấy tiền chưa định danh của tòa B; BQL tòa A duyệt `meter_replacement` của tòa B nếu repository quên join.
- Sửa: bảng liệt kê "phạm vi qua bảng cha" cho các bảng con; `amenity_booking.building_id NOT NULL`; quy tắc NULL = cấp dự án ⇒ chỉ vai trò `global`; hàng chờ chưa định danh gắn `project` và quyền riêng. Mức: AUTO/PROPOSE.
- Độ tin cậy: cao.

### AF-014 · P2 · RISK · Bảo mật (OWASP API1 BOLA) · một phần PRELIMINARY
**Chưa có quy tắc ủy quyền cho id tham chiếu trong thân yêu cầu (tệp, cổng, ticket gốc, căn đích).**
- Bằng chứng: api `:336–337` (`POST /files` chỉ cần phiên; `GET /files/{id}` "theo đối tượng"); DBML `photo_file_id`, `evidence_file_id`, `attachment.file_id` không ràng buộc người tải; data-model `:140` (`gate_id IS NULL OR gate_id=?` — không kiểm tòa của pass với tòa của cổng); security NT-B5 (`:309`) chỉ nói `building_id/unit_id`.
- Kịch bản: cư dân A biết `file_id` ảnh của căn B, gắn vào ticket của mình ⇒ tải được qua quyền ticket. Pass của tòa A (không chỉ định cổng) được trừ lượt tại cổng tòa B.
- Sửa: quy tắc chung "mọi id tham chiếu được Policy kiểm quyền đọc + cùng phạm vi; tệp chỉ gắn được khi `uploaded_by = caller` và chưa gắn"; kiểm `pass.building_id = gate.building_id` (hoặc cổng chung theo DM-01). Thêm NT-B7/B8. Mức: PROPOSE.
- Độ tin cậy: trung bình (phụ thuộc cách implement); kiểm bằng ca phủ định.

### AF-015 · P2 · RISK · Bảo mật/Tách quyền
**Một Hành chính/CSKH vừa tạo vừa duyệt quan hệ cư trú — cấp quyền xem công nợ/PII của căn mà không có người thứ hai.**
- Bằng chứng: security `:115–116` (HC có `residency.create` và `residency.approve`); SRS `:52` (ô HC = D) nhưng `:93` (FR-RES-03 AC: "Trưởng/phó BQL duyệt"); FR-AUTH-04 `:114` chỉ liệt kê thông báo phí, điều chỉnh, xe.
- Sửa: ASK — áp tách quyền cho quan hệ cư trú (mặc định: bật) và chốt người duyệt (mặc định: HC lập, BQL hoặc HC khác duyệt). Change request làm khớp ô SRS §3 với AC FR-RES-03.
- Độ tin cậy: cao về mâu thuẫn; mức rủi ro phụ thuộc quyết định.

### AF-016 · P2 · DEFECT · State/Quy trình
**Work order không có trạng thái hủy/tạm hoãn; giao lại ticket để lại WO mồ côi; SD-08 bắt quét QR thiết bị cho cả WO sửa chữa trong căn.**
- Bằng chứng: script (02 §1.6): `wo_status` thiếu "Đã tạo", "Tạm hoãn" của `sd-08.puml`; không có giá trị hủy ở cả SD-07/SD-08 và DBML (`:112–140`); api `:220` (`/tickets/{id}/assign` tạo WO, không nói WO cũ); `sd-08.puml` (`dagiao --> dang : quét QR đúng`) trong khi WO sửa chữa căn hộ (FR-TKT-03) không gắn `asset`.
- Kịch bản: kỹ thuật A đang làm, điều phối giao lại cho B ⇒ hai WO `in_progress`; WO của B không thể chuyển "Đang làm" theo SD-08 vì không có QR.
- Sửa: thêm `on_hold`, `cancelled(reason)`; quy tắc "giao lại hủy WO mở"; QR chỉ bắt buộc cho WO bảo trì có `asset`. Phần SD-08 là mâu thuẫn trong mô hình đã duyệt ⇒ change request. Mức: PROPOSE + ASK (đổi SD-08).
- Độ tin cậy: cao.

### AF-017 · P2 · RISK · Kiến trúc
**Ghi xuyên module trong một giao dịch DB mâu thuẫn với quy tắc ranh giới module chưa có mẫu thực thi.**
- Bằng chứng: ADR `architecture-decision-v0.1.md:214` (CI kiểm "không vòng, không truy cập bảng module khác"); data-model `:14` (N1), `:19` (N6 cùng giao dịch), `:84` (kết thúc cư trú sửa bảng của access/vehicle — và theo AF-006 cả amenity); phát hành phí (fee) tạo `receivable`/`ledger_entry` (payment) và `announcement` (notify); thay thế thông báo (fee) đọc phân bổ (payment) trong khi điều chỉnh (payment) trỏ `target_notice_id` (fee) ⇒ phụ thuộc hai chiều fee ↔ payment, people ↔ access.
- Sửa: vẽ đồ thị phụ thuộc module (DAG) trong sequence #4; quy định một cổng "ngữ cảnh giao dịch" truyền qua service công khai (hoặc trình xử lý sự kiện miền đồng bộ trong cùng giao dịch) và luật CI tương ứng; kiểm trong PoC SQL-first (§12.1). Mức: PROPOSE (hỏi opus-architect trước khi chốt Gate 3).
- Độ tin cậy: trung bình.

### AF-018 · P2 · RISK · Nghiệp vụ (ASK)
**Nợ gắn căn + phân bổ "nợ cũ nhất trước" khiến tiền của người ở mới tự động trả nợ của người ở cũ.**
- Bằng chứng: process-catalog `:64` (BR-107: ASSUMPTION, D-026 — "chờ BQL"), `:226` (BR-402 PROPOSAL/ASSUMPTION), `:129` (EX-205 "phí tính theo từng quan hệ nhưng nợ vẫn gắn căn"); SRS `:97` (FR-RES-07), `:160` (FR-PAY-02). Tầng 1: không có quy tắc chuyển nợ trong S01/S02 (đã tìm "công nợ", "chuyển nhượng", "chủ mới"). Tầng 2: TT 05/2024 Điều 30 (thứ cấp) chỉ nói chủ sở hữu, người sử dụng đóng kinh phí — **UNVERIFIED** cho việc chuyển nợ.
- Kịch bản: người thuê mới trả đúng thông báo tháng của mình; hệ thống phân bổ vào nợ 3 tháng của người thuê cũ; thông báo tháng mới vẫn "còn nợ", nhắc nợ gửi người mới.
- Không ghi đè D-026; nêu hệ quả kết hợp. ASK, mặc định đề xuất: giữ nợ gắn căn, nhưng (a) cảnh báo khi đổi quan hệ nếu căn còn nợ, (b) cho phép ghi thu chỉ định khoản/kỳ (phân bổ có chủ đích) trước khi áp thứ tự mặc định.
- Độ tin cậy: trung bình (phụ thuộc thực tế BQL).

### AF-029 · P2 · DEFECT · Dữ liệu/Quyền riêng tư · thêm 19/10/2026 sau phản hồi AQ-05
**Không có dữ liệu để cấp quyền xem lịch sử "của chính mình" sau khi hết quan hệ cư trú.**
- Bằng chứng: DBML `payment_txn.payer_name` (`:615`) là văn bản tự do, không có khóa tới `person`; `fee_notice` chỉ gắn `unit_id` (`:553`); security `:44` (bước 6) chỉ có một chế độ quan hệ: còn `active` hoặc 404; process-catalog `:64` (BR-107/D-026: nợ gắn căn, không có "công nợ của một người"). Tầng 2 (thứ cấp, một phần điều luật): Luật 91/2025/QH15 Điều 4 khoản 1 — chủ thể được xem và đề nghị cung cấp dữ liệu của mình.
- Kịch bản: người thuê chuyển đi cần biên nhận đã nộp tháng 5 ⇒ hệ thống không biết giao dịch nào do người đó nộp; nếu mở theo căn thì lộ giao dịch của người ở sau.
- Sửa: action riêng `*.read_history_own` (chỉ đọc), căn cứ theo quan hệ với bản ghi (`reporter_residency_id`, `creator_residency_id`, `notice_delivery.person_id`); thêm `payment_txn.payer_person_id` nullable; số còn nợ chỉ cho chủ sở hữu/người thuê, tính tại ngày `valid_to`. Đổi ma trận quyền ⇒ cập nhật `perm_build.py`. Mức: ASK (bảng 03 §4.5).
- Độ tin cậy: cao.

---

## P3 — thấp

| ID | Loại | Vấn đề (bằng chứng) | Sửa · mức |
|---|---|---|---|
| AF-019 | DEFECT | Số đếm lệch: security `:161` "109 action × 9 = 981 cặp" (script khớp: 109, 981, 150 cấp) nhưng NT-A1 `:297` ghi "882 cặp". | Sửa NT-A1 thành 981 · AUTO |
| AF-020 | DEFECT | Lệch state ↔ enum (script 02 §1.6): SD-02 "Cần kiểm tra" không có giá trị (DBML có `rejected` không có trong SD); SD-05 "Đề nghị"/"Đã thực hiện" gộp; SD-09 không có `submitted` (DBML khớp FR-MNT-05 hơn SD); SD-10 "Từ chối" nằm ở `move_request`; SD-14 trạng thái `incident` không liệt kê, không có endpoint "hạ mức" (EX-712). | Bảng ánh xạ SD→enum trong data-model; enum cho `incident.status`; endpoint `incident.downgrade` · AUTO/PROPOSE |
| AF-021 | RISK, PRELIMINARY | Action mượn cho chức năng không có hàng SRS §3 (API-01): tạo đồng hồ/kỳ/khóa kỳ = `config.system`; thiết bị = `maintenance_plan.write`; đóng tiện ích chỉ QT (`:290`) trong khi AC FR-AMN-08 (`srs:251`) nói **BQL** đóng; ghi đính chính nhật ký bằng `audit.read` (`:302`). | Action riêng cho từng chức năng; gom vào change request SRS §3 cùng AF-004 · ASK |
| AF-022 | RISK, PRELIMINARY | Cư dân không xem được giao dịch/biên nhận của căn mình: `GET /payments*` chỉ KT/TQ (`:198–199`), trong khi security `:60` nói cư dân thấy "biên nhận". | `payment.read_own` cho RES · PROPOSE |
| AF-023 | RISK, PRELIMINARY | `idempotency_key.key` là PK toàn cục (DBML `:1305`), không gắn người dùng; chưa nói lưu khóa cùng giao dịch nghiệp vụ (chỉ `payment_txn` có UNIQUE dự phòng). | Khóa `(user_id, key)`; ghi cùng giao dịch · AUTO |
| AF-024 | RISK | Ghi `authz.denied` cho **mọi** 403/404 vào `audit_log` chỉ-thêm, không xóa được (api `:66`, security `:16`) mâu thuẫn security `:47` ("từ chối bất thường"); dò mã tạo dữ liệu vĩnh viễn. | Gộp/giới hạn tần suất, hoặc ghi log ứng dụng + đếm · PROPOSE |
| AF-025 | RISK | Giới hạn QR mỗi căn đếm `status='active'` (data-model `:141`, `:167`) nhưng không có chuyển `expired/exhausted` (lệnh trừ lượt `:140` không đổi status) ⇒ pass hết hạn vẫn chiếm chỗ. | Đếm theo `valid_until > now() AND remaining_uses > 0` hoặc job hết hạn · AUTO |
| AF-026 | DEFECT, PRELIMINARY | Dữ liệu nền không có đường ghi: `gate`, `iot_device`, `project/building` (chỉ `GET /buildings`), `checklist_template/item` ngầm trong `POST /maintenance-plans`; FR-RES-01 "Quản lý dự án → tòa". | Ghi rõ "seed" hoặc thêm endpoint · AUTO |
| AF-027 | RISK, PRELIMINARY | Tiện ích: không có actor/endpoint ghi `no_show`/`completed` (FR-AMN-05); quota tính theo căn hay theo quan hệ chưa chốt (data-model `:144` "residency (hoặc unit)") — căn 4 người có thể gấp 4 quota. | ASK đơn vị quota (mặc định: theo căn); endpoint no-show cho HC · ASK |
| AF-028 | RISK | Luật áp dụng cho dữ liệu cá nhân nay đã xác định được (02 §4: Luật 91/2025/QH15 hiệu lực 01/01/2026, NĐ 356/2025) nhưng thiết kế vẫn ghi "A09 chưa chọn" (security `:226`, data-model DM-02); yêu cầu xóa vs `audit_log`/`notice_delivery.person_id`/`gate_scan_log.guest_label` chưa có đường xử lý. | Cập nhật A09 qua decision log; thiết kế thao tác ẩn danh hóa `person` · ASK |

---

## Kết quả kịch bản đối kháng (Pass 3)

| Kịch bản | Bất biến kỳ vọng | Gãy ở đâu | Finding |
|---|---|---|---|
| Chỉ số sửa sau khi phát hành / đã trả một phần | Tiền và chuỗi đồng hồ cùng đúng | Chuỗi `prev_reading` không đính chính được; điều chỉnh tiền tách rời | AF-001 |
| Căn thiếu chỉ số, có số sau phát hành | Thu đúng khoản nước một lần | Không có thông báo/dòng bổ sung hợp lệ | AF-001 |
| Thu tiền nhầm căn / không rõ căn | Công nợ hai căn đúng, có liên kết | Ổn khi chưa dùng Dư có; gãy khi Dư có đã `credit_apply`; hàng chờ chưa định danh không rõ ai thấy | AF-009, AF-013 |
| Thu trùng (cố ý/nhầm) và retry mạng | Retry không tạo bản ghi; trùng nghiệp vụ cảnh báo | **Ổn** (data-model §5.5, api §5); rủi ro nhỏ phạm vi khóa | AF-023 |
| Thu một phần | Gạch nợ theo thứ tự | Ổn về kỹ thuật; rủi ro nghiệp vụ khi đổi người ở | AF-018 |
| Tiền đến sau khi thông báo bị thay | Không gạch vào receivable đã đảo | Race giữa `replace` và ghi thu; `replace` một người | AF-003 |
| Đổi chủ/người thuê khi còn nợ, xe, thẻ, đặt chỗ | Nợ ở căn; quyền/QR/xe/đặt chỗ thu hồi đúng ngày | Đặt chỗ tương lai, yêu cầu chuyển đồ không bị hủy; mốc ngày mâu thuẫn | AF-006, AF-018 |
| Chuyển nhà còn ticket/WO/bảo trì/QR | QR thu hồi; ticket vẫn xử lý | QR ổn; ticket tự đóng sau hạn (ổn); bảo trì theo thiết bị (không ảnh hưởng) | AF-006 |
| Hai cư dân đặt slot cuối | Đúng một thành công | **Ổn** (EXCLUDE theo `slot_exclusive`, `amenity_slot_load`) | — |
| Đặt chỗ bởi người vừa hết quan hệ | Bị từ chối | Ổn khi tạo mới; lượt đã đặt trước vẫn còn | AF-006 |
| Hủy/giao lại ticket khi WO đang làm | WO cũ dừng có lý do | Không có trạng thái hủy WO; SD-08 chặn WO không QR | AF-016 |
| Bảo trì định kỳ sinh hai lần | Không trùng | Ổn trong một kế hoạch (`UNIQUE(plan_id, due_date)`); hai phiên bản kế hoạch cùng thiết bị có thể cùng sinh việc (chưa nói chọn bản hiệu lực) | AF-020 (ghi chú) |
| Nhân viên tòa A đổi id sang tòa B | 404 | Ổn với bảng có `building_id`; mờ ở bảng con/NULL và id tham chiếu | AF-013, AF-014 |
| Cư dân xem thông báo phí căn khác | 404 | **Ổn** (FR-AUTH-03, NT-B1/B2) | — |
| AI khi Kill Switch bật / dữ liệu không được ra ngoài | Từ chối `ai.run.*`; nghiệp vụ tay chạy; không egress | **Ổn** (security §11, api §7, mặc định L0) | — |
| Thông báo cho sự kiện bị rollback | Không gửi | **Ổn** (outbox cùng giao dịch, ADR-P07) | — |
| Retry idempotent create/pay/adjust | Không tạo trùng | Ổn cho payment; các endpoint khác phụ thuộc thời điểm lưu khóa | AF-023 |
| Sự cố khẩn ban đêm | Ca trực mở và ghi được | Bảo vệ/kỹ thuật không có quyền mở | AF-004 |
