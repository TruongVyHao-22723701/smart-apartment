# Handoff — điều phối viên (coordinator), 02/12/2026 (lần 17)

Đọc: `docs/plan/STATE.md`, `docs/plan/final-sprint-01-12.md` (D-137), `AGENTS.md` § Working together (D-138).
Trả lời tiếng Việt, ngắn. Không detach session con. Coordinator chỉ điều phối và merge; việc sửa chia cho session con.
Bàn giao khi ngữ cảnh ≥ 200k. Việc ASK ngoài phương án đã ghi thì hỏi người dùng. Tối đa 3 session Claude mở cùng lúc (D-129).

## Trạng thái
Đã merge #208, #211, #213–#215, #217–#229 và PR tài liệu gộp (D-161…D-164). Hạn: đóng băng mã tối 03/12; bảo vệ ≈ 05/12.
Không PR mở, không session con đang chạy. Việc còn lại duy nhất của coordinator: `ci` + `e2e` xanh trên `main` trước đóng băng
(`gh run list --branch main --limit 6`).

## Đã chốt 02/12 (D-149…D-164)
RV-07(a), RV-03, QA-01/QA-07, ô QR của BQL, dọn log QR + ảnh đồng hồ 12 tháng (D-153, D-162, D-164), `ocr_attempt`, UI-07, QR việc quá hạn,
§6 câu 2/3/5/7, deploy theo digest (nhận rủi ro), DR-10…18, CR-L (CR-009), DM-09/SEC-09 giữ mã (D-161), `guest_label` chưa dọn (D-163).

## Câu cần hỏi người dùng
- DR-09 (gói QR thanh toán, SePay hoãn) và DR-16 (kho/chi phí backup).
- `rc-docs-inventory-v0.1.md` §6 câu 1: mẫu quyển, hạn nộp.

## Chờ người dùng
VPS/domain/Cloudflare/secret; điện thoại thật (PoC-6); buổi thử SUS; `docs/plan/demo-checklist.md` §0 (firewall, Wi-Fi, ổ C); DR-09, DR-16.

## Follow-up Thấp (không bắt buộc)
- Chữ chưa đồng bộ: api-contract §10.1 + brief L0A-8 (422, CR-C), security-design §9 + H-04 (D-136), số cặp §14.1, data-model §6A (DN-1).
- DEMO-07 (`e2e/res.spec.ts`) đỏ một lần, chưa rõ gốc; workflow `e2e` không tải `error-context.md`. QA-10 theo dõi.
- FR-AI-10 ngừng sớm bản đã duyệt; API tài liệu FAQ thiếu từ chối/ngừng hiệu lực (#216).
- `AccessPassPage`, `MoveRequests`, `VehiclePage` còn hiện «Căn {id}».

## Cách merge
Chờ `checks` xanh đúng head; PR sửa `e2e/` thì cần e2e xanh trên nhánh. PR đụng auth/Policy hoặc tiền cần opus review.
`gh pr merge <n> -R TruongVyHao-22723701/smart-apartment --squash --delete-branch --match-head-commit <sha>`.
Sau mỗi merge, báo chủ các PR mở khác chạy `npm run sync:main -- --push` (D-138).
