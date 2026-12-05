"""Make thesis copies of the class (dm-*) and state (sd-*) diagrams without internal codes, then render PNG.

Usage: python scripts/thesis/models_for_thesis.py --jar PATH/plantuml-mit.jar [--java PATH/java]

The authoritative sources in docs/models/puml/ are never changed. The copies go to
docs/thesis/figures/models/*.puml (title removed: the Word caption carries it; codes such as
D-, CR-, ST-, SD- stripped from notes) and are rendered to docs/thesis/figures/models/png/.
"""
from __future__ import annotations

import argparse
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "docs" / "models" / "puml"
OUT = ROOT / "docs" / "thesis" / "figures" / "models"
NAMES = ["dm-a", "dm-b1", "dm-b2", "dm-c", "dm-d"] + [f"sd-{i:02d}" for i in range(1, 15)]
CODE = re.compile(r"\b(D-\d+|CR-\d+|ST-\d+|SD-\d+|DM-[A-Z]\d?|QA-\d+|L0[AB]|S\d\d|T08-[\w-]+)\b")


def clean(text: str) -> str:
    lines = []
    for ln in text.splitlines():
        if ln.strip().startswith("title "):
            continue
        # drop parenthesised references made only of internal codes, e.g. "(CR-001 §5, D-076, D-077)"
        ln = re.sub(r"\s*\((?:[^()]*?\b(?:CR|D)-\d+[^()]*)\)", "", ln)
        ln = ln.replace("theo by_days", "phân bổ theo số ngày")
        lines.append(ln)
    out = "\n".join(lines) + "\n"
    out = out.replace("@startuml\n", "@startuml\nskinparam dpi 160\nskinparam defaultFontName Arial\n", 1)
    left = CODE.findall(out)
    if left:
        raise SystemExit(f"internal codes left: {sorted(set(left))}")
    return out


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--jar", required=True)
    ap.add_argument("--java", default="java")
    a = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    files = []
    for n in NAMES:
        dst = OUT / f"{n}.puml"
        dst.write_text(clean((SRC / f"{n}.puml").read_text(encoding="utf-8")), encoding="utf-8")
        files.append(str(dst))
    subprocess.run([a.java, "-Xmx768m", "-Djava.awt.headless=true", "-jar", a.jar, "-charset", "UTF-8",
                    "-tpng", "-o", str(OUT / "png"), *files], check=True)
    print(f"rendered {len(files)} diagrams to {OUT / 'png'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
