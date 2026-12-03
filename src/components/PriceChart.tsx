import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineStyle,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type ISeriesApi,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts';
import type { Kline } from '../services/tokenDetail';

/**
 * TradingView-grade Interactive Candlestick + Volume Histogram Chart
 * powered by `lightweight-charts` v5, styled for FOLDEXC's Retro OS
 * Paper & Ink theme in both Light and Dark modes.
 */

export interface PriceChartProps {
  /** OHLCV bars, oldest first. */
  series: Kline[];
  /** Timestamps (epoch ms) where a headline was published. */
  eventTimes: number[];
  /** Optional map of event timestamp -> headline for hover tooltip. */
  eventTitles?: Map<number, string>;
  /** Colour of the current-price tag, matching the token's 24h direction. */
  up: boolean;
  /** Called when an event dot is clicked. */
  onEventClick?: (time: number) => void;
  /** Height of the plot area in pixels. */
  height?: number;
  /** Draw the volume bars under the candlesticks. */
  showVolume?: boolean;
  /** Draw the candlesticks. (`false` gives the volume-only view.) */
  showPrice?: boolean;
}

interface CrosshairReadout {
  time: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
  headline?: string;
}

function formatPrice(v: number): string {
  if (!Number.isFinite(v)) return '0';
  if (v >= 1000) return v.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
  if (v >= 1) return v.toFixed(2);
  if (v >= 0.01) return v.toFixed(4);
  return v.toFixed(6);
}

function formatVol(v: number): string {
  if (!Number.isFinite(v) || v <= 0) return '0';
  if (v >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e6) return `$${(v / 1e6).toFixed(2)}M`;
  if (v >= 1e3) return `$${(v / 1e3).toFixed(1)}K`;
  return `$${v.toFixed(0)}`;
}

function formatTimestamp(ms: number): string {
  return new Date(ms).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function getThemeColors() {
  const dark =
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
  return dark
    ? {
        bg: '#161615',
        text: '#a3a098',
        grid: 'rgba(255, 255, 255, 0.06)',
        border: '#2e2e2b',
        crosshair: '#78756e',
      }
    : {
        bg: '#f4f3ee',
        text: '#57534e',
        grid: 'rgba(24, 24, 24, 0.07)',
        border: '#cfcbc0',
        crosshair: '#57534e',
      };
}

export function PriceChart({
  series,
  eventTimes,
  eventTitles,
  up,
  onEventClick,
  height = 260,
  showVolume = true,
  showPrice = true,
}: PriceChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const [readout, setReadout] = useState<CrosshairReadout | null>(null);

  const normalized = useMemo(() => {
    const bySec = new Map<number, Kline>();
    for (const k of series) {
      if (!Number.isFinite(k.t) || !Number.isFinite(k.c) || k.c <= 0) continue;
      const sec = Math.floor(k.t / 1000);
      bySec.set(sec, k);
    }
    return [...bySec.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([sec, k]) => ({ sec, k }));
  }, [series]);

  const isLineSeries = useMemo(
    () =>
      normalized.length >= 2 &&
      normalized.every(
        ({ k }) => Math.abs(k.h - k.l) <= 1e-12 && Math.abs(k.c - k.o) <= 1e-12,
      ),
    [normalized],
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el || normalized.length < 2) return;

    const colors = getThemeColors();
    const chart = createChart(el, {
      width: el.clientWidth || 720,
      height,
      layout: {
        background: { type: ColorType.Solid, color: colors.bg },
        textColor: colors.text,
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
        fontSize: 10.5,
      },
      localization: {
        locale: 'en-US',
        dateFormat: 'MMM dd, yyyy',
        timeFormatter: (time: number) => {
          const d = new Date(time * 1000);
          return d.toLocaleString('en-US', {
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
          });
        },
      },
      grid: {
        vertLines: { color: colors.grid, style: LineStyle.Dotted },
        horzLines: { color: colors.grid, style: LineStyle.Dotted },
      },
      rightPriceScale: {
        borderColor: colors.border,
        scaleMargins: showPrice
          ? { top: 0.08, bottom: showVolume ? 0.24 : 0.06 }
          : { top: 0.08, bottom: 0.04 },
      },
      timeScale: {
        borderColor: colors.border,
        timeVisible: true,
        secondsVisible: false,
        barSpacing: 6,
        minBarSpacing: 3,
        rightOffset: 6,
        tickMarkFormatter: (time: number, tickMarkType: number) => {
          const d = new Date(time * 1000);
          if (tickMarkType === 0) {
            return d.toLocaleDateString('en-US', { year: 'numeric' });
          }
          if (tickMarkType === 1) {
            return d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
          }
          if (tickMarkType === 2) {
            return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
          }
          return d.toLocaleTimeString('en-US', {
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
          });
        },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: colors.crosshair, style: LineStyle.Dashed, width: 1 },
        horzLine: { color: colors.crosshair, style: LineStyle.Dashed, width: 1 },
      },
      handleScroll: { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true },
      handleScale: { mouseWheel: true, pinch: true, axisPressedMouseMove: true },
    });
    chartRef.current = chart;

    const lastClose = normalized[normalized.length - 1].k.c;
    const precision = lastClose >= 1000 ? 1 : lastClose >= 1 ? 2 : lastClose >= 0.01 ? 4 : 6;
    const minMove = Math.pow(10, -precision);
    const accent = up ? '#16A34A' : '#DC2626';

    let mainSeries: ISeriesApi<'Candlestick'> | null = null;

    if (showPrice) {
      const candles = chart.addSeries(CandlestickSeries, {
        upColor: '#16A34A',
        downColor: '#DC2626',
        borderUpColor: '#16A34A',
        borderDownColor: '#DC2626',
        wickUpColor: '#16A34A',
        wickDownColor: '#DC2626',
        priceLineVisible: true,
        priceLineColor: accent,
        priceLineStyle: LineStyle.Dashed,
        lastValueVisible: true,
        priceFormat: { type: 'price', precision, minMove },
      });
      candles.setData(
        normalized.map(({ sec, k }) => ({
          time: sec as UTCTimestamp,
          open: k.o,
          high: k.h,
          low: k.l,
          close: k.c,
        })),
      );
      mainSeries = candles;

      if (eventTimes.length > 0 && mainSeries) {
        const markerBySec = new Map<number, { time: UTCTimestamp; eventMs: number }>();
        for (const evMs of eventTimes) {
          let bestIdx = 0;
          let bestDiff = Infinity;
          for (let i = 0; i < normalized.length; i++) {
            const diff = Math.abs(normalized[i].k.t - evMs);
            if (diff < bestDiff) {
              bestDiff = diff;
              bestIdx = i;
            }
          }
          const matchedSec = normalized[bestIdx].sec;
          if (!markerBySec.has(matchedSec)) {
            markerBySec.set(matchedSec, {
              time: matchedSec as UTCTimestamp,
              eventMs: evMs,
            });
          }
        }
        const markers: SeriesMarker<Time>[] = [...markerBySec.values()]
          .sort((a, b) => Number(a.time) - Number(b.time))
          .map((m) => ({
            time: m.time,
            position: 'aboveBar',
            color: '#2563EB',
            shape: 'circle',
            size: 1,
          }));
        if (markers.length > 0) {
          createSeriesMarkers(mainSeries, markers);
        }
      }
    }

    if (showVolume) {
      const volSeries = chart.addSeries(HistogramSeries, {
        priceFormat: { type: 'volume' },
        priceScaleId: showPrice ? 'vol' : 'right',
        lastValueVisible: !showPrice,
      });
      if (showPrice) {
        chart.priceScale('vol').applyOptions({
          scaleMargins: { top: 0.78, bottom: 0 },
        });
      }
      volSeries.setData(
        normalized.map(({ sec, k }) => {
          const barUp = k.c >= k.o;
          return {
            time: sec as UTCTimestamp,
            value: k.v,
            color: barUp ? 'rgba(22, 163, 74, 0.38)' : 'rgba(220, 38, 38, 0.38)',
          };
        }),
      );
    }

    if (normalized.length < 60) {
      chart.timeScale().setVisibleLogicalRange({
        from: normalized.length - 90,
        to: normalized.length + 5,
      });
    } else {
      chart.timeScale().fitContent();
    }

    const bySecLookup = new Map(normalized.map(({ sec, k }) => [sec, k]));
    chart.subscribeCrosshairMove((param) => {
      if (!param.time || typeof param.time !== 'number') {
        setReadout(null);
        return;
      }
      const k = bySecLookup.get(param.time);
      if (!k) {
        setReadout(null);
        return;
      }
      let headline: string | undefined;
      if (eventTitles && eventTimes.length > 0) {
        const near = eventTimes.find((et) => Math.abs(et - k.t) < 2 * 3600 * 1000);
        if (near !== undefined) headline = eventTitles.get(near);
      }
      setReadout({ time: k.t, o: k.o, h: k.h, l: k.l, c: k.c, v: k.v, headline });
    });

    if (onEventClick && eventTimes.length > 0) {
      chart.subscribeClick((param) => {
        if (!param.time || typeof param.time !== 'number') return;
        const k = bySecLookup.get(param.time);
        if (!k) return;
        const near = eventTimes.find((et) => Math.abs(et - k.t) < 4 * 3600 * 1000);
        if (near !== undefined) onEventClick(near);
      });
    }

    const ro = new ResizeObserver(() => {
      if (!el) return;
      chart.applyOptions({ width: el.clientWidth || 720, height });
    });
    ro.observe(el);

    const mo = new MutationObserver(() => {
      const next = getThemeColors();
      chart.applyOptions({
        layout: {
          background: { type: ColorType.Solid, color: next.bg },
          textColor: next.text,
        },
        grid: {
          vertLines: { color: next.grid },
          horzLines: { color: next.grid },
        },
        rightPriceScale: { borderColor: next.border },
        timeScale: { borderColor: next.border },
        crosshair: {
          vertLine: { color: next.crosshair },
          horzLine: { color: next.crosshair },
        },
      });
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

    return () => {
      mo.disconnect();
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
    };
  }, [normalized, isLineSeries, eventTimes, eventTitles, up, onEventClick, height, showVolume, showPrice]);

  if (normalized.length < 2) {
    return (
      <div
        className="flex items-center justify-center rounded-[4px] border border-dashed border-[var(--surface-line)] text-xs text-[var(--text-quaternary)]"
        style={{ height }}
      >
        No chart data available for this token.
      </div>
    );
  }

  const latest = normalized[normalized.length - 1].k;
  const active = readout ?? {
    time: latest.t,
    o: latest.o,
    h: latest.h,
    l: latest.l,
    c: latest.c,
    v: latest.v,
  };

  return (
    <div className="relative w-full select-none overflow-hidden rounded-[4px] border border-[var(--border-subtle)]">
      {/* Live / Crosshair OHLCV Readout Bar */}
      <div className="pointer-events-none absolute left-2.5 top-2 z-10 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 rounded-[4px] border border-[var(--border-subtle)] bg-[var(--bg-surface)]/90 px-2 py-0.5 font-mono text-[10.5px] tabular-nums text-[var(--text-secondary)] backdrop-blur-xs">
        <span className="text-[var(--text-tertiary)]">{formatTimestamp(active.time)}</span>
        {showPrice && (
          <>
            <span>O {formatPrice(active.o)}</span>
            <span>H {formatPrice(active.h)}</span>
            <span>L {formatPrice(active.l)}</span>
          </>
        )}
        <span className="font-semibold text-[var(--text-primary)]">
          C {formatPrice(active.c)}
        </span>
        {active.v > 0 && <span>Vol {formatVol(active.v)}</span>}
        {readout?.headline && (
          <span className="max-w-[260px] truncate text-[#2563EB]">
            · {readout.headline}
          </span>
        )}
      </div>

      <div
        ref={containerRef}
        className="w-full"
        style={{ height }}
        role="img"
        aria-label="Interactive candlestick price chart with volume histogram and news event markers"
      />
    </div>
  );
}
