import { useMemo, useState } from 'react';

/**
 * A single-series line chart.
 *
 * The market history dialogs draw one curve at a time — total market
 * cap, the Fear & Greed index, liquidations or Bitcoin's price — over
 * a horizontal grid with the y-axis labels on the right, exactly the
 * way eqn.news draws them.
 *
 * It is inline SVG rather than a charting library: it is one path, a
 * handful of gridlines and a hover readout, and hand-rolling it keeps
 * the bundle small and the styling on the same design tokens as the
 * rest of the app.
 */

/** One point of a series. */
export interface ChartPoint {
  /** Epoch milliseconds. */
  t: number;
  /** The value. */
  v: number;
}

export interface HistoryChartProps {
  /** The series, oldest first. */
  points: ChartPoint[];
  /** The colour of the line and the fill. */
  color?: string;
  /** Formats a value for the axis and the readout. */
  format: (value: number) => string;
  /** Formats a timestamp for the x-axis. */
  formatTime?: (time: number) => string;
  /** Height of the plot, in pixels. */
  height?: number;
  /** The label shown above the chart. */
  label?: string;
  /** Optional explicit Y-axis [min, max] bounds (e.g. [0, 100] for Fear & Greed). */
  yRange?: [number, number];
}

const WIDTH = 720;
const PAD_LEFT = 8;
const PAD_RIGHT = 58;
const PAD_TOP = 10;
const PAD_BOTTOM = 20;

/**
 * The history chart.
 *
 * The hover readout follows the pointer across the curve, which is
 * what makes a historical series readable — the exact value on a
 * given day is the thing a reader actually wants.
 */
export function HistoryChart({
  points,
  color = 'var(--accent-blue)',
  format,
  formatTime,
  height = 240,
  label,
  yRange,
}: HistoryChartProps) {
  const [hover, setHover] = useState<number | null>(null);

  const plotWidth = WIDTH - PAD_LEFT - PAD_RIGHT;
  const plotHeight = height - PAD_TOP - PAD_BOTTOM;

  const geo = useMemo(() => {
    if (points.length < 2) return null;

    const values = points.map((p) => p.v);
    const rawMin = Math.min(...values);
    const rawMax = Math.max(...values);
    // A flat series would collapse the plot; pad it by a percent so
    // the line sits in the middle instead of on the edge.
    const pad = (rawMax - rawMin) * 0.08 || Math.abs(rawMax) * 0.02 || 1;
    const min = yRange ? yRange[0] : rawMin - pad;
    const max = yRange ? yRange[1] : rawMax + pad;
    const span = max - min || 1;

    const first = points[0].t;
    const last = points[points.length - 1].t;
    const timeSpan = last - first || 1;

    const x = (t: number) => PAD_LEFT + ((t - first) / timeSpan) * plotWidth;
    const y = (v: number) => PAD_TOP + plotHeight - ((v - min) / span) * plotHeight;

    const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.t).toFixed(1)} ${y(p.v).toFixed(1)}`).join(' ');

    // The fill under the curve, closed back to the baseline.
    const area = `${line} L${x(last).toFixed(1)} ${(PAD_TOP + plotHeight).toFixed(1)} L${x(first).toFixed(1)} ${(PAD_TOP + plotHeight).toFixed(1)} Z`;

    // Four gridlines, evenly spaced — enough to read a value off the
    // axis without turning the plot into graph paper.
    const grid = [0, 1, 2, 3].map((i) => {
      const v = min + (span * i) / 3;
      const yy = y(v);
      return { v, y: yy };
    });

    return { x, y, line, area, grid, min, max };
  }, [points, plotWidth, plotHeight, yRange]);

  if (!geo) {
    return (
      <div
        className="flex items-center justify-center rounded-md border border-dashed border-[var(--surface-line)] text-xs text-[var(--text-quaternary)]"
        style={{ height }}
      >
        No history available for this series.
      </div>
    );
  }

  const active = hover !== null ? points[hover] : null;
  const gid = `hc-${label ?? 'series'}`;

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${WIDTH} ${height}`}
        className="w-full"
        style={{ height }}
        role="img"
        aria-label={`${label ?? 'Series'} history chart`}
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          // Map the pointer to the SVG's own coordinate space, then to
          // the nearest sample.
          const px = ((e.clientX - rect.left) / rect.width) * WIDTH;
          const ratio = (px - PAD_LEFT) / plotWidth;
          const first = points[0].t;
          const last = points[points.length - 1].t;
          const target = first + ratio * (last - first);
          let best = 0;
          let bestDelta = Infinity;
          for (let i = 0; i < points.length; i += 1) {
            const delta = Math.abs(points[i].t - target);
            if (delta < bestDelta) {
              bestDelta = delta;
              best = i;
            }
          }
          setHover(best);
        }}
      >
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.22" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* The gridlines and their value labels. */}
        {geo.grid.map((g) => (
          <g key={g.y}>
            <line
              x1={PAD_LEFT}
              x2={WIDTH - PAD_RIGHT}
              y1={g.y}
              y2={g.y}
              stroke="var(--surface-line)"
              strokeWidth={1}
            />
            <text
              x={WIDTH - PAD_RIGHT + 8}
              y={g.y + 3.5}
              fill="var(--text-quaternary)"
              fontSize="10"
              fontFamily="var(--font-mono, ui-monospace, monospace)"
            >
              {format(g.v)}
            </text>
          </g>
        ))}

        <path d={geo.area} fill={`url(#${gid})`} />
        <path
          d={geo.line}
          fill="none"
          stroke={color}
          strokeWidth={1.6}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* The hover crosshair and its dot. */}
        {active && (
          <>
            <line
              x1={geo.x(active.t)}
              x2={geo.x(active.t)}
              y1={PAD_TOP}
              y2={PAD_TOP + plotHeight}
              stroke="var(--surface-line-strong)"
              strokeWidth={1}
              strokeDasharray="3 3"
            />
            <circle cx={geo.x(active.t)} cy={geo.y(active.v)} r={3.5} fill={color} />
          </>
        )}
      </svg>

      {/* The readout, drawn in HTML so it can use the app's type
          styles instead of SVG text. */}
      {active && (
        <div
          className="pointer-events-none absolute top-1 rounded-md border border-[var(--surface-line)] bg-[var(--surface-card)] px-2 py-1 shadow-sm"
          style={{
            left: `${(geo.x(active.t) / WIDTH) * 100}%`,
            transform: 'translateX(-50%)',
          }}
        >
          <div className="font-mono text-[12px] font-semibold tabular-nums text-[var(--text-primary)]">
            {format(active.v)}
          </div>
          {formatTime && (
            <div className="font-mono text-[10.5px] tabular-nums text-[var(--text-quaternary)]">
              {formatTime(active.t)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
