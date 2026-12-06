"""Shared pieces of the water forecast + residual anomaly prototype (STANDOUT-01, PROPOSAL).

Everything here is causal: a point is scored only from the points before it. The same feature recipe is
re-implemented in TypeScript (`apps/api/src/modules/ai/forecast/model.ts`); `train_monthly.py` writes a parity
fixture so the two cannot drift apart silently.
"""
from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np

# --- feature recipe (keep in step with model.ts) ------------------------------------------------------------
LAGS = 3            # usable points before t that feed the base and the lag features
SCALE_MEDIAN = 15.0  # every training series is rescaled so its median period equals 15 (≈ m³/tháng of a flat)
FEATURE_NAMES = ["lag1_dev", "lag2_dev", "lag3_dev", "season_dev", "season_has", "peer_dev", "peer_has"]
MIN_PEERS = 2  # other series of the same building with a deviation in the same period


def to_log(x: np.ndarray) -> np.ndarray:
    """log1p on the (rescaled) value; NaN stays NaN."""
    return np.log1p(np.clip(x, 0, None))


def rescale(series: np.ndarray) -> np.ndarray:
    med = np.nanmedian(series)
    if not np.isfinite(med) or med <= 0:
        return series * np.nan
    return series * (SCALE_MEDIAN / med)


def features_at(L: np.ndarray, t: int, season: int, peer: float = float("nan")):
    """Feature vector and base for point t, or None when history is short. `peer` = leave-one-out median of the
    same-period deviation of the other series of the building (NaN when fewer than MIN_PEERS)."""
    past = []
    i = t - 1
    while i >= 0 and len(past) < LAGS:
        if not math.isnan(L[i]):
            past.append(L[i])
        i -= 1
    if len(past) < LAGS:
        return None
    base = float(np.median(past))
    s_idx = t - season
    s_ok = s_idx >= 0 and not math.isnan(L[s_idx])
    p_ok = not math.isnan(peer)
    f = [past[0] - base, past[1] - base, past[2] - base, (L[s_idx] - base) if s_ok else 0.0, 1.0 if s_ok else 0.0,
         peer if p_ok else 0.0, 1.0 if p_ok else 0.0]
    return np.array(f, dtype=float), base


@dataclass
class LinearModel:
    coef: np.ndarray
    intercept: float

    def predict(self, f: np.ndarray) -> float:
        return float(self.intercept + f @ self.coef)


def fit_huber(X: np.ndarray, y: np.ndarray) -> LinearModel:
    """Huber regression: robust to the faults that sit unlabelled inside real training data."""
    from sklearn.linear_model import HuberRegressor

    m = HuberRegressor(epsilon=1.35, alpha=1e-3, max_iter=500).fit(X, y)
    return LinearModel(coef=m.coef_.astype(float), intercept=float(m.intercept_))


def base_at(L: np.ndarray, t: int) -> float:
    past = [v for v in L[:t][::-1] if not math.isnan(v)][:LAGS]
    return float(np.median(past)) if len(past) == LAGS else float("nan")


def peer_devs(group: list[np.ndarray]) -> list[np.ndarray]:
    """Per series of one building: leave-one-out median over the other series of d_j[t] = L_j[t] - base_j(t)."""
    T = len(group[0])
    D = np.full((len(group), T), np.nan)
    for j, L in enumerate(group):
        for t in range(T):
            if not math.isnan(L[t]):
                D[j, t] = L[t] - base_at(L, t)
    out = []
    for j in range(len(group)):
        row = np.full(T, np.nan)
        for t in range(T):
            others = [D[k, t] for k in range(len(group)) if k != j and not math.isnan(D[k, t])]
            if len(others) >= MIN_PEERS:
                row[t] = float(np.median(others))
        out.append(row)
    return out


def design(series_list, season: int, peers=None):
    """Training rows (X, y) from a list of log series; y = L[t] - base."""
    X, y = [], []
    for n, L in enumerate(series_list):
        P = peers[n] if peers is not None else None
        for t in range(len(L)):
            if math.isnan(L[t]):
                continue
            r = features_at(L, t, season, P[t] if P is not None else float("nan"))
            if r is None:
                continue
            f, base = r
            X.append(f)
            y.append(L[t] - base)
    return np.array(X), np.array(y)


def mad_sigma(res: list[float]) -> float:
    if not res:
        return float("nan")
    a = np.asarray(res)
    return float(1.4826 * np.median(np.abs(a - np.median(a))))


SIGMA_K = 4.0      # shrinkage weight of the global sigma
SIGMA_FLOOR = 0.05  # log units ≈ 5 %


def score_series(L: np.ndarray, model: LinearModel, season: int, sigma_global: float, peer=None):
    """Per point: (forecast_log, z, sigma) or None. Sigma = per-series MAD of past residuals shrunk to global."""
    out = [None] * len(L)
    past_res: list[float] = []
    for t in range(len(L)):
        r = features_at(L, t, season, peer[t] if peer is not None else float("nan"))
        if r is None:
            continue
        f, base = r
        pred = base + model.predict(f)
        n = len(past_res)
        s_i = mad_sigma(past_res) if n >= 3 else sigma_global
        sigma = math.sqrt((n * s_i**2 + SIGMA_K * sigma_global**2) / (n + SIGMA_K))
        sigma = max(sigma, SIGMA_FLOOR)
        if math.isnan(L[t]):
            out[t] = (pred, float("nan"), sigma)
            continue
        z = (L[t] - pred) / sigma
        out[t] = (pred, z, sigma)
        past_res.append(L[t] - pred)
    return out


# --- A3 rules, ported from apps/api/src/modules/ai/anomaly/rules.ts (defaults of db/seed/cfg-data.mjs) ---------
A3 = dict(min_periods=6, window=12, zero_periods=2, jump=3.0, zscore=3.0)


def a3_scores(x: np.ndarray, two_sided: bool = False):
    """Continuous A3 score per point (>= 1 means the rule fires) or None when history is short (BR-772)."""
    out = [None] * len(x)
    hist: list[float] = []
    for t in range(len(x)):
        if t > 0 and not math.isnan(x[t - 1]):
            hist.append(float(x[t - 1]))
        if math.isnan(x[t]):
            continue
        past = hist[-A3["window"]:]
        zero = 0.0
        need = A3["zero_periods"] - 1
        if x[t] == 0 and t >= need and all((not math.isnan(v)) and v == 0 for v in x[t - need:t]):
            zero = 1.0
        if len(past) < max(2, A3["min_periods"]):
            continue
        mean = float(np.mean(past))
        sd = float(np.std(past, ddof=1))
        s = zero
        if mean > 0:
            s = max(s, x[t] / mean / A3["jump"])
            if two_sided and x[t] > 0:
                s = max(s, mean / x[t] / A3["jump"])
            elif two_sided:
                s = max(s, 1.0)
        if sd > 0:
            z = (x[t] - mean) / sd
            s = max(s, (abs(z) if two_sided else z) / A3["zscore"])
        out[t] = s
    return out


# --- metrics ------------------------------------------------------------------------------------------------
def metrics_block(y: np.ndarray, s: np.ndarray, thr: float, budget: float = 0.05) -> dict:
    from sklearn.metrics import average_precision_score, roc_auc_score

    flag = s >= thr
    tp = int((flag & (y == 1)).sum())
    fp = int((flag & (y == 0)).sum())
    fn = int((~flag & (y == 1)).sum())
    p = tp / (tp + fp) if tp + fp else 0.0
    r = tp / (tp + fn) if tp + fn else 0.0
    k = max(1, int(round(budget * len(s))))
    top = np.argsort(-s, kind="stable")[:k]
    return {
        "pr_auc": float(average_precision_score(y, s)),
        "roc_auc": float(roc_auc_score(y, s)),
        "precision": p,
        "recall": r,
        "f1": 2 * p * r / (p + r) if p + r else 0.0,
        "flags_per_100": 100.0 * float(flag.mean()),
        f"precision_at_{int(budget*100)}pct": float(y[top].mean()),
        f"recall_at_{int(budget*100)}pct": float(y[top].sum() / max(1, y.sum())),
    }


def best_f1_threshold(y: np.ndarray, s: np.ndarray) -> float:
    from sklearn.metrics import precision_recall_curve

    p, r, t = precision_recall_curve(y, s)
    f = 2 * p * r / np.clip(p + r, 1e-12, None)
    i = int(np.nanargmax(f[:-1])) if len(t) else 0
    return float(t[i]) if len(t) else 1.0


def summarize(folds: list[dict]) -> dict:
    keys = folds[0].keys()
    return {k: {"mean": float(np.mean([f[k] for f in folds])), "std": float(np.std([f[k] for f in folds]))} for k in keys}
