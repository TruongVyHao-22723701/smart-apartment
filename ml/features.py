"""Text features shared by training and the Node port (apps/api/src/modules/ai/triage/semantic.ts, tfidf.ts, pair.ts).

Everything here is written as plain loops over strings so the TypeScript port can repeat it line by line; `train.py`
checks the TF-IDF mirror against scikit-learn's own vectorisers and exports golden vectors that a Node test replays.
Change this file and the TS port together.
"""
import math
import re
import unicodedata
from collections import Counter

import numpy as np

# ------------------------------------------------------------------------------------------------ text normalisation


def nfc(t: str) -> str:
    return unicodedata.normalize("NFC", t)


def norm_text(t: str) -> str:
    """Lower-case, accent-stripped, single-spaced, letters/digits only (feature text of gram cosine, location, lexicon)."""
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


# ------------------------------------------------------------------------------------------------ TF-IDF mirror
# Mirrors sklearn TfidfVectorizer(sublinear_tf=True, lowercase=True): word 1-2 grams and char_wb 2-5 grams, each block
# L2-normalised, the two blocks concatenated. Vocabulary + idf come from the fitted sklearn objects.

WORD_RE = re.compile(r"(?u)\b\w\w+\b")


def word_terms(text: str) -> list[str]:
    toks = WORD_RE.findall(nfc(text).lower())
    out = list(toks)
    out += [" ".join(toks[i : i + 2]) for i in range(len(toks) - 1)]
    return out


def char_wb_terms(text: str, lo: int = 2, hi: int = 5) -> list[str]:
    out = []
    for w in re.sub(r"\s\s+", " ", nfc(text).lower()).split():
        w = " " + w + " "
        n_w = len(w)
        for n in range(lo, hi + 1):
            off = 0
            out.append(w[off : off + n])
            while off + n < n_w:
                off += 1
                out.append(w[off : off + n])
            if off == 0:  # a word shorter than n counts once (scikit-learn: "count a short word only once")
                break
    return out


def tfidf_block(terms: list[str], vocab: dict[str, int], idf: list[float]) -> dict[int, float]:
    cnt = Counter(t for t in terms if t in vocab)
    v = {vocab[t]: (1.0 + math.log(c)) * idf[vocab[t]] for t, c in cnt.items()}
    n = math.sqrt(sum(x * x for x in v.values()))
    return {k: x / n for k, x in v.items()} if n else {}


def tfidf_vector(text: str, wv: dict[str, int], widf: list[float], cv: dict[str, int], cidf: list[float]) -> dict[int, float]:
    """Sparse row over [word features | char features]; char indices are offset by len(wv)."""
    row = dict(tfidf_block(word_terms(text), wv, widf))
    off = len(wv)
    for k, x in tfidf_block(char_wb_terms(text), cv, cidf).items():
        row[off + k] = x
    return row


def sparse_cos(a: dict[int, float], b: dict[int, float]) -> float:
    """Cosine of two concatenated-block rows (each block has unit norm, so norms are sqrt(#non-empty blocks))."""
    num = sum(x * b.get(k, 0.0) for k, x in a.items())
    na = math.sqrt(sum(x * x for x in a.values()))
    nb = math.sqrt(sum(x * x for x in b.values()))
    return num / (na * nb) if na and nb else 0.0


# ------------------------------------------------------------------------------------------------ pair features
STOP = set("""
can ho nha em anh chi bql ban quan ly chao nho kiem tra bao la phan anh mong duoc ho tro som xu ly xem giup cho voi a
tu toi qua sang nay ngay luc nua cuoi tuan hom thu hai mot ba bon nam sau bay tam chin muoi roi day lau gap xin cam on
kinh gui toa block khu tang hang lang phong o cua va co bi khong ko dc chx the rat qua nhieu mai ai biet cach vu nay
minh gia dinh du cu dan chu ben canh cung vao ra tai nhung nhu thi ma da dang se de len xuong trong ngoai tren duoi
""".split())

# generic maintenance vocabulary (accent-stripped stems). Domain knowledge, not copied from the test sets; a term counts
# when it occurs as a whole-word phrase in norm_text.
LEXICON = [
    "mat dien", "mat nuoc", "chap", "khet", "tia lua", "nhay", "cau dao", "ro ri", "ri nuoc", "chay nuoc", "tran", "vo ong", "buc",
    "nghet", "tac", "ngap", "tham", "dot", "mui", "hoi", "thoi", "ket", "dung im", "roi nhanh", "khong len", "khong chay", "hong", "hu",
    "loi", "vo", "gay", "lung lay", "bong", "nut", "mat xe", "tray", "chan", "barie", "the tu", "camera", "tron", "dot nhap", "la",
    "khoan", "duc", "karaoke", "cai va", "cai nhau", "danh nhau", "nhac", "loa", "sua", "gian", "chuot", "ruoi", "muoi", "rac", "phan",
    "chet", "ban", "gym", "ho boi", "ghe", "cua so", "mai che", "dot cua", "son", "gach", "nap cong", "bao chay", "wifi", "dong ho",
    "nong", "nhap nhay", "mo", "yeu", "giat", "ho", "lo", "kho", "thieu", "tat", "mat", "dap", "ao", "tre con", "hut", "dau xe", "sac xe",
    "nuoc nong", "bon cau", "cong thoat", "thang may", "may bom", "tu dien", "o cam", "cong tac", "bong den", "den", "ong nuoc", "voi",
    "bao ve", "khach la", "nguoi la", "xe la", "thu tuc", "hoa don", "thong bao", "xac nhan", "dang ky", "phi", "the cu dan", "gop y",
]
_LEX = sorted(set(LEXICON), key=lambda s: (-len(s), s))
LOC_UNIT = re.compile(r"(?<![a-z0-9])[a-c]?(\d{3,4})(?![a-z0-9])")
LOC_FLOOR = re.compile(r"(?<![a-z0-9])tang (\d{1,2})(?![0-9])")
LOC_BLOCK = re.compile(r"(?<![a-z0-9])(?:block|toa|khu) ([a-c])(?![a-z0-9])")
LOC_LIFT = re.compile(r"(?<![a-z0-9])thang (?:may )?so (\d)(?![0-9])")


def location_keys(text: str) -> dict:
    n = norm_text(text)
    return {k: (m.group(1) if (m := rx.search(n)) else None) for k, rx in (("unit", LOC_UNIT), ("floor", LOC_FLOOR), ("block", LOC_BLOCK), ("lift", LOC_LIFT))}


def loc_match(a, b) -> float:
    return 0.0 if a is None or b is None else (1.0 if a == b else -1.0)


def lexicon_terms(text: str) -> set[str]:
    n = " " + norm_text(text) + " "
    return {t for t in _LEX if " " + t + " " in n}


def content_words(text: str) -> set[str]:
    return {w for w in norm_text(text).split() if len(w) >= 3 and not any(ch.isdigit() for ch in w) and w not in STOP}


def jaccard(a: set, b: set) -> float:
    u = a | b
    return len(a & b) / len(u) if u else 0.0


PAIR_FEATURES = ["cos_e5", "cos_tfidf", "cos_gram", "cat_agree", "same_top", "unit_m", "floor_m", "block_m", "lift_m",
                 "log_gap_h", "content_jaccard", "lex_shared", "lex_diff"]


def pair_features(cos_e5: float, cos_tf: float, text_a: str, text_b: str, pa: np.ndarray, pb: np.ndarray, gap_h: float) -> list[float]:
    """Feature row for one candidate pair; pa/pb are the category probabilities of the two reports."""
    la, lb = location_keys(text_a), location_keys(text_b)
    ta, tb = lexicon_terms(text_a), lexicon_terms(text_b)
    return [
        cos_e5, cos_tf, gram_cos(text_a, text_b), float(np.dot(pa, pb)), 1.0 if int(np.argmax(pa)) == int(np.argmax(pb)) else 0.0,
        loc_match(la["unit"], lb["unit"]), loc_match(la["floor"], lb["floor"]), loc_match(la["block"], lb["block"]), loc_match(la["lift"], lb["lift"]),
        math.log1p(max(gap_h, 0.0)), jaccard(content_words(text_a), content_words(text_b)), float(len(ta & tb)), float(len(ta ^ tb)),
    ]


# ------------------------------------------------------------------------------------------------ urgent rules (TS mirror)
def urgent_phrases_from_ts(ts_source: str) -> list[str]:
    """Reads URGENT_PHRASES from gateway/keyword-baseline.ts so the report uses the rules the product really runs."""
    m = re.search(r"URGENT_PHRASES[^=]*=\s*\[(.*?)\]", ts_source, re.S)
    return re.findall(r"'([^']+)'", m.group(1)) if m else []


def rule_urgent(text: str, phrases: list[str]) -> bool:
    """Same matching as keyword-baseline.ts `has`: whole phrase on accented text; on stripped text only for phrases >= 5 letters."""
    low = nfc(text).lower()
    stripped = "".join(c for c in unicodedata.normalize("NFD", low) if unicodedata.category(c) != "Mn").replace("đ", "d")
    for p in phrases:
        p = nfc(p).lower()
        if re.search(r"(?<![^\W_])" + re.escape(p) + r"(?![^\W_])", low) or False:
            return True
        sp = "".join(c for c in unicodedata.normalize("NFD", p) if unicodedata.category(c) != "Mn").replace("đ", "d")
        if len(sp) >= 5 and re.search(r"(?<![a-z0-9])" + re.escape(sp) + r"(?![a-z0-9])", stripped):
            return True
    return False
