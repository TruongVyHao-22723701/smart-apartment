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
- RV-07(a): cán bộ phạm vi một tòa có thấy tài liệu FAQ toàn dự án không (đề xuất: có, chỉ đọc).
- QA-01, QA-07: quyết định quyền đọc.
- `security-design-v0.1.md` §5.1 dòng "Tạo QR khách/shipper" (BQL) khác SRS §3.
- Retention `gate_scan_log`, bảng `ocr_attempt` (S19): cần CR.
- `docs/reports/rc-docs-inventory-v0.1.md` §6: câu 2, 3, 5, 7.

## Chờ người dùng
VPS/domain/Cloudflare/secret; điện thoại thật (PoC-6); `docs/plan/demo-checklist.md` §0 (firewall, Wi-Fi, ổ C);
RV-03 (#185), UI-07, quy tắc quét QR việc quá hạn, CR-L, DR-06…18.

## Cách merge
Chờ `checks` xanh đúng head; PR sửa `e2e/` thì cần e2e xanh trên nhánh. PR đụng auth/Policy hoặc tiền cần opus review.
`gh pr merge <n> -R TruongVyHao-22723701/smart-apartment --squash --delete-branch --match-head-commit <sha>`.
