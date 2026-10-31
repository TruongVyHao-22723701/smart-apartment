#!/usr/bin/env python3
"""Trạng thái một vòng review theo docs/reviews/_template.md và cổng merge của PR.

  python .claude/skills/review-cycle/scripts/review_status.py docs/reviews/claude-l0b-2.md [--pr 70]

Đọc ba bảng Findings / Author response / Re-check (khớp theo cột ID), in:
số finding theo mức, hàng thiếu trả lời, hàng thiếu re-check, High/Medium còn mở, SHA đã review.
Với --pr: trạng thái PR, head SHA, CI của head (gh CLI). Mã thoát 0 = đủ điều kiện merge, 1 = chưa.
Chỉ đọc, không sửa tệp, không merge.
"""
import argparse
import json
import re
import subprocess
import sys


def table(lines, heading):
    """Trả các hàng (list ô) của bảng đầu tiên sau tiêu đề bắt đầu bằng `heading`."""
    rows, inside = [], False
    for ln in lines:
        if ln.startswith("## "):
            if inside:
                break
            inside = ln[3:].strip().lower().startswith(heading)
            continue
        if inside and ln.lstrip().startswith("|"):
            cells = [c.strip() for c in re.split(r"(?<!\\)\|", ln.strip().strip("|"))]
            if cells and not set(cells[0]) <= set("-: ") and cells[0].lower() != "id":
                rows.append(cells)
    return rows


def rid(cell):
    m = re.match(r"([A-Za-z][\w-]*\d+)", cell)
    return m.group(1) if m else cell


def gh_json(args):
    r = subprocess.run(["gh", *args], capture_output=True, text=True, encoding="utf-8")
    return json.loads(r.stdout) if r.returncode == 0 and r.stdout.strip() else None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("review")
    ap.add_argument("--pr", type=int)
    a = ap.parse_args()
    for s in (sys.stdout, sys.stderr):
        if hasattr(s, "reconfigure"):
            s.reconfigure(encoding="utf-8")
    lines = open(a.review, encoding="utf-8").read().splitlines()

    findings = {rid(r[0]): (r[1] if len(r) > 1 else "") for r in table(lines, "findings")}
    answers = {rid(r[0]): (r[1] if len(r) > 1 else "") for r in table(lines, "author response")}
    rechecks = {rid(r[0]): (r[1] if len(r) > 1 else "") for r in table(lines, "re-check")}
    # finding mới do reviewer thêm ở bảng Re-check (vd "L13-07 (mới) | Low, mở")
    for k, v in rechecks.items():
        if k not in findings and re.search(r"high|medium|low", v, re.I):
            findings[k] = v

    sev = {s: [k for k, v in findings.items() if v.lower().startswith(s)] for s in ("high", "medium", "low")}

    def closed(k):
        v = rechecks.get(k, "").upper()
        return v.startswith("YES") or "ĐÃ SỬA" in v

    # finding mới ở bảng Re-check đã sửa thì không cần hàng Author response
    no_answer = [k for k in findings if not answers.get(k) and not (k not in answers and closed(k))]
    no_recheck = [k for k in findings if not rechecks.get(k)]

    open_hm = [k for k in sev["high"] + sev["medium"] if not closed(k)]
    shas = re.findall(r"`[\w./-]+@([0-9a-f]{7,40})`", "\n".join(lines))

    print(f"Tệp: {a.review}")
    print(f"Finding: High {len(sev['high'])} · Medium {len(sev['medium'])} · Low {len(sev['low'])} (tổng {len(findings)})")
    print(f"SHA đã review/re-check: {', '.join(dict.fromkeys(shas)) or 'KHÔNG GHI (bắt buộc)'}")
    print(f"Thiếu Author response: {', '.join(no_answer) or 'không'}")
    print(f"Thiếu Re-check: {', '.join(no_recheck) or 'không'}")
    print(f"High/Medium còn mở: {', '.join(open_hm) or 'không'}")
    ok = not no_answer and not no_recheck and not open_hm and bool(shas)

    if a.pr:
        pr = gh_json(["pr", "view", str(a.pr), "--json", "state,headRefOid,headRefName,mergeable"])
        if not pr:
            print("PR: không đọc được (gh)")
            ok = False
        else:
            head = pr["headRefOid"]
            runs = gh_json(["run", "list", "--branch", pr["headRefName"], "--limit", "5",
                            "--json", "headSha,status,conclusion,event"]) or []
            ci = next((r for r in runs if r["headSha"] == head), None)
            ci_s = f"{ci['status']}/{ci['conclusion'] or '-'}" if ci else "chưa có run"
            print(f"PR #{a.pr}: {pr['state']} · {pr['mergeable']} · head {head[:7]} · CI {ci_s}")
            if shas and not any(head.startswith(s) for s in shas):
                print("  Lưu ý: head khác SHA đã re-check; xem diff sau re-check trước khi merge.")
            ok = ok and pr["state"] == "OPEN" and bool(ci) and ci["conclusion"] == "success"
    print("KẾT LUẬN:", "ĐỦ ĐIỀU KIỆN MERGE (ai merge: theo AGENTS.md § Active constraints)" if ok else "CHƯA ĐỦ")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
