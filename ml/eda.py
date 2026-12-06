"""EDA of NYC HPD complaints (ygpa-z7cr) and/or 311 residential requests, mapped to the 9 groups.

Input : any CSV in ml/data/raw/ (git-ignored; download in a browser, see README). Output: ml/out/eda_nyc.json.
Run   : python ml/eda.py [csv ...]     No CSV present -> exits with a hint (the Vietnamese dataset does not need it).
Columns recognised (case-insensitive): category = majorcategory | complaint_type | minorcategory; status = statusdescription | status;
dates = receiveddate/created_date and statusdate/closed_date (time to close).
"""
import csv
import json
import sys
from collections import Counter
from datetime import datetime
from pathlib import Path

HERE = Path(__file__).resolve().parent
RAW = HERE / "data" / "raw"
MAP = json.loads((HERE / "taxonomy_nyc.json").read_text(encoding="utf-8"))["map"]
FIRST = {"category": ("majorcategory", "complaint_type", "major_category"), "status": ("statusdescription", "status"),
         "opened": ("receiveddate", "created_date"), "closed": ("statusdate", "closed_date")}


def group(value: str) -> str | None:
    v = value.upper()
    for g, keys in MAP.items():
        if any(k in v for k in keys):
            return g
    return None


def pick(cols: dict[str, str], names: tuple[str, ...]) -> str | None:
    return next((cols[n] for n in names if n in cols), None)


def parse(s: str) -> datetime | None:
    for fmt in ("%Y-%m-%dT%H:%M:%S.%f", "%Y-%m-%dT%H:%M:%S", "%m/%d/%Y %I:%M:%S %p", "%m/%d/%Y"):
        try:
            return datetime.strptime(s, fmt)
        except ValueError:
            pass
    return None


def main() -> None:
    files = [Path(a) for a in sys.argv[1:]] or sorted(RAW.glob("*.csv"))
    if not files:
        print("No CSV in ml/data/raw/. Download one in a browser (README, 'NYC data'), then rerun.")
        return
    report = {}
    for f in files:
        with f.open(encoding="utf-8", newline="") as fh:
            rd = csv.DictReader(fh)
            cols = {c.lower(): c for c in rd.fieldnames or []}
            c_cat, c_st, c_op, c_cl = (pick(cols, FIRST[k]) for k in ("category", "status", "opened", "closed"))
            groups, unmapped, status, days = Counter(), Counter(), Counter(), {}
            n = 0
            for row in rd:
                n += 1
                raw = row.get(c_cat, "") if c_cat else ""
                g = group(raw) if raw else None
                (groups if g else unmapped)[g or raw] += 1
                if c_st:
                    status[row.get(c_st, "")] += 1
                if g and c_op and c_cl and (a := parse(row.get(c_op, ""))) and (b := parse(row.get(c_cl, ""))) and b >= a:
                    days.setdefault(g, []).append((b - a).days)
        med = {g: sorted(v)[len(v) // 2] for g, v in days.items() if v}
        report[f.name] = {"rows": n, "category_column": c_cat, "group_counts": dict(groups.most_common()),
                          "unmapped_top": dict(unmapped.most_common(15)), "status_top": dict(status.most_common(8)),
                          "median_days_to_close_by_group": med}
        print(f.name, n, "rows;", sum(groups.values()), "mapped;", len(unmapped), "unmapped values")
    (HERE / "out").mkdir(exist_ok=True)
    (HERE / "out" / "eda_nyc.json").write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")


if __name__ == "__main__":
    main()
