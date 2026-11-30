import { useMemo, useState } from 'react';
import { ChevronDown, Plus, Search, X } from 'lucide-react';
import { CoinLogo } from './CoinLogo';
import { formatTokenPrice, type MarketCoin } from '../services/eqnNews';

/**
 * The watchlist panel.
 *
 * eqn.news closes its news page with a watchlist: a short, hand-picked
 * list of assets with a live price and a 24h move. It is the reader's
 * own row of the market, so it is the one panel the user curates.
 *
 * The selection is kept in `localStorage` — it belongs to the reader,
 * not to the server, and it should survive a reload.
 */

/** Where the selection is kept. */
const STORAGE_KEY = 'foldexc.watchlist';

/** The assets the list starts with. */
const DEFAULTS = ['BTC', 'ETH', 'SOL'];

export function NewsWatchlistPanel({
  coins,
  onOpenToken,
}: {
  /** Every asset the market snapshot knows about. */
  coins: MarketCoin[];
  /** Opens the token detail modal. */
  onOpenToken: (symbol: string) => void;
}) {
  const [selected, setSelected] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed.map(String);
      }
    } catch {
      // A corrupt entry is not worth crashing the panel over.
    }
    return DEFAULTS;
  });
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState('');

  const bySymbol = useMemo(() => {
    const map = new Map<string, MarketCoin>();
    for (const c of coins) map.set(c.symbol, c);
    return map;
  }, [coins]);

  const rows = useMemo(
    () => selected.map((s) => bySymbol.get(s)).filter((c): c is MarketCoin => Boolean(c)),
    [selected, bySymbol],
  );

  /**
   * The candidates for the picker.
   *
   * Only the assets that are not already on the list, and only the
   * ones whose symbol or name matches what has been typed.
   */
  const candidates = useMemo(() => {
    const q = query.trim().toUpperCase();
    return coins
      .filter((c) => !selected.includes(c.symbol))
      .filter((c) => !q || c.symbol.includes(q) || c.name.toUpperCase().includes(q))
      .slice(0, 40);
  }, [coins, selected, query]);

  const persist = (next: string[]) => {
    setSelected(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Private browsing — the list just will not survive a reload.
    }
  };

  return (
    <section className="card overflow-hidden" aria-label="Watchlist">
      <header className="flex items-center justify-between border-b border-[var(--surface-line)] px-3 py-2.5">
        <h2 className="font-display text-[13.5px] font-semibold text-[var(--text-primary)]">
          Watchlist
        </h2>
        <button
          type="button"
          onClick={() => {
            setAdding((v) => !v);
            setQuery('');
          }}
          className="btn-icon !h-6 !w-6"
          aria-label={adding ? 'Close the asset picker' : 'Add an asset'}
          title={adding ? 'Close' : 'Add an asset'}
        >
          {adding ? (
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>
      </header>

      {adding && (
        <div className="border-b border-[var(--surface-line)] px-3 py-2">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-quaternary)]"
              aria-hidden="true"
            />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="BTC, ETH…"
              aria-label="Search for an asset to watch"
              className="input !h-8 !w-full !pl-8 font-mono text-[12px]"
            />
          </div>

          <ul className="mt-1.5 max-h-[220px] overflow-y-auto">
            {candidates.length === 0 && (
              <li className="px-1 py-3 text-center text-[11px] text-[var(--text-quaternary)]">
                No match.
              </li>
            )}
            {candidates.map((coin) => (
              <li key={coin.symbol}>
                <button
                  type="button"
                  onClick={() => {
                    persist([...selected, coin.symbol]);
                    setQuery('');
                  }}
                  className="flex w-full items-center gap-2 rounded px-1.5 py-1 text-left transition-colors hover:bg-[var(--surface-sunken)]"
                >
                  <CoinLogo hash={coin.icon} symbol={coin.symbol} size={16} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-mono text-[11.5px] font-semibold text-[var(--text-primary)]">
                      {coin.symbol}
                    </span>
                    <span className="block truncate text-[10px] text-[var(--text-quaternary)]">
                      {coin.name}
                    </span>
                  </span>
                  <span className="shrink-0 font-mono text-[10.5px] tabular-nums text-[var(--text-secondary)]">
                    {formatTokenPrice(coin.price)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {rows.length === 0 ? (
        <p className="px-3 py-6 text-center text-[11.5px] text-[var(--text-quaternary)]">
          Nothing on the watchlist yet.
        </p>
      ) : (
        <ul>
          {rows.map((coin) => {
            const up = coin.change24h >= 0;
            return (
              <li key={coin.symbol} className="border-b border-[var(--surface-line)] last:border-b-0">
                <button
                  type="button"
                  onClick={() => onOpenToken(coin.symbol)}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left transition-colors hover:bg-[var(--surface-sunken)]"
                  title={`${coin.name} · open ${coin.symbol} details`}
                >
                  <CoinLogo hash={coin.icon} symbol={coin.symbol} size={16} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1">
                      <span className="font-mono text-[11.5px] font-semibold text-[var(--text-primary)]">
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
                    <span className="block truncate text-[10px] text-[var(--text-quaternary)]">
                      {coin.assetType === 'stonk' && coin.underlying !== coin.symbol
                        ? `${coin.underlying} · ${coin.name}`
                        : coin.name}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block font-mono text-[11px] font-medium tabular-nums text-[var(--text-primary)]">
                      {formatTokenPrice(coin.price)}
                    </span>
                    <span
                      className={`block font-mono text-[10px] font-medium tabular-nums ${
                        up ? 'text-[var(--up)]' : 'text-[var(--down)]'
                      }`}
                    >
                      {up ? '▲' : '▼'}
                      {Math.abs(coin.change24h).toFixed(2)}%
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {/* The collapse control — the panel is a side rail, so it can be
          folded away to give the feed the whole width. */}
      <button
        type="button"
        className="flex w-full items-center justify-center gap-1 border-t border-[var(--surface-line)] py-1.5 text-[10.5px] text-[var(--text-quaternary)] transition-colors hover:text-[var(--text-secondary)]"
        aria-label="Collapse the watchlist"
      >
        <ChevronDown className="h-3 w-3" aria-hidden="true" />
        Collapse
      </button>
    </section>
  );
}
