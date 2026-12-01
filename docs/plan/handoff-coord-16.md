# Handoff — coordinator 15 → 16 (02/12/2026)

Quy tắc chung: `docs/plan/handoff-coordinator.md` (cách merge), `docs/plan/final-sprint-01-12.md` (D-137),
`AGENTS.md` § Working together (D-138). Coordinator chỉ điều phối và merge, trả lời tiếng Việt, ngắn.
Không detach session con. Tối đa 3 session Claude mở cùng lúc (D-129). Bàn giao khi ngữ cảnh ≥ 200k.
Tệp này tạm thời: cuối đợt gộp vào `handoff-coordinator.md` rồi xóa.

## Trạng thái
`main` `9927bfa`: `ci` + `e2e` xanh. Không PR mở lúc bàn giao. Đợt trước đã merge #208, #211, #213–#215, #217–#224.
Hạn: đóng băng mã tối 03/12; bảo vệ ≈ 05/12.

## Session đang chạy (người dùng đã bấm thẻ, 02/12)
| Session | Việc | Hạn | Cần khi merge |
|---|---|---|---|
| `local_6b91d09a-531c-4eb5-ad47-2371f89e5054` | RV-07(a), kiểm FR-AI-10 + màn FAQ với API thật, gốc DEMO-07 | 15:00 03/12 | opus review (quyền đọc); e2e nếu sửa `e2e/` |
| `local_5d6c8750-fa23-4ca3-91e6-8daa8e5286c0` | QA-01/07 (không cấp quyền), QA38-01/04, dọn log QR + ảnh đồng hồ > 12 tháng (FR-AUD-06) | 15:00 03/12 | opus review (PII, xóa dữ liệu); migration; `qa-findings`, `fr-test-matrix` |
| `local_ce740247-540c-4f4f-950a-f0cdb37dbd46` | Ghi quyết định 02/12 (a–j), CR NFR-04/C-6/SR-06, CR-L, DR-17, sửa security-design §5.1 | 12:00 03/12 | PR tài liệu; sửa SRS chỉ đúng chỗ lệch; session duy nhất ghi decision log |

Cả ba không sửa `STATE.md`, `state-history.md`. Chúng được dặn báo coordinator 15: coordinator 15 đã nhắn đổi sang bạn.
Note kết thúc lượt của chúng vẫn đến coordinator 15, nên tự kiểm `gh` định kỳ (lệnh Bash nền chờ `checks`).

## Phương án coordinator 15 đã chọn (người dùng giao: "cái nào còn chờ quyết thì làm theo bạn")
RV-07(a) cán bộ tòa đọc tài liệu toàn dự án đã duyệt/hết hiệu lực, không thấy nháp · RV-03 giữ mặc định đã áp ·
QA-01/07 không cấp quyền · UI-07 và quét QR việc quá hạn giữ (ghi hạn chế) · deploy theo digest: nhận rủi ro ·
không thêm API từ chối/ngừng FAQ trừ khi AC bắt buộc · DR-09, DR-16 và việc cần người dùng vẫn mở.
Chi tiết a–j nằm trong decision log sau khi PR tài liệu merge.

## Cuối đợt
1. Merge từng PR khi `checks` xanh đúng head, không High/Medium bảo mật/PII/tiền mở; PR xung đột thì nhắn chủ
   `npm run sync:main -- --push`.
2. Một PR gộp: dòng `state-history.md` cho mỗi PR, `STATE.md`, gộp tệp này vào `handoff-coordinator.md`,
   `python scripts/remap_test_citations.py origin/main`.
3. Trước đóng băng: `ci` + `e2e` xanh trên `main`.

## Chờ người dùng
VPS/domain/Cloudflare/secret; điện thoại thật (PoC-6); buổi thử SUS; `docs/plan/demo-checklist.md` §0
(firewall, Wi-Fi, ổ C); DR-09, DR-16.

## Đã thử / lưu ý
Test chập chờn (#220, #223) đã sửa gốc; DEMO-07 chưa rõ gốc, chạy lại đạt. Mở session từ lượt do thông báo tự động
hoặc session khác bị app từ chối: dùng thẻ đề xuất. Người dùng từng từ chối một lệnh đổi effort: không thử lại tự ý.
