# Bàn giao: QA-01/07, QA38-01/04 (PR #227) và retention 12 tháng (PR 2)

Lý do: ngữ cảnh ≈ 271k (D-119). Xóa tệp này trên nhánh trước khi báo PR #227 sẵn sàng.

## Brief gốc (vẫn áp dụng)
- Hạn 15:00 ngày 03/12; không kịp thì bỏ phần đó và ghi lại. Trả lời tiếng Việt, ngắn.
- Không merge. PR xanh đúng head ⇒ `SendMessage` tới coordinator 16 `local_ad09a31d-f9dc-487c-a326-6d871c47daf6`.
- Không cấp thêm quyền cho QA-01/07 (không sửa `grants.ts`/ma trận). Không sửa `research/decision-log.md`,
  `STATE.md`, `state-history.md`; không đụng `modules/ai/kb`, `features/faq`. Cần opus review.
- Retention: chỉ qua `sa_retention`, không đụng nhật ký thao tác và chứng từ tài chính; cần đổi kiến trúc, thêm quyền
  DB ngoài thiết kế hoặc quy tắc nghiệp vụ chưa rõ thì không tự làm, báo coordinator.
- Quy tắc D-110/D-137/D-138 (`AGENTS.md`). Không chạy bộ test đầy đủ cục bộ; `npm run sync:main -- --push` trước khi báo.

## Phần 1: PR #227, nhánh `claude/qa-meter-qr-followups` (code ở `fabd615`)
- Xong: QA-01, QA-07, QA38-01, QA38-04; `qa-findings-0312.md` và `qa-38-opus.md` đã cập nhật.
- Đạt ở máy: typecheck, lint, format:check, deps:check, openapi:check, `MeterPage.test.tsx` 11/11. Test API chưa chạy
  cục bộ (CI `checks` là cổng). e2e chưa chạy.
- Chờ: (a) CI; (b) review opus đang chạy ở session cũ, agent ghi
  `E:/SmartApartment/.claude/worktrees/gallant-brahmagupta-fdb20e/docs/reviews/qa-0312-meter-qr-opus.md`
  (session cũ sẽ nhắn khi xong; chép tệp vào nhánh, điền Author response, sửa High/Medium, re-check).

## Phần 2: retention (nhánh mới từ `origin/main`, PR riêng)
- Gói thay đổi của sonnet-engineer, **chưa áp vào repo**, ở thư mục
  `C:/Users/T&T/AppData/Local/Claude-Data/claude_pzs8sxrjxfjjc/side-session-notes/local_bbe3d26c-31b2-4a49-86e8-634a4effb15f/retention-handoff-qa0312`
  (`bundle/apply.py`, `bundle/new/`, `newtests.ts.txt`). Đọc script rồi chạy trong worktree của mình:
  `python -I <thư mục>/bundle/apply.py <gốc worktree>`, sau đó
  `prettier --write apps/api/src/files/file.service.ts docs/reports/fr-test-matrix-v0.1.md`.
- Nội dung: migration `20261201190255_retention_gate_scan_meter_photo.sql` (GRANT DELETE và SELECT(id, occurred_at)
  trên `gate_scan_log`, trigger guard, backfill hạn ảnh đồng hồ); handler `modules/qr/gate-scan-retention.ts`;
  `FileAttachPort.claim` thêm `retainMonths`, MTR truyền 12; test; README retention; ma trận FR.
- Theo báo cáo của agent (trên bản sao ở scratchpad, chưa phải repo): typecheck, lint, format:check, deps:check đạt;
  trace_lint 0 ERROR; 53 migration chạy sạch trên PG 17 tạm. **Vitest chưa có kết quả** (bị cắt bởi timeout 150s):
  chạy nền `test/retention`, `test/db/retention-role.test.ts`, `test/db/roles.test.ts`, `test/mtr`, hoặc để CI chặn.
- `npm ci` thường lỗi trong agent do `&` trong tên người dùng (agent dùng `--ignore-scripts`); chưa chạy `scripts/check.ps1`.
- Còn thiếu, ghi trong PR: 12 tháng cố định (SRS ghi «cấu hình», data-model §5.4 nêu `retention_gate_scan`);
  `access_pass.guest_label` chưa dọn (cần quyền ngoài thiết kế); FR-AUD-06 và FR-QR-11 giữ «Một phần»; ảnh evidence của
  đính chính giữ NULL; job chỉ chạy khi có `SA_RETENTION_PASSWORD`; `docs/evaluation/demo-03-04-qr-v0.1.md` còn ghi chưa
  có tác vụ xóa. PR «Constraint delta»: nêu GRANT mới.

## Câu hỏi mở
- Coordinator: `SELECT (id, occurred_at)` cho `sa_retention` không có trong câu chữ data-model §7 («DELETE duy nhất»);
  cần cho mệnh đề WHERE, cùng kiểu quyền cột đã có ở `file_object`. Mặc định: giữ; coordinator không đồng ý thì bỏ phần
  log QR khỏi PR 2.
- QA38-02 giữ nguyên, chờ người dùng.

## Khác
- Worktree rỗng `.claude/worktrees/retention-12m` (nhánh `claude/retention-12-months`, không có thay đổi) do session cũ
  tạo; gỡ được bằng `git worktree remove`.
