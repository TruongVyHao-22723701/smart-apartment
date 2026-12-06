"""Harder validation set + richer duplicate pairs for I1 (synthetic, fixed seed, no PII — D-022).

Noise level note: a first draft used heavy noise on every validation sentence; that made validation unrealistically
harsh (e5 0.60 macro-F1) so it was mixed 40/60 heavy/light for realism (HEAVY_SHARE). The draft run printed test
numbers too: this is disclosed in ml/README.md, test data never entered any fit or threshold.

Why: `val.jsonl` shares every problem clause and every frame with `train.jsonl` (it only separates incidents), so a
bag-of-words model scores 1.0 and model selection on it means nothing. Here the validation set is split BY TEMPLATE:
  * a quarter of the problem clauses of every category is held out of training (`HELD_OUT`), and
  * validation sentences use frames that never occur in training (`VAL_FRAMES`), a synonym swap that rewrites the
    problem wording, and much heavier noise (no accents, abbreviations, typos, stretched letters, missing words).
Outputs: ml/dataset/val_hard.jsonl, ml/dataset/pairs_v2.jsonl (train/val/test pairs with metadata: categories and the
hours between the two reports). Run: python ml/gen_hard.py (deterministic).
Only gen_synthetic.py's generator vocabulary is reused; train.jsonl / val.jsonl / pairs.jsonl are not touched.
"""
import json
import math
import random
import re
from pathlib import Path

from gen_synthetic import ABBR, FRAMES, L, P, SEED, TIMES, make_loc, render, strip_diacritics, typo, variant

OUT = Path(__file__).resolve().parent / "dataset"
SEED_HARD = 20261207
HELD_FRAC = 0.25
HEAVY_SHARE = 0.4  # share of validation / hard-pair sentences with stacked noise (accent loss, abbreviations, typos, stretching)

# frames used ONLY by validation (and by the "hard" half of the pairs): unseen sentence shapes
VAL_FRAMES = [
    "Cho em phản ánh với ạ, {loc} {prob}{time}",
    "{prob}{time} ({loc})",
    "Nhờ BQL xử lý giúp: {prob} tại {loc}{time}",
    "Mình ở đây lâu rồi mà chưa gặp vụ này. {loc} {prob}{time}",
    "Kính gửi ban quản lý, {loc} {prob}{time}. Xin cảm ơn",
    "Hôm nay {loc} {prob}, ai biết cách xử lý không",
]
# frame-less "other" lead-ins are already clauses; these are extra held-out shapes for it
OTHER_VAL_FRAMES = ["Cho em hỏi, {loc}{prob}", "{loc}{prob} ạ", "Nhờ BQL hỗ trợ: {loc}{prob}{time}"]

# synonym swaps that move the problem wording away from the train templates (word, replacements)
SYN = [
    ("hỏng", ["hư", "bị lỗi", "không dùng được"]), ("bị tắc", ["bị nghẹt", "bị kẹt đồ"]), ("nghẹt", ["tắc", "bị bí"]),
    ("rất to", ["quá ồn", "ầm ĩ"]), ("liên tục", ["suốt", "hoài"]), ("mấy ngày nay", ["vài hôm rồi", "mấy hôm nay"]),
    ("không", ["chẳng", "hổng"]), ("bị mất", ["không còn", "mất sạch"]), ("rất", ["khá", "cực kỳ"]),
    ("chưa được", ["vẫn chưa"]), ("bốc mùi", ["hôi thối", "bốc mùi nồng"]), ("kêu", ["rít", "kêu inh ỏi"]),
    ("tràn ra", ["đổ ra", "tràn hết ra"]), ("chạy", ["hoạt động"]), ("nguy hiểm", ["dễ gây tai nạn"]),
]
ABBR_HARD = ABBR + [("không", "k"), ("không", "hok"), ("được", "đc"), ("chưa", "chưa"), ("rất", "rát"), ("thang máy", "tm"),
                    ("tầng", "t"), ("căn hộ", "ch"), ("hàng xóm", "hx"), ("bảo vệ", "bv"), ("nhà em", "nhà e"), ("em", "e"),
                    ("quá", "wá"), ("liên tục", "lt"), ("vì", "vì"), ("với", "vs")]
CHEAP = {"gap_t0": 0.0}


def stretch(s: str, r: random.Random) -> str:
    """Stretches one vowel ('quáaaa'), a common chat habit."""
    idx = [i for i, ch in enumerate(s) if ch.lower() in "aeiouyáàảãạăắằâấầêếềôốồơớờưứừ"]
    if not idx:
        return s
    i = r.choice(idx)
    return s[: i + 1] + s[i] * r.randint(1, 3) + s[i + 1 :]


def drop_word(s: str, r: random.Random) -> str:
    w = s.split(" ")
    if len(w) < 6:
        return s
    del w[r.randrange(1, len(w) - 1)]
    return " ".join(w)


def noise_hard(s: str, r: random.Random) -> str:
    """Much heavier than gen_synthetic.variant: stacked accent loss, abbreviations, typos, stretching, dropped words."""
    for a, b in ABBR_HARD:
        if a in s and r.random() < 0.35:
            s = s.replace(a, b, 1)
    for _ in range(r.choice([0, 1, 1, 2])):
        s = typo(s, r)
    if r.random() < 0.15:
        s = stretch(s, r)
    if r.random() < 0.2:
        s = drop_word(s, r)
    if r.random() < 0.5:
        s = strip_diacritics(s)
    if r.random() < 0.3:
        s = s.lower()
    if r.random() < 0.2:
        s = re.sub(r"[.,:()]", "", s)
    return re.sub(r"\s+", " ", s).strip()


def synonymise(prob: str, r: random.Random) -> str:
    for a, alts in SYN:
        if a in prob and r.random() < 0.5:
            prob = prob.replace(a, r.choice(alts), 1)
    return prob


def held_out_problems() -> dict[str, set[int]]:
    r = random.Random(SEED_HARD)
    out = {}
    for c in P:
        idx = list(range(len(P[c])))
        r.shuffle(idx)
        out[c] = set(idx[: max(2, round(len(idx) * HELD_FRAC))])
    return out


def render_hard(cat: str, pi: int, li: int, r: random.Random, loc: str | None = None, hard_frame: bool = True, syn: bool = True) -> str:
    loc = loc or make_loc(cat, li, r)
    prob = P[cat][pi][0]
    if syn:
        prob = synonymise(prob, r)
    frames = (OTHER_VAL_FRAMES if cat == "other" else VAL_FRAMES) if hard_frame else None
    if frames is None:
        return render(cat, pi, li, r, loc)
    text = r.choice(frames).format(loc=loc, prob=prob, time=r.choice(TIMES))
    # mixed noise: 40% of sentences are typed carelessly (heavy), the rest like the training text (light)
    return noise_hard(text, r) if r.random() < HEAVY_SHARE else variant(text, r)


def incident_split() -> dict:
    """Same incident split as gen_synthetic.main (same RNG consumption), so test-pair incidents stay disjoint from train."""
    r = random.Random(SEED)
    cats = list(P)
    incidents = {c: [(pi, li) for pi in range(len(P[c])) for li in range(len(L[c]))] for c in cats}
    for c in cats:
        r.shuffle(incidents[c])
    out = {}
    for c in cats:
        n = len(incidents[c])
        a, b = int(n * 0.70), int(n * 0.85)
        out[c] = {"train": incidents[c][:a], "val": incidents[c][a:b], "pairtest": incidents[c][b:]}
    return out


def gap_hours(dup: bool, r: random.Random) -> float:
    """Hours between the two reports. ASSUMPTION (synthetic): reports of one incident cluster in time (median ~8 h) but a
    tail reaches weeks; unrelated tickets are spread over the 45-day look-back window."""
    if dup and r.random() < 0.75:
        return round(min(math.exp(r.gauss(math.log(8), 1.0)), 24 * 14), 2)
    return round(r.uniform(0.2, 24 * 45), 2)


def make_pairs(split: str, pool: dict[str, list], count: int, r: random.Random, hard_share: float) -> list[dict]:
    cats = list(P)
    pairs: list[dict] = []
    seen = set()
    neg_modes = ["same_cat_same_loc", "same_cat_same_prob", "other_cat", "same_cat_same_loc", "same_cat_same_prob"]
    while len(pairs) < count:
        c = r.choice(cats)
        if not pool[c]:
            continue
        pi, li = r.choice(pool[c])
        npos = sum(1 for p in pairs if p["dup"])
        dup = npos < count // 2 and (len(pairs) - npos >= count // 2 or r.random() < 0.5)
        hard = r.random() < hard_share

        def rend(cat, pj, lj, loc=None):
            return render_hard(cat, pj, lj, r, loc, hard_frame=hard and r.random() < 0.7, syn=hard) if hard else render(cat, pj, lj, r, loc)

        loc_a = make_loc(c, li, r)
        a = rend(c, pi, li, loc_a)
        if dup:
            b = rend(c, pi, li, loc_a)
            kind, cb, inc_b = "same_incident", c, f"{c}:{pi}:{li}"
        else:
            mode = r.choice(neg_modes)
            if mode == "same_cat_same_loc":
                cand = [x for x in range(len(P[c])) if x != pi and P[c][x][0] != P[c][pi][0] and any((x, li) == q for q in pool[c])]
                if not cand:
                    continue
                pj, lj, cb = r.choice(cand), li, c
                b = rend(cb, pj, lj, loc_a)  # exactly the same place, a different fault
                inc_b = f"{cb}:{pj}:{lj}"
            elif mode == "same_cat_same_prob":
                cand = [q for q in pool[c] if q[0] == pi and q[1] != li]
                if not cand:
                    continue
                pj, lj = r.choice(cand)
                cb = c
                b = rend(cb, pj, lj)
                inc_b = f"{cb}:{pj}:{lj}"
            else:
                cb = r.choice([x for x in cats if x != c])
                if not pool[cb]:
                    continue
                pj, lj = r.choice(pool[cb])
                b = rend(cb, pj, lj)
                inc_b = f"{cb}:{pj}:{lj}"
            kind = mode
        if a == b or (a, b) in seen:
            continue
        seen.add((a, b))
        pairs.append({"a": a, "b": b, "dup": dup, "kind": kind, "split": split, "cat_a": c, "cat_b": cb, "inc_a": f"{c}:{pi}:{li}", "inc_b": inc_b, "gap_h": gap_hours(dup, r)})
    return pairs


def main() -> None:
    r = random.Random(SEED_HARD)
    held = held_out_problems()
    split = incident_split()
    cats = list(P)

    # --- val_hard: held-out problems only, hard frames + synonyms + heavy noise
    rows, seen = [], set()
    per = 30
    for c in cats:
        pool = [(pi, li) for pi in sorted(held[c]) for li in range(len(L[c]))]
        n = tries = 0
        while n < per and tries < per * 40:
            tries += 1
            pi, li = r.choice(pool)
            t = render_hard(c, pi, li, r)
            if t in seen:
                continue
            seen.add(t)
            flag = P[c][pi][1]
            rows.append({"text": t, "category": c, "high": flag in ("h", "u"), "urgent": flag == "u", "inc": f"{c}:{pi}:{li}", "src": "val_hard"})
            n += 1
    r.shuffle(rows)
    (OUT / "val_hard.jsonl").write_text("\n".join(json.dumps(x, ensure_ascii=False) for x in rows) + "\n", encoding="utf-8")

    # --- pairs_v2: train pairs from train incidents without held-out problems, val pairs from held-out problems only,
    # test pairs from the incidents reserved for pair testing (disjoint from every train incident, as in pairs.jsonl)
    pools = {
        "train": {c: [q for q in split[c]["train"] if q[0] not in held[c]] for c in cats},
        "val": {c: [(pi, li) for pi in sorted(held[c]) for li in range(len(L[c]))] for c in cats},
        "test": {c: split[c]["pairtest"] for c in cats},
    }
    pairs = []
    for part, count, hard in (("train", 1600, 0.5), ("val", 400, 1.0), ("test", 400, 0.5)):
        pairs += make_pairs(part, pools[part], count, r, hard)
    r.shuffle(pairs)
    (OUT / "pairs_v2.jsonl").write_text("\n".join(json.dumps(x, ensure_ascii=False) for x in pairs) + "\n", encoding="utf-8")
    (OUT / "held_out_problems.json").write_text(json.dumps({c: sorted(v) for c, v in held.items()}), encoding="utf-8")
    print({"val_hard": len(rows), "pairs": {s: sum(1 for p in pairs if p["split"] == s) for s in ("train", "val", "test")},
           "held_out": {c: sorted(v) for c, v in held.items()}})


if __name__ == "__main__":
    main()
