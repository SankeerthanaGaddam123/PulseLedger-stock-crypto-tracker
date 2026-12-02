import React, { useEffect, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  BellRing,
  Check,
  RefreshCw,
  Star,
} from 'lucide-react';
import { marketApi } from '../services/api';
import type {
  AssetQuote,
  AssetType,
  ChartMode,
  ChartPeriod,
  DashboardData,
  HistoryResponse,
  PageId,
} from '../types/market';
import { formatCompactCurrency, formatPercent, formatPrice, formatTimestamp } from '../utils/format';
import { AssetPlotlyChart } from '../components/PlotlyChart';
import { Sparkline } from '../components/Sparkline';

interface DashboardPageProps {
  data: DashboardData | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  onNavigateAsset: (assetType: AssetType, symbol: string) => void;
  onNavigatePage: (page: PageId) => void;
  onAcknowledgeAlert: (id: number) => Promise<void>;
  defaultChartType: ChartMode;
}

const OVERVIEW_PERIODS: ChartPeriod[] = ['1D', '5D', '1M', '6M', '1Y'];

export const DashboardPage: React.FC<DashboardPageProps> = ({
  data,
  loading,
  error,
  onRefresh,
  onNavigateAsset,
  onNavigatePage,
  onAcknowledgeAlert,
  defaultChartType,
}) => {
  const [selectedSymbol, setSelectedSymbol] = useState<{ symbol: string; asset_type: AssetType }>({
    symbol: 'BTC',
    asset_type: 'crypto',
  });
  const [period, setPeriod] = useState<ChartPeriod>('1M');
  const [chartMode, setChartMode] = useState<ChartMode>(defaultChartType);
  const [showSma20, setShowSma20] = useState(true);
  const [showSma50, setShowSma50] = useState(false);
  const [showEma20, setShowEma20] = useState(true);
  const [showVolume, setShowVolume] = useState(true);

  const [history, setHistory] = useState<HistoryResponse | null>(null);
  const [chartLoading, setChartLoading] = useState(false);
  const [chartError, setChartError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setChartLoading(true);
    setChartError(null);
    const fn =
      selectedSymbol.asset_type === 'crypto'
        ? marketApi.getCryptoHistory(selectedSymbol.symbol, period)
        : marketApi.getStockHistory(selectedSymbol.symbol, period);

    fn.then((res) => {
      if (active) setHistory(res);
    })
      .catch((err) => {
        if (active) setChartError(err?.message || 'Unable to load chart history.');
      })
      .finally(() => {
        if (active) setChartLoading(false);
      });

    return () => {
      active = false;
    };
  }, [selectedSymbol.symbol, selectedSymbol.asset_type, period]);

  const activeAssetQuote: AssetQuote | undefined = data
    ? selectedSymbol.asset_type === 'crypto'
      ? data.cryptos.find((c) => c.symbol === selectedSymbol.symbol)
      : data.stocks.find((s) => s.symbol === selectedSymbol.symbol)
    : undefined;

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-px bg-slate-800 border border-slate-800 rounded-xl overflow-hidden">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="bg-[#0F172A] p-5 h-24 animate-pulse" />
          ))}
        </div>
        <div className="h-[460px] rounded-xl border border-slate-800 bg-[#0F172A] animate-pulse" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-950/20 p-6 text-sm text-rose-200">
        <p className="font-semibold">Unable to load market overview</p>
        <p className="mt-1 text-rose-300/80">{error}</p>
        <button
          type="button"
          onClick={onRefresh}
          className="mt-4 inline-flex items-center gap-2 rounded-lg bg-slate-800 px-4 py-2 text-xs font-medium text-slate-100 hover:bg-slate-700"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Retry Fetch
        </button>
      </div>
    );
  }

  const counts = data?.counts || {
    tracked_stocks: 0,
    tracked_cryptos: 0,
    advancers: 0,
    decliners: 0,
    active_alerts: 0,
    triggered_alerts: 0,
  };

  return (
    <div className="space-y-6">
      {/* Triggered Alerts Notification Banner */}
      {data && data.triggered_alerts.length > 0 && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-950/20 px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <BellRing className="h-5 w-5 text-amber-400 shrink-0" />
              <div>
                <p className="text-sm font-semibold text-amber-200">
                  {data.triggered_alerts.length} Price Alert{data.triggered_alerts.length > 1 ? 's' : ''} Triggered
                </p>
                <p className="text-xs text-amber-300/80">
                  {data.triggered_alerts
                    .map(
                      (a) =>
                        `${a.symbol} crossed ${a.condition} ${formatPrice(a.target_price)} (hit ${formatPrice(a.triggered_price)})`
                    )
                    .join(' · ')}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onAcknowledgeAlert(data.triggered_alerts[0].id)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-500/20"
              >
                <Check className="h-3.5 w-3.5" />
                Acknowledge Latest
              </button>
              <button
                type="button"
                onClick={() => onNavigatePage('alerts')}
                className="rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-300"
              >
                Manage Alerts
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4-Column Summary KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-800 rounded-xl border border-slate-800 bg-[#0F172A]">
        <div className="p-5">
          <p className="text-xs font-medium text-slate-400">Tracked Stocks</p>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold font-mono text-slate-100">
              {counts.tracked_stocks}
            </span>
            <button
              type="button"
              onClick={() => onNavigatePage('stocks')}
              className="text-xs font-medium text-sky-400 hover:text-sky-300"
            >
              Open Equities →
            </button>
          </div>
          <p className="mt-1.5 text-xs text-slate-500">Yahoo Finance · NYSE & NASDAQ</p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-400">Tracked Cryptocurrencies</p>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold font-mono text-slate-100">
              {counts.tracked_cryptos}
            </span>
            <button
              type="button"
              onClick={() => onNavigatePage('crypto')}
              className="text-xs font-medium text-sky-400 hover:text-sky-300"
            >
              Open Crypto →
            </button>
          </div>
          <p className="mt-1.5 text-xs text-slate-500">Binance WebSocket · CoinGecko</p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-400">Market Breadth</p>
          <div className="mt-2 flex items-baseline gap-3 font-mono">
            <span className="text-2xl font-bold text-emerald-400">{counts.advancers} Up</span>
            <span className="text-slate-600">/</span>
            <span className="text-xl font-semibold text-rose-400">{counts.decliners} Down</span>
          </div>
          <p className="mt-1.5 text-xs text-slate-500">
            Updated {formatTimestamp(data?.timestamp)}
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-400">Price Alerts</p>
          <div className="mt-2 flex items-baseline justify-between">
            <div className="flex items-baseline gap-2 font-mono">
              <span className="text-2xl font-bold text-slate-100">{counts.active_alerts}</span>
              <span className="text-xs text-slate-400">Active</span>
              {counts.triggered_alerts > 0 && (
                <span className="text-xs font-semibold text-amber-400">
                  · {counts.triggered_alerts} Triggered
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => onNavigatePage('alerts')}
              className="text-xs font-medium text-sky-400 hover:text-sky-300"
            >
              Alerts →
            </button>
          </div>
          <p className="mt-1.5 text-xs text-slate-500">Evaluated on live price ticks</p>
        </div>
      </section>

      {/* Primary Market Overview Chart */}
      <section className="rounded-xl border border-slate-800 bg-[#0F172A] p-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-lg font-bold text-slate-100">
                {activeAssetQuote ? `${activeAssetQuote.name} (${activeAssetQuote.symbol})` : selectedSymbol.symbol}
              </h2>
              {activeAssetQuote && (
                <div className="flex items-baseline gap-2.5 font-mono">
                  <span className="text-xl font-bold text-slate-100">
                    {formatPrice(activeAssetQuote.price)}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-semibold ${
                      activeAssetQuote.change_pct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {activeAssetQuote.change_pct >= 0 ? (
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    ) : (
                      <ArrowDownRight className="h-3.5 w-3.5" />
                    )}
                    {formatPercent(activeAssetQuote.change_pct)}
                  </span>
                </div>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-400">
              {activeAssetQuote?.data_status || 'Market Overview'} · Source: {history?.source || 'Live Feed'}
            </p>
          </div>

          {/* Benchmark Quick Switcher */}
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { symbol: 'BTC', asset_type: 'crypto' as const },
              { symbol: 'ETH', asset_type: 'crypto' as const },
              { symbol: 'SOL', asset_type: 'crypto' as const },
              { symbol: 'AAPL', asset_type: 'stock' as const },
              { symbol: 'MSFT', asset_type: 'stock' as const },
              { symbol: 'NVDA', asset_type: 'stock' as const },
              { symbol: 'TSLA', asset_type: 'stock' as const },
            ].map((item) => {
              const active =
                selectedSymbol.symbol === item.symbol &&
                selectedSymbol.asset_type === item.asset_type;
              return (
                <button
                  key={`${item.asset_type}:${item.symbol}`}
                  type="button"
                  onClick={() => setSelectedSymbol(item)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-mono font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-sky-500 text-slate-950 font-semibold'
                      : 'bg-[#090D16] text-slate-300 border border-slate-800 hover:border-slate-700'
                  }`}
                >
                  {item.symbol}
                </button>
              );
            })}
          </div>
        </div>

        {/* Chart Controls Toolbar */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 rounded-lg bg-[#090D16] p-1 border border-slate-800">
            {OVERVIEW_PERIODS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                className={`px-2.5 py-1 rounded-md text-xs font-mono font-medium transition-colors ${
                  period === p
                    ? 'bg-slate-800 text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {p}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-lg bg-[#090D16] p-1 border border-slate-800">
              <button
                type="button"
                onClick={() => setChartMode('candlestick')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                  chartMode === 'candlestick'
                    ? 'bg-slate-800 text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Candlestick
              </button>
              <button
                type="button"
                onClick={() => setChartMode('line')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                  chartMode === 'line'
                    ? 'bg-slate-800 text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Line
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowSma20((v) => !v)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-mono border transition-colors ${
                showSma20
                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                  : 'border-slate-800 bg-[#090D16] text-slate-400'
              }`}
            >
              SMA 20
            </button>
            <button
              type="button"
              onClick={() => setShowSma50((v) => !v)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-mono border transition-colors ${
                showSma50
                  ? 'border-violet-500/40 bg-violet-500/10 text-violet-300'
                  : 'border-slate-800 bg-[#090D16] text-slate-400'
              }`}
            >
              SMA 50
            </button>
            <button
              type="button"
              onClick={() => setShowEma20((v) => !v)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-mono border transition-colors ${
                showEma20
                  ? 'border-sky-500/40 bg-sky-500/10 text-sky-300'
                  : 'border-slate-800 bg-[#090D16] text-slate-400'
              }`}
            >
              EMA 20
            </button>
            <button
              type="button"
              onClick={() => setShowVolume((v) => !v)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-mono border transition-colors ${
                showVolume
                  ? 'border-slate-600 bg-slate-800 text-slate-200'
                  : 'border-slate-800 bg-[#090D16] text-slate-400'
              }`}
            >
              Volume
            </button>
          </div>
        </div>

        <div className="mt-4">
          {chartLoading ? (
            <div className="h-[380px] flex items-center justify-center text-xs text-slate-400 font-mono">
              Loading market series...
            </div>
          ) : chartError ? (
            <div className="h-[380px] flex items-center justify-center text-xs text-rose-400">
              {chartError}
            </div>
          ) : history && history.series.length > 0 ? (
            <AssetPlotlyChart
              symbol={selectedSymbol.symbol}
              series={history.series}
              chartMode={chartMode}
              showSma20={showSma20}
              showSma50={showSma50}
              showEma20={showEma20}
              showVolume={showVolume}
              height={380}
            />
          ) : (
            <div className="h-[380px] flex items-center justify-center text-xs text-slate-400">
              No chart points returned.
            </div>
          )}
        </div>
      </section>

      {/* Top Gainers & Top Losers */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-800 bg-[#0F172A] overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
            <h3 className="text-sm font-semibold text-slate-100">Top Gainers</h3>
            <span className="text-xs text-slate-400">24h / Session Change</span>
          </div>
          <div className="divide-y divide-slate-800/80">
            {data && data.top_gainers.length > 0 ? (
              data.top_gainers.map((asset) => (
                <button
                  key={`${asset.asset_type}:${asset.symbol}`}
                  type="button"
                  onClick={() => onNavigateAsset(asset.asset_type, asset.symbol)}
                  className="w-full flex items-center justify-between gap-4 px-5 py-3 text-left hover:bg-slate-800/40 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-semibold text-slate-100">
                        {asset.symbol}
                      </span>
                      <span className="text-xs text-slate-500">
                        {asset.asset_type === 'crypto' ? 'Crypto' : 'Stock'}
                      </span>
                    </div>
                    <p className="truncate text-xs text-slate-400">{asset.name}</p>
                  </div>
                  <div className="flex items-center gap-4 shrink-0">
                    <Sparkline data={asset.sparkline} positive={true} width={68} height={22} />
                    <div className="text-right font-mono">
                      <p className="text-sm font-semibold text-slate-100">
                        {formatPrice(asset.price)}
                      </p>
                      <p className="inline-flex items-center gap-0.5 text-xs font-medium text-emerald-400">
                        <ArrowUpRight className="h-3 w-3" />
                        {formatPercent(asset.change_pct)}
                      </p>
                    </div>
                  </div>
                </button>
              ))
            ) : (
              <p className="px-5 py-6 text-xs text-slate-500">No positive gainers in current snapshot.</p>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0F172A] overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
            <h3 className="text-sm font-semibold text-slate-100">Top Losers</h3>
            <span className="text-xs text-slate-400">24h / Session Change</span>
          </div>
          <div className="divide-y divide-slate-800/80">
            {data && data.top_losers.length > 0 ? (
              data.top_losers.map((asset) => (
                <button
                  key={`${asset.asset_type}:${asset.symbol}`}
                  type="button"
                  onClick={() => onNavigateAsset(asset.asset_type, asset.symbol)}
                  className="w-full flex items-center justify-between gap-4 px-5 py-3 text-left hover:bg-slate-800/40 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-semibold text-slate-100">
                        {asset.symbol}
                      </span>
                      <span className="text-xs text-slate-500">
                        {asset.asset_type === 'crypto' ? 'Crypto' : 'Stock'}
                      </span>
                    </div>
                    <p className="truncate text-xs text-slate-400">{asset.name}</p>
                  </div>
                  <div className="flex items-center gap-4 shrink-0">
                    <Sparkline data={asset.sparkline} positive={false} width={68} height={22} />
                    <div className="text-right font-mono">
                      <p className="text-sm font-semibold text-slate-100">
                        {formatPrice(asset.price)}
                      </p>
                      <p className="inline-flex items-center gap-0.5 text-xs font-medium text-rose-400">
                        <ArrowDownRight className="h-3 w-3" />
                        {formatPercent(asset.change_pct)}
                      </p>
                    </div>
                  </div>
                </button>
              ))
            ) : (
              <p className="px-5 py-6 text-xs text-slate-500">No decliners in current snapshot.</p>
            )}
          </div>
        </div>
      </section>

      {/* Watchlist Snapshot & Recently Viewed Assets */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-800 bg-[#0F172A] overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
            <h3 className="text-sm font-semibold text-slate-100">Watchlist Snapshot</h3>
            <button
              type="button"
              onClick={() => onNavigatePage('watchlist')}
              className="text-xs font-medium text-sky-400 hover:text-sky-300"
            >
              Manage Watchlist →
            </button>
          </div>
          {data && data.watchlist.length > 0 ? (
            <div className="divide-y divide-slate-800/80">
              {data.watchlist.slice(0, 6).map((item) => {
                const up = (item.quote?.change_pct ?? 0) >= 0;
                return (
                  <button
                    key={`${item.asset_type}:${item.symbol}`}
                    type="button"
                    onClick={() => onNavigateAsset(item.asset_type, item.symbol)}
                    className="w-full flex items-center justify-between px-5 py-3 text-left hover:bg-slate-800/40 transition-colors"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <Star className="h-3.5 w-3.5 text-amber-400 fill-amber-400" />
                        <span className="font-mono text-sm font-semibold text-slate-100">
                          {item.symbol}
                        </span>
                        <span className="text-xs text-slate-500">
                          {item.asset_type === 'crypto' ? 'Crypto' : 'Stock'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-0.5">{item.name}</p>
                    </div>
                    <div className="text-right font-mono">
                      <p className="text-sm font-semibold text-slate-100">
                        {formatPrice(item.quote?.price)}
                      </p>
                      <p className={`text-xs ${up ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {formatPercent(item.quote?.change_pct)}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="p-6 text-center">
              <p className="text-sm text-slate-300">Your watchlist is empty</p>
              <p className="mt-1 text-xs text-slate-500">
                Save favorite stocks and cryptocurrencies to monitor them from the dashboard.
              </p>
              <button
                type="button"
                onClick={() => onNavigatePage('watchlist')}
                className="mt-4 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400"
              >
                Add Assets to Watchlist
              </button>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0F172A] overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
            <h3 className="text-sm font-semibold text-slate-100">Recently Viewed Assets</h3>
            <span className="text-xs text-slate-400">Session History</span>
          </div>
          {data && data.recently_viewed.length > 0 ? (
            <div className="divide-y divide-slate-800/80">
              {data.recently_viewed.map((item) => {
                const up = (item.quote?.change_pct ?? 0) >= 0;
                return (
                  <button
                    key={`${item.asset_type}:${item.symbol}`}
                    type="button"
                    onClick={() => onNavigateAsset(item.asset_type, item.symbol)}
                    className="w-full flex items-center justify-between px-5 py-3 text-left hover:bg-slate-800/40 transition-colors"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-semibold text-slate-100">
                          {item.symbol}
                        </span>
                        <span className="text-xs text-slate-500">
                          {item.asset_type === 'crypto' ? 'Crypto' : 'Stock'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-0.5">{item.name}</p>
                    </div>
                    <div className="text-right font-mono">
                      <p className="text-sm font-semibold text-slate-100">
                        {item.quote ? formatPrice(item.quote.price) : 'Inspect →'}
                      </p>
                      {item.quote && (
                        <p className={`text-xs ${up ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {formatPercent(item.quote.change_pct)}
                        </p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="p-6 text-center">
              <p className="text-sm text-slate-300">No assets inspected yet</p>
              <p className="mt-1 text-xs text-slate-500">
                Select any stock or cryptocurrency to record it in your recently viewed list.
              </p>
            </div>
          )}
        </div>
      </section>

      {/* Market Snapshot Table */}
      {data && (
        <section className="rounded-xl border border-slate-800 bg-[#0F172A] overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 border-b border-slate-800">
            <h3 className="text-sm font-semibold text-slate-100">
              Live Market Snapshot (Stocks & Cryptocurrencies)
            </h3>
            <span className="text-xs text-slate-400">
              Click any row to inspect technical indicators
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-xs font-medium text-slate-400">
                  <th className="py-3 px-5">Asset</th>
                  <th className="py-3 px-4">Class</th>
                  <th className="py-3 px-4 text-right">Last Price</th>
                  <th className="py-3 px-4 text-right">Change %</th>
                  <th className="py-3 px-4 text-right">Day High / Low</th>
                  <th className="py-3 px-4 text-right">Volume / Cap</th>
                  <th className="py-3 px-5 text-right">Trend</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 text-sm">
                {[...data.cryptos.slice(0, 4), ...data.stocks.slice(0, 5)].map((asset) => {
                  const up = asset.change_pct >= 0;
                  return (
                    <tr
                      key={`${asset.asset_type}:${asset.symbol}`}
                      onClick={() => onNavigateAsset(asset.asset_type, asset.symbol)}
                      className="cursor-pointer hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-5">
                        <span className="font-mono font-semibold text-slate-100">{asset.symbol}</span>
                        <span className="ml-2 text-xs text-slate-400">{asset.name}</span>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-400">
                        {asset.asset_type === 'crypto' ? 'Cryptocurrency' : 'Equity'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-slate-100">
                        {formatPrice(asset.price)}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono font-medium ${
                          up ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {formatPercent(asset.change_pct)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-slate-400">
                        {formatPrice(asset.high)} / {formatPrice(asset.low)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-slate-300">
                        {asset.market_cap
                          ? formatCompactCurrency(asset.market_cap)
                          : formatCompactCurrency(asset.volume)}
                      </td>
                      <td className="py-3 px-5">
                        <div className="flex justify-end">
                          <Sparkline data={asset.sparkline} positive={up} />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
