"""Build data.js for the redesigned dashboard.

Reads Allmusic_12m_txn.csv, computes all derived series, writes a single
`window.__DATA__ = {...}` payload to data.js. PII in the top-customers
table is always redacted.
"""
import json
import math
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).parent
CSV = ROOT / "Allmusic_12m_txn.csv"
OUT = ROOT / "data.js"


def fnum(x, default=0):
    if x is None or (isinstance(x, float) and math.isnan(x)):
        return default
    return float(x)


def mask_email(e):
    if not isinstance(e, str) or "@" not in e:
        return "—"
    local, _, dom = e.partition("@")
    return f"{local[0]}***@{dom}"


def mask_name(n):
    if not isinstance(n, str) or not n.strip():
        return "—"
    parts = n.strip().split()
    initial = parts[-1][0] + "." if len(parts) > 1 else ""
    return f"{parts[0][0]}*** {initial}".strip()


# ---------- Load ----------
df = pd.read_csv(CSV)
df["dt"] = pd.to_datetime(df["Created date (UTC)"], utc=True)
df["date"] = df["dt"].dt.date
df["month"] = df["dt"].dt.to_period("M").dt.to_timestamp()
df["week"] = df["dt"].dt.to_period("W").dt.start_time
df["dow"] = df["dt"].dt.day_name()
df["hour"] = df["dt"].dt.hour
df["amount"] = df["Amount"].astype(float)
df["refunded"] = df["Amount Refunded"].astype(float)
df["fee"] = df["Fee"].fillna(0).astype(float)
df["site"] = df["site (metadata)"].fillna("Unknown")
df["userid"] = df["userid (metadata)"].fillna("__missing__")
df["status"] = df["Status"]
df["is_paid"] = df["status"].isin(["Paid", "Refunded"])
paid = df[df["is_paid"]].copy()

# ---------- KPIs ----------
gross = float(paid["amount"].sum())
refund_total = float(paid["refunded"].sum())
net_rev = gross - refund_total
fees_total = float(paid["fee"].sum())
take_home = net_rev - fees_total
total_txn = int(len(df))
paid_txn = int((df["status"] == "Paid").sum())
failed_txn = int((df["status"] == "Failed").sum())
refunded_txn = int((df["status"] == "Refunded").sum())
unique_users = int(df["userid"].nunique())
unique_paying = int(paid["userid"].nunique())
arpu = net_rev / unique_paying if unique_paying else 0
avg_txn = float(paid["amount"].mean())
success_rate = (paid_txn + refunded_txn) / total_txn * 100 if total_txn else 0

# Repeat / new
first_txn = paid.groupby("userid")["dt"].min().rename("first_dt")
paid = paid.join(first_txn, on="userid")
paid["is_new"] = paid["dt"] == paid["first_dt"]
paid["cohort_month"] = paid["first_dt"].dt.to_period("M").dt.to_timestamp()
new_pmts = int(paid["is_new"].sum())
recurring_pmts = int((~paid["is_new"]).sum())
new_volume = float(paid.loc[paid["is_new"], "amount"].sum())
recurring_volume = float(paid.loc[~paid["is_new"], "amount"].sum())
user_txn_count = paid.groupby("userid").size()
repeat_users = int((user_txn_count > 1).sum())
repeat_rate = repeat_users / unique_paying * 100 if unique_paying else 0
months_span = max(1, paid["month"].nunique())
new_per_month = unique_paying / months_span

# ---------- Series ----------
# Monthly revenue by site
ms = paid.groupby(["month", "site"])["amount"].sum().unstack(fill_value=0).sort_index()
months = [d.strftime("%Y-%m") for d in ms.index]
sites_in_order = ["AllMusic", "SideReel", "AllMovie"]
sites_in_order = [s for s in sites_in_order if s in ms.columns] + [c for c in ms.columns if c not in sites_in_order]
monthly_revenue_by_site = {
    "months": months,
    "series": [{"name": s, "values": [round(float(v), 2) for v in ms[s].tolist()]} for s in sites_in_order],
}

# Site breakdown
site_stats = paid.groupby("site").agg(
    txns=("id", "count"), revenue=("amount", "sum"), users=("userid", "nunique")
).reset_index().sort_values("revenue", ascending=False)
site_breakdown = [
    {"site": r.site, "txns": int(r.txns), "revenue": round(float(r.revenue), 2), "users": int(r.users)}
    for r in site_stats.itertuples()
]

# Cumulative paying users
first_only = paid.sort_values("dt").drop_duplicates("userid", keep="first")
by_day = first_only.groupby(first_only["dt"].dt.date).size().sort_index().cumsum()
cumulative_users = {"dates": [d.isoformat() for d in by_day.index], "values": [int(v) for v in by_day.values]}

# New vs recurring monthly
nr = paid.groupby(["month", "is_new"]).size().unstack(fill_value=0)
new_vs_recurring = {
    "months": [d.strftime("%Y-%m") for d in nr.index],
    "new": [int(v) for v in nr.get(True, pd.Series(0, index=nr.index)).tolist()],
    "recurring": [int(v) for v in nr.get(False, pd.Series(0, index=nr.index)).tolist()],
}

# Transactions per user distribution (cap at 13+)
counts = user_txn_count.value_counts().sort_index()
dist = []
over = 0
for k, v in counts.items():
    if k <= 12:
        dist.append({"label": str(int(k)), "count": int(v)})
    else:
        over += int(v)
if over:
    dist.append({"label": "13+", "count": over})
txn_per_user_dist = dist

# Cohort retention
paid["months_since"] = (
    (paid["dt"].dt.year - paid["cohort_month"].dt.year) * 12
    + (paid["dt"].dt.month - paid["cohort_month"].dt.month)
)
cohort = paid.groupby(["cohort_month", "months_since"])["userid"].nunique().unstack(fill_value=0)
cohort_size = cohort.iloc[:, 0].replace(0, 1)
cohort_pct = cohort.divide(cohort_size, axis=0) * 100
cohort_retention = {
    "cohorts": [d.strftime("%b %Y") for d in cohort_pct.index],
    "cohort_sizes": [int(v) for v in cohort.iloc[:, 0].tolist()],
    "months_since": [int(c) for c in cohort_pct.columns],
    "matrix": [[round(float(v), 1) for v in row] for row in cohort_pct.values],
}

# LTV buckets
ltv = paid.groupby("userid")["amount"].sum()
bins = [0, 16, 32, 50, 100, 200, 500, 1000, max(1001, ltv.max() + 1)]
labels = ["≤$16", "$17–32", "$33–50", "$51–100", "$101–200", "$201–500", "$501–1000", "$1000+"]
ltv_bin = pd.cut(ltv, bins=bins, labels=labels, include_lowest=True).value_counts().reindex(labels, fill_value=0)
ltv_buckets = [{"label": k, "count": int(v)} for k, v in ltv_bin.items()]

# Top customers (PII redacted)
top = paid.groupby("userid").agg(
    name=("name (metadata)", "first"),
    email=("email (metadata)", "first"),
    site=("site", lambda s: ", ".join(sorted(set(s)))),
    txns=("id", "count"),
    spend=("amount", "sum"),
    last_seen=("dt", "max"),
).sort_values("spend", ascending=False).head(10).reset_index(drop=True)
top_customers = [
    {
        "rank": i + 1,
        "name": mask_name(r.name),
        "email": mask_email(r.email),
        "site": r.site,
        "txns": int(r.txns),
        "spend": round(float(r.spend), 2),
        "last_seen": r.last_seen.strftime("%Y-%m-%d"),
    }
    for i, r in enumerate(top.itertuples())
]

# Weekly success rate
weekly_status = df.groupby(["week", "status"]).size().unstack(fill_value=0)
total_w = weekly_status.sum(axis=1)
sr_series = (weekly_status.get("Paid", 0) + weekly_status.get("Refunded", 0)) / total_w * 100
weekly_success_rate = {
    "weeks": [d.strftime("%Y-%m-%d") for d in sr_series.index],
    "values": [round(float(v), 2) for v in sr_series.values],
}

# Decline reasons
decline = df[df["status"] == "Failed"]["Decline Reason"].fillna("unknown").value_counts().head(10)
decline_reasons = [{"reason": k, "count": int(v)} for k, v in decline.items()]

# Refund timing
ref = df[df["status"] == "Refunded"].copy()
ref["refund_dt"] = pd.to_datetime(ref["Refunded date (UTC)"], utc=True, errors="coerce")
ref["days_to_refund"] = (ref["refund_dt"] - ref["dt"]).dt.total_seconds() / 86400
days = ref["days_to_refund"].dropna().tolist()
# Bin into histogram
if days:
    edges = [0, 1, 3, 7, 14, 30, 60, 90, 180, max(181, max(days) + 1)]
    labels = ["<1d", "1–3d", "3–7d", "1–2w", "2–4w", "1–2m", "2–3m", "3–6m", "6m+"]
    cuts = pd.cut(days, bins=edges, labels=labels, include_lowest=True)
    hist = cuts.value_counts().reindex(labels, fill_value=0)
    refund_timing = [{"label": k, "count": int(v)} for k, v in hist.items()]
else:
    refund_timing = []

# Day x hour heatmap
dow_order = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
dow_long = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
heat = paid.pivot_table(index="dow", columns="hour", values="id", aggfunc="count", fill_value=0)
heat = heat.reindex(dow_long).reindex(columns=range(24), fill_value=0)
day_hour_heatmap = {
    "days": dow_order,
    "hours": list(range(24)),
    "values": [
        [int(d), int(h), int(heat.iloc[d, h])]
        for d in range(7)
        for h in range(24)
    ],
    "max": int(heat.values.max()),
}

# Amount tiers
tiers = paid.groupby("amount").agg(count=("id", "count"), volume=("amount", "sum"), fee=("fee", "sum")).reset_index().sort_values("amount")
amount_tiers = [
    {
        "amount": int(r.amount),
        "label": f"${int(r.amount)}",
        "count": int(r.count),
        "volume": round(float(r.volume), 2),
        "fee_pct": round(float(r.fee) / float(r.volume) * 100, 2) if r.volume else 0,
    }
    for r in tiers.itertuples()
]

# Tier mix over time (% normalized)
mix = paid.groupby(["month", "amount"]).size().unstack(fill_value=0).sort_index()
mix_pct = mix.divide(mix.sum(axis=1), axis=0) * 100
tier_mix = {
    "months": [d.strftime("%Y-%m") for d in mix_pct.index],
    "series": [{"label": f"${int(c)}", "values": [round(float(v), 2) for v in mix_pct[c].tolist()]}
               for c in sorted(mix_pct.columns)],
}

# Waterfall
waterfall = {
    "gross": round(gross, 2),
    "refunds": round(refund_total, 2),
    "fees": round(fees_total, 2),
    "net_revenue": round(net_rev, 2),
    "take_home": round(take_home, 2),
}

# ---------- Bundle ----------
payload = {
    "meta": {
        "date_min": df["dt"].min().strftime("%Y-%m-%d"),
        "date_max": df["dt"].max().strftime("%Y-%m-%d"),
        "date_label": f"{df['dt'].min().strftime('%b %Y')} – {df['dt'].max().strftime('%b %Y')}",
        "currency": "USD",
        "generated_at": pd.Timestamp.utcnow().strftime("%Y-%m-%d %H:%M UTC"),
    },
    "kpis": {
        "gross": round(gross, 2),
        "net_revenue": round(net_rev, 2),
        "fees": round(fees_total, 2),
        "fees_pct": round(fees_total / gross * 100, 2) if gross else 0,
        "refunds": round(refund_total, 2),
        "take_home": round(take_home, 2),
        "total_transactions": total_txn,
        "paid_transactions": paid_txn,
        "failed_transactions": failed_txn,
        "refunded_transactions": refunded_txn,
        "success_rate": round(success_rate, 2),
        "paying_users": unique_paying,
        "total_users": unique_users,
        "arpu": round(arpu, 2),
        "avg_transaction": round(avg_txn, 2),
        "repeat_users": repeat_users,
        "repeat_rate": round(repeat_rate, 2),
        "new_payments": new_pmts,
        "recurring_payments": recurring_pmts,
        "new_payments_volume": round(new_volume, 2),
        "recurring_payments_volume": round(recurring_volume, 2),
        "new_payers_per_month": round(new_per_month, 1),
    },
    "monthly_revenue_by_site": monthly_revenue_by_site,
    "site_breakdown": site_breakdown,
    "cumulative_users": cumulative_users,
    "new_vs_recurring": new_vs_recurring,
    "txn_per_user_dist": txn_per_user_dist,
    "cohort_retention": cohort_retention,
    "ltv_buckets": ltv_buckets,
    "top_customers": top_customers,
    "weekly_success_rate": weekly_success_rate,
    "decline_reasons": decline_reasons,
    "refund_timing": refund_timing,
    "day_hour_heatmap": day_hour_heatmap,
    "amount_tiers": amount_tiers,
    "tier_mix": tier_mix,
    "waterfall": waterfall,
}

js = "window.__DATA__ = " + json.dumps(payload, ensure_ascii=False, indent=2) + ";\n"
OUT.write_text(js, encoding="utf-8")
print(f"Wrote {OUT} ({OUT.stat().st_size / 1024:.1f} KB)")
