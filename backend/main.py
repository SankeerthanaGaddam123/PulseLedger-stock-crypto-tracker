"""FastAPI application entry point with REST endpoints and WebSocket market stream."""

import asyncio
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Any, Dict, List, Set
from fastapi import Depends, FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session

from backend.config import ENABLE_BINANCE_WS, POPULAR_STOCKS, TRACKED_CRYPTOS
from backend.database import SessionLocal, get_db, init_db
from backend.models import (
    AppSetting,
    PriceAlert,
    PriceAlertCreate,
    RecentViewCreate,
    RecentlyViewed,
    SettingsUpdate,
    WatchlistCreate,
    WatchlistItem,
)
from backend.services.crypto import (
    fetch_all_cryptos,
    fetch_crypto_history,
    fetch_crypto_quote,
    search_cryptos,
    stream_binance_tickers,
)
from backend.services.indicators import compute_indicators
from backend.services.stocks import (
    fetch_popular_stocks,
    fetch_stock_history,
    fetch_stock_quote,
    search_stocks,
)

connected_clients: Set[WebSocket] = set()


async def broadcast_ws(payload: Dict[str, Any]) -> None:
    dead: List[WebSocket] = []
    for ws in list(connected_clients):
        try:
            await ws.send_json(payload)
        except Exception:
            dead.append(ws)
    for ws in dead:
        connected_clients.discard(ws)


def evaluate_alerts_for_price(db: Session, symbol: str, asset_type: str, price: float) -> List[Dict[str, Any]]:
    triggered_events: List[Dict[str, Any]] = []
    alerts = (
        db.query(PriceAlert)
        .filter(
            PriceAlert.symbol == symbol.upper(),
            PriceAlert.asset_type == asset_type,
            PriceAlert.is_triggered.is_(False),
        )
        .all()
    )
    now = datetime.now(timezone.utc)
    for alert in alerts:
        hit = (alert.condition == "above" and price >= alert.target_price) or (
            alert.condition == "below" and price <= alert.target_price
        )
        if hit:
            alert.is_triggered = True
            alert.triggered_price = price
            alert.triggered_at = now
            triggered_events.append({
                "type": "alert_triggered",
                "alert_id": alert.id,
                "symbol": alert.symbol,
                "name": alert.name,
                "asset_type": alert.asset_type,
                "condition": alert.condition,
                "target_price": alert.target_price,
                "triggered_price": price,
                "triggered_at": now.isoformat(),
            })
    if triggered_events:
        db.commit()
    return triggered_events


async def _handle_live_tick(tick: Dict[str, Any]) -> None:
    await broadcast_ws(tick)
    db = SessionLocal()
    try:
        events = evaluate_alerts_for_price(db, tick["symbol"], tick["asset_type"], tick["price"])
        for ev in events:
            await broadcast_ws(ev)
    finally:
        db.close()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    ws_task = None
    if ENABLE_BINANCE_WS:
        ws_task = asyncio.create_task(stream_binance_tickers(_handle_live_tick))
    try:
        yield
    finally:
        if ws_task:
            ws_task.cancel()


app = FastAPI(
    title="PulseLedger Market Tracker API",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health_check():
    return {
        "status": "ok",
        "backend": "FastAPI",
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/api/dashboard")
def get_dashboard(db: Session = Depends(get_db)):
    stocks = fetch_popular_stocks()
    cryptos = fetch_all_cryptos()
    combined = stocks + cryptos

    for asset in combined:
        evaluate_alerts_for_price(db, asset["symbol"], asset["asset_type"], asset["price"])

    sorted_by_change = sorted(combined, key=lambda x: x.get("change_pct", 0.0), reverse=True)
    top_gainers = [a for a in sorted_by_change if a.get("change_pct", 0.0) >= 0][:5]
    top_losers = [a for a in reversed(sorted_by_change) if a.get("change_pct", 0.0) < 0][:5]

    watchlist_rows = db.query(WatchlistItem).order_by(WatchlistItem.added_at.desc()).all()
    price_map = {(a["symbol"], a["asset_type"]): a for a in combined}
    watchlist_enriched = []
    for w in watchlist_rows:
        live = price_map.get((w.symbol, w.asset_type))
        if not live:
            live = fetch_stock_quote(w.symbol) if w.asset_type == "stock" else fetch_crypto_quote(w.symbol)
        watchlist_enriched.append({
            "id": w.id,
            "symbol": w.symbol,
            "name": w.name,
            "asset_type": w.asset_type,
            "added_at": w.added_at.isoformat() if w.added_at else None,
            "quote": live,
        })

    recent_rows = db.query(RecentlyViewed).order_by(RecentlyViewed.viewed_at.desc()).limit(6).all()
    recent_enriched = [
        {
            "symbol": r.symbol,
            "name": r.name,
            "asset_type": r.asset_type,
            "viewed_at": r.viewed_at.isoformat() if r.viewed_at else None,
            "quote": price_map.get((r.symbol, r.asset_type)),
        }
        for r in recent_rows
    ]

    alerts = db.query(PriceAlert).order_by(PriceAlert.created_at.desc()).all()
    triggered_alerts = [
        {
            "id": a.id,
            "symbol": a.symbol,
            "name": a.name,
            "asset_type": a.asset_type,
            "condition": a.condition,
            "target_price": a.target_price,
            "triggered_price": a.triggered_price,
            "triggered_at": a.triggered_at.isoformat() if a.triggered_at else None,
            "acknowledged": a.acknowledged,
        }
        for a in alerts
        if a.is_triggered and not a.acknowledged
    ]

    advancers = sum(1 for a in combined if a.get("change_pct", 0) >= 0)
    decliners = len(combined) - advancers

    return {
        "counts": {
            "tracked_stocks": len(POPULAR_STOCKS),
            "tracked_cryptos": len(TRACKED_CRYPTOS),
            "advancers": advancers,
            "decliners": decliners,
            "active_alerts": sum(1 for a in alerts if not a.is_triggered),
            "triggered_alerts": len(triggered_alerts),
        },
        "stocks": stocks,
        "cryptos": cryptos,
        "top_gainers": top_gainers,
        "top_losers": top_losers,
        "watchlist": watchlist_enriched,
        "recently_viewed": recent_enriched,
        "triggered_alerts": triggered_alerts,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/api/stocks")
def list_stocks():
    return {"items": fetch_popular_stocks()}


@app.get("/api/stocks/search")
def search_stocks_endpoint(q: str = Query(..., min_length=1)):
    return {"items": search_stocks(q)}


@app.get("/api/stocks/{symbol}")
def get_stock_detail(symbol: str, db: Session = Depends(get_db)):
    quote = fetch_stock_quote(symbol, force=True)
    if not quote:
        raise HTTPException(status_code=404, detail=f"Ticker '{symbol.upper()}' was not found or market API is unavailable.")
    evaluate_alerts_for_price(db, quote["symbol"], "stock", quote["price"])
    return quote


@app.get("/api/stocks/{symbol}/history")
def get_stock_history_endpoint(symbol: str, period: str = Query("1M"), db: Session = Depends(get_db)):
    raw = fetch_stock_history(db, symbol, period)
    if not raw["candles"]:
        raise HTTPException(status_code=404, detail=f"No historical data available for '{symbol.upper()}'.")
    indicators = compute_indicators(raw["candles"])
    return {
        "symbol": raw["symbol"],
        "asset_type": "stock",
        "period": raw["period"],
        "source": raw["source"],
        "series": indicators["series"],
        "summary": indicators["summary"],
    }


@app.get("/api/crypto")
def list_cryptos():
    return {"items": fetch_all_cryptos()}


@app.get("/api/crypto/search")
def search_crypto_endpoint(q: str = Query(..., min_length=1)):
    return {"items": search_cryptos(q)}


@app.get("/api/crypto/{symbol}")
def get_crypto_detail(symbol: str, db: Session = Depends(get_db)):
    quote = fetch_crypto_quote(symbol)
    if not quote:
        raise HTTPException(status_code=404, detail=f"Cryptocurrency '{symbol.upper()}' was not found.")
    evaluate_alerts_for_price(db, quote["symbol"], "crypto", quote["price"])
    return quote


@app.get("/api/crypto/{symbol}/history")
def get_crypto_history_endpoint(symbol: str, period: str = Query("1M"), db: Session = Depends(get_db)):
    raw = fetch_crypto_history(db, symbol, period)
    if not raw["candles"]:
        raise HTTPException(status_code=404, detail=f"No historical data available for '{symbol.upper()}'.")
    indicators = compute_indicators(raw["candles"])
    return {
        "symbol": raw["symbol"],
        "asset_type": "crypto",
        "period": raw["period"],
        "source": raw["source"],
        "series": indicators["series"],
        "summary": indicators["summary"],
    }


@app.get("/api/indicators/{asset_type}/{symbol}")
def get_technical_indicators(asset_type: str, symbol: str, period: str = Query("6M"), db: Session = Depends(get_db)):
    if asset_type == "stock":
        raw = fetch_stock_history(db, symbol, period)
    elif asset_type == "crypto":
        raw = fetch_crypto_history(db, symbol, period)
    else:
        raise HTTPException(status_code=400, detail="asset_type must be 'stock' or 'crypto'")
    indicators = compute_indicators(raw["candles"])
    return {
        "symbol": symbol.upper(),
        "asset_type": asset_type,
        "period": period.upper(),
        "source": raw["source"],
        **indicators,
    }


@app.get("/api/analysis/compare")
def compare_assets(symbols: str = Query("AAPL,MSFT,BTC,ETH"), period: str = Query("6M"), db: Session = Depends(get_db)):
    requested = [s.strip().upper() for s in symbols.split(",") if s.strip()][:4]
    crypto_set = {c["symbol"] for c in TRACKED_CRYPTOS}
    comparisons = []
    for item in requested:
        if ":" in item:
            a_type, sym = item.split(":", 1)
            asset_type = "crypto" if a_type.lower() == "crypto" else "stock"
        else:
            sym = item
            asset_type = "crypto" if sym in crypto_set else "stock"

        raw = fetch_crypto_history(db, sym, period) if asset_type == "crypto" else fetch_stock_history(db, sym, period)
        if raw["candles"]:
            ind = compute_indicators(raw["candles"])
            comparisons.append({
                "symbol": sym,
                "asset_type": asset_type,
                "source": raw["source"],
                "series": ind["series"],
                "summary": ind["summary"],
            })
    return {"period": period.upper(), "assets": comparisons}


@app.get("/api/watchlist")
def get_watchlist(db: Session = Depends(get_db)):
    rows = db.query(WatchlistItem).order_by(WatchlistItem.added_at.desc()).all()
    stocks = {s["symbol"]: s for s in fetch_popular_stocks()}
    cryptos = {c["symbol"]: c for c in fetch_all_cryptos()}
    items = []
    for w in rows:
        quote = stocks.get(w.symbol) if w.asset_type == "stock" else cryptos.get(w.symbol)
        if not quote:
            quote = fetch_stock_quote(w.symbol) if w.asset_type == "stock" else fetch_crypto_quote(w.symbol)
        items.append({
            "id": w.id,
            "symbol": w.symbol,
            "name": w.name,
            "asset_type": w.asset_type,
            "added_at": w.added_at.isoformat() if w.added_at else None,
            "quote": quote,
        })
    return {"items": items}


@app.post("/api/watchlist")
def add_to_watchlist(payload: WatchlistCreate, db: Session = Depends(get_db)):
    sym = payload.symbol.strip().upper()
    existing = (
        db.query(WatchlistItem)
        .filter(WatchlistItem.symbol == sym, WatchlistItem.asset_type == payload.asset_type)
        .first()
    )
    if existing:
        return {"id": existing.id, "symbol": existing.symbol, "name": existing.name, "asset_type": existing.asset_type}
    item = WatchlistItem(symbol=sym, name=payload.name.strip(), asset_type=payload.asset_type)
    db.add(item)
    db.commit()
    db.refresh(item)
    return {"id": item.id, "symbol": item.symbol, "name": item.name, "asset_type": item.asset_type}


@app.delete("/api/watchlist/{asset_type}/{symbol}")
def remove_from_watchlist(asset_type: str, symbol: str, db: Session = Depends(get_db)):
    sym = symbol.strip().upper()
    deleted = (
        db.query(WatchlistItem)
        .filter(WatchlistItem.symbol == sym, WatchlistItem.asset_type == asset_type)
        .delete()
    )
    db.commit()
    if not deleted:
        raise HTTPException(status_code=404, detail="Watchlist item not found.")
    return {"removed": True, "symbol": sym}


@app.get("/api/alerts")
def get_alerts(db: Session = Depends(get_db)):
    rows = db.query(PriceAlert).order_by(PriceAlert.created_at.desc()).all()
    return {
        "items": [
            {
                "id": a.id,
                "symbol": a.symbol,
                "name": a.name,
                "asset_type": a.asset_type,
                "condition": a.condition,
                "target_price": a.target_price,
                "reference_price": a.reference_price,
                "is_triggered": a.is_triggered,
                "acknowledged": a.acknowledged,
                "triggered_price": a.triggered_price,
                "triggered_at": a.triggered_at.isoformat() if a.triggered_at else None,
                "created_at": a.created_at.isoformat() if a.created_at else None,
            }
            for a in rows
        ]
    }


@app.post("/api/alerts")
def create_alert(payload: PriceAlertCreate, db: Session = Depends(get_db)):
    sym = payload.symbol.strip().upper()
    alert = PriceAlert(
        symbol=sym,
        name=payload.name.strip(),
        asset_type=payload.asset_type,
        condition=payload.condition,
        target_price=payload.target_price,
        reference_price=payload.reference_price,
    )
    db.add(alert)
    db.commit()
    db.refresh(alert)
    return {
        "id": alert.id,
        "symbol": alert.symbol,
        "name": alert.name,
        "asset_type": alert.asset_type,
        "condition": alert.condition,
        "target_price": alert.target_price,
        "reference_price": alert.reference_price,
        "is_triggered": alert.is_triggered,
        "acknowledged": alert.acknowledged,
        "created_at": alert.created_at.isoformat() if alert.created_at else None,
    }


@app.patch("/api/alerts/{alert_id}/acknowledge")
def acknowledge_alert(alert_id: int, db: Session = Depends(get_db)):
    alert = db.query(PriceAlert).filter(PriceAlert.id == alert_id).first()
    if not alert:
        raise HTTPException(status_code=404, detail="Alert not found.")
    alert.acknowledged = True
    db.commit()
    return {"id": alert.id, "acknowledged": True}


@app.delete("/api/alerts/{alert_id}")
def delete_alert(alert_id: int, db: Session = Depends(get_db)):
    deleted = db.query(PriceAlert).filter(PriceAlert.id == alert_id).delete()
    db.commit()
    if not deleted:
        raise HTTPException(status_code=404, detail="Alert not found.")
    return {"deleted": True, "id": alert_id}


@app.post("/api/recent")
def record_recent_view(payload: RecentViewCreate, db: Session = Depends(get_db)):
    sym = payload.symbol.strip().upper()
    existing = (
        db.query(RecentlyViewed)
        .filter(RecentlyViewed.symbol == sym, RecentlyViewed.asset_type == payload.asset_type)
        .first()
    )
    now = datetime.now(timezone.utc)
    if existing:
        existing.viewed_at = now
        existing.name = payload.name.strip()
    else:
        db.add(RecentlyViewed(symbol=sym, name=payload.name.strip(), asset_type=payload.asset_type, viewed_at=now))
    db.commit()
    return {"recorded": True}


@app.get("/api/settings")
def get_settings(db: Session = Depends(get_db)):
    rows = db.query(AppSetting).all()
    return {r.key: r.value for r in rows}


@app.put("/api/settings")
def update_settings(payload: SettingsUpdate, db: Session = Depends(get_db)):
    updates = payload.model_dump(exclude_none=True)
    for key, value in updates.items():
        row = db.query(AppSetting).filter(AppSetting.key == key).first()
        if row:
            row.value = str(value)
        else:
            db.add(AppSetting(key=key, value=str(value)))
    db.commit()
    rows = db.query(AppSetting).all()
    return {r.key: r.value for r in rows}


@app.websocket("/ws/market")
async def market_websocket(websocket: WebSocket):
    await websocket.accept()
    connected_clients.add(websocket)
    try:
        await websocket.send_json({
            "type": "connected",
            "message": "Connected to PulseLedger live market WebSocket",
            "timestamp": datetime.now(timezone.utc).isoformat(),
        })
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        connected_clients.discard(websocket)
    except Exception:
        connected_clients.discard(websocket)
