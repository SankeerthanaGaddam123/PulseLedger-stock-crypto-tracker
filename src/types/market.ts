export type AssetType = 'stock' | 'crypto';

export type ChartPeriod = '1D' | '5D' | '1M' | '6M' | '1Y' | '5Y';

export type ChartMode = 'candlestick' | 'line';

export type PageId =
  | 'dashboard'
  | 'stocks'
  | 'crypto'
  | 'watchlist'
  | 'alerts'
  | 'analysis'
  | 'settings';

export interface AssetQuote {
  symbol: string;
  name: string;
  asset_type: AssetType;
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

export interface SearchResult {
  symbol: string;
  name: string;
  exchange: string;
  asset_type: AssetType;
  coingecko_id?: string;
}

export interface IndicatorPoint {
  timestamp: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  sma20: number | null;
  sma50: number | null;
  ema20: number | null;
  normalized_return_pct: number;
}

export interface IndicatorSummary {
  latest_close: number | null;
  sma20: number | null;
  sma50: number | null;
  ema20: number | null;
  period_return_pct: number;
  volatility_pct: number;
  max_drawdown_pct: number;
  trend: 'Bullish' | 'Bearish' | 'Neutral';
}

export interface HistoryResponse {
  symbol: string;
  asset_type: AssetType;
  period: string;
  source: string;
  series: IndicatorPoint[];
  summary: IndicatorSummary;
}

export interface WatchlistItem {
  id: number;
  symbol: string;
  name: string;
  asset_type: AssetType;
  added_at: string;
  quote: AssetQuote | null;
}

export interface PriceAlert {
  id: number;
  symbol: string;
  name: string;
  asset_type: AssetType;
  condition: 'above' | 'below';
  target_price: number;
  reference_price: number | null;
  is_triggered: boolean;
  acknowledged: boolean;
  triggered_price: number | null;
  triggered_at: string | null;
  created_at: string;
}

export interface RecentlyViewedItem {
  symbol: string;
  name: string;
  asset_type: AssetType;
  viewed_at: string;
  quote: AssetQuote | null;
}

export interface DashboardData {
  counts: {
    tracked_stocks: number;
    tracked_cryptos: number;
    advancers: number;
    decliners: number;
    active_alerts: number;
    triggered_alerts: number;
  };
  stocks: AssetQuote[];
  cryptos: AssetQuote[];
  top_gainers: AssetQuote[];
  top_losers: AssetQuote[];
  watchlist: WatchlistItem[];
  recently_viewed: RecentlyViewedItem[];
  triggered_alerts: PriceAlert[];
  timestamp: string;
}

export interface ComparisonAsset {
  symbol: string;
  asset_type: AssetType;
  source: string;
  series: IndicatorPoint[];
  summary: IndicatorSummary;
}

export interface AppSettings {
  refresh_interval_seconds: string;
  enable_websocket: string;
  default_chart_type: ChartMode;
  default_indicators: string;
  preferred_currency: string;
}

export interface SystemStatus {
  runtime_mode: string;
  database_engine: string;
  database_path: string;
  database_size_kb: number;
  cached_candles_count: number;
  watchlist_count: number;
  alerts_count: number;
  websocket_clients: number;
  binance_stream_active: boolean;
  providers: {
    stocks: string;
    crypto: string;
  };
  env_keys_configured: {
    coingecko_api_key: boolean;
    alpha_vantage_api_key: boolean;
    finnhub_api_key: boolean;
  };
}

export interface LiveTickMessage {
  type: 'crypto_tick' | 'alert_triggered' | 'connected';
  symbol?: string;
  asset_type?: AssetType;
  price?: number;
  open?: number;
  high?: number;
  low?: number;
  volume?: number;
  change?: number;
  change_pct?: number;
  timestamp?: string;
  alert_id?: number;
  name?: string;
  condition?: 'above' | 'below';
  target_price?: number;
  triggered_price?: number;
  triggered_at?: string;
}
