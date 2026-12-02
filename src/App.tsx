import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  Bitcoin,
  CandlestickChart,
  LayoutDashboard,
  Menu,
  RefreshCw,
  Settings,
  Star,
  X,
} from 'lucide-react';
import { marketApi } from './services/api';
import type {
  AppSettings,
  AssetQuote,
  AssetType,
  DashboardData,
  LiveTickMessage,
  PageId,
  PriceAlert,
  WatchlistItem,
} from './types/market';
import { formatPrice } from './utils/format';
import { AlertModal } from './components/AlertModal';
import { DashboardPage } from './pages/DashboardPage';
import { StocksPage } from './pages/StocksPage';
import { CryptoPage } from './pages/CryptoPage';
import { WatchlistPage } from './pages/WatchlistPage';
import { AlertsPage } from './pages/AlertsPage';
import { AnalysisPage } from './pages/AnalysisPage';
import { SettingsPage } from './pages/SettingsPage';

const NAV_ITEMS: Array<{ id: PageId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'stocks', label: 'Stock Market', icon: CandlestickChart },
  { id: 'crypto', label: 'Cryptocurrency', icon: Bitcoin },
  { id: 'watchlist', label: 'Watchlist', icon: Star },
  { id: 'alerts', label: 'Price Alerts', icon: Bell },
  { id: 'analysis', label: 'Market Analysis', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const PAGE_TITLES: Record<PageId, string> = {
  dashboard: 'Market Overview',
  stocks: 'Stock Market Terminal',
  crypto: 'Cryptocurrency Desk',
  watchlist: 'Saved Watchlist',
  alerts: 'Price Alerts & Triggers',
  analysis: 'Comparative Market Analysis',
  settings: 'Platform Settings & Diagnostics',
};

export default function App() {
  const [activePage, setActivePage] = useState<PageId>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [selectedStockSymbol, setSelectedStockSymbol] = useState('AAPL');
  const [selectedCryptoSymbol, setSelectedCryptoSymbol] = useState('BTC');

  const [dashboardData, setDashboardData] = useState<DashboardData | null>(null);
  const [dashboardLoading, setDashboardLoading] = useState(true);
  const [dashboardError, setDashboardError] = useState<string | null>(null);

  const [stocks, setStocks] = useState<AssetQuote[]>([]);
  const [cryptos, setCryptos] = useState<AssetQuote[]>([]);
  const [watchlist, setWatchlist] = useState<WatchlistItem[]>([]);
  const [alerts, setAlerts] = useState<PriceAlert[]>([]);
  const [settings, setSettings] = useState<AppSettings>({
    refresh_interval_seconds: '30',
    enable_websocket: 'true',
    default_chart_type: 'candlestick',
    default_indicators: 'sma20,sma50,ema20',
    preferred_currency: 'USD',
  });

  const [wsConnected, setWsConnected] = useState(false);
  const [tickDirections, setTickDirections] = useState<Record<string, 'up' | 'down' | undefined>>({});
  const [liveAlertBanner, setLiveAlertBanner] = useState<string | null>(null);
  const [alertModalAsset, setAlertModalAsset] = useState<{
    symbol: string;
    name: string;
    asset_type: AssetType;
    price: number;
  } | null>(null);

  const prevCryptoPricesRef = useRef<Record<string, number>>({});

  const loadAllData = useCallback(async () => {
    setDashboardLoading(true);
    setDashboardError(null);
    try {
      const [dash, watchRes, alertsRes, settingsRes] = await Promise.all([
        marketApi.getDashboard(),
        marketApi.getWatchlist(),
        marketApi.getAlerts(),
        marketApi.getSettings(),
      ]);
      setDashboardData(dash);
      setStocks(dash.stocks);
      setCryptos(dash.cryptos);
      for (const c of dash.cryptos) {
        prevCryptoPricesRef.current[c.symbol] = c.price;
      }
      setWatchlist(watchRes.items);
      setAlerts(alertsRes.items);
      setSettings(settingsRes);
    } catch (err: any) {
      setDashboardError(err?.message || 'Unable to connect to market backend.');
    } finally {
      setDashboardLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAllData();
  }, [loadAllData]);

  // Periodic Stock / Dashboard refresh based on user setting
  useEffect(() => {
    const secs = Number(settings.refresh_interval_seconds);
    if (!Number.isFinite(secs) || secs <= 0) return;
    const interval = setInterval(() => {
      marketApi
        .getDashboard()
        .then((dash) => {
          setDashboardData(dash);
          setStocks(dash.stocks);
          // Preserve faster WebSocket crypto prices if connected, otherwise update
          setCryptos((prev) => (wsConnected && prev.length ? prev : dash.cryptos));
        })
        .catch(() => {
          // Keep last valid snapshot silently on background refresh failure
        });
    }, secs * 1000);
    return () => clearInterval(interval);
  }, [settings.refresh_interval_seconds, wsConnected]);

  // Real-time WebSocket subscription for live crypto ticks & instant triggered alerts
  useEffect(() => {
    if (settings.enable_websocket !== 'true') {
      setWsConnected(false);
      return;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws/market`;
    let ws: WebSocket | null = null;
    let closed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (closed) return;
      ws = new WebSocket(wsUrl);

      ws.onopen = () => {
        setWsConnected(true);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as LiveTickMessage;
          if (msg.type === 'crypto_tick' && msg.symbol && typeof msg.price === 'number') {
            const sym = msg.symbol;
            const prevPrice = prevCryptoPricesRef.current[sym];
            const dir: 'up' | 'down' | undefined =
              prevPrice !== undefined
                ? msg.price > prevPrice
                  ? 'up'
                  : msg.price < prevPrice
                  ? 'down'
                  : undefined
                : undefined;
            prevCryptoPricesRef.current[sym] = msg.price;

            if (dir) {
              setTickDirections((prev) => ({ ...prev, [sym]: dir }));
              setTimeout(() => {
                setTickDirections((prev) => ({ ...prev, [sym]: undefined }));
              }, 650);
            }

            const patchQuote = (q: AssetQuote): AssetQuote =>
              q.asset_type === 'crypto' && q.symbol === sym
                ? {
                    ...q,
                    price: msg.price!,
                    open: msg.open ?? q.open,
                    high: msg.high ?? q.high,
                    low: msg.low ?? q.low,
                    volume: msg.volume ?? q.volume,
                    change: msg.change ?? q.change,
                    change_pct: msg.change_pct ?? q.change_pct,
                    data_status: 'Live (Binance WebSocket)',
                    timestamp: msg.timestamp ?? q.timestamp,
                  }
                : q;

            setCryptos((prev) => prev.map(patchQuote));
            setWatchlist((prev) =>
              prev.map((w) =>
                w.asset_type === 'crypto' && w.symbol === sym && w.quote
                  ? { ...w, quote: patchQuote(w.quote) }
                  : w
              )
            );
            setDashboardData((prev) => {
              if (!prev) return prev;
              return {
                ...prev,
                cryptos: prev.cryptos.map(patchQuote),
                top_gainers: prev.top_gainers.map(patchQuote),
                top_losers: prev.top_losers.map(patchQuote),
                watchlist: prev.watchlist.map((w) =>
                  w.asset_type === 'crypto' && w.symbol === sym && w.quote
                    ? { ...w, quote: patchQuote(w.quote) }
                    : w
                ),
              };
            });
          } else if (msg.type === 'alert_triggered') {
            setLiveAlertBanner(
              `Alert Triggered: ${msg.symbol} crossed ${msg.condition} ${formatPrice(
                msg.target_price
              )} (hit ${formatPrice(msg.triggered_price)})`
            );
            marketApi.getAlerts().then((r) => setAlerts(r.items)).catch(() => {});
            marketApi.getDashboard().then((d) => setDashboardData(d)).catch(() => {});
          }
        } catch {
          // Ignore malformed WS message
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!closed) {
          reconnectTimer = setTimeout(connect, 3500);
        }
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    connect();

    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
      setWsConnected(false);
    };
  }, [settings.enable_websocket]);

  const watchlistKeys = useMemo(
    () => new Set(watchlist.map((w) => `${w.asset_type}:${w.symbol}`)),
    [watchlist]
  );

  const handleToggleWatchlist = async (asset: {
    symbol: string;
    name: string;
    asset_type: AssetType;
  }) => {
    const key = `${asset.asset_type}:${asset.symbol}`;
    if (watchlistKeys.has(key)) {
      await marketApi.removeFromWatchlist(asset.asset_type, asset.symbol);
    } else {
      await marketApi.addToWatchlist(asset);
    }
    const [watchRes, dash] = await Promise.all([
      marketApi.getWatchlist(),
      marketApi.getDashboard(),
    ]);
    setWatchlist(watchRes.items);
    setDashboardData(dash);
  };

  const handleAddWatchlist = async (asset: {
    symbol: string;
    name: string;
    asset_type: AssetType;
  }) => {
    await marketApi.addToWatchlist(asset);
    const [watchRes, dash] = await Promise.all([
      marketApi.getWatchlist(),
      marketApi.getDashboard(),
    ]);
    setWatchlist(watchRes.items);
    setDashboardData(dash);
  };

  const handleRemoveWatchlist = async (assetType: AssetType, symbol: string) => {
    await marketApi.removeFromWatchlist(assetType, symbol);
    const [watchRes, dash] = await Promise.all([
      marketApi.getWatchlist(),
      marketApi.getDashboard(),
    ]);
    setWatchlist(watchRes.items);
    setDashboardData(dash);
  };

  const handleCreateAlert = async (payload: {
    symbol: string;
    name: string;
    asset_type: AssetType;
    condition: 'above' | 'below';
    target_price: number;
    reference_price?: number;
  }) => {
    await marketApi.createAlert(payload);
    const [alertsRes, dash] = await Promise.all([
      marketApi.getAlerts(),
      marketApi.getDashboard(),
    ]);
    setAlerts(alertsRes.items);
    setDashboardData(dash);
  };

  const handleAcknowledgeAlert = async (id: number) => {
    await marketApi.acknowledgeAlert(id);
    setLiveAlertBanner(null);
    const [alertsRes, dash] = await Promise.all([
      marketApi.getAlerts(),
      marketApi.getDashboard(),
    ]);
    setAlerts(alertsRes.items);
    setDashboardData(dash);
  };

  const handleDeleteAlert = async (id: number) => {
    await marketApi.deleteAlert(id);
    const [alertsRes, dash] = await Promise.all([
      marketApi.getAlerts(),
      marketApi.getDashboard(),
    ]);
    setAlerts(alertsRes.items);
    setDashboardData(dash);
  };

  const handleRecordRecent = useCallback(
    (asset: { symbol: string; name: string; asset_type: AssetType }) => {
      marketApi.recordRecentView(asset).catch(() => {});
    },
    []
  );

  const handleNavigateAsset = (assetType: AssetType, symbol: string) => {
    if (assetType === 'stock') {
      setSelectedStockSymbol(symbol);
      setActivePage('stocks');
    } else {
      setSelectedCryptoSymbol(symbol);
      setActivePage('crypto');
    }
    setMobileMenuOpen(false);
  };

  const handleSaveSettings = async (updates: Partial<AppSettings>) => {
    const updated = await marketApi.updateSettings(updates);
    setSettings(updated);
  };

  const unacknowledgedCount = alerts.filter((a) => a.is_triggered && !a.acknowledged).length;

  return (
    <div className="min-h-screen bg-[#090D16] text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 border-r border-slate-800 bg-[#0B111E]">
        <div className="flex items-center gap-2.5 px-6 h-16 border-b border-slate-800 shrink-0">
          <Activity className="h-5 w-5 text-sky-400 shrink-0" />
          <span className="font-display text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap">
            PulseLedger
          </span>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1 overflow-y-auto" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActivePage(item.id)}
                className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-sky-500/12 text-sky-300 border border-sky-500/25'
                    : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-100 border border-transparent'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-sky-400' : 'text-slate-500'}`} />
                  {item.label}
                </span>
                {item.id === 'alerts' && unacknowledgedCount > 0 && (
                  <span className="font-mono text-xs font-semibold text-amber-400">
                    {unacknowledgedCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 text-xs text-slate-400 space-y-1.5">
          <div className="flex items-center gap-2">
            <span
              className={`h-2 w-2 rounded-full ${
                wsConnected ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
              aria-hidden="true"
            />
            <span className="text-slate-300 font-medium">
              {wsConnected ? 'WebSocket Live' : 'REST Polling Mode'}
            </span>
          </div>
          <p className="text-slate-500">Yahoo Finance · Binance · CoinGecko</p>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-full bg-[#0B111E] border-r border-slate-800 flex flex-col z-10">
            <div className="flex items-center justify-between px-5 h-16 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Activity className="h-5 w-5 text-sky-400" />
                <span className="font-display text-lg font-bold text-slate-100">
                  PulseLedger
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-800"
                aria-label="Close navigation menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActivePage(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg text-sm font-medium ${
                      active
                        ? 'bg-sky-500/12 text-sky-300'
                        : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="h-4 w-4" />
                      {item.label}
                    </span>
                    {item.id === 'alerts' && unacknowledgedCount > 0 && (
                      <span className="font-mono text-xs text-amber-400">
                        {unacknowledgedCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Viewport */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="sticky top-0 z-20 h-16 border-b border-slate-800 bg-[#090D16]/95 backdrop-blur-sm px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-300 hover:bg-slate-800"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="font-display text-base sm:text-lg font-semibold text-slate-100 truncate">
              {PAGE_TITLES[activePage]}
            </h1>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={loadAllData}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-[#0F172A] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${dashboardLoading ? 'animate-spin' : ''}`} />
              Sync Markets
            </button>
          </div>
        </header>

        {/* Live WebSocket Alert Toast */}
        {liveAlertBanner && (
          <div className="mx-4 sm:mx-6 lg:mx-8 mt-4 rounded-xl border border-amber-500/40 bg-amber-950/30 px-4 py-3 flex items-center justify-between gap-4">
            <p className="text-xs font-medium text-amber-200">{liveAlertBanner}</p>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setActivePage('alerts');
                  setLiveAlertBanner(null);
                }}
                className="text-xs font-semibold text-amber-300 hover:underline"
              >
                View Alerts
              </button>
              <button
                type="button"
                onClick={() => setLiveAlertBanner(null)}
                className="text-slate-400 hover:text-slate-200"
                aria-label="Dismiss notification"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* Active Page Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {activePage === 'dashboard' && (
            <DashboardPage
              data={dashboardData}
              loading={dashboardLoading}
              error={dashboardError}
              onRefresh={loadAllData}
              onNavigateAsset={handleNavigateAsset}
              onNavigatePage={setActivePage}
              onAcknowledgeAlert={handleAcknowledgeAlert}
              defaultChartType={settings.default_chart_type}
            />
          )}

          {activePage === 'stocks' && (
            <StocksPage
              initialSymbol={selectedStockSymbol}
              stocks={stocks}
              watchlistKeys={watchlistKeys}
              defaultChartType={settings.default_chart_type}
              onToggleWatchlist={handleToggleWatchlist}
              onOpenAlertModal={setAlertModalAsset}
              onRecordRecent={handleRecordRecent}
            />
          )}

          {activePage === 'crypto' && (
            <CryptoPage
              initialSymbol={selectedCryptoSymbol}
              cryptos={cryptos}
              wsConnected={wsConnected}
              tickDirections={tickDirections}
              watchlistKeys={watchlistKeys}
              defaultChartType={settings.default_chart_type}
              onToggleWatchlist={handleToggleWatchlist}
              onOpenAlertModal={setAlertModalAsset}
              onRecordRecent={handleRecordRecent}
            />
          )}

          {activePage === 'watchlist' && (
            <WatchlistPage
              items={watchlist}
              allStocks={stocks}
              allCryptos={cryptos}
              loading={dashboardLoading}
              onAdd={handleAddWatchlist}
              onRemove={handleRemoveWatchlist}
              onNavigateAsset={handleNavigateAsset}
              onOpenAlertModal={setAlertModalAsset}
            />
          )}

          {activePage === 'alerts' && (
            <AlertsPage
              alerts={alerts}
              allStocks={stocks}
              allCryptos={cryptos}
              loading={dashboardLoading}
              onCreateAlert={handleCreateAlert}
              onAcknowledgeAlert={handleAcknowledgeAlert}
              onDeleteAlert={handleDeleteAlert}
            />
          )}

          {activePage === 'analysis' && <AnalysisPage />}

          {activePage === 'settings' && (
            <SettingsPage settings={settings} onSaveSettings={handleSaveSettings} />
          )}
        </main>
      </div>

      {alertModalAsset && (
        <AlertModal
          asset={alertModalAsset}
          onClose={() => setAlertModalAsset(null)}
          onCreate={handleCreateAlert}
        />
      )}
    </div>
  );
}
