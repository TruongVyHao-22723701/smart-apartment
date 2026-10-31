#!/usr/bin/env python3
"""Chặn `git checkout` / `git switch` trong worktree còn thay đổi chưa commit.

Dùng làm PreToolUse hook (Bash, PowerShell) trong .claude/settings.json: đọc JSON từ stdin,
mã thoát 2 = chặn lệnh, thông báo ở stderr được trả cho Claude.
Lý do: nhiều session/Codex dùng chung các worktree; đổi nhánh ở worktree "bẩn" có thể phá
việc đang dở của session khác (sự cố 31/10/2026 ở SmartApartment-review-l0a-10).

Chạy tay:
  python .claude/hooks/worktree_guard.py --free    liệt kê worktree sạch (bỏ worktree Codex), nhánh đã nằm trong origin/main
"""
import json
import re
import subprocess
import sys

GIT_SWITCH = re.compile(r"\bgit\s+(?:-C\s+(\"[^\"]+\"|'[^']+'|\S+)\s+)?(checkout|switch)\b")
CD = re.compile(r"(?:^|[;&|]\s*|\n\s*)(?:cd|Set-Location|sl|pushd)\s+(\"[^\"]+\"|'[^']+'|[^\s;&|]+)", re.I)


def unquote(p):
    return p.strip().strip("\"'")


def to_native(p):
    # Git Bash: /e/foo -> E:/foo (Python trên Windows không hiểu /e/)
    m = re.match(r"^/([a-zA-Z])(/.*)?$", p)
    if m and sys.platform.startswith("win"):
        return f"{m.group(1).upper()}:{m.group(2) or '/'}"
    return p


def git(dir_, *args):
    return subprocess.run(["git", "-C", dir_, *args], capture_output=True, text=True, encoding="utf-8")


def target_dir(cmd, cwd):
    m = GIT_SWITCH.search(cmd)
    if m.group(1):
        return to_native(unquote(m.group(1)))
    cds = [c for c in CD.finditer(cmd[: m.start()])]
    return to_native(unquote(cds[-1].group(1))) if cds else cwd


def guard():
    try:
        data = json.load(sys.stdin)
    except ValueError:
        return 0
    cmd = (data.get("tool_input") or {}).get("command") or ""
    if "checkout" not in cmd and "switch" not in cmd:
        return 0
    if not GIT_SWITCH.search(cmd):
        return 0
    d = target_dir(cmd, data.get("cwd") or ".")
    st = git(d, "status", "--porcelain")
    if st.returncode != 0 or not st.stdout.strip():
        return 0
    branch = git(d, "branch", "--show-current").stdout.strip() or "(detached)"
    files = st.stdout.strip().splitlines()
    sys.stderr.write(
        f"worktree_guard: CHẶN đổi nhánh ở {d} (nhánh {branch}): còn {len(files)} thay đổi chưa commit, "
        f"có thể là việc dở của session/Codex khác: {', '.join(f[3:] for f in files[:5])}"
        f"{' …' if len(files) > 5 else ''}.\n"
        "Không stash/commit hộ. Dùng worktree khác: `python .claude/hooks/worktree_guard.py --free` "
        "(hoặc `git worktree add`). Nếu chính bạn tạo các thay đổi này, commit trước rồi đổi nhánh.\n"
    )
    return 2


def free():
    out = git(".", "worktree", "list", "--porcelain").stdout
    entries, cur = [], {}
    for ln in out.splitlines() + [""]:
        if not ln:
            if cur:
                entries.append(cur)
            cur = {}
        elif " " in ln:
            k, v = ln.split(" ", 1)
            cur[k] = v
        else:
            cur[ln] = True
    found = 0
    for i, e in enumerate(entries):
        p = e.get("worktree")
        if i == 0 or not p or e.get("prunable"):
            continue  # bỏ checkout chính (Codex dùng) và worktree đã mất thư mục
        br = e.get("branch", "(detached)").replace("refs/heads/", "")
        if br.startswith("codex/"):
            continue  # worktree của Codex: không dùng
        if git(p, "status", "--porcelain").stdout.strip():
            continue
        if git(p, "merge-base", "--is-ancestor", "HEAD", "origin/main").returncode != 0:
            continue  # còn commit chưa vào main
        print(f"{p}\t{br}")
        found += 1
    if not found:
        print("Không có worktree sạch đã merge; dùng `git worktree add` (ổ đĩa ít chỗ: dọn worktree cũ trước).")
    return 0


if __name__ == "__main__":
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")
    sys.exit(free() if "--free" in sys.argv else guard())
