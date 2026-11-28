/**
 * Sparkline.
 *
 * A tiny inline price line, drawn from a normalised series. Used in
 * every table that shows a coin — the DEX token board, the market
 * tables and the watchlist — so the shape of the move is visible
 * without opening a chart.
 *
 * The series is normalised to the SVG's own box, so the caller can
 * pass raw prices or a 0–1 series and get the same picture.
 */
export interface SparklineProps {
  /** The series, oldest first. */
  data: number[];
  /** Rendered width in pixels. */
  width?: number;
  /** Rendered height in pixels. */
  height?: number;
  /** Line colour. Defaults to the up/down token. */
  tone?: 'up' | 'down' | 'auto';
  /** Accessible label. */
  label?: string;
}

export function Sparkline({
  data,
  width = 84,
  height = 26,
  tone = 'auto',
  label,
}: SparklineProps) {
  if (data.length < 2) {
    return (
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        aria-hidden="true"
        className="shrink-0"
      >
        <line
          x1={0}
          y1={height / 2}
          x2={width}
          y2={height / 2}
          stroke="var(--surface-line)"
          strokeWidth={1}
          strokeDasharray="2 2"
        />
      </svg>
    );
  }

  const min = Math.min(...data);
  const max = Math.max(...data);
  const span = max - min || 1;
  const pad = 2;

  const points = data.map((value, i) => {
    const x = (i / (data.length - 1)) * width;
    const y = height - pad - ((value - min) / span) * (height - pad * 2);
    return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
  });

  const rising = data[data.length - 1] >= data[0];
  const stroke =
    tone === 'auto'
      ? rising
        ? 'var(--up)'
        : 'var(--down)'
      : tone === 'up'
        ? 'var(--up)'
        : 'var(--down)';

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : 'true'}
      className="shrink-0 overflow-visible"
    >
      <path
        d={points.join(' ')}
        fill="none"
        stroke={stroke}
        strokeWidth={1.4}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
