import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import httpProxy from 'http-proxy';
import { WebSocketServer, WebSocket } from 'ws';
import { db, getDbPath, initDatabase } from './server/db.ts';
import { computeIndicators } from './server/indicators.ts';
import {
  POPULAR_STOCKS,
  TRACKED_CRYPTOS,
  fetchAllCryptos,
  fetchCryptoHistory,
  fetchCryptoQuote,
  fetchPopularStocks,
  fetchStockHistory,
  fetchStockQuote,
  searchCryptos,
  searchStocks,
  startBinanceWebSocketStream,
  validateSymbol,
} from './server/marketData.ts';

const PORT = Number(process.env.PORT || 3000);
const FASTAPI_TARGET = process.env.BACKEND_URL || 'http://127.0.0.1:8000';
const isProd = process.env.NODE_ENV === 'production';

async function isFastApiReachable(): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1200);
    const res = await fetch(`${FASTAPI_TARGET}/api/health`, { signal: controller.signal });
    clearTimeout(timer);
    return res.ok;
  } catch {
    return false;
  }
}

interface AlertRow {
  id: number;
  symbol: string;
  name: string;
  asset_type: 'stock' | 'crypto';
  condition: 'above' | 'below';
  target_price: number;
  reference_price: number | null;
  is_triggered: number;
  acknowledged: number;
  triggered_price: number | null;
  triggered_at: string | null;
  created_at: string;
}

function evaluateAlerts(symbol: string, assetType: string, price: number): Array<Record<string, unknown>> {
  const rows = db
    .prepare(
      'SELECT * FROM price_alerts WHERE symbol = ? AND asset_type = ? AND is_triggered = 0'
    )
    .all(symbol.toUpperCase(), assetType) as unknown as AlertRow[];

  const triggered: Array<Record<string, unknown>> = [];
  const now = new Date().toISOString();
  const updateStmt = db.prepare(
    'UPDATE price_alerts SET is_triggered = 1, triggered_price = ?, triggered_at = ? WHERE id = ?'
  );

  for (const row of rows) {
    const hit =
      (row.condition === 'above' && price >= row.target_price) ||
      (row.condition === 'below' && price <= row.target_price);
    if (hit) {
      updateStmt.run(price, now, row.id);
      triggered.push({
        type: 'alert_triggered',
        alert_id: row.id,
        symbol: row.symbol,
        name: row.name,
        asset_type: row.asset_type,
        condition: row.condition,
        target_price: row.target_price,
        triggered_price: price,
        triggered_at: now,
      });
    }
  }
  return triggered;
}

async function startServer() {
  initDatabase();

  const app = express();
  app.use(express.json({ limit: '1mb' }));

  const useExternalFastApi = await isFastApiReachable();
  const httpServer = http.createServer(app);

  if (useExternalFastApi) {
    const proxy = httpProxy.createProxyServer({
      target: FASTAPI_TARGET,
      ws: true,
      changeOrigin: true,
    });

    proxy.on('error', (_err, _req, res) => {
      if (res && 'writeHead' in res && !res.headersSent) {
        res.writeHead(502, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ detail: 'FastAPI upstream unavailable' }));
      }
    });

    app.use('/api', (req, res) => {
      req.url = `/api${req.url}`;
      proxy.web(req, res);
    });

    httpServer.on('upgrade', (req, socket, head) => {
      if (req.url?.startsWith('/ws/')) {
        proxy.ws(req, socket, head);
      }
    });
    console.log(`[server] Proxying /api and /ws to FastAPI at ${FASTAPI_TARGET}`);
  } else {
    const clients = new Set<WebSocket>();
    const wss = new WebSocketServer({ noServer: true });
    let binanceConnected = false;

    const broadcast = (payload: unknown) => {
      const msg = JSON.stringify(payload);
      for (const client of clients) {
        if (client.readyState === WebSocket.OPEN) {
          client.send(msg);
        }
      }
    };

    wss.on('connection', (ws) => {
      clients.add(ws);
      ws.send(
        JSON.stringify({
          type: 'connected',
          stream: 'binance_ws',
          message: 'Connected to PulseLedger real-time market WebSocket',
          timestamp: new Date().toISOString(),
        })
      );
      ws.on('close', () => clients.delete(ws));
      ws.on('error', () => clients.delete(ws));
    });

    httpServer.on('upgrade', (req, socket, head) => {
      const urlPath = (req.url || '').split('?')[0];
      if (urlPath === '/ws/market') {
        wss.handleUpgrade(req, socket, head, (ws) => {
          wss.emit('connection', ws, req);
        });
      }
    });

    startBinanceWebSocketStream((tick) => {
      binanceConnected = true;
      broadcast(tick);
      const events = evaluateAlerts(tick.symbol, tick.asset_type, tick.price);
      for (const ev of events) {
        broadcast(ev);
      }
    });

    // REST API Routes
    app.get('/api/health', (_req, res) => {
      res.json({
        status: 'ok',
        backend: 'PulseLedger API Engine (FastAPI-compatible)',
        binance_ws_active: binanceConnected,
        timestamp: new Date().toISOString(),
      });
    });

    app.get('/api/system/status', (_req, res) => {
      const histCount = (db.prepare('SELECT COUNT(*) as c FROM historical_prices').get() as { c: number }).c;
      const watchCount = (db.prepare('SELECT COUNT(*) as c FROM watchlist_items').get() as { c: number }).c;
      const alertCount = (db.prepare('SELECT COUNT(*) as c FROM price_alerts').get() as { c: number }).c;
      let dbSizeBytes = 0;
      try {
        dbSizeBytes = fs.statSync(getDbPath()).size;
      } catch {
        dbSizeBytes = 0;
      }
      res.json({
        runtime_mode: 'Integrated Node + SQLite Engine (FastAPI Schema Parity)',
        database_engine: 'SQLite (WAL Mode, MySQL-portable schema)',
        database_path: path.basename(getDbPath()),
        database_size_kb: Number((dbSizeBytes / 1024).toFixed(1)),
        cached_candles_count: histCount,
        watchlist_count: watchCount,
        alerts_count: alertCount,
        websocket_clients: clients.size,
        binance_stream_active: binanceConnected,
        providers: {
          stocks: 'Yahoo Finance (yfinance / v8 chart API)',
          crypto: 'Binance Spot REST + WebSocket / CoinGecko API',
        },
        env_keys_configured: {
          coingecko_api_key: Boolean(process.env.COINGECKO_API_KEY),
          alpha_vantage_api_key: Boolean(process.env.ALPHA_VANTAGE_API_KEY),
          finnhub_api_key: Boolean(process.env.FINNHUB_API_KEY),
        },
      });
    });

    app.get('/api/dashboard', async (_req, res) => {
      try {
        const [stocks, cryptos] = await Promise.all([fetchPopularStocks(), fetchAllCryptos()]);
        const combined = [...stocks, ...cryptos];

        for (const asset of combined) {
          const events = evaluateAlerts(asset.symbol, asset.asset_type, asset.price);
          for (const ev of events) broadcast(ev);
        }

        const sorted = [...combined].sort((a, b) => b.change_pct - a.change_pct);
        const topGainers = sorted.filter((a) => a.change_pct >= 0).slice(0, 5);
        const topLosers = [...sorted].reverse().filter((a) => a.change_pct < 0).slice(0, 5);

        const priceMap = new Map(combined.map((a) => [`${a.asset_type}:${a.symbol}`, a]));

        const watchRows = db
          .prepare('SELECT id, symbol, name, asset_type, added_at FROM watchlist_items ORDER BY id DESC')
          .all() as Array<{ id: number; symbol: string; name: string; asset_type: 'stock' | 'crypto'; added_at: string }>;

        const watchlist = await Promise.all(
          watchRows.map(async (w) => {
            let quote = priceMap.get(`${w.asset_type}:${w.symbol}`) ?? null;
            if (!quote) {
              quote =
                w.asset_type === 'stock'
                  ? await fetchStockQuote(w.symbol)
                  : await fetchCryptoQuote(w.symbol);
            }
            return { ...w, quote };
          })
        );

        const recentRows = db
          .prepare('SELECT symbol, name, asset_type, viewed_at FROM recently_viewed ORDER BY viewed_at DESC LIMIT 6')
          .all() as Array<{ symbol: string; name: string; asset_type: 'stock' | 'crypto'; viewed_at: string }>;

        const recentlyViewed = recentRows.map((r) => ({
          ...r,
          quote: priceMap.get(`${r.asset_type}:${r.symbol}`) ?? null,
        }));

        const alerts = db
          .prepare('SELECT * FROM price_alerts ORDER BY id DESC')
          .all() as unknown as AlertRow[];

        const triggeredAlerts = alerts
          .filter((a) => a.is_triggered === 1 && a.acknowledged === 0)
          .map((a) => ({
            id: a.id,
            symbol: a.symbol,
            name: a.name,
            asset_type: a.asset_type,
            condition: a.condition,
            target_price: a.target_price,
            triggered_price: a.triggered_price,
            triggered_at: a.triggered_at,
            acknowledged: Boolean(a.acknowledged),
          }));

        const advancers = combined.filter((a) => a.change_pct >= 0).length;
        const decliners = combined.length - advancers;

        res.json({
          counts: {
            tracked_stocks: POPULAR_STOCKS.length,
            tracked_cryptos: TRACKED_CRYPTOS.length,
            advancers,
            decliners,
            active_alerts: alerts.filter((a) => a.is_triggered === 0).length,
            triggered_alerts: triggeredAlerts.length,
          },
          stocks,
          cryptos,
          top_gainers: topGainers,
          top_losers: topLosers,
          watchlist,
          recently_viewed: recentlyViewed,
          triggered_alerts: triggeredAlerts,
          timestamp: new Date().toISOString(),
        });
      } catch (err) {
        res.status(502).json({ detail: 'Failed to aggregate dashboard market data.' });
      }
    });

    app.get('/api/stocks', async (_req, res) => {
      const items = await fetchPopularStocks();
      res.json({ items });
    });

    app.get('/api/stocks/search', async (req, res) => {
      const q = String(req.query.q || '').trim();
      if (!q) return res.json({ items: [] });
      const items = await searchStocks(q);
      res.json({ items });
    });

    app.get('/api/stocks/:symbol', async (req, res) => {
      const clean = validateSymbol(req.params.symbol);
      if (!clean) return res.status(400).json({ detail: 'Invalid stock ticker format.' });
      const quote = await fetchStockQuote(clean, true);
      if (!quote) {
        return res.status(404).json({ detail: `Ticker '${clean}' was not found or Yahoo Finance is unavailable.` });
      }
      const events = evaluateAlerts(quote.symbol, 'stock', quote.price);
      for (const ev of events) broadcast(ev);
      res.json(quote);
    });

    app.get('/api/stocks/:symbol/history', async (req, res) => {
      const clean = validateSymbol(req.params.symbol);
      if (!clean) return res.status(400).json({ detail: 'Invalid stock ticker format.' });
      const period = String(req.query.period || '1M').toUpperCase();
      const raw = await fetchStockHistory(clean, period);
      if (!raw.candles.length) {
        return res.status(404).json({ detail: `No historical data available for '${clean}'.` });
      }
      const indicators = computeIndicators(raw.candles);
      res.json({
        symbol: raw.symbol,
        asset_type: 'stock',
        period: raw.period,
        source: raw.source,
        series: indicators.series,
        summary: indicators.summary,
      });
    });

    app.get('/api/crypto', async (_req, res) => {
      const items = await fetchAllCryptos();
      res.json({ items });
    });

    app.get('/api/crypto/search', async (req, res) => {
      const q = String(req.query.q || '').trim();
      if (!q) return res.json({ items: [] });
      const items = await searchCryptos(q);
      res.json({ items });
    });

    app.get('/api/crypto/:symbol', async (req, res) => {
      const clean = validateSymbol(req.params.symbol);
      if (!clean) return res.status(400).json({ detail: 'Invalid cryptocurrency symbol.' });
      const quote = await fetchCryptoQuote(clean);
      if (!quote) {
        return res.status(404).json({ detail: `Cryptocurrency '${clean}' was not found.` });
      }
      const events = evaluateAlerts(quote.symbol, 'crypto', quote.price);
      for (const ev of events) broadcast(ev);
      res.json(quote);
    });

    app.get('/api/crypto/:symbol/history', async (req, res) => {
      const clean = validateSymbol(req.params.symbol);
      if (!clean) return res.status(400).json({ detail: 'Invalid cryptocurrency symbol.' });
      const period = String(req.query.period || '1M').toUpperCase();
      const raw = await fetchCryptoHistory(clean, period);
      if (!raw.candles.length) {
        return res.status(404).json({ detail: `No historical data available for '${clean}'.` });
      }
      const indicators = computeIndicators(raw.candles);
      res.json({
        symbol: raw.symbol,
        asset_type: 'crypto',
        period: raw.period,
        source: raw.source,
        series: indicators.series,
        summary: indicators.summary,
      });
    });

    app.get('/api/indicators/:assetType/:symbol', async (req, res) => {
      const assetType = req.params.assetType;
      const clean = validateSymbol(req.params.symbol);
      if (!clean || (assetType !== 'stock' && assetType !== 'crypto')) {
        return res.status(400).json({ detail: 'Invalid asset type or symbol.' });
      }
      const period = String(req.query.period || '6M').toUpperCase();
      const raw =
        assetType === 'stock'
          ? await fetchStockHistory(clean, period)
          : await fetchCryptoHistory(clean, period);
      const indicators = computeIndicators(raw.candles);
      res.json({
        symbol: clean,
        asset_type: assetType,
        period,
        source: raw.source,
        ...indicators,
      });
    });

    app.get('/api/analysis/compare', async (req, res) => {
      const symbolsParam = String(req.query.symbols || 'AAPL,MSFT,BTC,ETH');
      const period = String(req.query.period || '6M').toUpperCase();
      const cryptoSet = new Set(TRACKED_CRYPTOS.map((c) => c.symbol));
      const requested = symbolsParam
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean)
        .slice(0, 4);

      const assets = await Promise.all(
        requested.map(async (item) => {
          let assetType: 'stock' | 'crypto' = 'stock';
          let sym = item;
          if (item.includes(':')) {
            const [t, s] = item.split(':', 2);
            assetType = t.toLowerCase() === 'crypto' ? 'crypto' : 'stock';
            sym = s;
          } else if (cryptoSet.has(sym)) {
            assetType = 'crypto';
          }
          const clean = validateSymbol(sym);
          if (!clean) return null;
          const raw =
            assetType === 'crypto'
              ? await fetchCryptoHistory(clean, period)
              : await fetchStockHistory(clean, period);
          if (!raw.candles.length) return null;
          const ind = computeIndicators(raw.candles);
          return {
            symbol: clean,
            asset_type: assetType,
            source: raw.source,
            series: ind.series,
            summary: ind.summary,
          };
        })
      );

      res.json({
        period,
        assets: assets.filter(Boolean),
      });
    });

    app.get('/api/watchlist', async (_req, res) => {
      const rows = db
        .prepare('SELECT id, symbol, name, asset_type, added_at FROM watchlist_items ORDER BY id DESC')
        .all() as Array<{ id: number; symbol: string; name: string; asset_type: 'stock' | 'crypto'; added_at: string }>;

      const [stocks, cryptos] = await Promise.all([fetchPopularStocks(), fetchAllCryptos()]);
      const stockMap = new Map(stocks.map((s) => [s.symbol, s]));
      const cryptoMap = new Map(cryptos.map((c) => [c.symbol, c]));

      const items = await Promise.all(
        rows.map(async (w) => {
          let quote = w.asset_type === 'stock' ? stockMap.get(w.symbol) : cryptoMap.get(w.symbol);
          if (!quote) {
            quote =
              (w.asset_type === 'stock'
                ? await fetchStockQuote(w.symbol)
                : await fetchCryptoQuote(w.symbol)) ?? undefined;
          }
          return { ...w, quote: quote ?? null };
        })
      );
      res.json({ items });
    });

    app.post('/api/watchlist', (req, res) => {
      const clean = validateSymbol(String(req.body?.symbol || ''));
      const name = String(req.body?.name || clean || '').trim().slice(0, 128);
      const assetType = req.body?.asset_type;
      if (!clean || !name || (assetType !== 'stock' && assetType !== 'crypto')) {
        return res.status(400).json({ detail: 'Valid symbol, name, and asset_type are required.' });
      }

      const existing = db
        .prepare('SELECT id, symbol, name, asset_type, added_at FROM watchlist_items WHERE symbol = ? AND asset_type = ?')
        .get(clean, assetType);
      if (existing) return res.json(existing);

      const info = db
        .prepare('INSERT INTO watchlist_items (symbol, name, asset_type) VALUES (?, ?, ?)')
        .run(clean, name, assetType);
      const created = db
        .prepare('SELECT id, symbol, name, asset_type, added_at FROM watchlist_items WHERE id = ?')
        .get(info.lastInsertRowid);
      res.status(201).json(created);
    });

    app.delete('/api/watchlist/:assetType/:symbol', (req, res) => {
      const assetType = req.params.assetType;
      const clean = validateSymbol(req.params.symbol);
      if (!clean || (assetType !== 'stock' && assetType !== 'crypto')) {
        return res.status(400).json({ detail: 'Invalid asset_type or symbol.' });
      }
      const result = db
        .prepare('DELETE FROM watchlist_items WHERE symbol = ? AND asset_type = ?')
        .run(clean, assetType);
      if (result.changes === 0) {
        return res.status(404).json({ detail: 'Watchlist item not found.' });
      }
      res.json({ removed: true, symbol: clean });
    });

    app.get('/api/alerts', (_req, res) => {
      const rows = db.prepare('SELECT * FROM price_alerts ORDER BY id DESC').all() as unknown as AlertRow[];
      res.json({
        items: rows.map((a) => ({
          ...a,
          is_triggered: Boolean(a.is_triggered),
          acknowledged: Boolean(a.acknowledged),
        })),
      });
    });

    app.post('/api/alerts', async (req, res) => {
      const clean = validateSymbol(String(req.body?.symbol || ''));
      const name = String(req.body?.name || clean || '').trim().slice(0, 128);
      const assetType = req.body?.asset_type;
      const condition = req.body?.condition;
      const targetPrice = Number(req.body?.target_price);
      const refPrice = req.body?.reference_price != null ? Number(req.body.reference_price) : null;

      if (
        !clean ||
        !name ||
        (assetType !== 'stock' && assetType !== 'crypto') ||
        (condition !== 'above' && condition !== 'below') ||
        !Number.isFinite(targetPrice) ||
        targetPrice <= 0
      ) {
        return res.status(400).json({ detail: 'Invalid alert parameters.' });
      }

      const info = db
        .prepare(
          'INSERT INTO price_alerts (symbol, name, asset_type, condition, target_price, reference_price) VALUES (?, ?, ?, ?, ?, ?)'
        )
        .run(clean, name, assetType, condition, targetPrice, refPrice);

      // Immediately evaluate against current price if reference price is already past threshold
      if (refPrice && Number.isFinite(refPrice)) {
        const events = evaluateAlerts(clean, assetType, refPrice);
        for (const ev of events) broadcast(ev);
      }

      const row = db
        .prepare('SELECT * FROM price_alerts WHERE id = ?')
        .get(info.lastInsertRowid) as unknown as AlertRow;
      res.status(201).json({
        ...row,
        is_triggered: Boolean(row.is_triggered),
        acknowledged: Boolean(row.acknowledged),
      });
    });

    app.patch('/api/alerts/:id/acknowledge', (req, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ detail: 'Invalid alert id.' });
      }
      const result = db.prepare('UPDATE price_alerts SET acknowledged = 1 WHERE id = ?').run(id);
      if (result.changes === 0) return res.status(404).json({ detail: 'Alert not found.' });
      res.json({ id, acknowledged: true });
    });

    app.delete('/api/alerts/:id', (req, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ detail: 'Invalid alert id.' });
      }
      const result = db.prepare('DELETE FROM price_alerts WHERE id = ?').run(id);
      if (result.changes === 0) return res.status(404).json({ detail: 'Alert not found.' });
      res.json({ deleted: true, id });
    });

    app.post('/api/recent', (req, res) => {
      const clean = validateSymbol(String(req.body?.symbol || ''));
      const name = String(req.body?.name || clean || '').trim().slice(0, 128);
      const assetType = req.body?.asset_type;
      if (!clean || !name || (assetType !== 'stock' && assetType !== 'crypto')) {
        return res.status(400).json({ detail: 'Invalid recently viewed payload.' });
      }
      db.prepare(
        `INSERT INTO recently_viewed (symbol, name, asset_type, viewed_at)
         VALUES (?, ?, ?, datetime('now'))
         ON CONFLICT(symbol, asset_type) DO UPDATE SET name = excluded.name, viewed_at = datetime('now')`
      ).run(clean, name, assetType);
      res.json({ recorded: true });
    });

    app.get('/api/settings', (_req, res) => {
      const rows = db.prepare('SELECT key, value FROM app_settings').all() as Array<{ key: string; value: string }>;
      const result: Record<string, string> = {};
      for (const r of rows) result[r.key] = r.value;
      res.json(result);
    });

    app.put('/api/settings', (req, res) => {
      const allowed = new Set([
        'refresh_interval_seconds',
        'enable_websocket',
        'default_chart_type',
        'default_indicators',
        'preferred_currency',
      ]);
      const upsert = db.prepare(
        `INSERT INTO app_settings (key, value, updated_at)
         VALUES (?, ?, datetime('now'))
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
      );
      for (const [k, v] of Object.entries(req.body || {})) {
        if (allowed.has(k) && v !== undefined && v !== null) {
          upsert.run(k, String(v).slice(0, 128));
        }
      }
      const rows = db.prepare('SELECT key, value FROM app_settings').all() as Array<{ key: string; value: string }>;
      const result: Record<string, string> = {};
      for (const r of rows) result[r.key] = r.value;
      res.json(result);
    });
  }

  if (isProd) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`PulseLedger server running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
