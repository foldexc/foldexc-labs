import { useState } from 'react';
import { Globe, Info, Search } from 'lucide-react';
import { AssetInfoModal } from '../AssetInfoModal';
import {
  ALL_ASSETS,
  type TerminalAsset,
} from '../../data/terminalAssets';
import {
  formatCompactUsd,
  formatPct,
  formatPrice,
  type ExecutionMode,
  type TokenStats,
} from '../../services/tradingTerminal';
import { CoinLogo, MintPill, Num, deltaTone } from './TerminalPrimitives';

/**
 * The terminal's asset header strip.
 *
 * One single row, exactly like `app.jtx.com`:
 *
 *   ★ SOL  So11…1112   $72.67   1h  24h  Vol  Cap  FDV  Liq
 *
 * There is no category tab bar here. The `All | Crypto | Stonks`
 * filter lives in exactly one place — the asset list on the left — so
 * the same control is never rendered twice on the same screen.
 *
 * In perps mode the strip switches to the perpetual's own numbers: the
 * Hyperliquid coin name, the mark price, the 24h change, the funding
 * rate and the open interest.
 */

export interface TerminalHeaderProps {
  asset: TerminalAsset;
  stats: TokenStats | null;
  /** The execution venue. */
  mode: ExecutionMode;
  /** The Hyperliquid coin name, when the pair has a perp listing. */
  perpCoin: string | null;
  /** The perpetual's mark price, when in perps mode. */
  markPrice: number;
  /** The perpetual's 24h change, when in perps mode. */
  change24h?: number;
  /** Whether the pair is starred in the asset list. */
  starred: boolean;
  /** Toggle the star. */
  onToggleStar: () => void;
}

export function TerminalHeader({
  asset,
  stats,
  mode,
  perpCoin,
  markPrice,
  change24h,
  starred,
  onToggleStar,
}: TerminalHeaderProps) {
  const [infoOpen, setInfoOpen] = useState(false);
  const isPerps = mode === 'perps';

  /**
   * The price shown in the header.
   *
   * In perps mode the mark price leads, because that is the price the
   * position is actually marked against.
   */
  const price = isPerps && markPrice > 0 ? markPrice : stats?.price ?? asset.fallbackPrice;
  const change1h = stats?.change1h ?? 0;
  const activeChange24h =
    isPerps && change24h !== undefined && change24h !== 0
      ? change24h
      : (stats?.change24h ?? change24h ?? 0);

  return (
    <div
      className="flex shrink-0 items-center gap-x-4 gap-y-2 overflow-x-auto border-b
        px-3 py-2 [background:var(--term-canvas)] [border-color:var(--term-line)]"
    >
      {/* ── Star ────────────────────────────────────────────────── */}
      <button
        type="button"
        onClick={onToggleStar}
        aria-pressed={starred}
        aria-label={starred ? `Remove ${asset.symbol} from watchlist` : `Add ${asset.symbol} to watchlist`}
        title={starred ? 'Remove from watchlist' : 'Add to watchlist'}
        className={`shrink-0 rounded p-1 transition-colors ${
          starred
            ? 'text-amber-500 hover:text-amber-600 dark:text-amber-400'
            : 'text-[var(--term-fg-3)] hover:text-[var(--term-fg-2)]'
        }`}
      >
        <StarIcon filled={starred} />
      </button>

      {/* ── Logo + ticker + mint/venue sub-row ──────────────────── */}
      <div className="flex shrink-0 items-center gap-2.5">
        <CoinLogo
          src={stats?.logoUri ?? asset.logoUri}
          symbol={asset.symbol}
          category={asset.category}
          size={32}
        />
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-[15px] font-bold leading-none tracking-tight [color:var(--term-fg)]">
              {asset.symbol}
            </span>
            {asset.category === 'stonk' && (
              <span
                className="shrink-0 rounded-full px-1.5 py-[2px] text-[8.5px] font-semibold uppercase
                  leading-none [background:var(--term-sunken)] [color:var(--term-fg-3)]"
                title="Tokenized equity"
              >
                Eq
              </span>
            )}
            {asset.category === 'prediction' && (
              <span
                className="shrink-0 rounded-full bg-[#1B4D2E]/15 px-1.5 py-[2px] text-[8.5px] font-semibold uppercase
                  leading-none text-[#1B4D2E] dark:bg-[#4ADE80]/20 dark:text-[#4ADE80]"
                title="Solana On-Chain Prediction Market"
              >
                Pred
              </span>
            )}
          </div>
          <div className="mt-1 flex items-center gap-1.5">
            {isPerps && perpCoin ? (
              <span
                className="inline-flex shrink-0 items-center rounded-full border px-2 py-[2px]
                  text-[10px] leading-none [border-color:var(--term-line)]
                  [color:var(--term-fg-2)]"
                title="Hyperliquid coin ID"
              >
                <span className="term-num">{perpCoin}</span>
              </span>
            ) : (
              <MintPill mint={asset.mint} className="!rounded-full" />
            )}
            <a
              href={
                asset.mint && !asset.mint.startsWith('hl:')
                  ? `https://solscan.io/token/${asset.mint}`
                  : `https://app.hyperliquid.xyz/trade/${encodeURIComponent(perpCoin ?? asset.symbol)}`
              }
              target="_blank"
              rel="noopener noreferrer"
              title="View on Explorer"
              aria-label="View on Explorer"
              className="rounded-full p-0.5 [color:var(--term-fg-3)] hover:[color:var(--term-fg)]"
            >
              <Search className="h-3 w-3" aria-hidden="true" />
            </a>
            <button
              type="button"
              onClick={() => setInfoOpen(true)}
              title={`Asset details & on-chain breakdown for ${asset.symbol}`}
              aria-label={`Open ${asset.symbol} asset info`}
              className="rounded-full p-0.5 transition-colors [color:var(--term-fg-3)] hover:[background:var(--term-sunken)] hover:[color:var(--term-fg)]"
            >
              <Info className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <a
              href={`https://x.com/search?q=${encodeURIComponent(`$${asset.symbol}`)}`}
              target="_blank"
              rel="noopener noreferrer"
              title={`Search $${asset.symbol} on X`}
              aria-label={`Search ${asset.symbol} on X`}
              className="rounded-full px-0.5 font-mono text-[10px] font-bold [color:var(--term-fg-3)] hover:[color:var(--term-fg)]"
            >
              𝕏
            </a>
            <a
              href={`https://dexscreener.com/solana/${encodeURIComponent(asset.mint)}`}
              target="_blank"
              rel="noopener noreferrer"
              title="Open market page"
              aria-label="Open market page"
              className="rounded-full p-0.5 [color:var(--term-fg-3)] hover:[color:var(--term-fg)]"
            >
              <Globe className="h-3 w-3" aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>

      {/* ── Live price ──────────────────────────────────────────── */}
      <div className="flex shrink-0 items-baseline gap-2">
        <Num className="text-[20px] font-bold leading-none tracking-tight [color:var(--term-fg)]">
          ${formatPrice(price)}
        </Num>
      </div>

      {/* ── The stat strip ──────────────────────────────────────── */}
      <Stat label="1h Change">
        <Num style={{ color: deltaTone(change1h) }}>{formatPct(change1h)}</Num>
      </Stat>
      <Stat label="24h Change">
        <Num style={{ color: deltaTone(activeChange24h) }}>
          {formatPct(activeChange24h)}
        </Num>
      </Stat>
      {(stats?.volume24h ?? 0) > 0 && (
        <Stat label="24h Volume">
          <Num>{formatCompactUsd(stats?.volume24h ?? 0)}</Num>
        </Stat>
      )}
      {stats?.fundingRate1h !== undefined && asset.category !== 'prediction' && (
        <Stat label="Funding (1h)">
          <Num style={{ color: deltaTone(stats.fundingRate1h) }}>
            {stats.fundingRate1h >= 0 ? '+' : ''}
            {stats.fundingRate1h.toFixed(4)}%
          </Num>
        </Stat>
      )}
      {(stats?.openInterestUsd ?? stats?.openInterest ?? 0) > 0 && (
        <Stat label="Open Interest">
          <Num>{formatCompactUsd(stats?.openInterestUsd ?? stats?.openInterest ?? 0)}</Num>
        </Stat>
      )}
      {asset.category === 'prediction' && stats?.predictionMeta && (
        <>
          <Stat label="Implied YES / NO">
            <Num>
              <span style={{ color: 'var(--term-up)' }}>
                {Math.round(stats.predictionMeta.yesPrice * 100)}¢
              </span>
              {' / '}
              <span style={{ color: 'var(--term-down)' }}>
                {Math.round(stats.predictionMeta.noPrice * 100)}¢
              </span>
            </Num>
          </Stat>
          <Stat label="Resolves">
            <Num>{stats.predictionMeta.resolutionDate}</Num>
          </Stat>
        </>
      )}
      {!isPerps && asset.category !== 'prediction' && (stats?.marketCap ?? 0) > 0 && (
        <Stat label="Market Cap">
          <Num>{formatCompactUsd(stats?.marketCap ?? 0)}</Num>
        </Stat>
      )}
      {!isPerps && asset.category !== 'prediction' && (stats?.fdv ?? 0) > 0 && (
        <Stat label="FDV">
          <Num>{formatCompactUsd(stats?.fdv ?? 0)}</Num>
        </Stat>
      )}
      {!isPerps && (stats?.liquidity ?? 0) > 0 && (
        <Stat label="Liquidity">
          <Num>{formatCompactUsd(stats?.liquidity ?? 0)}</Num>
        </Stat>
      )}
      {isPerps && (
        <Stat label="Max Leverage">
          <Num>{asset.maxLeverage ?? 20}x</Num>
        </Stat>
      )}

      {/* ── Venue badge ────────────────────────────────────────── */}
      {isPerps && (
        <span
          className="ml-auto shrink-0 rounded-full px-2.5 py-[3px] text-[10px] font-semibold uppercase
            leading-none [background:var(--term-accent-soft)] [color:var(--term-accent)]"
          title="FOLDEXC Perpetual Market"
        >
          Perp · FOLDEXC
        </span>
      )}

      {infoOpen && (
        <AssetInfoModal
          assetId={asset.symbol}
          symbol={asset.symbol}
          name={asset.underlying ?? asset.name}
          mint={asset.mint}
          logoUri={stats?.logoUri ?? asset.logoUri}
          category={asset.category}
          onClose={() => setInfoOpen(false)}
        />
      )}
    </div>
  );
}

/**
 * One labelled stat in the header strip.
 *
 * The label sits inline before the value, so the whole strip reads as
 * a single row: `24h Change +2.92%` rather than a label stacked over a
 * number.
 */
function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 shrink-0 items-baseline gap-1.5">
      <span className="term-label truncate">{label}</span>
      <span className="text-[12px] leading-none">{children}</span>
    </div>
  );
}

/** A star that fills when the pair is watched. */
function StarIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-[15px] w-[15px]"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 3.5l2.6 5.27 5.82.85-4.21 4.1.99 5.79L12 16.77l-5.2 2.73.99-5.79-4.21-4.1 5.82-.85z" />
    </svg>
  );
}

/** Re-exported so the asset list can share the same registry. */
export { ALL_ASSETS };
