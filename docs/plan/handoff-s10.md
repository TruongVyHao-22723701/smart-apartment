# Handoff — S10 EMG (sự cố khẩn)

**Nhánh:** `claude/s10-incidents` · **Plan:** `implementation-plan-v0.1.md` §6 S10, T08-S10-1…2 · **FR:** FR-EMG-01…05, SC-111. Review opus: `docs/reviews/review-s10-incidents-opus.md`.

## Đã làm (trong cây làm việc này, đã commit WIP)
- Migration `20261106140000_emg_incident.sql` (incident, incident_responder, incident_log chỉ-thêm; FK `ticket.incident_id`; khóa cấu hình `incident.external_clearance_types`, `emergency.contact_phone`).
- `apps/api/src/modules/tkt/`: `emg.dto.ts`, `incident.service.ts`, `incident.controller.ts`; `ticket.service.ts` (`create` nhận `opts` cho `POST /incident-reports`); `tkt.module.ts`, `tkt.files.ts`; `files/file-rules.ts` (+purpose `incident_evidence`).
- Web: `features/tkt/IncidentPage.tsx` (+test), route `/incidents`, menu + số trực + báo khẩn cho cư dân ở `RoleShell`.
- Test API `apps/api/test/tkt/incidents.test.ts` (22 xanh); web 108 xanh; typecheck/lint/format/deps/build xanh.
- Đã sửa theo review opus: RV-01 (close/duyệt hạ mức gửi `clearance_file_id`, lệch ⇒ 409 `CLEARANCE_MISMATCH`; chỉ BQL thay bằng chứng đã có), RV-02 (`POST /incidents/{id}/reopen`), RV-03 (lý do đề nghị vào nhật ký), RV-04 (`resident_notice` thay `notify_residents`), RV-05 (hợp nhất loại mặc định + cấu hình), RV-06 (người đề nghị ≠ người duyệt, 409 `SAME_PERSON`), RV-07 (BQT không thấy `opened_by`).

## Còn lại (theo thứ tự)
1. Test mới: `CLEARANCE_MISMATCH` (đổi bằng chứng rồi đóng), thay bằng chứng bởi người không phải BQL ⇒ 409, `reopen` rồi chỉ định lại/đóng, `SAME_PERSON`, `resident_notice` bắt buộc cho thông báo.
2. Web: nút "Đóng hồ sơ" và duyệt hạ mức gửi `clearance_file_id: i.clearance_file_id`; nút "Mở lại xử lý" (lý do) cho BQL khi `recovered`; ô `resident_notice` (không còn gửi step_text); tải bằng chứng PDF (`uploadPhoto` purpose `incident_evidence`) + cờ `external_clearance`.
3. `npm run openapi && npm run api:client` (sau khi sửa DTO), rồi `db:reset`, `typecheck lint format:check build test test:authz deps:check` và `scripts/check.ps1`. Lưu ý: `npm test` lần chạy trước có lỗi ở mtr/auth/cfg/seed vì DB chưa `db:reset` (seed) — chạy `db:reset` rồi chạy lại; xác nhận lỗi còn lại không do S10.
4. Rebase `main`, đổi tên migration sau bản mới nhất, regenerate `db:types`, `openapi`, `api:client`.
5. Cập nhật Low còn lại của review nếu rẻ (RV-08…RV-12) hoặc ghi vào PR; trả lời Q1 (đã chọn requester ≠ approver) và Q2 (cho phép) trong file review.
6. STATE.md + một dòng đầu `state-history.md`; PR theo template (Tried and dropped, Constraint delta: thêm purpose file `incident_evidence`, 2 khóa cấu hình, không gói mới); `session-retro`; báo coordinator (không tự merge).

## Quyết định tạm (PROPOSAL)
Nhập bù chỉ thủ công (không hàng đợi ngoại tuyến); "BQL vắng" ghi bằng lý do bắt buộc (D-061 còn mở); nhật ký cho phép nhập bù sau khi đóng; số trực lưu `config_value` khóa `emergency.contact_phone` cấp tòa.
