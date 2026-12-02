import React, { useEffect, useRef } from 'react';
import Plotly from 'plotly.js-dist-min';
import type { ChartMode, ComparisonAsset, IndicatorPoint } from '../types/market';

interface SingleAssetChartProps {
  symbol: string;
  series: IndicatorPoint[];
  chartMode: ChartMode;
  showSma20: boolean;
  showSma50: boolean;
  showEma20: boolean;
  showVolume: boolean;
  height?: number;
}

export const AssetPlotlyChart: React.FC<SingleAssetChartProps> = ({
  symbol,
  series,
  chartMode,
  showSma20,
  showSma50,
  showEma20,
  showVolume,
  height = 420,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !series.length) return;

    const x = series.map((p) => p.timestamp);
    const closes = series.map((p) => p.close);
    const isUpOverall = closes[closes.length - 1] >= closes[0];
    const lineColor = isUpOverall ? '#10B981' : '#EF4444';
    const fillColor = isUpOverall ? 'rgba(16, 185, 129, 0.08)' : 'rgba(239, 68, 68, 0.08)';

    const traces: Record<string, unknown>[] = [];

    if (chartMode === 'candlestick') {
      traces.push({
        type: 'candlestick',
        name: symbol,
        x,
        open: series.map((p) => p.open),
        high: series.map((p) => p.high),
        low: series.map((p) => p.low),
        close: closes,
        increasing: { line: { color: '#10B981', width: 1.2 }, fillcolor: '#10B981' },
        decreasing: { line: { color: '#EF4444', width: 1.2 }, fillcolor: '#EF4444' },
        yaxis: 'y',
      });
    } else {
      traces.push({
        type: 'scatter',
        mode: 'lines',
        name: `${symbol} Price`,
        x,
        y: closes,
        line: { color: lineColor, width: 2 },
        fill: 'tozeroy',
        fillcolor: fillColor,
        yaxis: 'y',
        hovertemplate: '%{x}<br>Price: $%{y:,.4f}<extra></extra>',
      });
    }

    if (showSma20) {
      traces.push({
        type: 'scatter',
        mode: 'lines',
        name: 'SMA 20',
        x,
        y: series.map((p) => p.sma20),
        line: { color: '#F59E0B', width: 1.5 },
        yaxis: 'y',
        hovertemplate: 'SMA 20: $%{y:,.4f}<extra></extra>',
      });
    }

    if (showSma50) {
      traces.push({
        type: 'scatter',
        mode: 'lines',
        name: 'SMA 50',
        x,
        y: series.map((p) => p.sma50),
        line: { color: '#A78BFA', width: 1.5 },
        yaxis: 'y',
        hovertemplate: 'SMA 50: $%{y:,.4f}<extra></extra>',
      });
    }

    if (showEma20) {
      traces.push({
        type: 'scatter',
        mode: 'lines',
        name: 'EMA 20',
        x,
        y: series.map((p) => p.ema20),
        line: { color: '#38BDF8', width: 1.5, dash: 'dot' },
        yaxis: 'y',
        hovertemplate: 'EMA 20: $%{y:,.4f}<extra></extra>',
      });
    }

    const hasVolume = showVolume && series.some((p) => p.volume > 0);
    if (hasVolume) {
      const volColors = series.map((p, idx) => {
        const prev = idx > 0 ? series[idx - 1].close : p.open;
        return p.close >= prev ? 'rgba(16, 185, 129, 0.45)' : 'rgba(239, 68, 68, 0.45)';
      });
      traces.push({
        type: 'bar',
        name: 'Volume',
        x,
        y: series.map((p) => p.volume),
        marker: { color: volColors },
        yaxis: 'y2',
        hovertemplate: 'Vol: %{y:,.0f}<extra></extra>',
      });
    }

    const layout: Record<string, unknown> = {
      paper_bgcolor: 'rgba(0,0,0,0)',
      plot_bgcolor: 'rgba(9, 13, 22, 0.45)',
      font: {
        family: 'JetBrains Mono, monospace',
        color: '#94A3B8',
        size: 11,
      },
      margin: { l: 58, r: 18, t: 18, b: 36 },
      height,
      hovermode: 'x unified',
      hoverlabel: {
        bgcolor: '#0F172A',
        bordercolor: '#334155',
        font: { color: '#F8FAFC', family: 'JetBrains Mono, monospace', size: 11 },
      },
      legend: {
        orientation: 'h',
        y: 1.06,
        x: 0,
        font: { size: 11, color: '#CBD5E1' },
      },
      xaxis: {
        type: 'date',
        gridcolor: 'rgba(30, 41, 59, 0.6)',
        linecolor: '#1E293B',
        rangeslider: { visible: false },
        showspikes: true,
        spikecolor: '#475569',
        spikethickness: 1,
        spikedash: 'dot',
      },
      yaxis: {
        domain: hasVolume ? [0.25, 1] : [0, 1],
        gridcolor: 'rgba(30, 41, 59, 0.6)',
        linecolor: '#1E293B',
        tickprefix: '$',
        autorange: true,
        fixedrange: false,
        showspikes: true,
        spikecolor: '#475569',
        spikethickness: 1,
      },
    };

    if (hasVolume) {
      layout.yaxis2 = {
        domain: [0, 0.19],
        gridcolor: 'rgba(30, 41, 59, 0.4)',
        linecolor: '#1E293B',
        showticklabels: true,
        nticks: 3,
      };
    }

    const config: Record<string, unknown> = {
      responsive: true,
      displaylogo: false,
      modeBarButtonsToRemove: ['lasso2d', 'select2d', 'autoScale2d'],
      scrollZoom: true,
    };

    Plotly.react(el, traces, layout, config);

    const observer = new ResizeObserver(() => {
      if (containerRef.current) {
        Plotly.Plots.resize(containerRef.current);
      }
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
    };
  }, [symbol, series, chartMode, showSma20, showSma50, showEma20, showVolume, height]);

  useEffect(() => {
    const el = containerRef.current;
    return () => {
      if (el) Plotly.purge(el);
    };
  }, []);

  return <div ref={containerRef} className="w-full" style={{ minHeight: height }} />;
};

interface ComparisonChartProps {
  assets: ComparisonAsset[];
  height?: number;
}

const COMPARE_COLORS = ['#38BDF8', '#10B981', '#F59E0B', '#A78BFA'];

export const ComparisonPlotlyChart: React.FC<ComparisonChartProps> = ({
  assets,
  height = 380,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !assets.length) return;

    const traces = assets.map((asset, idx) => ({
      type: 'scatter',
      mode: 'lines',
      name: `${asset.symbol} (${asset.asset_type === 'crypto' ? 'Crypto' : 'Stock'})`,
      x: asset.series.map((p) => p.timestamp),
      y: asset.series.map((p) => p.normalized_return_pct),
      line: {
        color: COMPARE_COLORS[idx % COMPARE_COLORS.length],
        width: 2.2,
      },
      hovertemplate: `${asset.symbol}: %{y:+.2f}%<extra></extra>`,
    }));

    const layout: Record<string, unknown> = {
      paper_bgcolor: 'rgba(0,0,0,0)',
      plot_bgcolor: 'rgba(9, 13, 22, 0.45)',
      font: {
        family: 'JetBrains Mono, monospace',
        color: '#94A3B8',
        size: 11,
      },
      margin: { l: 54, r: 18, t: 20, b: 36 },
      height,
      hovermode: 'x unified',
      hoverlabel: {
        bgcolor: '#0F172A',
        bordercolor: '#334155',
        font: { color: '#F8FAFC', family: 'JetBrains Mono, monospace', size: 11 },
      },
      legend: {
        orientation: 'h',
        y: 1.07,
        x: 0,
        font: { size: 11, color: '#CBD5E1' },
      },
      xaxis: {
        type: 'date',
        gridcolor: 'rgba(30, 41, 59, 0.6)',
        linecolor: '#1E293B',
      },
      yaxis: {
        gridcolor: 'rgba(30, 41, 59, 0.6)',
        linecolor: '#1E293B',
        ticksuffix: '%',
        zeroline: true,
        zerolinecolor: '#475569',
        zerolinewidth: 1,
      },
    };

    Plotly.react(el, traces, layout, {
      responsive: true,
      displaylogo: false,
      scrollZoom: true,
    });

    const observer = new ResizeObserver(() => {
      if (containerRef.current) Plotly.Plots.resize(containerRef.current);
    });
    observer.observe(el);

    return () => observer.disconnect();
  }, [assets, height]);

  useEffect(() => {
    const el = containerRef.current;
    return () => {
      if (el) Plotly.purge(el);
    };
  }, []);

  return <div ref={containerRef} className="w-full" style={{ minHeight: height }} />;
};
