import { useMemo } from 'react';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { CoinLogo } from './CoinLogo';
import type { MarketCoin } from '../services/eqnNews';

/**
 * The market panel beside the flash feed.
 *
 * eqn.news puts a compact quote table to the right of the timeline:
 * the assets that are moving, each with its logo, its last price and
 * its 24h move, and a green/red arrow for the direction. It is the
 * "what should I look at next" panel — the feed tells you what
 * happened, this tells you what it happened to.
 *
 * The table is deliberately narrow: symbol, price, move. The logo
 * carries the identity, so the name is not repeated.
 */
export function MarketPanel({
  coins,
  onOpenToken,
  onTrade,
  title = 'Market',
}: {
  /** The assets to list, already ordered by the caller. */
  coins: MarketCoin[];
  /** Opens the token detail modal. */
  onOpenToken: (symbol: string) => void;
  /** Opens the trading terminal. */
  onTrade: (symbol: string) => void;
  title?: string;
}) {
  /**
   * The movers.
   *
   * The strongest absolute 24h move wins the slot — a coin that
   * fell 30% is as newsworthy as one that rose 30%, and the feed
   * next to it will carry the headline either way.
   */
  const movers = useMemo(() => {
    return [...coins]
      .filter((c) => c.price > 0 && c.change24h !== 0)
      .sort((a, b) => Math.abs(b.change24h) - Math.abs(a.change24h))
      .slice(0, 12);
  }, [coins]);

  return (
    <section className="card overflow-hidden" aria-label={title}>
      <header className="flex items-center justify-between border-b border-[var(--surface-line)] px-3 py-2.5">
        <h2 className="font-display text-[13.5px] font-semibold text-[var(--text-primary)]">
          {title}
        </h2>
        <span className="font-mono text-[10.5px] tabular-nums text-[var(--text-quaternary)]">
          24h
        </span>
      </header>

      {movers.length === 0 ? (
        <p className="px-3 py-6 text-center text-[11.5px] text-[var(--text-quaternary)]">
          No market data yet.
        </p>
      ) : (
        <ul>
          {movers.map((coin) => {
            const up = coin.change24h >= 0;
            return (
              <li key={coin.symbol} className="border-b border-[var(--surface-line)] last:border-b-0">
                <button
                  type="button"
                  onClick={() => onOpenToken(coin.symbol)}
                  className="group flex w-full items-center gap-2 px-3 py-1.5 text-left transition-colors hover:bg-[var(--surface-sunken)]"
                  title={`${coin.name} · open ${coin.symbol} details`}
                >
                  <CoinLogo hash={coin.icon} symbol={coin.symbol} size={18} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1">
                      <span className="font-mono text-[12px] font-semibold text-[var(--text-primary)]">
                        {coin.symbol}
                      </span>
                      {coin.assetType === 'stonk' && (
                        <span className="ticker-badge !text-[9px] !leading-[13px]">
                          {coin.instrument === 'etf'
                            ? 'ETF'
                            : coin.instrument === 'commodity'
                              ? 'CMDTY'
                              : coin.instrument === 'index'
                                ? 'INDEX'
                                : 'STOCK'}
                        </span>
                      )}
                    </span>
                    <span className="block truncate text-[10.5px] text-[var(--text-quaternary)]">
                      {coin.assetType === 'stonk' && coin.underlying !== coin.symbol
                        ? `${coin.underlying} · ${coin.name}`
                        : coin.name}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block font-mono text-[11.5px] font-medium tabular-nums text-[var(--text-primary)]">
                      {formatPrice(coin.price)}
                    </span>
                    <span
                      className={`flex items-center justify-end gap-0.5 font-mono text-[10.5px] font-medium tabular-nums ${
                        up ? 'text-[var(--up)]' : 'text-[var(--down)]'
                      }`}
                    >
                      {up ? (
                        <ArrowUpRight className="h-2.5 w-2.5" aria-hidden="true" />
                      ) : (
                        <ArrowDownRight className="h-2.5 w-2.5" aria-hidden="true" />
                      )}
                      {Math.abs(coin.change24h).toFixed(2)}%
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onTrade(coin.symbol)}
                  className="sr-only"
                  aria-label={`Trade ${coin.symbol}`}
                >
                  Trade
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/**
 * A price with enough precision to be useful but never so much that
 * the column jitters.
 */
function formatPrice(value: number): string {
  if (!Number.isFinite(value) || value === 0) return '—';
  const abs = Math.abs(value);
  if (abs >= 1000) {
    return `$${value.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
  }
  if (abs >= 1) {
    return `$${value.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  }
  if (abs >= 0.01) {
    return `$${value.toLocaleString('en-US', { maximumFractionDigits: 4 })}`;
  }
  return `$${value.toPrecision(3)}`;
}
