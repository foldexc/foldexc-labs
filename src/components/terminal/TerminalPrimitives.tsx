import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

/**
 * Small shared primitives for the trading terminal.
 *
 * Every number in the terminal is rendered with `term-num`, which is
 * the mono + tabular-nums face — a price column only reads as a column
 * when the digits sit on the same baseline.
 */

/** A number rendered in the terminal's mono face. */
export function Num({
  children,
  className = '',
  title,
  style,
}: {
  children: React.ReactNode;
  className?: string;
  title?: string;
  style?: React.CSSProperties;
}) {
  return (
    <span className={`term-num ${className}`} title={title} style={style}>
      {children}
    </span>
  );
}

/**
 * A copyable pill that holds a mint address.
 *
 * The header strip shows the active pair's mint so a reviewer can verify
 * that the terminal is really talking to the token they think it is.
 */
export function MintPill({ mint, className = '' }: { mint: string; className?: string }) {
  const [copied, setCopied] = useState(false);

  if (!mint) return null;

  const label = `${mint.slice(0, 4)}…${mint.slice(-4)}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(mint);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1_400);
    } catch {
      /* clipboard blocked — the pill still shows the address */
    }
  }

  return (
    <button
      type="button"
      onClick={copy}
      title={mint}
      aria-label={`Copy mint address ${mint}`}
      className={`inline-flex items-center gap-1 rounded border px-1.5 py-[3px] text-[10.5px]
        leading-none transition-colors hover:bg-[var(--term-sunken)]
        [border-color:var(--term-line)] [color:var(--term-fg-3)] ${className}`}
    >
      <span className="term-num">{label}</span>
      {copied ? (
        <Check className="h-[11px] w-[11px]" aria-hidden="true" />
      ) : (
        <Copy className="h-[11px] w-[11px]" aria-hidden="true" />
      )}
    </button>
  );
}

/** A circular token logo that falls back to the ticker's initial. */
export function CoinLogo({
  src,
  symbol,
  size = 22,
  className = '',
}: {
  src?: string;
  symbol: string;
  size?: number;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const dim = Math.round(size * 0.82);

  if (!src || failed) {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold
          [background:var(--term-sunken)] [color:var(--term-fg-2)] ${className}`}
        style={{ width: size, height: size, fontSize: dim }}
        aria-hidden="true"
      >
        {symbol.slice(0, 1).toUpperCase()}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      onError={() => setFailed(true)}
      className={`shrink-0 rounded-full object-cover ${className}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    />
  );
}

/** A labelled metric, used across the header strip and the ticket. */
export function Metric({
  label,
  children,
  className = '',
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`min-w-0 ${className}`}>
      <div className="term-label truncate">{label}</div>
      <div className="mt-[3px] text-[12.5px] leading-none [color:var(--term-fg)]">{children}</div>
    </div>
  );
}

/** Emerald for up, crimson for down, neutral for flat. */
export function deltaTone(value: number): string {
  if (value > 0) return 'var(--term-up)';
  if (value < 0) return 'var(--term-down)';
  return 'var(--term-fg-3)';
}
