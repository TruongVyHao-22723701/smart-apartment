# Handoff — điều phối viên (coordinator), 01/12/2026 (lần 15)

Đọc: `docs/plan/STATE.md`, `docs/plan/final-sprint-01-12.md` (D-137), `AGENTS.md` § Working together (D-138).
Trả lời tiếng Việt, ngắn. Không detach session con. Coordinator chỉ điều phối và merge; việc sửa chia cho session con.
Bàn giao khi ngữ cảnh ≥ 200k. Việc ASK thì hỏi người dùng.

## Trạng thái
Đã merge #211, #213–#215, #217–#224 và PR tài liệu này. Không còn PR mã mở.

## Việc còn lại
1. Trước đóng băng mã tối 03/12: `ci` và `e2e` xanh trên `main`.
2. Follow-up Thấp: deploy theo digest (mặc định nhận rủi ro); API tài liệu FAQ thiếu từ chối/ngừng hiệu lực (#216);
   màn FAQ chưa thử với API thật; QA38-01, QA38-04 (`docs/reviews/qa-38-opus.md`); `e2e/res.spec.ts` DEMO-07 đỏ một lần,
   chạy lại đạt, chưa rõ gốc; QA-10 theo dõi.

## Câu cần hỏi người dùng
- DR-09 (gói QR thanh toán, SePay hoãn) và DR-16 (kho/chi phí backup).
- DM-09/SEC-09: giữ như mã (Kế toán/Thủ quỹ thấy hàng chờ chưa định danh của tòa mình) hay chỉ vai trò global (đề xuất: giữ như mã, sửa tài liệu).
- `rc-docs-inventory-v0.1.md` §6 câu 1: mẫu quyển, hạn nộp.
- Đã chốt 02/12 (D-149…D-160): RV-07(a), RV-03, QA-01/QA-07, ô QR của BQL, dọn log theo FR-AUD-06, `ocr_attempt`, UI-07, QR việc quá hạn, §6 câu 2/3/5/7, deploy digest, DR-10…18 còn lại, CR-L.
- Việc mã/tài liệu theo quyết định: RV-07(a) và job dọn FR-AUD-06 (kiểm PR); chữ 422 (CR-C), security-design §9 và H-04 theo D-136, data-model §6A (DN-1).

## Chờ người dùng
VPS/domain/Cloudflare/secret; điện thoại thật (PoC-6); `docs/plan/demo-checklist.md` §0 (firewall, Wi-Fi, ổ C);
DR-09, DR-16.

## Cách merge
Chờ `checks` xanh đúng head; PR sửa `e2e/` thì cần e2e xanh trên nhánh. PR đụng auth/Policy hoặc tiền cần opus review.
`gh pr merge <n> -R TruongVyHao-22723701/smart-apartment --squash --delete-branch --match-head-commit <sha>`.
