import React, { useEffect, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  BellPlus,
  RefreshCw,
  Search,
  Star,
} from 'lucide-react';
import { marketApi } from '../services/api';
import type {
  AssetQuote,
  AssetType,
  ChartMode,
  ChartPeriod,
  HistoryResponse,
  SearchResult,
} from '../types/market';
import {
  formatCompactNumber,
  formatPercent,
  formatPrice,
  formatSignedPrice,
  formatTimestamp,
} from '../utils/format';
import { AssetPlotlyChart } from '../components/PlotlyChart';
import { Sparkline } from '../components/Sparkline';

interface StocksPageProps {
  initialSymbol?: string;
  stocks: AssetQuote[];
  watchlistKeys: Set<string>;
  defaultChartType: ChartMode;
  onToggleWatchlist: (asset: { symbol: string; name: string; asset_type: AssetType }) => Promise<void>;
  onOpenAlertModal: (asset: { symbol: string; name: string; asset_type: AssetType; price: number }) => void;
  onRecordRecent: (asset: { symbol: string; name: string; asset_type: AssetType }) => void;
}

const PERIODS: ChartPeriod[] = ['1D', '5D', '1M', '6M', '1Y', '5Y'];

export const StocksPage: React.FC<StocksPageProps> = ({
  initialSymbol = 'AAPL',
  stocks,
  watchlistKeys,
  defaultChartType,
  onToggleWatchlist,
  onOpenAlertModal,
  onRecordRecent,
}) => {
  const [selectedSymbol, setSelectedSymbol] = useState(initialSymbol);
  const [quote, setQuote] = useState<AssetQuote | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(true);
  const [quoteError, setQuoteError] = useState<string | null>(null);

  const [period, setPeriod] = useState<ChartPeriod>('1M');
  const [chartMode, setChartMode] = useState<ChartMode>(defaultChartType);
  const [showSma20, setShowSma20] = useState(true);
  const [showSma50, setShowSma50] = useState(true);
  const [showEma20, setShowEma20] = useState(true);
  const [showVolume, setShowVolume] = useState(true);

  const [history, setHistory] = useState<HistoryResponse | null>(null);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchSubmittedEmpty, setSearchSubmittedEmpty] = useState(false);

  useEffect(() => {
    if (initialSymbol) setSelectedSymbol(initialSymbol);
  }, [initialSymbol]);

  const loadStock = async (sym: string) => {
    setQuoteLoading(true);
    setQuoteError(null);
    try {
      const q = await marketApi.getStockQuote(sym);
      setQuote(q);
      onRecordRecent({ symbol: q.symbol, name: q.name, asset_type: 'stock' });
    } catch (err: any) {
      setQuoteError(err?.message || `Unable to fetch stock data for ${sym}.`);
      setQuote(null);
    } finally {
      setQuoteLoading(false);
    }
  };

  useEffect(() => {
    loadStock(selectedSymbol);
  }, [selectedSymbol]);

  useEffect(() => {
    let active = true;
    setHistoryLoading(true);
    setHistoryError(null);
    marketApi
      .getStockHistory(selectedSymbol, period)
      .then((res) => {
        if (active) setHistory(res);
      })
      .catch((err) => {
        if (active) setHistoryError(err?.message || 'Unable to load historical stock data.');
      })
      .finally(() => {
        if (active) setHistoryLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedSymbol, period]);

  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults([]);
      setSearchSubmittedEmpty(false);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await marketApi.searchStocks(q);
        setSearchResults(res.items);
        setSearchSubmittedEmpty(res.items.length === 0);
      } catch {
        setSearchResults([]);
      } finally {
        setSearching(false);
      }
    }, 280);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = searchQuery.trim().toUpperCase();
    if (!cleaned) return;
    if (searchResults.length > 0) {
      setSelectedSymbol(searchResults[0].symbol);
    } else {
      setSelectedSymbol(cleaned);
    }
    setSearchQuery('');
    setSearchResults([]);
  };

  const isWatched = quote ? watchlistKeys.has(`stock:${quote.symbol}`) : false;
  const isUp = (quote?.change ?? 0) >= 0;

  return (
    <div className="space-y-6">
      {/* Search & Popular Stock Quick Bar */}
      <section className="rounded-xl border border-slate-800 bg-[#0F172A] p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="relative flex-1 max-w-xl">
            <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search ticker or company (e.g. AAPL, NVDA, Microsoft, TSLA)..."
                  className="w-full rounded-lg border border-slate-700 bg-[#090D16] pl-10 pr-4 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="rounded-lg bg-sky-500 px-4 py-2.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 transition-colors whitespace-nowrap shrink-0"
              >
                Lookup Ticker
              </button>
            </form>

            {(searchResults.length > 0 || searching || searchSubmittedEmpty) && searchQuery.trim() && (
              <div className="absolute z-30 mt-2 w-full rounded-xl border border-slate-700 bg-[#0F172A] shadow-2xl overflow-hidden">
                {searching ? (
                  <div className="px-4 py-3 text-xs text-slate-400">Searching Yahoo Finance...</div>
                ) : searchResults.length > 0 ? (
                  <div className="divide-y divide-slate-800 max-h-64 overflow-y-auto">
                    {searchResults.map((item) => (
                      <button
                        key={item.symbol}
                        type="button"
                        onClick={() => {
                          setSelectedSymbol(item.symbol);
                          setSearchQuery('');
                          setSearchResults([]);
                        }}
                        className="w-full flex items-center justify-between px-4 py-2.5 text-left hover:bg-slate-800/60 transition-colors"
                      >
                        <div>
                          <span className="font-mono text-sm font-semibold text-slate-100">
                            {item.symbol}
                          </span>
                          <span className="ml-2 text-xs text-slate-300">{item.name}</span>
                        </div>
                        <span className="text-xs text-slate-500">{item.exchange}</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="px-4 py-3 text-xs text-slate-400">
                    No matching stock found for "{searchQuery}". Press Enter to query exact symbol.
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {['AAPL', 'MSFT', 'GOOGL', 'AMZN', 'TSLA', 'NVDA'].map((sym) => (
              <button
                key={sym}
                type="button"
                onClick={() => setSelectedSymbol(sym)}
                className={`px-3 py-1.5 rounded-lg text-xs font-mono font-medium transition-colors whitespace-nowrap shrink-0 ${
                  selectedSymbol === sym
                    ? 'bg-sky-500 text-slate-950 font-semibold'
                    : 'bg-[#090D16] text-slate-300 border border-slate-800 hover:border-slate-700'
                }`}
              >
                {sym}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Stock Quote & Interactive Chart */}
      <section className="rounded-xl border border-slate-800 bg-[#0F172A] p-5">
        {quoteLoading ? (
          <div className="space-y-4">
            <div className="h-16 bg-slate-800/50 rounded-lg animate-pulse" />
            <div className="h-20 bg-slate-800/30 rounded-lg animate-pulse" />
          </div>
        ) : quoteError || !quote ? (
          <div className="rounded-lg border border-rose-500/30 bg-rose-950/20 p-5 text-sm text-rose-200">
            <p className="font-semibold">Ticker Lookup Error</p>
            <p className="mt-1 text-xs text-rose-300">{quoteError || 'Ticker not found.'}</p>
            <button
              type="button"
              onClick={() => loadStock(selectedSymbol)}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-slate-700"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </button>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-5">
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="text-xl font-bold text-slate-100">
                    {quote.name} ({quote.symbol})
                  </h2>
                  <span className="text-xs text-slate-400">
                    {quote.exchange} · {quote.currency}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap items-baseline gap-3 font-mono">
                  <span className="text-3xl font-bold text-slate-100">
                    {formatPrice(quote.price, quote.currency)}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 text-sm font-semibold ${
                      isUp ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {isUp ? (
                      <ArrowUpRight className="h-4 w-4" />
                    ) : (
                      <ArrowDownRight className="h-4 w-4" />
                    )}
                    {formatSignedPrice(quote.change, quote.currency)} ({formatPercent(quote.change_pct)})
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-slate-400">
                  {quote.data_status} · Market Timestamp: {formatTimestamp(quote.timestamp)}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => loadStock(quote.symbol)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#090D16] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Refresh Quote
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onToggleWatchlist({
                      symbol: quote.symbol,
                      name: quote.name,
                      asset_type: 'stock',
                    })
                  }
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isWatched
                      ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                      : 'border-slate-700 bg-[#090D16] text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  <Star className={`h-3.5 w-3.5 ${isWatched ? 'fill-amber-400 text-amber-400' : ''}`} />
                  {isWatched ? 'In Watchlist' : 'Add to Watchlist'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onOpenAlertModal({
                      symbol: quote.symbol,
                      name: quote.name,
                      asset_type: 'stock',
                      price: quote.price,
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 transition-colors whitespace-nowrap shrink-0"
                >
                  <BellPlus className="h-3.5 w-3.5" />
                  Set Price Alert
                </button>
              </div>
            </div>

            {/* 6-Metric Stock Stats */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 py-4 border-b border-slate-800">
              <div>
                <p className="text-xs text-slate-400">Previous Close</p>
                <p className="mt-1 text-sm font-mono font-semibold text-slate-100">
                  {formatPrice(quote.previous_close, quote.currency)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Open</p>
                <p className="mt-1 text-sm font-mono font-semibold text-slate-100">
                  {formatPrice(quote.open, quote.currency)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Day High</p>
                <p className="mt-1 text-sm font-mono font-semibold text-emerald-400">
                  {formatPrice(quote.high, quote.currency)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Day Low</p>
                <p className="mt-1 text-sm font-mono font-semibold text-rose-400">
                  {formatPrice(quote.low, quote.currency)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Trading Volume</p>
                <p className="mt-1 text-sm font-mono font-semibold text-slate-100">
                  {formatCompactNumber(quote.volume)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Technical Trend</p>
                <p
                  className={`mt-1 text-sm font-semibold ${
                    history?.summary.trend === 'Bullish'
                      ? 'text-emerald-400'
                      : history?.summary.trend === 'Bearish'
                      ? 'text-rose-400'
                      : 'text-slate-300'
                  }`}
                >
                  {history?.summary.trend || 'Analyzing...'}
                </p>
              </div>
            </div>
          </>
        )}

        {/* Chart Period & Indicator Toolbar */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 rounded-lg bg-[#090D16] p-1 border border-slate-800">
            {PERIODS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                className={`px-3 py-1 rounded-md text-xs font-mono font-medium transition-colors ${
                  period === p ? 'bg-sky-500 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'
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
                className={`px-2.5 py-1 rounded-md text-xs font-medium ${
                  chartMode === 'candlestick' ? 'bg-slate-800 text-slate-100' : 'text-slate-400'
                }`}
              >
                Candlestick
              </button>
              <button
                type="button"
                onClick={() => setChartMode('line')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium ${
                  chartMode === 'line' ? 'bg-slate-800 text-slate-100' : 'text-slate-400'
                }`}
              >
                Line
              </button>
            </div>
            <button
              type="button"
              onClick={() => setShowSma20((v) => !v)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-mono border ${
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
              className={`px-2.5 py-1.5 rounded-lg text-xs font-mono border ${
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
              className={`px-2.5 py-1.5 rounded-lg text-xs font-mono border ${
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
              className={`px-2.5 py-1.5 rounded-lg text-xs font-mono border ${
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
          {historyLoading ? (
            <div className="h-[420px] flex items-center justify-center text-xs font-mono text-slate-400">
              Loading {selectedSymbol} ({period}) historical OHLCV...
            </div>
          ) : historyError ? (
            <div className="h-[420px] flex items-center justify-center text-xs text-rose-400">
              {historyError}
            </div>
          ) : history && history.series.length > 0 ? (
            <>
              <AssetPlotlyChart
                symbol={selectedSymbol}
                series={history.series}
                chartMode={chartMode}
                showSma20={showSma20}
                showSma50={showSma50}
                showEma20={showEma20}
                showVolume={showVolume}
                height={420}
              />
              <div className="mt-3 flex flex-wrap items-center justify-between gap-4 border-t border-slate-800 pt-3 text-xs font-mono text-slate-400">
                <div className="flex flex-wrap items-center gap-5">
                  <span>
                    SMA 20: <strong className="text-amber-300">{formatPrice(history.summary.sma20)}</strong>
                  </span>
                  <span>
                    SMA 50: <strong className="text-violet-300">{formatPrice(history.summary.sma50)}</strong>
                  </span>
                  <span>
                    EMA 20: <strong className="text-sky-300">{formatPrice(history.summary.ema20)}</strong>
                  </span>
                  <span>
                    {period} Return:{' '}
                    <strong
                      className={
                        history.summary.period_return_pct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }
                    >
                      {formatPercent(history.summary.period_return_pct)}
                    </strong>
                  </span>
                </div>
                <span>Source: {history.source}</span>
              </div>
            </>
          ) : (
            <div className="h-[420px] flex items-center justify-center text-xs text-slate-400">
              No historical candles available for {selectedSymbol}.
            </div>
          )}
        </div>
      </section>

      {/* Popular Stocks Directory */}
      <section className="rounded-xl border border-slate-800 bg-[#0F172A] overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <h3 className="text-sm font-semibold text-slate-100">Tracked Popular Equities</h3>
          <span className="text-xs text-slate-400">Select a stock to inspect chart & indicators</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-xs font-medium text-slate-400">
                <th className="py-3 px-5">Ticker</th>
                <th className="py-3 px-4">Company</th>
                <th className="py-3 px-4 text-right">Price</th>
                <th className="py-3 px-4 text-right">Change</th>
                <th className="py-3 px-4 text-right">Day High / Low</th>
                <th className="py-3 px-4 text-right">Volume</th>
                <th className="py-3 px-4 text-right">5D Trend</th>
                <th className="py-3 px-5 text-right">Watch</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 text-sm">
              {stocks.map((s) => {
                const up = s.change_pct >= 0;
                const watched = watchlistKeys.has(`stock:${s.symbol}`);
                return (
                  <tr
                    key={s.symbol}
                    onClick={() => setSelectedSymbol(s.symbol)}
                    className={`cursor-pointer transition-colors ${
                      selectedSymbol === s.symbol ? 'bg-sky-500/10' : 'hover:bg-slate-800/40'
                    }`}
                  >
                    <td className="py-3 px-5 font-mono font-semibold text-slate-100">{s.symbol}</td>
                    <td className="py-3 px-4 text-slate-300">{s.name}</td>
                    <td className="py-3 px-4 text-right font-mono font-semibold text-slate-100">
                      {formatPrice(s.price, s.currency)}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono font-medium ${
                        up ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {formatPercent(s.change_pct)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs text-slate-400">
                      {formatPrice(s.high)} / {formatPrice(s.low)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs text-slate-300">
                      {formatCompactNumber(s.volume)}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex justify-end">
                        <Sparkline data={s.sparkline} positive={up} />
                      </div>
                    </td>
                    <td className="py-3 px-5 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleWatchlist({
                            symbol: s.symbol,
                            name: s.name,
                            asset_type: 'stock',
                          });
                        }}
                        aria-label={`Toggle watchlist for ${s.symbol}`}
                        className="rounded-lg p-1.5 hover:bg-slate-700/60 transition-colors"
                      >
                        <Star
                          className={`h-4 w-4 ${
                            watched ? 'fill-amber-400 text-amber-400' : 'text-slate-500'
                          }`}
                        />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
