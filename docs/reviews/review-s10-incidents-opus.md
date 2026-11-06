# Review — S10 sự cố khẩn EMG (Claude opus-architect, 06/11/2026)

**Scope:** `db/migrations/20261106170000_emg_incident.sql`; `apps/api/src/modules/tkt/incident.service.ts`,
`incident.controller.ts`, `emg.dto.ts`; diff của `ticket.service.ts` (create opts), `tkt.module.ts` (quyền đọc tệp
bằng chứng), `tkt.files.ts`, `apps/api/src/files/file-rules.ts`; danh sách ca kiểm thử `apps/api/test/tkt/incidents.test.ts`.
Đối chiếu: SRS FR-EMG-01…05, D-061, D-066, D-077, `grants.ts` (dòng 87–98), `FileService.claim`, `StaffDirectoryPort`,
`PgConfigReader.find`.
**Branch + commit SHA reviewed:** `claude/stoic-hodgkin-3c8ce2@6dc9338` + thay đổi CHƯA commit trong worktree (06/11/2026).
**Not reviewed:** web (`IncidentPage.tsx`, `RoleShell.tsx`, `App.tsx`, `upload.ts`), `openapi.json`/`schema.ts` sinh tự động.
Kiểm thử KHÔNG được người review chạy lại (dựa trên báo cáo 22 pass của tác giả).
**Rule:** do not edit APPROVED documents. Report findings here; the author responds; the user decides.

## Kết luận theo 8 điểm kiểm
1. Người mở (không BQL): FACT — chỉ giao trong tòa (`userIdsWithRole(STAFF_ROLES, inc.building_id)`), bắt buộc lý do,
   phải đúng `opened_by`, audit có lý do; close/downgrade_decide/designate chỉ BQL_HEAD trong `grants.ts`. Đạt.
   Điều kiện "BQL vắng" không được kiểm (RV-09).
2. Xác nhận: kiểm `recovery_confirmer_id` cả ngoài và trong tx có `FOR UPDATE`; DB check `recovery_confirmed_by =
   recovery_confirmer_id`; closer ≠ confirmer; đóng chỉ từ `recovered`. Đạt, nhưng có ngõ cụt (RV-02).
3. Bằng chứng ngoài: chặn cả close và downgrade (service + CHECK ở DB). Có thể bị thay/giả bởi người xử lý cấp thấp (RV-01, Medium).
4. IDOR/phạm vi: mọi kiểm đối tượng dùng `building_id` đã lưu; tệp phải do chính người gọi tải lên, đúng purpose/tòa,
   chưa được tham chiếu (`FileService.claim`); link chặn ticket tòa khác (404). BQT bị che phần lớn trường (RV-07).
5. Khóa/idempotency: mọi thao tác ghi khóa dòng `incident` sau `claim`; hash gồm `id` nên dùng lại khóa cho sự cố khác bị
   từ chối; thứ tự khóa incident → ticket không tạo chu trình với TicketService. Không thấy lỗi.
6. Văn bản tự do: `step_text` không vào audit (chỉ id/cờ). Lý do phân công vào cột `reason` của audit — đúng quy ước các
   module khác. Nhưng `step_text` bị phát nguyên văn cho cư dân (RV-04).
7. DB: `incident_responder`, `incident_log` append-only (trigger + chỉ SELECT/INSERT); UPDATE theo cột, không có quyền đổi
   `incident_type`, `building_id`, `requires_external_clearance`, `opened_by`, `lead_user_id`. Thiếu chặn ở DB cho trạng
   thái cuối và closer ≠ confirmer (RV-10).
8. Khác: lý do đề nghị hạ mức bị mất khi từ chối (RV-03); danh sách loại cần xác nhận ngoài có thể bị cấu hình gỡ "fire" (RV-05).

## Findings
| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| RV-01 | Medium | `incident.service.ts:263-265, 300-302, 515, 668` | Bất kỳ người được phân công (kể cả BV) gửi `external_clearance=true` kèm một tệp do mình tải lên là đặt/ghi đè `clearance_file_id`, ở mọi trạng thái mở kể cả `recovered`/`pending_downgrade`. `close`/`decideDowngrade` chỉ kiểm "có tệp", không gắn với tệp mà BQL đã xem → (a) tệp bất kỳ thỏa cổng chặn; (b) tệp hợp lệ có thể bị thay ngay trước khi BQL bấm đóng (TOCTOU). Không phải High vì người quyết định cuối luôn là BQL_HEAD, tệp phải do chính người gọi tải lên, và mỗi lần đặt đều có dòng log append-only + audit `clearance: true`. | FACT (code). D-061 đòi "bằng chứng hợp lệ"; BR-717 hệ thống không tự kết luận | (1) `POST /close` và `POST /downgrade` (approve) nhận `clearance_file_id` mà BQL đã xem; nếu `requires_external_clearance` thì phải bằng `inc.clearance_file_id` hiện tại, khác thì 409 `CLEARANCE_CHANGED`. (2) Khi đã có `clearance_file_id`, chỉ BQL (`incident.log`) được thay; người xử lý chỉ thêm bằng chứng thường. (3) Detail trả thêm `clearance_set_by`/`clearance_set_at` (lấy từ dòng log) để UI hiển thị ai gắn. Thêm test cho cả hai. |
| RV-02 | Medium | `incident.service.ts:417, 458, 508-514` | Ngõ cụt trạng thái: khi đã `recovered` thì không đổi được người xác nhận (designate chỉ open/in_progress/pending_downgrade) và không có đường quay lại xử lý. Nếu BQL tự chỉ định mình rồi xác nhận, chỉ một BQL_HEAD khác mới đóng được; tòa chỉ có một Trưởng/phó trong phạm vi thì sự cố kẹt vĩnh viễn. BQL cũng không thể bác một xác nhận phục hồi sai. | FACT (code; test dòng 502-509 chỉ qua được vì fixture có 2 BQL) | Thêm `POST /incidents/{id}/reopen` (BQL_HEAD, lý do bắt buộc, `recovered → in_progress`, xóa `recovery_confirmed_*`, ghi log + audit) — cần GRANT đã có. Tối thiểu: ở `designateConfirmer` từ chối `user_id === actor.userId` khi `userIdsWithRole(['BQL_HEAD'], building)` chỉ có một người. |
| RV-03 | Medium | `incident.service.ts:614-627, 708-712` | Lý do đề nghị hạ mức chỉ nằm ở cột `downgrade_reason`; khi BQL từ chối thì cột bị đặt NULL, dòng log của đề nghị không chứa lý do, audit cũng không → mất lý do của người đề nghị. FR-EMG-05 đòi "có lý do; giữ hồ sơ gốc, liên kết và lịch sử". | FACT | Ghi lý do vào dòng log append-only của đề nghị (`Đề nghị hạ mức thành ticket: ${input.reason}`); thêm `reason` vào audit `incident.downgrade_request` và `incident.downgrade` (cột `reason`, như quy ước `fee`, `mtr`). |
| RV-04 | Medium | `incident.service.ts:320-327`; `emg.dto.ts:90,118-125` | `notify_residents` phát nguyên văn `step_text` (chính DTO ghi "có thể chứa PII") tới mọi cư dân của tòa. Nhật ký nội bộ (tên nạn nhân, căn hộ…) và thông báo công khai dùng chung một trường → dễ lộ dữ liệu cá nhân ngoài ý muốn. | FACT (code); ASSUMPTION về nội dung thực tế | Tách trường `resident_notice` (bắt buộc khi `notify_residents=true`, giới hạn độ dài), không dùng lại `step_text`; log ghi "Đã gửi thông báo cư dân" + id thông báo. |
| RV-05 | Medium | `incident.service.ts:71, 785-792`; migration dòng 96 | Giá trị cấu hình `incident.external_clearance_types` THAY THẾ danh sách mặc định: một thay đổi cấu hình (kể cả chuỗi rỗng) có thể bỏ `fire`/`rescue`/`serious_hazard`, trái D-061 vốn nêu đích danh PCCC, cứu nạn, nguy cơ nghiêm trọng. Ngoài ra khóa khai báo `scope_level='project'` nhưng `find` vẫn ưu tiên giá trị cấp tòa nếu có. | FACT (code); D-061 | Lấy hợp `FALLBACK_CLEARANCE_TYPES ∪ cấu hình` (cấu hình chỉ mở rộng, không gỡ); gọi `find(..., null)` cho khóa cấp dự án. |
| RV-06 | Low (ASK) | `incident.service.ts:659-668` | BQL_HEAD có thể tự đề nghị rồi tự duyệt hạ mức của chính mình. FR-EMG-05 không cấm rõ; D-077 §6 có mặc định "người lập không tự duyệt" và slice đã áp closer ≠ confirmer. | FACT (code); ASSUMPTION về phạm vi D-077 | Xem "Needs the user" Q1. |
| RV-07 | Low | `incident.service.ts:898-906` | Bản tổng hợp cho BQT vẫn trả `opened_by`, `ticket_id`, `recovery_confirmed_at`, trong khi chú thích nói "no names" và đã che `lead_user_id`. Không lộ tên nhưng lộ id nhân viên, không nhất quán. | FACT | Che `opened_by` (null) khi `summaryOnly`; thêm assert vào test BQT. |
| RV-08 | Low | `incident.service.ts:541-566` | Bất kỳ người được phân công (BV, KT) liên kết được mọi ticket cùng tòa và làm thay đổi `ticket.incident_id` mà không cần quyền đọc/sửa ticket; không có thao tác gỡ liên kết (gắn nhầm là vĩnh viễn trừ khi sửa DB). | FACT; SRS không nói ai liên kết | Giới hạn link cho BQL + HC (hoặc người có `ticket.read` của tòa), hoặc thêm unlink cho BQL có lý do. Mặc định đề xuất: giữ như hiện tại, thêm unlink BQL. |
| RV-09 | Low | `incident.service.ts:357-363` | Điều kiện "BQL vắng" (D-061, D-066) không được kiểm: người mở giao người lúc nào cũng được, miễn có lý do. D-061 ghi chi tiết này là OPEN. | FACT; D-061 "chi tiết OPEN" | Ghi ASSUMPTION vào brief/handoff: "vắng" = quyết định của người mở, kiểm soát bằng lý do + audit. Không cần đổi code. |
| RV-10 | Low | migration dòng 29-36, 90-92 | DB không chặn: (a) `closed_by = recovery_confirmed_by`; (b) rời trạng thái cuối (`closed`/`downgraded` → khác) nếu code sau này lỗi. | FACT | Thêm `AND closed_by <> recovery_confirmed_by` vào `incident_closed_check`; trigger `BEFORE UPDATE` từ chối khi `OLD.status IN ('closed','downgraded')` và `NEW.status <> OLD.status`. |
| RV-11 | Low | `incident.service.ts:272-277`; `emg.dto.ts:104-110` | Nhập bù được chấp nhận cả khi sự cố đã `closed`/`downgraded`, không giới hạn thời gian và `occurred_at` không có cận dưới. Có thể là chủ ý (FR-EMG-03 "nhập sau sự cố"). | FACT; ASSUMPTION về ý định | Giữ, nhưng ghi ASSUMPTION; cân nhắc cửa sổ nhập bù sau đóng (PROPOSAL, cần khóa cấu hình nếu áp). |
| RV-12 | Low | `incident.service.ts:165` vs `:391` | `open` ghi lý do vào `after.reason` (JSON), `assign` ghi vào cột `reason`: không nhất quán khi tra audit. | FACT | Dùng cột `reason` ở cả hai. |
| RV-13 | Low | `incident.service.ts:423-424` | BQL có thể chỉ định chính người mở/người phụ trách làm người xác nhận phục hồi. D-066 cấm người mở *tự* xác nhận khi BQL vắng; ở đây là BQL chỉ định rõ nên có thể chấp nhận. | FACT; diễn giải D-066 là ASSUMPTION | Xem "Needs the user" Q2. |
| RV-14 | Medium | `incident.service.ts:723-728` (re-check, sau sửa RV-06) | Kiểm `SAME_PERSON` đặt trước nhánh `approve`/`reject` nên chặn cả việc người đề nghị tự rút (reject) đề nghị của mình. `pending_downgrade` chỉ có một lối ra là `decideDowngrade` (không xác nhận phục hồi, không đóng, không mở lại được) ⇒ nếu BQL_HEAD duy nhất trong phạm vi tòa tự đề nghị hạ mức thì sự cố kẹt vĩnh viễn — cùng loại ngõ cụt với RV-02. Web cũng vô hiệu hóa cả hai nút cho người đề nghị. | FACT (code); việc tòa luôn có Trưởng + phó là ASSUMPTION (test chỉ qua vì fixture có 2 BQL) | Chỉ áp `SAME_PERSON` khi `decision === 'approve'`; cho người đề nghị `reject` (= rút đề nghị, lý do bắt buộc, có log + audit). Web chỉ vô hiệu nút "Duyệt". Thêm test: BQL tự đề nghị rồi tự từ chối ⇒ 200, `in_progress`. |
| RV-15 | Low | `incident.service.ts:71`; migration dòng 3-4; `incident.controller.ts:161` | Chú thích lỗi thời sau sửa: `FALLBACK_CLEARANCE_TYPES` vẫn ghi "the key overrides it" (nay là hợp); đầu migration nhắc cột `downgrade_decided_at` không tồn tại; `reopen` dùng lại `DowngradeRequestDto` nên OpenAPI mô tả body mở lại bằng tên DTO hạ mức. | FACT | Sửa chú thích; tách `ReopenIncidentDto` (cùng ràng buộc `reason`) rồi chạy lại `openapi`/`api:client`. Không chặn merge. |

## Author response (filled by the other agent, one row per finding)
| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| RV-01 | ACCEPT | Kiểm bằng mã + test `RV-01` (incidents.test.ts): đóng/duyệt hạ mức phải gửi `clearance_file_id` đúng bằng chứng hiện tại, lệch ⇒ 409 `CLEARANCE_MISMATCH`; người không phải BQL thay bằng chứng đã có ⇒ 409. | Sửa trong `requireClearance` + `log`; chi tiết trả `clearance_set_by/at` (từ nhật ký); web gửi `clearance_file_id` và hiển thị người gắn. |
| RV-02 | ACCEPT | Test `RV-02`: `recovered` → `reopen` (BQL, lý do ≥3 ký tự, audit có lý do) → chỉ định lại → xác nhận → đóng. | `POST /incidents/{id}/reopen`; web nút "Mở lại xử lý". |
| RV-03 | ACCEPT | Test `RV-06/RV-03`: lý do đề nghị còn trong nhật ký sau khi từ chối; audit `incident.downgrade_request`/`incident.downgrade` có cột `reason`. | Nhật ký ghi lý do đề nghị + lý do quyết định; audit thêm `reason`. |
| RV-04 | ACCEPT | Test `RV-04`: thông báo cư dân lấy từ `resident_notice`, `step_text` không xuất hiện trong `announcement` hay audit; cờ cũ `notify_residents` bị từ chối 400. | `resident_notice` (3–1000 ký tự, chỉ BQL); web ô riêng, ghi chú "không ghi dữ liệu cá nhân". |
| RV-05 | ACCEPT | Test `RV-05`: cấu hình thêm `flood` thì `flood` cần bằng chứng và `fire`/`rescue` vẫn cần. | Hợp `FALLBACK ∪ cấu hình`; đọc khóa cấp dự án (`find(..., null)`). |
| RV-06 | ACCEPT | Q1: chọn mặc định (người đề nghị ≠ người duyệt). Test: BQL tự đề nghị rồi tự duyệt ⇒ 409 `SAME_PERSON`, BQL khác xử lý được. Web vô hiệu hóa nút cho người đề nghị. Người dùng ĐỒNG Ý (coordinator báo 06/11/2026, ghi D-126). Re-check opus thấy kiểm chặn cả `reject` ⇒ RV-14. | Đã có trong `decideDowngrade`; chỉ áp khi `approve` sau RV-14. |
| RV-07 | ACCEPT | Test BQT assert `opened_by = null` trong danh sách. | `dto()` che `opened_by` khi `summaryOnly`. |
| RV-08 | DEFER | Mọi liên kết có log append-only + audit `incident.link`, người liên kết là người được giao trong cùng tòa; thêm unlink là endpoint mới ngoài phạm vi sửa lỗi. | Ghi vào PR là follow-up (unlink BQL có lý do). |
| RV-09 | ACCEPT | Không đổi mã. ASSUMPTION: "BQL vắng" = quyết định của người mở, kiểm soát bằng lý do bắt buộc + audit (D-061 còn OPEN). | Ghi trong handoff/PR. |
| RV-10 | ACCEPT | Test `RV-10`: UPDATE rời trạng thái cuối bị CSDL từ chối; `closed_by = recovery_confirmed_by` bị CHECK từ chối. | Migration: thêm `closed_by <> recovery_confirmed_by` vào CHECK và trigger `incident_final_state_guard` (migration chưa merge nên sửa tại chỗ). |
| RV-11 | ACCEPT | Giữ nguyên (FR-EMG-03 cho nhập bù sau sự cố). ASSUMPTION: không giới hạn cửa sổ; nếu cần, thêm khóa cấu hình sau. | Ghi trong PR. |
| RV-12 | ACCEPT | `open` nay ghi lý do vào cột `reason` của audit như `assign`. Test `FR-EMG-01` kiểm cột `reason` của audit `incident.open`. | Sửa `open`. |
| RV-13 | ACCEPT | Q2: giữ mặc định (cho phép BQL chỉ định người mở/phụ trách làm người xác nhận; có audit). Người dùng ĐỒNG Ý (coordinator báo 06/11/2026, ghi D-126). | Không đổi mã. |
| RV-14 | ACCEPT | Đúng: kiểm `SAME_PERSON` đặt trước nhánh quyết định. Test mới: BQL tự đề nghị rồi tự `reject` (rút) ⇒ 200 về `in_progress`; tự `approve` vẫn 409. | `decideDowngrade` chỉ áp khi `decision = approve`; web chỉ khóa nút "Duyệt hạ mức". |
| RV-15 | ACCEPT | Đã sửa chú thích `FALLBACK_CLEARANCE_TYPES` ("adds to"), chú thích đầu migration, thêm `ReopenIncidentDto` cho `reopen`. | Cần regenerate openapi + api client (đã làm). |

## Re-check (reviewer, after fixes)
| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| RV-01 | YES | `requireClearance(inc, seen)` (service:804-822) trả 409 `CLEARANCE_MISMATCH` khi id gửi lên ≠ `clearance_file_id` hiện tại, gọi ở `close` và nhánh approve của `decideDowngrade`; `log` chặn người không phải BQL thay bằng chứng đã có (dưới khóa `FOR UPDATE`, rollback cả attach/log). Detail trả `clearance_set_by/at` từ dòng log (che khi `summaryOnly`). Test RV-01 (2 ca) assert mã lỗi, `clearance_file_id` không đổi, đóng/duyệt được với id đúng. Web gửi `clearance_file_id` của bản đã tải và hiển thị người gắn. Còn lại (Low, chấp nhận): người xử lý vẫn gắn được bằng chứng lần đầu ở `recovered`. |
| RV-02 | YES | `POST /incidents/{id}/reopen` (`@RequireAction('incident.close')` + `authorize` theo tòa), chỉ từ `recovered`, khóa dòng, xóa `recovery_confirmed_by/at` (có trong GRANT UPDATE; CHECK confirmer cho phép NULL), log + audit cột `reason`. Test RV-02 đi trọn: 409 trước khi phục hồi, 403 với BV, 400 lý do ngắn, mở lại → chỉ định lại → đóng, 409 sau khi đóng. Đường ra cho tòa chỉ có một BQL: tự chỉ định → xác nhận → mở lại → chỉ định KT → đóng. Web có nút "Mở lại xử lý". |
| RV-03 | YES | Log đề nghị ghi `Đề nghị hạ mức: ${reason}`; log từ chối giữ lý do đề nghị gốc + lý do quyết định; audit `incident.downgrade_request` và `incident.downgrade` có cột `reason`. Test assert cả nhật ký và cặp (action, reason) trong audit. |
| RV-04 | YES | Trường `resident_notice` riêng (3–1000 ký tự, trim), chỉ BQL (403 trước tx); thân thông báo = `resident_notice`, không dùng `step_text`; audit `incident.log` chỉ id/cờ. Test assert body = notice, không chứa chuỗi PII của `step_text` trong `announcement` lẫn audit, cờ cũ `notify_residents` ⇒ 400. Nhỏ (không chặn): thông báo vẫn gửi được qua nhập bù khi sự cố đã đóng. |
| RV-05 | YES | `clearanceTypes` = `FALLBACK ∪ cấu hình`, đọc `find(..., null)` (`PgConfigReader.find` bỏ qua giá trị cấp tòa khi `buildingId` null — đã đọc mã). Test RV-05 assert `flood`, `fire`, `rescue` đều cần bằng chứng. Ghi chú: chú thích `FALLBACK_CLEARANCE_TYPES` (service:71) còn ghi "the key overrides it" — xem RV-15. |
| RV-06 | YES (Q1 đã được người dùng đồng ý, D-126) | `decideDowngrade` từ chối `downgrade_requested_by === actor` ⇒ 409 `SAME_PERSON`; test assert mã lỗi và BQL khác xử lý được; web vô hiệu hóa nút. Nhưng kiểm này chặn cả `reject` ⇒ ngõ cụt mới, xem RV-14. Sau RV-14 chỉ áp khi duyệt. |
| RV-07 | YES | `dto()` che `opened_by` khi `summaryOnly`; test BQT assert `opened_by` null. `ticket_id`, `recovery_confirmed_at` vẫn trả (id/thời điểm, không tên) — chấp nhận. |
| RV-10 | YES | CHECK có `closed_by <> recovery_confirmed_by`; trigger `incident_final_state_trg` (BEFORE UPDATE) chặn rời `closed`/`downgraded`. Trigger không cần GRANT cho `sa_app` (PostgreSQL chỉ kiểm EXECUTE lúc tạo trigger). Test RV-10 chạy UPDATE trực tiếp: rời `closed` bị từ chối (chỉ trigger chặn được ca này) và `closed_by = recovery_confirmed_by` bị CHECK từ chối — có ý nghĩa. |
| RV-12 | YES | `open` ghi lý do vào cột `reason` của audit (service:167); test FR-EMG-01 assert `audit_log.reason = 'Kỹ thuật trực ca'`. |
| RV-14 | YES | `decideDowngrade` chỉ trả `SAME_PERSON` khi `decision === 'approve'` (kiểm vẫn nằm sau `load(..., true)` nên không có tranh chấp mới); người đề nghị `reject` = rút, vẫn bắt buộc lý do, có log + audit `reason`. Test mới: BQL tự đề nghị rồi tự `reject` ⇒ 200 và `status = in_progress`; tự `approve` vẫn 409 `SAME_PERSON`. Web chỉ vô hiệu nút "Duyệt" cho người đề nghị, kèm ghi chú. Hết ngõ cụt ở `pending_downgrade`. |
| RV-15 | YES | Chú thích `FALLBACK_CLEARANCE_TYPES` đổi thành "adds to"; đầu migration bỏ cột không tồn tại, thêm trigger; `ReopenIncidentDto` riêng (cùng ràng buộc `reason` 3–2000) dùng ở controller + service; `openapi.json` và `apps/web/src/api/schema.ts` đã sinh lại (có `ReopenIncidentDto`). |

## Needs the user
- Q1 (RV-06, quy tắc nghiệp vụ chưa xác minh): BQL tự đề nghị rồi tự duyệt hạ mức có được không? **Mặc định:** cấm
  (`downgrade_requested_by ≠ người duyệt`), nhất quán với closer ≠ confirmer và D-077 §6; tòa có Trưởng + phó nên không kẹt.
- Q2 (RV-13): có cấm chỉ định người mở/người phụ trách làm người xác nhận phục hồi không? **Mặc định:** cho phép (BQL chỉ định
  rõ, có audit), không đổi code.
- RV-04 chạm quyền riêng tư: **mặc định** tách trường `resident_notice` (thay đổi hợp đồng API, không đổi SRS).

## Checkpoint
Done: review đọc mã S10 (không chạy test). Không có High. Medium: RV-01…RV-05 (nên sửa trước merge theo D-110).
Open: Q1, Q2. Next: tác giả trả lời bảng Author response, sửa RV-01…05, bổ sung test; opus re-check.

Re-check (opus, 06/11/2026, `claude/s10-incidents-2@e614229`, PR #123; đọc mã service/DTO/controller/migration/test/web,
KHÔNG chạy test): RV-01…RV-05, RV-06, RV-07, RV-10, RV-12 đã sửa đúng theo mã, mỗi sửa có assert có ý nghĩa.
Không thấy lỗi mới về khóa/thứ tự khóa (reopen chỉ khóa `incident`), rò `step_text`/`resident_notice` vào audit, GRANT
cho trigger, hay lộ `clearance_set_by` trong bản tổng hợp BQT. Phát hiện mới: **RV-14 (Medium)** — `SAME_PERSON` chặn cả
việc người đề nghị tự từ chối ⇒ ngõ cụt ở `pending_downgrade` khi tòa chỉ có một BQL_HEAD; RV-15 (Low, chú thích/DTO).
**Còn mở: 0 High, 1 Medium (RV-14)** ⇒ chưa đủ điều kiện merge theo D-110 cho đến khi sửa RV-14 (sửa nhỏ: chỉ áp khi approve
+ 1 test). Q1/Q2 vẫn chờ người dùng. Next: tác giả sửa RV-14 (và RV-15 nếu tiện), chạy test, re-check ngắn.

Sau re-check (tác giả, 06/11/2026): RV-14 đã sửa (chỉ chặn tự *duyệt*; tự rút `reject` được) + test; RV-15 đã sửa. Q1/Q2: người dùng
đồng ý (D-126). Cần opus xem lại RV-14 (sửa nhỏ, 1 nhánh `if`) trước merge theo D-110.

Re-check 2 (opus, 06/11/2026, `claude/s10-incidents-2@8334051`; đọc diff so với `e614229`, KHÔNG chạy test): RV-14 và
RV-15 đã sửa đúng theo mã, test rút đề nghị có assert trạng thái. **Còn mở: 0 High, 0 Medium.** Low còn lại: RV-08 (DEFER,
follow-up unlink), RV-09/RV-11/RV-13 (giữ, ghi ASSUMPTION). Q1/Q2 đã được người dùng xác nhận (D-126). Đủ điều kiện review
cho merge theo D-110 khi CI xanh trên head.
