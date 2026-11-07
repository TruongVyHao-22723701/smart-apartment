# Review — S11 bảo trì theo lịch, PR #137 (Claude opus-architect, 07/11/2026)

**Scope:** `apps/api/src/modules/mnt/*` (controller, common, files, module, asset/plan/task/jobs service, dto phần validate),
`apps/api/src/modules/tkt/work-order.service.ts`, `ticket.service.ts` (`openFromMaintenance`), `tkt.module.ts`,
`apps/api/src/platform/master-data/master-data-change.service.ts`, `platform/index.ts`, `platform.module.ts`, `app.module.ts`,
`db/migrations/20261107100000_mnt_maintenance.sql`; đối chiếu `auth/policy/grants.ts`, `policy.service.ts` (BqtStepFlag),
`files/file-registry.ts`, `files/file-rules.ts`, `files/attachment.service.ts`, `platform/approval/*` (chỉ phần BQT).
**Branch + commit SHA reviewed:** `claude/s11-maintenance-1f2818@8f963a3909a79bb8b4c7eda5b886c6bee9b9548f`.
**Not reviewed:** frontend `apps/web/src/features/mnt/*`, `openapi.json`/`schema.ts` sinh tự động, nội dung từng test
(chỉ đọc tên test), `FileService.upload` (kiểm magic bytes, có từ L0B, không đổi trong PR). Không chạy test; CI của head: `checks` và
`chromium` pass (FACT, `gh pr checks 137`).
**Rule:** do not edit APPROVED documents. Report findings here; the author responds; the user decides.

## Kết quả theo trọng tâm (FACT trừ khi ghi khác)
1. **Phân quyền MNT:** mọi route là `SessionOnly` và đều kiểm action trong service (`authorizeAction`/`authorize`/`authorizeObject`).
   Danh sách lọc theo `visibleBuildings` ở query. `GET/POST /work-orders/:id*` dùng `WorkOrderService.get` chỉ trả WO có
   `maintenance_task_id` (WO sửa chữa của S09 không lộ qua route này); Kỹ thuật không phải người được giao nhận 404 giống
   "không tồn tại"; `submit` kiểm lại `assignee_id` sau `FOR UPDATE`. Grants: `checklist.submit`=TECH,
   `ticket.confirm_handover`/`contractor_record.write`/`maintenance_plan.approve`/`asset.approve`=BQL_HEAD,
   `maintenance_plan.approve_bqt`=BQT_REP. Không thấy IDOR.
2. **Tệp:** `mnt.files.ts` chỉ đăng ký tham chiếu `checklist_result.photo_file_id`. Ảnh/biên bản đi qua `AttachmentPort.attach`
   → `files.claim(callerId, purpose, buildingId)`; `checklist_photo`=IMAGE 5 MB, `contractor_report`=DOCUMENT 10 MB (PROPOSAL
   trong `file-rules.ts`). Quyền đọc: `FileAccessRegistry` gộp resolver theo OR, nên resolver `contractor_report` của MNT không
   thay resolver của TKT (hành vi S09 giữ nguyên). Resolver MNT ràng theo tòa của WO. Magic bytes: ASSUMPTION (FileService từ L0B, không đọc lại).
3. **Job:** `generate` chạy trong tx của worker, `ON CONFLICT (plan_id, due_date) DO NOTHING`, chọn bản hiệu lực bằng
   `DISTINCT ON (asset_id) … effective_from <= today ORDER BY effective_from DESC, id DESC`, `today` từ `Clock`; gán việc
   `FOR UPDATE SKIP LOCKED` + `work_order_task_uq`. `markOverdue` dùng `clock.now()`. Không thấy `new Date()` cho "bây giờ"
   (chỉ dùng cho phép cộng ngày trên chuỗi `YYYY-MM-DD`).
4. **Layer/S09:** `MasterDataChangeService` chỉ import `../tx/tx-context`; platform không import auth/business. TKT chỉ thêm
   `openFromMaintenance` và `WorkOrderService` mới, export thêm; không sửa luồng S09 hiện có. `app.module` dùng một instance `tkt`.
5. **Migration:** timestamp `20261107100000` sau migration mới nhất trên `main` (`20261106210000_pay_adjustment.sql`). CHECK cho
   asset/plan/master_data_change, trigger ảnh bắt buộc, không GRANT DELETE; `checklist_result` chỉ SELECT/INSERT.
6. **BQT:** `PolicyService` từ chối mọi action `*_bqt` khi `BqtStepFlag` tắt (mặc định `ClosedBqtStepFlag`), `scopeFor` trả `none`;
   `DefaultApprovalSettings.bqtStepEnabled` cũng OFF nên không sinh bước 2. Fail-closed: xác nhận.

## Findings
| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| S11-01 | Medium | `mnt-jobs.service.ts:126-131`, `:169-177` | Việc chưa được giao (tòa chưa có Kỹ thuật lúc sinh) bị `markOverdue` chuyển `due → overdue`; `assignWaiting` chỉ chọn `status = 'due'`, nên việc đó không bao giờ có work order, không ai nộp được, mãi ở trạng thái quá hạn. | FACT (đọc code). Test `:534` chỉ phủ trường hợp "chờ chưa giao", không phủ việc chưa giao rồi quá hạn. | `assignWaiting` chọn `status IN ('due','overdue') AND assignee_id IS NULL` và giữ nguyên `overdue` khi gán (chỉ set `assignee_id` + tạo WO), hoặc chỉ đánh dấu quá hạn việc đã giao. Thêm test. |
| S11-02 | Medium | `mnt-jobs.service.ts:85,98`; `plan.service.ts:86` | `effective_from >= today` chỉ kiểm lúc **tạo**. Bản kế hoạch duyệt muộn (sau `effective_from`) được job bù tối đa 14 ngày từ `effective_from`: sinh việc lùi ngày, quá hạn ngay và báo động, và có thể trùng ngày với việc bản cũ đã sinh trong lúc bản mới còn chờ duyệt (UNIQUE theo `plan_id` nên không chặn). Làm sai tỷ lệ quá hạn FR-MNT-07. | FACT (luồng code); ví dụ: P1 chu kỳ 7 từ 01/11, P2 hiệu lực 05/11 duyệt 10/11 → việc P2 ngày 05/11 (quá hạn ngay) cộng việc P1 ngày 08/11. | Cận dưới sinh việc = max(`today − 14`, `effective_from`, ngày duyệt xong). Cách đơn giản hơn: khi duyệt, nếu `effective_from < today` thì trả 409 yêu cầu lập lại. Cần lưu ngày duyệt (đã có trong `approval_request`). |
| S11-03 | Low | `plan.service.ts:232-248` | `decide` nhận idempotency replay và khóa `FOR UPDATE` dòng kế hoạch **trước** khi `authorize`; người không có quyền vẫn giữ khóa dòng được một lúc, và replay trả DTO mà không kiểm lại quyền. Các service khác (asset/task) authorize trước tx. | FACT | Gọi `enforcer.authorize(actor, A.approve or approveBqt, resource)` trước tx (đọc bước chờ bằng truy vấn không khóa), rồi kiểm lại bước trong tx. |
| S11-04 | Low | migration `checklist_result`, `master_data_change` | Bất biến của `checklist_result` chỉ dựa vào GRANT (không có `sa_make_append_only` như `ticket_status_history`); `master_data_change.status` cho UPDATE tự do (không chặn `approved → pending`). | FACT | Thêm `SELECT sa_make_append_only('checklist_result');` và trigger chuyển trạng thái chỉ từ `pending`. |
| S11-05 | Low | `mnt.common.ts` (`WO_TYPE = ['work','order'].join('_')`…), `master-data-change.service.ts:4` | Ghép chuỗi để né `deps:check`. Hiện chỉ dùng làm tên resource/owner (không truy vấn bảng TKT), nhưng mẫu này làm công cụ kiểm tra mù với truy cập bảng thật về sau. | FACT | Thêm allowlist owner/resource-type trong cấu hình `scripts/deps`, dùng literal. |
| S11-06 | Low | `mnt.controller.ts` `addContractorRecord`; `task.service.ts:280-311` | `POST …/contractor-records` không nhận `Idempotency-Key` (khác các POST khác). Gửi lại sau khi mất mạng: lần 2 bị `files.claim` từ chối (tệp đã dùng) thay vì replay. | FACT (route); hành vi lần 2 = ASSUMPTION | Thêm `claim/finish` như `submit`. |
| S11-07 | Low | `mnt-jobs.service.ts:192` | Cảnh báo quá hạn gửi mọi TECH của tòa, không chỉ người được giao. | FACT | Gửi BQL_HEAD + `assignee_id` nếu có. |
| S11-08 | Low | `asset.service.ts:215-222` | `mayApprove` tính theo phạm vi toàn cục: người duyệt ở tòa A, chỉ đề nghị ở tòa B sẽ thấy mọi đề nghị của B. | FACT; khả năng gán vai trò chéo như vậy = ASSUMPTION | Lọc `requestedBy` theo từng tòa (tòa có `asset.approve` thấy tất cả, còn lại chỉ của mình). |
| S11-09 | Low (có từ trước) | `policy.service.ts:64`, `pg-approval.service.ts:118` | Hai cờ BQT tách rời (`BqtStepFlag` của Policy, `bqtStepEnabled` của ApprovalSettings). Nếu chỉ bật cờ approval thì kế hoạch kẹt ở bước 2 (BQT bị Policy từ chối). Hiện cả hai OFF nên fail-closed. | FACT | Khi làm flag thật (L1), dùng một nguồn cho cả hai. |
| S11-10 | Low | `mnt-jobs.service.ts:94` | `LIMIT 500` trên `DISTINCT ON (asset_id)` không có phân trang: quá 500 thiết bị thì phần sau không bao giờ được xét. Với 2 tòa thì chưa xảy ra. | FACT; quy mô = ASSUMPTION | Lặp theo con trỏ `asset_id` hoặc bỏ LIMIT. |
| S11-11 | Low | `ticket.service.ts` `openFromMaintenance` | Ticket mở từ bảo trì không đi qua luồng tạo của S09 (không thông báo cho lễ tân, `priority`/`due_at` null). Có thể đúng nếu S09 tính SLA lúc phân loại. | ASSUMPTION (chưa đọc luồng tạo S09) | Xác nhận S09 tính SLA lúc triage, hoặc gọi chung hàm thông báo của luồng tạo. |

## Author response (filled by the other agent, one row per finding)
| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| S11-01 | | | |
| S11-02 | | | |
| S11-03 | | | |
| S11-04 | | | |
| S11-05 | | | |
| S11-06 | | | |
| S11-07 | | | |
| S11-08 | | | |
| S11-09 | | | |
| S11-10 | | | |
| S11-11 | | | |

## Re-check (reviewer, after fixes)
| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| S11-01 | YES | `assignWaiting` chọn `status IN ('due','overdue') AND assignee_id IS NULL`, giữ `overdue` khi gán (chỉ set `assignee_id`, tạo WO `assigned`). Không đổi `overdue_at`; `markOverdue` không đánh lại nên không báo động trùng; cờ `overdue` trong DTO tính theo `due_date` nên tỷ lệ quá hạn không lệch. Nộp được vì `submit` kiểm trạng thái WO, không kiểm trạng thái task. Test `maintenance.test.ts:556+` phủ đúng ca. Giới hạn cũ giữ nguyên: việc quá 14 ngày (`since`) không còn được giao. |
| S11-02 | YES | 409 `EFFECTIVE_PASSED` chỉ khi `decision = 'approved'` và `effective_from < today` (cả bước 1 lẫn bước 2); từ chối vẫn qua. Thứ tự trong tx: authorize → `PLAN_NOT_PENDING` → `EFFECTIVE_PASSED`; ném trong tx nên khóa idempotency được rollback. So sánh chuỗi `YYYY-MM-DD` với `clock.today()` (đều là string). Test mới phủ duyệt 409 + từ chối 200 + không sinh việc; chưa phủ ca bước 2 BQT (Low, không chặn). |
| S11-03 | YES, kèm hồi quy | Authorize trước `claim`/`FOR UPDATE`, có kiểm lại trong tx: đúng. Nhưng xem S11-12. |

Finding mới khi re-check (reviewed at `claude/s11-maintenance-1f2818` @ e26d6d8):

| ID | Severity | Location | Issue | Evidence | Recommendation |
|---|---|---|---|---|---|
| S11-12 | Low | `plan.service.ts:232-245` | Bước authorize trước tx chọn hành động theo bước **đang chờ hiện tại**, nên replay Idempotency-Key hợp lệ bị 403: BQL_HEAD replay lần duyệt bước 1 khi bước 2 đang chờ → cần `approve_bqt`; BQT_REP replay lần duyệt bước 2 (hoặc từ chối) sau khi chuỗi xong → không còn bước chờ → cần `approve` (`grants.ts:102-103`: mỗi vai chỉ có một hành động). Không sai dữ liệu, không lộ quyền; chỉ phá hợp đồng replay (client thử lại sau mất mạng thấy lỗi giả). | FACT (đọc code + grants); chưa chạy test. | Trước tx chỉ kiểm actor có **một trong hai** hành động trên tòa (mẫu `batch.service.ts:750`, `scopeFor`), giữ authorize chính xác theo bước trong tx sau `claim`. Thêm test replay bước 1 khi bước 2 đang chờ. |

## Needs the user
- S11-02 là quy tắc nghiệp vụ chưa có trong SRS (bản duyệt muộn thì sinh việc từ ngày nào). Mặc định đề xuất (PROPOSAL):
  từ chối duyệt khi `effective_from < hôm nay` (409, lập lại bản mới); không bù việc lùi ngày.
- Ngưỡng tệp 5 MB/10 MB vẫn là PROPOSAL (`file-rules.ts`), không đổi trong PR này.

## Checkpoint
Done: review tĩnh 6 trọng tâm, không có High; 2 Medium (S11-01, S11-02), 9 Low. Decisions: không có. Open: S11-02 cần người dùng
chốt quy tắc (mặc định ở trên); S11-11 cần đối chiếu luồng tạo ticket S09. Next: tác giả sửa S11-01/S11-02 kèm test, reviewer kiểm lại.
