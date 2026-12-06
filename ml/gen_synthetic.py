"""Synthetic Vietnamese complaint generator (template + variants), fixed seed, no PII (D-022).

Writes ml/dataset/train.jsonl, val.jsonl (generated, split BY INCIDENT so a val sentence never shares an incident with
a train sentence) and ml/dataset/pairs.jsonl (duplicate / not-duplicate pairs, val and test pairs from disjoint
incidents). Run: python ml/gen_synthetic.py  (deterministic, SEED below).

An "incident" = (category, problem, location). Two renderings of one incident (different frame, time words, typing
variant) are a DUPLICATE pair. Hard negatives share category and either location or problem.
"""
import json
import random
import re
import unicodedata
from pathlib import Path

SEED = 20261206
OUT = Path(__file__).resolve().parent / "dataset"

# problem clause: (text, flag) flag: "u" urgent (also high), "h" high, "" normal
P = {
    "electric": [
        ("bị mất điện hoàn toàn", "h"), ("mất điện từ sáng, các nhà bên cạnh vẫn có điện", "h"),
        ("ổ cắm bị chập, có mùi khét và tia lửa", "u"), ("cầu dao cứ nhảy liên tục", ""),
        ("bóng đèn bị cháy chưa thay", ""), ("đèn nhấp nháy liên tục", ""), ("ổ cắm bị lỏng, cắm sạc cứ rớt ra", ""),
        ("dây điện bị hở, sờ vào thấy giật", "u"), ("công tắc đèn bị hỏng không bật được", ""),
        ("điện chập cháy ở tủ điện", "u"), ("đèn cảm ứng không sáng khi có người đi qua", ""),
        ("điện yếu, bóng đèn sáng mờ", ""), ("đồng hồ điện kêu lạ và nóng lên", "h"),
    ],
    "water": [
        ("bị mất nước", "h"), ("nước chảy rất yếu", ""), ("vòi nước bị rỉ chảy suốt ngày", ""),
        ("ống nước bị vỡ, nước tràn ra sàn", "u"), ("nước trong bồn đục và có mùi lạ", "h"),
        ("bồn cầu bị nghẹt, nước dâng lên", ""), ("cống thoát nước bị tắc", ""), ("máy nước nóng không hoạt động", ""),
        ("bị thấm nước từ trần xuống", "h"), ("nước rỉ ra từ tường nhà tắm", ""), ("áp lực nước lúc có lúc không", ""),
        ("nước ngập đầy sàn do ống bị bục", "u"), ("đồng hồ nước chạy nhanh bất thường", ""),
    ],
    "elevator": [
        ("bị kẹt giữa các tầng, có người bên trong", "u"), ("không hoạt động", "h"), ("đóng mở cửa rất chậm", ""),
        ("kêu to khi chạy lên xuống", ""), ("nút bấm gọi tầng bị liệt", ""), ("dừng sai tầng liên tục", ""),
        ("đèn trong cabin bị tắt", ""), ("rung lắc mạnh khi chạy", "h"), ("bảo trì mãi mà vẫn hỏng", ""),
        ("cửa không đóng được, thang đứng im", "h"), ("rơi nhanh một đoạn rồi mới dừng", "u"),
        ("quạt thông gió trong cabin không chạy", ""), ("màn hình báo tầng bị hỏng", ""),
    ],
    "security": [
        ("có người lạ lảng vảng, hỏi không trả lời", "h"), ("thẻ từ quét không mở được cửa", ""),
        ("camera bị hỏng không có hình", ""), ("cửa chính tầng hầm không đóng", "h"), ("bảo vệ không có mặt tại chốt", ""),
        ("bị mất xe đạp để ở sảnh", "h"), ("nghi có trộm đột nhập vào lúc nửa đêm", "u"),
        ("khóa cổng phụ bị phá", "h"), ("đèn khu vực này tối, cần thêm bảo vệ tuần tra", ""),
        ("có người đập cửa lúc khuya, rất đáng sợ", "u"), ("khách ra vào không đăng ký", ""),
        ("hệ thống chuông cửa an ninh bị hỏng", ""), ("có vụ cãi nhau, nghe tiếng đánh nhau", "u"),
    ],
    "cleaning": [
        ("rác bị đầy tràn ra ngoài", ""), ("chưa được lau dọn mấy ngày nay", ""), ("có mùi hôi khó chịu", ""),
        ("có nhiều gián và chuột chạy", "h"), ("thùng rác bị đổ, nước rác chảy ra sàn", ""),
        ("sàn trơn do chưa lau sau cơn mưa", ""), ("có phân chó chưa ai dọn", ""), ("kính bị bẩn lâu ngày chưa lau", ""),
        ("rác thải xây dựng bị bỏ lại chưa chuyển đi", ""), ("máng rác bị nghẹt và bốc mùi", "h"),
        ("có ruồi muỗi rất nhiều do nước đọng", ""), ("chưa phun diệt côn trùng đúng lịch", ""),
        ("có xác động vật chết gây mùi", "h"),
    ],
    "noise": [
        ("hàng xóm hát karaoke rất to sau 10 giờ đêm", ""), ("có tiếng khoan đục từ sáng đến chiều", ""),
        ("nhà bên cạnh mở nhạc ồn đến khuya", ""), ("trẻ con chạy nhảy và la hét trên đầu", ""),
        ("có tiếng cãi vã ầm ĩ mỗi đêm", ""), ("tiếng thi công sửa nhà kéo dài cả tuần", ""),
        ("nghe tiếng đập phá đồ đạc rất lớn", "h"), ("tiếng máy móc chạy ồn suốt đêm", ""),
        ("nuôi chó sủa liên tục cả ngày", ""), ("tụ tập nhậu nhẹt ồn ào đến sáng", ""),
        ("tiếng kéo bàn ghế rầm rầm lúc nửa đêm", ""), ("tiếng loa phát thanh quá lớn", ""),
        ("tiếng còi xe báo động kêu không ngừng", ""),
    ],
    "parking": [
        ("bị xe lạ đậu chắn chỗ của gia đình", ""), ("thẻ gửi xe bị mất cần cấp lại", ""),
        ("hết chỗ đậu xe máy", ""), ("xe máy bị trầy xước khi gửi", "h"), ("đèn khu vực để xe bị tắt", ""),
        ("cổng barie không mở khi quẹt thẻ", ""), ("có xe đậu trái quy định chắn lối thoát hiểm", "h"),
        ("xe bị mất gương chiếu hậu khi để ở hầm", "h"), ("vạch kẻ chỗ đậu xe bị mờ hết", ""),
        ("hầm xe bị ngập nước, xe đang để dưới đó", "h"), ("chỗ sạc xe điện bị hỏng", ""),
        ("đăng ký thêm chỗ để ô tô cho căn hộ", ""), ("xe ô tô lạ đỗ nhiều ngày không di chuyển", ""),
    ],
    "facility": [
        ("hồ bơi chưa được vệ sinh, nước đục", ""), ("máy tập gym bị hỏng", ""), ("điều hòa khu sinh hoạt không mát", ""),
        ("ghế đá bị gãy chân", ""), ("cửa sổ không đóng chặt được", ""), ("tay vịn cầu thang bị lung lay", "h"),
        ("mái che bị dột khi trời mưa", ""), ("sân chơi trẻ em có thiết bị gãy, nguy hiểm", "h"),
        ("cửa ra vào bị kẹt không mở được", ""), ("sơn tường bong tróc nhiều chỗ", ""),
        ("gạch lát bị bong và nứt", ""), ("nắp cống bị mất, rất dễ ngã", "h"), ("phòng sinh hoạt chung bị hỏng khóa", ""),
        ("hệ thống báo cháy kêu tít tít suốt", "h"), ("mạng wifi khu vực chung không dùng được", ""),
    ],
    "other": [
        ("xin hướng dẫn thủ tục đăng ký tạm trú", ""), ("muốn xin cấp lại thẻ cư dân", ""),
        ("hóa đơn ghi sai họ tên chủ hộ", ""), ("cần hỏi giờ làm việc của ban quản lý", ""),
        ("xin đăng ký lịch chuyển đồ vào ngày cuối tuần", ""), ("đề xuất tổ chức buổi họp cư dân", ""),
        ("chưa nhận được thông báo phí tháng này", ""), ("muốn góp ý về thái độ phục vụ", ""),
        ("xin xác nhận cư trú để làm giấy tờ", ""), ("muốn đổi số điện thoại liên hệ", ""),
        ("cần hỏi quy định nuôi thú cưng trong tòa nhà", ""), ("xin cấp giấy xác nhận không nợ phí", ""),
        ("không biết phản ánh cần gửi cho bộ phận nào", ""),
    ],
}

L = {
    "electric": ["Căn hộ A{n}", "Phòng ngủ nhà em ở {n}", "Hành lang tầng {f}", "Cầu thang bộ tầng {f}", "Phòng khách căn B{n}",
                 "Nhà bếp căn C{n}", "Khu vực sảnh block {b}", "Nhà em căn {n}", "Phòng tắm căn A{n}"],
    "water": ["Căn hộ B{n}", "Nhà vệ sinh căn {n}", "Nhà bếp căn A{n}", "Tầng {f} block {b}", "Ban công căn C{n}",
              "Phòng tắm nhà em ở {n}", "Khu giặt phơi tầng {f}", "Căn {n} block {b}"],
    "elevator": ["Thang máy block {b}", "Thang số {k} tòa {b}", "Thang máy tầng {f}", "Thang chở hàng block {b}",
                 "Thang máy khu A", "Thang bên phải sảnh block {b}", "Thang số {k} tầng {f}"],
    "security": ["Cổng chính block {b}", "Tầng {f} block {b}", "Sảnh tòa {b}", "Cổng phụ phía sau", "Khu vực tầng hầm {k}",
                 "Hành lang tầng {f}", "Cửa thoát hiểm tầng {f}", "Căn {n} block {b}"],
    "cleaning": ["Hành lang tầng {f}", "Khu vực sảnh block {b}", "Phòng rác tầng {f}", "Cầu thang bộ tầng {f}",
                 "Khu để rác tầng hầm {k}", "Sân chơi block {b}", "Thang máy block {b}", "Lối đi sau tòa {b}"],
    "noise": ["Căn bên cạnh nhà em", "Căn trên đầu nhà em tầng {f}", "Hàng xóm tầng {f} block {b}", "Căn đối diện {n}",
              "Nhà dưới tầng {f}", "Khu sân chơi block {b}", "Căn {n} block {b}", "Phòng bên cạnh căn {n}"],
    "parking": ["Hầm xe tầng {k}", "Chỗ để xe của căn {n}", "Bãi xe máy block {b}", "Khu gửi xe ngoài trời", "Cổng vào hầm block {b}",
                "Chỗ đậu ô tô số {n}", "Hầm {k} tòa {b}", "Bãi xe khách tòa {b}"],
    "facility": ["Hồ bơi tầng {f}", "Phòng gym tầng {f}", "Khu sinh hoạt chung block {b}", "Sân chơi trẻ em", "Cầu thang bộ block {b}",
                 "Cửa số tầng {f} block {b}", "Mái che lối vào block {b}", "Hành lang tầng {f}", "Phòng họp cư dân tầng {f}"],
    "other": ["Em ở căn {n}, ", "Nhà em căn A{n}: ", "Chủ hộ căn B{n} ", "Gia đình em ở tầng {f} ", "Mình ở block {b}, ", "Căn {n} ", "Em là cư dân căn C{n}, "],
}

FRAMES = [
    "{loc} {prob}", "{loc} {prob}{time}", "Nhờ ban quản lý kiểm tra: {loc} {prob}{time}", "Em báo là {loc} {prob}{time}",
    "{loc} {prob}{time}, mong sớm xử lý", "Phản ánh: {loc} {prob}", "Chào BQL, {loc} {prob}{time}",
    "Mong được hỗ trợ, {loc} {prob}", "{loc} {prob}{time}. Nhờ xem giúp", "Báo gấp: {loc} {prob}",
]
TIMES = ["", "", " từ tối qua", " từ sáng nay", " mấy ngày nay", " hơn 3 ngày rồi", " từ hôm thứ hai", " từ cuối tuần", " ngay lúc này"]

ABBR = [("không", "ko"), ("được", "dc"), ("chưa", "chx"), ("căn hộ", "CH"), ("ban quản lý", "BQL"), ("Ban quản lý", "BQL"),
        ("khoảng", "khoảng"), ("bị", "bị"), ("với", "vs"), ("nhà vệ sinh", "WC"), ("thang máy", "thang máy")]


def strip_diacritics(s: str) -> str:
    s = s.replace("đ", "d").replace("Đ", "D")
    return "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn")


def typo(s: str, r: random.Random) -> str:
    words = s.split(" ")
    idx = [i for i, w in enumerate(words) if len(w) >= 4 and w.isalpha()]
    if not idx:
        return s
    i = r.choice(idx)
    w = words[i]
    j = r.randrange(1, len(w) - 1)
    words[i] = w[:j] + w[j + 1] + w[j] + w[j + 2:] if r.random() < 0.5 else w[:j] + w[j + 1:]
    return " ".join(words)


def variant(s: str, r: random.Random) -> str:
    if r.random() < 0.25:
        for a, b in ABBR:
            if a in s and r.random() < 0.7:
                s = s.replace(a, b)
    if r.random() < 0.18:
        s = typo(s, r)
    if r.random() < 0.3:
        s = strip_diacritics(s)
    if r.random() < 0.08:
        s = s.lower()
    return re.sub(r"\s+", " ", s).strip()


def make_loc(cat: str, li: int, r: random.Random) -> str:
    return L[cat][li].format(n=r.randint(101, 2515), f=r.randint(2, 30), b=r.choice("ABC"), k=r.randint(1, 3))


def render(cat: str, pi: int, li: int, r: random.Random, loc: str | None = None) -> str:
    loc = loc or make_loc(cat, li, r)
    prob = P[cat][pi][0]
    frame = r.choice(FRAMES)
    if cat == "other":
        # location is already a lead-in clause; keep it lower-case-friendly
        frame = r.choice(["{loc}{prob}", "{loc}{prob}{time}", "Chào BQL, {loc}{prob}", "{loc}{prob}, nhờ hướng dẫn giúp"])
    return variant(frame.format(loc=loc, prob=prob, time=r.choice(TIMES)), r)


def main() -> None:
    r = random.Random(SEED)
    OUT.mkdir(exist_ok=True)
    cats = list(P)
    incidents = {c: [(pi, li) for pi in range(len(P[c])) for li in range(len(L[c]))] for c in cats}
    for c in cats:
        r.shuffle(incidents[c])
    # split incidents: 70% train, 12% val, rest reserved for pair test (disjoint) -> val pairs use val incidents
    split = {}
    for c in cats:
        n = len(incidents[c])
        a, b = int(n * 0.70), int(n * 0.85)
        split[c] = {"train": incidents[c][:a], "val": incidents[c][a:b], "pairtest": incidents[c][b:]}
    quota = {"train": 1250, "val": 220}
    rows = {"train": [], "val": []}
    for part in ("train", "val"):
        seen = set()
        per = quota[part] // len(cats)
        for c in cats:
            n, tries = 0, 0
            while n < per and tries < per * 30:
                tries += 1
                pi, li = r.choice(split[c][part])
                t = render(c, pi, li, r)
                if t in seen:
                    continue
                seen.add(t)
                flag = P[c][pi][1]
                rows[part].append({"text": t, "category": c, "high": flag in ("h", "u"), "urgent": flag == "u",
                                   "inc": f"{c}:{pi}:{li}", "src": "synthetic"})
                n += 1
        r.shuffle(rows[part])
        (OUT / f"{part}.jsonl").write_text("\n".join(json.dumps(x, ensure_ascii=False) for x in rows[part]) + "\n", encoding="utf-8")

    # pairs: 200 val + 200 test, each half duplicate. Duplicates = two renderings of ONE incident.
    pairs = []
    for part, key, count in (("val", "val", 200), ("test", "pairtest", 200)):
        pool = {c: split[c][key] for c in cats}
        seen = set()
        while sum(1 for p in pairs if p["split"] == part) < count:
            c = r.choice(cats)
            pi, li = r.choice(pool[c])
            dup = sum(1 for p in pairs if p["split"] == part and p["dup"]) < count // 2 and r.random() < 0.5
            if not dup and sum(1 for p in pairs if p["split"] == part and not p["dup"]) >= count // 2:
                dup = True
            if dup and sum(1 for p in pairs if p["split"] == part and p["dup"]) >= count // 2:
                dup = False
            loc_a = make_loc(c, li, r)
            a = render(c, pi, li, r, loc_a)
            if dup:
                b = render(c, pi, li, r, loc_a)
                kind = "same_incident"
            else:
                mode = r.choice(["same_cat_same_loc", "same_cat_same_prob", "other_cat"])
                if mode == "same_cat_same_loc":
                    cand = [x for x in range(len(P[c])) if x != pi and P[c][x][0] != P[c][pi][0]]
                    pj, lj = r.choice(cand), li
                    c2 = c
                elif mode == "same_cat_same_prob":
                    cand = [x for x in pool[c] if x[0] == pi and x[1] != li]
                    if not cand:
                        continue
                    pj, lj = r.choice(cand)
                    c2 = c
                else:
                    c2 = r.choice([x for x in cats if x != c])
                    pj, lj = r.choice(pool[c2])
                b = render(c2, pj, lj, r)
                kind = mode
            if a == b or (a, b) in seen:
                continue
            seen.add((a, b))
            pairs.append({"a": a, "b": b, "dup": dup, "kind": kind, "split": part})
    r.shuffle(pairs)
    (OUT / "pairs.jsonl").write_text("\n".join(json.dumps(x, ensure_ascii=False) for x in pairs) + "\n", encoding="utf-8")
    print({k: len(v) for k, v in rows.items()}, "pairs", len(pairs))


if __name__ == "__main__":
    main()
