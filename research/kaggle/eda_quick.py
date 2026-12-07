"""Khảo sát nhanh dữ liệu thô Apartment Rent Data (UCI 555 / Kaggle shashanks1202).

Chạy từ thư mục gốc repo:
    python research/kaggle/eda_quick.py > research/kaggle/eda-quick-0712.out.txt

Mục đích: kiểm chứng các khẳng định trong notebooks-review-0712.md và
notebook-analysis-monthly-rental-prediction.md bằng dữ liệu thô, không bằng trí nhớ.
"""
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
F10K = HERE / "apartments_for_rent_classified_10K" / "apartments_for_rent_classified_10K.csv"
F100K = HERE / "apartments_for_rent_classified_100K" / "apartments_for_rent_classified_100K.csv"


def load(path: Path) -> pd.DataFrame:
    # Dữ liệu dùng chuỗi "null" cho giá trị thiếu; vài dòng 100K hỏng định dạng.
    return pd.read_csv(
        path, sep=";", encoding="cp1252", na_values=["null"], low_memory=False,
        on_bad_lines="skip",
    )


def section(title: str) -> None:
    print(f"\n## {title}")


def profile(df: pd.DataFrame, name: str) -> None:
    section(f"{name}: kích thước, kiểu, % thiếu")
    print(f"rows={len(df):,} cols={df.shape[1]}")
    miss = (df.isna().mean() * 100).round(2)
    out = pd.DataFrame({"dtype": df.dtypes.astype(str), "missing_%": miss, "nunique": df.nunique()})
    print(out.to_string())
    print(f"dòng trùng id: {df['id'].duplicated().sum():,}; dòng trùng hoàn toàn: {df.duplicated().sum():,}")
    print(f"dropna toàn bảng còn: {len(df.dropna()):,} dòng ({len(df.dropna()) / len(df):.1%})")


def distributions(df: pd.DataFrame, name: str) -> None:
    section(f"{name}: phân bố cột chính")
    for c in ["category", "currency", "fee", "has_photo", "pets_allowed", "price_type", "source"]:
        print(f"\n{c}:\n{df[c].value_counts(dropna=False).head(8).to_string()}")
    num = df[["price", "square_feet", "bedrooms", "bathrooms", "latitude", "longitude"]]
    print("\nmô tả số:\n" + num.describe(percentiles=[0.01, 0.25, 0.5, 0.75, 0.99]).round(2).to_string())
    t = pd.to_datetime(df["time"], unit="s")
    print(f"\ntime: {t.min()} → {t.max()}")
    print("số tin theo tháng:\n" + t.dt.to_period("M").value_counts().sort_index().to_string())
    print("\ntop 10 state:\n" + df["state"].value_counts().head(10).to_string())
    print("\ntop 10 cityname:\n" + df["cityname"].value_counts().head(10).to_string())
    print(f"\nsố state khác nhau: {df['state'].nunique()}, số city: {df['cityname'].nunique()}")


def amenities(df: pd.DataFrame, name: str) -> pd.DataFrame:
    section(f"{name}: amenities")
    s = df["amenities"].dropna().str.split(",")
    print(f"tin có amenities: {len(s):,} / {len(df):,} ({len(s) / len(df):.1%})")
    ex = s.explode().str.strip()
    vc = ex.value_counts()
    print(f"số tiện ích khác nhau: {vc.size}")
    print("tần suất (số tin, % trên tin có amenities):")
    print(pd.DataFrame({"n": vc, "%": (vc / len(s) * 100).round(1)}).to_string())
    return vc


def amenity_price(df: pd.DataFrame, vc: pd.Series, name: str) -> None:
    section(f"{name}: giá TB khi có / không có từng tiện ích (chỉ price_type=Monthly)")
    m = df[df["price_type"] == "Monthly"].copy()
    rows = []
    for a in vc.index:
        has = m["amenities"].fillna("").str.split(",").apply(lambda xs: a in [x.strip() for x in xs])
        rows.append((a, int(has.sum()), m.loc[has, "price"].mean(), m.loc[~has, "price"].mean(),
                     m.loc[has, "price"].median()))
    out = pd.DataFrame(rows, columns=["amenity", "n", "mean_has", "mean_not", "median_has"])
    out["chenh_lech_mean"] = out["mean_has"] - out["mean_not"]
    print(out.sort_values("mean_has", ascending=False).round(0).to_string(index=False))


def iqr_and_norms(df: pd.DataFrame, name: str) -> None:
    section(f"{name}: ngoại lai IQR và chuẩn hóa theo diện tích")
    p = df["price"].dropna()
    q1, q3 = p.quantile([0.25, 0.75])
    iqr = q3 - q1
    lo, hi = q1 - 1.5 * iqr, q3 + 1.5 * iqr
    out_mask = (p < lo) | (p > hi)
    print(f"price Q1={q1:.0f} Q3={q3:.0f} IQR={iqr:.0f} → [{lo:.0f}, {hi:.0f}]; ngoại lai={out_mask.sum():,} ({out_mask.mean():.1%})")
    sq = df["square_feet"].dropna()
    s1, s3 = sq.quantile([0.25, 0.75])
    si = s3 - s1
    sq_out = ((sq < s1 - 1.5 * si) | (sq > s3 + 1.5 * si)).sum()
    both = df[["price", "square_feet"]].dropna()
    pm = (both.price < lo) | (both.price > hi)
    sm = (both.square_feet < s1 - 1.5 * si) | (both.square_feet > s3 + 1.5 * si)
    print(f"square_feet ngoại lai={sq_out:,}; ngoại lai price HOẶC square_feet={(pm | sm).sum():,}")
    m = df[(df["price_type"] == "Monthly") & (df["square_feet"] > 0)]
    ppsf = m["price"] / m["square_feet"]
    print(f"USD/sqft trung vị={ppsf.median():.2f}; p1={ppsf.quantile(.01):.2f}; p99={ppsf.quantile(.99):.2f}")
    print("USD/sqft trung vị theo top 8 state (số tin nhiều nhất):")
    top = m["state"].value_counts().head(8).index
    print(m[m.state.isin(top)].assign(ppsf=ppsf).groupby("state")["ppsf"].median().round(2).sort_values().to_string())
    print(f"\nsquare_feet < 200: {(df.square_feet < 200).sum():,}; bedrooms=0: {(df.bedrooms == 0).sum():,}; price < 200: {(df.price < 200).sum():,}")
    print(f"tương quan price~square_feet (Pearson): {both.corr().iloc[0, 1]:.3f}")
    print("price trung vị theo bedrooms:\n" + df.groupby("bedrooms")["price"].agg(["count", "median"]).round(0).to_string())


def leakage_checks(df: pd.DataFrame, name: str) -> None:
    section(f"{name}: kiểm tra rò rỉ")
    pdisp = pd.to_numeric(df["price_display"].astype(str).str.replace(r"[^0-9.]", "", regex=True), errors="coerce")
    same = (pdisp == df["price"]).mean()
    print(f"price_display == price (sau bỏ ký tự): {same:.1%} số dòng")


def overlap(d10: pd.DataFrame, d100: pd.DataFrame) -> None:
    section("Trùng giữa bộ 10K và 100K")
    inter = set(d10["id"]) & set(d100["id"])
    print(f"id 10K có trong 100K: {len(inter):,} / {len(d10):,} ({len(inter) / len(d10):.1%})")


def main() -> None:
    pd.set_option("display.width", 200)
    d10 = load(F10K)
    d100 = load(F100K)
    print("# Kết quả eda_quick.py")
    for df, name in [(d10, "10K"), (d100, "100K")]:
        profile(df, name)
    distributions(d100, "100K")
    vc = amenities(d100, "100K")
    amenity_price(d100, vc, "100K")
    iqr_and_norms(d100, "100K")
    leakage_checks(d100, "100K")
    overlap(d10, d100)


if __name__ == "__main__":
    np.random.seed(0)
    main()
