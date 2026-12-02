"""Stock market data service using Yahoo Finance (yfinance) with SQLite historical caching."""

from datetime import datetime, timezone
import time
from typing import Any, Dict, List, Optional
import httpx
import yfinance as yf
from sqlalchemy.orm import Session
from backend.config import MARKET_CACHE_TTL_SECONDS, POPULAR_STOCKS
from backend.models import HistoricalPrice

PERIOD_MAP = {
    "1D": ("1d", "5m"),
    "5D": ("5d", "15m"),
    "1M": ("1mo", "1d"),
    "6M": ("6mo", "1d"),
    "1Y": ("1y", "1d"),
    "5Y": ("5y", "1wk"),
}

_quote_cache: Dict[str, Dict[str, Any]] = {}
_quote_cache_ts: Dict[str, float] = {}


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def fetch_stock_quote(symbol: str, force: bool = False) -> Optional[Dict[str, Any]]:
    """Fetch latest quote for a stock ticker via yfinance, with short-TTL caching."""
    clean_symbol = symbol.strip().upper()
    if not clean_symbol:
        return None

    now = time.time()
    if not force and clean_symbol in _quote_cache and (now - _quote_cache_ts.get(clean_symbol, 0)) < MARKET_CACHE_TTL_SECONDS:
        return _quote_cache[clean_symbol]

    try:
        ticker = yf.Ticker(clean_symbol)
        fast = getattr(ticker, "fast_info", None)
        hist = ticker.history(period="5d", interval="1d")
        if hist is None or hist.empty:
            return _quote_cache.get(clean_symbol)

        latest_row = hist.iloc[-1]
        prev_row = hist.iloc[-2] if len(hist) >= 2 else latest_row

        price = float(fast.get("lastPrice")) if fast and fast.get("lastPrice") else float(latest_row["Close"])
        prev_close = float(fast.get("previousClose")) if fast and fast.get("previousClose") else float(prev_row["Close"])
        open_price = float(fast.get("open")) if fast and fast.get("open") else float(latest_row["Open"])
        day_high = float(fast.get("dayHigh")) if fast and fast.get("dayHigh") else float(latest_row["High"])
        day_low = float(fast.get("dayLow")) if fast and fast.get("dayLow") else float(latest_row["Low"])
        volume = float(fast.get("lastVolume")) if fast and fast.get("lastVolume") else float(latest_row["Volume"])
        market_cap = float(fast.get("marketCap")) if fast and fast.get("marketCap") else None
        currency = str(fast.get("currency") or "USD") if fast else "USD"
        exchange = str(fast.get("exchange") or "NASDAQ/NYSE") if fast else "NASDAQ/NYSE"

        info_name = next((s["name"] for s in POPULAR_STOCKS if s["symbol"] == clean_symbol), None)
        if not info_name:
            try:
                info = ticker.info or {}
                info_name = info.get("shortName") or info.get("longName") or clean_symbol
            except Exception:
                info_name = clean_symbol

        change = price - prev_close
        change_pct = (change / prev_close * 100.0) if prev_close else 0.0

        quote = {
            "symbol": clean_symbol,
            "name": info_name,
            "asset_type": "stock",
            "price": round(price, 4),
            "previous_close": round(prev_close, 4),
            "open": round(open_price, 4),
            "high": round(day_high, 4),
            "low": round(day_low, 4),
            "volume": int(volume),
            "change": round(change, 4),
            "change_pct": round(change_pct, 2),
            "market_cap": market_cap,
            "currency": currency,
            "exchange": exchange,
            "data_status": "Delayed (15m / Regular Market)",
            "source": "Yahoo Finance (yfinance)",
            "timestamp": _now_iso(),
            "sparkline": [round(float(x), 2) for x in hist["Close"].tail(12).tolist()],
        }
        _quote_cache[clean_symbol] = quote
        _quote_cache_ts[clean_symbol] = now
        return quote
    except Exception:
        cached = _quote_cache.get(clean_symbol)
        if cached:
            return {**cached, "data_status": "Cached Snapshot (API Rate-Limited)"}
        return None


def fetch_popular_stocks() -> List[Dict[str, Any]]:
    """Fetch quotes for all tracked popular stocks."""
    results: List[Dict[str, Any]] = []
    for item in POPULAR_STOCKS:
        q = fetch_stock_quote(item["symbol"])
        if q:
            q["sector"] = item["sector"]
            results.append(q)
    return results


def search_stocks(query: str) -> List[Dict[str, Any]]:
    """Search stocks by ticker symbol or company name using Yahoo Finance search API."""
    q = query.strip()
    if not q:
        return []

    matches: List[Dict[str, Any]] = []
    try:
        resp = httpx.get(
            "https://query1.finance.yahoo.com/v1/finance/search",
            params={"q": q, "quotesCount": 10, "newsCount": 0},
            headers={"User-Agent": "Mozilla/5.0"},
            timeout=6.0,
        )
        if resp.status_code == 200:
            data = resp.json()
            for item in data.get("quotes", []):
                if item.get("quoteType") in ("EQUITY", "ETF", "INDEX"):
                    matches.append({
                        "symbol": item.get("symbol"),
                        "name": item.get("shortname") or item.get("longname") or item.get("symbol"),
                        "exchange": item.get("exchDisp") or item.get("exchange") or "Equity",
                        "asset_type": "stock",
                    })
    except Exception:
        pass

    if not matches:
        lower = q.lower()
        for item in POPULAR_STOCKS:
            if lower in item["symbol"].lower() or lower in item["name"].lower():
                matches.append({
                    "symbol": item["symbol"],
                    "name": item["name"],
                    "exchange": "US Equity",
                    "asset_type": "stock",
                })
    return matches


def fetch_stock_history(db: Session, symbol: str, period: str = "1M") -> Dict[str, Any]:
    """Fetch OHLCV history for a stock via yfinance and cache to SQLite."""
    clean_symbol = symbol.strip().upper()
    yf_period, yf_interval = PERIOD_MAP.get(period.upper(), ("1mo", "1d"))

    candles: List[Dict[str, Any]] = []
    source_status = "Yahoo Finance (yfinance)"
    try:
        ticker = yf.Ticker(clean_symbol)
        hist = ticker.history(period=yf_period, interval=yf_interval)
        if hist is not None and not hist.empty:
            for ts, row in hist.iterrows():
                candles.append({
                    "timestamp": ts.isoformat(),
                    "open": round(float(row["Open"]), 4),
                    "high": round(float(row["High"]), 4),
                    "low": round(float(row["Low"]), 4),
                    "close": round(float(row["Close"]), 4),
                    "volume": float(row["Volume"]),
                })
            # Persist latest candles in SQLite for fallback
            db.query(HistoricalPrice).filter(
                HistoricalPrice.symbol == clean_symbol,
                HistoricalPrice.asset_type == "stock",
                HistoricalPrice.period == period.upper(),
            ).delete()
            for c in candles[-180:]:
                db.add(HistoricalPrice(
                    symbol=clean_symbol,
                    asset_type="stock",
                    period=period.upper(),
                    timestamp=c["timestamp"],
                    open=c["open"],
                    high=c["high"],
                    low=c["low"],
                    close=c["close"],
                    volume=c["volume"],
                ))
            db.commit()
    except Exception:
        candles = []

    if not candles:
        cached_rows = (
            db.query(HistoricalPrice)
            .filter(
                HistoricalPrice.symbol == clean_symbol,
                HistoricalPrice.asset_type == "stock",
                HistoricalPrice.period == period.upper(),
            )
            .order_by(HistoricalPrice.id.asc())
            .all()
        )
        if cached_rows:
            source_status = "SQLite Cached History (External API Unavailable)"
            candles = [
                {
                    "timestamp": r.timestamp,
                    "open": r.open,
                    "high": r.high,
                    "low": r.low,
                    "close": r.close,
                    "volume": r.volume,
                }
                for r in cached_rows
            ]

    return {
        "symbol": clean_symbol,
        "period": period.upper(),
        "source": source_status,
        "candles": candles,
    }
