import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { formatCompactUsd, formatPrice, type Candle } from '../../services/tradingTerminal';

/**
 * The terminal's candlestick + volume chart.
 *
 * Drawn as inline SVG rather than a charting library: the terminal needs
 * exactly one series, one overlay and one set of clickable markers, and
 * hand-rolling it keeps the bundle small and the colours on the same
 * design tokens as the rest of the product.
 *
 * The chart carries:
 *  - real OHLCV candles from Binance,
 *  - a volume histogram underneath,
 *  - a live crosshair with an O/H/L/C readout,
 *  - clickable news markers on the timestamps where a headline landed.
 */

/** The plot geometry, in viewBox units. */
const WIDTH = 1000;
const VOLUME_RATIO = 0.2;
const PAD_TOP = 10;
const PAD_BOTTOM = 4;
const PAD_RIGHT = 64;

export interface CandleChartProps {
  candles: Candle[];
  /** Timestamps (epoch ms) where a headline was published. */
  eventTimes: number[];
  /** The live price, drawn as the last-price line. */
  livePrice?: number;
  /** Called when a news marker is clicked. */
  onEventClick?: (time: number) => void;
  /** Height of the plot area in pixels or `fill`. */
  height?: number | 'fill';
  /** Active symbol & timeframe for the in-canvas legend overlay. */
  symbol?: string;
  timeframe?: string;
  /** Chart style: filled candles, hollow candles, or line. */
  chartType?: 'candles' | 'hollow' | 'line';
  /** Render EMA 20 / EMA 50 technical overlay lines. */
  showIndicators?: boolean;
  /** Y-axis scaling mode. */
  scaleMode?: 'auto' | 'log' | 'pct';
  /** Horizontal support/resistance lines placed via drawing rail. */
  drawingLines?: number[];
  /** Called when user clicks canvas while a drawing tool is armed. */
  onPlaceLine?: (price: number) => void;
}

function computeEma(candles: Candle[], period: number): number[] {
  if (candles.length === 0) return [];
  const k = 2 / (period + 1);
  const out: number[] = [candles[0].c];
  for (let i = 1; i < candles.length; i += 1) {
    out.push(candles[i].c * k + out[i - 1] * (1 - k));
  }
  return out;
}

export function CandleChart({
  candles,
  eventTimes,
  livePrice,
  onEventClick,
  height = 380,
  symbol = 'SOL',
  timeframe = '1h',
  chartType = 'candles',
  showIndicators = false,
  scaleMode = 'auto',
  drawingLines = [],
  onPlaceLine,
}: CandleChartProps) {
  const [hover, setHover] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  const fill = height === 'fill';
  /** The measured pixel height of the panel, in `fill` mode. */
  const [measured, setMeasured] = useState(420);

  useLayoutEffect(() => {
    if (!fill) return;
    const el = wrapRef.current;
    if (!el) return;
    const read = () => {
      const h = Math.round(el.getBoundingClientRect().height);
      if (h > 80) setMeasured(h);
    };
    read();
    const observer = new ResizeObserver(read);
    observer.observe(el);
    return () => observer.disconnect();
  }, [fill]);

  // In `fill` mode the viewBox height is the measured pixel height, so
  // one viewBox unit is one pixel and the candles keep their aspect.
  const plotH = fill ? measured : height;
  const plotHeight = fill ? measured * (1 - VOLUME_RATIO) : height * (1 - VOLUME_RATIO);
  const volumeHeight = fill ? measured * VOLUME_RATIO : height * VOLUME_RATIO;
  const chartWidth = WIDTH - PAD_RIGHT;

  const geo = useMemo(() => {
    if (candles.length < 2) return null;

    const lows = candles.map((k) => k.l);
    const highs = candles.map((k) => k.h);
    let min = Math.min(...lows);
    let max = Math.max(...highs);

    // Include the live price so the last-price line is always on screen.
    if (livePrice && livePrice > 0) {
      min = Math.min(min, livePrice);
      max = Math.max(max, livePrice);
    }

    const span = max - min || max * 0.01 || 1;
    // Pad the range so the wicks never touch the frame.
    min -= span * 0.06;
    max += span * 0.06;
    const padded = max - min;

    const volumes = candles.map((k) => k.v);
    const maxVol = Math.max(...volumes, 1);

    const step = chartWidth / candles.length;
    const bodyWidth = Math.max(1.2, Math.min(9, step * 0.66));

    const x = (i: number) => i * step + step / 2;
    const y = (price: number) => {
      if (scaleMode === 'log' && min > 0 && price > 0) {
        const lMin = Math.log(min);
        const lMax = Math.log(max);
        const lSpan = lMax - lMin || 1;
        return PAD_TOP + (1 - (Math.log(price) - lMin) / lSpan) * (plotHeight - PAD_TOP - PAD_BOTTOM);
      }
      return PAD_TOP + (1 - (price - min) / padded) * (plotHeight - PAD_TOP - PAD_BOTTOM);
    };

    const yToPrice = (yPx: number) => {
      const ratio = 1 - (yPx - PAD_TOP) / (plotHeight - PAD_TOP - PAD_BOTTOM);
      return min + Math.max(0, Math.min(1, ratio)) * padded;
    };

    return { min, max, x, y, yToPrice, step, bodyWidth, maxVol };
  }, [candles, plotHeight, livePrice, chartWidth, scaleMode]);

  const ema20 = useMemo(() => (showIndicators ? computeEma(candles, 20) : []), [candles, showIndicators]);
  const ema50 = useMemo(() => (showIndicators ? computeEma(candles, 50) : []), [candles, showIndicators]);

  /** Price gridlines and their right-hand labels. */
  const grid = useMemo(() => {
    if (!geo) return [];
    const baseOpen = candles[0]?.o || 1;
    const rows: { y: number; label: string }[] = [];
    for (let i = 0; i <= 5; i += 1) {
      const price = geo.max - ((geo.max - geo.min) / 5) * i;
      const label =
        scaleMode === 'pct'
          ? `${(((price - baseOpen) / baseOpen) * 100).toFixed(2)}%`
          : formatPrice(price);
      rows.push({
        y: geo.y(price),
        label,
      });
    }
    return rows;
  }, [geo, candles, scaleMode]);

  /** News markers, snapped to the closest candle. */
  const events = useMemo(() => {
    if (!geo || candles.length === 0) return [];
    const first = candles[0].t;
    const last = candles[candles.length - 1].t;
    return eventTimes
      .filter((t) => t >= first && t <= last)
      .map((t) => ({
        time: t,
        index: candles.reduce(
          (best, k, i) => (Math.abs(k.t - t) < Math.abs(candles[best].t - t) ? i : best),
          0,
        ),
      }));
  }, [candles, eventTimes, geo]);

  if (!geo) {
    return (
      <div
        className="flex h-full items-center justify-center rounded-[var(--term-radius)] border border-dashed
          text-[11px] [border-color:var(--term-line)] [color:var(--term-fg-3)]"
        style={fill ? { height: '100%' } : { height }}
      >
        No chart data for this pair.
      </div>
    );
  }

  const up = candles[candles.length - 1].c >= candles[0].o;
  const upColor = 'var(--term-up)';
  const downColor = 'var(--term-down)';

  // Captured so the pointer handler does not have to re-narrow `geo`.
  const step = geo.step;

  function handleMove(e: React.MouseEvent<SVGSVGElement>) {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const ratio = (e.clientX - rect.left) / rect.width;
    const px = ratio * WIDTH;
    const idx = Math.floor(px / step);
    setHover(Math.max(0, Math.min(candles.length - 1, idx)));
  }

  const active = hover !== null ? candles[hover] : null;

  /** The last visible candle, used for the live price line & legend. */
  const last = candles[candles.length - 1];
  const activePrice = livePrice && livePrice > 0 ? livePrice : last.c;
  const lastY = geo.y(activePrice);
  const displayBar = active ?? last;
  const barPct = displayBar.o > 0 ? ((displayBar.c - displayBar.o) / displayBar.o) * 100 : 0;

  function handleSvgClick(e: React.MouseEvent<SVGSVGElement>) {
    if (!onPlaceLine || !geo || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const yPx = ((e.clientY - rect.top) / rect.height) * plotH;
    const price = geo.yToPrice(yPx);
    if (Number.isFinite(price) && price > 0) onPlaceLine(price);
  }

  return (
    <div className="relative h-full" ref={wrapRef}>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${WIDTH} ${plotH}`}
        preserveAspectRatio="none"
        className={`w-full ${onPlaceLine ? 'cursor-crosshair' : ''}`}
        style={{ height: fill ? '100%' : height }}
        onMouseMove={handleMove}
        onMouseLeave={() => setHover(null)}
        onClick={handleSvgClick}
        role="img"
        aria-label="Candlestick chart with volume histogram and news markers"
      >
        {/* Price gridlines */}
        {grid.map((row) => (
          <g key={row.label}>
            <line
              x1={0}
              x2={chartWidth}
              y1={row.y}
              y2={row.y}
              stroke="var(--term-line)"
              strokeWidth="1"
              strokeDasharray="2 4"
              vectorEffect="non-scaling-stroke"
            />
          </g>
        ))}

        {/* Volume histogram */}
        <g transform={`translate(0, ${plotHeight})`}>
          {candles.map((k, i) => {
            const h = Math.max(1, (k.v / geo.maxVol) * (volumeHeight - 6));
            return (
              <rect
                key={k.t}
                x={geo.x(i) - geo.bodyWidth / 2}
                y={volumeHeight - h}
                width={geo.bodyWidth}
                height={h}
                fill={k.c >= k.o ? 'var(--term-up)' : 'var(--term-down)'}
                opacity={0.28}
              />
            );
          })}
        </g>

        {/* Candles or Line */}
        {chartType === 'line' ? (
          <polyline
            fill="none"
            stroke={up ? upColor : downColor}
            strokeWidth="2"
            points={candles.map((k, i) => `${geo.x(i)},${geo.y(k.c)}`).join(' ')}
            vectorEffect="non-scaling-stroke"
          />
        ) : (
          <g>
            {candles.map((k, i) => {
              const rising = k.c >= k.o;
              const color = rising ? upColor : downColor;
              const cx = geo.x(i);
              const yOpen = geo.y(k.o);
              const yClose = geo.y(k.c);
              const yHigh = geo.y(k.h);
              const yLow = geo.y(k.l);
              const bodyTop = Math.min(yOpen, yClose);
              const bodyHeight = Math.max(1, Math.abs(yClose - yOpen));
              const fillMode =
                chartType === 'hollow'
                  ? rising
                    ? 'transparent'
                    : color
                  : rising
                    ? color
                    : color;

              return (
                <g key={k.t}>
                  <line
                    x1={cx}
                    x2={cx}
                    y1={yHigh}
                    y2={yLow}
                    stroke={color}
                    strokeWidth="1"
                    vectorEffect="non-scaling-stroke"
                  />
                  <rect
                    x={cx - geo.bodyWidth / 2}
                    y={bodyTop}
                    width={geo.bodyWidth}
                    height={bodyHeight}
                    fill={fillMode}
                    stroke={color}
                    strokeWidth="1"
                    vectorEffect="non-scaling-stroke"
                  />
                </g>
              );
            })}
          </g>
        )}

        {/* EMA 20 / EMA 50 Overlays */}
        {showIndicators && ema20.length > 1 && (
          <polyline
            fill="none"
            stroke="#1B4D2E"
            strokeWidth="1.4"
            points={ema20.map((v, i) => `${geo.x(i)},${geo.y(v)}`).join(' ')}
            vectorEffect="non-scaling-stroke"
          />
        )}
        {showIndicators && ema50.length > 1 && (
          <polyline
            fill="none"
            stroke="#D97706"
            strokeWidth="1.4"
            points={ema50.map((v, i) => `${geo.x(i)},${geo.y(v)}`).join(' ')}
            vectorEffect="non-scaling-stroke"
          />
        )}

        {/* User-placed support / resistance drawing lines */}
        {drawingLines.map((px, idx) => (
          <line
            key={`dl-${idx}-${px}`}
            x1={0}
            x2={chartWidth}
            y1={geo.y(px)}
            y2={geo.y(px)}
            stroke="#2563EB"
            strokeWidth="1.2"
            strokeDasharray="5 3"
            vectorEffect="non-scaling-stroke"
          />
        ))}

        {/* Last price line */}
        <line
          x1={0}
          x2={chartWidth}
          y1={lastY}
          y2={lastY}
          stroke={up ? upColor : downColor}
          strokeWidth="1"
          strokeDasharray="3 3"
          opacity={0.7}
          vectorEffect="non-scaling-stroke"
        />

        {/* Crosshair */}
        {active && hover !== null && (
          <>
            <line
              x1={geo.x(hover)}
              x2={geo.x(hover)}
              y1={0}
              y2={plotHeight}
              stroke="var(--term-fg-3)"
              strokeWidth="1"
              strokeDasharray="3 3"
              vectorEffect="non-scaling-stroke"
            />
            <line
              x1={0}
              x2={chartWidth}
              y1={geo.y(active.c)}
              y2={geo.y(active.c)}
              stroke="var(--term-fg-3)"
              strokeWidth="1"
              strokeDasharray="3 3"
              vectorEffect="non-scaling-stroke"
            />
          </>
        )}

        {/* News markers */}
        {events.map((ev) => (
          <g
            key={ev.time}
            className="cursor-pointer"
            onClick={() => onEventClick?.(ev.time)}
            role="button"
            aria-label={`News published at ${new Date(ev.time).toLocaleString('en-US')}`}
          >
            <circle cx={geo.x(ev.index)} cy={geo.y(candles[ev.index].c)} r="7" fill="transparent" />
            <circle
              cx={geo.x(ev.index)}
              cy={geo.y(candles[ev.index].c)}
              r="3"
              fill="var(--term-accent)"
              stroke="var(--term-panel)"
              strokeWidth="1.4"
              vectorEffect="non-scaling-stroke"
            />
          </g>
        ))}
      </svg>

      {/* Right-hand price axis.
          The labels are placed at the exact pixel row of their gridline.
          The viewBox height equals the rendered pixel height, so one
          viewBox unit is one pixel on the vertical axis and the label
          never drifts away from its line. */}
      <div
        className="pointer-events-none absolute inset-y-0 right-0 text-right"
        style={{ width: PAD_RIGHT }}
        aria-hidden="true"
      >
        {grid.map((row) => (
          <span
            key={row.label}
            className="term-num absolute right-1 text-[10px] leading-none
              [color:var(--term-fg-3)]"
            style={{ top: row.y, transform: 'translateY(-50%)' }}
          >
            {row.label}
          </span>
        ))}

        {/* Live current price tag on right axis */}
        <span
          className="term-num absolute right-0.5 rounded px-1 py-[2px] text-[10px] font-bold leading-none text-white"
          style={{
            top: Math.max(10, Math.min(plotHeight - 10, lastY)),
            transform: 'translateY(-50%)',
            backgroundColor: up ? '#16A34A' : '#DC2626',
          }}
        >
          {formatPrice(activePrice)}
        </span>
      </div>

      {/* In-Canvas Top-Left Legend Overlay */}
      <div className="pointer-events-none absolute left-2 top-1.5 space-y-0.5 rounded-lg bg-[var(--term-panel)]/85 px-2 py-1 backdrop-blur-[2px]">
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="font-semibold [color:var(--term-fg)]">
            {symbol} · {timeframe.toUpperCase()} · FOLDEXC
          </span>
          <span
            className="term-num text-[10.5px]"
            style={{ color: barPct >= 0 ? upColor : downColor }}
          >
            O{formatPrice(displayBar.o)} H{formatPrice(displayBar.h)} L{formatPrice(displayBar.l)} C
            {formatPrice(displayBar.c)} ({barPct >= 0 ? '+' : ''}
            {barPct.toFixed(2)}%)
          </span>
        </div>
        <div className="term-num text-[10.5px] [color:var(--term-fg-3)]">
          Volume {formatCompactUsd(displayBar.v * activePrice || displayBar.v).replace('$', '')}
          {showIndicators && ' · EMA20 · EMA50'}
        </div>
      </div>
    </div>
  );
}
