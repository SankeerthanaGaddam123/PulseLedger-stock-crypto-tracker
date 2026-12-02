import React, { useState } from 'react';
import { BellPlus, LineChart, Plus, Star, Trash2 } from 'lucide-react';
import type { AssetQuote, AssetType, WatchlistItem } from '../types/market';
import { formatCompactCurrency, formatPercent, formatPrice } from '../utils/format';

interface WatchlistPageProps {
  items: WatchlistItem[];
  allStocks: AssetQuote[];
  allCryptos: AssetQuote[];
  loading: boolean;
  onAdd: (asset: { symbol: string; name: string; asset_type: AssetType }) => Promise<void>;
  onRemove: (assetType: AssetType, symbol: string) => Promise<void>;
  onNavigateAsset: (assetType: AssetType, symbol: string) => void;
  onOpenAlertModal: (asset: { symbol: string; name: string; asset_type: AssetType; price: number }) => void;
}

export const WatchlistPage: React.FC<WatchlistPageProps> = ({
  items,
  allStocks,
  allCryptos,
  loading,
  onAdd,
  onRemove,
  onNavigateAsset,
  onOpenAlertModal,
}) => {
  const [filter, setFilter] = useState<'all' | 'stock' | 'crypto'>('all');
  const [selectedAssetKey, setSelectedAssetKey] = useState<string>('stock:AAPL');
  const [adding, setAdding] = useState(false);

  const combinedCatalog = [...allStocks, ...allCryptos];
  const existingKeys = new Set(items.map((i) => `${i.asset_type}:${i.symbol}`));

  const filtered = items.filter((i) => (filter === 'all' ? true : i.asset_type === filter));

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const [aType, sym] = selectedAssetKey.split(':') as [AssetType, string];
    const match = combinedCatalog.find((a) => a.asset_type === aType && a.symbol === sym);
    if (!match) return;
    setAdding(true);
    try {
      await onAdd({ symbol: match.symbol, name: match.name, asset_type: match.asset_type });
    } finally {
      setAdding(false);
    }
  };

  const handleSeedStarters = async () => {
    setAdding(true);
    try {
      const starters = [
        { symbol: 'AAPL', name: 'Apple Inc.', asset_type: 'stock' as const },
        { symbol: 'NVDA', name: 'NVIDIA Corporation', asset_type: 'stock' as const },
        { symbol: 'BTC', name: 'Bitcoin', asset_type: 'crypto' as const },
        { symbol: 'ETH', name: 'Ethereum', asset_type: 'crypto' as const },
      ];
      for (const s of starters) {
        await onAdd(s);
      }
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Add Asset & Filter Bar */}
      <section className="rounded-xl border border-slate-800 bg-[#0F172A] p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-1 rounded-lg bg-[#090D16] p-1 border border-slate-800 w-fit">
            {(['all', 'stock', 'crypto'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  filter === tab
                    ? 'bg-sky-500 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab === 'all' ? 'All Assets' : tab === 'stock' ? 'Stocks' : 'Cryptocurrency'}
              </button>
            ))}
          </div>

          <form onSubmit={handleQuickAdd} className="flex flex-wrap items-center gap-2">
            <select
              value={selectedAssetKey}
              onChange={(e) => setSelectedAssetKey(e.target.value)}
              aria-label="Select asset to add to watchlist"
              className="rounded-lg border border-slate-700 bg-[#090D16] px-3 py-2 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
            >
              <optgroup label="Stocks">
                {allStocks.map((s) => (
                  <option key={`stock:${s.symbol}`} value={`stock:${s.symbol}`}>
                    {s.symbol} — {s.name} {existingKeys.has(`stock:${s.symbol}`) ? '(Saved)' : ''}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Cryptocurrencies">
                {allCryptos.map((c) => (
                  <option key={`crypto:${c.symbol}`} value={`crypto:${c.symbol}`}>
                    {c.symbol} — {c.name} {existingKeys.has(`crypto:${c.symbol}`) ? '(Saved)' : ''}
                  </option>
                ))}
              </optgroup>
            </select>
            <button
              type="submit"
              disabled={adding}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              {adding ? 'Adding...' : 'Add to Watchlist'}
            </button>
          </form>
        </div>
      </section>

      {/* Watchlist Table */}
      <section className="rounded-xl border border-slate-800 bg-[#0F172A] overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-100">Saved Watchlist</h2>
            <p className="text-xs text-slate-400">
              Persisted in SQLite across sessions · {items.length} tracked asset{items.length === 1 ? '' : 's'}
            </p>
          </div>
        </div>

        {loading && items.length === 0 ? (
          <div className="p-6 text-xs font-mono text-slate-400">Loading saved watchlist...</div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center">
            <Star className="h-8 w-8 text-slate-600 mx-auto" />
            <h3 className="mt-3 text-sm font-semibold text-slate-200">
              {items.length === 0 ? 'No Assets in Your Watchlist Yet' : 'No Matching Assets in Filter'}
            </h3>
            <p className="mt-1 text-xs text-slate-400 max-w-md mx-auto">
              Add your favorite stocks or cryptocurrencies above, or star any asset from the Stock Market or Cryptocurrency views.
            </p>
            {items.length === 0 && (
              <button
                type="button"
                onClick={handleSeedStarters}
                disabled={adding}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Starter Assets (AAPL, NVDA, BTC, ETH)
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-xs font-medium text-slate-400">
                  <th className="py-3 px-5">Symbol</th>
                  <th className="py-3 px-4">Asset Name</th>
                  <th className="py-3 px-4">Class</th>
                  <th className="py-3 px-4 text-right">Latest Price</th>
                  <th className="py-3 px-4 text-right">Change %</th>
                  <th className="py-3 px-4 text-right">High / Low</th>
                  <th className="py-3 px-4 text-right">Volume</th>
                  <th className="py-3 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 text-sm">
                {filtered.map((item) => {
                  const q = item.quote;
                  const up = (q?.change_pct ?? 0) >= 0;
                  return (
                    <tr key={`${item.asset_type}:${item.symbol}`} className="hover:bg-slate-800/40 transition-colors">
                      <td className="py-3 px-5 font-mono font-semibold text-slate-100">
                        {item.symbol}
                      </td>
                      <td className="py-3 px-4 text-slate-300">{item.name}</td>
                      <td className="py-3 px-4 text-xs text-slate-400">
                        {item.asset_type === 'crypto' ? 'Cryptocurrency' : 'Stock'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-slate-100">
                        {q ? formatPrice(q.price) : '—'}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono font-medium ${
                          up ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {q ? formatPercent(q.change_pct) : '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-slate-400">
                        {q ? `${formatPrice(q.high)} / ${formatPrice(q.low)}` : '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-slate-300">
                        {q ? formatCompactCurrency(q.volume) : '—'}
                      </td>
                      <td className="py-3 px-5">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => onNavigateAsset(item.asset_type, item.symbol)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-[#090D16] px-2.5 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
                          >
                            <LineChart className="h-3.5 w-3.5" />
                            Chart
                          </button>
                          {q && (
                            <button
                              type="button"
                              onClick={() =>
                                onOpenAlertModal({
                                  symbol: item.symbol,
                                  name: item.name,
                                  asset_type: item.asset_type,
                                  price: q.price,
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-[#090D16] px-2.5 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
                            >
                              <BellPlus className="h-3.5 w-3.5" />
                              Alert
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onRemove(item.asset_type, item.symbol)}
                            aria-label={`Remove ${item.symbol} from watchlist`}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400 transition-colors"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
