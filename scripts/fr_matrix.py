"""Sinh docs/design/fr-design-matrix-v0.1.md: ma trận FR -> bảng/endpoint/sequence/màn hình.

Nguồn: SRS (danh sách FR, đợt), data-model §11, api-contract §8, sequence-detailed §1,
ui-flows §4. Chạy từ gốc repo:  python scripts/fr_matrix.py [--check]
Hai chế độ cùng dựng nội dung xác định:
  (thường)  ghi docs/design/fr-design-matrix-v0.1.md.
  --check   KHÔNG ghi; thoát mã 1 nếu tệp đầu ra thiếu hoặc lệch nội dung dựng lại, nếu còn FR trống
            chưa có lý do, hoặc nếu index sequence §1 lệch với dòng `' Trace:` trong .puml
            (.puml là nguồn truy vết có thẩm quyền, gate3-closure §4).
  --root DIR  đọc nguồn và đầu ra dưới DIR thay vì thư mục hiện tại (dùng để kiểm thử bản sao).
"""
import glob
import os
import re
import sys
import io
from collections import defaultdict

sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")

SRS = "docs/requirements/srs-v0.1.md"
DM = "docs/design/data-model-v0.1.md"
API = "docs/design/api-contract-v0.1.md"
SEQ = "docs/design/sequence-detailed-v0.1.md"
UI = "docs/design/ui-flows-v0.1.md"
OUT = "docs/design/fr-design-matrix-v0.1.md"

# FR không có bảng riêng/endpoint/màn hình riêng nhưng được thực thi bằng quy tắc: lý do + nơi xem.
EXCEPTIONS = {
    "FR-AUTH-05": "Quy tắc Policy (security §3, §5.2): BQT chỉ xem tổng hợp và bước duyệt BQT; không endpoint riêng (api §11)",
    "FR-AI-04": "Hành vi AI Gateway (không gửi PII/ảnh ra ngoài, D-022); không màn hình riêng",
    "FR-SIM-01": "Simulator phát sự kiện qua khóa dịch vụ (`POST /iot/events`); không màn hình riêng (Đợt 5)",
    "FR-SIM-02": "Chống trùng theo `event_id` ở ingest; không màn hình riêng (Đợt 5)",
}

FR_TOKEN = re.compile(r"FR-([A-Z]+)-(\d+)((?:/\d+)*)(?:\s*…\s*(\d+))?")


ROOT = "."
SEQ_PUML = "docs/design/puml/seq-*.puml"
TRACE = re.compile(r"^'\s*Trace:(.*)$", re.M)


def read(path):
    with open(os.path.join(ROOT, path), encoding="utf-8") as f:
        return f.read().replace("\r\n", "\n")


def section(text, start, end=None):
    m = re.search(start, text, re.M)
    if not m:
        raise SystemExit("không thấy mục: " + start)
    rest = text[m.end():]
    if end:
        e = re.search(end, rest, re.M)
        if e:
            rest = rest[:e.start()]
    return rest


def expand(cell):
    """Mở 'FR-X-01…04', 'FR-X-07/08/09', 'FR-X-01, FR-X-03' thành danh sách mã."""
    out = []
    for m in FR_TOKEN.finditer(cell):
        grp, first, slashes, last = m.group(1), m.group(2), m.group(3), m.group(4)
        width = len(first)
        nums = [int(first)]
        nums += [int(x) for x in slashes.split("/") if x]
        if last:
            nums = list(range(int(first), int(last) + 1)) + nums[1:]
        for n in nums:
            out.append("FR-%s-%0*d" % (grp, width, n))
    return out


def cells(line):
    return [c.strip() for c in line.strip().strip("|").split("|")]


def build():
    """Dựng (nội dung ma trận, danh sách lỗi, dòng thống kê) – không ghi tệp."""
    out = []

    # 1. SRS: FR và đợt
    srs = read(SRS)
    fr_wave = {}
    for line in srs.splitlines():
        m = re.match(r"\| (FR-[A-Z]+-\d+) \|", line)
        if m:
            c = cells(line)
            fr_wave[c[0]] = c[2]
    frs = sorted(fr_wave)

    # 2. data-model §11: nhóm -> FR, bảng, ghi chú theo FR
    dm = section(read(DM), r"^## 11\. Ma trận", r"^## 12\.")
    tables = defaultdict(str)
    notes = defaultdict(list)
    for line in dm.splitlines():
        if not line.startswith("| ") or "FR phủ" in line or line.startswith("|---"):
            continue
        c = cells(line)
        if len(c) < 4 or not c[1].startswith("FR-"):
            continue
        group_frs = expand(c[1])
        for f in group_frs:
            tables[f] = c[2]
        for seg in re.split(r";\s*", c[3]):
            seg = seg.strip()
            if seg.startswith("FR-"):
                for f in expand(seg.split(" ")[0]) or expand(seg[:30]):
                    notes[f].append(seg.replace("|", "/")[:140])

    # 3. api-contract §8: FR -> endpoint
    api = section(read(API), r"^## 8\. Danh mục endpoint", r"^## 9\.")
    endpoints = defaultdict(list)
    n_endpoints = 0
    for line in api.splitlines():
        if not line.startswith("| `"):
            continue
        c = cells(line)
        if len(c) < 5:
            continue
        ep = c[0].strip("`")
        n_endpoints += 1
        for f in set(expand(c[-1])):
            endpoints[f].append(ep)

    # 4. sequence-detailed §1: FR -> sequence
    seq = section(read(SEQ), r"^## 1\. Danh mục sequence", r"^## 2\.")
    sequences = defaultdict(list)
    idx_sets = {}
    for line in seq.splitlines():
        m = re.match(r"\| (\d\d) \|", line)
        if m:
            c = cells(line)
            idx_sets[c[0]] = {f for f in expand(c[3])}
            for f in set(expand(c[3])):
                sequences[f].append("SQ-" + c[0])

    # 4b. đối chiếu với `' Trace:` trong .puml (nguồn có thẩm quyền)
    seq_problems = []
    puml_sets = {}
    for path in sorted(glob.glob(os.path.join(ROOT, SEQ_PUML))):
        mnum = re.match(r"seq-(\d\d)-", os.path.basename(path))
        if not mnum:
            continue
        with open(path, encoding="utf-8") as fh:
            mt = TRACE.search(fh.read())
        puml_sets[mnum.group(1)] = set(expand(mt.group(1))) if mt else set()
    for k in sorted(set(idx_sets) | set(puml_sets)):
        if k not in puml_sets:
            seq_problems.append("seq-%s có trong index §1 nhưng không có .puml" % k)
        elif k not in idx_sets:
            seq_problems.append("seq-%s có .puml nhưng thiếu trong index §1" % k)
        elif idx_sets[k] != puml_sets[k]:
            seq_problems.append("seq-%s lệch Trace: index thiếu [%s]; index thừa [%s]" % (
                k, ", ".join(sorted(puml_sets[k] - idx_sets[k])), ", ".join(sorted(idx_sets[k] - puml_sets[k]))))

    # 5. ui-flows §4: FR -> luồng, màn hình
    ui = section(read(UI), r"^## 4\. Luồng theo vai trò", r"^## 5\.")
    screens = defaultdict(list)
    for line in ui.splitlines():
        if not line.startswith("| UF-"):
            continue
        c = cells(line)
        # cột: Luồng | Màn hình | Endpoint | FR/NFR | SC
        if len(c) < 5:
            continue
        uf = c[0].split(" ")[0]
        ids = re.findall(r"\b(?:RS|HC|BL|BT|KE|KY|GD|XS|QT)-\d\d\b", c[1])
        label = uf + (": " + ", ".join(sorted(set(ids), key=ids.index)) if ids else "")
        for f in set(expand(c[3])):
            screens[f].append(label)

    # kiểm tra
    problems = list(seq_problems)
    cited = set(tables) | set(endpoints) | set(sequences) | set(screens)
    unknown = sorted(f for f in cited if f not in fr_wave)
    if unknown:
        problems.append("mã FR không có trong SRS: " + ", ".join(unknown))
    empty = [f for f in frs if not (tables.get(f) or endpoints.get(f) or sequences.get(f) or screens.get(f))
             and f not in EXCEPTIONS]
    if empty:
        problems.append("FR trống chưa có lý do: " + ", ".join(empty))
    cr1 = ["FR-RES-16", "FR-MTR-09", "FR-PAY-18", "FR-EMG-05", "FR-AI-16"]
    miss_cr1 = [f for f in cr1 if f not in fr_wave]
    if miss_cr1:
        problems.append("thiếu FR của CR-001 trong SRS: " + ", ".join(miss_cr1))

    no_ep = [f for f in frs if not endpoints.get(f)]
    no_ui = [f for f in frs if not screens.get(f)]
    only_policy = [f for f in frs if not endpoints.get(f) and not screens.get(f)]

    out.append("FR trong SRS: %d | có bảng: %d | có endpoint: %d | có sequence: %d | có màn hình: %d | endpoint đọc: %d" % (
        len(frs), sum(1 for f in frs if tables.get(f)), len(frs) - len(no_ep),
        sum(1 for f in frs if sequences.get(f)), len(frs) - len(no_ui), n_endpoints))
    out.append("Không endpoint: %s" % no_ep)
    out.append("Không màn hình: %s" % no_ui)
    out.append("Không endpoint và không màn hình: %s" % only_policy)

    def cap(items, n=8):
        items = list(dict.fromkeys(items))
        if len(items) <= n:
            return "; ".join("`%s`" % i for i in items)
        return "; ".join("`%s`" % i for i in items[:n]) + " … (+%d)" % (len(items) - n)

    rows = []
    for f in frs:
        ep = cap(endpoints[f]) if endpoints.get(f) else "—"
        sq = ", ".join(dict.fromkeys(sequences[f])) if sequences.get(f) else "—"
        sc = "; ".join(dict.fromkeys(screens[f])) if screens.get(f) else "—"
        nt = EXCEPTIONS.get(f) or ("; ".join(notes[f])[:200] if notes.get(f) else "")
        rows.append("| Yêu cầu: %s | %s | %s | %s | %s | %s | %s |" % (
            f, fr_wave[f], tables.get(f, "—") or "—", ep, sq, sc, nt.replace("|", "/")))

    lines = [
        "# Ma trận FR → thiết kế — v0.1 (Gate 3, sinh bằng script)",
        "",
        "**Trạng thái:** DRAFT (chưa Gate 3) · **Sinh bởi:** `scripts/fr_matrix.py` (không sửa tay; chạy lại để cập nhật) · **Ngày:** 30/10/2026",
        "**Nguồn:** SRS rev.1 (danh sách FR, đợt) · [data-model §11](data-model-v0.1.md) (bảng) · [api-contract §8](api-contract-v0.1.md) (endpoint) · [sequence-detailed §1](sequence-detailed-v0.1.md) · [ui-flows §4](ui-flows-v0.1.md) (màn hình).",
        "**Nhãn:** PROPOSAL (tài liệu truy vết, không thêm yêu cầu). Cột *Bảng* là bảng chính **của nhóm** FR (độ mịn của data-model §11), không phải bảng riêng của từng FR; ghi chú trích từ ghi chú theo FR của §11.",
        "",
        "## Tóm tắt",
        "",
        "| Chỉ số | Giá trị |",
        "|---|---|",
        "| FR trong SRS | %d |" % len(frs),
        "| FR có bảng | %d |" % sum(1 for f in frs if tables.get(f)),
        "| FR có endpoint | %d (còn %d FR không có endpoint riêng) |" % (len(frs) - len(no_ep), len(no_ep)),
        "| FR có sequence (truy vết) | %d |" % sum(1 for f in frs if sequences.get(f)),
        "| FR có màn hình | %d (còn %d FR không có màn hình riêng) |" % (len(frs) - len(no_ui), len(no_ui)),
        "| FR không có endpoint và không có màn hình | %d |" % len(only_policy),
        "| Endpoint đọc từ api-contract §8 | %d |" % n_endpoints,
        "| FR chưa có gì và chưa có lý do | %d |" % len(empty),
        "",
        "Liên kết sequence là truy vết (FR xuất hiện trong `' Trace:` của .puml), không chứng minh đạt toàn bộ AC của FR.",
        "",
        "FR không có endpoint riêng: " + (", ".join(no_ep) if no_ep else "không"),
        "",
        "FR không có màn hình riêng: " + (", ".join(no_ui) if no_ui else "không"),
        "",
        "## Ma trận",
        "",
        "| Yêu cầu | Đợt | Bảng (nhóm) | Endpoint | Sequence | Màn hình (luồng: mã) | Ghi chú |",
        "|---|---|---|---|---|---|---|",
    ] + rows
    return "\n".join(lines) + "\n", problems, out


def main():
    global ROOT
    argv = sys.argv[1:]
    if "--root" in argv:
        ROOT = argv[argv.index("--root") + 1]
    content, problems, info = build()
    for l in info:
        print(l)
    for p in problems:
        print("LỖI:", p)
    target = os.path.join(ROOT, OUT)
    if "--check" in argv:
        if not os.path.exists(target):
            print("LỖI: thiếu tệp đầu ra", OUT)
            return 1
        with open(target, encoding="utf-8") as fh:
            current = fh.read().replace("\r\n", "\n")
        if current != content:
            print("LỖI: %s lệch nguồn; chạy lại `python scripts/fr_matrix.py` để sinh lại" % OUT)
            return 1
        return 1 if problems else 0
    with open(target, "w", encoding="utf-8", newline="\n") as fh:
        fh.write(content)
    print("đã ghi", OUT)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
