# Đánh giá lại nhận xét của Codex về 5 nguồn skill/agent — v0.1

**Trạng thái:** DRAFT — PROPOSAL · **Ngày kiểm:** 19/10/2026 · Không cài, không chạy script bên ngoài.
Bổ sung cho [skill-candidates-v0.1.md](skill-candidates-v0.1.md). Bản tải về để đọc nằm ở scratchpad của phiên, không đưa vào repo.

## 1. Đã kiểm chứng (FACT, đọc trực tiếp qua `gh api`)

| Nguồn (phiên bản) | Nhận xét của Codex | Kết quả kiểm |
|---|---|---|
| `davila7/claude-code-templates@69a7fa9` senior-architect, senior-fullstack | 6 script có `analyze()` rỗng, luôn báo success | **Đúng**. Hai script khác nhau chỉ ở tên lớp/chuỗi mô tả. **Codex còn nói nhẹ**: 6 file `references/*.md` (~1,6 KB mỗi file) cũng là placeholder ("Pattern 1", "Benefit 1", "Tool 1: Purpose"). Cả hai skill là khung sinh tự động, không có nội dung chuyên môn |
| cùng commit, `memory-integration.json` | `npx -y`, không pin phiên bản, không đặt đường dẫn lưu | **Đúng**: `npx -y @modelcontextprotocol/server-memory`, không có `MEMORY_FILE_PATH`. `-y` + không pin trái quy tắc `skill-router` §3 |
| cùng commit, `prompt-engineer.md` | Có ích khi đã có prompt/model/bộ test | **Đúng**; agent ~20 KB, mặc định hỏi yêu cầu rồi A/B test — chưa có đối tượng để áp dụng (External LLM tắt L0, nhà cung cấp chưa duyệt, D-053) |
| `affaan-m/ECC@76aaa77` (MIT) | Lấy chọn lọc security-review, verification-loop | **Đúng**, nhưng quy mô cần nói rõ: 4.621 file, 311 skill, 71 agent, có hooks. `security-review` (511 dòng) gắn Next.js/Supabase/JWT localStorage; `verification-loop` (135 dòng) là npm build/lint/test, coverage 80 %, grep `sk-`/`console.log` |

## 2. Chỗ tôi không đồng ý hoặc cần sửa

1. **`verification-loop` phần lớn đã có.** `scripts/check.ps1` đã chạy doc-trace-lint + declog check + secret scan (và dùng cho pre-commit). Tạo thêm một skill sẽ trùng. Phần còn thiếu chỉ là **quy ước báo cáo bằng chứng** (PASS / FAIL / NOT RUN / N/A, phiên bản kiểm, giới hạn) → đưa vào `skill-router` §7 hoặc ứng viên `ba-task-runner` (#4 trong skill-candidates). Phần build/typecheck/test: viết khi có code (YAGNI), không viết trước.
2. **Checklist bảo mật không nên chép quy tắc nghiệp vụ vào skill.** Codex đề xuất đưa "quyền theo căn/tòa, maker-checker, idempotency, QR, Kill Switch" vào skill. Điều này trái nguyên tắc §3.2 của skill-candidates ("skill không chứa D-xxx") và tạo **nguồn sự thật thứ hai dễ lệch** — đúng rủi ro Codex dùng để bác memory. Cách đúng: skill chứa *câu hỏi kiểm* + trỏ ID (SRS FR/BR, ADR-P04, D-050…), không chép nội dung.
3. **Sai nhãn trạng thái.** Codex viết "AI Kill Switch theo quyết định đã duyệt". Cần tách hai lớp: **vai trò** Kill Switch (D-050) đã APPROVED qua D-053 (ADR-P15 §2.2); **FR Kill Switch** không thuộc D-053 và nay là FR-AI-16 do CR-001 thêm (USER DECISION D-074, chưa Gate 3). Ghi gộp thành "quy tắc đã duyệt" là không chính xác. *(đính chính 19/10/2026)*
4. **Bỏ qua bằng chứng sẵn có.** `docs/audit/01-findings.md` đã có 29 finding thật (AF-001…004 P1 về tiền/phân quyền/tách quyền; AF-014 BOLA; AF-015 tách quyền). Checklist nên **rút từ các nhóm lỗi đã xảy ra** này (đúng nguyên tắc "chỉ đóng gói cái đã gây lỗi"), dùng OWASP ASVS 5.0 / API Security Top 10 làm khung chung thay cho ví dụ Next.js/Supabase của ECC.
5. **Senior-architect/fullstack: bác hẳn**, không phải "không thêm bản này". Không có nội dung để học.
6. **Memory:** đồng ý chưa thêm; lý do mạnh hơn Codex nêu — dự án đã có **ba** nơi lưu ngữ cảnh (decision-log, checkpoint/STATE.md, auto-memory của Claude Code). Thêm thứ tư làm tăng lệch.

## 3. Khuyến nghị (PROPOSAL)

| # | Việc | Mức | Khi nào |
|---|---|---|---|
| 1 | Không cài nguồn nào trong 5 nguồn | AUTO | Ngay |
| 2 | Thêm quy ước báo cáo bằng chứng vào `skill-router` §7 (vài dòng) | AUTO | **Đã làm** 19/10/2026 |
| 3 | Skill `design-security-review`: checklist câu hỏi rút từ AF-001…029 + ASVS 5.0/API Top 10, trỏ ID chứ không chép quy tắc | PROPOSE | Sau khi xử lý xong audit TASK-007 |
| 4 | Prompt eval (baseline, bộ test cố định, không log PII) | — | Khi duyệt nhà cung cấp LLM/Payload Policy |

## Checkpoint

- **Xong:** kiểm chứng 5 nguồn ở đúng commit; đối chiếu với `check.ps1`, skill-router, skill-candidates, decision-log, audit.
- **Quyết định:** USER DECISION 19/10/2026: thêm quy ước PASS/FAIL/NOT RUN/N/A vào `skill-router` §7 (đã làm, `check.ps1` PASS). Các mục khác vẫn là PROPOSAL.
- **Câu hỏi mở:** ~~CLAUDE.md ghi "TASK-007 has not started"~~ — đã sửa 19/10/2026 trong CLAUDE.md và AGENTS.md theo D-058 (TASK-007 đã bắt đầu ở mức thiết kế DRAFT, chưa có mã).
- **Bước tiếp:** mục 3 sau khi xử lý xong audit TASK-007.
