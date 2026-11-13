# Handoff — điều phối viên (coordinator), 13/11/2026 (lần 6)

Vai trò/quy tắc: `docs/plan/orchestration-v0.1.md` §3-§4; merge theo D-110 (CI xanh trên đúng head, không còn High/Medium mở, migration timestamp sau mới nhất trên main, đọc mục "Next / open questions" của PR trước khi merge). Trả lời tiếng Việt, ngắn. Người dùng đã ủy quyền "cứ làm theo bạn" cho câu hỏi nhỏ (D-127, D-128, D-134). **Bàn giao ở 200k.** Người dùng nhắn "tiếp tục" cho từng vòng; không tạo cron, không dùng wake_when_done.

**Thay đổi quy trình (13/11):** KHÔNG `detach_session` các session do coordinator mở (chỉ khi người dùng bảo): session chưa tách gửi ghi chú 400 ký tự đầu của báo cáo cuối về coordinator. Prompt mở session dặn: báo cáo cuối ≤ 400 ký tự, mở đầu bằng link PR rồi hạn chế + việc còn lại. Người dùng cho phép vượt trần 3 session khi họ yêu cầu (đang có ~6 luồng); chú ý ổ C: (~3 GB trống, từng đầy làm hook `worktree_guard` lỗi "Git Bash wasn't found" ở session mới). Lệnh `gh` dài dễ quá 120 s: chạy nền. `gh pr merge` từng bị bộ phân loại chặn; chỉ chạy khi người dùng nhắn rõ (hoặc thử lại, kiểm head SHA trước).

## Quyết định mới
D-133 (tự cài gói có ích), **D-134** (mặc định ASK PAY: FIFO theo hạn nợ cũ nhất của căn, không hoãn thông báo thiếu lý do, hoàn từ Dư có chỉ khi căn không còn nợ mở, mở khóa cờ BQT khi cấu hình bật, áp bộ mặc định Q1–Q7), **D-135** (Web Push mức tối thiểu, opt-in, 3 loại thông báo, nội dung chung chung không PII, làm sau các lát chính + đợt FE; là kênh ngoài của FR-NTF-05). PR #170, #171, #172, #173 đã merge.

## PR mở (kiểm CI, rồi merge theo D-110)
- **#174 PAY** (`claude/pay-hardening`, session `local_ad08d4ca…`): opus 0 High / 4 Medium; session sửa M2-M4; **M1 (bước BQT đã tạo bị kẹt khi tắt công tắc) chờ người dùng**. Mặc định đề xuất: cho hoàn tất bước đã tạo kể cả khi công tắc tắt, chỉ chặn tạo mới; người dùng chưa trả lời "đồng ý M1". Chưa merge cho đến khi Medium xử lý xong. Còn phần BQT/FIFO/khóa kỳ có thể ở PR sau.
- **#175 auth-ops-fixes** (`local_4eccaf26…`): 4 Low của #171, sự kiện "số giảm bị chặn", QR không lưu thô trong idempotency, CSP demo, `receivable.read_own`; opus 0 High/Medium. Chờ `checks` xanh rồi merge.
- **#176 S18-1** (`claude/s18-1-anomaly`, `local_87fe2de1…`): A3 bất thường + báo cáo thất thoát nước.
- **#177 Codex UI báo cáo/nhật ký S13** (`codex/s13-reports-ui`).
- Chưa có PR: **S16-2 FE** (`local_ac3bcbc5…`, nhánh `claude/s16-2-ticket-suggest`, đang chạy test API nền), **S14-3** (`local_3bd9aa4f…`, nhánh `claude/s14-3-gate-scan`; session cũ `local_70b98252…` đã hết ngữ cảnh, có thể lưu trữ), Codex S17 FAQ (`codex/s17-faq`; người dùng đã cho phép nối `KbModule` vào `app.module.ts`, rebase trước PR).
- Session `local_49512cde…` (quét ổ C:) idle; chưa gỡ được SQL Server/SSMS (không có quyền Administrator, 5 instance, `TestDB1` ~230 MB); người dùng tự gỡ và chuyển pagefile sang E:.

## Việc kế tiếp
1. Theo dõi/merge #175, #176, #177, #174 (sau Medium + M1), S16-2, S14-3.
2. Khi S14-3 merge: mở S14-4 (nhập bù, báo cáo lượt QR, DEMO-04) và S15-1 (QR thiết bị trong MNT). Khi PAY + S16-2 merge: đợt FE còn thiếu (màn ghi thu KE-04/05, danh sách nhân viên/căn, UI nhà thầu, chọn tòa bảo trì, thông báo cư dân), rồi **session QA** (trình duyệt tích hợp + `@playwright/test`, theo từng vai; vòng 1 sau các PR lớn, vòng 2 sau FE, vòng 3 tuần nghiệm thu), rồi Web Push (D-135), S13-3 nghiệm thu (người dùng chạy).
3. S19: bộ ảnh S19-1 (100-200 ảnh có giấy phép) — người dùng không có ảnh thật; đề xuất ảnh công khai có giấy phép + ảnh mô phỏng, báo cáo §5.4 tách nguồn; chờ người dùng đồng ý mở session Sonnet medium (tìm bộ ảnh, kiểm giấy phép, script sinh ảnh, bảng kiểm kê trong `docs/evaluation/`; hỏi trước khi tải tệp). OCR là ứng viên cắt đầu tiên nếu thiếu thời gian.
4. Backlog việc mở: `docs/plan/backlog-open-items-13-11.md` (82 mục, 15 Cao; chưa đối chiếu main).
5. Người dùng sẽ chạy phân tích bằng model mới (Fable) → tệp `docs/plan/fable-review-*.md`; khi có, biến đề xuất đã duyệt thành quyết định/task.
6. Lưu trữ session cũ khi cần chỗ đĩa (PR đã merge); đề nghị bật `auto_archive_on_pr_close`.

## Chờ người dùng
M1 (PR #174); PoC-6 iPhone/Android; DEP-02 (VPS/domain/Cloudflare); CR-002; CR-006 trước PAY-01; SePay; ngân sách AI; `npm audit` 3 Moderate (mặc định chấp nhận) và bỏ `wasm-unsafe-eval` khỏi CSP (mặc định bỏ); gỡ SQL Server/SSMS + pagefile sang E:; mở session S19 (ảnh đồng hồ mô phỏng + công khai); mốc QA; kiểm đề cương xem có bắt buộc app mobile (hiện chốt Responsive Web/PWA, ADR-P01).

## Việc đầu tiên của session mới
`git fetch -q`; `gh pr list --state open` (lệnh dài chạy nền); `list_sessions {limit:10}`; rồi làm "Việc kế tiếp". Còn: đọc `docs/plan/orchestration-v0.1.md` §3-§4 và `docs/plan/STATE.md`.
