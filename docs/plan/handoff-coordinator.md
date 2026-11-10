# Handoff — điều phối viên (coordinator), 10/11/2026 (lần 3)

Vai trò/quy tắc: `docs/plan/orchestration-v0.1.md` §3-§4 (merge theo D-110; tối đa 3 session Claude-mở chạy cùng lúc, D-129 (trước là 2, D-120); mỗi session mới `start_session` rồi `detach_session` ngay; một module một chủ; ASK dừng chờ người dùng). Trả lời tiếng Việt, ngắn. Model Sonnet medium; Opus cho slice khó (S08 = Opus high). Người dùng đã ủy quyền "cứ làm theo bạn" cho các câu hỏi nhỏ (D-127, D-128).

## Bài học vận hành
- `start_session` chỉ chạy khi lượt đến từ lời người dùng; lượt do thông báo/tin nhắn session khác chỉ tạo được thẻ `own_initiative`. Sau khi mở: `detach_session`, `set_session_model`, `set_session_effort` (cần lặp lại với trường `session` nếu hook đòi), rồi `get_session` kiểm. Worktree mới cắt từ nhánh cũ: luôn nhắn "git fetch && rebase origin/main" ngay.
- KHÔNG báo "đang làm" nếu chưa kiểm `get_session.isRunning`: tin nhắn gửi đi không chứng minh session chạy (S08 cũ idle 2 giờ vì chạm ngưỡng ngữ cảnh).
- Không dùng `wake_when_done`; chờ CI bằng `gh pr checks --watch` chạy nền (`run_in_background`) rồi `gh pr merge --squash --delete-branch`. Nhắn "tiếp tục" = quét `gh pr list` + review + merge.
- Hook chặn ghi sang worktree khác, `reset --hard`, đổi nhánh khi còn file chưa commit: dùng nhánh mới từ `origin/main`; không force push (Codex cũng không được: chọn merge main vào nhánh).
- Migration trùng timestamp là lỗi lặp: khi rebase luôn đặt sau migration mới nhất trên main (hiện `20261110100000_amn_noshow_alert_kind`), sinh lại `db:types`, `openapi`, `api:client`.
- Test phụ thuộc giờ thật làm CI main đỏ (đã sửa #145: ghi `ticket_status_history.at` bằng `Clock`). Nếu CI đỏ đồng loạt, tìm test dùng ngày cố định trước khi trách PR.
- Opus review chạy bằng agent `opus-architect` ở nền (tối đa ~25 lượt; nhắc "ghi file review rồi trả lời ngắn"); file review nằm ở worktree coordinator, commit bằng PR docs nhỏ.
- Ổ E đầy: `git worktree remove` các worktree sạch đã merge; lưu trữ session cũ cần người dùng đồng ý.

## Đã merge (06–10/11)
#120–#123, #125, #128, #130–#132, #126 (S12), #127 (L0B-8), #133 (D-127), #134, #135 chưa, #136 (S08-1), #137 (S11), #138/#139/#143/#144 (docs, review), #140 (S08-2), #141 + #146 (AMN reject/no-show/nhắc ngưỡng), #145 (sửa Clock TKT). D-127, D-128 trong decision log.

## PR mở
- **#135 Codex L0B-6 Kill Switch** (opus review xong: 0 High/Medium, 7 Low; RV-02/RV-05 Codex sửa trong PR; RV-01/03/04/06/07 chuyển S16). Đang DIRTY: Codex merge `origin/main` vào nhánh (không rebase/force). Merge khi CI xanh.
- **#142 Codex L0B-5 job retention**: DIRTY như trên; cần opus review (cấp `UPDATE(retention_until)` cho tệp chưa gắn, RV-07 `<` vs `<=`, RV-08 `Clock` vs `now()`), phạm vi mở rộng tối thiểu sang `files/retention/**` đã đồng ý.

## Session
- **S08-4** `local_2484f227…` (Opus high, detach): S08-4 (đính chính, đảo, đóng sổ) → S08-3 (RC-01 bắt buộc) → S08-5 (khóa kỳ cho ghi thu S07 + phát hành FEE). Bàn giao: `docs/plan/handoff-s08.md` + note `side-session-notes/local_a113c5fe…/handoff-s08-4.md`. Kiểm đã rebase origin/main và có nhánh/PR. Opus review mỗi PR S08. **S08 là đường găng**; checkpoint ~18/11 (không merge kịp thì người dùng chọn trễ hay cắt S19, S18, S17, S16-2).
- S08 cũ `local_35d86555…` (đầy 300k), S11 `local_ca2ce7a8…`, S12 `local_99fb6fa7…`: xong, có thể lưu trữ (cần người dùng đồng ý).
- Việc nhỏ chưa ai làm: S11-04/06/07/12 (Low, MNT), nối `BqtStepFlag` vào cấu hình (đề xuất giao Codex sau retention), endpoint WO bảo trì "bắt đầu" + BQL trả kết quả (cần CR), thông báo cư dân khi AMN từ chối.

## Việc kế tiếp
1. Kiểm S08-4 chạy; review + merge từng PR S08 (D-110).
2. Khi Codex push #135/#142: merge #135; opus review rồi merge #142.
3. Khi S08 merge hết: mở S13 (báo cáo, nghiệm thu đợt 1, L0B-d/e/i, rà bảo mật ASVS L0B-l, diễn tập backup); S13 mới mở S14 (QR), rồi S16 (cần Kill Switch API/UI từ #135). S11 cần CR-002 chỉ cho phần trạng thái WO mới.
4. Cập nhật `docs/plan/STATE.md` (Next) và `state-history.md` khi tiện.
5. Tối đa 2 session Claude-mở cùng lúc.

## Chờ người dùng
Gửi Codex "2" (merge main, không force) cho #135/#142; DEP-02 cần VPS/domain/Cloudflare (hoãn); thử thiết bị thật (PoC-6 QR, PWA, L0B-11); CR-002; CR-006 trước PAY-01; SePay + tài khoản nhận; ngưỡng ngân sách AI (≤ US$5/tháng tạm); AF-020/026 đã có mặc định (S11); lưu trữ session cũ.

## Việc đầu tiên của session mới
`gh pr list`, `list_sessions {linked:false, limit:12}` + `get_session` S08-4; quét như mục "Việc kế tiếp".
