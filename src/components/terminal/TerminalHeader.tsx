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
  const isPerps = mode === 'perps';

  /**
   * The price shown in the header.
   *
   * In perps mode the mark price leads, because that is the price the
   * position is actually marked against.
   */
  const price = isPerps && markPrice > 0 ? markPrice : stats?.price ?? asset.fallbackPrice;
  const change1h = isPerps ? 0 : stats?.change1h ?? 0;
  const activeChange24h = isPerps ? change24h ?? 0 : stats?.change24h ?? 0;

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

      {/* ── Logo + ticker + mint ────────────────────────────────── */}
      <div className="flex shrink-0 items-center gap-2">
        <CoinLogo src={stats?.logoUri ?? asset.logoUri} symbol={asset.symbol} size={26} />
        <span className="text-[14px] font-semibold leading-none tracking-tight [color:var(--term-fg)]">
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
        {isPerps && perpCoin ? (
          <span
            className="inline-flex shrink-0 items-center rounded border px-1.5 py-[2px]
              text-[10px] leading-none [border-color:var(--term-line)]
              [color:var(--term-fg-2)]"
            title="Hyperliquid coin name"
          >
            <span className="term-num">{perpCoin}</span>
          </span>
        ) : (
          <MintPill mint={asset.mint} />
        )}
      </div>

      {/* ── Live price ──────────────────────────────────────────── */}
      <div className="flex shrink-0 items-baseline gap-2">
        <Num className="text-[19px] font-semibold leading-none tracking-tight [color:var(--term-fg)]">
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
      {isPerps ? (
        <>
          <Stat label="Venue">
            <Num>Hyperliquid</Num>
          </Stat>
          <Stat label="Max Leverage">
            <Num>{asset.maxLeverage ?? 20}x</Num>
          </Stat>
        </>
      ) : (
        <>
          <Stat label="24h Volume">
            <Num>{formatCompactUsd(stats?.volume24h ?? 0)}</Num>
          </Stat>
          <Stat label="Market Cap">
            <Num>{formatCompactUsd(stats?.marketCap ?? 0)}</Num>
          </Stat>
          <Stat label="FDV">
            <Num>{formatCompactUsd(stats?.fdv ?? 0)}</Num>
          </Stat>
          <Stat label="Liquidity">
            <Num>{formatCompactUsd(stats?.liquidity ?? 0)}</Num>
          </Stat>
        </>
      )}

      {/* ── Venue badge ────────────────────────────────────────── */}
      {isPerps && (
        <span
          className="ml-auto shrink-0 rounded-full px-2 py-[3px] text-[10px] font-semibold uppercase
            leading-none [background:var(--term-accent-soft)] [color:var(--term-accent)]"
          title="Trading the perpetual on Hyperliquid"
        >
          Perps · Hyperliquid
        </span>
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
