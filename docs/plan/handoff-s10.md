# Handoff — S10 EMG (sự cố khẩn)

**Nhánh:** `claude/s10-incidents-2` (từ WIP `cea13ed`) · **Plan:** `implementation-plan-v0.1.md` §6 S10, T08-S10-1…2 · **FR:** FR-EMG-01…05, SC-111. Review opus: `docs/reviews/review-s10-incidents-opus.md` (Author response đã điền).

## Trạng thái: xong, chờ coordinator merge (PR theo template)
- Migration `20261106170000_emg_incident.sql` (chưa merge nên đã sửa tại chỗ: CHECK `closed_by <> recovery_confirmed_by` + trigger trạng thái cuối).
- API `apps/api/src/modules/tkt/{emg.dto,incident.service,incident.controller}.ts`; test `apps/api/test/tkt/incidents.test.ts` (29 xanh); web `features/tkt/IncidentPage.tsx` (+test 7 xanh).
- Đã sửa RV-01…07, 10, 12; RV-09/11/13 giữ nguyên + ASSUMPTION; RV-08 (gỡ liên kết ticket) hoãn.

## Câu hỏi mở (mặc định đảo được)
Q1 người đề nghị hạ mức không tự duyệt (409 `SAME_PERSON`); Q2 BQL được chỉ định người mở sự cố làm người xác nhận phục hồi.

## Quyết định tạm (PROPOSAL)
Nhập bù chỉ thủ công (không hàng đợi ngoại tuyến); "BQL vắng" ghi bằng lý do bắt buộc (D-061 còn mở); nhật ký cho phép nhập bù sau khi đóng; số trực lưu `config_value` khóa `emergency.contact_phone` cấp tòa; danh sách loại cần xác nhận ngoài = mặc định (fire, rescue, serious_hazard) ∪ khóa `incident.external_clearance_types` (cấp dự án).
