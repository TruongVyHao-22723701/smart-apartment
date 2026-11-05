#!/usr/bin/env python3
"""Nhắc session tự bàn giao khi ngữ cảnh lớn (D-119, docs/plan/orchestration-v0.1.md §4).

PostToolUse hook: đọc JSON từ stdin, lấy `transcript_path`, đọc `message.usage` của lượt assistant
gần nhất (input + cache_read + cache_creation = kích thước ngữ cảnh hiện tại). `message.usage`
không có trong tài liệu hook (đã quan sát được ngày 05/11/2026); nếu không đọc được thì ước lượng
theo kích thước tệp transcript, và không bao giờ chặn công cụ (luôn thoát 0).

Ngưỡng (biến môi trường, đặt trong .claude/settings.json "env"):
  SA_HANDOFF_TOKENS   mặc định 250000: bàn giao ngay (D-120; hook chỉ chèn văn bản nhắc, model tự gọi start_session)
  SA_HANDOFF_WARN     mặc định 220000: chuẩn bị (một lần)
  SA_HANDOFF_EVERY    mặc định 5: nhắc lại sau mỗi N lần gọi công cụ khi đã vượt ngưỡng
Chạy tay: python .claude/hooks/context_guard.py --size <transcript.jsonl>
"""
import json
import os
import sys
import tempfile

HANDOFF = int(os.environ.get("SA_HANDOFF_TOKENS", "250000"))
WARN = int(os.environ.get("SA_HANDOFF_WARN", "220000"))
EVERY = max(1, int(os.environ.get("SA_HANDOFF_EVERY", "5")))
TAIL_BYTES = 2_000_000


def context_tokens(path):
    """Kích thước ngữ cảnh của lượt assistant cuối; None nếu không đọc được."""
    try:
        size = os.path.getsize(path)
        with open(path, "rb") as f:
            f.seek(max(0, size - TAIL_BYTES))
            lines = f.read().decode("utf-8", "ignore").splitlines()
    except OSError:
        return None
    for line in reversed(lines):
        if '"usage"' not in line or '"assistant"' not in line:
            continue
        try:
            usage = json.loads(line)["message"]["usage"]
        except (ValueError, KeyError, TypeError):
            continue
        return (
            usage.get("input_tokens", 0)
            + usage.get("cache_read_input_tokens", 0)
            + usage.get("cache_creation_input_tokens", 0)
        )
    # Dự phòng thô: ~4 byte JSONL mỗi token ngữ cảnh (transcript chứa cả siêu dữ liệu nên ước lượng cao).
    return size // 12 if size else None


def state_file(session_id):
    safe = "".join(c for c in session_id if c.isalnum() or c in "-_")[:80] or "unknown"
    return os.path.join(tempfile.gettempdir(), f"sa-context-guard-{safe}.json")


def load_state(path):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {"calls_over": 0, "warned": False}


def message(tokens, level):
    k = tokens // 1000
    if level == "warn":
        return (
            f"[context-guard] Ngữ cảnh ≈ {k}k token (ngưỡng bàn giao {HANDOFF // 1000}k). "
            "Chuẩn bị bàn giao: giữ ghi chú tiến độ, commit việc đã xong, tránh đọc tệp lớn. "
            "Quy trình: docs/plan/orchestration-v0.1.md §4."
        )
    return (
        f"[context-guard] Ngữ cảnh ≈ {k}k token ≥ {HANDOFF // 1000}k: BÀN GIAO NGAY theo "
        "docs/plan/orchestration-v0.1.md §4 (D-119): (1) xong bước nguyên tử đang làm, commit + push nhánh; "
        "(2) viết docs/plan/handoff-<task>.md ≤ 2 trang (trạng thái, tệp + mục cần đọc, bước tiếp, câu hỏi mở); "
        "(3) mcp__ccd_session__start_session: initiation user_asked, context fresh, use_worktree true, "
        "source_branch = nhánh hiện tại, cùng model/effort, prompt = 'Tiếp tục <task> theo docs/plan/handoff-<task>.md; "
        "push về nhánh <nhánh> bằng git push origin HEAD:<nhánh>'; (4) mcp__ccd_session_mgmt__detach_session session mới; "
        "(5) cập nhật một dòng docs/plan/STATE.md rồi DỪNG, không làm thêm việc. "
        "Nếu task đã xong (PR merge, không còn bước): thay (2)-(3) bằng mở session fresh cho MỘT task kế tiếp chưa bị chặn "
        "trong STATE, đúng brief, không mở rộng phạm vi. Trần D-120 chỉ áp cho session do Claude tự mở: trước khi mở task MỚI, gọi "
        "mcp__ccd_session_mgmt__list_sessions {linked:true}; nếu đã có 2 session do Claude mở đang chạy (không tính session này, "
        "không tính session người dùng tự mở) thì chỉ ghi handoff + STATE rồi dừng, KHÔNG mở task mới. "
        "Bàn giao thay chính session này cho CÙNG task (một đổi một) luôn được phép. Không tự nén ngữ cảnh. "
        "Prompt session mới nêu skill: lát S02…S19 dùng implement-business-slice; task xong thì chạy session-retro (bàn giao giữa chừng: chưa chạy)."
    )


def main():
    if len(sys.argv) == 3 and sys.argv[1] == "--size":
        print(context_tokens(sys.argv[2]))
        return
    try:
        data = json.load(sys.stdin)
    except ValueError:
        return
    path = data.get("transcript_path")
    if not path:
        return
    tokens = context_tokens(path)
    if tokens is None or tokens < WARN:
        return
    sf = state_file(str(data.get("session_id", "")))
    st = load_state(sf)
    out = None
    if tokens >= HANDOFF:
        if st["calls_over"] % EVERY == 0:
            out = message(tokens, "handoff")
        st["calls_over"] += 1
    elif not st["warned"]:
        out = message(tokens, "warn")
        st["warned"] = True
    try:
        with open(sf, "w", encoding="utf-8") as f:
            json.dump(st, f)
    except OSError:
        pass
    if out:
        print(json.dumps({"hookSpecificOutput": {"hookEventName": "PostToolUse", "additionalContext": out}}))  # ASCII escapes: Windows stdout may be cp1252


if __name__ == "__main__":
    try:
        main()
    except Exception:  # noqa: BLE001 — hook không bao giờ được làm hỏng lượt gọi công cụ
        pass
