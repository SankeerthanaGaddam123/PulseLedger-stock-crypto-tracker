import type {
  AppSettings,
  AssetQuote,
  AssetType,
  ChartPeriod,
  ComparisonAsset,
  DashboardData,
  HistoryResponse,
  PriceAlert,
  SearchResult,
  SystemStatus,
  WatchlistItem,
} from '../types/market';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers || {}),
    },
    ...options,
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (body?.detail) message = String(body.detail);
    } catch {
      // keep status message
    }
    throw new Error(message);
  }

  return res.json() as Promise<T>;
}

export const marketApi = {
  getDashboard: () => request<DashboardData>('/api/dashboard'),

  getStocks: () => request<{ items: AssetQuote[] }>('/api/stocks'),
  searchStocks: (q: string) =>
    request<{ items: SearchResult[] }>(`/api/stocks/search?q=${encodeURIComponent(q)}`),
  getStockQuote: (symbol: string) =>
    request<AssetQuote>(`/api/stocks/${encodeURIComponent(symbol)}`),
  getStockHistory: (symbol: string, period: ChartPeriod) =>
    request<HistoryResponse>(
      `/api/stocks/${encodeURIComponent(symbol)}/history?period=${encodeURIComponent(period)}`
    ),

  getCryptos: () => request<{ items: AssetQuote[] }>('/api/crypto'),
  searchCryptos: (q: string) =>
    request<{ items: SearchResult[] }>(`/api/crypto/search?q=${encodeURIComponent(q)}`),
  getCryptoQuote: (symbol: string) =>
    request<AssetQuote>(`/api/crypto/${encodeURIComponent(symbol)}`),
  getCryptoHistory: (symbol: string, period: ChartPeriod) =>
    request<HistoryResponse>(
      `/api/crypto/${encodeURIComponent(symbol)}/history?period=${encodeURIComponent(period)}`
    ),

  compareAssets: (symbols: string[], period: ChartPeriod) =>
    request<{ period: string; assets: ComparisonAsset[] }>(
      `/api/analysis/compare?symbols=${encodeURIComponent(symbols.join(','))}&period=${encodeURIComponent(period)}`
    ),

  getWatchlist: () => request<{ items: WatchlistItem[] }>('/api/watchlist'),
  addToWatchlist: (payload: { symbol: string; name: string; asset_type: AssetType }) =>
    request<WatchlistItem>('/api/watchlist', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  removeFromWatchlist: (assetType: AssetType, symbol: string) =>
    request<{ removed: boolean }>(`/api/watchlist/${assetType}/${encodeURIComponent(symbol)}`, {
      method: 'DELETE',
    }),

  getAlerts: () => request<{ items: PriceAlert[] }>('/api/alerts'),
  createAlert: (payload: {
    symbol: string;
    name: string;
    asset_type: AssetType;
    condition: 'above' | 'below';
    target_price: number;
    reference_price?: number;
  }) =>
    request<PriceAlert>('/api/alerts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  acknowledgeAlert: (id: number) =>
    request<{ id: number; acknowledged: boolean }>(`/api/alerts/${id}/acknowledge`, {
      method: 'PATCH',
    }),
  deleteAlert: (id: number) =>
    request<{ deleted: boolean }>(`/api/alerts/${id}`, {
      method: 'DELETE',
    }),

  recordRecentView: (payload: { symbol: string; name: string; asset_type: AssetType }) =>
    request<{ recorded: boolean }>('/api/recent', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getSettings: () => request<AppSettings>('/api/settings'),
  updateSettings: (payload: Partial<AppSettings>) =>
    request<AppSettings>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  getSystemStatus: () => request<SystemStatus>('/api/system/status'),
};
