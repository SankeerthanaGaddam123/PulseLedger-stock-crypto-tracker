<<<<<<< HEAD
# PulseLedger — Real-Time Stock & Cryptocurrency Price Tracker

A full-stack financial market dashboard tracking live equities and cryptocurrencies with interactive Plotly.js candlestick/line charts, technical indicators (**SMA 20**, **SMA 50**, **EMA 20**), WebSocket live price streaming, persistent watchlists, and real-time price alerts.

---

## Key Features

- **Dashboard Overview**: Total tracked stocks & cryptocurrencies, market breadth (advancers/decliners), interactive benchmark chart, top gainers & losers, watchlist snapshot, recently viewed assets, and triggered alert banners.
- **Stock Market Module**: Live ticker & company search (`Yahoo Finance`), popular equities (`AAPL`, `MSFT`, `GOOGL`, `AMZN`, `TSLA`, `NVDA`, `META`, `NFLX`, `JPM`, `V`), previous close, open, day high/low, trading volume, timestamps/delay disclosure, and `1D / 5D / 1M / 6M / 1Y / 5Y` historical charts.
- **Cryptocurrency Module**: Real-time tracking for `BTC`, `ETH`, `SOL`, `BNB`, `XRP`, `DOGE`, `ADA`, `AVAX`, and searchable CoinGecko assets with **Binance WebSocket** streaming (`wss://stream.binance.com:9443`) + CoinGecko fallback for market capitalization.
- **Interactive Plotly.js Charts**: OHLC Candlestick & Line/Area charts, Volume subplot, hover crosshairs, scroll/box zoom, and toggleable `SMA 20`, `SMA 50`, and `EMA 20` moving-average overlays.
- **Persistent Watchlist & Price Alerts**: Save favorite stocks/cryptos and configure `above` / `below` target price alerts persisted in SQLite (`market_tracker.db`) and evaluated continuously on live ticks.
- **Market Analysis Workbench**: Multi-asset normalized percentage-return comparisons (Stocks vs. Crypto), annualized volatility, maximum drawdown, and moving-average crossover analysis.

---

## Project Architecture

```text
├── backend/                     # Python FastAPI Backend
│   ├── main.py                  # FastAPI REST endpoints & /ws/market WebSocket
│   ├── config.py                # Environment configuration & tracked asset lists
│   ├── database.py              # SQLAlchemy engine (SQLite default / MySQL portable)
│   ├── models.py                # ORM tables & Pydantic validation schemas
│   └── services/
│       ├── stocks.py            # Yahoo Finance (yfinance) quotes, search & history
│       ├── crypto.py            # Binance REST/WebSocket & CoinGecko integration
│       └── indicators.py        # Pandas & NumPy SMA 20, SMA 50, EMA 20 calculations
├── server/                      # Integrated Node.js + SQLite Runtime Bridge
│   ├── db.ts                    # Parameterized node:sqlite persistence
│   ├── indicators.ts            # Technical indicator calculations
│   └── marketData.ts            # Live Yahoo Finance, Binance WS & CoinGecko client
├── server.ts                    # Port 3000 HTTP/WS server & automatic FastAPI proxy
├── src/                         # React + TypeScript + Tailwind CSS Frontend
│   ├── components/              # PlotlyChart, Sparkline, AlertModal
│   ├── pages/                   # All 7 workspace views
│   ├── services/api.ts          # Typed REST client
│   └── types/market.ts          # Shared TypeScript interfaces
├── requirements.txt             # Python backend dependencies
├── package.json                 # Frontend & server dependencies
└── .env.example                 # Environment variable template
```

---

## Setup & Execution Instructions

### 1. Configure Environment Variables

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

Public Yahoo Finance, Binance, and CoinGecko endpoints work immediately without API keys. Optionally, add `COINGECKO_API_KEY` in `.env` for higher CoinGecko rate limits.

### 2. Run with Python FastAPI Backend + React Frontend (Recommended for Local Development)

**Terminal 1 — Start Python FastAPI Backend (Port 8000):**

```bash
python3 -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload
```

**Terminal 2 — Start Frontend & Proxy Server (Port 3000):**

```bash
npm install
npm run dev
```

When FastAPI is running on port `8000`, `server.ts` automatically detects `/api/health` and proxies all `/api/*` REST calls and `/ws/market` WebSocket connections directly to FastAPI.

### 3. Single-Command Execution (Node.js Integrated Engine)

If Python packages are not installed in the runtime environment, simply run:

```bash
npm install
npm run dev
```

`server.ts` starts on port `3000` with its built-in SQLite (`node:sqlite`) database, live Yahoo Finance / Binance / CoinGecko fetchers, and Binance WebSocket stream.

---

## Switching from SQLite to MySQL

The FastAPI backend uses SQLAlchemy in `backend/database.py`. To switch to MySQL:

1. Create a MySQL database named `market_tracker`.
2. Update `DATABASE_URL` in `.env`:
   ```env
   DATABASE_URL="mysql+pymysql://username:password@localhost:3306/market_tracker"
   ```
3. Start FastAPI (`uvicorn backend.main:app --port 8000`); SQLAlchemy automatically creates all required tables on startup.

---

## API Endpoints Reference

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Backend health check |
| `GET` | `/api/dashboard` | Aggregated market overview, gainers, losers, watchlist, alerts |
| `GET` | `/api/stocks` | Tracked popular stocks |
| `GET` | `/api/stocks/search?q=...` | Search stocks by ticker or company name |
| `GET` | `/api/stocks/{symbol}` | Latest stock quote details |
| `GET` | `/api/stocks/{symbol}/history?period=1M` | Historical OHLCV + SMA 20, SMA 50, EMA 20 |
| `GET` | `/api/crypto` | Live cryptocurrency quotes |
| `GET` | `/api/crypto/search?q=...` | Search cryptocurrencies |
| `GET` | `/api/crypto/{symbol}/history?period=1M` | Historical crypto OHLCV + technical indicators |
| `GET` | `/api/analysis/compare?symbols=AAPL,BTC&period=6M` | Multi-asset normalized comparison |
| `GET/POST/DELETE` | `/api/watchlist` | Manage persistent watchlist |
| `GET/POST/PATCH/DELETE` | `/api/alerts` | Create, acknowledge, and delete price alerts |
| `WS` | `/ws/market` | Real-time cryptocurrency ticks and triggered alert events |
=======
# PulseLedger-stock-crypto-tracker
PulseLedger is a real-time stock and cryptocurrency price tracking platform that provides live market updates, interactive charts, technical indicators, market analysis, and customizable price alerts. It helps users monitor financial markets, track stock and crypto performance, and make informed decisions through a unified dashboard.
>>>>>>> 91cfea1e7680463f2a51a2ba90d53cd5c66e6ca7
