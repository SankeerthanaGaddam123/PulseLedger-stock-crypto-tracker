export interface CandlePoint {
  timestamp: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface IndicatorPoint extends CandlePoint {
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

export function computeIndicators(ohlcv: CandlePoint[]): {
  series: IndicatorPoint[];
  summary: IndicatorSummary;
} {
  if (!ohlcv.length) {
    return {
      series: [],
      summary: {
        latest_close: null,
        sma20: null,
        sma50: null,
        ema20: null,
        period_return_pct: 0,
        volatility_pct: 0,
        max_drawdown_pct: 0,
        trend: 'Neutral',
      },
    };
  }

  const closes = ohlcv.map((c) => c.close);
  const firstClose = closes[0] > 0 ? closes[0] : 1;
  const k = 2 / (20 + 1);

  const sma20Arr: number[] = [];
  const sma50Arr: number[] = [];
  const ema20Arr: number[] = [];

  for (let i = 0; i < closes.length; i++) {
    const start20 = Math.max(0, i - 19);
    const slice20 = closes.slice(start20, i + 1);
    sma20Arr.push(slice20.reduce((a, b) => a + b, 0) / slice20.length);

    const start50 = Math.max(0, i - 49);
    const slice50 = closes.slice(start50, i + 1);
    sma50Arr.push(slice50.reduce((a, b) => a + b, 0) / slice50.length);

    if (i === 0) {
      ema20Arr.push(closes[0]);
    } else {
      ema20Arr.push(closes[i] * k + ema20Arr[i - 1] * (1 - k));
    }
  }

  const returns: number[] = [];
  for (let i = 1; i < closes.length; i++) {
    const prev = closes[i - 1] === 0 ? 1 : closes[i - 1];
    returns.push((closes[i] - prev) / prev);
  }

  let volatilityPct = 0;
  if (returns.length > 1) {
    const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
    const variance =
      returns.reduce((sum, r) => sum + (r - mean) * (r - mean), 0) / returns.length;
    volatilityPct = Math.sqrt(variance) * Math.sqrt(252) * 100;
  }

  let runningMax = closes[0];
  let maxDrawdownPct = 0;
  for (const c of closes) {
    if (c > runningMax) runningMax = c;
    const dd = ((c - runningMax) / (runningMax || 1)) * 100;
    if (dd < maxDrawdownPct) maxDrawdownPct = dd;
  }

  const latestClose = closes[closes.length - 1];
  const latestSma20 = sma20Arr[sma20Arr.length - 1];
  const latestSma50 = sma50Arr[sma50Arr.length - 1];
  const latestEma20 = ema20Arr[ema20Arr.length - 1];

  let trend: 'Bullish' | 'Bearish' | 'Neutral' = 'Neutral';
  if (latestClose > latestSma20 && latestSma20 >= latestSma50) {
    trend = 'Bullish';
  } else if (latestClose < latestSma20 && latestSma20 <= latestSma50) {
    trend = 'Bearish';
  }

  const series: IndicatorPoint[] = ohlcv.map((c, idx) => ({
    timestamp: c.timestamp,
    open: Number(c.open.toFixed(6)),
    high: Number(c.high.toFixed(6)),
    low: Number(c.low.toFixed(6)),
    close: Number(c.close.toFixed(6)),
    volume: c.volume,
    sma20: Number(sma20Arr[idx].toFixed(6)),
    sma50: Number(sma50Arr[idx].toFixed(6)),
    ema20: Number(ema20Arr[idx].toFixed(6)),
    normalized_return_pct: Number((((c.close - firstClose) / firstClose) * 100).toFixed(2)),
  }));

  return {
    series,
    summary: {
      latest_close: Number(latestClose.toFixed(6)),
      sma20: Number(latestSma20.toFixed(6)),
      sma50: Number(latestSma50.toFixed(6)),
      ema20: Number(latestEma20.toFixed(6)),
      period_return_pct: Number((((latestClose - firstClose) / firstClose) * 100).toFixed(2)),
      volatility_pct: Number(volatilityPct.toFixed(2)),
      max_drawdown_pct: Number(maxDrawdownPct.toFixed(2)),
      trend,
    },
  };
}
