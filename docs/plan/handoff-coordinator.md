# Handoff — điều phối viên (coordinator), 06/11/2026 (lần 2, ~22:00)

Vai trò/quy tắc: như `docs/plan/orchestration-v0.1.md` §3-§4 (merge theo D-110; tối đa 2 session Claude-mở chạy cùng lúc, D-120; mỗi session mới `start_session` rồi `detach_session` ngay; một module một chủ; ASK dừng chờ người dùng). Trả lời tiếng Việt, ngắn. Model Sonnet medium; Opus chỉ cho slice khó.

## Bài học vận hành
- `start_session` chỉ chạy khi lượt đến từ lời người dùng (không chạy trong lượt do thông báo nền); lượt nền chỉ tạo thẻ `own_initiative`. `model`/`effort` lúc mở không có tác dụng: luôn `set_session_model` + `set_session_effort` rồi `get_session` kiểm.
- Không dùng `wake_when_done`; session con không báo về coordinator (usage). Chờ CI bằng vòng lặp `gh pr checks` chạy nền (`run_in_background`), tự merge khi xanh. Nhắn "tiếp tục" của người dùng = quét `gh pr list` + review + merge.
- Hook chặn ghi sang worktree của session khác; không vòng hook bằng git plumbing, không force push (bị chặn). Nhánh đã squash-merge không dùng lại: cắt nhánh mới từ `origin/main`.
- Migration trùng timestamp là lỗi lặp lại giữa các session song song: khi rebase luôn đổi tên sau migration mới nhất trên main (hiện `20261106190000_retention_role`; dùng ≥ `20261106210000`), sinh lại `db:types`, `openapi`, `api:client`.
- Test web về focus từng chập chờn: đã sửa gốc ở #131. Nếu đỏ lại, rerun trước, báo nếu lặp.
- Opus re-check chạy bằng agent `opus-architect` từ worktree của chính PR đó (không ghi chéo).

## Đã merge hôm nay
#120 S07-2/3, #121 S06-4, #122 handoff+D-124, #123 S10, #125 D-126, #128 migration `ai_control` (L0B-6), #130 DB retention (L0B-5), #131 sửa test focus. Quyết định: D-124 (RV-04 issue_rest, AF-018 FIFO), D-125 (opus re-check G3-RV-01 thay Codex; ĐÓNG, RC-01 Medium vào S08-3), D-126 (S10 Q1/Q2 đồng ý).

## PR mở
- **#126 S12 amenity** (session `local_d027e24f…`, Sonnet medium): opus re-check xong, không High/Medium. Đang CONFLICTING: migration `…180000_amn_amenity` trùng `…180000_ai_control` ⇒ đã nhắn session đổi tên ≥ `…200000`, rebase, push. Merge khi CI xanh. ASK trong PR chờ người dùng: quota theo căn (AF-027), thiếu endpoint `no_show` + từ chối lượt `requested` (cần CR), đệm slot một phía (cần CR), AMN-05…10 DEFER.
- **#127 Codex l0b-8** (trang thử QR PoC-6): chưa review. Review theo `review-cycle`, ghi `docs/reviews/claude-l0b-8.md`. Thử iPhone thật thuộc người dùng.

## Session đang chạy
- **S08 tiếp nối** `local_35d86555…` (Opus high, nhánh `claude/s08-1-adjustment`, WIP `042f580`): làm nốt S08-1 (controller `/adjustments`, đăng ký nguồn thông báo FEE, test + bất biến sổ cái), đổi tên migration `…180000_pay_adjustment`, rồi opus review, mở PR. Thứ tự S08: 1 → 2 → 4 → 3 → 5, mỗi PR một luồng; RC-01 bắt buộc ở S08-3; RC-06/RC-02 theo mặc định. Chờ người dùng: CR nhỏ `target_receivable_id` (chưa có trong DBML/api §9.4); ghi thu S07 chưa lấy khóa kỳ (S08-5 bổ sung). Checkpoint ~18/11: S08 chưa merge thì người dùng chọn trễ hay cắt (S19, S18, S17, S16-2).
- Session S08 cũ `local_f87b58a7…` (đầy 261k, đã nhường): có thể lưu trữ. Session S10 cũ `local_fe9e5ead…`, `local_b4bd82df…`, `local_0addcb3e…` có thể lưu trữ.

## Codex (người dùng gửi prompt `queue-l0b.md` §4)
DB của L0B-6 (#128) và L0B-5 (#130) đã có trên main. Codex làm L0B-6 API/UI trước (cần opus review, Kill Switch), rồi L0B-5 job retention (xử lý RV-07: `<` hay `<=`; RV-08: `Clock` vs `now()` DB). Compose đã nối biến retention. Codex chưa có PR cho hai việc này.

## Chờ người dùng
Cấp `sa_app` `UPDATE(retention_until)` cho tệp chưa gắn (mặc định không); các ASK của #126; CR `target_receivable_id`; AF-020, AF-026, CR-002 (chặn S11); DEP-02 cần VPS/domain/Cloudflare; DR-09…18; SePay + tài khoản nhận; ngưỡng ngân sách AI (≤ US$5/tháng tạm); kiểm thiết bị thật L0B-11/PWA/PoC-6; CR-006 trước PAY-01.

## Việc kế tiếp
1. Merge #126 khi xanh; review #127.
2. Khi S12 xong: mở slice kế (theo phụ thuộc): S13 hoặc S14-S19 (xem `implementation-plan` §6/§7); S11 bị chặn. S12-2/S14-3/S16/auth là Opus.
3. Cập nhật `docs/plan/STATE.md` (còn ghi Next cũ) và `state-history.md` trong một PR docs.
4. Tối đa 2 session Claude-mở chạy cùng lúc (hiện: S12, S08).

## Việc đầu tiên của session mới
`gh pr list`, `list_sessions {linked:false, limit:12}`; merge PR docs này (#… do coordinator cũ mở) khi CI xanh; làm một vòng như trên.
