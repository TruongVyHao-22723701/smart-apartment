# Quy trình điều phối nhiều session v0.1 (D-119)

**Ngày:** 05/11/2026 · **Áp dụng:** Claude Code trong repo này. Codex làm theo `docs/handoff/codex/queue-*.md`.
Quy tắc chung vẫn ở `AGENTS.md`. Tệp này chỉ quy định cách chia session, chọn model và bàn giao.

## 1. Vai trò

| Vai | Ai | Nhiệm vụ |
|---|---|---|
| Nguồn sự thật | `docs/plan/STATE.md` + danh sách PR (`gh pr list`) | Mỗi session cập nhật STATE một dòng khi xong hoặc bàn giao; lịch sử ghi `state-history.md` |
| **Session điều phối** (một cái duy nhất) | Session tên `coordinator` (Sonnet, medium) | Đọc STATE + PR, mở session cho việc đã đủ phụ thuộc, merge theo D-110, ghi CR/plan, báo người dùng việc cần làm. Người dùng gõ "tiếp tục" để chạy một vòng |
| Session làm việc | Một session / một task hoặc lát | Viết brief, code, test, PR, tự merge theo D-110, cập nhật STATE, dừng |
| Subagent trong session | `haiku-scout`, `sonnet-engineer`, `opus-architect` | Đọc tệp lớn, việc kỹ thuật tách được, review rủi ro cao; kết quả trả về chính session đó |

## 2. Khi nào tách song song

Tách thành session riêng khi đủ **cả bốn**: phụ thuộc trong plan §6/§7 đã merge; không chung module/tệp sở hữu với session đang chạy;
không cần kết quả của nhau; tự kết thúc bằng PR riêng. **Tối đa 3 session do Claude tự mở chạy cùng lúc (D-129; D-120 đặt 2, thay mức 4 của D-119).** Trần này chỉ áp cho việc Claude tự điều phối: session người dùng tự mở không bị giới hạn và không tính vào trần. Trước khi mở task mới, `list_sessions {linked:true}`; đủ 3 session do Claude mở đang chạy thì chờ. Bàn giao một đổi một cho cùng task luôn được phép. Người dùng tự mở nhiều session thì tự chịu trách nhiệm về tải: mỗi session thêm ~80K token nền và cùng dùng một quota Pro; vẫn theo luật một worktree/nhánh cho mỗi task.
Điểm nóng dùng chung (`app.module.ts`, `platform/db/schema.ts`, `openapi.json`, `apps/web/src/api/schema.ts`, `apps/web/src/App.tsx`,
`db/seed/data.mjs`, `tests/authz/fixtures`): rebase và sinh lại, không merge tay; migration đổi tên timestamp sau migration mới nhất của `main`.

**Không báo ngược:** mọi session do Claude mở phải được **detach ngay** (`mcp__ccd_session_mgmt__detach_session`) để không đánh thức
session mẹ (tốn usage). Theo dõi qua STATE và PR, không qua thông báo.

## 3. Chọn model và effort

| Loại việc | Model | Effort | Ghi chú |
|---|---|---|---|
| Đọc, tìm, tóm tắt, kiểm kê, việc lặp | `claude-haiku-5-5` (subagent `haiku-scout`) | low | Không quyết định kiến trúc |
| Điều phối, brief, CR/tài liệu, lát CRUD thường (S02–S05, S09–S11, S13–S15, S17–S19, S01-4, L0B, DEP thường) | `claude-sonnet-5-5` | medium | Mặc định |
| Lát tiền/nhất quán/bảo mật (S06, S07, S08, S12-2, S14-3, S16, CR auth, PAY-LIVE, DEP bảo mật) | `claude-sonnet-5-5` | high | Bắt buộc review `opus-architect` |
| Quyết định kiến trúc, phân tích bảo mật, review lát rủi ro, sau 2 lần Sonnet thất bại có bằng chứng | `claude-opus-5-5` (subagent `opus-architect`) | high | Không dùng cho việc thường |

Session chính luôn là Sonnet; Opus chỉ qua subagent `opus-architect` hoặc session do người dùng tự chọn (D-120). `start_session` nhận `model` và `effort` (không cao hơn session gọi). Session điều phối chọn theo bảng; ghi model vào tiêu đề brief. Prompt mở session nêu tên skill ở dòng đầu: lát S02…S19 → "Dùng skill `implement-business-slice`"; cuối task → `session-retro` (skill không tự chạy chắc chắn, nên phải nhắc).

## 4. Tự bàn giao khi ngữ cảnh lớn

Hook `.claude/hooks/context_guard.py` (PostToolUse, chỉ sau Bash|PowerShell|Agent để giảm độ trễ khởi động Python) đo ngữ cảnh từ transcript. Mốc **220k**: nhắc chuẩn bị (một lần). Mốc **250k** (D-120): chèn lệnh bàn giao (tiếp task đang dở, hoặc mở MỘT task kế tiếp nếu task đã xong và còn chỗ trong trần 3 session),
nhắc lại mỗi 5 lần gọi công cụ. Hook chỉ chèn văn bản; model tự gọi `start_session` (hook không gọi được công cụ). Ngưỡng đổi bằng `env` trong `.claude/settings.json`. Lưới an toàn: `CLAUDE_CODE_AUTO_COMPACT_WINDOW=400000`
(chỉ tự nén ở ~368k nếu bàn giao thất bại; bàn giao ở 250k đến trước nên bình thường không nén). Sonnet 5.5 có cửa sổ 1M, nên 250k là ngưỡng tiết kiệm usage, không phải giới hạn kỹ thuật.

Khi nhận lệnh bàn giao, session làm đúng thứ tự:
1. Xong bước nguyên tử đang làm; commit + push nhánh (mở draft PR nếu chưa có).
2. Viết `docs/plan/handoff-<task>.md` (≤ 2 trang: trạng thái, tệp + mục cần đọc, bước tiếp, câu hỏi mở, lệnh kiểm), commit + push.
3. `mcp__ccd_session__start_session`: `initiation` "user_asked" (được phép sẵn theo D-119), `context` "fresh", `use_worktree` true,
   `source_branch` = nhánh hiện tại, cùng `model`/`effort`, prompt = "Dùng skill `implement-business-slice`. Tiếp tục <task> theo `docs/plan/handoff-<task>.md`; đẩy về nhánh
   `<nhánh>` bằng `git push origin HEAD:<nhánh>` để giữ PR".
4. `mcp__ccd_session_mgmt__detach_session` session mới.
5. Sửa một dòng STATE ("<task>: bàn giao sang session <tên>"), rồi **dừng**.

Session điều phối cũng tự bàn giao như vậy; handoff của nó là `docs/plan/handoff-coordinator.md`.
Riêng coordinator bàn giao sớm hơn, ở **200k** (không chờ 250k), vì nhiều call nhỏ nhân với ngữ cảnh lớn là nguồn tốn usage chính (`docs/plan/usage-analysis-13-11.md`). Kiểm PR bằng một lệnh `bash scripts/pr_status.sh` thay vì `gh pr view` từng PR; xung đột `state-history.md`/`lessons.md` đã tự gộp (`merge=union`), `check.ps1` báo migration cũ hơn `origin/main`.

## 5. Giới hạn đã biết

- `message.usage` trong transcript không có trong tài liệu hook (quan sát được 05/11/2026); nếu định dạng đổi, hook ước lượng theo kích thước tệp.
- Session đã chạy trước khi PR này merge không có hook (cấu hình đọc khi session khởi động).
- Session do người dùng tự mở cũng có hook (cấu hình nằm ở repo), nhưng chỉ bàn giao được khi công cụ `start_session` có trong session đó.
