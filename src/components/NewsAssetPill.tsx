import { useEffect, useRef, useState } from 'react';
import { CoinLogo } from './CoinLogo';
import { formatTokenPrice, type RelatedToken } from '../services/eqnNews';

/**
 * A related-asset pill under a newswire headline.
 *
 * This is eqn.news' own `.chip`, measured off the live page:
 *
 *   - 26px tall, fully rounded, a 1px hairline border, white fill
 *   - a 16px round logo, a 6px gap before the ticker
 *   - the ticker is bold, the price and the 24h move are 12px mono
 *
 * **Crypto and stonks are not the same thing.** A crypto asset gets
 * its real logo and a live price from the market snapshot. A stonk —
 * an equity, an ETF, an index — never gets a crypto logo, because a
 * tokenised wrapper of NVIDIA is a different instrument from NVIDIA
 * itself and borrowing its logo would be a lie. A stonk gets a `STOCK`
 * badge instead, and its price comes from the headline when the
 * headline states one.
 */
export function NewsAssetPill({
  token,
  onClick,
  className = '',
}: {
  token: RelatedToken;
  /** Opens the token detail modal. */
  onClick: () => void;
  className?: string;
}) {
  const up = token.change24h >= 0;
  const priced = token.price > 0;
  const isStonk = token.assetType === 'stonk';

  const prevPriceRef = useRef<number>(token.price);
  const [tick, setTick] = useState<'up' | 'down' | null>(null);

  useEffect(() => {
    const prev = prevPriceRef.current;
    if (prev > 0 && token.price > 0 && token.price !== prev) {
      setTick(token.price > prev ? 'up' : 'down');
      const t = window.setTimeout(() => setTick(null), 650);
      prevPriceRef.current = token.price;
      return () => window.clearTimeout(t);
    }
    if (token.price > 0) prevPriceRef.current = token.price;
  }, [token.price]);

  const title = isStonk
    ? priced
      ? `${token.symbol} · ${token.name} · ${formatTokenPrice(token.price)} · ${token.change24h.toFixed(2)}% · price from the headline`
      : `${token.symbol} · ${token.name} · equity · open details`
    : priced
      ? `${token.symbol} · ${token.name} · ${formatTokenPrice(token.price)} · ${token.change24h.toFixed(2)}% 24h · open token details`
      : `${token.symbol} · ${token.name} · open token details`;

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      title={title}
      data-up={up}
      data-stonk={isStonk}
      className={`news-asset-pill ${className}`}
    >
      {isStonk ? (
        <>
          <span className="news-asset-monogram" aria-hidden="true">
            {token.symbol.slice(0, 2)}
          </span>
          <span className="news-asset-badge">Stock</span>
          <span className="news-asset-symbol">{token.symbol}</span>
        </>
      ) : (
        <>
          <CoinLogo hash={token.icon} symbol={token.symbol} size={16} />
          <span className="news-asset-symbol">{token.symbol}</span>
        </>
      )}

      {priced && (
        <>
          <span
            className="news-asset-price tabular-nums transition-colors duration-300"
            style={{
              color:
                tick === 'up'
                  ? 'var(--up)'
                  : tick === 'down'
                    ? 'var(--down)'
                    : undefined,
            }}
          >
            {formatTokenPrice(token.price)}
          </span>
          <span className="news-asset-delta tabular-nums">
            {up ? '▲' : '▼'}
            {Math.abs(token.change24h).toFixed(2)}%
          </span>
        </>
      )}
    </button>
  );
}
