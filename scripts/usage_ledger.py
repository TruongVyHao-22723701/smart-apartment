#!/usr/bin/env python3
"""Usage ledger cho các session Claude Code của dự án (chỉ đọc transcript, không gửi gì ra ngoài).

Đọc ~/.claude/projects/*SmartApartment*/*.jsonl và in, mỗi session: model, số call, ngữ cảnh đầu/TB/tối đa,
cache-read và output (triệu/nghìn token), số lỗi tool, số lần gọi start_session, thời lượng, nhánh.
Chi phí chỉ in khi có giá (--price-in/--price-cache/--price-out, USD mỗi triệu token) và luôn ghi là
"quy đổi API", KHÔNG phải quota Claude Pro (quota tính theo cửa sổ 5 giờ/tuần, xem get_usage).

Ví dụ:
  python scripts/usage_ledger.py --top 10
  python scripts/usage_ledger.py --session b66b744d --errors
  python scripts/usage_ledger.py --prs                 # ghép PR đã merge theo tên nhánh (cần gh)
  python scripts/usage_ledger.py --session ba48c755 --append docs/plan/usage-ledger.md
Số test đạt không đọc được ổn định từ transcript: lấy từ PR (mục Validation), không ước lượng ở đây.
"""
import argparse
import collections
import glob
import json
import os
import re
import subprocess
import sys
from datetime import datetime


def parse_ts(s):
    try:
        return datetime.fromisoformat(s.replace("Z", "+00:00"))
    except (ValueError, AttributeError):
        return None


def tool_text(block):
    t = block.get("content")
    if isinstance(t, list):
        t = " ".join(x.get("text", "") for x in t if isinstance(x, dict))
    return re.sub(r"\s+", " ", t or "")[:110]


def analyze(path):
    r = dict(file=path, sid=os.path.basename(path)[:8], calls=0, ctx=[], cache_read=0, cache_create=0, out=0,
             errors=collections.Counter(), spawn=0, models=collections.Counter(), branch="", cwd="",
             t0=None, t1=None)
    names = {}
    with open(path, encoding="utf-8", errors="ignore") as f:
        for line in f:
            try:
                d = json.loads(line)
            except ValueError:
                continue
            ts = parse_ts(d.get("timestamp"))
            if ts:
                r["t0"] = r["t0"] or ts
                r["t1"] = ts
            r["branch"] = r["branch"] or d.get("gitBranch", "")
            r["cwd"] = r["cwd"] or d.get("cwd", "")
            m = d.get("message")
            if not isinstance(m, dict):
                continue
            content = m.get("content")
            if d.get("type") == "assistant" and "usage" in m:
                u = m["usage"]
                c = u.get("input_tokens", 0) + u.get("cache_read_input_tokens", 0) + u.get("cache_creation_input_tokens", 0)
                r["calls"] += 1
                r["ctx"].append(c)
                r["cache_read"] += u.get("cache_read_input_tokens", 0)
                r["cache_create"] += u.get("cache_creation_input_tokens", 0)
                r["out"] += u.get("output_tokens", 0)
                r["models"][m.get("model", "?")] += 1
            if isinstance(content, list):
                for b in content:
                    if b.get("type") == "tool_use":
                        names[b.get("id")] = b.get("name", "?")
                        if "start_session" in b.get("name", ""):
                            r["spawn"] += 1
                    elif b.get("type") == "tool_result" and b.get("is_error"):
                        r["errors"][names.get(b.get("tool_use_id"), "?") + " | " + tool_text(b)] += 1
    return r


def fmt(r, price):
    n = r["calls"]
    if not n:
        return None
    dur = f"{int((r['t1'] - r['t0']).total_seconds() // 60)}m" if r["t0"] and r["t1"] else "?"
    model = r["models"].most_common(1)[0][0].replace("claude-", "")
    row = (f"{r['sid']} | {model} | calls {n} | ctx đầu {r['ctx'][0] // 1000}k / TB {sum(r['ctx']) // n // 1000}k / max "
           f"{max(r['ctx']) // 1000}k | cache-read {r['cache_read'] / 1e6:.1f}M | out {r['out'] // 1000}k | "
           f"lỗi {sum(r['errors'].values())} | start_session {r['spawn']} | {dur} | {r['branch'] or '-'}")
    if price:
        pin, pc, pout = price
        usd = (r["ctx"][0] * 0 + (r["cache_create"]) * pin + r["cache_read"] * pc + r["out"] * pout) / 1e6
        row += f" | ≈${usd:.2f} quy đổi API (không phải quota Pro)"
    return row


def merged_prs():
    try:
        out = subprocess.run(["gh", "pr", "list", "--state", "merged", "--limit", "100", "--json", "number,headRefName"],
                             capture_output=True, text=True, timeout=60).stdout
        return {p["headRefName"]: p["number"] for p in json.loads(out)}
    except (OSError, ValueError, subprocess.SubprocessError):
        return {}


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--projects", default=os.path.expanduser("~/.claude/projects"))
    ap.add_argument("--glob", default="*SmartApartment*", help="mẫu thư mục project")
    ap.add_argument("--session", help="tiền tố id session")
    ap.add_argument("--top", type=int, default=15, help="số session lớn nhất (theo cache-read)")
    ap.add_argument("--errors", action="store_true", help="liệt kê loại lỗi tool")
    ap.add_argument("--prs", action="store_true", help="ghép PR đã merge theo tên nhánh")
    ap.add_argument("--append", help="thêm các dòng vào tệp Markdown này")
    ap.add_argument("--price-in", type=float)
    ap.add_argument("--price-cache", type=float)
    ap.add_argument("--price-out", type=float)
    a = ap.parse_args()
    price = (a.price_in, a.price_cache, a.price_out) if None not in (a.price_in, a.price_cache, a.price_out) else None
    files = glob.glob(os.path.join(a.projects, a.glob, "*.jsonl"))
    if a.session:
        files = [f for f in files if os.path.basename(f).startswith(a.session)]
    rows = [r for r in (analyze(f) for f in files) if r["calls"]]
    rows.sort(key=lambda r: r["cache_read"], reverse=True)
    prs = merged_prs() if a.prs else {}
    lines = []
    for r in rows[: a.top]:
        line = fmt(r, price)
        if prs and r["branch"] in prs:
            line += f" | PR #{prs[r['branch']]} merged"
        lines.append(line)
        if a.errors:
            for k, v in r["errors"].most_common(8):
                lines.append(f"    {v}× {k}")
    out = "\n".join(lines) or "Không tìm thấy session."
    sys.stdout.buffer.write((out + "\n").encode("utf-8"))
    if a.append and lines:
        stamp = datetime.now().strftime("%d/%m/%Y")
        with open(a.append, "a", encoding="utf-8") as f:
            for line in lines:
                if not line.startswith("    "):
                    f.write(f"- {stamp} · {line}\n")


if __name__ == "__main__":
    main()
