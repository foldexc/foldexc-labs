import { useMemo } from 'react';
import { TrendingDown, TrendingUp } from 'lucide-react';
import { formatPrice } from '../services/eqnNews';
import { useMarketData } from '../context/MarketDataProvider';
import { useWorkspace } from '../context/WorkspaceProvider';
import { CoinLogo } from './CoinLogo';

/**
 * Market ticker.
 *
 * A single-row tape of the top movers, pinned under the top bar. It
 * mirrors the strip eqn.news runs across the top of its own site and
 * gives the app the same "always-on market" feel: the number for a
 * coin is visible from every workspace, without navigating away.
 *
 * The tape reads from the shared market provider, so it never
 * disagrees with the watchlist or the right rail. Every coin in the
 * tape opens the token detail modal.
 */
export function MarketTicker() {
  const { native } = useMarketData();
  const { openTokenModal } = useWorkspace();

  const items = useMemo(
    () =>
      native
        .filter((c) => c.rank > 0 && c.volume24h > 0 && c.change24h !== 0)
        .sort((a, b) => Math.abs(b.change24h) - Math.abs(a.change24h))
        .slice(0, 14),
    [native],
  );

  if (items.length === 0) return null;

  return (
    <div className="relative shrink-0 border-b border-[var(--surface-line)] bg-[var(--surface-card)]">
      <div
        className="flex items-center gap-4 overflow-x-auto overflow-y-hidden px-3 py-1"
        aria-label="Market ticker tape"
      >
        {items.map((c) => {
          const up = c.change24h >= 0;
          return (
            <button
              key={c.symbol}
              type="button"
              onClick={() => openTokenModal(c.symbol)}
              className="flex shrink-0 items-center gap-1.5 rounded px-1 py-0.5 text-[11px] transition hover:bg-[var(--surface-sunken)]"
              title={`${c.name} · open token details`}
            >
              <CoinLogo hash={c.icon} symbol={c.symbol} size={16} />
              <span className="font-semibold text-[var(--text-secondary)]">
                {c.symbol}
              </span>
              <span className="font-mono text-[var(--text-tertiary)]">
                {formatPrice(c.price)}
              </span>
              <span
                className={`flex items-center gap-0.5 font-mono font-medium ${
                  up
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {up ? (
                  <TrendingUp className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <TrendingDown className="h-3 w-3" aria-hidden="true" />
                )}
                {up ? '+' : ''}
                {c.change24h.toFixed(2)}%
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
