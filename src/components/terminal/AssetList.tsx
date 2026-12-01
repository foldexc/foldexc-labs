import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Search, SlidersHorizontal, Star } from 'lucide-react';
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
type ExtraFilter = 'all' | 'crypto' | 'stonk' | 'prediction' | 'solana_dex' | 'gainers';

const FILTERS: Array<{
  id: ExtraFilter;
  label: string;
}> = [
  { id: 'all', label: 'All' },
  { id: 'crypto', label: 'Crypto' },
  { id: 'stonk', label: 'Stonks' },
  { id: 'prediction', label: 'Predictions' },
  { id: 'solana_dex', label: 'Solana DEX' },
  { id: 'gainers', label: 'Top Gainers' },
];

export interface AssetListProps {
  /** Full list of tradable assets (seed + Hyperliquid + Jupiter). */
  assets?: TerminalAsset[];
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

interface JupSearchHit {
  id: string;
  symbol: string;
  name: string;
  icon?: string;
  decimals?: number;
  usdPrice?: number;
}

export function AssetList({
  assets = ALL_ASSETS,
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
  const [remoteHits, setRemoteHits] = useState<TerminalAsset[]>([]);
  const [searchingRemote, setSearchingRemote] = useState(false);
  const [panelMode, setPanelMode] = useState<'signal' | 'lists'>(
    filter === 'watchlist' ? 'lists' : 'signal',
  );
  const [extraFilter, setExtraFilter] = useState<ExtraFilter>(
    filter === 'crypto' || filter === 'stonk' ? filter : 'all',
  );
  const [searchOpen, setSearchOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(true);
  const [sortBy, setSortBy] = useState<'default' | 'volume' | 'change' | 'price'>('default');
  const [collapsed, setCollapsed] = useState(false);

  // Track previous prices to flash green/red on 3s live ticks.
  const prevPricesRef = useRef<Record<string, number>>({});
  const [flashMap, setFlashMap] = useState<Record<string, 'up' | 'down'>>({});

  useEffect(() => {
    const nextFlash: Record<string, 'up' | 'down'> = {};
    for (const [sym, st] of Object.entries(stats)) {
      const prev = prevPricesRef.current[sym];
      if (prev !== undefined && st.price > 0 && st.price !== prev) {
        nextFlash[sym] = st.price > prev ? 'up' : 'down';
      }
      if (st.price > 0) prevPricesRef.current[sym] = st.price;
    }
    if (Object.keys(nextFlash).length === 0) return;
    setFlashMap(nextFlash);
    const t = window.setTimeout(() => setFlashMap({}), 650);
    return () => window.clearTimeout(t);
  }, [stats]);

  /** The pair a pasted mint resolves to locally. */
  const localPastedAsset = useMemo(
    () =>
      query.trim().length >= 32
        ? assets.find((a) => a.mint === query.trim()) ?? resolveAssetQuery(query)
        : undefined,
    [assets, query],
  );

  // Live Jupiter search when typing an unlisted ticker or pasting a Solana mint.
  useEffect(() => {
    const clean = query.trim();
    if (clean.length < 2) {
      setRemoteHits([]);
      setSearchingRemote(false);
      return;
    }

    const localCount = assets.filter(
      (a) =>
        a.symbol.toLowerCase().includes(clean.toLowerCase()) ||
        a.name.toLowerCase().includes(clean.toLowerCase()) ||
        a.mint.toLowerCase() === clean.toLowerCase(),
    ).length;

    const isMint = clean.length >= 32 && clean.length <= 48;
    if (!isMint && localCount >= 5) {
      setRemoteHits([]);
      setSearchingRemote(false);
      return;
    }

    let cancelled = false;
    setSearchingRemote(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/jupiter/tokens/v2/search?query=${encodeURIComponent(clean)}`);
        if (!res.ok || cancelled) return;
        const raw = (await res.json()) as JupSearchHit[];
        if (!Array.isArray(raw) || cancelled) return;
        const mapped: TerminalAsset[] = raw
          .filter((t) => t?.id && t?.symbol)
          .slice(0, 12)
          .map((t) => ({
            symbol: t.symbol,
            name: t.name || t.symbol,
            underlying: t.name || t.symbol,
            mint: t.id,
            decimals: Number(t.decimals ?? 6),
            venue: 'native',
            binancePair: `${t.symbol.toUpperCase()}USDT`,
            category: 'crypto',
            logoUri: t.icon,
            fallbackPrice: Number(t.usdPrice ?? 0),
          }));
        setRemoteHits(mapped);
      } catch {
        if (!cancelled) setRemoteHits([]);
      } finally {
        if (!cancelled) setSearchingRemote(false);
      }
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, assets]);

  const pastedAsset = localPastedAsset ?? (query.trim().length >= 32 ? remoteHits[0] : undefined);

  const rows = useMemo(() => {
    const clean = query.trim().toLowerCase();
    let list = assets;

    if (panelMode === 'lists' || filter === 'watchlist') {
      list = list.filter((a) => a.watch || starred.includes(a.symbol));
    } else if (extraFilter === 'crypto' || filter === 'crypto') {
      list = list.filter((a) => a.category === 'crypto');
    } else if (extraFilter === 'stonk' || filter === 'stonk') {
      list = list.filter((a) => a.category === 'stonk');
    } else if (extraFilter === 'prediction' || filter === 'prediction') {
      list = list.filter((a) => a.category === 'prediction');
    } else if (extraFilter === 'solana_dex') {
      list = list.filter((a) => a.category === 'crypto' && !a.mint.startsWith('hl:'));
    } else if (extraFilter === 'gainers') {
      list = [...list]
        .filter((a) => (stats[a.symbol]?.change24h ?? 0) > 0)
        .sort((a, b) => (stats[b.symbol]?.change24h ?? 0) - (stats[a.symbol]?.change24h ?? 0));
    }

    if (clean.length > 0) {
      list = list.filter(
        (a) =>
          a.symbol.toLowerCase().includes(clean) ||
          a.name.toLowerCase().includes(clean) ||
          (a.underlying ?? '').toLowerCase().includes(clean) ||
          a.mint.toLowerCase().includes(clean),
      );

      if (extraFilter !== 'stonk' && panelMode !== 'lists' && remoteHits.length > 0) {
        const seenMints = new Set(list.map((a) => a.mint));
        const extra = remoteHits.filter((r) => !seenMints.has(r.mint));
        list = [...list, ...extra];
      }
    }

    if (sortBy === 'volume') {
      list = [...list].sort(
        (a, b) => (stats[b.symbol]?.volume24h ?? 0) - (stats[a.symbol]?.volume24h ?? 0),
      );
    } else if (sortBy === 'change') {
      list = [...list].sort(
        (a, b) =>
          Math.abs(stats[b.symbol]?.change24h ?? 0) - Math.abs(stats[a.symbol]?.change24h ?? 0),
      );
    } else if (sortBy === 'price') {
      list = [...list].sort(
        (a, b) =>
          (stats[b.symbol]?.price ?? b.fallbackPrice ?? 0) -
          (stats[a.symbol]?.price ?? a.fallbackPrice ?? 0),
      );
    }

    return list;
  }, [assets, filter, extraFilter, panelMode, query, starred, remoteHits, stats, sortBy]);

  if (collapsed) {
    return (
      <aside
        className="flex h-full w-[44px] shrink-0 flex-col items-center border-r py-2 [background:var(--term-panel)] [border-color:var(--term-line)]"
        aria-label="Collapsed asset sidebar"
      >
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          aria-label="Expand asset sidebar"
          title="Expand asset sidebar"
          className="flex h-7 w-7 items-center justify-center rounded-full border [border-color:var(--term-line)] [color:var(--term-fg-2)] hover:[background:var(--term-sunken)]"
        >
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </aside>
    );
  }

  return (
    <aside
      className="flex h-full min-h-0 shrink-0 flex-col border-r [background:var(--term-panel)]
        [border-color:var(--term-line)]"
      style={{ width: 'var(--term-col-left)' }}
    >
      {/* ── Top Control Row: Signal | Lists + Search / Filter / Collapse ── */}
      <div className="flex shrink-0 items-center justify-between gap-1.5 border-b px-2 py-2 [border-color:var(--term-line)]">
        <div className="inline-flex items-center rounded-full p-0.5 [background:var(--term-sunken)]">
          <button
            type="button"
            onClick={() => {
              setPanelMode('signal');
              if (filter === 'watchlist') onFilterChange('all');
            }}
            className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
              panelMode === 'signal'
                ? 'shadow-sm [background:var(--term-panel)] [color:var(--term-fg)]'
                : '[color:var(--term-fg-3)] hover:[color:var(--term-fg)]'
            }`}
          >
            Signal
          </button>
          <button
            type="button"
            onClick={() => {
              setPanelMode('lists');
              onFilterChange('watchlist');
            }}
            className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
              panelMode === 'lists'
                ? 'shadow-sm [background:var(--term-panel)] [color:var(--term-fg)]'
                : '[color:var(--term-fg-3)] hover:[color:var(--term-fg)]'
            }`}
          >
            Lists
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setSearchOpen((v) => !v)}
            aria-label="Toggle asset search"
            title="Search assets"
            className={`flex h-7 w-7 items-center justify-center rounded-full border transition-colors ${
              searchOpen || query.length > 0
                ? 'border-[#1B4D2E] bg-[#1B4D2E]/10 text-[#1B4D2E] dark:border-[#4ADE80] dark:text-[#4ADE80]'
                : '[border-color:var(--term-line)] [color:var(--term-fg-3)] hover:[background:var(--term-sunken)] hover:[color:var(--term-fg)]'
            }`}
          >
            <Search className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => setFiltersOpen((v) => !v)}
            aria-label="Toggle asset filters"
            title="Filter categories"
            className="relative flex h-7 w-7 items-center justify-center rounded-full border [border-color:var(--term-line)] [color:var(--term-fg-3)] hover:[background:var(--term-sunken)] hover:[color:var(--term-fg)]"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            {extraFilter !== 'all' && (
              <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-[#1B4D2E] dark:bg-[#4ADE80]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setCollapsed(true)}
            aria-label="Collapse asset sidebar"
            title="Collapse sidebar"
            className="flex h-7 w-7 items-center justify-center rounded-full border [border-color:var(--term-line)] [color:var(--term-fg-3)] hover:[background:var(--term-sunken)] hover:[color:var(--term-fg)]"
          >
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* ── Inline Search Input ──────────────────────────────────── */}
      {(searchOpen || query.length > 0) && (
        <div className="shrink-0 px-2 pt-2">
          <div
            className="flex items-center gap-1.5 rounded-full border px-2.5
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
              className="h-[28px] w-full bg-transparent text-[12px] outline-none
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
              className="mt-1.5 flex w-full items-center gap-1.5 rounded-full border px-2 py-1
                text-[10.5px] [border-color:var(--term-line)] [color:var(--term-fg-2)]
                hover:[background:var(--term-sunken)]"
            >
              <CoinLogo src={pastedAsset.logoUri} symbol={pastedAsset.symbol} size={14} />
              Open <span className="font-semibold">{pastedAsset.symbol}</span>
            </button>
          )}
        </div>
      )}

      {/* ── Filter pills ─────────────────────────────────────────── */}
      {filtersOpen && panelMode === 'signal' && (
        <div className="no-scrollbar flex shrink-0 items-center gap-1 overflow-x-auto px-2 py-1.5">
          {FILTERS.map((pill) => {
            const on = extraFilter === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => {
                  setExtraFilter(pill.id);
                  if (pill.id === 'crypto' || pill.id === 'stonk') onFilterChange(pill.id);
                  else onFilterChange('all');
                }}
                aria-pressed={on}
                className={`inline-flex h-[22px] shrink-0 items-center rounded-full border px-2.5 text-[10.5px]
                  font-medium leading-none transition-colors ${
                    on
                      ? 'border-[#1B4D2E] bg-[#1B4D2E] text-white dark:border-[#2E7D4B] dark:bg-[#2E7D4B]'
                      : '[border-color:var(--term-line)] [color:var(--term-fg-3)] hover:[color:var(--term-fg)]'
                  }`}
              >
                {pill.label}
              </button>
            );
          })}
        </div>
      )}

      {/* ── Table header (interactive sort) ──────────────────────── */}
      <div
        className="grid shrink-0 grid-cols-[minmax(0,1fr)_76px_54px] items-center gap-2 border-b
          px-2 py-1.5 [border-color:var(--term-line)]"
      >
        <button
          type="button"
          onClick={() => setSortBy((s) => (s === 'volume' ? 'default' : 'volume'))}
          title="Sort by 24h Volume / Default"
          className={`term-label text-left transition-colors hover:[color:var(--term-fg)] ${
            sortBy === 'volume' ? 'underline underline-offset-4 [color:var(--term-fg)]' : ''
          }`}
        >
          Asset{sortBy === 'volume' ? ' ↓' : ''}
        </button>
        <button
          type="button"
          onClick={() => setSortBy((s) => (s === 'price' ? 'default' : 'price'))}
          title="Sort by Price"
          className={`term-label text-right transition-colors hover:[color:var(--term-fg)] ${
            sortBy === 'price' ? 'underline underline-offset-4 [color:var(--term-fg)]' : ''
          }`}
        >
          Price{sortBy === 'price' ? ' ↓' : ''}
        </button>
        <button
          type="button"
          onClick={() => setSortBy((s) => (s === 'change' ? 'default' : 'change'))}
          title="Sort by 24h %"
          className={`term-label text-right transition-colors hover:[color:var(--term-fg)] ${
            sortBy === 'change' ? 'underline underline-offset-4 [color:var(--term-fg)]' : ''
          }`}
        >
          24h %{sortBy === 'change' ? ' ↓' : ''}
        </button>
      </div>

      {/* ── Rows ─────────────────────────────────────────────────── */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {rows.length === 0 && (
          <p className="px-2.5 py-4 text-[11px] leading-relaxed [color:var(--term-fg-3)]">
            {searchingRemote ? `Searching FOLDEXC for “${query}”…` : `No pair matches “${query}”.`}
          </p>
        )}

        {rows.map((asset) => {
          const stat = stats[asset.symbol];
          const price = stat?.price ?? asset.fallbackPrice;
          const change = stat?.change24h ?? 0;
          const active = asset.symbol === activeSymbol;
          const isStarred = starred.includes(asset.symbol) || Boolean(asset.watch);
          const flash = flashMap[asset.symbol];

          return (
            <div
              key={`${asset.mint}-${asset.symbol}`}
              role="button"
              tabIndex={0}
              onClick={() => onSelect(asset)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelect(asset);
                }
              }}
              className={`group grid cursor-pointer grid-cols-[minmax(0,1fr)_76px_54px] items-center
                gap-2 border-b px-2 py-[6px] transition-colors
                [border-color:var(--term-line)] ${
                  active
                    ? '[background:var(--term-sunken)]'
                    : 'hover:[background:var(--term-elevated)]'
                }`}
            >
              {/* Asset */}
              <div className="flex min-w-0 items-center gap-1.5">
                <CoinLogo
                  src={stat?.logoUri ?? asset.logoUri}
                  symbol={asset.symbol}
                  category={asset.category}
                  size={17}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1">
                    <span className="whitespace-nowrap text-[12px] font-medium leading-none [color:var(--term-fg)]">
                      {asset.symbol}
                    </span>
                    {asset.category === 'stonk' && (
                      <span
                        className="shrink-0 rounded px-[3px] text-[8px] font-semibold uppercase
                          leading-[12px] [background:var(--term-sunken)] [color:var(--term-fg-3)]"
                        title="Tokenized equity on Solana"
                      >
                        EQ
                      </span>
                    )}
                    {asset.category === 'prediction' && (
                      <span
                        className="shrink-0 rounded bg-[#1B4D2E]/15 px-[3px] text-[8px] font-semibold uppercase
                          leading-[12px] text-[#1B4D2E] dark:bg-[#4ADE80]/20 dark:text-[#4ADE80]"
                        title="Solana On-Chain Prediction Market"
                      >
                        PRED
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
                  className={`shrink-0 transition-opacity ${
                    isStarred
                      ? 'opacity-100'
                      : 'w-0 overflow-hidden opacity-0 group-hover:w-3 group-hover:opacity-100 focus:w-3 focus:opacity-100'
                  }`}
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
              <Num
                className="text-right text-[11.5px] tabular-nums transition-colors duration-300"
                style={{
                  color:
                    flash === 'up'
                      ? 'var(--term-up)'
                      : flash === 'down'
                        ? 'var(--term-down)'
                        : 'var(--term-fg)',
                }}
              >
                {asset.category === 'prediction'
                  ? `${Math.round(price * 100)}¢`
                  : `$${formatPrice(price)}`}
              </Num>

              {/* 24h */}
              <Num
                className="text-right text-[11.5px] font-medium tabular-nums"
                style={{ color: deltaTone(change) }}
              >
                {formatPct(change)}
              </Num>
            </div>
          );
        })}
      </div>
    </aside>
  );
}
