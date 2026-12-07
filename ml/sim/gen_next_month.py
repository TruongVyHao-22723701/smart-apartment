"""One more month for the demo project: period 2026-12 (DEMO-2, P2 of docs/analysis/ux-dashboard-data-lifecycle-v0.1.md).

Purpose: on staging the presenter runs the loader (db/seed/sim-next.mjs), the dashboard has a new month of readings waiting,
the presenter requests and approves the reading lock on the UI, and A3 runs by itself on that period (DATA-2).
Run from the repo root:  python ml/sim/gen_next_month.py     (writes ml/sim/out/next/*.csv, prints SHA-256 of each)

* Everything of the first 24 periods stays as it is: this script only READS gen_ops (same seed, same units, same streams) and
  the end state in out/water_reading.csv, and writes into the sub-folder out/next/. It never touches out/*.csv, so the
  SHA-256 of the old files and the numbers in the slides and in ml/sim/README.md do not change (gen_ops.py globs out/*.csv only).
* New randomness comes from new streams (tags 21..26), independent of every old stream. Every unit keeps its own stream.
* The cumulative meter value continues from the last row of water_reading.csv: value(2026-12) = value(2026-11) + consumption.
* Story of 2026-12 (all ASSUMPTION, synthetic, D-022): the leak of A-0101 was repaired, the typed reading of B-0703 is right
  again, the vacant B-0805 is back to idle use, the meter of A-0902 is still stuck (third zero period: A3 flags it again),
  and one new leak starts in a unit that had none (NEW_LEAK). A3 on 2026-12 is expected to flag exactly those two.
"""
from __future__ import annotations

import csv
import hashlib
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import gen_ops as G  # noqa: E402
from rules_port import DEFAULT_CFG, Point, evaluate_point, loss_exceeds, loss_pct  # noqa: E402

NEXT = "2026-12"
NEXT_OUT = G.OUT / "next"
NEW_LEAK = "B-0302"  # a normal occupied unit with no label before; the leak adds ~2.2 x its normal use
NEW_LEAK_M3 = 10.0
EXPECTED = {(G.DEMO_STUCK, "zero_streak"), (NEW_LEAK, "zscore")}
TAG_WATER, TAG_ELEC, TAG_MASTER = 21, 22, 23


def last_state() -> dict[tuple[str, str], int]:
    """Last cumulative value (m3 x 1000) per meter, from the committed water_reading.csv."""
    state: dict[tuple[str, str], int] = {}
    with (G.OUT / "water_reading.csv").open(encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f):
            if r["period_code"] == "2026-11":
                state[(r["meter_kind"], r["unit_code"] or r["building_code"])] = int(r["value_m3_x1000"])
    return state


def write_csv(name: str, header: list[str], rows: list[list]) -> None:
    NEXT_OUT.mkdir(parents=True, exist_ok=True)
    with (NEXT_OUT / name).open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(header)
        w.writerows(rows)


def main() -> None:
    units = G.build_units()
    sim = G.simulate(units)  # the 24 old periods, byte-identical to what gen_ops wrote (same streams)
    by = {u["unit_code"]: u for u in units}
    assert by[NEW_LEAK]["household_size"] > 0 and NEW_LEAK not in G.DEMO_UNITS, "NEW_LEAK must be an occupied non-demo unit"
    state = last_state()

    rec_next: dict[str, float] = {}
    true_next: dict[str, float] = {}
    elec_next: dict[str, float] = {}
    labels: list[list] = []
    for u in units:
        code, hh, area = u["unit_code"], u["household_size"], u["area_x100"] / 100
        e_u = float(G.stream(2, code).lognormal(0.0, 0.15))  # the unit's own level: first draw of its old water stream
        e_u2 = float(G.stream(6, code).lognormal(0.0, 0.20))  # and of its old electricity stream
        r = G.stream(TAG_WATER, code)
        eps, idle = float(np.clip(r.normal(1.0, 0.08), 0.0, None)), float(r.uniform(0.0, 0.3))
        re = G.stream(TAG_ELEC, code)
        eps2, idle_e = float(np.clip(re.normal(1.0, 0.08), 0.0, None)), float(re.uniform(5.0, 15.0))
        t = idle if hh == 0 else hh * 4.5 * G.s_water(NEXT) * e_u * eps
        ek = idle_e if hh == 0 else (60 + 85 * hh + 1.2 * area) * G.s_elec(NEXT) * e_u2 * eps2
        rec = t
        if code == NEW_LEAK:
            t += NEW_LEAK_M3
            rec = t
            labels.append([code, u["building_code"], NEXT, NEXT, "leak", NEW_LEAK_M3, "zscore"])
        if code == G.DEMO_STUCK:
            rec = 0.0  # still stuck: the water flows (master meter sees it), the unit meter shows nothing
            labels.append([code, u["building_code"], NEXT, NEXT, "meter_stuck", 0.0, "zero_streak"])
        true_next[code], rec_next[code] = round(t, 3), round(rec, 3)
        elec_next[code] = round(ek, 3)

    master_next: dict[str, float] = {}
    for b, _, _ in G.BUILDINGS:
        L = float(G.stream(TAG_MASTER, b).normal(0.08, 0.02))
        master_next[b] = round(sum(true_next[u["unit_code"]] for u in units if u["building_code"] == b) * (1 + L), 3)

    # --- water_reading_2026-12.csv: same columns as water_reading.csv, one row per meter ---------------------------------
    wrows = []
    for u in units:
        c = G.fmt3(rec_next[u["unit_code"]])
        assert c >= 0
        wrows.append(["unit", u["unit_code"], u["building_code"], NEXT, state[("unit", u["unit_code"])] + c, c])
    for b, _, _ in G.BUILDINGS:
        c = G.fmt3(master_next[b])
        wrows.append(["master", "", b, NEXT, state[("master", b)] + c, c])
    write_csv("water_reading_2026-12.csv", ["meter_kind", "unit_code", "building_code", "period_code", "value_m3_x1000", "consumption_m3_x1000"], wrows)
    write_csv("elec_reading_2026-12.csv", ["unit_code", "building_code", "period_code", "kwh_x1000"],
              [[u["unit_code"], u["building_code"], NEXT, G.fmt3(elec_next[u["unit_code"]])] for u in units])
    labels.sort(key=lambda x: x[0])
    write_csv("anomaly_label_2026-12.csv", ["unit_code", "building_code", "period_from", "period_to", "kind", "magnitude", "expected_rule"], labels)

    # --- A3 on the new period (rules_port = rules.ts) ----------------------------------------------------------------
    got = []
    for u in units:
        code = u["unit_code"]
        hist = [Point(G.fmt3(v)) for v in sim["true"][code]["rec"]]
        for rule in evaluate_point(hist, Point(G.fmt3(rec_next[code])), DEFAULT_CFG):
            got.append((code, rule, ""))
    for b, _, _ in G.BUILDINGS:
        s = sum(G.fmt3(rec_next[u["unit_code"]]) for u in units if u["building_code"] == b)
        pct = loss_pct(G.fmt3(master_next[b]), s, 0)
        if loss_exceeds(pct, DEFAULT_CFG):
            got.append((f"building {b}", "master_loss", f"{pct}"))
    got_set = {(a, b) for a, b, _ in got}
    write_csv("flags_2026-12.csv", ["subject", "rule", "detail", "expected"],
              [[a, b, c, "yes" if (a, b) in EXPECTED else "NO (unexpected, natural false alarm)"] for a, b, c in got])
    print(f"flags {NEXT}: {len(got)} total, expected {len(EXPECTED)}, unexpected {sorted(got_set - EXPECTED)}")
    assert not (EXPECTED - got_set), f"expected flags missing at {NEXT}: {EXPECTED - got_set}"
    for fixed in (G.DEMO_LEAK, G.DEMO_TYPO, G.DEMO_VACANT, G.DEMO_CONTROL):
        assert not any(a == fixed for a, _ in got_set), f"{fixed} must not be flagged in {NEXT}"

    # --- the old files are untouched: compare with SHA256SUMS ----------------------------------------------------------
    for line in (G.OUT / "SHA256SUMS").read_text(encoding="utf-8").splitlines():
        digest, name = line.split("  ")
        assert hashlib.sha256((G.OUT / name).read_bytes()).hexdigest() == digest, f"{name} changed: do not regenerate the old periods here"

    total = sum(int(r[5]) for r in wrows if r[0] == "unit")
    print(f"units {len(units)}, total unit use {total / 1000:.1f} m3, master A {G.fmt3(master_next['A']) / 1000:.1f} m3, master B {G.fmt3(master_next['B']) / 1000:.1f} m3")
    sums = []
    for p in sorted(NEXT_OUT.glob("*.csv")):
        h = hashlib.sha256(p.read_bytes()).hexdigest()
        sums.append(f"{h}  {p.name}")
        print(f"{h}  {p.name}  ({p.stat().st_size:,} bytes)")
    (NEXT_OUT / "SHA256SUMS").write_text("\n".join(sums) + "\n", encoding="utf-8", newline="\n")
    (NEXT_OUT / "next_summary.json").write_text(json.dumps(dict(period=NEXT, flags=[list(x) for x in got], new_leak=NEW_LEAK), ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
