import WebSocket from 'ws';
import { db } from './db.ts';
import type { CandlePoint } from './indicators.ts';

export interface AssetQuote {
  symbol: string;
  name: string;
  asset_type: 'stock' | 'crypto';
  sector?: string;
  binance_symbol?: string;
  coingecko_id?: string;
  price: number;
  previous_close: number;
  open: number;
  high: number;
  low: number;
  volume: number;
  change: number;
  change_pct: number;
  market_cap: number | null;
  currency: string;
  exchange: string;
  market_state?: string;
  data_status: string;
  source: string;
  timestamp: string;
  sparkline: number[];
}

export const POPULAR_STOCKS = [
  { symbol: 'AAPL', name: 'Apple Inc.', sector: 'Technology' },
  { symbol: 'MSFT', name: 'Microsoft Corporation', sector: 'Technology' },
  { symbol: 'GOOGL', name: 'Alphabet Inc.', sector: 'Communication Services' },
  { symbol: 'AMZN', name: 'Amazon.com Inc.', sector: 'Consumer Cyclical' },
  { symbol: 'TSLA', name: 'Tesla, Inc.', sector: 'Consumer Cyclical' },
  { symbol: 'NVDA', name: 'NVIDIA Corporation', sector: 'Technology' },
  { symbol: 'META', name: 'Meta Platforms, Inc.', sector: 'Communication Services' },
  { symbol: 'NFLX', name: 'Netflix, Inc.', sector: 'Communication Services' },
  { symbol: 'JPM', name: 'JPMorgan Chase & Co.', sector: 'Financial Services' },
  { symbol: 'V', name: 'Visa Inc.', sector: 'Financial Services' },
];

export const TRACKED_CRYPTOS = [
  { symbol: 'BTC', binance_symbol: 'BTCUSDT', coingecko_id: 'bitcoin', name: 'Bitcoin' },
  { symbol: 'ETH', binance_symbol: 'ETHUSDT', coingecko_id: 'ethereum', name: 'Ethereum' },
  { symbol: 'SOL', binance_symbol: 'SOLUSDT', coingecko_id: 'solana', name: 'Solana' },
  { symbol: 'BNB', binance_symbol: 'BNBUSDT', coingecko_id: 'binancecoin', name: 'Binance Coin' },
  { symbol: 'XRP', binance_symbol: 'XRPUSDT', coingecko_id: 'ripple', name: 'XRP' },
  { symbol: 'DOGE', binance_symbol: 'DOGEUSDT', coingecko_id: 'dogecoin', name: 'Dogecoin' },
  { symbol: 'ADA', binance_symbol: 'ADAUSDT', coingecko_id: 'cardano', name: 'Cardano' },
  { symbol: 'AVAX', binance_symbol: 'AVAXUSDT', coingecko_id: 'avalanche-2', name: 'Avalanche' },
];

const STOCK_PERIOD_MAP: Record<string, { range: string; interval: string }> = {
  '1D': { range: '1d', interval: '5m' },
  '5D': { range: '5d', interval: '15m' },
  '1M': { range: '1mo', interval: '1d' },
  '6M': { range: '6mo', interval: '1d' },
  '1Y': { range: '1y', interval: '1d' },
  '5Y': { range: '5y', interval: '1wk' },
};

const CRYPTO_PERIOD_MAP: Record<string, { interval: string; limit: number }> = {
  '1D': { interval: '5m', limit: 288 },
  '5D': { interval: '1h', limit: 120 },
  '1M': { interval: '4h', limit: 180 },
  '6M': { interval: '1d', limit: 180 },
  '1Y': { interval: '1d', limit: 365 },
  '5Y': { interval: '1w', limit: 260 },
};

const CACHE_TTL_MS = Number(process.env.MARKET_CACHE_TTL_SECONDS || '30') * 1000;
const stockCache = new Map<string, { quote: AssetQuote; ts: number }>();
const cryptoCache = new Map<string, AssetQuote>();
let cryptoCacheTs = 0;
const marketCapCache = new Map<string, number>();
const cryptoSparklineCache = new Map<string, number[]>();
let marketCapTs = 0;

export const SYMBOL_REGEX = /^[A-Za-z0-9.\-^=]{1,20}$/;

export function validateSymbol(raw: string): string | null {
  const cleaned = raw.trim().toUpperCase();
  if (!SYMBOL_REGEX.test(cleaned)) return null;
  return cleaned;
}

async function fetchJson(url: string, headers: Record<string, string> = {}, timeoutMs = 6000): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; PulseLedger/1.0)',
        Accept: 'application/json',
        ...headers,
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchStockQuote(symbol: string, force = false): Promise<AssetQuote | null> {
  const clean = validateSymbol(symbol);
  if (!clean) return null;

  const now = Date.now();
  const existing = stockCache.get(clean);
  if (!force && existing && now - existing.ts < CACHE_TTL_MS) {
    return existing.quote;
  }

  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(clean)}?range=5d&interval=1d`;
    const json = await fetchJson(url);
    const result = json?.chart?.result?.[0];
    if (!result) return existing?.quote ?? null;

    const meta = result.meta || {};
    const quoteBlock = result.indicators?.quote?.[0] || {};
    const closes: number[] = (quoteBlock.close || []).filter((v: unknown): v is number => typeof v === 'number');
    const opens: number[] = (quoteBlock.open || []).filter((v: unknown): v is number => typeof v === 'number');
    const highs: number[] = (quoteBlock.high || []).filter((v: unknown): v is number => typeof v === 'number');
    const lows: number[] = (quoteBlock.low || []).filter((v: unknown): v is number => typeof v === 'number');
    const vols: number[] = (quoteBlock.volume || []).filter((v: unknown): v is number => typeof v === 'number');

    const lastClose = closes.length ? closes[closes.length - 1] : Number(meta.regularMarketPrice || 0);
    const prevClose = Number(
      meta.chartPreviousClose ?? meta.previousClose ?? (closes.length > 1 ? closes[closes.length - 2] : lastClose)
    );
    const price = Number(meta.regularMarketPrice ?? lastClose);
    if (!price) return existing?.quote ?? null;

    const openPrice = Number(meta.regularMarketOpen ?? (opens.length ? opens[opens.length - 1] : price));
    const dayHigh = Number(meta.regularMarketDayHigh ?? (highs.length ? highs[highs.length - 1] : price));
    const dayLow = Number(meta.regularMarketDayLow ?? (lows.length ? lows[lows.length - 1] : price));
    const volume = Number(meta.regularMarketVolume ?? (vols.length ? vols[vols.length - 1] : 0));

    const known = POPULAR_STOCKS.find((s) => s.symbol === clean);
    const change = price - prevClose;
    const changePct = prevClose ? (change / prevClose) * 100 : 0;

    const marketState = String(meta.marketState || 'REGULAR');
    const isLiveSession = marketState === 'REGULAR';

    const quote: AssetQuote = {
      symbol: clean,
      name: known?.name || meta.shortName || meta.longName || clean,
      asset_type: 'stock',
      sector: known?.sector,
      price: Number(price.toFixed(4)),
      previous_close: Number(prevClose.toFixed(4)),
      open: Number(openPrice.toFixed(4)),
      high: Number(dayHigh.toFixed(4)),
      low: Number(dayLow.toFixed(4)),
      volume: Math.round(volume),
      change: Number(change.toFixed(4)),
      change_pct: Number(changePct.toFixed(2)),
      market_cap: null,
      currency: String(meta.currency || 'USD'),
      exchange: String(meta.fullExchangeName || meta.exchangeName || 'NASDAQ/NYSE'),
      market_state: marketState,
      data_status: isLiveSession
        ? 'Yahoo Finance · Regular Market (15m Delayed / Exchange Feed)'
        : `Yahoo Finance · Market ${marketState} (Last Close)`,
      source: 'Yahoo Finance',
      timestamp: meta.regularMarketTime
        ? new Date(Number(meta.regularMarketTime) * 1000).toISOString()
        : new Date().toISOString(),
      sparkline: closes.slice(-12).map((v) => Number(v.toFixed(2))),
    };

    stockCache.set(clean, { quote, ts: now });
    return quote;
  } catch {
    if (existing) {
      return {
        ...existing.quote,
        data_status: 'Cached Snapshot (External API Rate-Limited)',
      };
    }
    return null;
  }
}

export async function fetchPopularStocks(): Promise<AssetQuote[]> {
  const results = await Promise.all(POPULAR_STOCKS.map((s) => fetchStockQuote(s.symbol)));
  return results.filter((q): q is AssetQuote => q !== null);
}

export async function searchStocks(query: string): Promise<Array<{ symbol: string; name: string; exchange: string; asset_type: 'stock' }>> {
  const q = query.trim();
  if (!q) return [];

  try {
    const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=10&newsCount=0`;
    const json = await fetchJson(url, {}, 5000);
    const items = (json?.quotes || [])
      .filter((item: any) => ['EQUITY', 'ETF', 'INDEX'].includes(item.quoteType) && item.symbol)
      .map((item: any) => ({
        symbol: String(item.symbol).toUpperCase(),
        name: String(item.shortname || item.longname || item.symbol),
        exchange: String(item.exchDisp || item.exchange || 'Equity'),
        asset_type: 'stock' as const,
      }));
    if (items.length) return items;
  } catch {
    // Fallback to local tracked stock search
  }

  const lower = q.toLowerCase();
  return POPULAR_STOCKS.filter(
    (s) => s.symbol.toLowerCase().includes(lower) || s.name.toLowerCase().includes(lower)
  ).map((s) => ({
    symbol: s.symbol,
    name: s.name,
    exchange: 'US Equity',
    asset_type: 'stock' as const,
  }));
}

export async function fetchStockHistory(symbol: string, period = '1M'): Promise<{
  symbol: string;
  period: string;
  source: string;
  candles: CandlePoint[];
}> {
  const clean = validateSymbol(symbol);
  if (!clean) {
    return { symbol: '', period: period.toUpperCase(), source: 'Invalid Symbol', candles: [] };
  }
  const normalizedPeriod = period.toUpperCase();
  const cfg = STOCK_PERIOD_MAP[normalizedPeriod] || STOCK_PERIOD_MAP['1M'];
  let candles: CandlePoint[] = [];
  let source = 'Yahoo Finance Historical Feed';

  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(clean)}?range=${cfg.range}&interval=${cfg.interval}`;
    const json = await fetchJson(url, {}, 7000);
    const result = json?.chart?.result?.[0];
    const timestamps: number[] = result?.timestamp || [];
    const q = result?.indicators?.quote?.[0] || {};

    for (let i = 0; i < timestamps.length; i++) {
      const o = q.open?.[i];
      const h = q.high?.[i];
      const l = q.low?.[i];
      const c = q.close?.[i];
      const v = q.volume?.[i] ?? 0;
      if (typeof o === 'number' && typeof h === 'number' && typeof l === 'number' && typeof c === 'number') {
        candles.push({
          timestamp: new Date(timestamps[i] * 1000).toISOString(),
          open: Number(o.toFixed(4)),
          high: Number(h.toFixed(4)),
          low: Number(l.toFixed(4)),
          close: Number(c.toFixed(4)),
          volume: Number(v || 0),
        });
      }
    }

    if (candles.length) {
      db.prepare('DELETE FROM historical_prices WHERE symbol = ? AND asset_type = ? AND period = ?').run(
        clean,
        'stock',
        normalizedPeriod
      );
      const insertStmt = db.prepare(
        'INSERT INTO historical_prices (symbol, asset_type, period, timestamp, open, high, low, close, volume) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
      );
      for (const c of candles.slice(-220)) {
        insertStmt.run(clean, 'stock', normalizedPeriod, c.timestamp, c.open, c.high, c.low, c.close, c.volume);
      }
    }
  } catch {
    candles = [];
  }

  if (!candles.length) {
    const rows = db
      .prepare(
        'SELECT timestamp, open, high, low, close, volume FROM historical_prices WHERE symbol = ? AND asset_type = ? AND period = ? ORDER BY id ASC'
      )
      .all(clean, 'stock', normalizedPeriod) as unknown as CandlePoint[];
    if (rows.length) {
      source = 'SQLite Cached History (External API Unavailable)';
      candles = rows;
    }
  }

  return { symbol: clean, period: normalizedPeriod, source, candles };
}

async function refreshCoinGeckoMetadata(): Promise<void> {
  const now = Date.now();
  if (marketCapCache.size > 0 && now - marketCapTs < 120_000) return;

  const ids = TRACKED_CRYPTOS.map((c) => c.coingecko_id).join(',');
  const headers: Record<string, string> = {};
  if (process.env.COINGECKO_API_KEY) {
    headers['x-cg-demo-api-key'] = process.env.COINGECKO_API_KEY;
  }
  try {
    const data = await fetchJson(
      `https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${encodeURIComponent(ids)}&sparkline=true`,
      headers,
      6000
    );
    if (Array.isArray(data)) {
      for (const item of data) {
        const sym = String(item.symbol || '').toUpperCase();
        if (sym) {
          if (typeof item.market_cap === 'number') {
            marketCapCache.set(sym, item.market_cap);
          }
          const spark = item.sparkline_in_7d?.price;
          if (Array.isArray(spark) && spark.length) {
            cryptoSparklineCache.set(
              sym,
              spark.slice(-16).map((p: number) => Number(p.toFixed(4)))
            );
          }
        }
      }
      marketCapTs = now;
    }
  } catch {
    // Ignore CoinGecko rate limits gracefully
  }
}

export async function fetchAllCryptos(force = false): Promise<AssetQuote[]> {
  const now = Date.now();
  if (!force && cryptoCache.size > 0 && now - cryptoCacheTs < CACHE_TTL_MS) {
    return TRACKED_CRYPTOS.map((c) => cryptoCache.get(c.symbol)).filter((q): q is AssetQuote => Boolean(q));
  }

  await refreshCoinGeckoMetadata();

  try {
    const pairs = JSON.stringify(TRACKED_CRYPTOS.map((c) => c.binance_symbol));
    const url = `https://api.binance.com/api/v3/ticker/24hr?symbols=${encodeURIComponent(pairs)}`;
    const rows = await fetchJson(url, {}, 6000);
    if (Array.isArray(rows)) {
      const byPair = new Map<string, any>(rows.map((r) => [r.symbol, r]));
      const results: AssetQuote[] = [];
      for (const item of TRACKED_CRYPTOS) {
        const row = byPair.get(item.binance_symbol);
        if (!row) continue;
        const quote: AssetQuote = {
          symbol: item.symbol,
          name: item.name,
          asset_type: 'crypto',
          binance_symbol: item.binance_symbol,
          coingecko_id: item.coingecko_id,
          price: Number(row.lastPrice),
          previous_close: Number(row.prevClosePrice),
          open: Number(row.openPrice),
          high: Number(row.highPrice),
          low: Number(row.lowPrice),
          volume: Number(row.quoteVolume),
          change: Number(row.priceChange),
          change_pct: Number(Number(row.priceChangePercent).toFixed(2)),
          market_cap: marketCapCache.get(item.symbol) ?? null,
          currency: 'USD',
          exchange: 'Binance Spot',
          data_status: 'Live (Binance API & WebSocket)',
          source: 'Binance + CoinGecko',
          timestamp: new Date().toISOString(),
          sparkline: cryptoSparklineCache.get(item.symbol) ?? [],
        };
        cryptoCache.set(item.symbol, quote);
        results.push(quote);
      }
      if (results.length) {
        cryptoCacheTs = now;
        return results;
      }
    }
  } catch {
    // Fallback to CoinGecko REST API
  }

  try {
    const ids = TRACKED_CRYPTOS.map((c) => c.coingecko_id).join(',');
    const data = await fetchJson(
      `https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${encodeURIComponent(ids)}&sparkline=true`,
      {},
      7000
    );
    if (Array.isArray(data)) {
      const results: AssetQuote[] = [];
      for (const item of data) {
        const sym = String(item.symbol || '').toUpperCase();
        const price = Number(item.current_price || 0);
        const pct = Number(item.price_change_percentage_24h || 0);
        const quote: AssetQuote = {
          symbol: sym,
          name: String(item.name || sym),
          asset_type: 'crypto',
          coingecko_id: item.id,
          price,
          previous_close: pct !== -100 ? Number((price / (1 + pct / 100)).toFixed(6)) : price,
          open: price,
          high: Number(item.high_24h || price),
          low: Number(item.low_24h || price),
          volume: Number(item.total_volume || 0),
          change: Number(item.price_change_24h || 0),
          change_pct: Number(pct.toFixed(2)),
          market_cap: Number(item.market_cap || 0),
          currency: 'USD',
          exchange: 'CoinGecko Aggregated',
          data_status: 'Live Polling (CoinGecko Fallback)',
          source: 'CoinGecko API',
          timestamp: new Date().toISOString(),
          sparkline: Array.isArray(item.sparkline_in_7d?.price)
            ? item.sparkline_in_7d.price.slice(-16).map((p: number) => Number(p.toFixed(4)))
            : [],
        };
        cryptoCache.set(sym, quote);
        results.push(quote);
      }
      cryptoCacheTs = now;
      return results;
    }
  } catch {
    // Return cached values if both providers fail
  }

  return Array.from(cryptoCache.values()).map((q) => ({
    ...q,
    data_status: 'Cached Snapshot (API Rate-Limited)',
  }));
}

export async function fetchCryptoQuote(symbol: string): Promise<AssetQuote | null> {
  const clean = validateSymbol(symbol);
  if (!clean) return null;

  const list = await fetchAllCryptos();
  const found = list.find((c) => c.symbol === clean);
  if (found) return found;

  try {
    const pair = `${clean}USDT`;
    const row = await fetchJson(`https://api.binance.com/api/v3/ticker/24hr?symbol=${encodeURIComponent(pair)}`, {}, 5000);
    if (row && row.lastPrice) {
      return {
        symbol: clean,
        name: clean,
        asset_type: 'crypto',
        binance_symbol: pair,
        price: Number(row.lastPrice),
        previous_close: Number(row.prevClosePrice),
        open: Number(row.openPrice),
        high: Number(row.highPrice),
        low: Number(row.lowPrice),
        volume: Number(row.quoteVolume),
        change: Number(row.priceChange),
        change_pct: Number(Number(row.priceChangePercent).toFixed(2)),
        market_cap: marketCapCache.get(clean) ?? null,
        currency: 'USD',
        exchange: 'Binance Spot',
        data_status: 'Live (Binance API)',
        source: 'Binance',
        timestamp: new Date().toISOString(),
        sparkline: [],
      };
    }
  } catch {
    // Try CoinGecko single-coin search fallback
  }

  try {
    const search = await fetchJson(`https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(clean)}`, {}, 5000);
    const match = (search?.coins || []).find((c: any) => String(c.symbol).toUpperCase() === clean);
    if (match?.id) {
      const mkt = await fetchJson(
        `https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${encodeURIComponent(match.id)}&sparkline=true`,
        {},
        5000
      );
      const item = mkt?.[0];
      if (item) {
        const price = Number(item.current_price || 0);
        const pct = Number(item.price_change_percentage_24h || 0);
        return {
          symbol: clean,
          name: String(item.name || clean),
          asset_type: 'crypto',
          coingecko_id: item.id,
          price,
          previous_close: pct !== -100 ? Number((price / (1 + pct / 100)).toFixed(6)) : price,
          open: price,
          high: Number(item.high_24h || price),
          low: Number(item.low_24h || price),
          volume: Number(item.total_volume || 0),
          change: Number(item.price_change_24h || 0),
          change_pct: Number(pct.toFixed(2)),
          market_cap: Number(item.market_cap || 0),
          currency: 'USD',
          exchange: 'CoinGecko',
          data_status: 'Live (CoinGecko API)',
          source: 'CoinGecko',
          timestamp: new Date().toISOString(),
          sparkline: Array.isArray(item.sparkline_in_7d?.price)
            ? item.sparkline_in_7d.price.slice(-16).map((p: number) => Number(p.toFixed(4)))
            : [],
        };
      }
    }
  } catch {
    // Not found
  }

  return null;
}

export async function searchCryptos(query: string): Promise<Array<{ symbol: string; name: string; coingecko_id?: string; exchange: string; asset_type: 'crypto' }>> {
  const q = query.trim();
  if (!q) return [];
  const lower = q.toLowerCase();

  const matches = TRACKED_CRYPTOS.filter(
    (c) => c.symbol.toLowerCase().includes(lower) || c.name.toLowerCase().includes(lower)
  ).map((c) => ({
    symbol: c.symbol,
    name: c.name,
    coingecko_id: c.coingecko_id,
    exchange: 'Binance / CoinGecko',
    asset_type: 'crypto' as const,
  }));

  try {
    const json = await fetchJson(`https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(q)}`, {}, 5000);
    const seen = new Set(matches.map((m) => m.symbol));
    for (const coin of (json?.coins || []).slice(0, 10)) {
      const sym = String(coin.symbol || '').toUpperCase();
      if (sym && !seen.has(sym)) {
        seen.add(sym);
        matches.push({
          symbol: sym,
          name: String(coin.name || sym),
          coingecko_id: coin.id,
          exchange: 'CoinGecko',
          asset_type: 'crypto' as const,
        });
      }
    }
  } catch {
    // Use local tracked matches
  }
  return matches;
}

export async function fetchCryptoHistory(symbol: string, period = '1M'): Promise<{
  symbol: string;
  period: string;
  source: string;
  candles: CandlePoint[];
}> {
  const clean = validateSymbol(symbol);
  if (!clean) {
    return { symbol: '', period: period.toUpperCase(), source: 'Invalid Symbol', candles: [] };
  }
  const normalizedPeriod = period.toUpperCase();
  const cfg = CRYPTO_PERIOD_MAP[normalizedPeriod] || CRYPTO_PERIOD_MAP['1M'];
  const pair = `${clean}USDT`;
  let candles: CandlePoint[] = [];
  let source = 'Binance Klines API';

  try {
    const url = `https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(pair)}&interval=${cfg.interval}&limit=${cfg.limit}`;
    const rows = await fetchJson(url, {}, 7000);
    if (Array.isArray(rows)) {
      candles = rows.map((k: any[]) => ({
        timestamp: new Date(Number(k[0])).toISOString(),
        open: Number(k[1]),
        high: Number(k[2]),
        low: Number(k[3]),
        close: Number(k[4]),
        volume: Number(k[5]),
      }));
      if (candles.length) {
        db.prepare('DELETE FROM historical_prices WHERE symbol = ? AND asset_type = ? AND period = ?').run(
          clean,
          'crypto',
          normalizedPeriod
        );
        const insertStmt = db.prepare(
          'INSERT INTO historical_prices (symbol, asset_type, period, timestamp, open, high, low, close, volume) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
        );
        for (const c of candles.slice(-220)) {
          insertStmt.run(clean, 'crypto', normalizedPeriod, c.timestamp, c.open, c.high, c.low, c.close, c.volume);
        }
      }
    }
  } catch {
    candles = [];
  }

  if (!candles.length) {
    // Try CoinGecko OHLC fallback
    const tracked = TRACKED_CRYPTOS.find((c) => c.symbol === clean);
    if (tracked) {
      const daysMap: Record<string, string> = { '1D': '1', '5D': '7', '1M': '30', '6M': '180', '1Y': '365', '5Y': 'max' };
      const days = daysMap[normalizedPeriod] || '30';
      try {
        const ohlc = await fetchJson(
          `https://api.coingecko.com/api/v3/coins/${encodeURIComponent(tracked.coingecko_id)}/ohlc?vs_currency=usd&days=${days}`,
          {},
          6000
        );
        if (Array.isArray(ohlc) && ohlc.length) {
          source = 'CoinGecko OHLC Fallback';
          candles = ohlc.map((row: number[]) => ({
            timestamp: new Date(row[0]).toISOString(),
            open: Number(row[1]),
            high: Number(row[2]),
            low: Number(row[3]),
            close: Number(row[4]),
            volume: 0,
          }));
        }
      } catch {
        // Fall through to SQLite cache
      }
    }
  }

  if (!candles.length) {
    const rows = db
      .prepare(
        'SELECT timestamp, open, high, low, close, volume FROM historical_prices WHERE symbol = ? AND asset_type = ? AND period = ? ORDER BY id ASC'
      )
      .all(clean, 'crypto', normalizedPeriod) as unknown as CandlePoint[];
    if (rows.length) {
      source = 'SQLite Cached History (External API Unavailable)';
      candles = rows;
    }
  }

  return { symbol: clean, period: normalizedPeriod, source, candles };
}

export interface LiveTickPayload {
  type: 'crypto_tick';
  symbol: string;
  asset_type: 'crypto';
  price: number;
  open: number;
  high: number;
  low: number;
  volume: number;
  change: number;
  change_pct: number;
  timestamp: string;
}

export function startBinanceWebSocketStream(onTick: (tick: LiveTickPayload) => void): () => void {
  if (process.env.ENABLE_BINANCE_WS === 'false') {
    return () => {};
  }

  const streams = TRACKED_CRYPTOS.map((c) => `${c.binance_symbol.toLowerCase()}@miniTicker`).join('/');
  const wsUrl = `wss://stream.binance.com:9443/stream?streams=${streams}`;
  const pairToSymbol = new Map(TRACKED_CRYPTOS.map((c) => [c.binance_symbol, c.symbol]));

  let closed = false;
  let ws: WebSocket | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  const lastEmitBySymbol = new Map<string, number>();

  const connect = () => {
    if (closed) return;
    ws = new WebSocket(wsUrl);

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        const data = msg?.data;
        if (!data?.s) return;
        const symbol = pairToSymbol.get(data.s);
        if (!symbol) return;

        const now = Date.now();
        const last = lastEmitBySymbol.get(symbol) ?? 0;
        if (now - last < 800) return; // Throttle UI flood while keeping sub-second freshness
        lastEmitBySymbol.set(symbol, now);

        const price = Number(data.c);
        const open = Number(data.o);
        const high = Number(data.h);
        const low = Number(data.l);
        const volume = Number(data.q);
        const change = price - open;
        const changePct = open ? (change / open) * 100 : 0;

        const cached = cryptoCache.get(symbol);
        if (cached) {
          cached.price = price;
          cached.open = open;
          cached.high = high;
          cached.low = low;
          cached.volume = volume;
          cached.change = Number(change.toFixed(6));
          cached.change_pct = Number(changePct.toFixed(2));
          cached.data_status = 'Live (Binance WebSocket)';
          cached.timestamp = new Date().toISOString();
        }

        onTick({
          type: 'crypto_tick',
          symbol,
          asset_type: 'crypto',
          price,
          open,
          high,
          low,
          volume,
          change: Number(change.toFixed(6)),
          change_pct: Number(changePct.toFixed(2)),
          timestamp: new Date().toISOString(),
        });
      } catch {
        // Ignore malformed frame
      }
    });

    ws.on('error', () => {
      // Handled by close
    });

    ws.on('close', () => {
      if (!closed) {
        reconnectTimer = setTimeout(connect, 3500);
      }
    });
  };

  connect();

  return () => {
    closed = true;
    if (reconnectTimer) clearTimeout(reconnectTimer);
    ws?.close();
  };
}
