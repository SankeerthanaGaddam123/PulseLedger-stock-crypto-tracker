import React, { useState } from 'react';
import { BellPlus, X } from 'lucide-react';
import type { AssetType } from '../types/market';
import { formatPrice } from '../utils/format';

interface AlertModalProps {
  asset: {
    symbol: string;
    name: string;
    asset_type: AssetType;
    price: number;
  };
  onClose: () => void;
  onCreate: (payload: {
    symbol: string;
    name: string;
    asset_type: AssetType;
    condition: 'above' | 'below';
    target_price: number;
    reference_price: number;
  }) => Promise<void>;
}

export const AlertModal: React.FC<AlertModalProps> = ({ asset, onClose, onCreate }) => {
  const [condition, setCondition] = useState<'above' | 'below'>('above');
  const [targetPrice, setTargetPrice] = useState<string>(
    (asset.price * 1.02).toFixed(asset.price < 1 ? 4 : 2)
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(targetPrice);
    if (!Number.isFinite(num) || num <= 0) {
      setError('Enter a valid positive target price.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onCreate({
        symbol: asset.symbol,
        name: asset.name,
        asset_type: asset.asset_type,
        condition,
        target_price: num,
        reference_price: asset.price,
      });
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to create alert.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="alert-modal-title"
    >
      <div className="w-full max-w-md rounded-xl border border-slate-800 bg-[#0F172A] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h2 id="alert-modal-title" className="text-base font-semibold text-slate-100">
              Set Price Alert · {asset.symbol}
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              {asset.name} · Current Price:{' '}
              <span className="font-mono text-slate-200">{formatPrice(asset.price)}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100 transition-colors"
            aria-label="Close alert dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-2">
              Trigger Condition
            </label>
            <div className="grid grid-cols-2 gap-2 p-1 rounded-lg bg-[#090D16] border border-slate-800">
              <button
                type="button"
                onClick={() => setCondition('above')}
                className={`py-2 px-3 rounded-md text-xs font-medium transition-colors ${
                  condition === 'above'
                    ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Price Goes Above
              </button>
              <button
                type="button"
                onClick={() => setCondition('below')}
                className={`py-2 px-3 rounded-md text-xs font-medium transition-colors ${
                  condition === 'below'
                    ? 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Price Goes Below
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="target-price-input" className="block text-xs font-medium text-slate-300 mb-2">
              Target Price (USD)
            </label>
            <input
              id="target-price-input"
              type="number"
              step="any"
              min="0.000001"
              value={targetPrice}
              onChange={(e) => setTargetPrice(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#090D16] px-3.5 py-2.5 text-sm font-mono text-slate-100 focus:border-sky-500 focus:outline-none"
              required
            />
          </div>

          {error && (
            <p className="text-xs text-rose-400">{error}</p>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50 transition-colors"
            >
              <BellPlus className="h-3.5 w-3.5" />
              {submitting ? 'Saving...' : 'Create Alert'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
