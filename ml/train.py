"""Train + evaluate the I1 models (category, urgency, duplicate detection). Run: python ml/train.py

Inputs : ml/dataset/*.jsonl (gen_synthetic.py, export_ds6.mts) and test_agent_written.tsv; models/e5-small (embed.py).
Outputs: ml/out/metrics.json, ml/out/e5_lr_weights.json (small JSON the Node service reads).
Models : baseline TF-IDF + LR  vs  multilingual-e5-small embedding + LR; duplicates = cosine >= threshold chosen on
         the validation pairs only (never on test pairs).
"""
import json
import math
import random
import re
import unicodedata
from collections import Counter
from pathlib import Path

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, confusion_matrix, f1_score, precision_recall_fscore_support, roc_auc_score
from scipy.sparse import hstack

from embed import E5

HERE = Path(__file__).resolve().parent
DS = HERE / "dataset"
OUT = HERE / "out"
CACHE = HERE / "data" / "cache"
CATS = ["electric", "water", "elevator", "security", "cleaning", "noise", "parking", "facility", "other"]
DEDUP_E5 = 0.96  # NOT 0.9: e5 compresses cosines (median nearest test->train cosine is 0.91), 0.9 would drop 80% of the test set
DEDUP_GRAM = 0.8  # char 3-gram cosine on accent-stripped text
SEED = 7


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
        f.write_text(json.dumps(cache, ensure_ascii=False), encoding="utf-8")
    return np.array([cache[t] for t in texts], dtype=np.float32)


def norm_text(t: str) -> str:
    """Lower-case, accent-stripped, single-spaced: the text both the gram feature and the Node port see."""
    t = t.lower().replace("đ", "d")
    t = "".join(c for c in unicodedata.normalize("NFD", t) if unicodedata.category(c) != "Mn")
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9 ]", " ", t)).strip()


def grams(t: str) -> Counter:
    n = norm_text(t)
    return Counter(n[i : i + 3] for i in range(len(n) - 2))


def gram_cos(a: str, b: str) -> float:
    ga, gb = grams(a), grams(b)
    num = sum(v * gb.get(k, 0) for k, v in ga.items())
    den = math.sqrt(sum(v * v for v in ga.values())) * math.sqrt(sum(v * v for v in gb.values()))
    return num / den if den else 0.0


def tfidf_fit(texts: list[str]):
    w = TfidfVectorizer(analyzer="word", ngram_range=(1, 2), sublinear_tf=True, min_df=1, lowercase=True)
    c = TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 5), sublinear_tf=True, min_df=2, lowercase=True)
    w.fit(texts)
    c.fit(texts)
    return lambda t: hstack([w.transform(t), c.transform(t)]).tocsr()


def pick_C(Xtr, ytr, Xva, yva) -> float:
    best, bc = -1.0, 1.0
    for C in (0.3, 1, 3, 10, 30, 100, 300, 1000, 3000):
        m = LogisticRegression(C=C, max_iter=3000).fit(Xtr, ytr)
        s = f1_score(yva, m.predict(Xva), average="macro")
        if s > best:
            best, bc = s, C
    return bc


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


KNN_K, KNN_LO, KNN_HI, KNN_T = 3, 0.88, 0.96, 0.02


def blend(lr_proba: np.ndarray, classes, X: np.ndarray, mem_X: np.ndarray, mem_y: list[str]) -> np.ndarray:
    """LR probabilities mixed with a similarity-weighted vote of the k nearest corrected examples.
    a = clip((max_cos - LO) / (HI - LO), 0, 1): no near neighbour -> pure LR; near-identical sentence -> neighbour wins.
    Same arithmetic is ported to Node (modules/ai)."""
    if len(mem_y) == 0:
        return lr_proba
    idx = {c: i for i, c in enumerate(classes)}
    sims = X @ mem_X.T
    out = lr_proba.copy()
    for r in range(len(X)):
        top = np.argsort(-sims[r])[:KNN_K]
        v = np.zeros(len(classes))
        for j in top:
            v[idx[mem_y[j]]] += math.exp((sims[r, j] - 1) / KNN_T)
        v /= v.sum()
        a = min(1.0, max(0.0, (sims[r, top[0]] - KNN_LO) / (KNN_HI - KNN_LO)))
        out[r] = (1 - a) * lr_proba[r] + a * v
    return out


def feedback_experiment(model, Ete, test, yte, ns=(0, 5, 10, 20, 40), reps=20) -> dict:
    """Simulated CSKH: split the test set in half (by random), corrections come from the half the LR got WRONG
    (label = truth), evaluation is on the OTHER half only, so no corrected sentence is scored. Mean over `reps` splits."""
    rng = np.random.default_rng(SEED)
    y = np.array(yte)
    base = model.predict_proba(Ete)
    rows = {n: [] for n in ns}
    for _ in range(reps):
        perm = rng.permutation(len(y))
        pool, ev = perm[: len(y) // 2], perm[len(y) // 2 :]
        wrong = [i for i in pool if model.classes_[base[i].argmax()] != y[i]]
        for n in ns:
            mem = wrong[:n]
            pr = blend(base[ev], model.classes_, Ete[ev], Ete[mem] if mem else Ete[:0], [y[i] for i in mem])
            rows[n].append(f1_score(y[ev], model.classes_[pr.argmax(1)], labels=CATS, average="macro", zero_division=0))
    # recurrence: the same complaint comes back re-typed (accent-stripped / abbreviations / typo variant) after being corrected
    from gen_synthetic import variant

    r2 = random.Random(SEED)
    wrong_all = [i for i in range(len(y)) if model.classes_[base[i].argmax()] != y[i]]
    rec = {}
    for n in (0, 5, 10, 20, 40):
        mem = wrong_all[:n]
        vt = [variant(test[i]["text"], r2) for i in wrong_all]
        VX = embed(vt)
        pr = blend(model.predict_proba(VX), model.classes_, VX, Ete[mem] if mem else Ete[:0], [y[i] for i in mem])
        hit = [model.classes_[pr[k].argmax()] == y[i] for k, i in enumerate(wrong_all)]
        rec[str(n)] = {"corrected": min(n, len(wrong_all)), "retyped_corrected_sentences_correct": round(float(np.mean([h for h, i in zip(hit, wrong_all) if i in mem] or [0])), 4) if mem else 0.0,
                       "other_wrong_sentences_correct": round(float(np.mean([h for h, i in zip(hit, wrong_all) if i not in mem])), 4)}
    return {"recurrence": rec, "protocol": "corrections drawn from LR errors in one random half of the test set, scored on the other half; mean/std over repeats",
            "repeats": reps, "knn": {"k": KNN_K, "lo": KNN_LO, "hi": KNN_HI, "temperature": KNN_T},
            "macro_f1_by_corrections": {str(n): {"mean": round(float(np.mean(v)), 4), "std": round(float(np.std(v)), 4)} for n, v in rows.items()}}


def main() -> None:
    random.seed(SEED)
    np.random.seed(SEED)
    train = jl(DS / "train.jsonl") + jl(DS / "ds6_train.jsonl")
    val = jl(DS / "val.jsonl")
    test_raw = agent_written() + jl(DS / "ds6_test.jsonl")

    Etr, Eva = embed([r["text"] for r in train]), embed([r["text"] for r in val])
    Ete_raw = embed([r["text"] for r in test_raw])

    # near-duplicate removal: drop any test sentence whose e5 cosine to a train/val sentence exceeds DEDUP_COS
    ref = np.vstack([Etr, Eva])
    ref_texts = [r["text"] for r in train + val]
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

    ytr, yva, yte = ([r["category"] for r in x] for x in (train, val, test))
    ttr, tva, tte = ([r["text"] for r in x] for x in (train, val, test))

    # --- baseline: TF-IDF + LR
    tf = tfidf_fit(ttr)
    Ttr, Tva, Tte = tf(ttr), tf(tva), tf(tte)
    C_tf = pick_C(Ttr, ytr, Tva, yva)
    m_tf = LogisticRegression(C=C_tf, max_iter=3000).fit(Ttr, ytr)
    # --- e5 + LR
    C_e5 = pick_C(Etr, ytr, Eva, yva)
    m_e5 = LogisticRegression(C=C_e5, max_iter=3000).fit(Etr, ytr)

    def split(rows, mask_src):
        return np.array([r["src"] == mask_src for r in rows])

    res = {"category": {}}
    for name, (m, Xv, Xt) in {"tfidf_lr": (m_tf, Tva, Tte), "e5_lr": (m_e5, Eva, Ete)}.items():
        pt = m.predict(Xt)
        entry = {"C": C_tf if name == "tfidf_lr" else C_e5,
                 "synthetic_val": cat_metrics(yva, m.predict(Xv)),
                 "test_all": cat_metrics(yte, pt)}
        for s in ("agent_written", "ds6"):
            mk = split(test, s)
            entry[f"test_{s}"] = {k: v for k, v in cat_metrics(list(np.array(yte)[mk]), pt[mk]).items() if k != "confusion_matrix"}
        res["category"][name] = entry

    # --- ensemble (mean of both models' probabilities): reported for reference, not exported
    ens = (m_tf.predict_proba(Tte) + m_e5.predict_proba(Ete)) / 2
    res["category"]["ensemble_tfidf_e5"] = {"test_all": cat_metrics(yte, m_e5.classes_[ens.argmax(1)])}

    # --- learning from CSKH corrections: LR + kNN over e5 vectors of corrected examples (experiment, N = 0..40)
    res["feedback_knn"] = feedback_experiment(m_e5, Ete, test, yte)

    # --- urgency / high priority heads on e5 and tfidf (binary LR, class_weight balanced: a missed urgent case costs more)
    for head in ("urgent", "high"):
        ytr_b, yva_b, yte_b = ([r[head] for r in x] for x in (train, val, test))
        out = {}
        for name, (Xa, Xv, Xt) in {"tfidf_lr": (Ttr, Tva, Tte), "e5_lr": (Etr, Eva, Ete)}.items():
            C = pick_C(Xa, ytr_b, Xv, yva_b)
            m = LogisticRegression(C=C, max_iter=3000, class_weight="balanced").fit(Xa, ytr_b)
            out[name] = {"C": C, "test_all": bin_metrics(yte_b, m.predict(Xt))}
            if name == "e5_lr":
                out[name]["synthetic_val"] = bin_metrics(yva_b, m.predict(Xv))
                for s in ("agent_written", "ds6"):
                    mk = split(test, s)
                    out[name][f"test_{s}"] = bin_metrics(np.array(yte_b)[mk], m.predict(Xt)[mk])
                weights_bin = m
        res[head] = out
        if head == "urgent":
            w_urgent = weights_bin
        else:
            w_high = weights_bin

    # --- duplicate detection
    pairs = jl(DS / "pairs.jsonl")
    pv = [p for p in pairs if p["split"] == "val"]
    pt_ = [p for p in pairs if p["split"] == "test"]

    def cos_e5(ps):
        A, B = embed([p["a"] for p in ps]), embed([p["b"] for p in ps])
        return (A * B).sum(1)

    tfp = tfidf_fit([p["a"] for p in pv] + [p["b"] for p in pv] + ttr)

    def cos_tf(ps):
        A, B = tfp([p["a"] for p in ps]), tfp([p["b"] for p in ps])
        return np.asarray(A.multiply(B).sum(1)).ravel() / (np.asarray(np.sqrt(A.multiply(A).sum(1))).ravel() * np.asarray(np.sqrt(B.multiply(B).sum(1))).ravel() + 1e-9)

    def best_threshold(s, y):
        best, bt = -1.0, 0.5
        for t in np.unique(np.round(s, 4)):
            f = bin_metrics(y, s >= t)["f1"]
            if f > best:
                best, bt = f, float(t)
        return bt

    dup = {}
    for name, fn in (("tfidf_cosine", cos_tf), ("e5_cosine", cos_e5)):
        sv, st = fn(pv), fn(pt_)
        yv, yt = [p["dup"] for p in pv], [p["dup"] for p in pt_]
        t = best_threshold(sv, yv)
        by_kind = {}
        for k in sorted({p["kind"] for p in pt_ if not p["dup"]}):
            idx = [i for i, p in enumerate(pt_) if not p["dup"] and p["kind"] == k]
            by_kind[k] = {"n": len(idx), "false_positive_rate": round(float((st[idx] >= t).mean()), 4)}
        dup[name] = {"threshold": round(t, 4), "val_pairs": len(pv), "test_pairs": len(pt_),
                     "val": bin_metrics(yv, sv >= t), "test": bin_metrics(yt, st >= t),
                     "test_roc_auc": round(float(roc_auc_score(yt, st)), 4), "negatives_by_kind": by_kind}
    # hybrid: logistic score on [e5 cosine, char-3gram cosine]; fitted on val pairs, threshold on val pairs
    def feats(ps):
        return np.c_[cos_e5(ps), [gram_cos(p["a"], p["b"]) for p in ps]]

    Fv, Ft = feats(pv), feats(pt_)
    yv, yt = [p["dup"] for p in pv], [p["dup"] for p in pt_]
    hy = LogisticRegression(C=10, max_iter=2000, class_weight="balanced").fit(Fv, yv)
    sv, st = hy.decision_function(Fv), hy.decision_function(Ft)
    t = best_threshold(sv, yv)
    by_kind = {}
    for k in sorted({p["kind"] for p in pt_ if not p["dup"]}):
        idx = [i for i, p in enumerate(pt_) if not p["dup"] and p["kind"] == k]
        by_kind[k] = {"n": len(idx), "false_positive_rate": round(float((st[idx] >= t).mean()), 4)}
    dup["hybrid_e5_gram"] = {"threshold": round(t, 4), "val_pairs": len(pv), "test_pairs": len(pt_),
                             "val": bin_metrics(yv, sv >= t), "test": bin_metrics(yt, st >= t),
                             "test_roc_auc": round(float(roc_auc_score(yt, st)), 4), "negatives_by_kind": by_kind,
                             "w_e5": round(float(hy.coef_[0][0]), 4), "w_gram": round(float(hy.coef_[0][1]), 4),
                             "bias": round(float(hy.intercept_[0]), 4)}
    res["duplicate"] = dup

    meta = {"seed": SEED, "train_n": len(train), "val_n": len(val), "test_n": len(test), "dedup": dedup,
            "train_sources": {s: sum(1 for r in train if r["src"] == s) for s in ("synthetic", "ds6")},
            "test_sources": {s: sum(1 for r in test if r["src"] == s) for s in ("agent_written", "ds6")},
            "embedding": "multilingual-e5-small int8 ONNX (query: prefix, mean pool, L2)",
            "warning": "Synthetic/agent-written data: numbers show relative model quality, not real-world accuracy."}
    OUT.mkdir(exist_ok=True)
    (OUT / "metrics.json").write_text(json.dumps({"meta": meta, **res}, ensure_ascii=False, indent=2), encoding="utf-8")

    r5 = lambda a: np.round(a, 5).tolist()
    weights = {
        "model": "multilingual-e5-small", "embedding_dim": int(Etr.shape[1]),
        "category": {"classes": list(m_e5.classes_), "coef": r5(m_e5.coef_), "intercept": r5(m_e5.intercept_)},
        "urgent": {"coef": r5(w_urgent.coef_[0]), "intercept": float(round(w_urgent.intercept_[0], 5))},
        "high": {"coef": r5(w_high.coef_[0]), "intercept": float(round(w_high.intercept_[0], 5))},
        "duplicate": {"score": "w_e5*cos_e5 + w_gram*cos_char3gram(norm_text) + bias >= threshold", "w_e5": dup["hybrid_e5_gram"]["w_e5"],
                      "w_gram": dup["hybrid_e5_gram"]["w_gram"], "bias": dup["hybrid_e5_gram"]["bias"], "threshold": dup["hybrid_e5_gram"]["threshold"],
                      "e5_cosine_only_threshold": dup["e5_cosine"]["threshold"]},
    }
    (OUT / "e5_lr_weights.json").write_text(json.dumps(weights, separators=(",", ":")), encoding="utf-8")
    c = res["category"]
    print("test_n", len(test), "dedup removed", dedup["removed"])
    print("macroF1 tfidf", c["tfidf_lr"]["test_all"]["macro_f1"], "e5", c["e5_lr"]["test_all"]["macro_f1"],
          "| syn-val tfidf", c["tfidf_lr"]["synthetic_val"]["macro_f1"], "e5", c["e5_lr"]["synthetic_val"]["macro_f1"])
    print("feedback", {k: v["mean"] for k, v in res["feedback_knn"]["macro_f1_by_corrections"].items()})
    print("urgent e5", res["urgent"]["e5_lr"]["test_all"], "tfidf", res["urgent"]["tfidf_lr"]["test_all"])
    print("dup", {k: (v["threshold"], v["test"]) for k, v in dup.items()})


if __name__ == "__main__":
    main()
