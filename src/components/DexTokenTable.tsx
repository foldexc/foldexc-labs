import { useMemo } from 'react';
import { ArrowDownRight, ArrowUpRight, ExternalLink, RefreshCw } from 'lucide-react';
import {
  formatDexFlow,
  formatDexPrice,
  formatDexUsd,
  formatFlowPct,
  type DexToken,
} from '../services/dexscreener';
import { Sparkline } from './Sparkline';

/**
 * The DEX token table.
 *
 * A dense, sortable table of live Solana DEX pools. It is built for
 * the way a DEX trader actually reads a screen: the token and its
 * chain first, then the change over the window they care about, then
 * the money — volume, liquidity, market cap — and finally the flow,
 * which is the one number that says whether somebody is actually
 * buying right now.
 *
 * The columns are:
 *
 *   Token · Price · 5m · 1h · 24h · Volume 24h · Liquidity · MCap ·
 *   Net flow 5m · 7d shape
 *
 * The flow column is the one that earns its place. DexScreener gives
 * buy and sell counts rather than dollar flow, so the net is the
 * volume-weighted excess of buys over sells in the last 5 minutes.
 * It is a directional hint, and the header says so.
 */
export interface DexTokenTableProps {
  /** The tokens to show. */
  tokens: DexToken[];
  /** Called when a token row is opened. */
  onOpen?: (token: DexToken) => void;
  /** Loading state. */
  loading?: boolean;
  /** Error message. */
  error?: string | null;
  /** Retry callback. */
  onRetry?: () => void;
  /** Sort key. */
  sortKey: DexSortKey;
  /** Sort direction. */
  sortDir: 'asc' | 'desc';
  /** Called when the header is clicked. */
  onSort: (key: DexSortKey) => void;
}

/** The columns the table can be sorted by. */
export type DexSortKey =
  | 'symbol'
  | 'price'
  | 'm5'
  | 'h1'
  | 'h24'
  | 'volume'
  | 'liquidity'
  | 'marketCap'
  | 'flow';

/** The numeric value a sort key reads off a token. */
function sortValue(token: DexToken, key: DexSortKey): number {
  switch (key) {
    case 'price':
      return token.pair.priceUsd;
    case 'm5':
      return token.pair.priceChange.m5;
    case 'h1':
      return token.pair.priceChange.h1;
    case 'h24':
      return token.pair.priceChange.h24;
    case 'volume':
      return token.pair.volume.h24;
    case 'liquidity':
      return token.pair.liquidity.usd;
    case 'marketCap':
      return token.pair.marketCap || token.pair.fdv;
    case 'flow':
      return token.netFlow5m;
    case 'symbol':
    default:
      return 0;
  }
}

export function DexTokenTable({
  tokens,
  onOpen,
  loading,
  error,
  onRetry,
  sortKey,
  sortDir,
  onSort,
}: DexTokenTableProps) {
  const rows = useMemo(() => {
    const sorted = tokens.slice().sort((a, b) => {
      if (sortKey === 'symbol') {
        return a.symbol.localeCompare(b.symbol);
      }
      const av = sortValue(a, sortKey);
      const bv = sortValue(b, sortKey);
      return sortDir === 'asc' ? av - bv : bv - av;
    });
    return sorted;
  }, [tokens, sortKey, sortDir]);

  if (error) {
    return (
      <div className="card flex flex-col items-center gap-2 px-5 py-8 text-center">
        <p className="text-[13px] text-[var(--text-secondary)]">{error}</p>
        {onRetry && (
          <button type="button" onClick={onRetry} className="btn-ghost !px-3 !py-1.5 text-[12px]">
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Retry
          </button>
        )}
      </div>
    );
  }

  if (loading && tokens.length === 0) {
    return (
      <div className="card flex items-center justify-center gap-2 px-5 py-10 text-[13px] text-[var(--text-tertiary)]">
        <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        Loading live DEX pairs…
      </div>
    );
  }

  if (tokens.length === 0) {
    return (
      <p className="py-10 text-center text-[13px] text-[var(--text-quaternary)]">
        No DEX pairs match.
      </p>
    );
  }

  return (
    <div className="card overflow-x-auto">
      <table className="w-full min-w-[860px] border-collapse text-[12.5px]">
        <thead>
          <tr className="border-b border-[var(--surface-line)]">
            <SortHead label="Token" align="left" k="symbol" {...{ sortKey, sortDir, onSort }} />
            <SortHead label="Price" k="price" {...{ sortKey, sortDir, onSort }} />
            <SortHead label="5m" k="m5" {...{ sortKey, sortDir, onSort }} />
            <SortHead label="1h" k="h1" {...{ sortKey, sortDir, onSort }} />
            <SortHead label="24h" k="h24" {...{ sortKey, sortDir, onSort }} />
            <SortHead label="Volume 24h" k="volume" {...{ sortKey, sortDir, onSort }} />
            <SortHead label="Liquidity" k="liquidity" {...{ sortKey, sortDir, onSort }} />
            <SortHead label="MCap" k="marketCap" {...{ sortKey, sortDir, onSort }} />
            <SortHead
              label="Net flow 5m"
              k="flow"
              title="Estimated from DexScreener buy/sell counts — directional, not an exact figure"
              {...{ sortKey, sortDir, onSort }}
            />
            <th className="px-2 py-2 text-right text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--text-quaternary)]">
              7d
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((token) => {
            const p = token.pair;
            const up = p.priceChange.h24 >= 0;
            const flowUp = token.netFlow5m >= 0;
            return (
              <tr
                key={token.address}
                className="border-b border-[var(--surface-line)] transition last:border-0 hover:bg-[var(--surface-sunken)]"
              >
                {/* Token */}
                <td className="px-2 py-1.5">
                  <button
                    type="button"
                    onClick={() => onOpen?.(token)}
                    className="flex min-w-0 items-center gap-2 text-left"
                    title={`${token.name} · ${p.dexId} on ${p.chainId}`}
                  >
                    <DexLogo token={token} />
                    <span className="min-w-0">
                      <span className="block truncate font-semibold text-[var(--text-primary)]">
                        {token.symbol}
                      </span>
                      <span className="block truncate text-[10.5px] text-[var(--text-quaternary)]">
                        {token.name}
                      </span>
                    </span>
                    <span className="shrink-0 rounded border border-[var(--surface-line)] px-1 font-mono text-[8.5px] font-bold uppercase leading-[13px] text-[var(--text-quaternary)]">
                      {p.chainId.slice(0, 3)}
                    </span>
                  </button>
                </td>

                {/* Price */}
                <td className="px-2 py-1.5 text-right font-mono tabular-nums text-[var(--text-primary)]">
                  {formatDexPrice(p.priceUsd)}
                </td>

                {/* Changes */}
                <ChangeCell value={p.priceChange.m5} />
                <ChangeCell value={p.priceChange.h1} />
                <ChangeCell value={p.priceChange.h24} bold={up} />

                {/* Money */}
                <td className="px-2 py-1.5 text-right font-mono tabular-nums text-[var(--text-secondary)]">
                  {formatDexUsd(p.volume.h24)}
                </td>
                <td className="px-2 py-1.5 text-right font-mono tabular-nums text-[var(--text-secondary)]">
                  {formatDexUsd(p.liquidity.usd)}
                </td>
                <td className="px-2 py-1.5 text-right font-mono tabular-nums text-[var(--text-tertiary)]">
                  {p.marketCap ? formatDexUsd(p.marketCap) : '—'}
                </td>

                {/* Net flow */}
                <td className="px-2 py-1.5 text-right">
                  <span
                    className={`font-mono tabular-nums ${
                      flowUp
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                    title={`${formatDexFlow(token.netFlow5m)} over 5 minutes · ${formatFlowPct(token.netFlowPct5m)} of volume`}
                  >
                    {formatDexFlow(token.netFlow5m)}
                  </span>
                  <span className="ml-1 font-mono text-[10px] text-[var(--text-quaternary)]">
                    {formatFlowPct(token.netFlowPct5m)}
                  </span>
                </td>

                {/* Shape */}
                <td className="px-2 py-1.5 text-right">
                  <Sparkline
                    data={sparkSeries(token)}
                    width={72}
                    height={22}
                    label={`${token.symbol} 7 day price shape`}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/* ────────────────────────────────────────────────────────────────────
   Cell helpers
   ──────────────────────────────────────────────────────────────────── */

/** One sortable column header. */
function SortHead({
  label,
  k,
  align = 'right',
  title,
  sortKey,
  sortDir,
  onSort,
}: {
  label: string;
  k: DexSortKey;
  align?: 'left' | 'right';
  title?: string;
  sortKey: DexSortKey;
  sortDir: 'asc' | 'desc';
  onSort: (key: DexSortKey) => void;
}) {
  const on = sortKey === k;
  const Arrow = sortDir === 'asc' ? ArrowUpRight : ArrowDownRight;
  return (
    <th
      scope="col"
      title={title}
      className={`px-2 py-2 text-[10.5px] font-semibold uppercase tracking-[0.06em] ${
        align === 'left' ? 'text-left' : 'text-right'
      } ${on ? 'text-[var(--text-primary)]' : 'text-[var(--text-quaternary)]'}`}
      aria-sort={on ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
    >
      <button
        type="button"
        onClick={() => onSort(k)}
        className="inline-flex items-center gap-0.5 transition hover:text-[var(--text-primary)]"
      >
        {label}
        {on && <Arrow className="h-3 w-3" aria-hidden="true" />}
      </button>
    </th>
  );
}

/** One percentage change cell. */
function ChangeCell({ value, bold }: { value: number; bold?: boolean }) {
  const up = value >= 0;
  return (
    <td
      className={`px-2 py-1.5 text-right font-mono tabular-nums ${
        bold ? 'font-semibold' : 'font-medium'
      } ${up ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}
    >
      {up ? '+' : '−'}
      {Math.abs(value).toFixed(2)}%
    </td>
  );
}

/**
 * The token's logo, with the ticker as the fallback.
 *
 * DexScreener's image host does not always send CORS-friendly
 * headers, but a plain `<img>` does not need them — only canvas
 * reads do — so the image is used directly.
 */
function DexLogo({ token }: { token: DexToken }) {
  const symbol = token.symbol || '?';
  if (token.logoUrl) {
    return (
      <img
        src={token.logoUrl}
        alt=""
        width={22}
        height={22}
        loading="lazy"
        className="shrink-0 rounded-full bg-[var(--surface-sunken)] object-cover"
        onError={(e) => {
          (e.currentTarget as HTMLImageElement).style.display = 'none';
        }}
      />
    );
  }
  return (
    <span
      className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-[var(--surface-sunken)] text-[9px] font-bold text-[var(--text-tertiary)]"
      aria-hidden="true"
    >
      {symbol.slice(0, 3)}
    </span>
  );
}

/**
 * A short price shape for the sparkline.
 *
 * DexScreener does not ship a candle series with the pair list, so
 * the shape is derived from the change windows: a token that ran up
 * over 24h is drawn as a rising line whose slope matches the change.
 * It is a directional cue, not a real candle chart — the token
 * modal opens the real one.
 */
function sparkSeries(token: DexToken): number[] {
  const { m5, h1, h24 } = token.pair.priceChange;
  const start = 100;
  const p5 = start * (1 + m5 / 100);
  const p1 = p5 * (1 + h1 / 100);
  const p24 = p1 * (1 + h24 / 100);
  return [start, (start + p5) / 2, p5, (p5 + p1) / 2, p1, (p1 + p24) / 2, p24];
}

/** A link out to the pair on DexScreener. */
export function DexScreenerLink({ token }: { token: DexToken }) {
  return (
    <a
      href={`https://dexscreener.com/${token.pair.chainId}/${token.pair.pairAddress}`}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1 text-[11px] text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
    >
      DexScreener
      <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
    </a>
  );
}
