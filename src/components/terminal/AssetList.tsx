import { useMemo, useState } from 'react';
import { Search, Star } from 'lucide-react';
import {
  ALL_ASSETS,
  resolveAssetQuery,
  type AssetCategory,
  type TerminalAsset,
} from '../../data/terminalAssets';
import { formatPct, formatPrice, type TokenStats } from '../../services/tradingTerminal';
import { CoinLogo, Num, deltaTone } from './TerminalPrimitives';

/**
 * Zone 1 — the left asset list.
 *
 * A 230px column with a search box, four filter pills and a scrollable
 * `Asset | Price | 24h %` table. It carries both Solana crypto and the
 * tokenized stonks, so the trader can move between an L1 and the equity
 * without leaving the terminal.
 *
 * The search box accepts a ticker, a company name or a pasted mint
 * address — the same input JTX offers.
 */

/**
 * The filter pills.
 *
 * This is the *only* category filter in the terminal — the header strip
 * above the chart has no tabs of its own, so the same control is never
 * rendered twice on one screen.
 */
const FILTERS: Array<{
  id: 'all' | AssetCategory | 'watchlist';
  label: string;
  icon?: typeof Star;
}> = [
  { id: 'all', label: 'All' },
  { id: 'crypto', label: 'Crypto' },
  { id: 'stonk', label: 'Stonks' },
  { id: 'watchlist', label: '', icon: Star },
];

export interface AssetListProps {
  /** Live stats for every pair, keyed by ticker. */
  stats: Record<string, TokenStats>;
  /** The pair currently loaded in the terminal. */
  activeSymbol: string;
  /** The ticker the user is typing in the search box. */
  query: string;
  onQueryChange: (query: string) => void;
  /** The active filter pill. */
  filter: 'all' | AssetCategory | 'watchlist';
  onFilterChange: (filter: 'all' | AssetCategory | 'watchlist') => void;
  onSelect: (asset: TerminalAsset) => void;
  /** Pairs the user has starred in this session. */
  starred: string[];
  onToggleStar: (symbol: string) => void;
}

export function AssetList({
  stats,
  activeSymbol,
  query,
  onQueryChange,
  filter,
  onFilterChange,
  onSelect,
  starred,
  onToggleStar,
}: AssetListProps) {
  const [pasted, setPasted] = useState<string | null>(null);

  /** The pair a pasted mint resolves to. */
  const pastedAsset = useMemo(
    () => (query.trim().length >= 32 ? resolveAssetQuery(query) : undefined),
    [query],
  );

  const rows = useMemo(() => {
    const clean = query.trim().toLowerCase();
    let list = ALL_ASSETS;

    if (filter === 'crypto') list = list.filter((a) => a.category === 'crypto');
    if (filter === 'stonk') list = list.filter((a) => a.category === 'stonk');
    if (filter === 'watchlist') {
      list = list.filter((a) => a.watch || starred.includes(a.symbol));
    }

    if (clean.length > 0) {
      list = list.filter(
        (a) =>
          a.symbol.toLowerCase().includes(clean) ||
          a.name.toLowerCase().includes(clean) ||
          (a.underlying ?? '').toLowerCase().includes(clean) ||
          a.mint.toLowerCase().includes(clean),
      );
    }

    return list;
  }, [filter, query, starred]);

  return (
    <aside
      className="flex h-full min-h-0 shrink-0 flex-col border-r [background:var(--term-panel)]
        [border-color:var(--term-line)]"
      style={{ width: 'var(--term-col-left)' }}
    >
      {/* ── Search ───────────────────────────────────────────────── */}
      <div className="shrink-0 p-2 pb-1.5">
        <div
          className="flex items-center gap-1.5 rounded-[var(--term-radius-sm)] border px-2
            [border-color:var(--term-line)] [background:var(--term-elevated)]"
        >
          <Search className="h-[13px] w-[13px] shrink-0 [color:var(--term-fg-3)]" aria-hidden="true" />
          <input
            value={query}
            onChange={(e) => {
              onQueryChange(e.target.value);
              setPasted(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && pastedAsset) {
                onSelect(pastedAsset);
                setPasted(pastedAsset.symbol);
              }
            }}
            placeholder="Search asset or paste mint…"
            aria-label="Search asset or paste mint address"
            className="h-[30px] w-full bg-transparent text-[12px] outline-none
              placeholder:[color:var(--term-fg-3)] [color:var(--term-fg)]"
          />
        </div>
        {pastedAsset && (
          <button
            type="button"
            onClick={() => {
              onSelect(pastedAsset);
              setPasted(pastedAsset.symbol);
            }}
            className="mt-1.5 flex w-full items-center gap-1.5 rounded border px-1.5 py-1
              text-[10.5px] [border-color:var(--term-line)] [color:var(--term-fg-2)]
              hover:[background:var(--term-sunken)]"
          >
            <CoinLogo src={pastedAsset.logoUri} symbol={pastedAsset.symbol} size={14} />
            Open <span className="font-semibold">{pastedAsset.symbol}</span>
          </button>
        )}
      </div>

      {/* ── Filter pills ─────────────────────────────────────────── */}
      <div className="shrink-0 px-2 pb-1.5">
        <div className="flex items-center gap-1">
          {FILTERS.map((pill) => {
            const on = filter === pill.id;
            const Icon = pill.icon;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => onFilterChange(pill.id)}
                aria-pressed={on}
                aria-label={pill.id === 'watchlist' ? 'Watchlist only' : pill.label}
                title={pill.id === 'watchlist' ? 'Watchlist only' : pill.label}
                className={`flex h-[22px] items-center gap-1 rounded-md border px-2 text-[10.5px]
                  font-medium leading-none transition-colors ${
                    on
                      ? '[background:var(--term-fg)] [border-color:var(--term-fg)] [color:var(--term-canvas)]'
                      : '[border-color:var(--term-line)] [color:var(--term-fg-3)] hover:[color:var(--term-fg-2)]'
                  }`}
              >
                {Icon && <Icon className="h-[11px] w-[11px]" aria-hidden="true" />}
                {pill.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* ── Table header ─────────────────────────────────────────── */}
      <div
        className="grid shrink-0 grid-cols-[minmax(0,1fr)_64px_52px] items-center gap-1 border-b
          px-2 py-1.5 [border-color:var(--term-line)]"
      >
        <span className="term-label">Asset</span>
        <span className="term-label text-right">Price</span>
        <span className="term-label text-right">24h %</span>
      </div>

      {/* ── Rows ─────────────────────────────────────────────────── */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {rows.length === 0 && (
          <p className="px-2.5 py-4 text-[11px] leading-relaxed [color:var(--term-fg-3)]">
            No pair matches “{query}”.
          </p>
        )}

        {rows.map((asset) => {
          const stat = stats[asset.symbol];
          const price = stat?.price ?? asset.fallbackPrice;
          const change = stat?.change24h ?? 0;
          const active = asset.symbol === activeSymbol;
          const isStarred = starred.includes(asset.symbol) || Boolean(asset.watch);

          return (
            <div
              key={asset.mint}
              role="button"
              tabIndex={0}
              onClick={() => onSelect(asset)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelect(asset);
                }
              }}
              className={`group grid cursor-pointer grid-cols-[minmax(0,1fr)_64px_52px] items-center
                gap-1 border-b px-2 py-[6px] transition-colors
                [border-color:var(--term-line)] ${
                  active
                    ? '[background:var(--term-sunken)]'
                    : 'hover:[background:var(--term-elevated)]'
                }`}
            >
              {/* Asset */}
              <div className="flex min-w-0 items-center gap-1.5">
                <CoinLogo src={stat?.logoUri ?? asset.logoUri} symbol={asset.symbol} size={18} />
                <div className="min-w-0">
                  <div className="flex items-center gap-1">
                    <span className="truncate text-[12px] font-medium leading-none [color:var(--term-fg)]">
                      {asset.symbol}
                    </span>
                    {asset.category === 'stonk' && (
                      <span
                        className="shrink-0 rounded px-[3px] text-[8.5px] font-semibold uppercase
                          leading-[13px] [background:var(--term-sunken)] [color:var(--term-fg-3)]"
                        title="Tokenized equity on Solana"
                      >
                        Eq
                      </span>
                    )}
                  </div>
                  <div className="mt-[2px] truncate text-[10px] leading-none [color:var(--term-fg-3)]">
                    {asset.underlying ?? asset.name}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleStar(asset.symbol);
                  }}
                  aria-label={
                    isStarred
                      ? `Remove ${asset.symbol} from watchlist`
                      : `Add ${asset.symbol} to watchlist`
                  }
                  className={`ml-auto shrink-0 opacity-0 transition-opacity group-hover:opacity-100
                    focus:opacity-100 ${isStarred ? '!opacity-100' : ''}`}
                >
                  <Star
                    className="h-[11px] w-[11px]"
                    style={{
                      fill: isStarred ? 'var(--term-fg-3)' : 'none',
                      color: 'var(--term-fg-3)',
                    }}
                    aria-hidden="true"
                  />
                </button>
              </div>

              {/* Price */}
              <Num className="text-right text-[11.5px] [color:var(--term-fg)]">
                ${formatPrice(price)}
              </Num>

              {/* 24h */}
              <Num
                className="text-right text-[11.5px] font-medium"
                style={{ color: deltaTone(change) }}
              >
                {formatPct(change)}
              </Num>
            </div>
          );
        })}
      </div>

      {/* ── Footer count ─────────────────────────────────────────── */}
      <div
        className="shrink-0 border-t px-2 py-1.5 text-[10px] [border-color:var(--term-line)]
          [color:var(--term-fg-3)]"
      >
        {rows.length} pair{rows.length === 1 ? '' : 's'} ·{' '}
        {ALL_ASSETS.filter((a) => a.category === 'stonk').length} tokenized equities
      </div>
    </aside>
  );
}
