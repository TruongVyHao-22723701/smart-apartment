"""Parity of rules_port.py with apps/api/src/modules/ai/anomaly/rules.ts on random series (needs Node >= 22.18).

    python ml/sim/check_rules_parity.py          # from the repo root; exit code 1 on any difference
"""
from __future__ import annotations

import json
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from rules_port import Point, baseline_flag, evaluate_point, loss_pct  # noqa: E402


def find_rules() -> Path:
    for base in [HERE.parent.parent, *HERE.parents]:
        p = base / "apps" / "api" / "src" / "modules" / "ai" / "anomaly" / "rules.ts"
        if p.exists():
            return p
    raise FileNotFoundError("rules.ts not found")


def make_cases(n: int = 4000, seed: int = 7):
    rng = np.random.default_rng(seed)
    points, loss = [], []
    for _ in range(n):
        mode = rng.integers(0, 5)
        h = int(rng.integers(0, 16))
        base = float(rng.uniform(0, 30000)) if mode != 4 else 0.0
        hist = []
        for _ in range(h):
            r = rng.random()
            if r < 0.06:
                hist.append({"value": None, "irregular": False})
            elif r < 0.10:
                hist.append({"value": int(base), "irregular": True})
            elif r < 0.20 or mode == 4:
                hist.append({"value": 0, "irregular": False})
            else:
                hist.append({"value": int(round(base * rng.normal(1, 0.1 if mode != 3 else 0.5))), "irregular": False})
        r = rng.random()
        cur_v = 0 if r < 0.2 else int(round(base * rng.choice([1.0, 1.6, 2.5, 3.0, 3.2, 5.0, 10.0]) * rng.normal(1, 0.05)))
        cur = {"value": None if r > 0.97 else max(cur_v, 0), "irregular": bool(0.95 < r <= 0.97)}
        points.append({"history": hist, "current": cur})
        m = None if rng.random() < 0.05 else int(rng.uniform(-1000, 3_000_000))
        loss.append({"masterM3x1000": m, "unitsM3x1000": int(rng.uniform(0, 3_000_000)), "unitsWithoutValue": int(rng.random() < 0.1)})
    return {"points": points, "loss": loss}


def main() -> int:
    cases = make_cases()
    with tempfile.TemporaryDirectory() as d:
        f = Path(d) / "cases.json"
        f.write_text(json.dumps(cases), encoding="utf-8")
        res = subprocess.run(["node", str(HERE / "parity_rules.mjs"), str(f), str(find_rules())],
                             capture_output=True, text=True, encoding="utf-8")
    if res.returncode != 0:
        print(res.stderr)
        return 1
    ts = json.loads(res.stdout)
    bad = 0
    fired_any = 0
    for c, t in zip(cases["points"], ts["out"]):
        hist = [Point(p["value"], p["irregular"]) for p in c["history"]]
        cur = Point(c["current"]["value"], c["current"]["irregular"])
        py = evaluate_point(hist, cur)
        fired_any += bool(py)
        if py != t["fired"] or baseline_flag(hist, cur) != t["baseline"]:
            bad += 1
    for c, t in zip(cases["loss"], ts["loss"]):
        py = loss_pct(c["masterM3x1000"], c["unitsM3x1000"], c["unitsWithoutValue"])
        if py != t:
            bad += 1
    print(f"parity: {len(cases['points'])} point cases ({fired_any} fire a rule), {len(cases['loss'])} loss cases, differences: {bad}")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
