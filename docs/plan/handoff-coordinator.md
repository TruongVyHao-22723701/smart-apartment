# Handoff — điều phối viên (coordinator), 01/12/2026 (lần 13 → lần 14)

Đọc: `docs/plan/STATE.md`, `docs/plan/final-sprint-01-12.md` (D-137), `AGENTS.md` § Working together (D-138).
Trả lời tiếng Việt, ngắn. Không detach session con (kể cả khi hook `detach-reminder` nhắc).

**Người dùng 01/12 (lần 13): coordinator chỉ điều phối và merge; việc làm chia ra session con cho nhanh**, rồi
"handoff sang coordinator mới rồi thực hiện tiếp các task, PR, lỗi".

## Quyết định người dùng 01/12 (còn hiệu lực)
- Làm tiếp tới khi hết task, không hỏi "có làm tiếp không"; cho chạy tới 6 session cùng lúc trong đợt này (vượt D-129).
- Quyển báo cáo làm sau khi project hoàn chỉnh. VPS/domain/Cloudflare/secret người dùng tự làm sau.
- DEP-03 seed riêng chạy một lần; QA-26 thêm từ chối chuyển đồ; QA-34 Trưởng BQL đọc danh sách tiện ích trong tòa;
  DEP-02 duyệt prod = chạy tay + gõ `prod <tag>`, chỉ từ `main` (D-141); GitHub gói Pro (D-142).
- QA-13 thêm `GET /incidents/{id}/confirmers` (trong #207).
- QA2526-01 chọn A: merge #211 trước, sửa ngay sau thành mục QA riêng. Cần ghi declog.

## PR và nhánh (lúc bàn giao; kiểm lại bằng `gh pr list`, `gh pr checks`)
| PR | Nhánh (head) | Tình trạng | Việc kế |
|---|---|---|---|
| #210 DEP-02/03 | `claude/dep-02-03-9b7057` (`245a025`) | đã gộp `main`, sửa 2 lỗi kiểu; `build` xanh, `checks` đang chạy. Opus APPROVE tại `46eb788` | merge đầu tiên khi xanh |
| #208 bàn giao | `claude/handoff-coord-11` | bản này; đụng `STATE.md`/`state-history.md` với #210 | sau #210: gộp `main` (STATE giữ bản mới nhất), xanh thì merge |
| #207 QA-09/13/33 | `claude/qa-09-13-33-ccdbe3` (`dcc82a9`) | `checks` xanh trên head cũ. Opus: không High/Medium | sau #210: `npm run sync:main -- --push --no-db` (hoặc có DB), `declog.py next` ghi quyết định `confirmers` (D-143); `gh workflow run e2e.yml --ref <nhánh>` (sửa `demo-02`); remap trích dẫn test; xanh thì merge |
| #212 follow-up web | `claude/followup-web-ci-244999` (`f1e7e11`) | đã gộp `main`, xóa tệp handoff; coordinator 13 đã đọc diff nguồn (apps/api, RoleShell, Fee/Ntf/History): không High/Medium; test web chưa đọc; `checks` đang chạy | merge khi xanh, **sau #210** (cùng đụng `lessons.md`/`state-history.md`: gộp `main` cục bộ là tự giải) |
| #211 QA-25/26/34 | `claude/qa-25-26-34-0f64b6` (`013eae7`) | đã sửa 2 test web (dialog chỉ mount khi mở), điền QA2526-01 = DEFER (A) + re-check, gộp `main` #206/#209; `checks` đang chạy | sau #207: gộp `main`, 2 declog (nội dung trong mô tả PR) + 1 declog phương án A; chạy e2e (sửa `demo-05`); remap trích dẫn test; sửa dòng checklist declog trong PR; merge |
| chưa mở PR: QA2526-01 | `claude/qa-resident-window` (`363be33`, chồng trên `013eae7`) | đã làm: `residentWindows` trong `qr.common.ts`, 2 test API mới, api-contract, QA-36; typecheck + deps:check PASS; eslint/prettier đã chạy; test API NOT RUN | sau #211 merge (squash): tạo nhánh mới từ `main`, cherry-pick `363be33`; remap trích dẫn test; mở PR; **opus review** (auth/PII); merge |

Trích dẫn test trong `docs/reports/fr-test-matrix-v0.1.md` lệch khi test dịch dòng: sau khi gộp `main`, chạy
`python scripts/remap_test_citations.py origin/main` ở gốc worktree của nhánh rồi commit (script thêm trong #208).

## Việc còn lại sau các PR
1. Follow-up Thấp: #199 RV-02, RV-03; #185 RV-07, RV-08 (sau #207); 4 nit #195; "deploy theo digest" (dư của DEP RV-01,
   mặc định nhận rủi ro); CSKH còn thấy "Tiện ích {id}"; cư dân còn thấy "Căn {id}" (QA-35); `scripts/perm_build.py` lạc hậu.
2. Cần CR/hỏi trước: retention `gate_scan_log`, bảng `ocr_attempt` (S19).
3. Hỏi người dùng (`docs/reports/rc-docs-inventory-v0.1.md` §6): câu 2 (phụ lục pháp lý), 3 (CR sửa NFR-04/C-6/SR-06),
   5 (SUS/baseline), 7 (số lượt QR khi demo).
4. Cập nhật `STATE.md`; trước đóng băng mã tối 03/12: `e2e` xanh trên `main`.

Gợi ý chia session (Sonnet, effort high; mỗi session một nhánh): (a) follow-up #199 RV-02/03 + nit #195; (b) QA-35 +
tên tiện ích cho CSKH (sau #211; đụng quyền đọc thì hỏi); (c) `perm_build.py`. Chuỗi #207 → #211 → QA2526-01 giao một
session duy nhất vì dùng chung declog. Coordinator giữ quyền merge, từng PR một.

## Chờ người dùng
VPS/domain/Cloudflare/secret; điện thoại thật (PoC-6); QA-17 duyệt kế hoạch bảo trì trước ngày diễn;
`docs/plan/demo-checklist.md` §0 (firewall đang tắt, Wi-Fi Public, ổ C ≈ 1,4 GB); RV-03 (#185), UI-07, quy tắc quét QR
việc quá hạn, CR-L, DR-06…18.

## Cách merge
Chờ `checks` xanh đúng head; PR sửa `e2e/` thì chạy `gh workflow run e2e.yml --ref <nhánh>` và chờ xanh.
`gh pr merge <n> -R TruongVyHao-22723701/smart-apartment --squash --delete-branch --match-head-commit <sha>`.
Worktree đã có `node_modules`: `.claude/worktrees/{dep-02-03-cont-6095d9,followup-web-ci-244999,qa-25-26-34-0f64b6,coord-sync}`
(cái cuối có thể không có).
