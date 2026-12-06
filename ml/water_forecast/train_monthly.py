"""Monthly water forecaster trained on REAL meters (BDG2 water, 146 meters, 2016-2017 -> 24 monthly totals each).

1. Forecast quality: GroupKFold(5) by meter; MAE in log space, sMAPE, MASE vs naive-last; baselines naive-last,
   mean of last 3, seasonal naive (12 months back, else naive).
2. Sanity anomaly check (semi-synthetic, labelled "sanity"): faults injected by a separate seeded routine into the
   REAL held-out meters (jump x2.5-4, 3-month slow leak x1.3-1.7, 2 zero months); A3 rules vs residual vs hybrid.
   The base series are real, so the model cannot learn the generator; the faults are ours, so recall is optimistic.
3. Final fit on all meters -> out/model.json (weights for Node) + out/parity.json (TS must reproduce these numbers).

No synthetic apartment data is used for training. Run: python ml/water_forecast/train_monthly.py
"""
from __future__ import annotations

import json
import math
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.model_selection import GroupKFold

sys.path.insert(0, str(Path(__file__).resolve().parent))
import wf_common as wf  # noqa: E402

HERE = Path(__file__).resolve().parent
SEASON = 12
SEED = 20261206


def load() -> dict[str, np.ndarray]:
    w = pd.read_csv(HERE / "data" / "bdg2_water_cleaned.csv", parse_dates=["timestamp"]).set_index("timestamp")
    m = w.resample("MS").sum(min_count=600)  # a month needs >= 600 of ~730 hourly readings
    out = {}
    for c in m.columns:
        x = m[c].to_numpy(float)
        # broken meters (> 20 % zero months) are dropped: they teach outages, not consumption
        if np.isfinite(x).sum() >= 12 and np.nanmean(x == 0) <= 0.2:
            x = wf.rescale(x)
            if np.isfinite(x).any():
                out[c] = x
    return out


def site_peers(data: dict[str, np.ndarray]) -> dict[str, np.ndarray]:
    """Peer deviation per meter from the other meters of the same site (BDG2 name = <site>_<use>_<name>)."""
    sites: dict[str, list[str]] = {}
    for k in data:
        sites.setdefault(k.split("_")[0], []).append(k)
    out = {}
    for names in sites.values():
        devs = wf.peer_devs([wf.to_log(data[n]) for n in names])
        out.update(dict(zip(names, devs)))
    return out


def forecast_eval(train, test, ptr, pte):
    X, y = wf.design([wf.to_log(x) for x in train], SEASON, ptr)
    model = wf.fit_huber(X, y)
    rows = {k: [] for k in ["naive_last", "mean_last3", "seasonal_naive", "huber_forecaster"]}
    actual, actual_raw = [], []
    for x, P in zip(test, pte):
        L = wf.to_log(x)
        for t in range(len(L)):
            if math.isnan(L[t]):
                continue
            r = wf.features_at(L, t, SEASON, P[t])
            if r is None:
                continue
            f, base = r
            last = base + f[0]
            mean3 = math.log1p(np.mean(np.expm1(base + f[:3])))
            seas = L[t - SEASON] if t >= SEASON and not math.isnan(L[t - SEASON]) else last
            rows["naive_last"].append(last)
            rows["mean_last3"].append(mean3)
            rows["seasonal_naive"].append(seas)
            rows["huber_forecaster"].append(base + model.predict(f))
            actual.append(L[t])
            actual_raw.append(x[t])
    a = np.array(actual)
    ar = np.array(actual_raw)
    mae_naive = float(np.mean(np.abs(a - np.array(rows["naive_last"]))))
    res = {}
    for k, v in rows.items():
        v = np.array(v)
        pr = np.expm1(v)
        res[k] = {
            "mae_log": float(np.mean(np.abs(a - v))),
            "smape_pct": float(100 * np.mean(2 * np.abs(pr - ar) / np.clip(np.abs(pr) + np.abs(ar), 1e-9, None))),
            "mase_vs_naive": float(np.mean(np.abs(a - v)) / mae_naive),
        }
    return res, len(a)


def inject(x: np.ndarray, rng: np.random.Generator):
    """Copy of a real series with at most one fault; label 1 on faulty points. 40 % of meters stay clean."""
    x = x.copy()
    lab = np.zeros(len(x), int)
    ok = [t for t in range(8, len(x) - 3) if np.isfinite(x[t : t + 3]).all()]
    roll = rng.random()
    if not ok or roll < 0.4:
        return x, lab, None
    t = int(rng.choice(ok))
    if roll < 0.6:
        x[t] *= rng.uniform(2.5, 4.0)
        lab[t] = 1
        kind = "jump"
    elif roll < 0.8:
        f = rng.uniform(1.3, 1.7)
        x[t : t + 3] *= f
        lab[t : t + 3] = 1
        kind = "slow_leak"
    else:
        x[t : t + 2] = 0.0
        lab[t : t + 2] = 1
        kind = "zero_run"
    return x, lab, kind


def sanity_eval(train, test, ptr, pte, rng):
    X, y = wf.design([wf.to_log(x) for x in train], SEASON, ptr)
    model = wf.fit_huber(X, y)
    sigma_g = wf.mad_sigma(list(y - (model.intercept + X @ model.coef)))

    def collect(series_list, peers):
        ys, ml, a3, a3b = [], [], [], []
        for x0, P in zip(series_list, peers):
            x, lab, _ = inject(x0, rng)
            L = wf.to_log(x)
            s = wf.score_series(L, model, SEASON, sigma_g, P)
            r1 = wf.a3_scores(x)
            r2 = wf.a3_scores(x, two_sided=True)
            for t in range(len(x)):
                if s[t] is None or r1[t] is None or np.isnan(x[t]):
                    continue
                ys.append(lab[t])
                ml.append(s[t][1])
                a3.append(r1[t])
                a3b.append(r2[t])
        return np.array(ys), np.array(ml), np.array(a3), np.array(a3b)

    ya, za, _, _ = collect(train, ptr)
    tau = wf.best_f1_threshold(ya, np.abs(za))
    tau_up = wf.best_f1_threshold(ya, za)
    yb, zb, a3, a3b = collect(test, pte)
    up = np.maximum(zb, 0)
    return tau, {
        "a3_rules": wf.metrics_block(yb, a3, 1.0),
        "a3_two_sided": wf.metrics_block(yb, a3b, 1.0),
        "forecast_residual": wf.metrics_block(yb, np.abs(zb), tau),
        "forecast_residual_up": wf.metrics_block(yb, up, tau_up),
        "hybrid_a3_or_ml": wf.metrics_block(yb, np.maximum(a3, np.abs(zb) / tau), 1.0),
        "hybrid_a3_or_ml_up": wf.metrics_block(yb, np.maximum(a3, up / tau_up), 1.0),
    }


def parity_cases(model: wf.LinearModel, sigma_g: float):
    """Hand-made series (m³) so the TS port can be checked without shipping any dataset rows."""
    cases = {
        "steady": [14, 15, 13, 16, 15, 14, 15, 16, 14, 15, 15, 14, 15, 16],
        "seasonal": [10, 11, 13, 16, 19, 20, 18, 15, 13, 11, 10, 10, 11, 12, 14, 17],
        "leak": [12, 13, 12, 12, 13, 12, 14, 13, 12, 13, 29, 31],
        "missing": [15, None, 16, 14, None, 15, 0, 0, 15],
    }
    out = []
    for name, vals in cases.items():
        # peers: a fixed building-wide deviation (+0.1 from month 6) so the peer path is exercised too
        peer = np.array([np.nan] * 5 + [0.1] * (len(vals) - 5))
        x = np.array([np.nan if v is None else float(v) for v in vals])
        s = wf.score_series(wf.to_log(x), model, SEASON, sigma_g, peer)
        out.append({
            "name": name,
            "values": vals,
            "peer": [None if np.isnan(v) else float(v) for v in peer],
            "points": [None if p is None else {"forecast_log": p[0], "z": None if math.isnan(p[1]) else p[1], "sigma": p[2]} for p in s],
        })
    return out


def main() -> int:
    t0 = time.time()
    data = load()
    peers = site_peers(data)
    ids = np.array(sorted(data))
    rng = np.random.default_rng(SEED)
    fc_folds, san_folds, taus, n_pts = [], [], [], 0
    for tr_i, te_i in GroupKFold(n_splits=5).split(ids, groups=ids):
        tr = [data[i] for i in ids[tr_i]]
        te = [data[i] for i in ids[te_i]]
        ptr = [peers[i] for i in ids[tr_i]]
        pte = [peers[i] for i in ids[te_i]]
        r, n = forecast_eval(tr, te, ptr, pte)
        fc_folds.append(r)
        n_pts += n
        tau, s = sanity_eval(tr, te, ptr, pte, rng)
        taus.append(tau)
        san_folds.append(s)
    forecast = {k: wf.summarize([f[k] for f in fc_folds]) for k in fc_folds[0]}
    sanity = {k: wf.summarize([f[k] for f in san_folds]) for k in san_folds[0]}

    X, y = wf.design([wf.to_log(data[i]) for i in ids], SEASON, [peers[i] for i in ids])
    model = wf.fit_huber(X, y)
    resid = y - (model.intercept + X @ model.coef)
    sigma_g = wf.mad_sigma(list(resid))
    tau = float(np.median(taus))
    model_json = {
        "name": "water-forecast-huber",
        "version": "0.1.0",
        "status": "STANDOUT-01: nguồn cảnh báo nước của trung tâm điều phối sự cố",
        "trained_on": f"BDG2 water_cleaned.csv, {len(data)} meters, monthly totals 2016-2017, rescaled to median {wf.SCALE_MEDIAN}",
        "attribution": "Building Data Genome 2 (Miller et al., 2020), github.com/buds-lab/building-data-genome-project-2, CC BY-SA; weights are an adaptation",
        "features": wf.FEATURE_NAMES,
        "lags": wf.LAGS,
        "season": SEASON,
        "coef": [round(float(c), 6) for c in model.coef],
        "intercept": round(model.intercept, 6),
        "sigma_global": round(sigma_g, 6),
        "sigma_k": wf.SIGMA_K,
        "sigma_floor": wf.SIGMA_FLOOR,
        "z_threshold": round(tau, 3),
        "interval_z": 1.96,
        "min_peers": wf.MIN_PEERS,
    }
    # round-trip through the rounded weights so parity matches what Node loads
    rm = wf.LinearModel(np.array(model_json["coef"]), model_json["intercept"])
    out = HERE / "out"
    out.mkdir(exist_ok=True)
    (out / "model.json").write_text(json.dumps(model_json, indent=2, ensure_ascii=False), encoding="utf-8")
    ts = HERE.parents[1] / "apps" / "api" / "src" / "modules" / "ai" / "forecast" / "water-model.ts"
    ts.write_text(
        "// GENERATED by ml/water_forecast/train_monthly.py from out/model.json: do not edit.\n"
        "import type { WaterModel } from './model';\n\n"
        "// prettier-ignore\n"
        f"export const WATER_MODEL: WaterModel = {json.dumps(model_json, ensure_ascii=False)};\n",
        encoding="utf-8",
    )
    (out / "parity.json").write_text(json.dumps(parity_cases(rm, model_json["sigma_global"]), indent=1), encoding="utf-8")
    report = {
        "dataset": model_json["trained_on"],
        "protocol": "GroupKFold(5) by meter; forecast points need 3 prior usable months; sanity faults injected (seed %d)" % SEED,
        "forecast_points": n_pts,
        "forecast": forecast,
        "sanity_injected": sanity,
        "tau_per_fold": taus,
        "final_model": {k: model_json[k] for k in ["coef", "intercept", "sigma_global", "z_threshold"]},
        "seconds": round(time.time() - t0, 1),
    }
    (out / "monthly_metrics.json").write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    for k, v in forecast.items():
        print(f"{k:18s} MAE(log) {v['mae_log']['mean']:.3f}  sMAPE {v['smape_pct']['mean']:.1f}%  MASE {v['mase_vs_naive']['mean']:.3f}")
    for k, v in sanity.items():
        print(f"{k:18s} PR-AUC {v['pr_auc']['mean']:.3f}  F1 {v['f1']['mean']:.3f}  P {v['precision']['mean']:.3f}  R {v['recall']['mean']:.3f}")
    print("model", model_json["coef"], model_json["intercept"], "sigma", model_json["sigma_global"], "tau", tau)
    return 0


if __name__ == "__main__":
    sys.exit(main())
