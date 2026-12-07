"""Fact-check the dashboard's data files against the raw sources.

Recomputes every number the dashboard shows, independently of build_data.py,
from data/Online Retail.xlsx and the model output CSVs, and compares it with
frontend/data/*.json. Also checks each customer's segment against the rules.

Run from the repo root:
    python frontend/scripts/validate_data.py
Prints a report and exits 1 if any check fails.
"""

from __future__ import annotations

import json
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "data" / "Online Retail.xlsx"
SCORES = ROOT / "data" / "model_outputs" / "repeat_purchase_scores.csv"
CAT_SCORES = ROOT / "data" / "category_data" / "customer_per_category_scores.csv"
STOCK = ROOT / "data" / "category_data" / "stockcode_to_category.csv"
OUT = ROOT / "frontend" / "data"

SLUG = {
    "High-probability active": "loyal-regulars",
    "Promising reactivation": "occasional-regulars",
    "Nurture": "new-and-undecided",
    "At-risk / lapsed": "at-risk-lapsed",
}

results: dict[str, list] = defaultdict(list)  # section -> [(ok, name, detail)]


def check(section: str, name: str, ok: bool, detail: str = "") -> None:
    results[section].append((bool(ok), name, detail))


def close(a: float, b: float, tol: float) -> bool:
    return abs(float(a) - float(b)) <= tol


def load(name: str):
    return json.loads((OUT / name).read_text(encoding="utf-8"))


# ------------------------------------------------------------------ sources
print("Reading raw data…")
raw = pd.read_excel(RAW)
tx = raw.drop_duplicates().dropna(subset=["CustomerID"])
tx = tx[~tx["InvoiceNo"].astype(str).str.startswith("C")]
tx = tx[(tx["Quantity"] > 0) & (tx["UnitPrice"] > 0)].copy()
tx["CustomerID"] = tx["CustomerID"].astype(int)
tx["TotalPrice"] = tx["Quantity"] * tx["UnitPrice"]
stock = pd.read_csv(STOCK, dtype={"StockCode": str})
cat_of = dict(zip(stock["StockCode"].astype(str).str.strip().str.upper(), stock["Category"]))
tx["category"] = tx["StockCode"].astype(str).str.strip().str.upper().map(cat_of)
end = tx["InvoiceDate"].max()
scored_as_of = end.normalize() + pd.Timedelta(days=1)

scores = pd.read_csv(SCORES)
scores["segment"] = scores["marketing_segment"].map(SLUG)
cat = pd.read_csv(CAT_SCORES, encoding="latin-1")
cat.columns = ["CustomerID", "category", "p", "expected_spend"]

overview, segments, customers = load("overview.json"), load("segments.json"), load("customers.json")
details, categories, revenue = load("customer_details.json"), load("categories.json"), load("revenue.json")
cust = {c["id"]: c for c in customers}

# ------------------------------------------------------------------ 1. raw data vs model features
# The model's per-customer numbers (notebook 5) should match the transactions.
by_cust = tx.groupby("CustomerID").agg(
    spend=("TotalPrice", "sum"), orders=("InvoiceNo", "nunique"), last=("InvoiceDate", "max"), first=("InvoiceDate", "min")
)
by_cust["recency"] = (scored_as_of - by_cust["last"].dt.normalize()).dt.days
s = scores.set_index("CustomerID").join(by_cust, how="left")
check("1. Model inputs vs raw transactions", "every scored customer has transactions", s["spend"].notna().all(),
      f"{int(s['spend'].isna().sum())} without")
check("1. Model inputs vs raw transactions", "every transacting customer is scored", set(by_cust.index) == set(scores["CustomerID"]),
      f"{len(set(by_cust.index) ^ set(scores['CustomerID']))} differ")
for col, raw_col, tol in [("total_spend", "spend", 0.01), ("invoice_count", "orders", 0), ("recency_days", "recency", 1)]:
    bad = (s[col] - s[raw_col]).abs() > tol
    check("1. Model inputs vs raw transactions", f"{col} matches raw", not bad.any(),
          f"{int(bad.sum())} of {len(s)} differ" + (f", e.g. {bad[bad].index[:3].tolist()}" if bad.any() else ""))

# ------------------------------------------------------------------ 2. segment rules
p, r = scores["repeat_purchase_probability"], scores["recency_days"]
rule = np.where((p >= 0.7) & (r <= 45), "loyal-regulars",
       np.where(p >= 0.5, "occasional-regulars", np.where(r > 180, "at-risk-lapsed", "new-and-undecided")))
wrong = scores["segment"] != rule
check("2. Segment rules", "every customer's segment follows the rules", not wrong.any(),
      f"{int(wrong.sum())} customers break them" + (f", e.g. {scores.loc[wrong, 'CustomerID'].head(3).tolist()}" if wrong.any() else ""))
check("2. Segment rules", "probabilities are between 0 and 1", p.between(0, 1).all())

# ------------------------------------------------------------------ 3. overview
check("3. Overview", "data range", overview["data_range"] == {"start": str(tx["InvoiceDate"].min().date()), "end": str(end.date())},
      str(overview["data_range"]))
check("3. Overview", "total customers", overview["total_customers"] == len(scores), f"{overview['total_customers']} vs {len(scores)}")
check("3. Overview", "likely to buy again (share with 50%+)", close(overview["likely_to_repeat_pct"], (p >= 0.5).mean(), 1e-4),
      f"{overview['likely_to_repeat_pct']} vs {(p >= 0.5).mean():.4f}")
risk = scores.loc[scores["segment"] == "at-risk-lapsed", "total_spend"].sum()
check("3. Overview", "revenue at risk = past spend of At-risk / lapsed", close(overview["revenue_at_risk"], risk, 0.05),
      f"£{overview['revenue_at_risk']:,.2f} vs £{risk:,.2f}")
check("3. Overview", "category opportunity = sum of expected spend", close(overview["expected_category_spend"], cat["expected_spend"].sum(), 1),
      f"£{overview['expected_category_spend']:,.0f} vs £{cat['expected_spend'].sum():,.0f}")

# ------------------------------------------------------------------ 4. segments
total_spend = scores["total_spend"].sum()
cat_seg = cat.merge(scores[["CustomerID", "segment"]], on="CustomerID")
for seg in segments:
    g = scores[scores["segment"] == seg["slug"]]
    name = seg["slug"]
    check("4. Segments", f"{name}: customers", seg["customers"] == len(g), f"{seg['customers']} vs {len(g)}")
    check("4. Segments", f"{name}: revenue", close(seg["revenue"], g["total_spend"].sum(), 0.05),
          f"£{seg['revenue']:,.2f} vs £{g['total_spend'].sum():,.2f}")
    check("4. Segments", f"{name}: shares", close(seg["customer_share"], len(g) / len(scores), 1e-4)
          and close(seg["revenue_share"], g["total_spend"].sum() / total_spend, 1e-4))
    check("4. Segments", f"{name}: average chance", close(seg["avg_probability"], g["repeat_purchase_probability"].mean(), 1e-4),
          f"{seg['avg_probability']} vs {g['repeat_purchase_probability'].mean():.4f}")
    med = {"recency_days": g["recency_days"].median(), "invoice_count": g["invoice_count"].median(),
           "total_spend": g["total_spend"].median(), "avg_order_value": g["avg_order_value"].median()}
    check("4. Segments", f"{name}: typical customer (medians)", all(close(seg["medians"][k], v, 0.01) for k, v in med.items()),
          f"{seg['medians']} vs { {k: round(v, 2) for k, v in med.items()} }")
    gc = cat_seg[cat_seg["segment"] == seg["slug"]].groupby("category")["expected_spend"].sum().sort_values(ascending=False)
    top = [c["category"] for c in seg["top_categories"]]
    check("4. Segments", f"{name}: top categories by expected spend", top == gc.head(len(top)).index.tolist(),
          f"{top[:3]} vs {gc.head(3).index.tolist()}")
all_med = {"recency_days": scores["recency_days"].median(), "invoice_count": scores["invoice_count"].median(),
           "total_spend": scores["total_spend"].median(), "avg_order_value": scores["avg_order_value"].median()}
check("4. Segments", "all-customer medians", all(close(segments[0]["all_customers_medians"][k], v, 0.01) for k, v in all_med.items()))

# ------------------------------------------------------------------ 5. customers
sc = scores.set_index("CustomerID")
country = tx.groupby(["CustomerID", "Country"]).size().reset_index(name="n").sort_values(
    ["CustomerID", "n", "Country"], ascending=[True, False, True]).drop_duplicates("CustomerID").set_index("CustomerID")["Country"]
top_cat = cat.sort_values(["CustomerID", "expected_spend", "category"], ascending=[True, False, True]).drop_duplicates("CustomerID").set_index("CustomerID")["category"]
mism = defaultdict(int)
for cid, row in sc.iterrows():
    c = cust.get(int(cid))
    if c is None:
        mism["missing"] += 1
        continue
    if c["segment"] != row["segment"]: mism["segment"] += 1
    if not close(c["probability"], row["repeat_purchase_probability"], 1e-4): mism["probability"] += 1
    if c["invoice_count"] != row["invoice_count"]: mism["orders"] += 1
    if not close(c["total_spend"], row["total_spend"], 0.01): mism["spend"] += 1
    if not close(c["avg_order_value"], row["avg_order_value"], 0.01): mism["avg order"] += 1
    if c["recency_days"] != int(row["recency_days"]): mism["recency"] += 1
    if c["country"] != country.get(cid): mism["country"] += 1
    if c["top_category"] != top_cat.get(cid): mism["top category"] += 1
check("5. Customers", "one row per scored customer", len(customers) == len(scores) and not mism["missing"])
for field in ["segment", "probability", "orders", "spend", "avg order", "recency", "country", "top category"]:
    check("5. Customers", f"{field} matches source", mism[field] == 0, f"{mism[field]} differ")

# Profiles: monthly spend vs raw, and their top-5 categories vs the category model.
tx["month"] = tx["InvoiceDate"].dt.to_period("M").astype(str)
monthly = tx.groupby(["CustomerID", "month"])["TotalPrice"].sum()
mapped = tx.dropna(subset=["category"])  # drop unmapped rows together, so pairs stay aligned
bought = set(zip(mapped["CustomerID"], mapped["category"]))
cat_by = {cid: g.sort_values(["expected_spend", "category"], ascending=[False, True]).head(5) for cid, g in cat.groupby("CustomerID")}
bad_month = bad_top = bad_already = 0
for sid, d in details.items():
    cid = int(sid)
    for m in d["monthly_spend"]:
        if not close(m["spend"], monthly.get((cid, m["month"]), 0.0), 0.01):
            bad_month += 1
            break
    tops = d["top_categories"] or []
    g = cat_by.get(cid)
    want = [] if g is None else g["category"].tolist()
    if [t["category"] for t in tops] != want: bad_top += 1
    for t in tops:
        if t["already_buys"] != ((cid, t["category"]) in bought):
            bad_already += 1
            break
check("5. Customers", "profile monthly spend matches raw transactions", bad_month == 0, f"{bad_month} customers differ")
check("5. Customers", "profile 'likely next' categories match the category model", bad_top == 0, f"{bad_top} differ")
check("5. Customers", "'Already buys' / 'New' matches purchase history", bad_already == 0, f"{bad_already} differ")

# ------------------------------------------------------------------ 6. categories
real = tx[tx["category"].notna() & (tx["category"] != "DROP")]
hist = real.groupby("category").agg(buyers=("CustomerID", "nunique"), revenue=("TotalPrice", "sum"))
recent = real[real["InvoiceDate"] >= end.normalize() - pd.Timedelta(days=89)]
hist["last90"] = recent.groupby("category")["TotalPrice"].sum()
pred = cat.groupby("category").agg(likely=("p", lambda x: int((x >= 0.5).sum())), expected=("expected_spend", "sum"))
check("6. Categories", "27 categories, none called DROP", len(categories) == 27 and all(c["name"] != "DROP" for c in categories))
for c in categories:
    n = c["name"]
    ok = (c["buyers"] == hist.at[n, "buyers"] and close(c["revenue"], hist.at[n, "revenue"], 0.05)
          and c["likely_buyers"] == pred.at[n, "likely"] and close(c["expected_spend"], pred.at[n, "expected"], 0.05)
          and close(c["revenue_last_90"], hist.at[n, "last90"], 0.05))
    check("6. Categories", f"{n}", ok,
          f"buyers {c['buyers']}/{hist.at[n, 'buyers']}, revenue {c['revenue']:,.0f}/{hist.at[n, 'revenue']:,.0f}, "
          f"likely {c['likely_buyers']}/{pred.at[n, 'likely']}, expected {c['expected_spend']:,.0f}/{pred.at[n, 'expected']:,.0f}")
    lists = json.loads((OUT / "category" / f"{c['slug']}.json").read_text(encoding="utf-8"))
    cc = cat[cat["category"] == n]
    has = cc["CustomerID"].map(lambda i: (i, n) in bought)
    check("6. Categories", f"{n}: target list totals", lists["existing_total"] == int(has.sum())
          and lists["likely_new_total"] == int(((~has) & (cc["p"] >= 0.3)).sum()),
          f"existing {lists['existing_total']}/{int(has.sum())}, new {lists['likely_new_total']}/{int(((~has) & (cc['p'] >= 0.3)).sum())}")

# ------------------------------------------------------------------ 7. revenue chart + projection
daily = tx.groupby(tx["InvoiceDate"].dt.normalize())["TotalPrice"].sum()
dash_daily = {d["date"]: d["revenue"] for d in revenue["daily"]}
bad_days = sum(1 for d, v in daily.items() if not close(dash_daily.get(str(d.date()), 0), v, 0.01))
check("7. Revenue", "daily revenue matches raw transactions", bad_days == 0, f"{bad_days} days differ")
check("7. Revenue", "chart total = all clean revenue", close(sum(dash_daily.values()), tx["TotalPrice"].sum(), 1),
      f"£{sum(dash_daily.values()):,.0f} vs £{tx['TotalPrice'].sum():,.0f}")
orders90 = (scores["invoice_count"] / scores["customer_age_days"].clip(lower=90) * 90).clip(lower=1)
est = (scores["repeat_purchase_probability"] * orders90 * scores["avg_order_value"]).sum()
low = (scores["repeat_purchase_probability"] * scores["avg_order_value"]).sum()
check("7. Revenue", "projection total (chance × usual orders × average order)", close(revenue["projection"]["total"], est, 1),
      f"£{revenue['projection']['total']:,.0f} vs £{est:,.0f}")
check("7. Revenue", "projection floor (chance × one average order)", close(revenue["projection"]["low"], low, 1))
check("7. Revenue", "projection daily values add up to its total",
      close(sum(d["revenue"] for d in revenue["projection"]["daily"]), revenue["projection"]["total"], 5))

# ------------------------------------------------------------------ report
fails = 0
for section, rows in results.items():
    bad = [r for r in rows if not r[0]]
    fails += len(bad)
    print(f"\n{section}: {len(rows) - len(bad)}/{len(rows)} pass")
    for ok, name, detail in rows:
        if not ok:
            print(f"  FAIL  {name}  ({detail})")
total = sum(len(r) for r in results.values())
print(f"\n{total - fails}/{total} checks pass")
sys.exit(1 if fails else 0)
