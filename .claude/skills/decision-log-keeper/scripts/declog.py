#!/usr/bin/env python3
"""Quản lý research/decision-log.md một cách an toàn (không thay chuỗi mù).

Lệnh:
  declog.py next D|A                         in ID kế tiếp (ví dụ D-034)
  declog.py add-decision --text T --label L [--source S] [--note N] [--id D-034]
  declog.py add-assumption --text T --status S [--id A19]
  declog.py add-log --text T [--date dd/mm/yyyy]
  declog.py supersede A12 --by D-017         gạch bỏ giả định và ghi ĐÃ THAY/ĐÃ CHỐT
  declog.py check                            kiểm tra bảng và ID
  declog.py show D-101 [A31 ...]             in đúng các dòng có ID đó (không đọc cả log)
  declog.py find TỪ-KHÓA [--full]            liệt kê ID + nhãn + 120 ký tự đầu của dòng khớp

Cấu trúc file mong đợi (theo dự án Smart Apartment): mục "## A." bảng quyết định 5 cột,
"## B." quyết định mở, "## C." bảng giả định 3 cột, "## D." nhật ký (gạch đầu dòng), "## E." ghi chú.
Chèn dòng mới ngay SAU hàng bảng cuối của mục, không để dòng trống chen giữa bảng.
Đường dẫn mặc định: research/decision-log.md (đổi bằng --file).
"""
import argparse
import datetime
import re
import sys
from pathlib import Path

LABELS = ("APPROVED", "USER DECISION", "USER STATEMENT", "USER PREFERENCE", "PROPOSAL", "ASSUMPTION", "AUTO", "SOURCE CLAIM", "ĐÃ")
SEC = {"A": r"^## A\.", "B": r"^## B\.", "C": r"^## C\.", "D": r"^## D\.", "E": r"^## E\."}


def load(path):
    return path.read_text(encoding="utf-8").split("\n")


def save(path, lines):
    path.write_text("\n".join(lines), encoding="utf-8")


def find_sec(lines, key):
    for i, ln in enumerate(lines):
        if re.match(SEC[key], ln):
            return i
    sys.exit(f"Không thấy mục {key} trong file")


def sec_end(lines, start):
    for j in range(start + 1, len(lines)):
        if lines[j].startswith("## "):
            return j
    return len(lines)


def last_table_row(lines, start, end):
    idx = None
    for j in range(start, end):
        if lines[j].lstrip().startswith("|"):
            idx = j
    return idx


def ids(lines, prefix):
    out = []
    for ln in lines:
        m = re.match(rf"^\|\s*{prefix}-?(\d+)\s*\|", ln)
        if m:
            out.append(int(m.group(1)))
    return out


def next_id(lines, kind):
    if kind == "D":
        n = max(ids(lines, "D") or [0]) + 1
        return f"D-{n:03d}"
    n = max(ids(lines, "A") or [0]) + 1
    return f"A{n:02d}"


def clean(s):
    return s.replace("|", "\\|").replace("\n", " ").strip()


def insert_row(lines, key, row):
    s = find_sec(lines, key)
    e = sec_end(lines, s)
    idx = last_table_row(lines, s, e)
    if idx is None:
        sys.exit(f"Mục {key} không có bảng")
    lines.insert(idx + 1, row)


def cols(row):
    return len(re.split(r"(?<!\\)\|", row.strip().strip("|")))


def check(lines):
    errs = []
    for key in ("A", "C"):
        s = find_sec(lines, key)
        e = sec_end(lines, s)
        block = [(j + 1, lines[j]) for j in range(s, e) if lines[j].lstrip().startswith("|")]
        if len(block) < 2:
            continue
        n = cols(block[0][1])
        for no, ln in block[2:]:
            if cols(ln) != n:
                errs.append(f"dòng {no}: số cột {cols(ln)} ≠ {n}")
        # dòng bảng mồ côi (sau dòng trống) trong mục
        prev_blank = False
        started = False
        for j in range(s, e):
            ln = lines[j]
            if ln.lstrip().startswith("|"):
                if started and prev_blank:
                    errs.append(f"dòng {j + 1}: hàng bảng bị dòng trống tách khỏi bảng")
                started = True
                prev_blank = False
            else:
                prev_blank = ln.strip() == "" and started
                if ln.strip() != "" and started:
                    started = False
    for prefix, pat in (("D", r"^\|\s*(D-\d+)\s*\|"), ("A", r"^\|\s*(A\d+)\s*\|")):
        seen = {}
        for j, ln in enumerate(lines, 1):
            m = re.match(pat, ln)
            if m:
                if m.group(1) in seen:
                    errs.append(f"ID {m.group(1)} trùng: dòng {seen[m.group(1)]} và {j}")
                seen[m.group(1)] = j
        nums = sorted(int(re.sub(r"\D", "", k)) for k in seen)
        for a, b in zip(nums, nums[1:]):
            if b != a + 1:
                errs.append(f"{prefix}: ID nhảy từ {a} sang {b}")
    # nhãn
    s = find_sec(lines, "A")
    for j in range(s, sec_end(lines, s)):
        m = re.match(r"^\|\s*(D-\d+)\s*\|.*", lines[j])
        if m:
            cells = re.split(r"(?<!\\)\|", lines[j].strip().strip("|"))
            if len(cells) >= 3 and not any(lab in cells[2] for lab in LABELS):
                errs.append(f"dòng {j + 1}: {m.group(1)} thiếu nhãn (APPROVED/USER DECISION/ASSUMPTION/PROPOSAL...)")
    return errs


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd")
    ap.add_argument("arg", nargs="?")
    ap.add_argument("more", nargs="*")
    ap.add_argument("--full", action="store_true")
    ap.add_argument("--file", default="research/decision-log.md")
    ap.add_argument("--text")
    ap.add_argument("--label")
    ap.add_argument("--source", default="Tin nhắn người dùng")
    ap.add_argument("--note", default="")
    ap.add_argument("--status", default="ASSUMPTION — chờ xác nhận")
    ap.add_argument("--id")
    ap.add_argument("--date")
    ap.add_argument("--by")
    a = ap.parse_args()
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    path = Path(a.file)
    lines = load(path)
    if a.cmd == "next":
        print(next_id(lines, (a.arg or "D").upper()))
    elif a.cmd == "add-decision":
        if not (a.text and a.label):
            sys.exit("Cần --text và --label")
        i = a.id or next_id(lines, "D")
        insert_row(lines, "A", f"| {i} | {clean(a.text)} | {clean(a.label)} | {clean(a.source)} | {clean(a.note)} |")
        save(path, lines)
        print("Đã thêm", i)
    elif a.cmd == "add-assumption":
        if not a.text:
            sys.exit("Cần --text")
        i = a.id or next_id(lines, "A")
        insert_row(lines, "C", f"| {i} | {clean(a.text)} | {clean(a.status)} |")
        save(path, lines)
        print("Đã thêm", i)
    elif a.cmd == "add-log":
        if not a.text:
            sys.exit("Cần --text")
        date = a.date or datetime.date.today().strftime("%d/%m/%Y")
        s = find_sec(lines, "D")
        e = sec_end(lines, s)
        idx = max(j for j in range(s, e) if lines[j].startswith("- "))
        lines.insert(idx + 1, f"- {date} — {a.text.strip()}")
        save(path, lines)
        print("Đã thêm dòng nhật ký")
    elif a.cmd == "supersede":
        if not (a.arg and a.by):
            sys.exit("Cần mã giả định và --by")
        s = find_sec(lines, "C")
        for j in range(s, sec_end(lines, s)):
            m = re.match(rf"^\|\s*({a.arg})\s*\|(.*?)\|(.*)\|\s*$", lines[j])
            if m:
                text = m.group(2).strip()
                if not text.startswith("~~"):
                    text = f"~~{text}~~"
                lines[j] = f"| {a.arg} | {text} | ĐÃ CHỐT thành {a.by} |"
                save(path, lines)
                print("Đã cập nhật", a.arg)
                return
        sys.exit(f"Không thấy {a.arg}")
    elif a.cmd == "show":
        want = {x.upper() for x in [a.arg] + a.more if x}
        if not want:
            sys.exit("Cần ít nhất một ID")
        hits = [ln for ln in lines if (m := re.match(r"^\|\s*(D-\d+|A\d+)\s*\|", ln)) and m.group(1) in want]
        print("\n".join(hits) if hits else "Không thấy")
    elif a.cmd == "find":
        if not a.arg:
            sys.exit("Cần từ khóa")
        kw = " ".join([a.arg] + a.more).lower()
        for ln in lines:
            m = re.match(r"^\|\s*(D-\d+|A\d+)\s*\|", ln)
            if m and kw in ln.lower():
                cells = [c.strip() for c in re.split(r"(?<!\\)\|", ln.strip().strip("|"))]
                label = cells[2] if m.group(1).startswith("D") and len(cells) > 2 else cells[-1]
                print(ln if a.full else f"{m.group(1)} · {label[:40]} · {cells[1][:120]}")
    elif a.cmd == "check":
        errs = check(lines)
        for e in errs:
            print("ERROR:", e)
        print(f"{len(errs)} lỗi")
        sys.exit(1 if errs else 0)
    else:
        sys.exit("Lệnh không hợp lệ")


if __name__ == "__main__":
    main()
