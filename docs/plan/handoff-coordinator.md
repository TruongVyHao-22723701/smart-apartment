# Handoff — điều phối viên (coordinator), 13/11/2026 (lần 5)

Vai trò/quy tắc: `docs/plan/orchestration-v0.1.md` §3-§4 (merge theo D-110; tối đa 3 session Claude-mở chạy cùng lúc, D-129; `start_session` rồi `detach_session` ngay, `set_session_model/effort`, `get_session` kiểm; một module một chủ; ASK dừng chờ người dùng). Trả lời tiếng Việt, ngắn. Người dùng đã ủy quyền "cứ làm theo bạn" cho câu hỏi nhỏ (D-127, D-128). **Coordinator bàn giao ở 200k** (không 250k). Xem PR bằng `bash scripts/pr_status.sh`.

## Đã merge vòng 5 (13/11)
#157 retention_until · #158 meter-changes (FR-MTR-05) · #159 S08-3 · #160 lock_timeout · #161 S16-1 · #162 handoff 4 · #163 D-133 (tự cài gói có ích, điều kiện ở AGENTS.md) · #164 payer-links + debt-history · #165/#166/#167 S08-5 (đóng sổ kỳ, do session S08-5 merge) · #168 STATE · #169 skill đọc lessons + usage analysis (`docs/plan/usage-analysis-13-11.md`) + `merge=union` cho state-history/lessons + `check.ps1` kiểm thứ tự migration. S08 xong; không còn PR mở lúc bàn giao.

## Session đang chạy (đã detach, Sonnet)
- **S13-1/2** `local_679f7848-b373-46cd-a23b-c9c2816aabd7`: báo cáo `sa_report`, đính chính/tra cứu nhật ký (FR-AUD-07), Sonnet medium. Nhánh dự kiến `claude/s13-reports-audit`.
- **S16-2** `local_5df12625-71a8-4e44-a631-6ce38e3ea712`: A1 gợi ý ticket, mô hình cục bộ (D-133 cho dùng gói ML nếu tốt hơn), Sonnet high, opus review. Nhánh `claude/s16-2-ticket-suggest`.
Worktree của cả hai cắt từ nhánh cũ; prompt đã dặn `git fetch` + cắt từ origin/main. Chưa mở PR lúc bàn giao. Khi có PR: CI xanh trên đúng head, migration timestamp sau mới nhất trên main (`check.ps1` kiểm), opus re-check nếu có High/Medium (S16-2 đụng AI/PII), rồi merge (D-110). Còn 1 chỗ trống trong trần 3.

## Bài học vận hành mới
- `start_session` bị từ chối khi lượt đến từ session/thông báo: chỉ đặt thẻ `own_initiative`; người dùng nhắn "chạy lại/mở" thì `user_asked`.
- `set_session_model/effort`, `archive_session` thường bị hook đổi input: gửi lại đúng input hook trả về (có trường `session`), trong lượt riêng.
- Gỡ xung đột PR bằng worktree tạm trong scratchpad (`git worktree add -b tmp <dir> origin/<branch>`, `git merge origin/main`, push thường, xóa worktree). `state-history.md`/`lessons.md` nay tự gộp; `decision-log.md` vẫn có thể xung đột (trùng số D-xxx: đổi số của mình, như D-132→D-133).
- Migration trùng/cũ hơn main: đổi sang timestamp sau mới nhất trước merge (`migrate.mjs` bật `checkOrder`).
- Ổ đĩa: ổ E: từng chỉ còn 4,5 GB (30 worktree × ~257–425 MB) làm session khởi động thất bại. Đã lưu trữ 10 session và xóa vài thư mục tàn dư; còn ~20 worktree cũ (S03, S04, S05, S06, S11, S12, coordinator 1–4…). Ổ C: chỉ còn ~278 MB (dữ liệu app; người dùng dọn). `s06-ledger-826372` có thay đổi chưa commit: không xóa. `s06-issue-2-b60102` bị tiến trình giữ.

## Việc kế tiếp
1. Theo dõi S13-1/2 và S16-2 (mục trên); merge PR của chúng.
2. Khi S13-2 merge: mở S13-3 (nghiệm thu đợt 1: DEMO, NT-*, diễn tập sao lưu; người chạy, Claude hỗ trợ biên bản).
3. Chỗ trống thứ 3: S17-1/S18-1 cho Codex (người dùng gửi tin; mẫu ở cuối handoff này) hoặc Claude nếu người dùng muốn. S15-1 (QR thiết bị) cần thành phần quét FE của S14-3.
4. Lưu trữ thêm session cũ khi cần chỗ đĩa (PR đã merge); đề nghị bật `auto_archive_on_pr_close`.
5. CR-A (đồng bộ 9 endpoint thừa vào api §8) soạn, người dùng duyệt. Cập nhật STATE khi xong mốc.
6. Đề xuất usage chờ người dùng quyết: tắt MCP không dùng cho session lát nghiệp vụ; lát tiền chạy Sonnet high + opus-architect review thay vì session Opus dài (`usage-analysis-13-11.md` §3 #4, #5).

## Chờ người dùng
PoC-6 trên iPhone/Android (mở S14-3/4); DEP-02 (VPS/domain/Cloudflare); CR-002; CR-006 trước PAY-01; SePay; ngân sách AI; `npm audit` 3 Moderate (mặc định chấp nhận) và bỏ `wasm-unsafe-eval` khỏi CSP (mặc định bỏ); RV-04 (mỗi phiếu thu một người nộp xác minh, mặc định đang áp), luật đọc chứng từ phiếu thu (lát riêng); S08-3: hoàn tiền khi căn còn nợ mở (mặc định §5.3.2); dọn ổ C:.

## Tin mẫu cho Codex (người dùng gửi)
"Làm T08-S17-1 rồi S17-2 (FAQ, module `ai/kb`) theo plan §7 và SRS; nhánh `codex/s17-faq` từ origin/main; migration timestamp sau mọi migration trên main; D-133 cho phép gói có ích; PR theo `.github/pull_request_template.md`." Tương tự T08-S18-1 (A3 quy tắc + thống kê, `ai/anomaly`) nhánh `codex/s18-anomaly`.

## Việc đầu tiên của session mới
`bash scripts/pr_status.sh`, `list_sessions {limit:10}`, rồi làm "Việc kế tiếp". Người dùng nhắn "tiếp tục" cho từng vòng; không tạo cron, không dùng wake_when_done.
