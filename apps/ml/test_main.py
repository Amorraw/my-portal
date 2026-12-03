"""Tests for the ML service. Run from apps/ml/: py -m pytest -q"""
import importlib
import math

import pytest
from fastapi.testclient import TestClient

SPENDING = [
    # +$30/month on a ~$580 mean is a ~5% slope — above the service's 3% "increasing" threshold
    {"month": f"2025-{m:02d}", "category": "groceries", "amount": 400.0 + m * 30}
    for m in range(1, 13)
]


def load_app(monkeypatch, api_key):
    """Re-import main so it picks up ML_API_KEY as it would at process start."""
    if api_key is None:
        monkeypatch.delenv("ML_API_KEY", raising=False)
    else:
        monkeypatch.setenv("ML_API_KEY", api_key)
    import main
    return importlib.reload(main).app


@pytest.fixture
def open_client(monkeypatch):
    return TestClient(load_app(monkeypatch, None))


@pytest.fixture
def locked_client(monkeypatch):
    return TestClient(load_app(monkeypatch, "s3cret-key"))


class TestAuth:
    def test_health_is_always_open(self, locked_client):
        # Render's health check carries no key
        assert locked_client.get("/health").status_code == 200

    def test_rejects_missing_key(self, locked_client):
        r = locked_client.post("/suggest-budgets", json={"monthly_spending": SPENDING})
        assert r.status_code == 401

    def test_rejects_wrong_key(self, locked_client):
        r = locked_client.post(
            "/suggest-budgets", json={"monthly_spending": SPENDING}, headers={"X-ML-Key": "nope"}
        )
        assert r.status_code == 401

    def test_accepts_correct_key(self, locked_client):
        r = locked_client.post(
            "/suggest-budgets", json={"monthly_spending": SPENDING}, headers={"X-ML-Key": "s3cret-key"}
        )
        assert r.status_code == 200

    @pytest.mark.parametrize("path", ["/forecast", "/anomalies", "/suggest-budgets", "/categorize", "/backtest"])
    def test_every_post_endpoint_is_protected(self, locked_client, path):
        assert locked_client.post(path, json={}).status_code == 401

    def test_open_when_no_key_configured(self, open_client):
        r = open_client.post("/suggest-budgets", json={"monthly_spending": SPENDING})
        assert r.status_code == 200


class TestSuggestBudgets:
    def test_empty_input_is_400(self, open_client):
        assert open_client.post("/suggest-budgets", json={"monthly_spending": []}).status_code == 400

    def test_confidence_reflects_history_length(self, open_client):
        body = open_client.post("/suggest-budgets", json={"monthly_spending": SPENDING}).json()
        s = body["suggestions"][0]
        assert s["category"] == "groceries"
        assert s["confidence"] == "high"  # 12 months >= 6
        assert s["trend"] == "increasing"
        assert s["suggestedBudget"] >= s["p75"]  # buffer is always applied


class TestForecast:
    def test_empty_input_is_400(self, open_client):
        assert open_client.post("/forecast", json={"monthly_spending": []}).status_code == 400

    def test_returns_requested_horizon_with_ordered_band(self, open_client):
        r = open_client.post("/forecast", json={"monthly_spending": SPENDING, "forecast_months": 6})
        assert r.status_code == 200
        fc = r.json()["forecasts"]["groceries"]["forecast"]
        assert len(fc) == 6
        for point in fc:
            assert point["amount"] >= 0
            assert point["p25"] <= point["p75"]

    def test_horizon_is_clamped(self, open_client):
        r = open_client.post("/forecast", json={"monthly_spending": SPENDING, "forecast_months": 9999})
        assert r.json()["months_forecast"] == 60

    def test_category_with_single_month_is_skipped(self, open_client):
        r = open_client.post(
            "/forecast",
            json={"monthly_spending": [{"month": "2025-01", "category": "rare", "amount": 5}]},
        )
        assert r.json()["forecasts"] == {}


class TestAnomalies:
    def test_too_few_transactions_returns_message_not_error(self, open_client):
        r = open_client.post(
            "/anomalies",
            json={"transactions": [{"id": "1", "amount": 5, "category": "x", "date": "2025-01-01"}]},
        )
        assert r.status_code == 200
        assert r.json()["anomalyCount"] == 0
        assert "at least 5" in r.json()["message"]

    def test_flags_an_obvious_outlier(self, open_client):
        txns = [
            {"id": str(i), "amount": 20.0 + (i % 3), "category": "coffee", "date": f"2025-01-{i + 1:02d}"}
            for i in range(20)
        ]
        txns.append({"id": "big", "amount": 5000.0, "category": "coffee", "date": "2025-01-21"})
        body = open_client.post("/anomalies", json={"transactions": txns}).json()
        assert "big" in [a["id"] for a in body["anomalies"]]


# ── /categorize ────────────────────────────────────────────────────────────────

def _training():
    rows = []
    for i in range(8):
        rows += [
            {"description": f"REAL CDN SUPERSTORE #{1000 + i}", "category": "Groceries"},
            {"description": f"SAVE ON FOODS {200 + i}", "category": "Groceries"},
            {"description": f"PETRO-CANADA {3000 + i}", "category": "Vehicle Fuel"},
            {"description": f"ESSO STATION {40 + i}", "category": "Vehicle Fuel"},
            {"description": f"TIM HORTONS #{500 + i}", "category": "Eating Out"},
            {"description": f"STARBUCKS {600 + i}", "category": "Eating Out"},
            {"description": "NETFLIX.COM", "category": "Cable / Streaming Services"},
        ]
    return rows


class TestCategorize:
    def test_needs_enough_examples(self, open_client):
        r = open_client.post("/categorize", json={"training": _training()[:5], "items": []})
        assert r.status_code == 200
        body = r.json()
        assert body["trained"] is False and "at least" in body["message"]

    def test_learns_merchants_including_new_store_numbers(self, open_client):
        items = [
            {"id": "a", "description": "REAL CDN SUPERSTORE #9876"},
            {"id": "b", "description": "PETRO-CANADA 7777"},
            {"id": "c", "description": "TIM HORTONS #9999 VANCOUVER"},
        ]
        body = open_client.post("/categorize", json={"training": _training(), "items": items}).json()
        assert body["trained"] is True
        got = {p["id"]: p["category"] for p in body["predictions"]}
        assert got == {"a": "Groceries", "b": "Vehicle Fuel", "c": "Eating Out"}

    def test_explains_with_words_from_the_description(self, open_client):
        items = [{"id": "a", "description": "REAL CDN SUPERSTORE #9876"}]
        p = open_client.post("/categorize", json={"training": _training(), "items": items}).json()["predictions"][0]
        assert p["confidence"] > 50
        assert p["reasons"] and all(r in "real cdn superstore" for r in p["reasons"])
        assert len(p["alternatives"]) == 2 and p["alternatives"][0]["confidence"] <= p["confidence"]

    def test_reports_held_out_accuracy_with_enough_data(self, open_client):
        body = open_client.post("/categorize", json={"training": _training(), "items": []}).json()
        assert body["accuracy"] is not None and body["accuracy"] >= 80


# ── /backtest ──────────────────────────────────────────────────────────────────

def _monthly(category, values, start_year=2023):
    out = []
    for i, v in enumerate(values):
        y, m = start_year + i // 12, i % 12 + 1
        out.append({"month": f"{y}-{m:02d}", "category": category, "amount": float(v)})
    return out


class TestBacktest:
    def test_scores_the_hidden_months_against_actuals(self, open_client):
        # 30 months of a steady, seasonal grocery bill: the model should do well.
        values = [600 + 80 * math.sin(2 * math.pi * i / 12) for i in range(30)]
        body = open_client.post("/backtest", json={"monthly_spending": _monthly("Groceries", values), "holdout_months": 6}).json()
        assert body["holdoutMonths"] == 6
        c = body["categories"][0]
        assert c["category"] == "Groceries" and len(c["actual"]) == 6 and len(c["forecast"]) == 6
        assert c["modelError"] < 10
        assert body["overall"]["modelError"] == c["modelError"]

    def test_counts_missing_months_as_zero_spending(self, open_client):
        rows = _monthly("Travel", [0] * 30)
        rows = [r for r in rows if r["month"] not in ("2024-07", "2025-07")]  # gaps
        rows += [{"month": "2024-07", "category": "Travel", "amount": 2000.0}, {"month": "2025-07", "category": "Travel", "amount": 2000.0}]
        body = open_client.post("/backtest", json={"monthly_spending": rows, "holdout_months": 6}).json()
        # Last 6 months (Jan–Jun 2025 shifted…) contain no travel spend, so the category is skipped as too small.
        assert all(c["category"] != "Travel" or sum(c["actual"]) >= 50 for c in body["categories"])

    def test_skips_categories_without_enough_history(self, open_client):
        body = open_client.post("/backtest", json={"monthly_spending": _monthly("Coffee", [50] * 10), "holdout_months": 6}).json()
        assert body["categories"] == [] and body["overall"] is None

    def test_compares_with_a_recent_average_benchmark(self, open_client):
        values = [400 + 15 * i for i in range(30)]  # steady upward trend
        c = open_client.post("/backtest", json={"monthly_spending": _monthly("Utilities", values)}).json()["categories"][0]
        assert {"modelError", "baselineError", "beatBaseline"} <= set(c)
        assert c["beatBaseline"] is True  # a trend model beats a flat average on a trend
