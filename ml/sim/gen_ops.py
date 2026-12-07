"""Operational simulation data for the demo project (D-186/D-187/D-188, CR-012). Deterministic, numpy only.

Plan: docs/plan/pivot-data-analytics-0712.md section C; data dictionary: docs/plan/kpi-dashboard-spec-0712.md section 1.
Run from the repo root:  python ml/sim/gen_ops.py            (writes ml/sim/out/*.csv, prints SHA-256 of each)

* 120 units of the existing seed (db/seed/data.mjs: 2 buildings x 10 floors x 6 units, code A-0305, area by position
  68.50 / 74.20 / 91.60 m2). The area is read from the same rule, never redrawn.
* 25 water readings per meter: 2024-11 (first index) -> 2026-11; 24 consumption periods 2024-12 -> 2026-11.
* Every unit has its own random stream (SeedSequence [SEED, tag, crc32(unit code)]), so reordering units changes nothing.
* Everything is ASSUMPTION (synthetic data, D-022); the constants are listed in the notebook parameter table.
* The script asserts the anomaly flags of period 2026-11 (plan C.3) by re-running the A3 rules (rules_port.py). A flag
  outside the expected set is written to out/flags_2026-11.csv and printed, never edited by hand.
"""
from __future__ import annotations

import csv
import hashlib
import json
import math
import sys
import zlib
from datetime import date, datetime, timedelta
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from rules_port import DEFAULT_CFG, Point, evaluate_point, loss_exceeds, loss_pct, zscore_of  # noqa: E402

SEED = 20261207
HERE = Path(__file__).resolve().parent
OUT = HERE / "out"
AS_OF = date(2026, 12, 7)  # "today" of the simulated world: payments and tickets after this date are not yet known

# ---- calendar ------------------------------------------------------------------------------------------------------
PERIODS = [f"{2024 + (10 + i) // 12}-{(10 + i) % 12 + 1:02d}" for i in range(25)]  # 2024-11 ... 2026-11
assert PERIODS[0] == "2024-11" and PERIODS[-1] == "2026-11"
CONS = PERIODS[1:]  # 24 consumption periods
LAST = len(CONS) - 1  # index of 2026-11 in CONS
J = {p: i for i, p in enumerate(CONS)}
RANDOM_LAST = J["2026-08"]  # random anomalies only up to this period (plan C8)
RANDOM_FIRST = J["2025-06"]  # and from the 7th period on, so the rules (min 6 periods) can see them

# ---- seed facts (db/seed/data.mjs, demo-rich-data.mjs) --------------------------------------------------------------
BUILDINGS = [("A", 10, 2019), ("B", 10, 2021)]  # code, floors, handover_year (ASSUMPTION)
UNITS_PER_FLOOR = 6
AREA_X100 = [6850, 7420, 9160, 9160, 7420, 6850]  # by position 1..6
UNIT_WITHOUT_AREA = "B-1006"  # the seed leaves it NULL (EX-302 fixture); the simulation treats it as position 6
MGMT_PRICE_PER_M2 = 9500
PARKING_PRICE = {"car": 1_200_000, "motorbike": 120_000}
WATER_TIERS = [(0, 10, 6000), (10, 20, 7500), (20, None, 9000)]  # m3 from, to, VND per m3

# ---- demo labels (plan C.3) ----------------------------------------------------------------------------------------
DEMO_LEAK = "A-0101"  # cudan.demo, 2PN, 3 people
DEMO_VACANT = "B-0805"
DEMO_STUCK = "A-0902"
DEMO_TYPO = "B-0703"
DEMO_CONTROL = "A-0703"  # 3PN, 5 people: high but right for the household
DEMO_FORCE_OCCUPIED = {DEMO_LEAK: 3, DEMO_STUCK: None, DEMO_TYPO: None, DEMO_CONTROL: 5}
LEAK_M3 = 11.0
MASTER_LOSS_ADD = 0.14  # added to the building's base loss share (percentage points / 100)
DEMO_UNITS = {DEMO_LEAK, DEMO_VACANT, DEMO_STUCK, DEMO_TYPO, DEMO_CONTROL}


def stream(tag: int, key: str = "") -> np.random.Generator:
    return np.random.default_rng(np.random.SeedSequence([SEED, tag, zlib.crc32(key.encode())]))


def month_of(period: str) -> int:
    return int(period[5:7])


# =====================================================================================================================
# 1. profiles
# =====================================================================================================================
ORIENT = {1: "ĐN", 2: "Đ", 3: "ĐB", 4: "TN", 5: "T", 6: "TB"}
VIEW = {
    "A": {"Đ": "song", "ĐN": "song", "ĐB": "ho_boi", "TN": "noi_khu", "T": "noi_khu", "TB": "pho"},
    "B": {"Đ": "ho_boi", "ĐN": "ho_boi", "ĐB": "song", "TN": "pho", "T": "noi_khu", "TB": "noi_khu"},
}
HH_2PN = [(2, 0.25), (3, 0.40), (4, 0.30), (5, 0.05)]
HH_3PN = [(3, 0.30), (4, 0.40), (5, 0.25), (6, 0.05)]


def pick(table, u: float) -> int:
    acc = 0.0
    for value, p in table:
        acc += p
        if u < acc:
            return value
    return table[-1][0]


def unit_code(b: str, floor: int, pos: int) -> str:
    return f"{b}-{floor:02d}{pos:02d}"


def build_units() -> list[dict]:
    rows = []
    for b, floors, _ in BUILDINGS:
        for floor in range(1, floors + 1):
            for pos in range(1, UNITS_PER_FLOOR + 1):
                code = unit_code(b, floor, pos)
                r = stream(1, code)
                u_ten, u_hh, u_fur, u_par, u_pet, u_veh = (r.random() for _ in range(6))
                three = pos in (3, 4)
                tenure = "owner" if u_ten < 0.62 else "tenant" if u_ten < 0.88 else "vacant"
                hh = pick(HH_3PN if three else HH_2PN, u_hh)
                # forced demo facts (the draws above are made anyway, so other units do not move)
                if code == DEMO_VACANT:
                    tenure = "vacant"
                if code in DEMO_FORCE_OCCUPIED:
                    if tenure == "vacant":
                        tenure = "owner"
                    if DEMO_FORCE_OCCUPIED[code]:
                        hh = DEMO_FORCE_OCCUPIED[code]
                if code == DEMO_LEAK:
                    tenure = "owner"  # the demo resident account
                if tenure == "vacant":
                    hh = 0
                area_x100 = AREA_X100[pos - 1]
                orient = ORIENT[pos]
                furnished = "none" if u_fur < 0.30 else "basic" if u_fur < 0.80 else "full"
                parking = 0 if u_par < 0.35 else 1 if u_par < 0.90 else 2
                view = VIEW[b][orient]
                rent = area_x100 / 100 * 220_000 * (1.08 if view == "song" else 1.0) * (1.10 if furnished == "full" else 1.0)
                rows.append(
                    dict(
                        unit_code=code, building_code=b, floor=floor, position=pos,
                        unit_type="3PN" if three else "2PN", bedrooms=3 if three else 2,
                        bathrooms=1 if pos in (1, 6) else 2, orientation=orient, corner="true" if pos in (1, 6) else "false",
                        view=view, furnished=furnished, parking_slots=parking, pets_allowed="true" if u_pet < 0.60 else "false",
                        household_size=hh, tenure=tenure, ref_rent_vnd=int(rent / 100_000 + 0.5) * 100_000,
                        area_x100=area_x100, vehicle="car" if u_veh < 0.35 else "motorbike",
                    )
                )
    return rows


# =====================================================================================================================
# 2. water and electricity
# =====================================================================================================================
def s_water(period: str) -> float:
    if period in ("2025-01", "2026-02"):  # Tet
        return 0.80
    return 1.08 if 4 <= month_of(period) <= 8 else 1.0


def s_elec(period: str) -> float:
    m = month_of(period)
    return 1.30 if 4 <= m <= 8 else 0.90 if m in (12, 1, 2) else 1.0


def random_events(u: dict) -> list[dict]:
    """Random anomalies for one unit: only occupied non-demo units, 2025-06 -> 2026-08, 1-3 periods, 2 apart."""
    r = stream(3, u["unit_code"])
    ev, free_from = [], RANDOM_FIRST
    draws = r.random((RANDOM_LAST + 1, 5))  # one block of draws per period keeps the stream independent of the events
    eligible = u["household_size"] > 0 and u["unit_code"] not in DEMO_UNITS
    for j in range(RANDOM_FIRST, RANDOM_LAST + 1):
        u0, ukind, udur, umag, _ = draws[j]
        if not eligible or j < free_from or u0 >= 0.010:
            continue
        kind = "leak" if ukind < 0.60 else "meter_stuck" if ukind < 0.80 else "burst"
        if kind == "leak":
            dur, mag, rule = 1 + int(udur * 3), round(0.30 + 0.60 * umag, 3), "zscore"  # share of the unit's normal use
        elif kind == "meter_stuck":
            dur, mag, rule = 2 + int(udur * 2), 0.0, "zero_streak"  # one zero period is not a stuck meter by rule
        else:
            dur, mag, rule = 1, round(3.0 + 2.0 * umag, 2), "jump"  # x3-x5 for one period
        dur = min(dur, RANDOM_LAST - j + 1)
        ev.append(dict(j=j, dur=dur, kind=kind, mag=mag, rule=rule))
        free_from = j + dur + 2
    return ev


def simulate(units: list[dict]) -> dict:
    """True and recorded consumption (m3) per unit, electricity, labels."""
    true_c, rec_c, elec, labels = {}, {}, {}, []
    for u in units:
        code, hh, area = u["unit_code"], u["household_size"], u["area_x100"] / 100
        w, e = stream(2, code), stream(6, code)
        e_u, eps = float(w.lognormal(0.0, 0.15)), np.clip(w.normal(1.0, 0.08, len(CONS)), 0.0, None)
        idle, repair = w.uniform(0.0, 0.3, len(CONS)), w.uniform(0.5, 2.0, len(CONS))
        first = float(w.uniform(100.0, 900.0))
        e_u2, eps2 = float(e.lognormal(0.0, 0.20)), np.clip(e.normal(1.0, 0.08, len(CONS)), 0.0, None)
        idle_e = e.uniform(5.0, 15.0, len(CONS))
        t = np.zeros(len(CONS))
        ek = np.zeros(len(CONS))
        for j, p in enumerate(CONS):
            if hh == 0:
                t[j], ek[j] = idle[j], idle_e[j]
            else:
                t[j] = hh * 4.5 * s_water(p) * e_u * eps[j]
                ek[j] = (60 + 85 * hh + 1.2 * area) * s_elec(p) * e_u2 * eps2[j]
        rec = t.copy()
        # random anomalies (<= 2026-08)
        for ev in random_events(u):
            base = hh * 4.5
            for j in range(ev["j"], ev["j"] + ev["dur"]):
                if ev["kind"] == "leak":
                    t[j] += ev["mag"] * base
                    rec[j] = t[j]
                elif ev["kind"] == "burst":
                    t[j] *= ev["mag"]
                    rec[j] = t[j]
                else:
                    rec[j] = 0.0  # stuck: the water still flows (master meter sees it), the unit meter shows nothing
            m = round(ev["mag"] * base, 3) if ev["kind"] == "leak" else ev["mag"]
            labels.append((code, u["building_code"], CONS[ev["j"]], CONS[ev["j"] + ev["dur"] - 1], ev["kind"], m, ev["rule"]))
        # demo events (plan C.3)
        dr = stream(4, code)
        if code == DEMO_LEAK:
            t[LAST] += LEAK_M3
            rec[LAST] = t[LAST]
            labels.append((code, u["building_code"], CONS[LAST], CONS[LAST], "leak", LEAK_M3, "zscore"))
        if code == DEMO_VACANT:
            for j in (LAST - 1, LAST):
                t[j] = float(dr.uniform(6.0, 8.0))
                rec[j] = t[j]
            labels.append((code, u["building_code"], CONS[LAST - 1], CONS[LAST], "vacant_usage", round(float(rec[LAST - 1:].mean()), 3), "jump"))
        if code == DEMO_STUCK:
            rec[LAST - 1] = rec[LAST] = 0.0
            labels.append((code, u["building_code"], CONS[LAST - 1], CONS[LAST], "meter_stuck", 0.0, "zero_streak"))
        if code == DEMO_TYPO:
            rec[LAST] = t[LAST] * 10  # the typed reading is one digit too long: x10
            labels.append((code, u["building_code"], CONS[LAST], CONS[LAST], "typo", 10.0, "jump"))
        if code == DEMO_CONTROL:
            labels.append((code, u["building_code"], CONS[LAST], CONS[LAST], "none", 0.0, "none"))
        true_c[code] = dict(first=first, t=np.round(t, 3), rec=np.round(rec, 3))
        elec[code] = np.round(ek, 3)
    return dict(true=true_c, elec=elec, labels=labels)


def master_series(units, sim) -> dict:
    """Master meter per building: sum of TRUE use x (1 + L), L ~ N(0.08, 0.02). Plan C.3: building A, 2026-11, base loss + 14 points."""
    out = {}
    for b, _, _ in BUILDINGS:
        r = stream(5, b)
        first = float(r.uniform(2000.0, 6000.0))
        L = r.normal(0.08, 0.02, len(CONS))
        cons = []
        for j in range(len(CONS)):
            s = sum(sim["true"][u["unit_code"]]["t"][j] for u in units if u["building_code"] == b)
            if b == "A" and j == LAST:
                base_loss = L[j] / (1 + L[j])
                cons.append(s / (1 - (base_loss + MASTER_LOSS_ADD)))
            else:
                cons.append(s * (1 + L[j]))
        out[b] = dict(first=first, c=cons)
    return out


# =====================================================================================================================
# 3. fees, tickets, bookings, QR (notebook only)
# =====================================================================================================================
def water_amount(milli: int) -> int:
    total = 0.0
    for lo, hi, price in WATER_TIERS:
        top = float("inf") if hi is None else hi * 1000
        total += max(0, min(milli, top) - lo * 1000) * price / 1000
    return int(total + 0.5)


def next_month_15(period: str) -> date:
    y, m = int(period[:4]), int(period[5:7])
    return date(y + (m == 12), m % 12 + 1, 15)


def gen_fees(units, sim) -> list[list]:
    rows = []
    for u in units:
        code = u["unit_code"]
        r = stream(7, code)
        ub = r.random()
        beh = "on_time" if ub < 0.80 else "late_1_30" if ub < 0.92 else "late_31_90" if ub < 0.97 else "chronic"
        draws = r.random((len(CONS), 2))
        mgmt = int(u["area_x100"] * MGMT_PRICE_PER_M2 / 100 + 0.5)
        park = u["parking_slots"] * PARKING_PRICE[u["vehicle"]]
        for j, p in enumerate(CONS):
            milli = int(round(sim["true"][code]["rec"][j] * 1000))
            water = water_amount(milli)
            amount = mgmt + water + park
            due = next_month_15(p)
            if beh == "on_time":
                paid = due - timedelta(days=int(draws[j, 0] * 14))
            elif beh == "late_1_30":
                paid = due + timedelta(days=1 + int(draws[j, 0] * 30))
            elif beh == "late_31_90":
                paid = due + timedelta(days=31 + int(draws[j, 0] * 60))
            else:
                paid = None
            if paid is not None and paid > AS_OF:
                paid = None
            rows.append([code, u["building_code"], p, mgmt, water, park, amount, due.isoformat(),
                         paid.isoformat() if paid else "", amount if paid else 0, beh])
    return rows


SCOPES = [("internal", 0.70), ("common", 0.20), ("warranty", 0.07), ("outside", 0.03)]
CATEGORIES = {
    "internal": ["Điện nước trong căn", "Ổ cắm, công tắc", "Cửa, khóa", "Thấm dột", "Điều hòa"],
    "common": ["Đèn hành lang", "Thang máy", "Vệ sinh khu chung", "Máy bơm"],
    "warranty": ["Thấm trần WC", "Nứt tường", "Sơn bong"],
    "outside": ["Internet", "Điện lực", "Cấp nước"],
}
AMENITIES = ["Hồ bơi", "Phòng gym", "Khu BBQ", "Phòng sinh hoạt chung"]


def month_start(p: str) -> datetime:
    return datetime(int(p[:4]), int(p[5:7]), 1)


def month_days(p: str) -> int:
    y, m = int(p[:4]), int(p[5:7])
    return (date(y + (m == 12), m % 12 + 1, 1) - date(y, m, 1)).days


def gen_tickets(units) -> list[list]:
    r = stream(11)
    rows, n = [], 0
    sigma = math.log(96 / 26) / 1.2816  # median 26 h, p90 ~ 96 h
    for p in CONS:
        lam = 3 / 100 * len(units) * (1.3 if 6 <= month_of(p) <= 10 else 1.0)
        for _ in range(int(r.poisson(lam))):
            n += 1
            u = units[int(r.integers(len(units)))]
            scope = pick([(i, w) for i, (_, w) in enumerate(SCOPES)], r.random())
            scope = SCOPES[scope][0]
            cat = CATEGORIES[scope][int(r.integers(len(CATEGORIES[scope])))]
            created = month_start(p) + timedelta(days=float(r.random() * month_days(p)), hours=0)
            created = created.replace(hour=int(r.integers(7, 21)), minute=int(r.integers(0, 60)), second=0, microsecond=0)
            hours = float(r.lognormal(math.log(26), sigma))
            closed = created + timedelta(hours=hours)
            ur = r.random()
            score = 5 if ur < 0.40 else 4 if ur < 0.75 else 3 if ur < 0.90 else 2 if ur < 0.96 else 1
            due = created + timedelta(hours=72)
            if closed.date() > AS_OF:
                rows.append([f"T{n:04d}", "" if scope == "common" else u["unit_code"], u["building_code"],
                             created.isoformat(timespec="minutes"), scope, cat, "open", "", "", due.isoformat(timespec="minutes"), "", ""])
            else:
                rows.append([f"T{n:04d}", "" if scope == "common" else u["unit_code"], u["building_code"],
                             created.isoformat(timespec="minutes"), scope, cat, "closed", closed.isoformat(timespec="minutes"),
                             round(hours, 1), due.isoformat(timespec="minutes"), "true" if closed <= due else "false", score])
    return rows


def gen_bookings(units) -> list[list]:
    r = stream(12)
    rows, n = [], 0
    for p in CONS:
        for _ in range(int(r.poisson(8 / 100 * len(units)))):
            n += 1
            u = units[int(r.integers(len(units)))]
            w = [0.35 if 4 <= month_of(p) <= 8 else 0.12, 0.25, 0.25, 0.15]
            am = AMENITIES[int(np.searchsorted(np.cumsum(w) / sum(w), r.random()))]
            start = month_start(p) + timedelta(days=int(r.integers(month_days(p))), hours=int(r.integers(8, 21)))
            hours = int(r.integers(1, 4))
            ur = r.random()
            status = "attended" if ur < 0.85 else "cancelled" if ur < 0.95 else "no_show"
            if start.date() > AS_OF:
                status = "confirmed"
            rows.append([f"B{n:04d}", u["unit_code"], u["building_code"], am, start.isoformat(timespec="minutes"), hours, status])
    return rows


def gen_qr(units) -> list[list]:
    r = stream(13)
    rows, n = [], 0
    for p in CONS:
        for _ in range(int(r.poisson(1.5 * len(units)))):
            n += 1
            u = units[int(r.integers(len(units)))]
            day = int(r.integers(month_days(p)))
            hour = int(np.clip(r.normal(17.5, 4.0), 7, 22))
            at = month_start(p) + timedelta(days=day, hours=hour, minutes=int(r.integers(0, 60)))
            ur, uk = r.random(), r.random()
            kind = "guest" if uk < 0.70 else "delivery" if uk < 0.92 else "contractor"
            result = "ok" if ur < 0.96 else "expired" if ur < 0.99 else "invalid"
            if at.date() <= AS_OF:
                rows.append([f"Q{n:05d}", u["building_code"], u["unit_code"], at.isoformat(timespec="minutes"), kind, result])
    return rows


# =====================================================================================================================
# 4. output
# =====================================================================================================================
def write_csv(name: str, header: list[str], rows: list[list]) -> Path:
    path = OUT / name
    with path.open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(header)
        w.writerows(rows)
    return path


def fmt3(x: float) -> int:
    return int(round(x * 1000))


def flags_at(units, sim, master, j: int) -> list[tuple[str, str, str]]:
    """Rules at consumption period index j: (unit or building, rule, detail)."""
    out = []
    for u in units:
        code = u["unit_code"]
        series = [Point(fmt3(v)) for v in sim["true"][code]["rec"]]
        for rule in evaluate_point(series[:j], series[j], DEFAULT_CFG):
            out.append((code, rule, ""))
    for b, _, _ in BUILDINGS:
        m = fmt3(master[b]["c"][j])
        s = sum(fmt3(sim["true"][u["unit_code"]]["rec"][j]) for u in units if u["building_code"] == b)
        pct = loss_pct(m, s, 0)
        if loss_exceeds(pct, DEFAULT_CFG):
            out.append((f"building {b}", "master_loss", f"{pct}"))
    return out


def targets(units, sim, master) -> dict:
    """Numbers for the demo script (plan section I), computed in plain Python; the notebook recomputes with pandas."""
    rec = {u["unit_code"]: [fmt3(x) / 1000 for x in sim["true"][u["unit_code"]]["rec"]] for u in units}
    bsum = lambda b, j: sum(rec[u["unit_code"]][j] for u in units if u["building_code"] == b)  # noqa: E731
    t = {}
    for b in ("A", "B"):
        s, sp, sy = bsum(b, LAST), bsum(b, LAST - 1), bsum(b, LAST - 12)
        m = fmt3(master[b]["c"][LAST]) / 1000
        mp = fmt3(master[b]["c"][LAST - 1]) / 1000
        t[f"building_{b}"] = dict(
            water_m3=round(s, 3), prev_m3=round(sp, 3), mom_pct=round((s / sp - 1) * 100, 2),
            same_period_last_year_m3=round(sy, 3), yoy_pct=round((s / sy - 1) * 100, 2),
            master_m3=m, loss_pct=round((m - s) / m * 100, 2), prev_master_m3=mp, prev_loss_pct=round((mp - bsum(b, LAST - 1)) / mp * 100, 2),
        )
    c = rec[DEMO_LEAK]
    hist = [Point(fmt3(x)) for x in c[:LAST]]
    mean, sd, z = zscore_of(hist, Point(fmt3(c[LAST])))
    by = {u["unit_code"]: u for u in units}
    me = by[DEMO_LEAK]

    def hh_group(h: int) -> str:
        return "1" if h == 1 else "2" if h == 2 else "3-4" if h <= 4 else "5+"

    peers = [u for u in units if u["unit_type"] == me["unit_type"] and u["household_size"] > 0 and hh_group(u["household_size"]) == hh_group(me["household_size"])]
    med = float(np.median([rec[u["unit_code"]][LAST] for u in peers]))
    last6 = c[LAST - 6:LAST]
    t["A-0101"] = dict(
        c_m3=c[LAST], prev_m3=c[LAST - 1], u2_mom_pct=round((c[LAST] / c[LAST - 1] - 1) * 100, 2),
        same_period_last_year_m3=c[LAST - 12], u3_yoy_pct=round((c[LAST] / c[LAST - 12] - 1) * 100, 2),
        u4_vs_mean6=round(c[LAST] / (sum(last6) / 6), 3), peer_group=f"{me['unit_type']} / {hh_group(me['household_size'])} nguoi / n={len(peers)}",
        peer_median_m3=round(med, 3), u5_vs_peer_median=round(c[LAST] / med, 3), u6_m3_per_person=round(c[LAST] / me["household_size"], 3),
        window_mean_m3=round(mean / 1000, 3), window_sd_m3=round(sd / 1000, 3), z=round(z, 2),
        jump_threshold_m3=round(3 * mean / 1000, 3), series_13=[round(x, 3) for x in c[LAST - 12:]],
    )
    return t


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    units = build_units()
    sim = simulate(units)
    master = master_series(units, sim)

    # --- contract files ------------------------------------------------------------------------------------------
    write_csv("project_profile.csv",
              ["project_code", "name", "province", "ward", "street_address", "latitude", "longitude", "common_amenities"],
              [["SA-DEMO", "Dự án Demo (dữ liệu tổng hợp)", "Thành phố Hồ Chí Minh", "Phường Sông Xanh", "12 đường Số 9 (địa chỉ giả)",
                "10.789412", "106.731208", "Hồ bơi|Phòng gym|Sân chơi trẻ em|Hầm xe|Thang máy|Khu BBQ|Phòng sinh hoạt chung"]])
    write_csv("building_profile.csv", ["building_code", "floors", "handover_year"], [[b, f, y] for b, f, y in BUILDINGS])
    cols = ["unit_code", "building_code", "floor", "position", "unit_type", "bedrooms", "bathrooms", "orientation", "corner", "view",
            "furnished", "parking_slots", "pets_allowed", "household_size", "tenure", "ref_rent_vnd"]
    write_csv("unit_profile.csv", cols, [[u[c] for c in cols] for u in units])

    wrows = []
    for u in units:
        d = sim["true"][u["unit_code"]]
        v = fmt3(d["first"])
        wrows.append(["unit", u["unit_code"], u["building_code"], PERIODS[0], v, ""])
        for j, p in enumerate(CONS):
            c = fmt3(d["rec"][j])
            assert c >= 0
            v += c
            wrows.append(["unit", u["unit_code"], u["building_code"], p, v, c])
    for b, _, _ in BUILDINGS:
        v = fmt3(master[b]["first"])
        wrows.append(["master", "", b, PERIODS[0], v, ""])
        for j, p in enumerate(CONS):
            c = fmt3(master[b]["c"][j])
            v += c
            wrows.append(["master", "", b, p, v, c])
    write_csv("water_reading.csv", ["meter_kind", "unit_code", "building_code", "period_code", "value_m3_x1000", "consumption_m3_x1000"], wrows)

    erows = [[u["unit_code"], u["building_code"], p, fmt3(sim["elec"][u["unit_code"]][j])] for u in units for j, p in enumerate(CONS)]
    write_csv("elec_reading.csv", ["unit_code", "building_code", "period_code", "kwh_x1000"], erows)

    labels = list(sim["labels"])
    labels.append(("", "A", "2026-11", "2026-11", "master_loss", MASTER_LOSS_ADD, "master_loss"))
    labels.sort(key=lambda x: (x[2], x[0], x[4]))
    write_csv("anomaly_label.csv", ["unit_code", "building_code", "period_from", "period_to", "kind", "magnitude", "expected_rule"],
              [list(x) for x in labels])

    # --- notebook-only files ---------------------------------------------------------------------------------------
    write_csv("fee_payment.csv", ["unit_code", "building_code", "period_code", "mgmt_fee_vnd", "water_fee_vnd", "parking_fee_vnd",
                                  "amount_vnd", "due_date", "paid_date", "paid_vnd", "behavior"], gen_fees(units, sim))
    write_csv("ticket.csv", ["ticket_id", "unit_code", "building_code", "created_at", "scope", "category", "status", "closed_at",
                             "hours_to_close", "due_at", "sla_met", "satisfaction"], gen_tickets(units))
    write_csv("booking.csv", ["booking_id", "unit_code", "building_code", "amenity", "start_at", "hours", "status"], gen_bookings(units))
    write_csv("qr_scan.csv", ["scan_id", "building_code", "unit_code", "scanned_at", "qr_type", "result"], gen_qr(units))

    # --- checks ----------------------------------------------------------------------------------------------------
    by = {u["unit_code"]: u for u in units}
    assert len(units) == 120
    assert by["A-0101"]["tenure"] != "vacant" and by["A-0101"]["household_size"] == 3
    assert by["B-0805"]["tenure"] == "vacant" and by["B-0805"]["household_size"] == 0
    assert by["A-0703"]["household_size"] == 5 and by["A-0703"]["unit_type"] == "3PN"
    assert by["A-0902"]["household_size"] > 0 and by["B-0703"]["household_size"] > 0
    for lab in labels:
        if lab[4] in ("leak", "meter_stuck", "burst") and lab[0] not in DEMO_UNITS:
            assert lab[3] <= "2026-08", lab  # random anomalies end by 2026-08 (plan C8)
        if lab[4] == "typo":
            assert lab[2] == lab[3] == "2026-11"
    expected = {(DEMO_LEAK, "zscore"), (DEMO_VACANT, "jump"), (DEMO_STUCK, "zero_streak"), (DEMO_TYPO, "jump"), ("building A", "master_loss")}
    got = flags_at(units, sim, master, LAST)
    got_set = {(a, b) for a, b, _ in got}
    missing = expected - got_set
    extra = sorted(got_set - expected)
    write_csv("flags_2026-11.csv", ["subject", "rule", "detail", "expected"],
              [[a, b, c, "yes" if (a, b) in expected else "NO (unexpected, natural false alarm)"] for a, b, c in got])
    print(f"flags 2026-11: {len(got)} total, expected {len(expected)}, unexpected {len(extra)}: {extra}")
    assert not missing, f"expected flags missing at 2026-11: {missing}"
    assert (DEMO_CONTROL, "zscore") not in got_set and (DEMO_CONTROL, "jump") not in got_set  # control must not fire

    tg = targets(units, sim, master)
    (OUT / "demo_targets.json").write_text(json.dumps(tg, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")

    # --- SHA-256 -----------------------------------------------------------------------------------------------------
    sums = []
    for p in sorted(OUT.glob("*.csv")):
        h = hashlib.sha256(p.read_bytes()).hexdigest()
        sums.append(f"{h}  {p.name}")
        print(f"{h}  {p.name}  ({p.stat().st_size:,} bytes)")
    (OUT / "SHA256SUMS").write_text("\n".join(sums) + "\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
