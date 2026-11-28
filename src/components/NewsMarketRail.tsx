import { useMemo, useState } from 'react';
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
        <header className="flex items-center gap-2">
          <h2 className="text-[15px] font-semibold leading-[1.3] tracking-[-0.01em] text-[var(--text-primary)]">
            Market · 24h · Market-cap heatmap
          </h2>
          <button
            type="button"
            onClick={onOpenMarkets}
            className="ml-auto shrink-0 text-[12px] font-medium text-[var(--text-tertiary)] transition-colors hover:text-[var(--text-primary)] hover:underline"
          >
            Markets →
          </button>
        </header>

        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-[var(--text-tertiary)]">
          <span className="tabular-nums">
            Market cap {formatUsdCompact(g?.totalMarketCap ?? 0)}{' '}
            <span className={capUp ? 'text-[var(--up)]' : 'text-[var(--down)]'}>
              {capUp ? '▲' : '▼'}
              {Math.abs(capChange).toFixed(2)}%
            </span>
          </span>
          <span className="tabular-nums">BTC Dominance {(g?.btcDominance ?? 0).toFixed(1)}%</span>
        </div>

        <div ref={matrixRef} className="mt-2.5">
          {matrixWidth > 0 && (
            <MarketCapMatrix
              items={treemapItems}
              width={matrixWidth}
              height={210}
              tint="even"
              onOpen={onOpenToken}
            />
          )}
        </div>

        <footer className="mt-2 flex items-center justify-between text-[12px] text-[var(--text-quaternary)]">
          <span className="tabular-nums">
            Updated {new Date(snapshot?.updatedAt ?? Date.now()).toLocaleTimeString('en-GB')}
          </span>
          <span className="flex items-center gap-1.5">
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
              <col style={{ width: 74 }} />
              <col style={{ width: 66 }} />
            </colgroup>
            <thead>
              <tr>
                <th className="pb-1 text-[12px] font-medium text-[var(--text-tertiary)]">#</th>
                <th className="pb-1 text-[12px] font-medium text-[var(--text-tertiary)]">Coin</th>
                <th className="pb-1 text-right text-[12px] font-medium text-[var(--text-tertiary)]">
                  Price
                </th>
                <th className="pb-1 text-right text-[12px] font-medium text-[var(--text-tertiary)]">
                  24h
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((coin, i) => {
                const up = coin.change24h >= 0;
                return (
                  <tr
                    key={coin.symbol}
                    onClick={() => onOpenToken(coin.symbol)}
                    className="cursor-pointer border-t border-[var(--surface-line)] transition-colors hover:bg-[var(--surface-sunken)]"
                  >
                    <td className="py-[5px] font-mono text-[13px] tabular-nums text-[var(--text-tertiary)]">
                      {i + 1}
                    </td>
                    <td className="py-[5px]">
                      <span className="flex items-center gap-1.5">
                        <CoinLogo hash={coin.icon} symbol={coin.symbol} size={16} />
                        <span className="font-sans text-[13px] font-medium text-[var(--text-primary)]">
                          {coin.symbol}
                        </span>
                      </span>
                    </td>
                    <td className="py-[5px] text-right font-mono text-[13px] tabular-nums text-[var(--text-primary)]">
                      {moverPrice(coin.price)}
                    </td>
                    <td
                      className={`py-[5px] text-right font-mono text-[13px] tabular-nums ${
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
