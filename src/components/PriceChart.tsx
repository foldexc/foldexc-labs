import { useMemo, useRef, useState } from 'react';
import type { Kline } from '../services/tokenDetail';

/**
 * The interactive price chart.
 *
 * An area chart with volume bars underneath and blue event dots on the
 * timestamps where a headline was published for this token. The chart
 * is drawn as inline SVG rather than a charting library: it is one
 * series, one overlay, and a hand-rolled path keeps the bundle small
 * and the styling under the same design tokens as the rest of the app.
 *
 * Event dots are clickable — they open the headline that landed at
 * that moment, which is the whole reason the chart carries them.
 */

export interface PriceChartProps {
  /** OHLCV bars, oldest first. */
  series: Kline[];
  /** Timestamps (epoch ms) where a headline was published. */
  eventTimes: number[];
  /** Colour of the line/area, matching the token's 24h direction. */
  up: boolean;
  /** Called when an event dot is clicked. */
  onEventClick?: (time: number) => void;
  /** Height of the plot area in pixels. */
  height?: number;
  /**
   * Draw the volume bars under the price curve.
   *
   * eqn's token dialog switches between the price curve and the
   * volume curve with a tab strip; the volume view hides the price
   * line and gives the bars the whole plot.
   */
  showVolume?: boolean;
  /**
   * Draw the price curve.
   *
   * `false` gives the volume view — the bars alone, full height.
   */
  showPrice?: boolean;
}

const WIDTH = 800;
const VOLUME_RATIO = 0.22;
const PADDING_TOP = 8;
const PADDING_BOTTOM = 4;

export function PriceChart({
  series,
  eventTimes,
  up,
  onEventClick,
  height = 220,
  showVolume = true,
  showPrice = true,
}: PriceChartProps) {
  const [hover, setHover] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  /**
   * The plot's split.
   *
   * With the price curve on top the bars get a strip underneath it.
   * In the volume view the bars take the whole plot, so the split
   * collapses to a single area.
   */
  const plotHeight = showPrice ? height * (1 - VOLUME_RATIO) : height;
  const volumeHeight = showPrice ? height * VOLUME_RATIO : height;

  /* ── Geometry ───────────────────────────────────────────────── */
  const geo = useMemo(() => {
    if (series.length < 2) return null;

    const lows = series.map((k) => k.l);
    const highs = series.map((k) => k.h);
    const min = Math.min(...lows);
    const max = Math.max(...highs);
    // A flat series would divide by zero — pad it by a hair.
    const span = max - min || max * 0.01 || 1;

    const volumes = series.map((k) => k.v);
    const maxVol = Math.max(...volumes, 1);

    const x = (i: number) => (i / (series.length - 1)) * WIDTH;
    const y = (price: number) =>
      PADDING_TOP + (1 - (price - min) / span) * (plotHeight - PADDING_TOP - PADDING_BOTTOM);

    const line = series.map((k, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(2)},${y(k.c).toFixed(2)}`).join(' ');
    const area = `${line} L${WIDTH},${plotHeight} L0,${plotHeight} Z`;

    return { min, max, x, y, line, area, maxVol };
  }, [series, plotHeight]);

  if (!geo) {
    return (
      <div
        className="flex items-center justify-center rounded-lg border border-dashed border-[var(--surface-line)] text-xs text-[var(--text-quaternary)]"
        style={{ height }}
      >
        No chart data available for this token.
      </div>
    );
  }

  const stroke = up ? '#10b981' : '#f43f5e';
  const fill = up ? 'rgba(16,185,129,0.14)' : 'rgba(244,63,94,0.14)';

  /* ── Event dots ─────────────────────────────────────────────── */
  const first = series[0].t;
  const last = series[series.length - 1].t;
  const span = Math.max(1, last - first);
  const events = eventTimes
    .filter((t) => t >= first && t <= last)
    .map((t) => ({
      time: t,
      // Find the closest bar so the dot sits exactly on the line.
      index: series.reduce(
        (best, k, i) => (Math.abs(k.t - t) < Math.abs(series[best].t - t) ? i : best),
        0,
      ),
    }));

  const barWidth = Math.max(1, WIDTH / series.length - 1);

  function handleMove(e: React.MouseEvent<SVGSVGElement>) {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const ratio = (e.clientX - rect.left) / rect.width;
    const idx = Math.round(ratio * (series.length - 1));
    setHover(Math.max(0, Math.min(series.length - 1, idx)));
  }

  const active = hover !== null ? series[hover] : null;

  return (
    <div className="relative">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${WIDTH} ${height}`}
        preserveAspectRatio="none"
        className="w-full"
        style={{ height }}
        onMouseMove={handleMove}
        onMouseLeave={() => setHover(null)}
        role="img"
        aria-label="Price chart with volume bars and news event markers"
      >
        <defs>
          <linearGradient id="token-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={stroke} stopOpacity="0.22" />
            <stop offset="100%" stopColor={stroke} stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Gridlines */}
        {[0.25, 0.5, 0.75].map((f) => (
          <line
            key={f}
            x1="0"
            x2={WIDTH}
            y1={plotHeight * f}
            y2={plotHeight * f}
            stroke="var(--surface-line)"
            strokeWidth="1"
            strokeDasharray="3 4"
            vectorEffect="non-scaling-stroke"
          />
        ))}

        {/* Volume bars */}
        <g transform={`translate(0, ${showPrice ? plotHeight + 4 : 0})`}>
          {series.map((k, i) => {
            const h = Math.max(1, (k.v / geo.maxVol) * (volumeHeight - 6));
            return (
              <rect
                key={k.t}
                x={geo.x(i) - barWidth / 2}
                y={volumeHeight - h}
                width={barWidth}
                height={h}
                fill={k.c >= k.o ? 'rgba(16,185,129,0.35)' : 'rgba(244,63,94,0.35)'}
              />
            );
          })}
        </g>

        {/* Area + line */}
        {showPrice && (
          <>
            <path d={geo.area} fill="url(#token-area)" />
            <path
              d={geo.line}
              fill="none"
              stroke={stroke}
              strokeWidth="1.6"
              vectorEffect="non-scaling-stroke"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          </>
        )}

        {/* Crosshair + active point */}
        {active && hover !== null && (
          <>
            <line
              x1={geo.x(hover)}
              x2={geo.x(hover)}
              y1="0"
              y2={plotHeight}
              stroke="var(--text-quaternary)"
              strokeWidth="1"
              strokeDasharray="3 3"
              vectorEffect="non-scaling-stroke"
            />
            <circle
              cx={geo.x(hover)}
              cy={geo.y(active.c)}
              r="3.5"
              fill="var(--surface-card)"
              stroke={stroke}
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
            />
          </>
        )}

        {/* News event dots */}
        {events.map((ev) => (
          <g
            key={ev.time}
            className="cursor-pointer"
            onClick={() => onEventClick?.(ev.time)}
            role="button"
            aria-label={`News published at ${new Date(ev.time).toLocaleString()}`}
          >
            <circle
              cx={geo.x(ev.index)}
              cy={geo.y(series[ev.index].c)}
              r="6"
              fill="transparent"
            />
            <circle
              cx={geo.x(ev.index)}
              cy={geo.y(series[ev.index].c)}
              r="3.2"
              fill="#3b82f6"
              stroke="var(--surface-card)"
              strokeWidth="1.4"
              vectorEffect="non-scaling-stroke"
            />
          </g>
        ))}
      </svg>

      {/* Hover readout */}
      {active && (
        <div className="pointer-events-none absolute left-2 top-2 rounded-md border border-[var(--surface-line)] bg-[var(--surface-card)] px-2 py-1 font-mono text-[11px] tabular-nums text-[var(--text-secondary)] shadow-sm">
          {new Date(active.t).toLocaleString('en-GB', {
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          })}{' '}
          · {active.c.toLocaleString('en-US', { maximumFractionDigits: 4 })}
        </div>
      )}
    </div>
  );
}
