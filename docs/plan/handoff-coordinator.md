# Handoff — điều phối viên (coordinator), 01/12/2026 (lần 12 → lần 13)

Lý do: account 1 sắp chạm giới hạn 5 giờ, người dùng chuyển sang account 2. Đọc: `docs/plan/STATE.md`,
`docs/plan/final-sprint-01-12.md` (D-137), `AGENTS.md` § Working together (D-138). Trả lời tiếng Việt, ngắn.
Không detach session con (kể cả khi hook `detach-reminder` nhắc).

## Quyết định người dùng 01/12
- Lần 11: làm tiếp tới khi hết task, không hỏi "có làm tiếp không"; cho chạy 6 session cùng lúc (vượt D-129 trong đợt này).
- Lần 11: quyển báo cáo chỉ làm sau khi project hoàn chỉnh, người dùng làm cùng Claude. VPS/domain/Cloudflare/secret người dùng tự làm sau.
- Lần 11: DEP-03 seed riêng chạy một lần; QA-26 thêm từ chối chuyển đồ; QA-34 Trưởng BQL đọc danh sách tiện ích trong tòa;
  DEP-02 duyệt prod = chạy tay + gõ `prod <tag>`, chỉ từ `main` (D-141); GitHub gói Pro (D-142).
- Lần 11: QA-13 được thêm `GET /incidents/{id}/confirmers` (đã làm trong #207).
- **Lần 12: QA2526-01 chọn A** — merge #211 trước, sửa ngay sau thành mục QA riêng (cư dân chỉ thấy bản ghi tạo trong
  thời gian cư trú của mình: yêu cầu chuyển đồ và QR khách). Cần ghi vào Author response của review và ghi declog.

## Đã xong ở lần 12
- Merge #206 (`49eb31e`, tài liệu RC, đã dời trích dẫn test 238 → 248) và #209 (`67042e3`, diễn tập khôi phục + checklist demo).

## PR đang mở (đọc lúc dừng; kiểm lại bằng `gh pr list`)
Mọi session đã dừng hoặc đang rảnh; mọi worktree dưới đây sạch (không có thay đổi chưa commit). Đừng gửi tiếp việc vào
session của account 1: làm tại chỗ hoặc mở session mới từ nhánh.

| PR | Nhánh (head) | Tình trạng | Việc kế |
|---|---|---|---|
| #208 | `claude/handoff-coord-11` | bàn giao này | merge khi `checks` xanh |
| #210 DEP-02/03 | `claude/dep-02-03-9b7057` (`675b497`) | CONFLICTING; `checks` đỏ ở typecheck: `apps/api/test/seed/seed-online.test.ts(164,5)` TS2532, `(219,54)` TS2345. Opus APPROVE tại `46eb788`, không finding mở | `git merge origin/main`, sửa 2 lỗi kiểu, chờ `checks` + `build` xanh, merge. Chứa D-141, D-142 và sửa `AGENTS.md` (D-141) |
| #207 QA-09/13/33 | `claude/qa-09-13-33-ccdbe3` (`dcc82a9`) | `checks` đang chạy lúc dừng. Opus phần API/quyền: không High/Medium, 3 Low | sau #210: gộp `main`, `declog.py next` (D-143) ghi quyết định `confirmers`; `gh workflow run e2e.yml --ref <nhánh>` (sửa `demo-02`); xanh thì merge |
| #211 QA-25/26/34 | `claude/qa-25-26-34-0f64b6` (`2ea0e1a`) | `checks` đỏ 2 test web: `AccessPassPage.test.tsx` "revokes only with a reason" và `MoveRequests.test.tsx` "rejects a pending request only with a reason (QA-26)": nhiều phần tử khớp `/Lý do/` (xem `ui/dialog.tsx`) | sửa test/dialog; điền QA2526-01 = DEFER (người dùng chọn A) trong `docs/reviews/qa-25-26-34-opus.md` + re-check; sau #207 ghi 2 declog (nội dung trong mô tả PR) + A; chạy e2e (sửa `demo-05`); merge |
| #212 follow-up web + admin.test | `claude/followup-web-ci-244999` (`222f836`) | CONFLICTING; 5 mục đã làm; **chưa** code-review, **chưa** CI. Session hoàn tất bị dừng giữa chừng | `git merge origin/main`, push, code-review, `checks` xanh, merge (không declog, không đổi API: có thể merge sớm) |

Thứ tự đề xuất: #208 → #210 → #207 → #211 (#212 chen vào bất kỳ lúc nào). `declog check` lỗi khi nhảy ID.
`state-history.md`/`lessons.md` dùng `merge=union`: GitHub vẫn báo xung đột, gộp `main` cục bộ là tự giải.

## Việc còn lại sau các PR
1. QA2526-01 (auth/PII → opus review): `move-request.service.ts` và `access-pass.service.ts`, nhánh cư dân lọc theo thời gian cư trú.
2. Follow-up Thấp: #199 RV-02, RV-03; #185 RV-07, RV-08 (sau #207); 4 nit #195; "deploy theo digest" (dư của DEP RV-01,
   mặc định nhận rủi ro); CSKH còn thấy "Tiện ích {id}"; cư dân còn thấy "Căn {id}" (QA-35); `scripts/perm_build.py` lạc hậu.
3. Cần CR/hỏi trước: retention `gate_scan_log`, bảng `ocr_attempt` (S19).
4. Hỏi người dùng (`docs/reports/rc-docs-inventory-v0.1.md` §6): câu 2 (phạm vi phụ lục pháp lý), 3 (CR sửa NFR-04/C-6/SR-06),
   5 (SUS/baseline), 7 (số lượt QR khi demo). Câu 1 để sau (quyển làm cuối); 4 nằm trong #212; 6 đã diễn tập máy dev.
5. Cập nhật `STATE.md`; trước đóng băng mã tối 03/12: `e2e` xanh trên `main`.

## Chờ người dùng
VPS/domain/Cloudflare/secret; điện thoại thật (PoC-6); QA-17 duyệt kế hoạch bảo trì trước ngày diễn;
`docs/plan/demo-checklist.md` §0 (firewall đang tắt, Wi-Fi Public, ổ C ≈ 1,4 GB); RV-03 (#185), UI-07, quy tắc quét QR
việc quá hạn, CR-L, DR-06…18.

## Cách merge
Chờ `checks` xanh đúng head; PR sửa `e2e/` thì chạy `gh workflow run e2e.yml --ref <nhánh>` và chờ xanh.
`gh pr merge <n> -R TruongVyHao-22723701/smart-apartment --squash --delete-branch --match-head-commit <sha>`.

## Prompt mở coordinator mới
> Bạn là coordinator lần 13 của Smart Apartment (account 2). Bước 0: `git fetch -q`; đọc
> `git show origin/main:docs/plan/handoff-coordinator.md` (nếu PR #208 chưa merge:
> `git show origin/claude/handoff-coord-11:docs/plan/handoff-coordinator.md`) và `docs/plan/STATE.md`.
> Merge #208, #210, #207, #211, #212 khi đủ điều kiện theo bảng "PR đang mở", rồi làm "Việc còn lại".
> Không detach; bàn giao khi ngữ cảnh ≥ 200k. Việc ASK thì hỏi. Trả lời tiếng Việt, ngắn.
