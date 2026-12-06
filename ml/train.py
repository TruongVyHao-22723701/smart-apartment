"""Train + evaluate the I1 models (category, urgency, duplicate detection). Run: python ml/train.py [--human PATH]

Inputs : ml/dataset/*.jsonl (gen_synthetic.py, gen_hard.py, export_ds6.mts), test_agent_written.tsv, test_human.csv; models/e5-small.
Outputs: ml/out/metrics.json (+ ml/out/golden.json for the Node parity test) and ml/out/e5_lr_weights.json (what Node serves).

Protocol (v2, see ml/README.md):
  * Every choice (C, TF-IDF/e5 mix weight, duplicate threshold) is made on VALIDATION only; the test set is only scored.
  * Validation = val_hard.jsonl: held-out problem clauses, unseen sentence frames, mixed heavy/light noise (gen_hard.py).
    Selection fits use train WITHOUT those problem clauses; the chosen configuration is then refit on train + val_hard.
  * Category model = LR on TF-IDF (word 1-2 + char_wb 2-5) mixed with LR on e5 vectors (probability mix, weight chosen on val),
    served in Node from the exported weights; all reported numbers of the served model are computed from the EXPORTED weights.
  * Duplicates = LR on pair features (features.PAIR_FEATURES); threshold = lowest one reaching the precision target on val pairs.
  * Urgent = rules the product already runs (keyword-baseline.ts) + a model head; recall of rule OR model is reported.
"""
import argparse
import csv
import json
import math
import random
import re
import sys
from pathlib import Path

import numpy as np
from scipy.sparse import csr_matrix
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, average_precision_score, confusion_matrix, f1_score, precision_recall_fscore_support, roc_auc_score
from sklearn.model_selection import GroupKFold

from embed import E5
from features import (LEXICON, PAIR_FEATURES, STOP, char_wb_terms, nfc, pair_features, rule_urgent, tfidf_vector, urgent_phrases_from_ts, word_terms)

HERE = Path(__file__).resolve().parent
DS = HERE / "dataset"
OUT = HERE / "out"
CACHE = HERE / "data" / "cache"
CATS = ["electric", "water", "elevator", "security", "cleaning", "noise", "parking", "facility", "other"]
DEDUP_E5 = 0.96  # NOT 0.9: e5 compresses cosines (median nearest test->train cosine is 0.91), 0.9 would drop 80% of the test set
DEDUP_GRAM = 0.8  # char 3-gram cosine on accent-stripped text
SEED = 7
PRECISION_TARGET = 0.95  # duplicate detector: a false "possible duplicate" wastes the desk's time, so precision first
W_GRID = [round(x, 1) for x in np.arange(0, 1.01, 0.1)]
VOCAB_WORD, VOCAB_CHAR = 3500, 6000  # caps keep the exported weights small (they ship inside the API bundle)
PRUNE = 0.03  # |coef| below this is stored as 0
URGENT_TS = HERE.parent / "apps" / "api" / "src" / "modules" / "ai" / "gateway" / "keyword-baseline.ts"

KNN_K, KNN_LO, KNN_HI, KNN_T = 3, 0.88, 0.96, 0.02


def jl(path: Path) -> list[dict]:
    return [json.loads(x) for x in path.read_text(encoding="utf-8").splitlines() if x.strip()]


def agent_written() -> list[dict]:
    rows = []
    for line in (DS / "test_agent_written.tsv").read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        cat, flag, text = line.split("\t", 2)
        rows.append({"text": text, "category": cat, "high": flag in ("h", "u"), "urgent": flag == "u", "src": "agent_written"})
    return rows


def human_written(path: Path) -> list[dict]:
    """Rows typed by the team (ml/dataset/test_human.csv). The shipped example rows ("VÍ DỤ") and blank rows are skipped."""
    if not path.exists():
        return []
    rows = []
    with path.open(encoding="utf-8-sig", newline="") as f:
        for r in csv.DictReader(f):
            text = (r.get("text") or "").strip()
            note = r.get("ghi chú") or r.get("ghi chu") or ""
            if not text or "VÍ DỤ" in text or "VÍ DỤ" in note:
                continue
            cat = (r.get("category") or "").strip()
            if cat not in CATS:
                raise SystemExit(f"{path.name}: category '{cat}' is not one of {CATS} (text: {text[:40]})")
            urgent = (r.get("urgent") or "").strip() in ("1", "true", "True", "x", "X")
            rows.append({"text": text, "category": cat, "urgent": urgent, "high": urgent, "src": "human"})
    return rows


_e5: E5 | None = None


def embed(texts: list[str]) -> np.ndarray:
    """Embeddings with an on-disk cache keyed by text (the int8 model costs ~50 ms per sentence on CPU)."""
    global _e5
    CACHE.mkdir(parents=True, exist_ok=True)
    f = CACHE / "e5_cache.json"
    cache: dict[str, list[float]] = json.loads(f.read_text(encoding="utf-8")) if f.exists() else {}
    missing = [t for t in dict.fromkeys(texts) if t not in cache]
    if missing:
        _e5 = _e5 or E5()
        for t, v in zip(missing, _e5.embed(missing)):
            cache[t] = [round(float(x), 6) for x in v]
        tmp = f.with_suffix(".tmp")
        tmp.write_text(json.dumps(cache, ensure_ascii=False), encoding="utf-8")
        tmp.replace(f)
    return np.array([cache[t] for t in texts], dtype=np.float32)


# ------------------------------------------------------------------------------------------------ metrics helpers
def cat_metrics(y, pred) -> dict:
    p, r, f, _ = precision_recall_fscore_support(y, pred, labels=CATS, zero_division=0)
    return {
        "n": len(y),
        "accuracy": round(accuracy_score(y, pred), 4),
        "macro_f1": round(f1_score(y, pred, labels=CATS, average="macro", zero_division=0), 4),
        "per_class_f1": {c: round(float(v), 3) for c, v in zip(CATS, f)},
        "confusion_matrix": {"labels": CATS, "rows_true_cols_pred": confusion_matrix(y, pred, labels=CATS).tolist()},
    }


def bin_metrics(y, pred) -> dict:
    y, pred = np.array(y, bool), np.array(pred, bool)
    tp = int((y & pred).sum())
    fn = int((y & ~pred).sum())
    fp = int((~y & pred).sum())
    pr = tp / (tp + fp) if tp + fp else 0.0
    rc = tp / (tp + fn) if tp + fn else 0.0
    return {"positives": int(y.sum()), "precision": round(pr, 4), "recall": round(rc, 4),
            "f1": round(2 * pr * rc / (pr + rc), 4) if pr + rc else 0.0}


def mf1(y, pred) -> float:
    return float(f1_score(y, pred, labels=CATS, average="macro", zero_division=0))


# ------------------------------------------------------------------------------------------------ category model
class Served:
    """The category model exactly as Node runs it: exported weights only (TF-IDF mirror from features.py + e5 vector)."""

    def __init__(self, ex: dict) -> None:
        c = ex["category"]
        self.classes = c["classes"]
        self.w_tfidf = c["w_tfidf"]
        self.e5_coef, self.e5_b = np.array(c["e5"]["coef"]), np.array(c["e5"]["intercept"])
        t = c["tfidf"]
        self.wv = {w: i for i, w in enumerate(t["word_vocab"])}
        self.cv = {w: i for i, w in enumerate(t["char_vocab"])}
        self.widf, self.cidf = t["word_idf"], t["char_idf"]
        self.tf_coef, self.tf_b = np.array(t["coef"]), np.array(t["intercept"])  # (classes, V)

    @staticmethod
    def _softmax(z: np.ndarray) -> np.ndarray:
        z = z - z.max()
        e = np.exp(z)
        return e / e.sum()

    def tf_row(self, text: str) -> dict[int, float]:
        return tfidf_vector(text, self.wv, self.widf, self.cv, self.cidf)

    def proba_one(self, text: str, x: np.ndarray, row: dict[int, float] | None = None) -> np.ndarray:
        row = self.tf_row(text) if row is None else row
        idx = np.fromiter(row.keys(), dtype=int, count=len(row))
        val = np.fromiter(row.values(), dtype=float, count=len(row))
        p_tf = self._softmax(self.tf_coef[:, idx] @ val + self.tf_b) if len(idx) else self._softmax(self.tf_b)
        p_e5 = self._softmax(self.e5_coef @ x + self.e5_b)
        return (1 - self.w_tfidf) * p_e5 + self.w_tfidf * p_tf

    def proba(self, texts: list[str], X: np.ndarray) -> np.ndarray:
        return np.vstack([self.proba_one(t, x) for t, x in zip(texts, X)])


def fit_tfidf(texts: list[str]):
    # lowercase+NFC happen inside the mirror; sklearn gets the same NFC text so vocabularies agree
    tx = [nfc(t) for t in texts]
    w = TfidfVectorizer(analyzer="word", ngram_range=(1, 2), sublinear_tf=True, min_df=1, max_features=VOCAB_WORD, lowercase=True)
    c = TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 5), sublinear_tf=True, min_df=2, max_features=VOCAB_CHAR, lowercase=True)
    Xw, Xc = w.fit_transform(tx), c.fit_transform(tx)
    from scipy.sparse import hstack

    return w, c, hstack([Xw, Xc]).tocsr()


def build_category(texts: list[str], X: np.ndarray, y: list[str], C_tf: float, C_e5: float, w_tf: float) -> dict:
    """Fits both heads and returns the export dict (rounded, pruned). Everything the Node service needs for the category."""
    w, c, T = fit_tfidf(texts)
    m_tf = LogisticRegression(C=C_tf, max_iter=3000).fit(T, y)
    m_e5 = LogisticRegression(C=C_e5, max_iter=3000).fit(X, y)
    assert list(m_tf.classes_) == list(m_e5.classes_)
    coef = np.where(np.abs(m_tf.coef_) < PRUNE, 0.0, np.round(m_tf.coef_, 3))
    wv = sorted(w.vocabulary_, key=w.vocabulary_.get)
    cv = sorted(c.vocabulary_, key=c.vocabulary_.get)
    return {"category": {
        "classes": list(m_tf.classes_), "w_tfidf": w_tf,
        "e5": {"coef": np.round(m_e5.coef_, 4).tolist(), "intercept": np.round(m_e5.intercept_, 4).tolist()},
        "tfidf": {"word_vocab": wv, "word_idf": np.round(w.idf_, 4).tolist(), "char_vocab": cv, "char_idf": np.round(c.idf_, 4).tolist(),
                  "coef": coef.tolist(), "intercept": np.round(m_tf.intercept_, 4).tolist()}}}


def blend(probs: np.ndarray, classes, X: np.ndarray, mem_X: np.ndarray, mem_y: list[str]) -> np.ndarray:
    """Category probabilities mixed with a similarity-weighted vote of the k nearest corrected examples.
    a = clip((max_cos - LO) / (HI - LO), 0, 1): no near neighbour -> unchanged; near-identical sentence -> neighbour wins.
    Same arithmetic is ported to Node (modules/ai/triage/semantic.ts)."""
    if len(mem_y) == 0:
        return probs
    idx = {c: i for i, c in enumerate(classes)}
    sims = X @ mem_X.T
    out = probs.copy()
    for r in range(len(X)):
        top = np.argsort(-sims[r])[:KNN_K]
        v = np.zeros(len(classes))
        for j in top:
            v[idx[mem_y[j]]] += math.exp((sims[r, j] - 1) / KNN_T)
        v /= v.sum()
        a = min(1.0, max(0.0, (sims[r, top[0]] - KNN_LO) / (KNN_HI - KNN_LO)))
        out[r] = (1 - a) * probs[r] + a * v
    return out


def feedback_experiment(model: Served, Ete, test, yte, ns=(0, 5, 10, 20, 40), reps=20) -> dict:
    """Simulated CSKH: split the test set in half (by random), corrections come from the half the model got WRONG
    (label = truth), evaluation is on the OTHER half only, so no corrected sentence is scored. Mean over `reps` splits."""
    rng = np.random.default_rng(SEED)
    y = np.array(yte)
    classes = np.array(model.classes)
    base = model.proba([r["text"] for r in test], Ete)
    rows = {n: [] for n in ns}
    for _ in range(reps):
        perm = rng.permutation(len(y))
        pool, ev = perm[: len(y) // 2], perm[len(y) // 2 :]
        wrong = [i for i in pool if classes[base[i].argmax()] != y[i]]
        for n in ns:
            mem = wrong[:n]
            pr = blend(base[ev], model.classes, Ete[ev], Ete[mem] if mem else Ete[:0], [y[i] for i in mem])
            rows[n].append(mf1(y[ev], classes[pr.argmax(1)]))
    # recurrence: the same complaint comes back re-typed (accent-stripped / abbreviations / typo variant) after being corrected
    from gen_synthetic import variant

    r2 = random.Random(SEED)
    wrong_all = [i for i in range(len(y)) if classes[base[i].argmax()] != y[i]]
    rec = {}
    for n in (0, 5, 10, 20, 40):
        mem = wrong_all[:n]
        vt = [variant(test[i]["text"], r2) for i in wrong_all]
        VX = embed(vt)
        pr = blend(model.proba(vt, VX), model.classes, VX, Ete[mem] if mem else Ete[:0], [y[i] for i in mem])
        hit = [classes[pr[k].argmax()] == y[i] for k, i in enumerate(wrong_all)]
        rec[str(n)] = {"corrected": min(n, len(wrong_all)), "retyped_corrected_sentences_correct": round(float(np.mean([h for h, i in zip(hit, wrong_all) if i in mem] or [0])), 4) if mem else 0.0,
                       "other_wrong_sentences_correct": round(float(np.mean([h for h, i in zip(hit, wrong_all) if i not in mem])), 4)}
    return {"recurrence": rec, "protocol": "corrections drawn from the served model's errors in one random half of the test set, scored on the other half; mean/std over repeats",
            "repeats": reps, "knn": {"k": KNN_K, "lo": KNN_LO, "hi": KNN_HI, "temperature": KNN_T},
            "macro_f1_by_corrections": {str(n): {"mean": round(float(np.mean(v)), 4), "std": round(float(np.std(v)), 4)} for n, v in rows.items()}}


# ------------------------------------------------------------------------------------------------ duplicate detection
def best_threshold(s, y, target: float) -> tuple[float, bool]:
    """Lowest threshold whose precision on (val) is >= target (so recall is the highest that still meets it).
    Returns (threshold, reached). If the target is unreachable: the threshold with the best precision, ties by recall."""
    s, y = np.asarray(s), np.asarray(y, bool)
    best = None
    for t in np.unique(np.round(s, 5)):
        m = bin_metrics(y, s >= t)
        if m["precision"] >= target and (best is None or m["recall"] > best[1]):
            best = (float(t), m["recall"])
    if best:
        return best[0], True
    t = max(np.unique(np.round(s, 5)), key=lambda t: (bin_metrics(y, s >= t)["precision"], bin_metrics(y, s >= t)["recall"]))
    return float(t), False


def dup_report(s_val, y_val, s_test, y_test, pairs_test, target, fixed_t=None) -> dict:
    t, reached = (fixed_t, True) if fixed_t is not None else best_threshold(s_val, y_val, target)
    by_kind = {}
    for k in sorted({p["kind"] for p in pairs_test if not p["dup"]}):
        idx = [i for i, p in enumerate(pairs_test) if not p["dup"] and p["kind"] == k]
        by_kind[k] = {"n": len(idx), "false_positive_rate": round(float((np.asarray(s_test)[idx] >= t).mean()), 4)}
    return {"threshold": round(t, 4), "precision_target_reached_on_val": reached, "val_pairs": len(y_val), "test_pairs": len(y_test),
            "val": bin_metrics(y_val, np.asarray(s_val) >= t), "test": bin_metrics(y_test, np.asarray(s_test) >= t),
            "test_roc_auc": round(float(roc_auc_score(y_test, s_test)), 4), "negatives_by_kind": by_kind}


def urgent_threshold(p_val, y_val) -> float:
    """Threshold maximising F2 (recall counts twice as much as precision: a missed urgent case costs more) on val."""
    best, bt = -1.0, 0.5
    for t in np.arange(0.05, 0.96, 0.01):
        m = bin_metrics(y_val, p_val >= t)
        f2 = 5 * m["precision"] * m["recall"] / (4 * m["precision"] + m["recall"]) if m["precision"] + m["recall"] else 0.0
        if f2 > best:
            best, bt = f2, float(t)
    return round(bt, 2)


# ------------------------------------------------------------------------------------------------ main
def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--human", type=Path, default=DS / "test_human.csv", help="team-written test set (see ml/README.md)")
    args = ap.parse_args()
    random.seed(SEED)
    np.random.seed(SEED)
    sys.stdout.reconfigure(encoding="utf-8")

    held = json.loads((DS / "held_out_problems.json").read_text(encoding="utf-8"))
    train_full = jl(DS / "train.jsonl") + jl(DS / "ds6_train.jsonl")

    def is_held(r) -> bool:
        if "inc" not in r:
            return False  # ds6 rows have no template id: they stay in train
        c, pi, _ = r["inc"].split(":")
        return int(pi) in held[c]

    train_sel = [r for r in train_full if not is_held(r)]
    val = jl(DS / "val_hard.jsonl")
    val_old = jl(DS / "val.jsonl")
    test_raw = agent_written() + jl(DS / "ds6_test.jsonl")
    human = human_written(args.human)

    E = lambda rows: embed([r["text"] for r in rows])  # noqa: E731
    Etr, Esel, Eval, Eold = E(train_full), E(train_sel), E(val), E(val_old)
    Ete_raw = E(test_raw)

    # near-duplicate removal: drop any test sentence whose e5 cosine to a train/val sentence exceeds DEDUP_E5
    from features import gram_cos, grams

    ref_rows = train_full + val_old + val
    ref = np.vstack([Etr, Eold, Eval])
    ref_texts = [r["text"] for r in ref_rows]
    maxcos = (Ete_raw @ ref.T).max(1)
    near = maxcos > DEDUP_E5
    for i, r in enumerate(test_raw):
        if not near[i]:
            q = grams(r["text"])
            near[i] = any(gram_cos(r["text"], t) > DEDUP_GRAM for t in ref_texts if len(set(q) & set(grams(t))) > 3)
    keep = ~near
    test = [r for r, k in zip(test_raw, keep) if k]
    Ete = Ete_raw[keep]
    dedup = {"e5_cosine_threshold": DEDUP_E5, "char3gram_cosine_threshold": DEDUP_GRAM, "median_nearest_e5_cosine": round(float(np.median(maxcos)), 3), "removed": int((~keep).sum()), "kept": int(keep.sum()),
             "removed_by_source": {s: int(sum(1 for r, k in zip(test_raw, keep) if not k and r["src"] == s)) for s in ("agent_written", "ds6")}}

    txt = lambda rows: [r["text"] for r in rows]  # noqa: E731
    y_sel, y_val, y_test, y_old = ([r["category"] for r in rows] for rows in (train_sel, val, test, val_old))

    # ===================================================================== 1. category: selection on val_hard only
    print("category selection ...", flush=True)
    wsel, csel, Tsel = fit_tfidf(txt(train_sel))
    Tval = _tf(wsel, csel, txt(val))
    sel_log = {"tfidf_C": {}, "e5_C": {}}
    best_tf, best_e5 = (-1.0, 10.0), (-1.0, 10.0)
    for C in (1, 3, 10, 30, 100, 300):
        s = mf1(y_val, LogisticRegression(C=C, max_iter=3000).fit(Tsel, y_sel).predict(Tval))
        sel_log["tfidf_C"][str(C)] = round(s, 4)
        best_tf = max(best_tf, (s, C))
    for C in (1, 3, 10, 30, 100, 300, 1000):
        s = mf1(y_val, LogisticRegression(C=C, max_iter=3000).fit(Esel, y_sel).predict(Eval))
        sel_log["e5_C"][str(C)] = round(s, 4)
        best_e5 = max(best_e5, (s, C))
    C_tf, C_e5 = best_tf[1], best_e5[1]
    # mix weight on val, evaluated through the exported (rounded, pruned, vocabulary-capped) weights
    sel_export = build_category(txt(train_sel), Esel, y_sel, C_tf, C_e5, 0.5)
    sel_model = Served(sel_export)
    p_tf = Served({"category": {**sel_export["category"], "w_tfidf": 1.0}}).proba(txt(val), Eval)
    p_e5 = Served({"category": {**sel_export["category"], "w_tfidf": 0.0}}).proba(txt(val), Eval)
    classes = np.array(sel_model.classes)
    mix_log = {}
    for w in W_GRID:
        mix_log[str(w)] = round(mf1(y_val, classes[((1 - w) * p_e5 + w * p_tf).argmax(1)]), 4)
    # ties go to the larger TF-IDF weight (cheaper in Node, more robust on noisy text); chosen on val only
    w_tf = max(W_GRID, key=lambda w: (mix_log[str(w)], w))
    sel_export["category"]["w_tfidf"] = w_tf
    sel_model = Served(sel_export)
    selection = {"validation_set": "val_hard", "val_n": len(val), "train_n_for_selection": len(train_sel),
                 "tfidf_lr_macro_f1_by_C": sel_log["tfidf_C"], "e5_lr_macro_f1_by_C": sel_log["e5_C"], "chosen_C_tfidf": C_tf, "chosen_C_e5": C_e5,
                 "mix_macro_f1_by_w_tfidf": mix_log, "chosen_w_tfidf": w_tf,
                 "val_macro_f1_at_chosen": {"tfidf_lr": round(mf1(y_val, classes[p_tf.argmax(1)]), 4), "e5_lr": round(mf1(y_val, classes[p_e5.argmax(1)]), 4),
                                            "mix": mix_log[str(w_tf)]}}
    print(" ", selection["val_macro_f1_at_chosen"], "w_tfidf", w_tf, "C", C_tf, C_e5, flush=True)

    # ===================================================================== 2. refit on train + val_hard, score test
    train_all = train_full + val
    Eall = np.vstack([Etr, Eval])
    final_export = build_category(txt(train_all), Eall, [r["category"] for r in train_all], C_tf, C_e5, w_tf)
    final = Served(final_export)
    ex_tf = {"category": {**final_export["category"], "w_tfidf": 1.0}}
    ex_e5 = {"category": {**final_export["category"], "w_tfidf": 0.0}}
    check_mirror(final_export, txt(test)[:30])
    fam = {"served_mix": final, "tfidf_lr": Served(ex_tf), "e5_lr": Served(ex_e5)}
    fclasses = np.array(final.classes)
    split_mask = lambda rows, s: np.array([r["src"] == s for r in rows])  # noqa: E731
    res: dict = {"category": {}}
    probs_test = {}
    for name, m in fam.items():
        pt_ = m.proba(txt(test), Ete)
        probs_test[name] = pt_
        pred = fclasses[pt_.argmax(1)]
        entry = {"test_all": cat_metrics(y_test, pred)}
        for s in ("agent_written", "ds6"):
            mk = split_mask(test, s)
            entry[f"test_{s}"] = {k: v for k, v in cat_metrics(list(np.array(y_test)[mk]), pred[mk]).items() if k != "confusion_matrix"}
        # selection-stage numbers (model fitted without the held-out problems) for the same family member
        sm = {"served_mix": sel_model, "tfidf_lr": Served({"category": {**sel_export["category"], "w_tfidf": 1.0}}), "e5_lr": Served({"category": {**sel_export["category"], "w_tfidf": 0.0}})}[name]
        entry["val_hard"] = cat_metrics(y_val, np.array(sm.classes)[sm.proba(txt(val), Eval).argmax(1)])
        entry["old_val_templates_seen_in_train"] = {k: v for k, v in cat_metrics(y_old, np.array(sm.classes)[sm.proba(txt(val_old), Eold).argmax(1)]).items() if k != "confusion_matrix"}
        res["category"][name] = entry
    res["category_selection"] = selection

    # ===================================================================== 3. learning from CSKH corrections (served model)
    print("feedback experiment ...", flush=True)
    res["feedback_knn"] = feedback_experiment(final, Ete, test, y_test)

    # ===================================================================== 4. urgency: rules the product runs + model heads
    phrases = urgent_phrases_from_ts(URGENT_TS.read_text(encoding="utf-8"))
    res["urgent_rules_source"] = {"file": "apps/api/src/modules/ai/gateway/keyword-baseline.ts", "phrases": phrases}
    wf, cf, Tall = fit_tfidf(txt(train_all))
    Tte = _tf(wf, cf, txt(test))
    for head in ("urgent", "high"):
        ysel_b, yval_b, ytest_b = ([r[head] for r in rows] for rows in (train_sel, val, test))
        out = {}
        # heads: TF-IDF LR, e5 LR, probability mean; thresholds from val (F2), refit on train + val_hard for the test numbers
        yall_b = [r[head] for r in train_all]
        heads = {}
        for nm, (Xa, Xv, Xf, Xt, ysb) in {"tfidf_lr": (Tsel, Tval, Tall, Tte, ysel_b), "e5_lr": (Esel, Eval, Eall, Ete, ysel_b)}.items():
            bestC, bestS = 1.0, -1.0
            for C in (0.3, 1, 3, 10, 30, 100):
                m = LogisticRegression(C=C, max_iter=3000, class_weight="balanced").fit(Xa, ysb)
                t_ = urgent_threshold(m.predict_proba(Xv)[:, 1], yval_b)
                s = bin_metrics(yval_b, m.predict_proba(Xv)[:, 1] >= t_)["f1"]
                if s > bestS:
                    bestC, bestS = C, s
            m_sel = LogisticRegression(C=bestC, max_iter=3000, class_weight="balanced").fit(Xa, ysb)
            pv = m_sel.predict_proba(Xv)[:, 1]
            heads[nm] = {"C": bestC, "pv": pv, "m_final": LogisticRegression(C=bestC, max_iter=3000, class_weight="balanced").fit(Xf, yall_b), "Xt": Xt}
        pv_mix = (heads["tfidf_lr"]["pv"] + heads["e5_lr"]["pv"]) / 2
        pt = {nm: h["m_final"].predict_proba(h["Xt"])[:, 1] for nm, h in heads.items()}
        pt["mix"] = (pt["tfidf_lr"] + pt["e5_lr"]) / 2
        thr = {"tfidf_lr": urgent_threshold(heads["tfidf_lr"]["pv"], yval_b), "e5_lr": urgent_threshold(heads["e5_lr"]["pv"], yval_b), "mix": urgent_threshold(pv_mix, yval_b)}
        for nm in ("tfidf_lr", "e5_lr", "mix"):
            out[nm] = {"threshold_chosen_on_val": thr[nm], "test_all": bin_metrics(ytest_b, pt[nm] >= thr[nm])}
        if head == "urgent":
            rule = np.array([rule_urgent(r["text"], phrases) for r in test])
            out["rules"] = {"test_all": bin_metrics(ytest_b, rule)}
            for nm in ("tfidf_lr", "e5_lr", "mix"):
                out[f"rules_or_{nm}"] = {"test_all": bin_metrics(ytest_b, rule | (pt[nm] >= thr[nm]))}
            res["urgent_meta"] = {"note": "rules = URGENT_PHRASES the product already runs (urgent_hint, warning only); rules_or_* = rule OR model score >= threshold chosen on val_hard by F2",
                                  "served_in_node": False}
        res[head] = out

    # ===================================================================== 5. duplicates: learned pair classifier
    print("duplicate pairs ...", flush=True)
    pairs = jl(DS / "pairs_v2.jsonl")
    ptr, pva, pte = ([p for p in pairs if p["split"] == s] for s in ("train", "val", "test"))
    vec_of = embed

    # category probabilities per text: train pairs out-of-fold by incident (the model never saw that incident), val pairs from the
    # selection-stage model (held-out problems unseen), test pairs from the served model
    def pair_texts(ps):
        return [p["a"] for p in ps], [p["b"] for p in ps]

    train_inc = [r.get("inc", f"ds6:{i}") for i, r in enumerate(train_full)]
    folds = list(GroupKFold(n_splits=5).split(np.zeros(len(train_full)), groups=train_inc))
    fold_models = []
    for tr_i, _ in folds:
        rows = [train_full[i] for i in tr_i]
        fold_models.append((set(train_inc[i] for i in tr_i), Served(build_category(txt(rows), Etr[tr_i], [r["category"] for r in rows], C_tf, C_e5, w_tf))))

    tf_final = final  # vocabulary / idf used for cos_tfidf at serving time

    def build_features(ps, model_for) -> np.ndarray:
        A, B = pair_texts(ps)
        EA, EB = vec_of(A), vec_of(B)
        rows = []
        for i, p in enumerate(ps):
            ma, mb = model_for(p, "a"), model_for(p, "b")
            pa, pb = ma.proba_one(p["a"], EA[i]), mb.proba_one(p["b"], EB[i])
            ra, rb = tf_final.tf_row(p["a"]), tf_final.tf_row(p["b"])
            from features import sparse_cos

            rows.append(pair_features(float(EA[i] @ EB[i]), sparse_cos(ra, rb), p["a"], p["b"], pa, pb, p["gap_h"]))
        return np.array(rows)

    def oof_model(p, side):
        inc = p["inc_a"] if side == "a" else p["inc_b"]
        # a pair side from an incident that was in this fold's training data is predicted by a fold that excluded it
        for seen, fm in fold_models:
            if inc not in seen:
                return fm
        return fold_models[0][1]

    Ftr = build_features(ptr, oof_model)
    Fva = build_features(pva, lambda p, s: sel_model)
    Fte = build_features(pte, lambda p, s: final)
    ytr_p, yva_p, yte_p = ([p["dup"] for p in ps] for ps in (ptr, pva, pte))

    mu, sd = Ftr.mean(0), Ftr.std(0) + 1e-9
    z = lambda F: (F - mu) / sd  # noqa: E731

    def fit_pair(cols, C=None):
        best = (-1.0, 1.0)
        for c in ((0.01, 0.03, 0.1, 0.3, 1, 3, 10, 30) if C is None else (C,)):
            m = LogisticRegression(C=c, max_iter=5000).fit(z(Ftr)[:, cols], ytr_p)
            ap_ = average_precision_score(yva_p, m.decision_function(z(Fva)[:, cols]))
            best = max(best, (ap_, c))
        m = LogisticRegression(C=best[1], max_iter=5000).fit(z(Ftr)[:, cols], ytr_p)
        return m, best[1]

    name_idx = {n: i for i, n in enumerate(PAIR_FEATURES)}
    dup = {}
    # baselines on the same pairs, threshold from val with the same precision target
    for nm, col in (("tfidf_cosine", "cos_tfidf"), ("e5_cosine", "cos_e5"), ("gram_cosine", "cos_gram")):
        i = name_idx[col]
        dup[nm] = dup_report(Fva[:, i], yva_p, Fte[:, i], yte_p, pte, PRECISION_TARGET)
    sets = {
        "hybrid_e5_gram": ["cos_e5", "cos_gram"],  # v1 design (LR on two cosines), now fitted on train pairs, threshold on val
        "pair_lr_no_gap": [n for n in PAIR_FEATURES if n != "log_gap_h"],
        "pair_lr_no_location": [n for n in PAIR_FEATURES if not n.endswith("_m")],
        "pair_lr": PAIR_FEATURES,
    }
    models = {}
    for nm, names in sets.items():
        cols = [name_idx[n] for n in names]
        m, C = fit_pair(cols)
        sv, st = m.decision_function(z(Fva)[:, cols]), m.decision_function(z(Fte)[:, cols])
        rep = dup_report(sv, yva_p, st, yte_p, pte, PRECISION_TARGET)
        rep.update({"C": C, "features": names})
        dup[nm] = rep
        models[nm] = (m, cols)
    m_pair, cols = models["pair_lr"]
    # fold the standardisation into the weights: logit = sum(w'_i f_i) + b'
    w_raw = m_pair.coef_[0] / sd[cols]
    b_raw = float(m_pair.intercept_[0] - (m_pair.coef_[0] * mu[cols] / sd[cols]).sum())
    thr_logit = dup["pair_lr"]["threshold"]
    dup["pair_lr"]["weights"] = {n: round(float(w), 5) for n, w in zip(PAIR_FEATURES, w_raw)}
    dup["pair_lr"]["bias"] = round(b_raw, 5)
    dup["pair_lr"]["precision_target"] = PRECISION_TARGET
    res["duplicate"] = dup
    print(" ", {k: (v["threshold"], v["test"]["precision"], v["test"]["recall"]) for k, v in dup.items()}, flush=True)

    # ===================================================================== 6. optional team-written test set
    if human:
        Eh = E(human)
        ph = final.proba(txt(human), Eh)
        res["human_test"] = {"n": len(human), "status": "scored", "category": cat_metrics([r["category"] for r in human], fclasses[ph.argmax(1)]),
                             "urgent_rules": bin_metrics([r["urgent"] for r in human], [rule_urgent(r["text"], phrases) for r in human])}
    else:
        res["human_test"] = {"n": 0, "status": "empty: fill ml/dataset/test_human.csv (see ml/README.md), then rerun python ml/train.py"}

    # ===================================================================== 7. export
    meta = {"seed": SEED, "protocol": "v2: selection on val_hard only, refit on train+val_hard, test only scored", "train_n": len(train_all), "train_n_selection": len(train_sel), "val_n": len(val),
            "val_old_n": len(val_old), "test_n": len(test), "dedup": dedup, "human_test_n": len(human),
            "train_sources": {s: sum(1 for r in train_full if r["src"] == s) for s in ("synthetic", "ds6")},
            "test_sources": {s: sum(1 for r in test if r["src"] == s) for s in ("agent_written", "ds6")},
            "embedding": "multilingual-e5-small int8 ONNX (query: prefix, mean pool, L2)",
            "warning": "Synthetic/agent-written data: numbers show relative model quality, not real-world accuracy."}
    v1 = HERE / "out" / "metrics_v1.json"
    before = None
    if v1.exists():
        o = json.loads(v1.read_text(encoding="utf-8"))
        before = {"note": "I1 as merged in #278/#280/#284 (e5 + LR, hybrid duplicate score); snapshot of ml/out/metrics_v1.json",
                  "meta": {"test_n": o["meta"]["test_n"], "train_n": o["meta"]["train_n"], "val_n": o["meta"]["val_n"]},
                  "category": {k: {"test_all": o["category"][k]["test_all"], "synthetic_val_macro_f1": o["category"][k]["synthetic_val"]["macro_f1"]} for k in ("tfidf_lr", "e5_lr")},
                  "urgent": {k: o["urgent"][k] for k in ("tfidf_lr", "e5_lr")}, "high": {k: o["high"][k] for k in ("tfidf_lr", "e5_lr")},
                  "duplicate": {k: {kk: o["duplicate"][k][kk] for kk in ("threshold", "test", "test_roc_auc", "negatives_by_kind")} for k in ("tfidf_cosine", "e5_cosine", "hybrid_e5_gram")}}
    OUT.mkdir(exist_ok=True)
    (OUT / "metrics.json").write_text(json.dumps({"meta": meta, **res, **({"before": before} if before else {})}, ensure_ascii=False, indent=2), encoding="utf-8")

    weights = {
        "model": "multilingual-e5-small", "embedding_dim": int(Etr.shape[1]), **final_export,
        "duplicate": {"features": PAIR_FEATURES, "weights": [round(float(w), 6) for w in w_raw], "bias": round(b_raw, 6), "threshold": thr_logit,
                      "precision_target": PRECISION_TARGET, "lexicon": sorted(set(LEXICON)), "stopwords": sorted(STOP), "score": "logit = sum(weights[i] * feature[i]) + bias; duplicate when logit >= threshold"},
    }
    (OUT / "e5_lr_weights.json").write_text(json.dumps(weights, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    write_golden(final, test, Ete, pte, Fte, w_raw, b_raw, thr_logit)

    c = res["category"]
    print("test_n", len(test), "dedup removed", dedup["removed"])
    for nm in ("tfidf_lr", "e5_lr", "served_mix"):
        print(" ", nm, "test macroF1", c[nm]["test_all"]["macro_f1"], "acc", c[nm]["test_all"]["accuracy"], "| val_hard", c[nm]["val_hard"]["macro_f1"])
    print("feedback", {k: v["mean"] for k, v in res["feedback_knn"]["macro_f1_by_corrections"].items()})
    for k, v in res["urgent"].items():
        if isinstance(v, dict) and "test_all" in v:
            print(" urgent", k, v["test_all"])
    print("human_test", res["human_test"]["status"], res["human_test"]["n"])


def check_mirror(export: dict, texts: list[str]) -> None:
    """The pure-Python TF-IDF mirror (what Node repeats) must equal what scikit-learn's vectorisers produce from the same vocabulary."""
    t = export["category"]["tfidf"]
    w = TfidfVectorizer(analyzer="word", ngram_range=(1, 2), sublinear_tf=True, lowercase=True, vocabulary=t["word_vocab"])
    c = TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 5), sublinear_tf=True, lowercase=True, vocabulary=t["char_vocab"])
    w.fit([nfc(x) for x in texts])
    c.fit([nfc(x) for x in texts])
    w.idf_, c.idf_ = np.array(t["word_idf"]), np.array(t["char_idf"])
    wv = {k: i for i, k in enumerate(t["word_vocab"])}
    cv = {k: i for i, k in enumerate(t["char_vocab"])}
    for x in texts:
        ref_w, ref_c = w.transform([nfc(x)]).toarray()[0], c.transform([nfc(x)]).toarray()[0]
        row = tfidf_vector(x, wv, t["word_idf"], cv, t["char_idf"])
        got = np.zeros(len(wv) + len(cv))
        for k, v in row.items():
            got[k] = v
        assert np.allclose(got, np.concatenate([ref_w, ref_c]), atol=1e-9), f"TF-IDF mirror differs from scikit-learn on: {x[:60]}"


def _tf(w, c, texts):
    from scipy.sparse import hstack

    tx = [nfc(t) for t in texts]
    return hstack([w.transform(tx), c.transform(tx)]).tocsr()


def write_golden(final: Served, test, Ete, pte, Fte, w_raw, b_raw, thr) -> None:
    """A few inputs with the outputs Python computes from the exported weights; apps/api/test/ai/ml-parity.test.ts replays them."""
    cases = []
    for i in (0, 5, 17, 40, 77, 120, 160, 200, 240):
        if i >= len(test):
            continue
        t = test[i]["text"]
        x = Ete[i]
        row = final.tf_row(t)
        cases.append({"text": t, "e5": [round(float(v), 6) for v in x], "probs": [round(float(v), 6) for v in final.proba_one(t, x, row)]})
    pairs = []
    for j in (0, 3, 9, 14, 22, 30):
        p = pte[j]
        ea, eb = embed([p["a"], p["b"]])
        logit = float(np.dot(w_raw, Fte[j]) + b_raw)
        pairs.append({"a": p["a"], "b": p["b"], "ea": [round(float(v), 6) for v in ea], "eb": [round(float(v), 6) for v in eb], "gap_h": p["gap_h"],
                      "features": [round(float(v), 6) for v in Fte[j]], "logit": round(logit, 6), "duplicate": logit >= thr})
    (OUT / "golden.json").write_text(json.dumps({"classes": final.classes, "category": cases, "pairs": pairs, "threshold": thr}, ensure_ascii=False), encoding="utf-8")


if __name__ == "__main__":
    main()
