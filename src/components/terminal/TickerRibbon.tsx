import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, SlidersHorizontal } from 'lucide-react';
import type { TerminalAsset } from '../../data/terminalAssets';
import type { TokenStats } from '../../services/tradingTerminal';
import { CoinLogo } from './TerminalPrimitives';

export type RibbonFeedMode =
  | 'watchlist'
  | 'trending'
  | 'stonks'
  | 'recent_searches'
  | 'recently_viewed'
  | 'portfolio';

const FEED_OPTIONS: Array<{ id: RibbonFeedMode; label: string }> = [
  { id: 'watchlist', label: 'Watchlist' },
  { id: 'trending', label: 'Trending' },
  { id: 'stonks', label: 'Stonks' },
  { id: 'recent_searches', label: 'Recent Searches' },
  { id: 'recently_viewed', label: 'Recently Viewed' },
  { id: 'portfolio', label: 'Portfolio' },
];

export interface TickerRibbonProps {
  assets: TerminalAsset[];
  stats: Record<string, TokenStats>;
  activeSymbol: string;
  starred: string[];
  recentSearches: string[];
  recentlyViewed: string[];
  portfolioSymbols: string[];
  onSelect: (asset: TerminalAsset) => void;
}

export function TickerRibbon({
  assets,
  stats,
  activeSymbol,
  starred,
  recentSearches,
  recentlyViewed,
  portfolioSymbols,
  onSelect,
}: TickerRibbonProps) {
  const [feed, setFeed] = useState<RibbonFeedMode>('trending');
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onPointer);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onPointer);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const items = useMemo(() => {
    const bySym = new Map(assets.map((a) => [a.symbol.toUpperCase(), a]));

    if (feed === 'watchlist') {
      const set = new Set(starred.map((s) => s.toUpperCase()));
      return assets.filter((a) => set.has(a.symbol.toUpperCase()) || a.watch).slice(0, 20);
    }
    if (feed === 'stonks') {
      return assets
        .filter((a) => a.category === 'stonk')
        .sort((a, b) => (stats[b.symbol]?.volume24h ?? 0) - (stats[a.symbol]?.volume24h ?? 0))
        .slice(0, 20);
    }
    if (feed === 'recent_searches') {
      const matched: TerminalAsset[] = [];
      for (const q of recentSearches) {
        const clean = q.trim().toUpperCase();
        const hit =
          bySym.get(clean) ??
          assets.find(
            (a) =>
              a.symbol.toUpperCase().includes(clean) ||
              a.name.toUpperCase().includes(clean),
          );
        if (hit && !matched.some((m) => m.symbol === hit.symbol)) matched.push(hit);
      }
      return matched.slice(0, 16);
    }
    if (feed === 'recently_viewed') {
      return recentlyViewed
        .map((s) => bySym.get(s.toUpperCase()))
        .filter((a): a is TerminalAsset => Boolean(a))
        .slice(0, 20);
    }
    if (feed === 'portfolio') {
      const set = new Set(portfolioSymbols.map((s) => s.toUpperCase()));
      return assets.filter((a) => set.has(a.symbol.toUpperCase())).slice(0, 20);
    }

    // Trending (default live top movers)
    return [...assets]
      .sort((a, b) => {
        const va = Math.abs(stats[a.symbol]?.change24h ?? 0) + ((stats[a.symbol]?.volume24h ?? 0) > 1_000_000 ? 10 : 0);
        const vb = Math.abs(stats[b.symbol]?.change24h ?? 0) + ((stats[b.symbol]?.volume24h ?? 0) > 1_000_000 ? 10 : 0);
        return vb - va;
      })
      .slice(0, 20);
  }, [assets, stats, feed, starred, recentSearches, recentlyViewed, portfolioSymbols]);

  const activeLabel = FEED_OPTIONS.find((f) => f.id === feed)?.label ?? 'Trending';

  return (
    <div
      className="relative flex h-9 shrink-0 items-center gap-2 border-b px-3 [background:var(--term-panel)] [border-color:var(--term-line)]"
      aria-label="Live ticker ribbon"
    >
      {/* Left filter icon + Trending dropdown */}
      <div className="relative flex shrink-0 items-center gap-1.5" ref={menuRef}>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label="Filter ticker feed"
          className="flex h-6 w-6 items-center justify-center rounded-full border [border-color:var(--term-line)] [color:var(--term-fg-3)] hover:[background:var(--term-sunken)] hover:[color:var(--term-fg)]"
        >
          <SlidersHorizontal className="h-3 w-3" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-haspopup="menu"
          className="inline-flex h-6 items-center gap-1 rounded-full border px-2.5 text-[11.5px] font-semibold transition-colors [border-color:var(--term-line)] [background:var(--term-elevated)] [color:var(--term-fg)] hover:[border-color:var(--term-line-strong)]"
        >
          <span>{activeLabel}</span>
          <ChevronDown className="h-3 w-3 [color:var(--term-fg-3)]" aria-hidden="true" />
        </button>

        {open && (
          <div
            role="menu"
            aria-label="Ticker ribbon mode"
            className="absolute left-0 top-full z-50 mt-1.5 w-48 rounded-xl border border-[#DDD7C9] bg-[#F3EFE6] p-1 shadow-lg dark:border-[#2A2926] dark:bg-[#161513]"
          >
            {FEED_OPTIONS.map((opt) => {
              const active = feed === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setFeed(opt.id);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[12px] transition-colors ${
                    active
                      ? 'bg-[#F3EFE6] font-semibold text-[#181816] dark:bg-[#252421] dark:text-[#F2EFE9]'
                      : 'text-[#4B4943] hover:bg-[#EAE4D7] hover:text-[#181816] dark:text-[#9A968E] dark:hover:bg-[#252421] dark:hover:text-[#F2EFE9]'
                  }`}
                >
                  <span>{opt.label}</span>
                  {active && (
                    <Check
                      className="h-3.5 w-3.5 text-[#1B4D2E] dark:text-[#4ADE80]"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Subtle vertical divider */}
      <span className="h-4 w-px shrink-0 [background:var(--term-line)]" aria-hidden="true" />

      {/* Horizontal scrollable ticker items with smooth edge fade */}
      <div
        className="no-scrollbar flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto pr-4"
        style={{
          maskImage: 'linear-gradient(to right, black 0%, black calc(100% - 28px), transparent 100%)',
          WebkitMaskImage:
            'linear-gradient(to right, black 0%, black calc(100% - 28px), transparent 100%)',
        }}
      >
        {items.length === 0 ? (
          <span className="px-2 text-[11px] [color:var(--term-fg-3)]">
            No items in {activeLabel.toLowerCase()} yet
          </span>
        ) : (
          items.map((a) => {
            const st = stats[a.symbol];
            const pct = st?.change24h ?? 0;
            const up = pct >= 0;
            const isActive = a.symbol === activeSymbol;
            return (
              <button
                key={a.symbol}
                type="button"
                onClick={() => onSelect(a)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] transition-colors ${
                  isActive
                    ? 'border-[#1B4D2E] bg-[#1B4D2E]/10 font-semibold [color:var(--term-fg)] dark:border-[#4ADE80] dark:bg-[#4ADE80]/15'
                    : 'border-transparent hover:[border-color:var(--term-line)] hover:[background:var(--term-sunken)]'
                }`}
              >
                <CoinLogo
                  src={st?.logoUri ?? a.logoUri}
                  symbol={a.symbol}
                  category={a.category}
                  size={14}
                />
                <span className="font-semibold [color:var(--term-fg)]">{a.symbol}</span>
                <span
                  className="term-num text-[10.5px] font-medium"
                  style={{ color: up ? 'var(--term-up)' : 'var(--term-down)' }}
                >
                  {up ? '+' : ''}
                  {pct.toFixed(2)}%
                </span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
