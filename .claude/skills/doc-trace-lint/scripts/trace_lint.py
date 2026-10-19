#!/usr/bin/env python3
"""Kiểm tra truy vết và định dạng cho tài liệu BA/SRS dạng Markdown.

Dùng:  python trace_lint.py [đường-dẫn ...]   (mặc định: docs/)
Chỉ dùng thư viện chuẩn. Mã thoát 1 nếu có lỗi (ERROR); cảnh báo (WARN) không làm hỏng.

Kiểm tra:
  1. Bảng Markdown: số cột mỗi hàng khớp tiêu đề; không có hàng bảng mồ côi (không có dòng phân cách).
  2. ID được định nghĩa (ô đầu của hàng bảng hoặc tiêu đề) không trùng.
  3. ID được trích dẫn (BR/EX/ST/SC/P/DEMO/NFR/SR/O/FR-xxx/AC-xxx) phải tồn tại (hỗ trợ khoảng "SC-103…108").
  4. Mỗi FR có AC (có chữ Given và Then) và có đợt.
  5. Mỗi P-xx được định nghĩa phải có FR và SC tham chiếu.
  6. Số đếm tự khai ("141 FR", "48 SC") so với số thực tế (WARN, có thể là đếm một phần).
  7. Thông tin: BR/EX chưa được FR/SC nào tham chiếu (khoảng trống truy vết).
"""
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

KINDS = r"(?:BR|EX|ST|SC|P|DEMO|NFR|SR|O|FR-[A-Z]+|AC-[A-Z]+)"
CELL_KINDS = r"(?:BR|EX|SC|DEMO|NFR|SR|O|FR-[A-Z]+|AC-[A-Z]+)"  # P-/ST- chỉ được định nghĩa bằng tiêu đề
DEF_CELL = re.compile(rf"^\s*\**\s*(({CELL_KINDS})-(\d+[a-z]?))\b")
HEADING_DEF = re.compile(r"^#{1,6}\s+(?:\d+\.\s*)?((?:P|ST)-(\d+))\b")
REF = re.compile(rf"(?<![A-Za-z0-9-])(({KINDS})-)(\d+)([a-wyz]?)(?:\s*[…–]\s*(\d+))?(?![A-Za-z0-9])")
TAIL = re.compile(rf"(({KINDS})-)(\d+[a-wyz]?)((?:\s*,\s*\d+[a-wyz]?(?![\w-]))+)")


def normalize(s):
    """'BR-401, 402' -> 'BR-401, BR-402' để mọi ID trong danh sách rút gọn đều được kiểm tra."""
    def fix(m):
        nums = re.findall(r"\d+[a-wyz]?", m.group(4))
        return m.group(1) + m.group(3) + "".join(f", {m.group(1)}{n}" for n in nums)
    return TAIL.sub(fix, s)


CLAIM = re.compile(r"(\d+)\s+(FR|BR|EX|NFR|SC)\b")


def read(p):
    return p.read_text(encoding="utf-8").split("\n")


def strip_fences(lines):
    """Trả về danh sách (số dòng, nội dung) ngoài khối code."""
    out, fence = [], False
    for i, ln in enumerate(lines, 1):
        if ln.strip().startswith("```"):
            fence = not fence
            continue
        if not fence:
            out.append((i, ln))
    return out


def split_row(ln):
    s = ln.strip()
    if s.startswith("|"):
        s = s[1:]
    if s.endswith("|"):
        s = s[:-1]
    cells, cur, esc = [], "", False
    for ch in s:
        if esc:
            cur += ch
            esc = False
        elif ch == "\\":
            esc = True
            cur += ch
        elif ch == "|":
            cells.append(cur)
            cur = ""
        else:
            cur += ch
    cells.append(cur)
    return cells


def is_sep(ln):
    cells = split_row(ln)
    return all(re.fullmatch(r"\s*:?-{3,}:?\s*", c) for c in cells) and len(cells) > 0


def check_tables(path, body, errs):
    i, n = 0, len(body)
    while i < n:
        ln_no, ln = body[i]
        if ln.lstrip().startswith("|"):
            j = i
            block = []
            while j < n and body[j][1].lstrip().startswith("|") and body[j][0] == (block[-1][0] + 1 if block else body[j][0]):
                block.append(body[j])
                j += 1
            if len(block) < 2 or not is_sep(block[1][1]):
                errs.append(("ERROR", path, block[0][0], "hàng bảng mồ côi hoặc thiếu dòng phân cách (có thể do dòng trống chen giữa bảng)"))
            else:
                ncol = len(split_row(block[0][1]))
                for no, row in block[2:]:
                    if len(split_row(row)) != ncol:
                        errs.append(("ERROR", path, no, f"số cột {len(split_row(row))} ≠ {ncol} của tiêu đề"))
            i = j
        else:
            i += 1


def main(argv):
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    roots = [Path(a) for a in argv] or [Path("docs")]
    files = []
    for r in roots:
        if r.is_dir():
            files += sorted(f for f in r.rglob("*.md") if "viewer" not in f.parts)
        elif r.suffix == ".md":
            files.append(r)
    errs, defs, refs, claims = [], defaultdict(list), [], []
    fr_rows = {}
    for f in files:
        lines = read(f)
        body = strip_fences(lines)
        check_tables(f, body, errs)
        for no, ln in body:
            if ln.lstrip().startswith("|") and not is_sep(ln):
                cells = split_row(ln)
                m = DEF_CELL.match(cells[0]) if cells else None
                if m:
                    defs[m.group(1)].append((f, no))
                    if m.group(2).startswith("FR-"):
                        fr_rows[m.group(1)] = (f, no, ln)
            h = HEADING_DEF.match(ln)
            if h:
                defs[h.group(1)].append((f, no))
            for m in REF.finditer(normalize(ln)):
                refs.append((f, no, m))
            for m in CLAIM.finditer(ln):
                if ("Đã xong" in ln or "Checkpoint" in ln) and "đã" not in ln.lower()[:0]:
                    claims.append((f, no, int(m.group(1)), m.group(2)))
    # 2. trùng định nghĩa
    for k, v in defs.items():
        pos = {(str(a), b) for a, b in v}
        if len(pos) > 1:
            errs.append(("ERROR", v[0][0], v[0][1], f"ID {k} được định nghĩa {len(pos)} lần: " + ", ".join(f"{Path(a).name}:{b}" for a, b in v)))
    # 3. tham chiếu tồn tại
    referenced = set()
    for f, no, m in refs:
        prefix, num, suf, end = m.group(1), m.group(3), m.group(4), m.group(5)
        ids = [f"{prefix}{num}{suf}"]
        if end:
            width = len(num)
            lo, hi = int(num), int(end)
            if hi > lo and hi - lo <= 40:
                ids = [f"{prefix}{str(x).zfill(width)}" for x in range(lo, hi + 1)]
        for i in ids:
            referenced.add(i)
            if i not in defs:
                errs.append(("ERROR", f, no, f"tham chiếu {i} không được định nghĩa ở đâu"))
    # 4. FR có AC và đợt
    for k, (f, no, ln) in fr_rows.items():
        cells = split_row(ln)
        if not (re.search(r"\bGiven\b", ln) and re.search(r"\bThen\b", ln)):
            errs.append(("ERROR", f, no, f"{k} thiếu Acceptance Criteria (Given/When/Then)"))
        if len(cells) >= 3 and not re.fullmatch(r"\s*[1-5]\s*", cells[2]):
            errs.append(("WARN", f, no, f"{k} cột Đợt không phải số 1–5: {cells[2].strip()!r}"))
    # 5. P có FR và SC
    fr_text = " ".join(ln for _, _, ln in fr_rows.values())
    sc_files = [f for f in files if "success-criteria" in f.name]
    srs_files = [f for f in files if "srs" in f.name.lower()]
    sc_text = " ".join("\n".join(read(f)) for f in sc_files)
    srs_text = " ".join("\n".join(read(f)) for f in srs_files)
    p_rows = {}
    for f in files:
        for no, ln in strip_fences(read(f)):
            if ln.lstrip().startswith("|") and not is_sep(ln):
                c = split_row(ln)
                m = re.match(r"^\s*(P-\d+)\s*$", c[0]) if c else None
                if m and "FR-" in ln:
                    p_rows[m.group(1)] = ln
    for k in sorted(d for d in defs if re.fullmatch(r"P-\d+", d)):
        fr_ok = k in fr_text or k in p_rows
        sc_ok = k in sc_text
        if srs_files and not fr_ok:
            errs.append(("ERROR", defs[k][0][0], defs[k][0][1], f"{k} không có FR nào truy vết tới"))
        if sc_files and not sc_ok:
            errs.append(("ERROR", defs[k][0][0], defs[k][0][1], f"{k} không có tiêu chí thành công (SC) nào truy vết tới"))
    # 6. số đếm tự khai
    actual = Counter()
    for k in defs:
        for kind in ("FR", "BR", "EX", "NFR", "SC"):
            if k.startswith(kind + "-"):
                actual[kind] += 1
    for f, no, n, kind in claims:
        if actual[kind] and n != actual[kind]:
            errs.append(("WARN", f, no, f"tự khai {n} {kind} nhưng đếm được {actual[kind]} (có thể là đếm một phần)"))
    # 7. BR/EX chưa được FR/SC tham chiếu
    cited = set()
    for text in (srs_text, sc_text):
        for m in REF.finditer(normalize(text)):
            prefix, num, suf, end = m.group(1), m.group(3), m.group(4), m.group(5)
            ids = [f"{prefix}{num}{suf}"]
            if end and int(end) > int(num) and int(end) - int(num) <= 60:
                ids = [f"{prefix}{str(x).zfill(len(num))}" for x in range(int(num), int(end) + 1)]
            cited.update(ids)
    gaps = sorted(k for k in defs if re.match(r"(BR|EX)-\d", k) and k not in cited)
    # in kết quả
    errors = [e for e in errs if e[0] == "ERROR"]
    warns = [e for e in errs if e[0] == "WARN"]
    for lvl, f, no, msg in sorted(errs, key=lambda e: (str(e[1]), e[2])):
        print(f"{lvl}: {f}:{no}: {msg}")
    print("\n--- Tóm tắt ---")
    print(f"Tệp: {len(files)} · ID định nghĩa: {len(defs)} · " + ", ".join(f"{k}={v}" for k, v in sorted(actual.items())))
    print(f"ERROR: {len(errors)} · WARN: {len(warns)}")
    if gaps:
        print(f"INFO: {len(gaps)} BR/EX chưa được SRS/success-criteria tham chiếu trực tiếp (có thể chấp nhận được):")
        print("  " + ", ".join(gaps[:80]) + (" …" if len(gaps) > 80 else ""))
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
