import { useEffect, useMemo, useState } from 'react';
import { Star, X } from 'lucide-react';
import { useMarketData } from '../context/MarketDataProvider';
import { useWorkspace } from '../context/WorkspaceProvider';
import { formatPrice } from '../services/eqnNews';
import { CoinLogo } from './CoinLogo';

/**
 * The watchlist.
 *
 * A live price and a 24h move for every coin the user follows. It used
 * to live in the left rail; with the rail gone it sits in the right
 * column, next to the market pulse it complements.
 */

/** Coins the watchlist tracks by default. */
const DEFAULT_WATCHLIST = ['SOL', 'BTC', 'ETH', 'JUP', 'ORCA'];

const WATCHLIST_KEY = 'foldexc-watchlist';

const NON_SOLANA_WATCH = new Set(['HYPE', 'NEAR', 'XMR', 'ZEC', 'BERA', 'MON', 'STRK', 'ZRO', 'ENA', 'LIT']);

/** Read the user's watchlist, falling back to the defaults. */
function useWatchlist(): [string[], (next: string[]) => void] {
  const [symbols, setSymbols] = useState<string[]>(() => {
    if (typeof window === 'undefined') return DEFAULT_WATCHLIST;
    try {
      const raw = localStorage.getItem(WATCHLIST_KEY);
      const parsed = raw
        ? (JSON.parse(raw) as string[]).filter((s) => !NON_SOLANA_WATCH.has(String(s).toUpperCase()))
        : null;
      return parsed && parsed.length ? parsed : DEFAULT_WATCHLIST;
    } catch {
      return DEFAULT_WATCHLIST;
    }
  });

  useEffect(() => {
    localStorage.setItem(WATCHLIST_KEY, JSON.stringify(symbols));
  }, [symbols]);

  return [symbols, setSymbols];
}

export function WatchlistPanel() {
  const { bySymbol } = useMarketData();
  const { openTokenModal } = useWorkspace();
  const [symbols, setSymbols] = useWatchlist();

  const rows = useMemo(
    () =>
      symbols
        .map((s) => bySymbol.get(s.toUpperCase()))
        .filter((c): c is NonNullable<typeof c> => !!c),
    [symbols, bySymbol],
  );

  return (
    <section className="card overflow-hidden" aria-label="My watchlist">
      <div className="flex min-h-12 items-center justify-between gap-3 border-b border-[var(--surface-line)] px-5">
        <h2 className="font-display text-[15px] font-semibold text-[var(--text-primary)]">
          My Watchlist
        </h2>
        <span className="inline-flex items-center gap-1.5 font-mono text-[12px] text-[var(--text-tertiary)]">
          <Star className="h-3.5 w-3.5" aria-hidden="true" />
          {rows.length}
        </span>
      </div>

      {rows.length === 0 ? (
        <p className="px-5 py-4 text-[13px] text-[var(--text-quaternary)]">
          Loading prices…
        </p>
      ) : (
        <ul className="px-2 py-1.5">
          {rows.map((c) => {
            const up = c.change24h >= 0;
            return (
              <li key={c.symbol} className="group relative">
                <button
                  type="button"
                  onClick={() => openTokenModal(c.symbol)}
                  className="flex w-full items-center gap-2 rounded-md px-3 py-1.5 text-left transition hover:bg-[var(--surface-sunken)]"
                  title={`${c.name} · open token details`}
                >
                  <CoinLogo hash={c.icon} symbol={c.symbol} size={20} />

                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-semibold text-[var(--text-primary)]">
                      {c.symbol}
                    </span>
                    <span className="block font-mono text-[11.5px] tabular-nums text-[var(--text-tertiary)]">
                      {formatPrice(c.price)}
                    </span>
                  </span>

                  <span
                    className={`shrink-0 font-mono text-[11.5px] font-medium tabular-nums ${
                      up ? 'text-[var(--up)]' : 'text-[var(--down)]'
                    }`}
                  >
                    {up ? '+' : ''}
                    {c.change24h.toFixed(2)}%
                  </span>
                </button>

                {/* Remove from watchlist — revealed on hover, keyboard reachable. */}
                <button
                  type="button"
                  onClick={() =>
                    setSymbols(symbols.filter((s) => s.toUpperCase() !== c.symbol.toUpperCase()))
                  }
                  aria-label={`Remove ${c.symbol} from watchlist`}
                  className="absolute right-2 top-1.5 hidden rounded p-0.5 text-[var(--text-quaternary)] transition hover:text-rose-600 group-hover:block group-focus-within:block dark:hover:text-rose-400"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
