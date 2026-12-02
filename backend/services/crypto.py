"""Cryptocurrency market data service using Binance API, CoinGecko API, and Binance WebSocket."""

from datetime import datetime, timezone
import json
import time
from typing import Any, Callable, Coroutine, Dict, List, Optional
import httpx
from sqlalchemy.orm import Session
import websockets
from backend.config import COINGECKO_API_KEY, MARKET_CACHE_TTL_SECONDS, TRACKED_CRYPTOS
from backend.models import HistoricalPrice

CRYPTO_PERIOD_MAP = {
    "1D": ("5m", 288),
    "5D": ("1h", 120),
    "1M": ("4h", 180),
    "6M": ("1d", 180),
    "1Y": ("1d", 365),
    "5Y": ("1w", 260),
}

_crypto_cache: Dict[str, Dict[str, Any]] = {}
_crypto_cache_ts: float = 0.0
_market_caps_cache: Dict[str, float] = {}
_market_caps_ts: float = 0.0


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _refresh_coingecko_caps() -> Dict[str, float]:
    global _market_caps_cache, _market_caps_ts
    now = time.time()
    if _market_caps_cache and (now - _market_caps_ts) < 120:
        return _market_caps_cache

    ids = ",".join(c["coingecko_id"] for c in TRACKED_CRYPTOS)
    headers = {"Accept": "application/json"}
    if COINGECKO_API_KEY:
        headers["x-cg-demo-api-key"] = COINGECKO_API_KEY

    try:
        resp = httpx.get(
            "https://api.coingecko.com/api/v3/coins/markets",
            params={"vs_currency": "usd", "ids": ids, "sparkline": "true"},
            headers=headers,
            timeout=6.0,
        )
        if resp.status_code == 200:
            for item in resp.json():
                sym = str(item.get("symbol", "")).upper()
                if sym:
                    _market_caps_cache[sym] = float(item.get("market_cap") or 0.0)
            _market_caps_ts = now
    except Exception:
        pass
    return _market_caps_cache


def fetch_all_cryptos(force: bool = False) -> List[Dict[str, Any]]:
    """Fetch 24h market stats for tracked cryptocurrencies from Binance API with CoinGecko market caps."""
    global _crypto_cache_ts
    now = time.time()
    if not force and _crypto_cache and (now - _crypto_cache_ts) < MARKET_CACHE_TTL_SECONDS:
        return [
            _crypto_cache[c["symbol"]]
            for c in TRACKED_CRYPTOS
            if c["symbol"] in _crypto_cache
        ]

    caps = _refresh_coingecko_caps()
    symbols_param = json.dumps([c["binance_symbol"] for c in TRACKED_CRYPTOS]).replace(" ", "")

    try:
        resp = httpx.get(
            "https://api.binance.com/api/v3/ticker/24hr",
            params={"symbols": symbols_param},
            timeout=6.0,
        )
        if resp.status_code == 200:
            by_pair = {row["symbol"]: row for row in resp.json()}
            results: List[Dict[str, Any]] = []
            for item in TRACKED_CRYPTOS:
                row = by_pair.get(item["binance_symbol"])
                if not row:
                    continue
                price = float(row["lastPrice"])
                prev_close = float(row["prevClosePrice"])
                change = float(row["priceChange"])
                change_pct = float(row["priceChangePercent"])
                quote_entry = {
                    "symbol": item["symbol"],
                    "name": item["name"],
                    "asset_type": "crypto",
                    "binance_symbol": item["binance_symbol"],
                    "coingecko_id": item["coingecko_id"],
                    "price": price,
                    "previous_close": prev_close,
                    "open": float(row["openPrice"]),
                    "high": float(row["highPrice"]),
                    "low": float(row["lowPrice"]),
                    "volume": float(row["quoteVolume"]),
                    "change": change,
                    "change_pct": round(change_pct, 2),
                    "market_cap": caps.get(item["symbol"]),
                    "currency": "USD",
                    "exchange": "Binance Spot",
                    "data_status": "Live (Binance API / WebSocket)",
                    "source": "Binance + CoinGecko",
                    "timestamp": _now_iso(),
                    "sparkline": [],
                }
                _crypto_cache[item["symbol"]] = quote_entry
                results.append(quote_entry)
            _crypto_cache_ts = now
            if results:
                return results
    except Exception:
        pass

    # Fallback to CoinGecko markets endpoint if Binance is unreachable
    try:
        ids = ",".join(c["coingecko_id"] for c in TRACKED_CRYPTOS)
        resp = httpx.get(
            "https://api.coingecko.com/api/v3/coins/markets",
            params={"vs_currency": "usd", "ids": ids, "sparkline": "true"},
            timeout=8.0,
        )
        if resp.status_code == 200:
            results = []
            for item in resp.json():
                sym = str(item.get("symbol", "")).upper()
                price = float(item.get("current_price") or 0)
                change_pct = float(item.get("price_change_percentage_24h") or 0)
                quote_entry = {
                    "symbol": sym,
                    "name": item.get("name") or sym,
                    "asset_type": "crypto",
                    "coingecko_id": item.get("id"),
                    "price": price,
                    "previous_close": round(price / (1 + change_pct / 100.0), 6) if change_pct != -100 else price,
                    "open": price,
                    "high": float(item.get("high_24h") or price),
                    "low": float(item.get("low_24h") or price),
                    "volume": float(item.get("total_volume") or 0),
                    "change": float(item.get("price_change_24h") or 0),
                    "change_pct": round(change_pct, 2),
                    "market_cap": float(item.get("market_cap") or 0),
                    "currency": "USD",
                    "exchange": "CoinGecko Aggregated",
                    "data_status": "Live Polling (CoinGecko Fallback)",
                    "source": "CoinGecko API",
                    "timestamp": _now_iso(),
                    "sparkline": [round(float(x), 4) for x in (item.get("sparkline_in_7d") or {}).get("price", [])[-16:]],
                }
                _crypto_cache[sym] = quote_entry
                results.append(quote_entry)
            _crypto_cache_ts = now
            return results
    except Exception:
        pass

    return [
        {**v, "data_status": "Cached Snapshot (API Rate-Limited)"}
        for v in _crypto_cache.values()
    ]


def fetch_crypto_quote(symbol: str) -> Optional[Dict[str, Any]]:
    clean = symbol.strip().upper()
    all_c = fetch_all_cryptos()
    for c in all_c:
        if c["symbol"] == clean:
            return c
    # Try direct Binance pair
    pair = f"{clean}USDT"
    try:
        resp = httpx.get("https://api.binance.com/api/v3/ticker/24hr", params={"symbol": pair}, timeout=5.0)
        if resp.status_code == 200:
            row = resp.json()
            return {
                "symbol": clean,
                "name": clean,
                "asset_type": "crypto",
                "binance_symbol": pair,
                "price": float(row["lastPrice"]),
                "previous_close": float(row["prevClosePrice"]),
                "open": float(row["openPrice"]),
                "high": float(row["highPrice"]),
                "low": float(row["lowPrice"]),
                "volume": float(row["quoteVolume"]),
                "change": float(row["priceChange"]),
                "change_pct": round(float(row["priceChangePercent"]), 2),
                "market_cap": _market_caps_cache.get(clean),
                "currency": "USD",
                "exchange": "Binance Spot",
                "data_status": "Live (Binance API)",
                "source": "Binance",
                "timestamp": _now_iso(),
                "sparkline": [],
            }
    except Exception:
        pass
    return None


def search_cryptos(query: str) -> List[Dict[str, Any]]:
    """Search cryptocurrencies via CoinGecko search API + tracked list."""
    q = query.strip()
    if not q:
        return []
    matches: List[Dict[str, Any]] = []
    lower = q.lower()
    for c in TRACKED_CRYPTOS:
        if lower in c["symbol"].lower() or lower in c["name"].lower():
            matches.append({
                "symbol": c["symbol"],
                "name": c["name"],
                "coingecko_id": c["coingecko_id"],
                "asset_type": "crypto",
                "exchange": "Binance / CoinGecko",
            })
    try:
        resp = httpx.get("https://api.coingecko.com/api/v3/search", params={"query": q}, timeout=6.0)
        if resp.status_code == 200:
            seen = {m["symbol"] for m in matches}
            for coin in resp.json().get("coins", [])[:10]:
                sym = str(coin.get("symbol", "")).upper()
                if sym and sym not in seen:
                    seen.add(sym)
                    matches.append({
                        "symbol": sym,
                        "name": coin.get("name") or sym,
                        "coingecko_id": coin.get("id"),
                        "asset_type": "crypto",
                        "exchange": "CoinGecko",
                    })
    except Exception:
        pass
    return matches


def fetch_crypto_history(db: Session, symbol: str, period: str = "1M") -> Dict[str, Any]:
    """Fetch OHLCV candles for a cryptocurrency using Binance Klines with SQLite caching."""
    clean = symbol.strip().upper()
    pair = f"{clean}USDT"
    interval, limit = CRYPTO_PERIOD_MAP.get(period.upper(), ("4h", 180))

    candles: List[Dict[str, Any]] = []
    source = "Binance Klines API"
    try:
        resp = httpx.get(
            "https://api.binance.com/api/v3/klines",
            params={"symbol": pair, "interval": interval, "limit": limit},
            timeout=6.0,
        )
        if resp.status_code == 200:
            for k in resp.json():
                candles.append({
                    "timestamp": datetime.fromtimestamp(k[0] / 1000.0, tz=timezone.utc).isoformat(),
                    "open": float(k[1]),
                    "high": float(k[2]),
                    "low": float(k[3]),
                    "close": float(k[4]),
                    "volume": float(k[5]),
                })
            db.query(HistoricalPrice).filter(
                HistoricalPrice.symbol == clean,
                HistoricalPrice.asset_type == "crypto",
                HistoricalPrice.period == period.upper(),
            ).delete()
            for c in candles[-180:]:
                db.add(HistoricalPrice(
                    symbol=clean,
                    asset_type="crypto",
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
        cached = (
            db.query(HistoricalPrice)
            .filter(
                HistoricalPrice.symbol == clean,
                HistoricalPrice.asset_type == "crypto",
                HistoricalPrice.period == period.upper(),
            )
            .order_by(HistoricalPrice.id.asc())
            .all()
        )
        if cached:
            source = "SQLite Cached History (API Unavailable)"
            candles = [
                {
                    "timestamp": r.timestamp,
                    "open": r.open,
                    "high": r.high,
                    "low": r.low,
                    "close": r.close,
                    "volume": r.volume,
                }
                for r in cached
            ]

    return {
        "symbol": clean,
        "period": period.upper(),
        "source": source,
        "candles": candles,
    }


async def stream_binance_tickers(on_tick: Callable[[Dict[str, Any]], Coroutine[Any, Any, None]]) -> None:
    """Connect to Binance combined miniTicker WebSocket stream and emit live updates."""
    streams = "/".join(f"{c['binance_symbol'].lower()}@miniTicker" for c in TRACKED_CRYPTOS)
    url = f"wss://stream.binance.com:9443/stream?streams={streams}"
    pair_to_sym = {c["binance_symbol"]: c["symbol"] for c in TRACKED_CRYPTOS}

    while True:
        try:
            async with websockets.connect(url, ping_interval=20, ping_timeout=20) as ws:
                async for raw in ws:
                    msg = json.loads(raw)
                    data = msg.get("data") or {}
                    pair = data.get("s")
                    sym = pair_to_sym.get(pair)
                    if not sym:
                        continue
                    price = float(data["c"])
                    open_p = float(data["o"])
                    high_p = float(data["h"])
                    low_p = float(data["l"])
                    vol = float(data["q"])
                    change = price - open_p
                    change_pct = (change / open_p * 100.0) if open_p else 0.0

                    if sym in _crypto_cache:
                        _crypto_cache[sym].update({
                            "price": price,
                            "open": open_p,
                            "high": high_p,
                            "low": low_p,
                            "volume": vol,
                            "change": round(change, 6),
                            "change_pct": round(change_pct, 2),
                            "data_status": "Live (Binance WebSocket)",
                            "timestamp": _now_iso(),
                        })

                    await on_tick({
                        "type": "crypto_tick",
                        "symbol": sym,
                        "asset_type": "crypto",
                        "price": price,
                        "open": open_p,
                        "high": high_p,
                        "low": low_p,
                        "volume": vol,
                        "change": round(change, 6),
                        "change_pct": round(change_pct, 2),
                        "timestamp": _now_iso(),
                    })
        except Exception:
            import asyncio
            await asyncio.sleep(3)
