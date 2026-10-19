#!/usr/bin/env python3
"""Tạo bản xem trực quan (HTML) cho các file .md có sơ đồ Mermaid.
Dùng: python docs/tools/build-viewer.py [file.md ...]  (mặc định: mọi .md dưới docs/)
Kết quả: docs/viewer/<tên>.html (tự chứa nội dung; tải marked + mermaid từ CDN jsDelivr)."""
import json, pathlib, sys, html

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / "docs" / "viewer"
TPL = """<!doctype html><html lang="vi"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>__TITLE__</title>
<style>body{font:15px/1.6 system-ui,sans-serif;max-width:1100px;margin:24px auto;padding:0 16px;color:#222}
table{border-collapse:collapse;display:block;overflow:auto}td,th{border:1px solid #ccc;padding:4px 8px}
th{background:#f3f3f3}pre{background:#f6f6f6;padding:10px;overflow:auto}code{font-size:13px}
.mermaid{background:#fff;border:1px solid #ddd;padding:8px;margin:12px 0;overflow:auto}
@media (prefers-color-scheme:dark){body{background:#161616;color:#ddd}th{background:#222}td,th{border-color:#444}pre{background:#222}.mermaid{background:#fafafa}}</style>
</head><body><div id="c">Đang tải…</div>
<script src="https://cdn.jsdelivr.net/npm/marked@12.0.2/marked.min.js"></script>
<script type="module">
import mermaid from "https://cdn.jsdelivr.net/npm/mermaid@10.9.1/dist/mermaid.esm.min.mjs";
const md = __MD__;
const c = document.getElementById("c");
c.innerHTML = marked.parse(md);
c.querySelectorAll("pre > code.language-mermaid").forEach(el => {
  const d = document.createElement("div"); d.className = "mermaid"; d.textContent = el.textContent;
  el.parentElement.replaceWith(d);
});
mermaid.initialize({startOnLoad:false, securityLevel:"strict"});
await mermaid.run({querySelector:".mermaid"});
</script></body></html>"""

def build(p: pathlib.Path):
    md = p.read_text(encoding="utf-8")
    OUT.mkdir(parents=True, exist_ok=True)
    out = OUT / (p.stem + ".html")
    data = json.dumps(md, ensure_ascii=False).replace("</", "<\/")
    out.write_text(TPL.replace("__TITLE__", html.escape(p.stem)).replace("__MD__", data), encoding="utf-8")
    print(out)

files = [pathlib.Path(a).resolve() for a in sys.argv[1:]] or [
    f for f in (ROOT / "docs").rglob("*.md") if "viewer" not in f.parts]
for f in files:
    build(f)
