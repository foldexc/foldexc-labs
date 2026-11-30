/**
 * DexScreener client.
 *
 * The Explore page's "Tokens" lens reads live DEX data through the
 * FOLDEXC gateway, which owns the upstream rate limit and the cache.
 * This module only deals with the normalised shapes the gateway
 * returns.
 */

/** Base URL for the FOLDEXC gateway. */
const GATEWAY = import.meta.env.DEV
  ? '/api'
  : (import.meta.env.VITE_GATEWAY_URL ?? '/api');

/** One DEX pool, normalised by the gateway. */
export interface DexPair {
  chainId: string;
  dexId: string;
  pairAddress: string;
  baseToken: { address: string; name: string; symbol: string };
  quoteToken: { address: string; name: string; symbol: string };
  priceUsd: number;
  priceNative: number;
  priceChange: { m5: number; h1: number; h6: number; h24: number };
  volume: { m5: number; h1: number; h6: number; h24: number };
  liquidity: { base: number; quote: number; usd: number };
  txns: {
    m5: { buys: number; sells: number };
    h1: { buys: number; sells: number };
    h6: { buys: number; sells: number };
    h24: { buys: number; sells: number };
  };
  marketCap: number;
  fdv: number;
  logoUrl?: string;
  websites: string[];
  socials: string[];
}

/** One token, aggregated across its pools. */
export interface DexToken {
  address: string;
  symbol: string;
  name: string;
  pair: DexPair;
  /** Net buy pressure over 5 minutes, in USDC. */
  netFlow5m: number;
  /** Net buy pressure as a percentage of the 5-minute volume. */
  netFlowPct5m: number;
  logoUrl?: string;
}

/** The gateway's answer for a board or a search. */
export interface DexResponse {
  source: string;
  chain?: string;
  tokens: DexToken[];
  updatedAt: number;
}

/**
 * Load the live token board for a chain.
 *
 * The gateway caches the answer for a minute, so switching tabs or
 * coming back to the page does not hit the upstream again.
 */
export async function fetchDexBoard(chain = 'solana'): Promise<DexToken[]> {
  const res = await fetch(`${GATEWAY}/dex/board?chain=${encodeURIComponent(chain)}`);
  if (!res.ok) throw new Error('Could not load the DEX board');
  const json = (await res.json()) as DexResponse;
  return json.tokens ?? [];
}

/** Load live quotes for a list of token mints. */
export async function fetchDexTokens(addresses: string[]): Promise<DexToken[]> {
  if (addresses.length === 0) return [];
  const params = new URLSearchParams({ addrs: addresses.slice(0, 30).join(',') });
  const res = await fetch(`${GATEWAY}/dex/tokens?${params.toString()}`);
  if (!res.ok) throw new Error('Could not load DEX quotes');
  const json = (await res.json()) as DexResponse;
  return json.tokens ?? [];
}

/** Search DexScreener for a token by ticker, name or mint. */
export async function searchDexTokens(query: string): Promise<DexToken[]> {
  const q = query.trim();
  if (!q) return [];
  const res = await fetch(`${GATEWAY}/dex/search?q=${encodeURIComponent(q)}`);
  if (!res.ok) throw new Error('Could not search DEX tokens');
  const json = (await res.json()) as DexResponse;
  return json.tokens ?? [];
}

/* ────────────────────────────────────────────────────────────────────
   Formatting
   ──────────────────────────────────────────────────────────────────── */

/** Compact USD notation: $1.23T, $45.6B, $789M. */
export function formatDexUsd(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1e9) return `$${(value / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `$${(value / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `$${(value / 1e3).toFixed(1)}K`;
  if (abs === 0) return '—';
  if (abs < 0.01) return `$${value.toPrecision(3)}`;
  return `$${value.toFixed(2)}`;
}

/** Signed compact USD notation, for net flow. */
export function formatDexFlow(value: number): string {
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  return `${sign}${formatDexUsd(Math.abs(value))}`;
}

/** Price with enough precision for small-cap tokens. */
export function formatDexPrice(value: number): string {
  const abs = Math.abs(value);
  if (abs === 0) return '—';
  if (abs >= 1000) return `$${value.toFixed(2)}`;
  if (abs >= 1) return `$${value.toFixed(4)}`;
  if (abs >= 0.01) return `$${value.toFixed(5)}`;
  return `$${value.toPrecision(4)}`;
}

/** Net flow as a percentage of the window's volume. */
export function formatFlowPct(value: number): string {
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  return `${sign}${Math.abs(value).toFixed(0)}%`;
}
