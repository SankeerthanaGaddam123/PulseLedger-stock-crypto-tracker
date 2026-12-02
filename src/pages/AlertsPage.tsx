import React, { useMemo, useState } from 'react';
import { Bell, BellPlus, BellRing, Check, Trash2 } from 'lucide-react';
import type { AssetQuote, AssetType, PriceAlert } from '../types/market';
import { formatPercent, formatPrice, formatTimestamp } from '../utils/format';

interface AlertsPageProps {
  alerts: PriceAlert[];
  allStocks: AssetQuote[];
  allCryptos: AssetQuote[];
  loading: boolean;
  onCreateAlert: (payload: {
    symbol: string;
    name: string;
    asset_type: AssetType;
    condition: 'above' | 'below';
    target_price: number;
    reference_price?: number;
  }) => Promise<void>;
  onAcknowledgeAlert: (id: number) => Promise<void>;
  onDeleteAlert: (id: number) => Promise<void>;
}

export const AlertsPage: React.FC<AlertsPageProps> = ({
  alerts,
  allStocks,
  allCryptos,
  loading,
  onCreateAlert,
  onAcknowledgeAlert,
  onDeleteAlert,
}) => {
  const catalog = useMemo(() => [...allCryptos, ...allStocks], [allCryptos, allStocks]);
  const [selectedKey, setSelectedKey] = useState<string>('crypto:BTC');
  const [condition, setCondition] = useState<'above' | 'below'>('above');
  const [targetPrice, setTargetPrice] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedAsset = useMemo(() => {
    const [t, sym] = selectedKey.split(':');
    return catalog.find((a) => a.asset_type === t && a.symbol === sym) || catalog[0] || null;
  }, [selectedKey, catalog]);

  const handleAssetChange = (val: string) => {
    setSelectedKey(val);
    const [t, sym] = val.split(':');
    const found = catalog.find((a) => a.asset_type === t && a.symbol === sym);
    if (found) {
      const factor = condition === 'above' ? 1.02 : 0.98;
      setTargetPrice((found.price * factor).toFixed(found.price < 1 ? 4 : 2));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAsset) return;
    const priceNum = Number(targetPrice || selectedAsset.price * (condition === 'above' ? 1.02 : 0.98));
    if (!Number.isFinite(priceNum) || priceNum <= 0) {
      setError('Enter a valid positive target price.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onCreateAlert({
        symbol: selectedAsset.symbol,
        name: selectedAsset.name,
        asset_type: selectedAsset.asset_type,
        condition,
        target_price: priceNum,
        reference_price: selectedAsset.price,
      });
      setTargetPrice('');
    } catch (err: any) {
      setError(err?.message || 'Failed to create price alert.');
    } finally {
      setSubmitting(false);
    }
  };

  const triggeredAlerts = alerts.filter((a) => a.is_triggered);
  const activeAlerts = alerts.filter((a) => !a.is_triggered);

  return (
    <div className="space-y-6">
      {/* Create New Alert Panel */}
      <section className="rounded-xl border border-slate-800 bg-[#0F172A] p-5">
        <div className="border-b border-slate-800 pb-4">
          <h2 className="text-base font-semibold text-slate-100">Create Price Alert</h2>
          <p className="mt-1 text-xs text-slate-400">
            Alerts are stored in SQLite and evaluated automatically against live crypto WebSocket ticks and stock refreshes.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-4">
            <label htmlFor="alert-asset-select" className="block text-xs font-medium text-slate-300 mb-1.5">
              Asset
            </label>
            <select
              id="alert-asset-select"
              value={selectedKey}
              onChange={(e) => handleAssetChange(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#090D16] px-3 py-2.5 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
            >
              <optgroup label="Cryptocurrencies">
                {allCryptos.map((c) => (
                  <option key={`crypto:${c.symbol}`} value={`crypto:${c.symbol}`}>
                    {c.symbol} — {c.name} ({formatPrice(c.price)})
                  </option>
                ))}
              </optgroup>
              <optgroup label="Stocks">
                {allStocks.map((s) => (
                  <option key={`stock:${s.symbol}`} value={`stock:${s.symbol}`}>
                    {s.symbol} — {s.name} ({formatPrice(s.price)})
                  </option>
                ))}
              </optgroup>
            </select>
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Condition</label>
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#090D16] p-1 border border-slate-700">
              <button
                type="button"
                onClick={() => setCondition('above')}
                className={`py-1.5 rounded-md text-xs font-medium transition-colors ${
                  condition === 'above'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Above
              </button>
              <button
                type="button"
                onClick={() => setCondition('below')}
                className={`py-1.5 rounded-md text-xs font-medium transition-colors ${
                  condition === 'below'
                    ? 'bg-rose-500/20 text-rose-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Below
              </button>
            </div>
          </div>

          <div className="md:col-span-3">
            <label htmlFor="alert-target-input" className="block text-xs font-medium text-slate-300 mb-1.5">
              Target Price (Current: {selectedAsset ? formatPrice(selectedAsset.price) : '—'})
            </label>
            <input
              id="alert-target-input"
              type="number"
              step="any"
              min="0.000001"
              value={targetPrice}
              onChange={(e) => setTargetPrice(e.target.value)}
              placeholder={
                selectedAsset
                  ? (selectedAsset.price * (condition === 'above' ? 1.02 : 0.98)).toFixed(
                      selectedAsset.price < 1 ? 4 : 2
                    )
                  : '0.00'
              }
              className="w-full rounded-lg border border-slate-700 bg-[#090D16] px-3.5 py-2.5 text-sm font-mono text-slate-100 focus:border-sky-500 focus:outline-none"
              required
            />
          </div>

          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={submitting || !selectedAsset}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-sky-500 px-4 py-2.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50 transition-colors"
            >
              <BellPlus className="h-4 w-4" />
              {submitting ? 'Saving...' : 'Create Alert'}
            </button>
          </div>
        </form>
        {error && <p className="mt-3 text-xs text-rose-400">{error}</p>}
      </section>

      {/* Triggered Alerts */}
      <section className="rounded-xl border border-slate-800 bg-[#0F172A] overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <BellRing className="h-4 w-4 text-amber-400" />
            <h3 className="text-sm font-semibold text-slate-100">
              Triggered Alerts ({triggeredAlerts.length})
            </h3>
          </div>
          <span className="text-xs text-slate-400">Crossed target threshold</span>
        </div>

        {triggeredAlerts.length === 0 ? (
          <div className="p-6 text-xs text-slate-500">
            No alerts have triggered yet. Once an asset crosses your target price, it will appear here immediately.
          </div>
        ) : (
          <div className="divide-y divide-slate-800">
            {triggeredAlerts.map((alert) => (
              <div
                key={alert.id}
                className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5"
              >
                <div>
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono text-sm font-semibold text-slate-100">
                      {alert.symbol}
                    </span>
                    <span className="text-xs text-slate-400">{alert.name}</span>
                    <span
                      className={`text-xs font-medium ${
                        alert.condition === 'above' ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      Crossed {alert.condition} {formatPrice(alert.target_price)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs font-mono text-slate-400">
                    Triggered at {formatPrice(alert.triggered_price)} · {formatTimestamp(alert.triggered_at)}
                    {alert.acknowledged ? ' · Acknowledged' : ' · Unread'}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {!alert.acknowledged && (
                    <button
                      type="button"
                      onClick={() => onAcknowledgeAlert(alert.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-300 hover:bg-amber-500/20"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Acknowledge
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onDeleteAlert(alert.id)}
                    aria-label={`Delete alert ${alert.id}`}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Active Monitoring Alerts */}
      <section className="rounded-xl border border-slate-800 bg-[#0F172A] overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-sky-400" />
            <h3 className="text-sm font-semibold text-slate-100">
              Active Monitoring Alerts ({activeAlerts.length})
            </h3>
          </div>
        </div>

        {loading && alerts.length === 0 ? (
          <div className="p-6 text-xs font-mono text-slate-400">Loading alerts...</div>
        ) : activeAlerts.length === 0 ? (
          <div className="p-6 text-xs text-slate-500">
            No active monitoring alerts. Use the form above to set a price target.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-xs font-medium text-slate-400">
                  <th className="py-3 px-5">Asset</th>
                  <th className="py-3 px-4">Condition</th>
                  <th className="py-3 px-4 text-right">Target Price</th>
                  <th className="py-3 px-4 text-right">Live Price</th>
                  <th className="py-3 px-4 text-right">Distance</th>
                  <th className="py-3 px-4">Created</th>
                  <th className="py-3 px-5 text-right">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 text-sm">
                {activeAlerts.map((alert) => {
                  const live = catalog.find(
                    (a) => a.asset_type === alert.asset_type && a.symbol === alert.symbol
                  );
                  const currentPrice = live?.price ?? alert.reference_price;
                  const diffPct =
                    currentPrice && currentPrice > 0
                      ? ((alert.target_price - currentPrice) / currentPrice) * 100
                      : null;
                  return (
                    <tr key={alert.id} className="hover:bg-slate-800/40">
                      <td className="py-3 px-5">
                        <span className="font-mono font-semibold text-slate-100">
                          {alert.symbol}
                        </span>
                        <span className="ml-2 text-xs text-slate-400">{alert.name}</span>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`text-xs font-medium ${
                            alert.condition === 'above' ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          Price goes {alert.condition}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-slate-100">
                        {formatPrice(alert.target_price)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-slate-300">
                        {formatPrice(currentPrice)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-slate-400">
                        {diffPct !== null ? formatPercent(diffPct) : '—'}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500">
                        {formatTimestamp(alert.created_at)}
                      </td>
                      <td className="py-3 px-5 text-right">
                        <button
                          type="button"
                          onClick={() => onDeleteAlert(alert.id)}
                          aria-label={`Delete alert ${alert.id}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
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
