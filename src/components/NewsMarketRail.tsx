import { useEffect, useMemo, useRef, useState } from 'react';
import { CoinLogo } from './CoinLogo';
import { MarketCapMatrix, useElementWidth, type TreemapItem } from './MarketCapMatrix';
import {
  formatUsdCompact,
  type MarketCoin,
  type MarketSnapshot,
} from '../services/eqnNews';

/**
 * The market rail beside the newswire.
 *
 * A 1:1 clone of eqn.news' own right rail, measured off the live page
 * over CDP:
 *
 *   - the top card is `市场24h · 市值矩阵` — a 15px semibold title with
 *     a 12px `行情页 →` link on the right
 *   - below the title, a stat line reads `总市值 $2.10T ▲1.09%` and
 *     `BTC 58.7%`, both in 12.5px muted grey
 *   - the heatmap is a 310×236 squarified treemap with 24 tiles, each
 *     carrying a logo and its 24h move
 *   - the footer carries the update clock and a live badge
 *
 * The bottom card is `涨跌榜` — the movers leaderboard, with a
 * `涨幅榜 | 跌幅榜` segmented toggle, a `# | 币种 | 价格 | 24h` table at
 * 12px headers and 13px rows, and a footer link back to the markets
 * page.
 */

/** The minimum 24h volume a coin needs to qualify as a mover. */
const MIN_MOVER_VOLUME = 1_000_000;

/** How many coins the mini treemap draws. */
const MINI_HEATMAP_SIZE = 24;

/** How many rows the movers table shows. */
const MOVER_ROWS = 6;

export function NewsMarketRail({  snapshot,
  coins,
  onOpenToken,
  onOpenMarkets,
}: {
  snapshot: MarketSnapshot | null;
  /** The coins to rank — normally the native crypto list. */
  coins: MarketCoin[];
  /** Opens the token detail modal. */
  onOpenToken: (symbol: string) => void;
  /** Switches to the Markets workspace. */
  onOpenMarkets: () => void;
}) {
  const [moversTab, setMoversTab] = useState<'gainers' | 'losers'>('gainers');
  const [now, setNow] = useState(() => Date.now());
  const prevPricesRef = useRef<Record<string, number>>({});
  const [priceTicks, setPriceTicks] = useState<Record<string, 'up' | 'down'>>({});

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const nextTicks: Record<string, 'up' | 'down'> = {};
    for (const c of coins) {
      const prev = prevPricesRef.current[c.symbol];
      if (prev !== undefined && c.price > 0 && c.price !== prev) {
        nextTicks[c.symbol] = c.price > prev ? 'up' : 'down';
      }
      if (c.price > 0) prevPricesRef.current[c.symbol] = c.price;
    }
    if (Object.keys(nextTicks).length === 0) return;
    setPriceTicks(nextTicks);
    const t = window.setTimeout(() => setPriceTicks({}), 450);
    return () => window.clearTimeout(t);
  }, [coins]);

  /* ── The mini heatmap ─────────────────────────────────────── */

  const [matrixRef, matrixWidth] = useElementWidth<HTMLDivElement>();

  const treemapItems = useMemo<TreemapItem[]>(
    () =>
      coins.slice(0, MINI_HEATMAP_SIZE).map((c) => ({
        id: c.id,
        value: Math.max(1, c.marketCap),
        change: c.change24h,
        symbol: c.symbol,
        name: c.name,
        price: c.price,
        icon: c.icon,
        marketCap: c.marketCap,
      })),
    [coins],
  );

  /* ── The movers ───────────────────────────────────────────── */

  const movers = useMemo(() => {
    const eligible = coins.filter(
      (c) => c.price > 0 && c.volume24h >= MIN_MOVER_VOLUME && c.change24h !== 0,
    );
    const sorted = eligible.slice().sort((a, b) => b.change24h - a.change24h);
    return {
      gainers: sorted.filter((c) => c.change24h > 0).slice(0, MOVER_ROWS),
      losers: sorted
        .filter((c) => c.change24h < 0)
        .slice(-MOVER_ROWS)
        .reverse(),
    };
  }, [coins]);

  const rows = moversTab === 'gainers' ? movers.gainers : movers.losers;

  /* ── The header stats ─────────────────────────────────────── */

  const g = snapshot?.global;
  const capChange = g?.marketCapChange24h ?? 0;
  const capUp = capChange >= 0;

  return (
    <div className="flex flex-col gap-4">
      {/* ── Card 1 · the market heatmap ───────────────────────── */}
      <section className="news-rail-card" aria-label="Market">
        <header className="space-y-1">
          <div className="flex items-center justify-between gap-2 whitespace-nowrap">
            <div className="flex min-w-0 items-baseline gap-1.5">
              <h2 className="shrink-0 text-[14px] font-bold leading-none tracking-[-0.01em] text-[var(--text-primary)]">
                Market
              </h2>
              <span className="truncate text-[11px] text-[var(--text-tertiary)]">
                24h · Market-cap heatmap
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenMarkets}
              className="shrink-0 text-[12px] font-medium text-[var(--text-tertiary)] transition-colors hover:text-[var(--text-primary)] hover:underline"
            >
              Markets →
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 whitespace-nowrap text-[11.5px] text-[var(--text-tertiary)]">
            <span className="flex items-baseline gap-1 tabular-nums">
              <span>Market cap</span>
              <strong className="font-mono font-semibold text-[var(--text-primary)]">
                {formatUsdCompact(g?.totalMarketCap ?? 0)}
              </strong>
              <span className={capUp ? 'font-mono text-[var(--up)]' : 'font-mono text-[var(--down)]'}>
                {capUp ? '▲' : '▼'}
                {Math.abs(capChange).toFixed(2)}%
              </span>
            </span>
            <span className="flex shrink-0 items-baseline gap-1 tabular-nums">
              <span>BTC</span>
              <strong className="font-mono font-semibold text-[var(--text-primary)]">
                {(g?.btcDominance ?? 0).toFixed(1)}%
              </strong>
            </span>
          </div>
        </header>

        <div ref={matrixRef} className="mt-2.5 min-w-0 w-full overflow-hidden">
          <MarketCapMatrix
            items={treemapItems}
            width={
              typeof window !== 'undefined' && window.innerWidth >= 1280
                ? matrixWidth > 0 && matrixWidth <= 290
                  ? matrixWidth
                  : 255
                : matrixWidth > 0
                  ? matrixWidth
                  : 255
            }
            height={210}
            tint="even"
            onOpen={onOpenToken}
          />
        </div>

        <footer className="mt-2.5 flex items-center justify-between text-[11.5px] text-[var(--text-secondary)]">
          <span className="font-mono tabular-nums">
            updated {new Date(now).toLocaleTimeString('en-GB', { hour12: false })}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--text-primary)] shadow-[1px_1px_0px_var(--border-strong)]">
            <span className="live-dot" aria-hidden="true" />
            Live
          </span>
        </footer>
      </section>

      {/* ── Card 2 · the top movers ──────────────────────────── */}
      <section className="news-rail-card" aria-label="Top movers">
        <header className="flex items-center gap-2">
          <h2 className="text-[15px] font-semibold leading-[1.3] tracking-[-0.01em] text-[var(--text-primary)]">
            Top movers
          </h2>

          {/* The segmented toggle eqn puts next to the title. */}
          <div
            className="ml-auto flex items-center gap-0.5 rounded-md p-0.5"
            style={{ background: 'var(--surface-sunken)' }}
            role="tablist"
            aria-label="Mover direction"
          >
            {(['gainers', 'losers'] as const).map((tab) => {
              const active = moversTab === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setMoversTab(tab)}
                  className="rounded-[5px] px-[9px] py-[3px] text-[12.5px] leading-5 transition-colors"
                  style={{
                    background: active ? 'var(--surface-card)' : 'transparent',
                    color: active ? 'var(--text-primary)' : 'var(--text-tertiary)',
                    fontWeight: active ? 600 : 500,
                    boxShadow: active ? 'var(--sh-1)' : 'none',
                  }}
                >
                  {tab === 'gainers' ? 'Gainers' : 'Losers'}
                </button>
              );
            })}
          </div>
        </header>

        {rows.length === 0 ? (
          <p className="py-6 text-center text-[12px] text-[var(--text-quaternary)]">
            No qualifying movers yet.
          </p>
        ) : (
          <table className="mt-2 w-full border-collapse text-left">
            <colgroup>
              <col style={{ width: 18 }} />
              <col />
              <col style={{ width: 76 }} />
              <col style={{ width: 82 }} />
            </colgroup>
            <thead>
              <tr className="border-b border-[var(--border-subtle)]">
                <th className="os-th pb-1.5">#</th>
                <th className="os-th pb-1.5">Coin</th>
                <th className="os-th pb-1.5 pr-2.5 text-right">Price</th>
                <th className="os-th pb-1.5 pl-1 text-right">24h</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((coin, i) => {
                const up = coin.change24h >= 0;
                const tick = priceTicks[coin.symbol];
                return (
                  <tr
                    key={coin.symbol}
                    onClick={() => onOpenToken(coin.symbol)}
                    className={`cursor-pointer border-t border-[var(--border-subtle)] transition-colors duration-300 hover:bg-[var(--bg-subtle)] ${
                      tick === 'up'
                        ? 'bg-emerald-500/10'
                        : tick === 'down'
                          ? 'bg-rose-500/10'
                          : ''
                    }`}
                  >
                    <td className="py-[5.5px] font-mono text-[12px] tabular-nums text-[var(--text-secondary)]">
                      {i + 1}
                    </td>
                    <td className="py-[5.5px]">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <CoinLogo hash={coin.icon} symbol={coin.symbol} size={16} />
                        <span className="truncate font-mono text-[12.5px] font-semibold text-[var(--text-primary)]">
                          {coin.symbol}
                        </span>
                        {coin.onBinance && (
                          <svg
                            viewBox="0 0 16 16"
                            width={11}
                            height={11}
                            className="shrink-0"
                            aria-label="Listed on Binance"
                          >
                            <path
                              fill="#F0B90B"
                              d="M8 1.5 10.6 4.1 6.1 8.6 3.5 6 8 1.5Zm4.5 4.5L14.5 8l-2 2-2-2 2-2Zm-9 0 2 2-2 2-2-2 2-2Zm4.5 8.5L5.4 11.9l4.5-4.5 2.6 2.6L8 14.5Zm0-4.7L6.2 8 8 6.2 9.8 8 8 9.8Z"
                            />
                          </svg>
                        )}
                      </span>
                    </td>
                    <td
                      className="py-[5.5px] pr-2.5 text-right font-mono text-[12.5px] font-semibold tabular-nums transition-colors duration-300"
                      style={{
                        color:
                          tick === 'up'
                            ? '#16A34A'
                            : tick === 'down'
                              ? '#DC2626'
                              : 'var(--text-primary)',
                      }}
                    >
                      {moverPrice(coin.price)}
                    </td>
                    <td
                      className={`py-[5.5px] pl-1 min-w-[78px] text-right font-mono text-[12.5px] font-semibold tabular-nums ${
                        up ? 'text-[var(--up)]' : 'text-[var(--down)]'
                      }`}
                    >
                      {up ? '+' : '−'}
                      {Math.abs(coin.change24h).toFixed(2)}%
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}

        <button
          type="button"
          onClick={onOpenMarkets}
          className="mt-2.5 w-full border-t border-[var(--surface-line)] pt-2.5 text-left text-[12px] text-[var(--text-quaternary)] transition-colors hover:text-[var(--text-primary)]"
        >
          Top 500 · 24h · volume ≥ $1M · Top movers →
        </button>
      </section>
    </div>
  );
}

/**
 * A price in the form the movers table uses.
 *
 * eqn quotes movers with four significant digits and no currency
 * symbol, so the column stays narrow.
 */
function moverPrice(value: number): string {
  if (!Number.isFinite(value) || value === 0) return '—';
  const abs = Math.abs(value);
  if (abs >= 1000) return value.toLocaleString('en-US', { maximumFractionDigits: 0 });
  if (abs >= 1) return value.toFixed(2);
  if (abs >= 0.01) return value.toFixed(4);
  return value.toPrecision(3);
}
