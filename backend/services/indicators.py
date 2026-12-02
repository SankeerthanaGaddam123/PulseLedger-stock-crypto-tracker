"""Technical indicator calculations using Pandas and NumPy."""

from typing import Any, Dict, List
import numpy as np
import pandas as pd


def compute_indicators(ohlcv: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Compute SMA 20, SMA 50, EMA 20, returns, volatility, and trend signal from OHLCV candles."""
    if not ohlcv:
        return {
            "series": [],
            "summary": {
                "latest_close": None,
                "sma20": None,
                "sma50": None,
                "ema20": None,
                "period_return_pct": 0.0,
                "volatility_pct": 0.0,
                "max_drawdown_pct": 0.0,
                "trend": "Neutral",
            },
        }

    df = pd.DataFrame(ohlcv)
    df["close"] = pd.to_numeric(df["close"], errors="coerce")
    df = df.dropna(subset=["close"]).reset_index(drop=True)

    if df.empty:
        return {
            "series": [],
            "summary": {
                "latest_close": None,
                "sma20": None,
                "sma50": None,
                "ema20": None,
                "period_return_pct": 0.0,
                "volatility_pct": 0.0,
                "max_drawdown_pct": 0.0,
                "trend": "Neutral",
            },
        }

    df["sma20"] = df["close"].rolling(window=20, min_periods=1).mean()
    df["sma50"] = df["close"].rolling(window=50, min_periods=1).mean()
    df["ema20"] = df["close"].ewm(span=20, adjust=False).mean()

    closes = df["close"].to_numpy(dtype=float)
    first_close = float(closes[0]) if len(closes) > 0 and closes[0] > 0 else 1.0
    latest_close = float(closes[-1])
    period_return_pct = ((latest_close - first_close) / first_close) * 100.0

    returns = np.diff(closes) / np.where(closes[:-1] == 0, 1.0, closes[:-1]) if len(closes) > 1 else np.array([0.0])
    volatility_pct = float(np.std(returns) * np.sqrt(252) * 100.0) if len(returns) > 1 else 0.0

    running_max = np.maximum.accumulate(closes)
    drawdowns = (closes - running_max) / np.where(running_max == 0, 1.0, running_max)
    max_drawdown_pct = float(np.min(drawdowns) * 100.0) if len(drawdowns) > 0 else 0.0

    latest_sma20 = float(df["sma20"].iloc[-1])
    latest_sma50 = float(df["sma50"].iloc[-1])
    latest_ema20 = float(df["ema20"].iloc[-1])

    if latest_close > latest_sma20 and latest_sma20 >= latest_sma50:
        trend = "Bullish"
    elif latest_close < latest_sma20 and latest_sma20 <= latest_sma50:
        trend = "Bearish"
    else:
        trend = "Neutral"

    series = []
    for idx, row in df.iterrows():
        series.append({
            "timestamp": row["timestamp"],
            "open": round(float(row["open"]), 6),
            "high": round(float(row["high"]), 6),
            "low": round(float(row["low"]), 6),
            "close": round(float(row["close"]), 6),
            "volume": float(row.get("volume", 0.0)),
            "sma20": round(float(row["sma20"]), 6) if pd.notna(row["sma20"]) else None,
            "sma50": round(float(row["sma50"]), 6) if pd.notna(row["sma50"]) else None,
            "ema20": round(float(row["ema20"]), 6) if pd.notna(row["ema20"]) else None,
            "normalized_return_pct": round(((float(row["close"]) - first_close) / first_close) * 100.0, 2),
        })

    return {
        "series": series,
        "summary": {
            "latest_close": round(latest_close, 6),
            "sma20": round(latest_sma20, 6),
            "sma50": round(latest_sma50, 6),
            "ema20": round(latest_ema20, 6),
            "period_return_pct": round(period_return_pct, 2),
            "volatility_pct": round(volatility_pct, 2),
            "max_drawdown_pct": round(max_drawdown_pct, 2),
            "trend": trend,
        },
    }
