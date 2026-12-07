"""Build the thesis Word file from docs/thesis/**/*.md and the faculty template.

Usage: python scripts/thesis/build_docx.py [--out docs/thesis/build/khoa-luan.docx] [--appendix-diagrams] [--work-log]

Only the Python standard library is used. SVG/HTML figures are rendered to PNG by
scripts/thesis/render.mjs (Playwright Chromium, already a dev dependency).
Conventions: docs/thesis/PLAN.md §2.
"""
from __future__ import annotations

import argparse
import hashlib
import html
import json
import os
import re
import struct
import unicodedata
import subprocess
import sys
import zipfile
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")

ROOT = Path(__file__).resolve().parents[2]
THESIS = ROOT / "docs" / "thesis"
TEMPLATE = THESIS / "template" / "mau-kltn-is.docx"
CACHE = THESIS / "build" / "cache"

CONFIG = {
    "title_vi": "HỆ THỐNG THÔNG TIN QUẢN LÝ CHUNG CƯ THÔNG MINH",
    "title_en": "SMART APARTMENT MANAGEMENT INFORMATION SYSTEM",
    "students": [("Trương Vỹ Hào", "Truong Vy Hao", "22723701"),
                 ("Nguyễn Nhật Minh Quang", "Nguyen Nhat Minh Quang", "22644411")],
    "supervisor_vi": "ThS. Ngô Hữu Dũng",
    "supervisor_en": "MSc. Ngo Huu Dung",
    "month_year_vi": "THÁNG 12 NĂM 2026",
    "month_year_en": "DECEMBER 2026",
    "header": "Khóa luận tốt nghiệp: Hệ thống thông tin quản lý chung cư thông minh",
}

CHAPTERS = [
    "ch1-gioi-thieu.md", "ch2-co-so-ly-thuyet.md", "ch3-phan-tich-yeu-cau.md",
    "ch4-thiet-ke-he-thong.md", "ch5-giai-phap-cong-nghe.md", "ch6-hien-thuc-trien-khai.md",
    "ch7-danh-gia-thao-luan.md", "ch8-ket-luan.md",
]
DETAIL_DOCS = [  # appendix diagram set, in order
    ("g1-g2.md", "Nhóm G1–G2: cư trú, xe và thẻ, tài khoản, chỉ số nước, thông báo phí"),
    ("g3-g5.md", "Nhóm G3–G5: thanh toán, công nợ, yêu cầu hỗ trợ, bảo trì, tiện ích"),
    ("g6-g8.md", "Nhóm G6–G8: thông báo, an ninh và QR, AI, báo cáo, quản trị"),
    ("g9.md", "Nhóm G9: phân tích vận hành và điện nước (CR-012)"),
    ("data.md", "Mô hình dữ liệu (ERD theo nhóm bảng)"),
    ("arch.md", "Sơ đồ thành phần và triển khai"),
]

EMU_CM = 360000
MAX_W = int(15.5 * EMU_CM)
MAX_H_MAIN = int(20 * EMU_CM)
MAX_H_APPX = int(11.5 * EMU_CM)

warnings: list[str] = []


def warn(msg: str) -> None:
    warnings.append(msg)


# ---------------------------------------------------------------- XML helpers

def esc(s: str) -> str:
    return html.escape(s, quote=False)


def split_top(body: str) -> list[str]:
    pat = re.compile(r"<(w:p|w:tbl|w:sectPr|w:sdt)[ >/]")
    els, i = [], 0
    while True:
        m = pat.search(body, i)
        if not m:
            break
        tag, s = m.group(1), m.start()
        t = re.compile(r"<(/?)" + re.escape(tag) + r"([ >/])")
        depth, j = 0, s
        while True:
            mm = t.search(body, j)
            end = body.index(">", mm.start())
            if mm.group(1) == "":
                if body[end - 1] == "/":
                    if depth == 0:
                        j = end + 1
                        break
                else:
                    depth += 1
            else:
                depth -= 1
                if depth == 0:
                    j = end + 1
                    break
            j = end + 1
        els.append(body[s:j])
        i = j
    return els


def el_text(el: str) -> str:
    return "".join(re.findall(r"<w:t[^>]*>([^<]*)</w:t>", el))


def set_par_text(el: str, text: str) -> str:
    """Replace all runs of a paragraph by one run carrying the first run's rPr."""
    ppr = re.search(r"<w:pPr>.*?</w:pPr>", el, re.S)
    rpr = re.search(r"<w:r[ >](?:(?!</w:r>).)*?(<w:rPr>.*?</w:rPr>)", el, re.S)
    head = re.match(r"<w:p[^>]*>", el).group(0)
    return head + (ppr.group(0) if ppr else "") + run(text, rpr.group(1) if rpr else "") + "</w:p>"


def run(text: str, rpr: str = "") -> str:
    out = []
    for part in re.split(r"(\[\[[^\]]*\]\])", text):
        if not part:
            continue
        if part.startswith("[["):
            hl = rpr.replace("</w:rPr>", '<w:highlight w:val="yellow"/></w:rPr>') if rpr else '<w:rPr><w:highlight w:val="yellow"/></w:rPr>'
            out.append(f'<w:r>{hl}<w:t xml:space="preserve">{esc(part)}</w:t></w:r>')
        else:
            out.append(f'<w:r>{rpr}<w:t xml:space="preserve">{esc(part)}</w:t></w:r>')
    return "".join(out)


def para(style: str | None, runs_xml: str, extra_ppr: str = "") -> str:
    ps = f'<w:pStyle w:val="{style}"/>' if style else ""
    return f"<w:p><w:pPr>{ps}{extra_ppr}</w:pPr>{runs_xml}</w:p>"


PAGE_BREAK = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'


def field_para(style: str, instr: str, placeholder: str) -> str:
    return (f'<w:p><w:pPr><w:pStyle w:val="{style}"/></w:pPr>'
            '<w:r><w:fldChar w:fldCharType="begin" w:dirty="true"/></w:r>'
            f'<w:r><w:instrText xml:space="preserve"> {instr} </w:instrText></w:r>'
            '<w:r><w:fldChar w:fldCharType="separate"/></w:r>'
            f'<w:r><w:t>{esc(placeholder)}</w:t></w:r>'
            '<w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>')


def plain(t: str) -> str:
    t = re.sub(r"\[@[^\]]+\]", "", t)
    t = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", t)
    t = re.sub(r"[*`]", "", t)
    return re.sub(r"\s+", " ", t).strip()


TAB_POS = 9060


def toc_field(instr: str, entries: list[tuple[str, str, int | None]]) -> str:
    """A complex field whose cached result lists the entries with PAGEREF page numbers (filled by Word on F9)."""
    if not entries:
        return field_para("TOC1", instr, "Nhấn F9 để cập nhật.")
    out = []
    last = len(entries) - 1
    for i, (style, text, bid) in enumerate(entries):
        r = []
        if i == 0:
            r.append('<w:r><w:fldChar w:fldCharType="begin" w:dirty="true"/></w:r>'
                     f'<w:r><w:instrText xml:space="preserve"> {instr} </w:instrText></w:r>'
                     '<w:r><w:fldChar w:fldCharType="separate"/></w:r>')
        body = f'<w:r><w:t xml:space="preserve">{esc(text)}</w:t></w:r>'
        if bid is not None:
            body += ('<w:r><w:tab/></w:r>'
                     f'<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGEREF _TocThesis{bid} \\h </w:instrText></w:r>'
                     '<w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t></w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>')
            body = f'<w:hyperlink w:anchor="_TocThesis{bid}" w:history="1">{body}</w:hyperlink>'
        r.append(body)
        if i == last:
            r.append('<w:r><w:fldChar w:fldCharType="end"/></w:r>')
        out.append(f'<w:p><w:pPr><w:pStyle w:val="{style}"/><w:tabs><w:tab w:val="right" w:leader="dot" w:pos="{TAB_POS}"/></w:tabs></w:pPr>{"".join(r)}</w:p>')
    return "".join(out)


# ---------------------------------------------------------------- inline markdown

class Ctx:
    def __init__(self) -> None:
        self.labels: dict[str, str] = {}      # fig:x -> "Hình 4.3"
        self.ref_num: dict[str, int] = {}     # ref:key -> n
        self.images: list[tuple[str, bytes]] = []
        self.docpr = 1000
        self.bookmark = 5000
        self.toc: list[tuple[int, str, str, int]] = []   # level, number, text, bookmark
        self.lof: dict[str, list[tuple[str, str, int]]] = {"Hình": [], "Bảng": []}


INLINE = re.compile(
    r"(\[\[[^\]]*\]\])|\[(@[^\]]+)\]|\*\*(.+?)\*\*|(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?![\w*])|`([^`]+)`|\[([^\]]+)\]\(([^)]+)\)")


def resolve_cites(inner: str, ctx: Ctx) -> str:
    keys = [k.strip().lstrip("@") for k in re.split(r"[;,]", inner) if k.strip()]
    figs, refs = [], []
    for k in keys:
        if k.startswith("ref:"):
            n = ctx.ref_num.get(k)
            if n is None:
                warn(f"missing reference {k}")
                refs.append(f"[[?{k}]]")
            else:
                refs.append(f"[{n}]")
        else:
            lab = ctx.labels.get(k)
            if lab is None:
                warn(f"missing label {k}")
                figs.append(f"[[?{k}]]")
            else:
                figs.append(lab)
    return ", ".join(figs + refs)


def inline(text: str, ctx: Ctx, base_rpr: str = "") -> str:
    out, pos = [], 0
    for m in INLINE.finditer(text):
        if m.start() > pos:
            out.append(run(text[pos:m.start()], base_rpr))
        todo, cite, bold, ital, code, ltxt, _url = m.groups()
        if todo:
            out.append(run(todo, base_rpr))
        elif cite:
            out.append(run(resolve_cites(cite, ctx), base_rpr))
        elif bold:
            out.append(inline(bold, ctx, add_rpr(base_rpr, "<w:b/>")))
        elif ital:
            out.append(inline(ital, ctx, add_rpr(base_rpr, "<w:i/>")))
        elif code:
            out.append(run(code, add_rpr(base_rpr, '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:sz w:val="22"/>')))
        elif ltxt:
            out.append(inline(ltxt, ctx, base_rpr))
        pos = m.end()
    if pos < len(text):
        out.append(run(text[pos:], base_rpr))
    return "".join(out)


def add_rpr(rpr: str, extra: str) -> str:
    if not rpr:
        return f"<w:rPr>{extra}</w:rPr>"
    return rpr.replace("</w:rPr>", extra + "</w:rPr>")


# ---------------------------------------------------------------- images

def image_size(data: bytes) -> tuple[int, int]:
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        w, h = struct.unpack(">II", data[16:24])
        return w, h
    if data[:2] == b"\xff\xd8":
        i = 2
        while i < len(data):
            if data[i] != 0xFF:
                i += 1
                continue
            marker = data[i + 1]
            ln = struct.unpack(">H", data[i + 2:i + 4])[0]
            if marker in (0xC0, 0xC1, 0xC2):
                h, w = struct.unpack(">HH", data[i + 5:i + 9])
                return w, h
            i += 2 + ln
    raise ValueError("unknown image format")


def render_pending(paths: list[Path]) -> None:
    jobs = []
    for p in paths:
        out = cache_png(p)
        if not out.exists():
            jobs.append({"src": str(p), "out": str(out)})
    if not jobs:
        return
    CACHE.mkdir(parents=True, exist_ok=True)
    spec = CACHE / "jobs.json"
    spec.write_text(json.dumps(jobs), encoding="utf-8")
    print(f"render {len(jobs)} SVG/HTML figure(s) with Playwright")
    subprocess.run(["node", str(ROOT / "scripts" / "thesis" / "render.mjs"), str(spec)], check=True, cwd=str(ROOT))


def cache_png(p: Path) -> Path:
    h = hashlib.sha1((str(p.resolve()) + str(p.stat().st_mtime_ns)).encode()).hexdigest()[:16]
    return CACHE / f"{p.stem}-{h}.png"


def load_image(path: Path) -> tuple[bytes, str] | None:
    if not path.exists():
        # prefer the PNG twin of a detail SVG
        warn(f"missing image {path.relative_to(ROOT) if path.is_relative_to(ROOT) else path}")
        return None
    ext = path.suffix.lower()
    if ext in (".png", ".jpg", ".jpeg"):
        return path.read_bytes(), ("png" if ext == ".png" else "jpeg")
    if ext in (".svg", ".html", ".htm"):
        twin = path.parent.parent / "png" / (path.stem + ".png")
        if ext == ".svg" and twin.exists():
            return twin.read_bytes(), "png"
        out = cache_png(path)
        if out.exists():
            return out.read_bytes(), "png"
        warn(f"not rendered {path}")
        return None
    warn(f"unsupported image {path}")
    return None


def drawing(ctx: Ctx, data: bytes, kind: str, max_h: int, name: str) -> str:
    w, h = image_size(data)
    cx, cy = w * 9525, h * 9525
    scale = min(1.0, MAX_W / cx, max_h / cy)
    cx, cy = int(cx * scale), int(cy * scale)
    idx = len(ctx.images) + 1
    fname = f"thesis{idx}.{'png' if kind == 'png' else 'jpeg'}"
    ctx.images.append((fname, data))
    rid = f"rIdThesisImg{idx}"
    ctx.docpr += 1
    nm = esc(name)[:60]
    return (f'<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="{cx}" cy="{cy}"/>'
            f'<wp:docPr id="{ctx.docpr}" name="{nm}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr>'
            '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">'
            f'<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="{ctx.docpr}" name="{nm}"/><pic:cNvPicPr/></pic:nvPicPr>'
            f'<pic:blipFill><a:blip r:embed="{rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>'
            f'<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="{cx}" cy="{cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>'
            '</a:graphicData></a:graphic></wp:inline></w:drawing></w:r>')


# ---------------------------------------------------------------- captions, tables

def caption(kind: str, chap: int, n: int, text: str, ctx: Ctx, seq: bool = True) -> str:
    ctx.bookmark += 1
    bid = ctx.bookmark
    if seq:
        num = (f'<w:fldSimple w:instr=" STYLEREF 1 \\s "><w:r><w:rPr><w:noProof/></w:rPr><w:t>{chap}</w:t></w:r></w:fldSimple>'
               '<w:r><w:t>.</w:t></w:r>'
               f'<w:fldSimple w:instr=" SEQ {kind} \\* ARABIC \\s 1 "><w:r><w:rPr><w:noProof/></w:rPr><w:t>{n}</w:t></w:r></w:fldSimple>')
    else:
        num = f"<w:r><w:t>PL.{n}</w:t></w:r>"
    if seq:
        ctx.lof.setdefault(kind, []).append((f"{kind} {chap}.{n}", plain(text), bid))
    keep = "<w:keepNext/>" if kind == "Bảng" else ""
    return (f'<w:p><w:pPr><w:pStyle w:val="Caption"/>{keep}<w:ind w:firstLine="0"/></w:pPr>'
            f'<w:bookmarkStart w:id="{bid}" w:name="_TocThesis{bid}"/>'
            f'<w:r><w:t xml:space="preserve">{kind} </w:t></w:r>{num}<w:r><w:t xml:space="preserve"> </w:t></w:r>'
            f'{inline(text, ctx)}<w:bookmarkEnd w:id="{bid}"/></w:p>')


def table_xml(rows: list[list[str]], ctx: Ctx, widths: list[int] | None = None) -> str:
    ncol = max(len(r) for r in rows)
    total = 8772
    if not widths:
        lens = [max((len(r[i]) if i < len(r) else 0) for r in rows) for i in range(ncol)]
        lens = [min(max(l, 4), 60) for l in lens]
        s = sum(lens)
        widths = [max(700, int(total * l / s)) for l in lens]
        # take the overflow caused by the 700 floor from the wider columns, not from the last one
        over, slack = sum(widths) - total, sum(w - 700 for w in widths)
        if over > 0 and slack > 0:
            widths = [w - over * (w - 700) // slack for w in widths]
        widths[-1] = total - sum(widths[:-1])
    grid = "".join(f'<w:gridCol w:w="{w}"/>' for w in widths)
    out = [f'<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="{total}" w:type="dxa"/><w:jc w:val="center"/>'
           '<w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="1" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/></w:tblPr>'
           f"<w:tblGrid>{grid}</w:tblGrid>"]
    cell_ppr = '<w:spacing w:before="40" w:after="40" w:line="264" w:lineRule="auto"/><w:ind w:firstLine="0"/>'
    for ri, r in enumerate(rows):
        hdr = ri == 0
        trpr = "<w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>" if hdr else "<w:trPr><w:cantSplit/></w:trPr>"
        out.append(f"<w:tr>{trpr}")
        for ci in range(ncol):
            txt = r[ci] if ci < len(r) else ""
            shade = '<w:shd w:val="clear" w:color="auto" w:fill="D9E2F3"/>' if hdr else ""
            rpr = "<w:rPr><w:b/><w:sz w:val=\"22\"/><w:szCs w:val=\"22\"/></w:rPr>" if hdr else "<w:rPr><w:sz w:val=\"22\"/><w:szCs w:val=\"22\"/></w:rPr>"
            jc = '<w:jc w:val="center"/>' if hdr else '<w:jc w:val="left"/>'
            paras = []
            for line in re.split(r"<br\s*/?>", txt):
                paras.append(f'<w:p><w:pPr><w:pStyle w:val="Normal"/>{cell_ppr}{jc}</w:pPr>{inline(line.strip(), ctx, rpr)}</w:p>')
            out.append(f'<w:tc><w:tcPr><w:tcW w:w="{widths[ci]}" w:type="dxa"/>{shade}</w:tcPr>{"".join(paras)}</w:tc>')
        out.append("</w:tr>")
    out.append("</w:tbl>")
    return "".join(out) + '<w:p><w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr></w:p>'


def parse_table(lines: list[str]) -> list[list[str]]:
    rows = []
    for ln in lines:
        ln = ln.strip()
        if re.match(r"^\|?\s*:?-{2,}", ln):
            continue
        cells = [c.strip() for c in re.split(r"(?<!\\)\|", ln.strip("|"))]
        rows.append([c.replace("\\|", "|") for c in cells])
    return rows


# ---------------------------------------------------------------- markdown blocks

IMG_LINE = re.compile(r"^!\[(.*?)\]\((.*?)\)\s*(\{#([\w:.-]+)\})?\s*$")
TAB_CAP = re.compile(r"^Bảng:\s*(.+?)\s*(\{#([\w:.-]+)\})?\s*$")
LABEL = re.compile(r"\s*\{#([\w:.-]+)\}\s*$")


def strip_comments(md: str) -> str:
    return re.sub(r"<!--.*?-->", "", md, flags=re.S)


def blocks(md: str):
    lines = strip_comments(md).splitlines()
    i = 0
    while i < len(lines):
        ln = lines[i]
        s = ln.strip()
        if not s:
            i += 1
            continue
        if s.startswith("```"):
            j = i + 1
            buf = []
            while j < len(lines) and not lines[j].strip().startswith("```"):
                buf.append(lines[j])
                j += 1
            yield ("code", buf)
            i = j + 1
            continue
        m = re.match(r"^(#{1,4})\s+(.*)$", s)
        if m:
            yield ("h", len(m.group(1)), m.group(2).strip())
            i += 1
            continue
        if IMG_LINE.match(s):
            yield ("img", IMG_LINE.match(s))
            i += 1
            continue
        if TAB_CAP.match(s) and i + 1 < len(lines) and lines[i + 1].strip().startswith("|"):
            cap = TAB_CAP.match(s)
            j = i + 1
            buf = []
            while j < len(lines) and lines[j].strip().startswith("|"):
                buf.append(lines[j])
                j += 1
            yield ("table", cap.group(1), cap.group(3), parse_table(buf))
            i = j
            continue
        if s.startswith("|"):
            j = i
            buf = []
            while j < len(lines) and lines[j].strip().startswith("|"):
                buf.append(lines[j])
                j += 1
            yield ("table", None, None, parse_table(buf))
            i = j
            continue
        lm = re.match(r"^(\s*)([-*+]|\d+[.)])\s+(.*)$", ln)
        if lm:
            items = []
            j = i
            while j < len(lines):
                mm = re.match(r"^(\s*)([-*+]|\d+[.)])\s+(.*)$", lines[j])
                if mm:
                    items.append([len(mm.group(1).expandtabs(4)) // 2, mm.group(2), mm.group(3)])
                    j += 1
                elif lines[j].strip() and lines[j].startswith("  ") and items:
                    items[-1][2] += " " + lines[j].strip()
                    j += 1
                else:
                    break
            yield ("list", items)
            i = j
            continue
        if s.startswith(">"):
            buf = []
            j = i
            while j < len(lines) and lines[j].strip().startswith(">"):
                buf.append(lines[j].strip().lstrip(">").strip())
                j += 1
            yield ("quote", " ".join(buf))
            i = j
            continue
        buf = [s]
        j = i + 1
        while j < len(lines):
            t = lines[j].strip()
            if (not t or t.startswith(("#", "|", "```", ">", "![")) or re.match(r"^([-*+]|\d+[.)])\s+", t)
                    or TAB_CAP.match(t)):
                break
            buf.append(t)
            j += 1
        yield ("p", " ".join(buf))
        i = j


INCLUDE = re.compile(r"^\s*<!--\s*@include\s+([\w./-]+)\s*-->\s*$", re.M)


def read_md(path: Path) -> str:
    """Read a Markdown file, expanding <!-- @include file.md --> lines (paths relative to the file)."""
    txt = path.read_text(encoding="utf-8")
    def sub(m):
        inc = (path.parent / m.group(1)).resolve()
        if not inc.exists():
            warn(f"include missing: {m.group(1)} (in {path.name})")
            return ""
        return "\n" + read_md(inc) + "\n"
    return INCLUDE.sub(sub, txt)


def prescan(files: list[tuple[int, Path]], ctx: Ctx) -> None:
    for chap, path in files:
        nfig = ntab = 0
        for b in blocks(read_md(path)):
            if b[0] == "img":
                nfig += 1
                if b[1].group(4):
                    ctx.labels[b[1].group(4)] = f"Hình {chap}.{nfig}"
            elif b[0] == "table" and b[1] is not None:
                ntab += 1
                if b[2]:
                    ctx.labels[b[2]] = f"Bảng {chap}.{ntab}"


def collect_render(paths: list[Path]) -> list[Path]:
    need = []
    for p in paths:
        for b in blocks(read_md(p)):
            if b[0] == "img":
                src = (p.parent / b[1].group(2)).resolve()
                if src.suffix.lower() in (".svg", ".html", ".htm") and src.exists():
                    twin = src.parent.parent / "png" / (src.stem + ".png")
                    if not (src.suffix.lower() == ".svg" and twin.exists()):
                        need.append(src)
    return need


def render_md(path: Path, chap: int | None, ctx: Ctx, mode: str = "chapter") -> str:
    """mode: chapter (numbered headings, SEQ captions) | back (unnumbered appendix text)."""
    out = []
    nfig = ntab = 0
    appx_letter = [0]
    hnum = [0, 0, 0]
    for b in blocks(read_md(path)):
        kind = b[0]
        if kind == "h":
            level, text = b[1], LABEL.sub("", b[2])
            if mode == "chapter":
                xml = para("Heading1", run(text)) if level == 1 else para(f"Heading{level}", inline(text, ctx))
                if level <= 4:
                    if level == 1:
                        num = f"CHƯƠNG {chap}"
                    else:
                        hnum[level - 2] += 1
                        for k in range(level - 1, 3):
                            hnum[k] = 0
                        num = ".".join([str(chap)] + [str(x) for x in hnum[:level - 1]])
                if level <= 3:
                    ctx.bookmark += 1
                    bid = ctx.bookmark
                    xml = xml.replace("</w:pPr>", f'</w:pPr><w:bookmarkStart w:id="{bid}" w:name="_TocThesis{bid}"/>', 1)
                    xml = xml[:-len("</w:p>")] + f'<w:bookmarkEnd w:id="{bid}"/></w:p>'
                    ctx.toc.append((level, num, plain(text), bid))
                out.append(xml)
            else:
                if level == 1:
                    continue
                if level == 2:
                    appx_letter[0] += 1
                    letter = chr(64 + appx_letter[0])
                    out.append(para("Normal-No-Indent", run(f"Phụ lục {letter}. {text}", "<w:rPr><w:b/></w:rPr>"),
                                    '<w:keepNext/><w:spacing w:before="240" w:after="120"/>'))
                else:
                    out.append(para("Normal-No-Indent", inline(text, ctx, "<w:rPr><w:b/><w:i/></w:rPr>"),
                                    '<w:keepNext/><w:spacing w:before="120" w:after="60"/>'))
        elif kind == "p":
            out.append(para("Content", inline(b[1], ctx)))
        elif kind == "quote":
            out.append(para("Content", inline(b[1], ctx, "<w:rPr><w:i/></w:rPr>"), '<w:ind w:left="567"/>'))
        elif kind == "list":
            for lvl, marker, text in b[1]:
                if marker[0].isdigit():
                    out.append(para("Content", run(marker.rstrip(")").rstrip(".") + ". ") + inline(text, ctx),
                                    f'<w:spacing w:before="0"/><w:ind w:left="{567 + 360 * lvl}" w:hanging="360"/>'))
                else:
                    ilvl = f'<w:numPr><w:ilvl w:val="{min(lvl, 1)}"/><w:numId w:val="30"/></w:numPr>' if lvl else ""
                    out.append(para("Bullet", inline(text, ctx), ilvl))
        elif kind == "code":
            for ln in b[1] or [""]:
                out.append(para("Normal-No-Indent", run(ln, '<w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:sz w:val="20"/></w:rPr>'),
                                '<w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="left"/>'))
        elif kind == "img":
            m = b[1]
            cap, src = m.group(1), m.group(2)
            nfig += 1
            img = None
            if src.lower() not in ("todo", "#") and not src.startswith("http"):
                img = load_image((path.parent / src).resolve())
            if img:
                out.append(para("Normal-No-Indent", drawing(ctx, img[0], img[1], MAX_H_MAIN, cap),
                                '<w:keepNext/><w:spacing w:before="120" w:after="0"/><w:jc w:val="center"/><w:ind w:firstLine="0"/>'))
            else:
                out.append(para("Normal-No-Indent", run(f"[[TODO: hình {src}]]"), '<w:keepNext/><w:jc w:val="center"/>'))
            if mode == "chapter":
                out.append(caption("Hình", chap, nfig, cap, ctx))
            else:
                out.append(para("Caption", run("Hình ") + inline(cap, ctx)))
        elif kind == "table":
            capt, _label, rows = b[1], b[2], b[3]
            if capt is not None and mode == "chapter":
                ntab += 1
                out.append(caption("Bảng", chap, ntab, capt, ctx))
            elif capt is not None:
                out.append(para("Caption", run("Bảng ") + inline(capt, ctx), "<w:keepNext/>"))
            if rows:
                out.append(table_xml(rows, ctx))
    return "".join(out)


# ---------------------------------------------------------------- references, abbreviations

def load_refs() -> list[tuple[str, str, str]]:
    seen, out = {}, []
    for f in sorted((THESIS / "refs").glob("*.md")):
        for ln in f.read_text(encoding="utf-8").splitlines():
            m = re.match(r"^\s*-\s*(ref:[\w.-]+)\s*\|\s*(vi|en)\s*\|\s*(.+?)\s*$", ln)
            if not m:
                continue
            key, lang, text = m.groups()
            if key in seen:
                if seen[key] != text:
                    warn(f"reference {key} defined twice with different text ({f.name})")
                continue
            seen[key] = text
            out.append((key, lang, text))
    vi = sorted([r for r in out if r[1] == "vi"], key=lambda r: vi_sort_key(r[2]))
    en = sorted([r for r in out if r[1] == "en"], key=lambda r: r[2].lower())
    return vi + en


def vi_sort_key(text: str) -> str:
    # Vietnamese authors sort by given name (last word of the first author's name)
    author = re.split(r"[,(]", text, maxsplit=1)[0].strip()
    words = author.split()
    return (words[-1] if words else author).lower()


def refs_xml(refs, ctx: Ctx) -> str:
    out, lang_now = [], None
    for i, (key, lang, text) in enumerate(refs, 1):
        if lang != lang_now:
            lang_now = lang
            out.append(para("Normal-No-Indent", run("Tiếng Việt" if lang == "vi" else "Tiếng Anh", "<w:rPr><w:b/></w:rPr>"),
                            '<w:keepNext/><w:spacing w:before="240" w:after="120"/>'))
        out.append(para("Content", run(f"[{i}]. ") + inline(text, ctx),
                        '<w:spacing w:before="60"/><w:ind w:left="567" w:hanging="567"/><w:jc w:val="left"/>'))
    return "".join(out)


def load_abbr() -> list[list[str]]:
    rows = {}
    for f in sorted((THESIS / "abbr").glob("*.md")):
        for r in parse_table([ln for ln in f.read_text(encoding="utf-8").splitlines() if ln.strip().startswith("|")])[1:]:
            if len(r) >= 3 and r[0] and r[0] != "Viết tắt":
                rows.setdefault(r[0], r[:3])
    return [rows[k] for k in sorted(rows, key=lambda s: s.upper())]


# ---------------------------------------------------------------- appendix diagram set

def appendix_diagrams(ctx: Ctx, start_letter: int) -> str:
    out = []
    n = 0
    letter = chr(64 + start_letter)
    out.append(para("Normal-No-Indent", run(f"Phụ lục {letter}. Bộ sơ đồ chi tiết của hệ thống", "<w:rPr><w:b/></w:rPr>"),
                    '<w:keepNext/><w:spacing w:before="240" w:after="120"/>'))
    out.append(para("Content", run(
        "Phụ lục này tập hợp toàn bộ sơ đồ chi tiết đã vẽ cho hệ thống: quy trình nghiệp vụ, sơ đồ hoạt động và tuần tự "
        "cho từng use case, sơ đồ trạng thái, mô hình dữ liệu và sơ đồ triển khai. Nguồn PlantUML nằm trong thư mục "
        "docs/models/puml/detail của mã nguồn. Các hình tiêu biểu đã được phân tích trong chương 3 và chương 4.")))
    for sub, (fname, title) in enumerate(DETAIL_DOCS, 1):
        md = (ROOT / "docs" / "models" / "detail" / fname).read_text(encoding="utf-8")
        out.append(para("Normal-No-Indent", run(f"{letter}.{sub}. {title}", "<w:rPr><w:b/><w:i/></w:rPr>"),
                        '<w:keepNext/><w:spacing w:before="200" w:after="80"/>'))
        lines = md.splitlines()
        seen: set[str] = set()
        for i, ln in enumerate(lines):
            m = re.search(r"(?:!?\[([^\]]*)\])\(([^)]*detail/svg/[\w.-]+\.svg)\)", ln)
            if not m:
                continue
            src = (ROOT / "docs" / "models" / "detail" / m.group(2)).resolve()
            if src.stem in seen:
                continue
            seen.add(src.stem)
            png = src.parent.parent / "png" / (src.stem + ".png")
            if not png.exists():
                warn(f"appendix: no PNG for {src.name}")
                continue
            cap = m.group(1)
            s = ln.strip()
            if s.startswith("|"):
                cells = [c.strip() for c in s.strip("|").split("|")]
                cap = re.sub(r"!?\[([^\]]*)\]\([^)]*\)", r"\1", cells[-1]) or cap
            else:
                for k in range(i + 1, min(i + 4, len(lines))):
                    cm = re.match(r"^\*Hình [^*]*\*\s*(.*)$", lines[k].strip())
                    if cm:
                        cap = cm.group(1).strip()
                        break
            n += 1
            data = png.read_bytes()
            out.append(para("Normal-No-Indent", drawing(ctx, data, "png", MAX_H_APPX, src.stem),
                            '<w:keepNext/><w:spacing w:before="120" w:after="0"/><w:jc w:val="center"/><w:ind w:firstLine="0"/>'))
            out.append(para("Caption", run(f"Hình PL.{n} ({src.stem}) ") + inline(cap, ctx), '<w:ind w:firstLine="0"/>'))
    print(f"appendix diagrams: {n}")
    return "".join(out)


# ---------------------------------------------------------------- front matter

def front_par_md(name: str, ctx: Ctx, style: str = "Content") -> str | None:
    p = THESIS / "front" / name
    if not p.exists():
        return None
    out = []
    for b in blocks(p.read_text(encoding="utf-8")):
        if b[0] == "p":
            out.append(para(style, inline(b[1], ctx)))
        elif b[0] == "list":
            for _l, _m, t in b[1]:
                out.append(para("Bullet", inline(t, ctx)))
    return "".join(out)


FIELD_END = re.compile(r'<w:r(?: [^>]*)?>(?:<w:rPr>(?:(?!</w:r>).)*?</w:rPr>)?<w:fldChar w:fldCharType="end"/></w:r>', re.S)


def build_front(els: list[str], ctx: Ctx) -> list[str]:
    st = CONFIG["students"]
    repl_exact = {
        "HỌ VÀ TÊN SINH VIÊN 1": f"{st[0][0].upper()} – {st[0][2]}",
        "HỌ VÀ TÊN SINH VIÊN 2": f"{st[1][0].upper()} – {st[1][2]}",
        "FULLNAME OF THE FIRST STUDENT": f"{st[0][1].upper()} – {st[0][2]}",
        "FULLNAME OF THE SECOND STUDENT": f"{st[1][1].upper()} – {st[1][2]}",
        "HƯỚNG DẪN VÀ MẪU BÁO CÁO KHÓA LUẬN TỐT NGHIỆP NĂM 2025": CONFIG["title_vi"],
        "GUIDANCE AND SAMPLE OF THE GRADUATION REPORT IN 2020": CONFIG["title_en"],
        "Giảng viên hướng dẫn: TS. Họ và Tên GVHD": f"Giảng viên hướng dẫn: {CONFIG['supervisor_vi']}",
        "Supervisor: Dr. Full name of supervisor": f"Supervisor: {CONFIG['supervisor_en']}",
        "THÀNH PHỐ HỒ CHÍ MINH, THÁNG 12 NĂM 2025": f"THÀNH PHỐ HỒ CHÍ MINH, {CONFIG['month_year_vi']}",
        "HO CHI MINH CITY – DECEMBER 2025": f"HO CHI MINH CITY – {CONFIG['month_year_en']}",
    }
    out: list[str] = []
    i = 0
    while i < len(els):
        el = els[i]
        t = el_text(el).strip()
        if el.startswith("<w:p") and t in repl_exact:
            out.append(set_par_text(el, repl_exact[t]))
            i += 1
            continue
        if t in ("ABSTRACT", "TÓM TẮT", "LỜI CẢM ƠN"):
            src = {"ABSTRACT": "abstract-en.md", "TÓM TẮT": "tom-tat.md", "LỜI CẢM ƠN": "loi-cam-on.md"}[t]
            gen = front_par_md(src, ctx)
            out.append(el)
            i += 1
            # template body of this page runs until the next page-break paragraph
            j = i
            while j < len(els) and 'w:type="page"' not in els[j]:
                j += 1
            if gen is None:
                warn(f"front/{src} missing; template text kept")
                out.extend(els[i:j])
            else:
                if t == "LỜI CẢM ƠN":
                    gen += para("Content", run("Nhóm sinh viên thực hiện"), '<w:jc w:val="right"/>')
                    gen += para("Content", run(f"{st[0][0]} – {st[1][0]}"), '<w:jc w:val="right"/>')
                out.append(gen)
            i = j
            continue
        if el.startswith("<w:sdt") and "TOC \\o" in el:
            out.append("@@FIELD:TOC@@")
            i += 1
            continue
        # the template stores "Hình"/"Bảng" decomposed (NFD), so compare in NFC
        nel = unicodedata.normalize("NFC", el)
        lst = ("LOF" if 'TOC \\h \\z \\c "Hình"' in nel else
               "LOT" if 'TOC \\h \\z \\c "Bảng"' in nel else None)
        if lst:
            out.append(f"@@FIELD:{lst}@@")
            i += 1
            # the template's list field ends in a later paragraph; ours closes itself, so drop that end mark
            for k in range(i, min(i + 5, len(els))):
                new, n = FIELD_END.subn("", els[k], count=1)
                if n:
                    els[k] = new
                    break
            continue
        if el.startswith("<w:tbl") and "Từ viết tắt" in el:
            rows = [["Từ viết tắt", "Từ đầy đủ", "Nghĩa"]] + load_abbr()
            out.append(table_xml(rows, ctx, [1782, 3800, 3190]))
            i += 1
            continue
        out.append(el)
        i += 1
    return out


def strip_stray_field_ends(xml: str) -> str:
    return xml


# ---------------------------------------------------------------- main

def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(THESIS / "build" / "khoa-luan.docx"))
    ap.add_argument("--appendix-diagrams", action="store_true", help="append the full detail diagram set (off: diagrams live in chapters 3-4)")
    ap.add_argument("--work-log", action="store_true", help="include the work log (NHẬT KÍ LÀM VIỆC); off by default")
    args = ap.parse_args()

    z = zipfile.ZipFile(TEMPLATE)
    parts = {n: z.read(n) for n in z.namelist()}
    doc = parts["word/document.xml"].decode("utf-8")
    b0 = doc.index("<w:body>") + len("<w:body>")
    b1 = doc.rindex("</w:body>")
    els = split_top(doc[b0:b1])

    def find(pred, start=0):
        for k in range(start, len(els)):
            if pred(els[k]):
                return k
        raise SystemExit("template marker not found")

    first_ch = find(lambda e: 'w:val="Heading1"' in e and el_text(e).strip() == "GIỚI THIỆU")
    refs_h = find(lambda e: el_text(e).strip() == "TÀI LIỆU THAM KHẢO" and "Heading1N" in e)
    appx_h = find(lambda e: el_text(e).strip() == "PHỤ LỤC" and "Heading1N" in e, refs_h)
    log_h = find(lambda e: el_text(e).strip() == "NHẬT KÍ LÀM VIỆC", appx_h)
    ch_sect = refs_h - 1          # paragraph carrying the chapters' sectPr
    last_sect = find(lambda e: "w:sectPr" in e and e.startswith("<w:p"), log_h)

    ctx = Ctx()
    chapter_files = [(i, THESIS / "chapters" / f) for i, f in enumerate(CHAPTERS, 1)]
    present = [(i, p) for i, p in chapter_files if p.exists()]
    for i, p in chapter_files:
        if not p.exists():
            warn(f"chapter missing: {p.name}")
    back_files = [THESIS / "back" / "phu-luc.md"]
    render_pending(collect_render([p for _, p in present] + [p for p in back_files if p.exists()]))
    prescan(present, ctx)
    refs = load_refs()
    ctx.ref_num = {k: n for n, (k, _l, _t) in enumerate(refs, 1)}

    front = build_front(els[:first_ch], ctx)

    body_parts = []
    for idx, (chap, p) in enumerate(present):
        if idx:
            body_parts.append(PAGE_BREAK)
        body_parts.append(render_md(p, chap, ctx))
    chapters_xml = "".join(body_parts)
    sect_par = els[ch_sect]
    sectpr = re.search(r"<w:sectPr.*?</w:sectPr>", sect_par, re.S).group(0)
    chapters_xml += f"<w:p><w:pPr>{sectpr}</w:pPr></w:p>"

    back = [els[refs_h], refs_xml(refs, ctx)]
    back.append(PAGE_BREAK)
    back.append(els[appx_h])
    letters = 0
    pl = THESIS / "back" / "phu-luc.md"
    if pl.exists():
        txt = pl.read_text(encoding="utf-8")
        letters = len(re.findall(r"^##\s", strip_comments(txt), re.M))
        back.append(render_md(pl, None, ctx, mode="back"))
    else:
        warn("back/phu-luc.md missing")
    if args.appendix_diagrams:
        back.append(appendix_diagrams(ctx, letters + 1))
    if args.work_log:
        back.append(PAGE_BREAK)
        back.append(els[log_h].replace('<w:br w:type="page"/>', ""))
        nk = THESIS / "back" / "nhat-ky.md"
        if nk.exists():
            back.append(render_md(nk, None, ctx, mode="back"))
        else:
            warn("back/nhat-ky.md missing; template log kept")
            back.extend(els[log_h + 1:last_sect])
    # the last paragraph carries the final sectPr: keep it, drop its text
    back.append(re.sub(r"<w:r>.*?</w:r>", "", els[last_sect], flags=re.S))
    back.extend(els[last_sect + 1:])

    toc_entries = [(f"TOC{lv}", (f"{num}. {txt.upper()}" if lv == 1 else f"{num} {txt}"), bid) for lv, num, txt, bid in ctx.toc]
    toc_entries += [("TOC1", t, None) for t in ("TÀI LIỆU THAM KHẢO", "PHỤ LỤC") + (("NHẬT KÍ LÀM VIỆC",) if args.work_log else ())]
    fields = {
        "TOC": toc_field('TOC \\o "1-3" \\h \\z \\u', toc_entries),
        "LOF": toc_field('TOC \\h \\z \\c "Hình"', [("TableofFigures", f"{a}. {b}", c) for a, b, c in ctx.lof["Hình"]]),
        "LOT": toc_field('TOC \\h \\z \\c "Bảng"', [("TableofFigures", f"{a}. {b}", c) for a, b, c in ctx.lof["Bảng"]]),
    }
    front = [fields[f[8:-2]] if f.startswith("@@FIELD:") else f for f in front]
    print(f"toc entries: {len(ctx.toc)}, figures: {len(ctx.lof['Hình'])}, tables: {len(ctx.lof['Bảng'])}")
    new_body = "".join(front) + chapters_xml + "".join(back)
    doc = doc[:b0] + new_body + doc[b1:]
    parts["word/document.xml"] = doc.encode("utf-8")

    # images: relationships + content types
    rels = parts["word/_rels/document.xml.rels"].decode("utf-8")
    add = "".join(f'<Relationship Id="rIdThesisImg{i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/{fn}"/>'
                  for i, (fn, _d) in enumerate(ctx.images, 1))
    parts["word/_rels/document.xml.rels"] = rels.replace("</Relationships>", add + "</Relationships>").encode("utf-8")
    for fn, data in ctx.images:
        parts[f"word/media/{fn}"] = data
    ct = parts["[Content_Types].xml"].decode("utf-8")
    for ext, mime in (("png", "image/png"), ("jpeg", "image/jpeg")):
        if f'Extension="{ext}"' not in ct:
            ct = ct.replace("<Types ", "<Types ", 1).replace("</Types>", f'<Default Extension="{ext}" ContentType="{mime}"/></Types>')
    parts["[Content_Types].xml"] = ct.encode("utf-8")

    # header / footer text
    for name in list(parts):
        if re.match(r"word/header\d+\.xml", name):
            parts[name] = replace_hf_text(parts[name].decode("utf-8"), CONFIG["header"]).encode("utf-8")
        if re.match(r"word/footer\d+\.xml", name) and "sinh" in el_text(parts[name].decode("utf-8")):
            names = " – ".join(s[0] for s in CONFIG["students"])
            parts[name] = replace_hf_text(parts[name].decode("utf-8"), names).encode("utf-8")
    st = parts["word/settings.xml"].decode("utf-8")
    if "w:updateFields" not in st:
        st = re.sub(r"(<w:settings[^>]*>)", r'\1<w:updateFields w:val="true"/>', st, count=1)
    parts["word/settings.xml"] = st.encode("utf-8")

    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    order = ["[Content_Types].xml"] + [n for n in parts if n != "[Content_Types].xml"]
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zo:
        for n in order:
            zo.writestr(n, parts[n])
    size = out.stat().st_size / 1e6
    print(f"wrote {out.relative_to(ROOT) if out.is_relative_to(ROOT) else out} ({size:.1f} MB, {len(ctx.images)} images, "
          f"{len(present)}/8 chapters, {len(refs)} references)")
    todos = sum(len(re.findall(r"\[\[TODO", read_md(p))) for _, p in present)
    print(f"TODO markers in chapters: {todos}")
    for w in warnings:
        print("WARN", w)
    return 0


def replace_hf_text(xml: str, text: str) -> str:
    """Put text in the first plain w:t; blank the other plain text, keep field results (page numbers)."""
    done = [False]
    in_field = [0]

    def walk(m):
        tok = m.group(0)
        if "fldChar" in tok:
            if 'fldCharType="begin"' in tok:
                in_field[0] += 1
            elif 'fldCharType="end"' in tok:
                in_field[0] = max(0, in_field[0] - 1)
            return tok
        if "fldSimple" in tok:
            return tok
        if in_field[0]:
            return tok
        body = re.sub(r"<w:t[^>]*>[^<]*</w:t>", "", tok)
        if not done[0] and re.search(r"<w:t[^>]*>", tok):
            done[0] = True
            return re.sub(r"<w:t[^>]*>[^<]*</w:t>", f'<w:t xml:space="preserve">{esc(text)}</w:t>', tok, count=1)
        return body

    return re.sub(r"<w:r[ >].*?</w:r>|<w:fldSimple.*?</w:fldSimple>", walk, xml, flags=re.S)


if __name__ == "__main__":
    raise SystemExit(main())
