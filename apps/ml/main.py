import hmac
import logging
import os
import re

from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List
import pandas as pd
import numpy as np
from sklearn.ensemble import IsolationForest
from sklearn.preprocessing import StandardScaler
import warnings
warnings.filterwarnings("ignore")

app = FastAPI(title="PersFin ML Service", version="1.0.0")

# ── Shared-secret auth ──────────────────────────────────────────────────────────
# On Render this service has a public URL, so without a check anyone on the
# internet could POST payloads at it and burn compute. The Node API (the only
# legitimate caller) sends the same secret in an X-ML-Key header. When
# ML_API_KEY is unset — local development — the check is skipped.
ML_API_KEY = os.environ.get("ML_API_KEY", "")
if not ML_API_KEY:
    logging.getLogger("uvicorn.error").warning(
        "ML_API_KEY is not set - ML endpoints are unauthenticated (fine for local dev only)"
    )


def require_api_key(x_ml_key: str = Header(default="")) -> None:
    if not ML_API_KEY:
        return
    # compare_digest avoids leaking how many leading characters matched
    if not hmac.compare_digest(x_ml_key.encode(), ML_API_KEY.encode()):
        raise HTTPException(status_code=401, detail="Invalid or missing ML API key")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://localhost:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── Pydantic models ─────────────────────────────────────────────────────────────

class MonthlySpend(BaseModel):
    month: str      # "YYYY-MM"
    category: str
    amount: float

class Transaction(BaseModel):
    id: str
    amount: float
    category: str
    date: str       # "YYYY-MM-DD"
    description: str = ""

class ForecastReq(BaseModel):
    monthly_spending: List[MonthlySpend]
    forecast_months: int = 3

class AnomalyReq(BaseModel):
    transactions: List[Transaction]

class BudgetSuggestReq(BaseModel):
    monthly_spending: List[MonthlySpend]


# ── Helpers ─────────────────────────────────────────────────────────────────────

def _ets_forecast(series: pd.Series, n: int) -> tuple[pd.Series, pd.Series, pd.Series, bool]:
    """Holt-Winters exponential smoothing with moving-average fallback.

    Two things matter for multi-year forecasts to look realistic instead of
    a mechanical straight line: the trend is always damped (so it levels off
    toward a plateau rather than compounding linearly forever), and a yearly
    seasonal component is fit whenever there's enough history to do so
    reliably (>= 2 full 12-month cycles) so the forecast reproduces the
    month-to-month ups and downs a real spending category actually has.

    Also returns a 25th/75th percentile band around the point forecast,
    bootstrapped from the fitted model's own residuals via statsmodels'
    `.simulate()` — a real Monte Carlo spread grounded in this category's
    actual volatility, not a fabricated +/-X% guess.

    statsmodels returns a RangeIndex on the forecast when it cannot infer the
    series frequency (common with pandas 2.2+ DatetimeIndex without explicit freq).
    We always build the future DatetimeIndex ourselves so the caller can safely
    call .strftime() on every index value.
    """
    last_date = pd.Timestamp(series.index[-1])
    future_idx = pd.date_range(last_date + pd.DateOffset(months=1), periods=n, freq="MS")
    seasonal_periods = 12
    has_seasonal = len(series) >= 2 * seasonal_periods
    try:
        from statsmodels.tsa.holtwinters import ExponentialSmoothing
        trend = "add" if len(series) >= 4 else None
        damped = trend is not None
        model = ExponentialSmoothing(
            series,
            trend=trend,
            damped_trend=damped,
            seasonal="add" if has_seasonal else None,
            seasonal_periods=seasonal_periods if has_seasonal else None,
        ).fit(optimized=True)
        try:
            # The displayed "average" is the mean of this same simulation set
            # (not the model's separate analytic point forecast) so it's
            # mathematically guaranteed to fall inside its own p25-p75 band —
            # composite categories that sum several payment streams with
            # different lifetimes (e.g. a loan that gets paid off partway
            # through the window) can otherwise make the two diverge.
            sims = model.simulate(nsimulations=n, repetitions=300, error="add", random_errors="bootstrap")
            fc = pd.Series(sims.mean(axis=1).values, index=future_idx)
            p25 = pd.Series(sims.quantile(0.25, axis=1).values, index=future_idx)
            p75 = pd.Series(sims.quantile(0.75, axis=1).values, index=future_idx)
        except Exception:
            # Simulation is best-effort — fall back to the analytic point
            # forecast with a flat +/-10% band.
            fc = pd.Series(model.forecast(n).values, index=future_idx)
            p25, p75 = fc * 0.9, fc * 1.1

        return fc, p25, p75, has_seasonal
    except Exception:
        avg = float(series.mean())
        flat = pd.Series([avg] * n, index=future_idx)
        return flat, flat * 0.9, flat * 1.1, False


# ── Endpoints ───────────────────────────────────────────────────────────────────

@app.get("/health")
def health():
    return {"status": "ok", "service": "PersFin ML"}


@app.post("/forecast", dependencies=[Depends(require_api_key)])
def forecast_spending(req: ForecastReq):
    if not req.monthly_spending:
        raise HTTPException(400, "No spending data provided")

    # Clamp to a sane range — up to 5 years, well past the 2-3 year multi-year view.
    n = max(1, min(req.forecast_months, 60))

    df = pd.DataFrame([s.model_dump() for s in req.monthly_spending])
    df["month"] = pd.to_datetime(df["month"] + "-01")

    results = {}
    for cat, group in df.groupby("category"):
        g = group.sort_values("month").set_index("month")["amount"]
        if len(g) < 2:
            continue

        fc, p25, p75, seasonal_applied = _ets_forecast(g, n)
        fc = fc.clip(lower=0)
        # Clip and re-sort per point in case bootstrap noise ever inverts the pair.
        p25_vals = np.minimum(p25.clip(lower=0).values, p75.clip(lower=0).values)
        p75_vals = np.maximum(p25.clip(lower=0).values, p75.clip(lower=0).values)

        last_val = float(g.iloc[-1])
        fc_last = float(fc.iloc[-1])
        trend = "up" if fc_last > last_val * 1.03 else ("down" if fc_last < last_val * 0.97 else "stable")

        results[str(cat)] = {
            "historical": [
                {"month": m.strftime("%Y-%m"), "amount": round(float(a), 2)}
                for m, a in g.items()
            ],
            "forecast": [
                {"month": m.strftime("%Y-%m"), "amount": round(float(a), 2), "p25": round(float(lo), 2), "p75": round(float(hi), 2)}
                for m, a, lo, hi in zip(fc.index, fc.values, p25_vals, p75_vals)
            ],
            "trend": trend,
            "seasonal": seasonal_applied,
        }

    return {"forecasts": results, "months_forecast": n}


@app.post("/anomalies", dependencies=[Depends(require_api_key)])
def detect_anomalies(req: AnomalyReq):
    if len(req.transactions) < 5:
        return {
            "anomalies": [],
            "totalScanned": len(req.transactions),
            "anomalyCount": 0,
            "message": f"Need at least 5 transactions (have {len(req.transactions)})",
        }

    df = pd.DataFrame([t.model_dump() for t in req.transactions])
    df["date"] = pd.to_datetime(df["date"])
    df["day_of_week"] = df["date"].dt.dayofweek
    df["day_of_month"] = df["date"].dt.day
    df["amount"] = pd.to_numeric(df["amount"], errors="coerce").fillna(0)

    # Per-category z-score
    cat_stats = df.groupby("category")["amount"].agg(["mean", "std"]).reset_index()
    cat_stats.columns = ["category", "cat_mean", "cat_std"]
    df = df.merge(cat_stats, on="category", how="left")
    df["cat_std"] = df["cat_std"].fillna(1).replace(0, 1)
    df["z_score"] = (df["amount"] - df["cat_mean"]) / df["cat_std"]

    features = df[["amount", "day_of_week", "day_of_month", "z_score"]].fillna(0)
    X = StandardScaler().fit_transform(features)

    clf = IsolationForest(contamination=0.07, random_state=42, n_estimators=100)
    df["is_anomaly"] = clf.fit_predict(X)
    df["score"] = clf.score_samples(X)

    out = []
    for _, row in df[df["is_anomaly"] == -1].sort_values("score").iterrows():
        parts = []
        if abs(row["z_score"]) > 2:
            ratio = round(abs(row["amount"]) / max(row["cat_mean"], 0.01), 1)
            parts.append(f"{ratio}× typical spend in {row['category']}")
        if row["day_of_week"] >= 5:
            parts.append("weekend transaction")
        if not parts:
            parts.append("unusual spending pattern")
        out.append({
            "id": str(row["id"]),
            "amount": float(row["amount"]),
            "category": str(row["category"]),
            "date": row["date"].strftime("%Y-%m-%d"),
            "description": str(row.get("description", "")),
            "anomalyScore": round(min(99.0, abs(float(row["score"])) * 120), 1),
            "zScore": round(float(row["z_score"]), 2),
            "reason": "; ".join(parts),
        })

    return {"anomalies": out, "totalScanned": len(df), "anomalyCount": len(out)}


@app.post("/suggest-budgets", dependencies=[Depends(require_api_key)])
def suggest_budgets(req: BudgetSuggestReq):
    if not req.monthly_spending:
        raise HTTPException(400, "No spending data provided")

    df = pd.DataFrame([s.model_dump() for s in req.monthly_spending])
    suggestions = []

    for cat, group in df.groupby("category"):
        amounts = group["amount"].values.astype(float)
        mean_val = float(np.mean(amounts))
        median_val = float(np.median(amounts))
        std_val = float(np.std(amounts))
        p75 = float(np.percentile(amounts, 75))

        trend = "stable"
        if len(amounts) >= 3:
            x = np.arange(len(amounts))
            slope = np.polyfit(x, amounts, 1)[0]
            pct = (slope / mean_val * 100) if mean_val > 0 else 0
            if pct > 3:
                trend = "increasing"
            elif pct < -3:
                trend = "decreasing"

        buffer = 1.10 if trend == "increasing" else 1.05
        suggested = round(p75 * buffer, 2)
        n = len(amounts)

        suggestions.append({
            "category": str(cat),
            "suggestedBudget": suggested,
            "historicalMean": round(mean_val, 2),
            "historicalMedian": round(median_val, 2),
            "historicalStd": round(std_val, 2),
            "p75": round(p75, 2),
            "trend": trend,
            "monthsAnalyzed": n,
            "confidence": "high" if n >= 6 else "medium" if n >= 3 else "low",
        })

    suggestions.sort(key=lambda x: x["suggestedBudget"], reverse=True)
    months_count = int(df["month"].nunique()) if "month" in df.columns else 0
    return {"suggestions": suggestions, "monthsAnalyzed": months_count}


# ── Forecast accuracy (backtest) ────────────────────────────────────────────────
# Hide the last `holdout_months`, forecast them with the same model /forecast
# uses, and compare with what actually happened. Error is WAPE (total absolute
# error ÷ total actual spending), which stays meaningful when a month is near $0.
# A recent-average benchmark (mean of the last 3 training months) shows whether
# the model adds anything over the obvious guess.

class BacktestReq(BaseModel):
    monthly_spending: List[MonthlySpend]
    holdout_months: int = 6

MIN_TRAIN_MONTHS = 12


def _wape(actual: np.ndarray, predicted: np.ndarray) -> float:
    total = float(np.sum(np.abs(actual)))
    return float(np.sum(np.abs(actual - predicted)) / total * 100) if total > 0 else 0.0


@app.post("/backtest", dependencies=[Depends(require_api_key)])
def backtest(req: BacktestReq):
    h = max(3, min(req.holdout_months, 12))
    if not req.monthly_spending:
        raise HTTPException(400, "No spending data provided")
    df = pd.DataFrame([s.model_dump() for s in req.monthly_spending])
    df["month"] = pd.to_datetime(df["month"] + "-01")
    last = df["month"].max()

    results = []
    all_actual, all_model, all_base = [], [], []
    for cat, group in df.groupby("category"):
        g = group.groupby("month")["amount"].sum().sort_index()
        # A month with no spending is a real $0, not missing data.
        full = g.reindex(pd.date_range(g.index.min(), last, freq="MS"), fill_value=0.0).astype(float)
        if len(full) < MIN_TRAIN_MONTHS + h:
            continue
        train, test = full.iloc[:-h], full.iloc[-h:]
        if float(test.sum()) < 50:
            continue
        fc, _, _, _ = _ets_forecast(train, h)
        model = np.clip(fc.values, 0, None)
        base = np.full(h, float(train.iloc[-3:].mean()))
        actual = test.values
        m_err, b_err = _wape(actual, model), _wape(actual, base)
        results.append({
            "category": str(cat),
            "monthsUsed": int(len(train)),
            "modelError": round(m_err, 1),
            "baselineError": round(b_err, 1),
            "beatBaseline": bool(m_err < b_err),
            "months": [d.strftime("%Y-%m") for d in test.index],
            "actual": [round(float(v), 2) for v in actual],
            "forecast": [round(float(v), 2) for v in model],
        })
        all_actual.append(actual); all_model.append(model); all_base.append(base)

    results.sort(key=lambda r: -sum(r["actual"]))
    overall = None
    if results:
        a, m, b = np.concatenate(all_actual), np.concatenate(all_model), np.concatenate(all_base)
        overall = {"modelError": round(_wape(a, m), 1), "baselineError": round(_wape(a, b), 1)}
    return {
        "holdoutMonths": h,
        "testedFrom": (last - pd.DateOffset(months=h - 1)).strftime("%Y-%m"),
        "testedTo": last.strftime("%Y-%m"),
        "overall": overall,
        "categories": results,
    }


# ── Learned categories ──────────────────────────────────────────────────────────
# A small text classifier trained, per request, on the user's own categorised
# transactions: TF-IDF on whole words (readable reasons) plus character
# fragments (copes with "SUPERSTR #1234"-style merchant names), into a
# logistic regression. No model is stored; corrections count on the next call.

class LabelledTxn(BaseModel):
    description: str
    category: str

class CategorizeItem(BaseModel):
    id: str
    description: str

class CategorizeReq(BaseModel):
    training: List[LabelledTxn]
    items: List[CategorizeItem]

MIN_TRAINING = 20
_DIGITS = re.compile(r"\d{3,}")
_PUNCT = re.compile(r"[^a-z0-9 ]+")


def _clean_description(s: str) -> str:
    """Lower-case and drop store numbers and reference IDs so the same merchant matches itself."""
    s = _DIGITS.sub(" ", s.lower())
    return " ".join(_PUNCT.sub(" ", s).split())


def _build_categorizer():
    from sklearn.feature_extraction.text import TfidfVectorizer
    from sklearn.linear_model import LogisticRegression
    from sklearn.pipeline import FeatureUnion, Pipeline

    words = TfidfVectorizer(analyzer="word", ngram_range=(1, 2), token_pattern=r"(?u)\b[a-z][a-z0-9]+\b", sublinear_tf=True)
    chars = TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), sublinear_tf=True)
    return Pipeline([
        ("features", FeatureUnion([("words", words), ("chars", chars)])),
        ("clf", LogisticRegression(max_iter=2000, C=5.0, class_weight="balanced")),
    ])


def _class_coefs(clf, class_index: int):
    # Two classes store one coefficient row (for classes_[1]); its negation is classes_[0].
    if clf.coef_.shape[0] == 1:
        return clf.coef_[0] if class_index == 1 else -clf.coef_[0]
    return clf.coef_[class_index]


@app.post("/categorize", dependencies=[Depends(require_api_key)])
def categorize(req: CategorizeReq):
    rows = [(_clean_description(t.description), t.category.strip()) for t in req.training]
    rows = [(d, c) for d, c in rows if d and c]
    categories = sorted({c for _, c in rows})
    if len(rows) < MIN_TRAINING or len(categories) < 2:
        return {
            "trained": False,
            "trainingSize": len(rows),
            "message": f"Need at least {MIN_TRAINING} categorised transactions across 2+ categories to learn from (have {len(rows)}).",
            "predictions": [],
        }

    texts = [d for d, _ in rows]
    labels = [c for _, c in rows]
    model = _build_categorizer()

    # Honest accuracy estimate: train on 80%, score the held-out 20%.
    accuracy = None
    if len(rows) >= 50:
        from sklearn.model_selection import train_test_split
        counts = pd.Series(labels).value_counts()
        keep = [i for i, c in enumerate(labels) if counts[c] >= 2]
        if len(keep) >= 50 and len({labels[i] for i in keep}) >= 2:
            xs = [texts[i] for i in keep]
            ys = [labels[i] for i in keep]
            x_tr, x_te, y_tr, y_te = train_test_split(xs, ys, test_size=0.2, random_state=42, stratify=ys)
            accuracy = round(float(_build_categorizer().fit(x_tr, y_tr).score(x_te, y_te)) * 100, 1)

    model.fit(texts, labels)
    clf = model.named_steps["clf"]
    words = model.named_steps["features"].transformer_list[0][1]
    vocab = words.get_feature_names_out()
    n_words = len(vocab)

    predictions = []
    cleaned = [_clean_description(i.description) for i in req.items]
    if req.items:
        probs = model.predict_proba(cleaned)
        word_x = words.transform(cleaned)
        for item, text, p, wx in zip(req.items, cleaned, probs, word_x):
            order = np.argsort(p)[::-1]
            best = int(order[0])
            # Reasons: the words in this description that pushed hardest toward the chosen category.
            coefs = _class_coefs(clf, best)[:n_words]
            contrib = [(vocab[j], float(wx[0, j] * coefs[j])) for j in wx.indices]
            reasons = [w for w, c in sorted(contrib, key=lambda x: -x[1]) if c > 0][:2]
            predictions.append({
                "id": item.id,
                "category": str(clf.classes_[best]),
                "confidence": round(float(p[best]) * 100, 1),
                "alternatives": [
                    {"category": str(clf.classes_[int(j)]), "confidence": round(float(p[int(j)]) * 100, 1)}
                    for j in order[1:3]
                ],
                "reasons": reasons,
            })

    return {
        "trained": True,
        "trainingSize": len(rows),
        "categories": len(categories),
        "accuracy": accuracy,
        "predictions": predictions,
    }


# Entry point for the standalone packaged executable (PyInstaller) — not used
# when run via `uvicorn main:app` (dev/Render), only when this file is
# executed directly as the frozen desktop-app binary.
if __name__ == "__main__":
    import os
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=int(os.environ.get("PORT", 8000)))
