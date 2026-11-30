import { useEffect, useMemo, useRef, useState } from 'react';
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

      if (filter !== 'stonk' && filter !== 'watchlist' && remoteHits.length > 0) {
        const seenMints = new Set(list.map((a) => a.mint));
        const extra = remoteHits.filter((r) => !seenMints.has(r.mint));
        list = [...list, ...extra];
      }
    }

    return list;
  }, [assets, filter, query, starred, remoteHits]);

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
        className="grid shrink-0 grid-cols-[minmax(0,1fr)_76px_54px] items-center gap-2 border-b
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
            {searchingRemote ? `Searching Jupiter for “${query}”…` : `No pair matches “${query}”.`}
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
                ${formatPrice(price)}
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

      {/* ── Footer count ─────────────────────────────────────────── */}
      <div
        className="shrink-0 border-t px-2 py-1.5 text-[10px] [border-color:var(--term-line)]
          [color:var(--term-fg-3)]"
      >
        {rows.length} pair{rows.length === 1 ? '' : 's'} ·{' '}
        {assets.filter((a) => a.category === 'stonk').length} tokenized equities · Live
      </div>
    </aside>
  );
}
