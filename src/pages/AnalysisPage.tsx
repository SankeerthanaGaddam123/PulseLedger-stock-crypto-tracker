import React, { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { marketApi } from '../services/api';
import type { ChartPeriod, ComparisonAsset } from '../types/market';
import { formatPercent, formatPrice } from '../utils/format';
import { AssetPlotlyChart, ComparisonPlotlyChart } from '../components/PlotlyChart';

const COMPARE_PRESETS = [
  { label: 'Stocks vs Crypto', symbols: ['AAPL', 'NVDA', 'BTC', 'ETH'] },
  { label: 'Mega Cap Tech', symbols: ['AAPL', 'MSFT', 'GOOGL', 'AMZN'] },
  { label: 'Layer-1 Crypto', symbols: ['BTC', 'ETH', 'SOL', 'BNB'] },
  { label: 'EV vs Digital Assets', symbols: ['TSLA', 'BTC', 'SOL', 'DOGE'] },
];

const ALL_COMPARABLE = [
  { label: 'AAPL (Stock)', value: 'stock:AAPL', short: 'AAPL' },
  { label: 'MSFT (Stock)', value: 'stock:MSFT', short: 'MSFT' },
  { label: 'GOOGL (Stock)', value: 'stock:GOOGL', short: 'GOOGL' },
  { label: 'AMZN (Stock)', value: 'stock:AMZN', short: 'AMZN' },
  { label: 'TSLA (Stock)', value: 'stock:TSLA', short: 'TSLA' },
  { label: 'NVDA (Stock)', value: 'stock:NVDA', short: 'NVDA' },
  { label: 'BTC (Crypto)', value: 'crypto:BTC', short: 'BTC' },
  { label: 'ETH (Crypto)', value: 'crypto:ETH', short: 'ETH' },
  { label: 'SOL (Crypto)', value: 'crypto:SOL', short: 'SOL' },
  { label: 'BNB (Crypto)', value: 'crypto:BNB', short: 'BNB' },
  { label: 'XRP (Crypto)', value: 'crypto:XRP', short: 'XRP' },
  { label: 'DOGE (Crypto)', value: 'crypto:DOGE', short: 'DOGE' },
];

const PERIODS: ChartPeriod[] = ['1M', '6M', '1Y', '5Y'];

export const AnalysisPage: React.FC = () => {
  const [selectedSymbols, setSelectedSymbols] = useState<string[]>(['AAPL', 'NVDA', 'BTC', 'ETH']);
  const [period, setPeriod] = useState<ChartPeriod>('6M');
  const [assets, setAssets] = useState<ComparisonAsset[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [focusSymbol, setFocusSymbol] = useState<string>('BTC');

  const fetchComparison = async (syms: string[], p: ChartPeriod) => {
    setLoading(true);
    setError(null);
    try {
      const res = await marketApi.compareAssets(syms, p);
      setAssets(res.assets);
      if (res.assets.length && !res.assets.some((a) => a.symbol === focusSymbol)) {
        setFocusSymbol(res.assets[0].symbol);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load comparison analysis.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchComparison(selectedSymbols, period);
  }, [selectedSymbols, period]);

  const toggleAsset = (short: string) => {
    setSelectedSymbols((prev) => {
      if (prev.includes(short)) {
        if (prev.length <= 1) return prev;
        return prev.filter((s) => s !== short);
      }
      if (prev.length >= 4) {
        return [...prev.slice(1), short];
      }
      return [...prev, short];
    });
  };

  const focusAsset = assets.find((a) => a.symbol === focusSymbol) || assets[0] || null;

  return (
    <div className="space-y-6">
      {/* Comparison Builder */}
      <section className="rounded-xl border border-slate-800 bg-[#0F172A] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Multi-Asset Performance & Moving Average Analysis
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Compare normalized percentage returns, volatility, max drawdown, and SMA/EMA crossovers across stocks and cryptocurrencies (select up to 4).
            </p>
          </div>
          <div className="flex items-center gap-1 rounded-lg bg-[#090D16] p-1 border border-slate-800">
            {PERIODS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                className={`px-3 py-1 rounded-md text-xs font-mono font-medium transition-colors ${
                  period === p
                    ? 'bg-sky-500 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-400 mr-1">Presets:</span>
          {COMPARE_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => setSelectedSymbols(preset.symbols)}
              className="rounded-lg border border-slate-700 bg-[#090D16] px-3 py-1.5 text-xs text-slate-200 hover:border-sky-500/50 transition-colors"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-400 mr-1">Assets (max 4):</span>
          {ALL_COMPARABLE.map((item) => {
            const active = selectedSymbols.includes(item.short);
            return (
              <button
                key={item.value}
                type="button"
                onClick={() => toggleAsset(item.short)}
                className={`px-3 py-1.5 rounded-lg text-xs font-mono border transition-colors ${
                  active
                    ? 'border-sky-500/60 bg-sky-500/15 text-sky-300 font-semibold'
                    : 'border-slate-800 bg-[#090D16] text-slate-400 hover:text-slate-200'
                }`}
              >
                {item.short}
              </button>
            );
          })}
        </div>
      </section>

      {/* Normalized Return Comparison Chart */}
      <section className="rounded-xl border border-slate-800 bg-[#0F172A] p-5">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <h3 className="text-sm font-semibold text-slate-100">
            Normalized Percentage Return Comparison ({period})
          </h3>
          <button
            type="button"
            onClick={() => fetchComparison(selectedSymbols, period)}
            className="inline-flex items-center gap-1.5 text-xs text-sky-400 hover:text-sky-300"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Recompute
          </button>
        </div>

        <div className="mt-4">
          {loading ? (
            <div className="h-[380px] flex items-center justify-center text-xs font-mono text-slate-400">
              Computing comparative return series...
            </div>
          ) : error ? (
            <div className="h-[380px] flex items-center justify-center text-xs text-rose-400">
              {error}
            </div>
          ) : assets.length > 0 ? (
            <ComparisonPlotlyChart assets={assets} height={380} />
          ) : (
            <div className="h-[380px] flex items-center justify-center text-xs text-slate-400">
              Select at least one asset to compare.
            </div>
          )}
        </div>
      </section>

      {/* Quantitative Metrics & Moving Average Comparison Table */}
      <section className="rounded-xl border border-slate-800 bg-[#0F172A] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800">
          <h3 className="text-sm font-semibold text-slate-100">
            Quantitative Risk, Return & Moving Average Matrix
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-xs font-medium text-slate-400">
                <th className="py-3 px-5">Symbol</th>
                <th className="py-3 px-4">Class</th>
                <th className="py-3 px-4 text-right">Latest Close</th>
                <th className="py-3 px-4 text-right">{period} Return</th>
                <th className="py-3 px-4 text-right">Ann. Volatility</th>
                <th className="py-3 px-4 text-right">Max Drawdown</th>
                <th className="py-3 px-4 text-right">SMA 20</th>
                <th className="py-3 px-4 text-right">SMA 50</th>
                <th className="py-3 px-4 text-right">EMA 20</th>
                <th className="py-3 px-5 text-right">Trend Signal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 text-sm">
              {assets.map((a) => (
                <tr
                  key={a.symbol}
                  onClick={() => setFocusSymbol(a.symbol)}
                  className={`cursor-pointer transition-colors ${
                    focusAsset?.symbol === a.symbol ? 'bg-sky-500/10' : 'hover:bg-slate-800/40'
                  }`}
                >
                  <td className="py-3 px-5 font-mono font-semibold text-slate-100">{a.symbol}</td>
                  <td className="py-3 px-4 text-xs text-slate-400">
                    {a.asset_type === 'crypto' ? 'Crypto' : 'Stock'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-slate-100">
                    {formatPrice(a.summary.latest_close)}
                  </td>
                  <td
                    className={`py-3 px-4 text-right font-mono font-semibold ${
                      a.summary.period_return_pct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {formatPercent(a.summary.period_return_pct)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-slate-300">
                    {a.summary.volatility_pct.toFixed(2)}%
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-rose-400">
                    {a.summary.max_drawdown_pct.toFixed(2)}%
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-amber-300">
                    {formatPrice(a.summary.sma20)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-violet-300">
                    {formatPrice(a.summary.sma50)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-sky-300">
                    {formatPrice(a.summary.ema20)}
                  </td>
                  <td
                    className={`py-3 px-5 text-right font-semibold text-xs ${
                      a.summary.trend === 'Bullish'
                        ? 'text-emerald-400'
                        : a.summary.trend === 'Bearish'
                        ? 'text-rose-400'
                        : 'text-slate-400'
                    }`}
                  >
                    {a.summary.trend}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Single-Asset Moving Average Deep-Dive */}
      {focusAsset && (
        <section className="rounded-xl border border-slate-800 bg-[#0F172A] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Moving Average Crossover Inspection · {focusAsset.symbol}
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Click any row in the matrix above to inspect Price vs SMA 20, SMA 50, and EMA 20 overlays.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {assets.map((a) => (
                <button
                  key={a.symbol}
                  type="button"
                  onClick={() => setFocusSymbol(a.symbol)}
                  className={`px-3 py-1 rounded-lg text-xs font-mono ${
                    focusAsset.symbol === a.symbol
                      ? 'bg-sky-500 text-slate-950 font-semibold'
                      : 'bg-[#090D16] text-slate-300 border border-slate-800'
                  }`}
                >
                  {a.symbol}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-4">
            <AssetPlotlyChart
              symbol={focusAsset.symbol}
              series={focusAsset.series}
              chartMode="line"
              showSma20={true}
              showSma50={true}
              showEma20={true}
              showVolume={false}
              height={340}
            />
          </div>
        </section>
      )}
    </div>
  );
};
