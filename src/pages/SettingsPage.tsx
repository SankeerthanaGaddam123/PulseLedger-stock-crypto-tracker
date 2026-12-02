import React, { useEffect, useState } from 'react';
import { CheckCircle2, Database, KeyRound, RefreshCw, Save } from 'lucide-react';
import { marketApi } from '../services/api';
import type { AppSettings, ChartMode, SystemStatus } from '../types/market';

interface SettingsPageProps {
  settings: AppSettings;
  onSaveSettings: (updates: Partial<AppSettings>) => Promise<void>;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({ settings, onSaveSettings }) => {
  const [refreshInterval, setRefreshInterval] = useState(settings.refresh_interval_seconds);
  const [enableWs, setEnableWs] = useState(settings.enable_websocket === 'true');
  const [defaultChartType, setDefaultChartType] = useState<ChartMode>(settings.default_chart_type);
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);

  const [systemStatus, setSystemStatus] = useState<SystemStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);

  const loadStatus = async () => {
    setStatusLoading(true);
    try {
      const s = await marketApi.getSystemStatus();
      setSystemStatus(s);
    } catch {
      setSystemStatus(null);
    } finally {
      setStatusLoading(false);
    }
  };

  useEffect(() => {
    loadStatus();
  }, []);

  useEffect(() => {
    setRefreshInterval(settings.refresh_interval_seconds);
    setEnableWs(settings.enable_websocket === 'true');
    setDefaultChartType(settings.default_chart_type);
  }, [settings]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedBanner(false);
    try {
      await onSaveSettings({
        refresh_interval_seconds: refreshInterval,
        enable_websocket: enableWs ? 'true' : 'false',
        default_chart_type: defaultChartType,
      });
      setSavedBanner(true);
      setTimeout(() => setSavedBanner(false), 3000);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Application Preferences */}
      <section className="rounded-xl border border-slate-800 bg-[#0F172A] p-6">
        <div className="border-b border-slate-800 pb-4">
          <h2 className="text-base font-semibold text-slate-100">
            Dashboard & Streaming Preferences
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Preferences are persisted in SQLite and applied immediately across your workspace.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label htmlFor="refresh-interval-select" className="block text-xs font-medium text-slate-300 mb-2">
                Stock Auto-Refresh Interval
              </label>
              <select
                id="refresh-interval-select"
                value={refreshInterval}
                onChange={(e) => setRefreshInterval(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#090D16] px-3.5 py-2.5 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
              >
                <option value="15">Every 15 seconds</option>
                <option value="30">Every 30 seconds (Recommended)</option>
                <option value="60">Every 60 seconds</option>
                <option value="0">Manual refresh only</option>
              </select>
            </div>

            <div>
              <label htmlFor="default-chart-select" className="block text-xs font-medium text-slate-300 mb-2">
                Default Chart Style
              </label>
              <select
                id="default-chart-select"
                value={defaultChartType}
                onChange={(e) => setDefaultChartType(e.target.value as ChartMode)}
                className="w-full rounded-lg border border-slate-700 bg-[#090D16] px-3.5 py-2.5 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
              >
                <option value="candlestick">OHLC Candlestick Chart</option>
                <option value="line">Line / Area Chart</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#090D16] p-4">
            <div>
              <p className="text-sm font-medium text-slate-100">
                Real-Time WebSocket Cryptocurrency Streaming
              </p>
              <p className="text-xs text-slate-400 mt-0.5">
                Subscribe to live Binance miniTicker price streams and instant price-alert broadcasts.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={enableWs}
              onClick={() => setEnableWs((v) => !v)}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                enableWs ? 'bg-sky-500' : 'bg-slate-700'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white transition ${
                  enableWs ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between pt-2">
            {savedBanner ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
                <CheckCircle2 className="h-4 w-4" />
                Settings saved to SQLite
              </span>
            ) : (
              <span />
            )}

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-lg bg-sky-500 px-5 py-2.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50 transition-colors"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Saving...' : 'Save Preferences'}
            </button>
          </div>
        </form>
      </section>

      {/* Database & Backend Architecture Status */}
      <section className="rounded-xl border border-slate-800 bg-[#0F172A] p-6">
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div className="flex items-center gap-2.5">
            <Database className="h-4 w-4 text-sky-400" />
            <h3 className="text-base font-semibold text-slate-100">
              Backend & SQLite Database Diagnostics
            </h3>
          </div>
          <button
            type="button"
            onClick={loadStatus}
            className="inline-flex items-center gap-1.5 text-xs text-sky-400 hover:text-sky-300"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>

        {statusLoading ? (
          <div className="py-6 text-xs font-mono text-slate-400">Checking backend diagnostics...</div>
        ) : systemStatus ? (
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="rounded-lg border border-slate-800 bg-[#090D16] p-4 space-y-2">
              <p className="text-slate-400">Database Engine</p>
              <p className="font-mono text-slate-100">{systemStatus.database_engine}</p>
              <p className="text-slate-500">
                File: {systemStatus.database_path} ({systemStatus.database_size_kb} KB)
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#090D16] p-4 space-y-2">
              <p className="text-slate-400">Stored SQLite Records</p>
              <p className="font-mono text-slate-100">
                {systemStatus.cached_candles_count} Cached Candles · {systemStatus.watchlist_count} Watchlist · {systemStatus.alerts_count} Alerts
              </p>
              <p className="text-slate-500">
                Active WebSocket Clients: {systemStatus.websocket_clients}
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#090D16] p-4 space-y-1.5">
              <p className="text-slate-400">Stock Market Provider</p>
              <p className="font-mono text-slate-100">{systemStatus.providers.stocks}</p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#090D16] p-4 space-y-1.5">
              <p className="text-slate-400">Cryptocurrency Provider</p>
              <p className="font-mono text-slate-100">{systemStatus.providers.crypto}</p>
            </div>
          </div>
        ) : (
          <p className="py-4 text-xs text-slate-400">
            Running against FastAPI backend or diagnostics endpoint unavailable.
          </p>
        )}
      </section>

      {/* Environment & API Credentials Guide */}
      <section className="rounded-xl border border-slate-800 bg-[#0F172A] p-6">
        <div className="flex items-center gap-2.5 border-b border-slate-800 pb-4">
          <KeyRound className="h-4 w-4 text-amber-400" />
          <h3 className="text-base font-semibold text-slate-100">
            API Credentials & MySQL Migration Configuration
          </h3>
        </div>
        <div className="mt-4 space-y-3 text-xs text-slate-300 leading-relaxed">
          <p>
            Public Yahoo Finance, Binance Spot, and CoinGecko endpoints work out of the box with zero API keys required. Secret keys are always read exclusively on the server from <code className="font-mono text-sky-300">.env</code> and never exposed to the browser.
          </p>
          <ul className="list-disc pl-5 space-y-1.5 text-slate-400">
            <li>
              <strong className="text-slate-200">COINGECKO_API_KEY</strong>: Optional Demo/Pro key from coingecko.com/en/api to raise CoinGecko rate limits.
            </li>
            <li>
              <strong className="text-slate-200">DATABASE_URL</strong>: Defaults to <code className="font-mono text-slate-300">sqlite:///./market_tracker.db</code>. Set <code className="font-mono text-slate-300">mysql+pymysql://user:pass@host:3306/market_tracker</code> in FastAPI mode to switch to MySQL without code changes.
            </li>
            <li>
              <strong className="text-slate-200">FastAPI Standalone Backend</strong>: Run <code className="font-mono text-slate-300">uvicorn backend.main:app --port 8000</code> after <code className="font-mono text-slate-300">pip install -r requirements.txt</code>; the Node proxy automatically routes all <code className="font-mono text-slate-300">/api/*</code> and <code className="font-mono text-slate-300">/ws/market</code> traffic to FastAPI.
            </li>
          </ul>
        </div>
      </section>
    </div>
  );
};
