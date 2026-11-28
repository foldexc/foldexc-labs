import { useState } from 'react';
import { coinIconUrl } from '../services/eqnNews';

/**
 * A coin logo.
 *
 * eqn.news serves 64px PNGs by content hash through the gateway proxy.
 * The hash never changes for a given coin, so the browser can cache the
 * response forever.
 *
 * Two failure modes are handled here:
 *
 *   - no hash at all -> a neutral disc, so the row keeps its rhythm
 *   - the image fails -> the disc replaces it, the layout never shifts
 */
export function CoinLogo({
  hash,
  symbol,
  size = 16,
  className = '',
}: {
  /** eqn icon content hash, e.g. `50a1901684f223bf2659.png`. */
  hash?: string;
  /** Ticker symbol, used for the fallback disc's initial. */
  symbol?: string;
  /** Rendered box size in pixels. */
  size?: number;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const src = hash ? coinIconUrl(hash) : undefined;

  if (!src || failed) {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center rounded-full bg-[var(--surface-sunken)] font-mono text-[8px] font-bold uppercase leading-none text-[var(--text-quaternary)] ${className}`}
        style={{ width: size, height: size }}
        aria-hidden="true"
      >
        {symbol ? symbol.slice(0, 2) : ''}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt=""
      className={`shrink-0 rounded-full object-contain ${className}`}
      style={{ width: size, height: size }}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}
