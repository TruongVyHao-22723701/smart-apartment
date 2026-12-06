"""Method check on real expert labels: LEAD1.0 small, aggregated to DAILY totals per building.

Same scoring code as the monthly model, so this checks the METHOD (global robust forecaster + standardized residual)
against the A3 rules and Isolation Forest on real labelled data. It does NOT measure performance on monthly residential
water (that transfer is unverified; say so in the report).

Protocol (fixed before running): GroupKFold(5) by building; a day is positive when any of its hours is labelled; a
point is scored only when every method can score it (>= 6 usable prior days, as A3 needs); thresholds of the learned
methods are chosen on the training folds, A3 keeps its configured thresholds (score >= 1).

Run: python ml/water_forecast/bench_lead.py   ->  ml/water_forecast/out/lead_metrics.json
"""
from __future__ import annotations

import json
import sys
import time
import zipfile
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest
from sklearn.model_selection import GroupKFold

sys.path.insert(0, str(Path(__file__).resolve().parent))
import wf_common as wf  # noqa: E402

HERE = Path(__file__).resolve().parent
SEASON = 7  # days


def load() -> dict[int, tuple[np.ndarray, np.ndarray]]:
    z = zipfile.ZipFile(HERE / "data" / "lead1.0-small.zip")
    d = pd.read_csv(z.open("lead1.0-small.csv"), parse_dates=["timestamp"])
    d["day"] = d.timestamp.dt.floor("D")
    g = d.groupby(["building_id", "day"]).agg(
        v=("meter_reading", lambda s: s.sum(min_count=18)), a=("anomaly", "max")
    )
    out = {}
    for b, part in g.groupby(level=0):
        part = part.droplevel(0).asfreq("D")
        out[int(b)] = (wf.rescale(part.v.to_numpy(float)), part.a.fillna(0).to_numpy(int))
    return out


def rows_for(series, model, sigma_g, iforest=None):
    """Per building: aligned arrays of label and scores for the points every method can score."""
    y, s_ml, s_a3, s_a3b, s_if = [], [], [], [], []
    for x, lab in series:
        L = wf.to_log(x)
        ml = wf.score_series(L, model, SEASON, sigma_g)
        a3 = wf.a3_scores(x)
        a3b = wf.a3_scores(x, two_sided=True)
        for t in range(len(x)):
            if ml[t] is None or a3[t] is None or np.isnan(x[t]):
                continue
            y.append(lab[t])
            s_ml.append(abs(ml[t][1]))
            s_a3.append(a3[t])
            s_a3b.append(a3b[t])
            if iforest is not None:
                f, base = wf.features_at(L, t, SEASON)
                s_if.append(np.append(f, L[t] - base))
    res = dict(y=np.array(y), ml=np.array(s_ml), a3=np.array(s_a3), a3b=np.array(s_a3b))
    if iforest is not None:
        res["if"] = -iforest.score_samples(np.array(s_if))
    return res


def main() -> int:
    t0 = time.time()
    data = load()
    ids = np.array(sorted(data))
    folds = {k: [] for k in ["a3_rules", "a3_two_sided", "isolation_forest", "forecast_residual", "hybrid_a3_or_ml"]}
    taus = []
    for tr_i, te_i in GroupKFold(n_splits=5).split(ids, groups=ids):
        tr = [data[b] for b in ids[tr_i]]
        te = [data[b] for b in ids[te_i]]
        X, yy = wf.design([wf.to_log(x) for x, _ in tr], SEASON)
        model = wf.fit_huber(X, yy)
        sigma_g = wf.mad_sigma(list(yy - (model.intercept + X @ model.coef)))
        # Isolation Forest on the same causal features plus the current deviation (unsupervised).
        Xi = []
        for x, _ in tr:
            L = wf.to_log(x)
            for t in range(len(L)):
                if np.isnan(L[t]):
                    continue
                r = wf.features_at(L, t, SEASON)
                if r is not None:
                    Xi.append(np.append(r[0], L[t] - r[1]))
        iso = IsolationForest(n_estimators=200, random_state=0).fit(np.array(Xi))
        a = rows_for(tr, model, sigma_g, iso)
        b = rows_for(te, model, sigma_g, iso)
        tau = wf.best_f1_threshold(a["y"], a["ml"])
        thr_if = wf.best_f1_threshold(a["y"], a["if"])
        taus.append(tau)
        folds["a3_rules"].append(wf.metrics_block(b["y"], b["a3"], 1.0))
        folds["a3_two_sided"].append(wf.metrics_block(b["y"], b["a3b"], 1.0))
        folds["isolation_forest"].append(wf.metrics_block(b["y"], b["if"], thr_if))
        folds["forecast_residual"].append(wf.metrics_block(b["y"], b["ml"], tau))
        hyb = np.maximum(b["a3b"], b["ml"] / tau)
        folds["hybrid_a3_or_ml"].append(wf.metrics_block(b["y"], hyb, 1.0))
        print(f"fold done tau={tau:.2f} test points={len(b['y'])} pos={int(b['y'].sum())}")
    report = {
        "dataset": "LEAD1.0 small (github samy101/lead-dataset), 200 buildings, hourly electricity -> daily totals",
        "licence": "CC BY-NC-ND 4.0 per e-Energy'22 record (SOURCE CLAIM); local evaluation only",
        "protocol": "GroupKFold(5) by building; day positive if any hour labelled; common scorable points (>=6 prior days)",
        "tau_per_fold": taus,
        "methods": {k: wf.summarize(v) for k, v in folds.items()},
        "seconds": round(time.time() - t0, 1),
    }
    # positive rate on the scored points (all folds together)
    pos = sum(1 for x, lab in data.values() for v in lab if v) / sum(len(lab) for _, lab in data.values())
    report["positive_rate"] = pos
    out = HERE / "out"
    out.mkdir(exist_ok=True)
    (out / "lead_metrics.json").write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    for k, v in report["methods"].items():
        print(f"{k:20s} PR-AUC {v['pr_auc']['mean']:.3f}±{v['pr_auc']['std']:.3f}  F1 {v['f1']['mean']:.3f}  "
              f"P@5% {v['precision_at_5pct']['mean']:.3f}  R@5% {v['recall_at_5pct']['mean']:.3f}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
