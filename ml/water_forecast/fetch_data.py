"""Download the two public datasets into ml/water_forecast/data/ (git-ignored, never committed).

- LEAD1.0 small (200 buildings, hourly electricity, expert point labels), github.com/samy101/lead-dataset.
  Licence per the e-Energy '22 record: CC BY-NC-ND 4.0 (SOURCE CLAIM; the repo has no LICENSE file). Used locally,
  for evaluation only; neither the data nor anything derived from it is committed or shipped.
- Building Data Genome 2, water_cleaned.csv + metadata.csv, github.com/buds-lab/building-data-genome-project-2,
  licence CC BY-SA (repo LICENSE). The forecaster weights in out/model.json are derived from it (attribution in model.json).

Run: python ml/water_forecast/fetch_data.py   (no personal data is sent; plain HTTPS GET)
"""
from __future__ import annotations

import hashlib
import sys
import urllib.request
from pathlib import Path

DATA = Path(__file__).resolve().parent / "data"
FILES = {
    "lead1.0-small.zip": (
        "https://raw.githubusercontent.com/samy101/lead-dataset/main/data/lead1.0-small.zip",
        "b0e34c66c0c4ce780b7bb19b199d33e19210675f16be102a5ac32d6b22e39d8f",
    ),
    "bdg2_water_cleaned.csv": (
        "https://media.githubusercontent.com/media/buds-lab/building-data-genome-project-2/master/data/meters/cleaned/water_cleaned.csv",
        "cf3474e7d3ca89b7e04674ef80ed6d6248473f5ccd523b1624ad73625d5fb220",
    ),
    "bdg2_metadata.csv": (
        "https://media.githubusercontent.com/media/buds-lab/building-data-genome-project-2/master/data/metadata/metadata.csv",
        "992d0b29f24f96ad4332bc4dbb534b7bdd7dd2689aad093f94e93068ecddca02",
    ),
}


def sha256(p: Path) -> str:
    h = hashlib.sha256()
    with p.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def main() -> int:
    DATA.mkdir(parents=True, exist_ok=True)
    for name, (url, want) in FILES.items():
        dst = DATA / name
        if not dst.exists() or sha256(dst) != want:
            print(f"GET {url}")
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (thesis-research)"})
            with urllib.request.urlopen(req, timeout=120) as r, dst.open("wb") as fh:
                fh.write(r.read())
        got = sha256(dst)
        if got != want:
            print(f"SHA-256 mismatch for {name}: {got}", file=sys.stderr)
            return 1
        print(f"ok {name}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
