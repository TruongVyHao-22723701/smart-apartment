# Handoff — điều phối viên (coordinator), 06/11/2026

Vai trò, quy tắc: giữ nguyên như brief điều phối (merge theo D-110; tối đa 2 session Claude-mở chạy cùng lúc, D-120; mỗi session mới mở bằng `start_session` rồi `detach_session` ngay; một module một chủ; model/effort theo orchestration §3; ASK dừng chờ người dùng). Trả lời tiếng Việt, ngắn.

## Bài học vận hành
- `start_session` chỉ chạy khi lượt đến từ lời người dùng; trong lượt do lịch hay tin session khác thì chỉ đề xuất (`own_initiative`). `effort` truyền lúc mở không có tác dụng: luôn `set_session_effort` rồi `get_session` kiểm.
- Lịch cron chỉ sống trong session tạo; đã tắt. Người dùng muốn tự nhắn "tiếp tục" cho từng vòng.
- Hook mới (#115) nhắc `detach_session` sau mỗi `start_session`.
- Người dùng cho phép dùng Opus cho slice khó (S08, S12-2, S14-3, S16, auth/Policy, tiền PAY): `set_session_model` sau khi mở.

## Trạng thái (06/11, ~10:00)
Đã merge: S01-4, CR-004 + đổi mật khẩu, S02, S03, S04, S05, S06-1…3, S07-1, S09.
PR mở:
- **#120** S07-2/3 (PAY: hàng chờ, sao kê, nhắc nợ, aging; session `s07-2-3-queue-statements`): kiểm CI, file review opus trong docs/reviews (luồng tiền), rồi merge.
- **#121** S06-4 (FEE phát hành lô): có opus-s06-4.md (1 High + 5 Medium; RV-01,02,03,05,06 đã sửa). **Chờ người dùng trả lời RV-04** (chính sách `hold`: thông báo bị giữ không có đường thả; mặc định `issue_rest`, `hold`/chặn khóa kỳ chuyển S07/S13; coordinator đề xuất đồng ý). Sau đó: ghi quyết định bằng declog, nhờ opus re-check, CI xanh, merge.
Đang chạy: `s10-cont-finish-emergenc` (S10 EMG, nhánh claude/s10-incidents-2, tiếp từ handoff-s10.md; PR chưa mở).
Chặn chờ người dùng: AF-018 (cho chỉ định khoản trả trước? mặc định không, FIFO cũ nhất trước); DEP-02 cần VPS/domain/Cloudflare; DR-09…18; SePay + tài khoản ngân hàng nhận (tuần 3); ngưỡng ngân sách AI (tạm ≤ US$5/tháng); kiểm thiết bị thật L0B-11, PWA, PoC-6; CR-006 trước PAY-01 (thanh toán thật).

## Việc kế tiếp (theo phụ thuộc)
1. Merge #120/#121 khi đủ điều kiện (xem trên).
2. **S08** (đường găng, Opus high) khi S07 xong (#120) và S06-4 xong (#121); một mình, giữ cùng module với PAY/FEE nên không mở trùng. Checkpoint ~18/11: S08 chưa merge thì người dùng chọn trễ hay cắt (thứ tự cắt: S19, S18, S17, S16-2).
3. **S11** (MNT): chặn bởi CR-002, AF-020, AF-026 — cần người dùng.
4. **S12** (S01, S02, S04, S06-1 đã xong; S12-2 Opus) sau khi có slot.
5. Sau đó S13, S14–S19; Codex còn `l0b-8`, `l0b-6`, `l0b-5` trong docs/handoff/codex/queue-l0b.md.
6. Việc nhỏ: S02 dư (form bậc nước, đọc cấu hình duyệt), test `change-password` focus và `residency-end` đã từng chập chờn (xem lại nếu đỏ lại), STATE.md cần làm mới (còn ghi Next T1), thẻ proposal cũ task_7987d3d1 đã dùng.
7. Dọn: session S10 cũ (`local_b4bd82df…`, `local_0addcb3e…`) không dùng, có thể lưu trữ.

## Việc đầu tiên của session mới
`gh pr list`, `list_sessions`, hỏi người dùng RV-04 + AF-018 nếu chưa trả lời, rồi làm một vòng như trên. Cần lịch tự động thì người dùng phải yêu cầu và tạo lại bằng CronCreate.
