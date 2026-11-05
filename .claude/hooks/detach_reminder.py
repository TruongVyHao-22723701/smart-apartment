#!/usr/bin/env python3
"""PostToolUse hook for mcp__ccd_session__start_session (D-119/D-120).

Chỉ nhắc, không chặn: sau khi mở session mới, nhắc gọi detach_session cho session đó để nó
không là session con liên kết. Hook không bao giờ làm hỏng lượt gọi công cụ.
"""
import json
import sys

MSG = (
    "[detach-reminder] Vừa mở session mới. Gọi NGAY mcp__ccd_session_mgmt__detach_session với "
    "session_id của session đó (docs/plan/orchestration-v0.1.md, D-119): chỉ session đã mở mới tách được, "
    "nếu để sót session con sẽ bị lồng dưới session này. Không tính task nếu start_session báo lỗi/chưa khởi chạy."
)

if __name__ == "__main__":
    try:
        sys.stdin.read()
        print(json.dumps({"hookSpecificOutput": {"hookEventName": "PostToolUse", "additionalContext": MSG}}))
    except Exception:  # noqa: BLE001
        pass
