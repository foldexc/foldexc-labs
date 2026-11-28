/**
 * Jupiter token, price and audit client.
 *
 * Jupiter is the terminal's **spot** execution venue. Three public APIs
 * are used:
 *
 *  - `tokens/v2/search` — token metadata: price, 24h change, volume,
 *    market cap, FDV, liquidity, the organic score and the audit flags
 *    (`mintAuthorityDisabled`, `freezeAuthorityDisabled`,
 *    `topHoldersPercentage`).
 *  - `price/v3` — a batched price feed. One request covers every mint
 *    in the registry, which is far cheaper than one search per token.
 *  - `swap/v1/quote` — the swap quote the execution ticket shows.
 *
 * The search endpoint is rate-limited aggressively, so the registry's
 * prices come from the batched `price/v3` feed and the search endpoint
 * is only used to resolve metadata for the *active* pair.
 */

import { JUPITER_API_BASE } from './config';

/** The shape of the batched price feed. */
export interface JupiterPrice {
  usdPrice: number;
  /** 24h change, in percent. */
  priceChange24h: number;
  liquidity: number;
  decimals: number;
  blockId?: number;
}

/** The audit flags Jupiter publishes for a token. */
export interface JupiterAudit {
  /** The token's organic activity score, 0–100. */
  organicScore: number;
  /** `low` | `medium` | `high`. */
  organicScoreLabel: string;
  /** Whether the mint authority is disabled (so the supply is fixed). */
  mintAuthorityDisabled: boolean;
  /** Whether the freeze authority is disabled (so it cannot be frozen). */
  freezeAuthorityDisabled: boolean;
  /** Share of supply held by the top holders, in percent. */
  topHoldersPercentage: number;
  /** Whether Jupiter has verified the token. */
  isVerified: boolean;
  /** The token's risk tags, e.g. `stocks`, `rwa`, `verified`. */
  tags: string[];
}

/** Everything the terminal knows about one spot token. */
export interface JupiterTokenInfo {
  id: string;
  symbol: string;
  name: string;
  decimals: number;
  logoUri?: string;
  usdPrice: number;
  /** 24h change, in percent. */
  priceChange24h: number;
  volume24h: number;
  marketCap: number;
  fdv: number;
  liquidity: number;
  audit: JupiterAudit;
  /** `live` when Jupiter answered, `fallback` when it did not. */
  source: 'live' | 'fallback';
  updatedAt: number;
}

/* ────────────────────────────────────────────────────────────────────
   Transport
   ──────────────────────────────────────────────────────────────────── */

async function jupiterGet<T>(path: string, params: Record<string, string>): Promise<T | null> {
  const query = Object.entries(params)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 9_000);
    const res = await fetch(`${JUPITER_API_BASE}${path}?${query}`, {
      signal: ctrl.signal,
      headers: { accept: 'application/json' },
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

/* ────────────────────────────────────────────────────────────────────
   Prices
   ──────────────────────────────────────────────────────────────────── */

/**
 * Fetch a batch of token prices.
 *
 * `price/v3` takes a comma-separated list of mints and answers with
 * one entry per mint, so the whole registry costs a single request.
 */
export async function fetchJupiterPrices(
  mints: string[],
): Promise<Record<string, JupiterPrice>> {
  if (mints.length === 0) return {};

  const raw = await jupiterGet<Record<string, {
    usdPrice?: string;
    priceChange24h?: number;
    liquidity?: number;
    decimals?: number;
    blockId?: number;
  }>>('/price/v3', { ids: mints.join(',') });

  if (!raw) return {};

  const out: Record<string, JupiterPrice> = {};
  for (const [mint, row] of Object.entries(raw)) {
    const price = Number(row.usdPrice ?? 0);
    if (!Number.isFinite(price) || price <= 0) continue;
    out[mint] = {
      usdPrice: price,
      priceChange24h: Number(row.priceChange24h ?? 0),
      liquidity: Number(row.liquidity ?? 0),
      decimals: Number(row.decimals ?? 0),
      blockId: row.blockId,
    };
  }
  return out;
}

/* ────────────────────────────────────────────────────────────────────
   Token metadata + audit
   ──────────────────────────────────────────────────────────────────── */

/** The raw shape Jupiter's token search returns. */
interface RawToken {
  id: string;
  symbol: string;
  name: string;
  decimals: number;
  icon?: string;
  usdPrice?: number;
  mcap?: number;
  fdv?: number;
  liquidity?: number;
  organicScore?: number;
  organicScoreLabel?: string;
  isVerified?: boolean;
  tags?: string[];
  audit?: {
    freezeAuthorityDisabled?: boolean;
    mintAuthorityDisabled?: boolean;
    topHoldersPercentage?: number;
    devBalancePercentage?: number;
  };
  stats24h?: {
    priceChange?: number;
    buyVolume?: number;
    sellVolume?: number;
  };
}

/**
 * Fetch the metadata and the audit flags for one mint.
 *
 * Jupiter's search takes a query string rather than a mint, so the mint
 * is used as the query — an exact mint always ranks first — and the
 * result is matched back on the mint to be safe.
 */
export async function fetchJupiterToken(mint: string): Promise<JupiterTokenInfo | null> {
  const raw = await jupiterGet<RawToken[]>('/tokens/v2/search', { query: mint });
  if (!raw || !Array.isArray(raw)) return null;

  const token = raw.find((t) => t.id === mint) ?? raw[0];
  if (!token) return null;

  const price = Number(token.usdPrice ?? 0);
  const volume24h =
    Number(token.stats24h?.buyVolume ?? 0) + Number(token.stats24h?.sellVolume ?? 0);

  return {
    id: token.id,
    symbol: token.symbol,
    name: token.name,
    decimals: Number(token.decimals ?? 0),
    logoUri: token.icon,
    usdPrice: price,
    priceChange24h: Number(token.stats24h?.priceChange ?? 0),
    volume24h,
    marketCap: Number(token.mcap ?? 0),
    fdv: Number(token.fdv ?? 0),
    liquidity: Number(token.liquidity ?? 0),
    audit: {
      organicScore: Number(token.organicScore ?? 0),
      organicScoreLabel: token.organicScoreLabel ?? 'unknown',
      mintAuthorityDisabled: Boolean(token.audit?.mintAuthorityDisabled),
      freezeAuthorityDisabled: Boolean(token.audit?.freezeAuthorityDisabled),
      topHoldersPercentage: Number(token.audit?.topHoldersPercentage ?? 0),
      isVerified: Boolean(token.isVerified),
      tags: token.tags ?? [],
    },
    source: 'live',
    updatedAt: Date.now(),
  };
}

/* ────────────────────────────────────────────────────────────────────
   Swap quotes
   ──────────────────────────────────────────────────────────────────── */

/** A Jupiter swap quote, normalised for the order ticket. */
export interface JupiterQuote {
  inputMint: string;
  outputMint: string;
  inAmount: string;
  outAmount: string;
  /** Output units (already divided by the token decimals). */
  outUnits: number;
  /** Input units. */
  inUnits: number;
  priceImpactPct: number;
  slippageBps: number;
  /** Venue names along the route, e.g. `Raydium → Meteora`. */
  route: string[];
  estimatedUsd: number;
  /** Jupiter's platform fee on this quote, in USDC. */
  platformFee: number;
  /** `live` when Jupiter answered, `simulated` when it did not. */
  source: 'live' | 'simulated';
}

/** Convert a human amount into the token's raw base units. */
export function toRaw(amount: number, decimals: number): bigint {
  return BigInt(Math.round(amount * 10 ** decimals));
}

/** Convert raw base units back into a human amount. */
export function fromRaw(raw: string | bigint, decimals: number): number {
  return Number(raw) / 10 ** decimals;
}

/**
 * Fetch a swap quote from Jupiter.
 *
 * Jupiter is mint-addressed, so the asset registry supplies the mints.
 * When the network is unavailable the quote is derived locally from the
 * asset's fallback price, with the same shape the UI expects.
 */
export async function fetchJupiterQuote(
  input: { mint: string; decimals: number; fallbackPrice: number },
  output: { mint: string; decimals: number; fallbackPrice: number },
  amount: number,
  slippageBps = 50,
): Promise<JupiterQuote | null> {
  if (!(amount > 0)) return null;
  const inRaw = toRaw(amount, input.decimals);

  const raw = await jupiterGet<{
    inAmount: string;
    outAmount: string;
    priceImpactPct?: string;
    routePlan?: { swapInfo?: { label?: string } | { label?: string }[] }[];
    swapUsdValue?: string;
    platformFee?: { amount?: string } | null;
  }>('/swap/v1/quote', {
    inputMint: input.mint,
    outputMint: output.mint,
    amount: inRaw.toString(),
    slippageBps: String(slippageBps),
  });

  if (!raw) return simulateQuote(input, output, amount, slippageBps);

  const outUnits = fromRaw(String(raw.outAmount), output.decimals);
  const inUnits = fromRaw(String(raw.inAmount), input.decimals);

  /**
   * Jupiter's route shape.
   *
   * `routePlan` is an array of route plans, and each plan's `swapInfo`
   * is a single swap object — not an array. Older payloads used an
   * array there, so both shapes are accepted.
   */
  const plans = Array.isArray(raw.routePlan) ? raw.routePlan : [];
  const swapInfo = plans[0]?.swapInfo;
  const swaps = Array.isArray(swapInfo) ? swapInfo : swapInfo ? [swapInfo] : [];
  const route = swaps.map((s) => s.label).filter(Boolean) as string[];

  const feeAmount = raw.platformFee?.amount;

  return {
    inputMint: input.mint,
    outputMint: output.mint,
    inAmount: String(raw.inAmount),
    outAmount: String(raw.outAmount),
    outUnits,
    inUnits,
    priceImpactPct: Number(raw.priceImpactPct ?? 0) * 100,
    slippageBps,
    route: route.length ? route : ['Jupiter'],
    estimatedUsd: Number(raw.swapUsdValue ?? 0) || outUnits * output.fallbackPrice,
    platformFee: feeAmount ? fromRaw(feeAmount, input.decimals) : 0,
    source: 'live',
  };
}

/** Derive a quote locally when Jupiter cannot be reached. */
function simulateQuote(
  input: { mint: string; decimals: number; fallbackPrice: number },
  output: { mint: string; decimals: number; fallbackPrice: number },
  amount: number,
  slippageBps: number,
): JupiterQuote {
  const impact = 0.0006;
  const outUnits = (amount * input.fallbackPrice * (1 - impact)) / output.fallbackPrice;
  return {
    inputMint: input.mint,
    outputMint: output.mint,
    inAmount: toRaw(amount, input.decimals).toString(),
    outAmount: toRaw(outUnits, output.decimals).toString(),
    outUnits,
    inUnits: amount,
    priceImpactPct: impact * 100,
    slippageBps,
    route: ['Raydium', 'Meteora'],
    estimatedUsd: outUnits * output.fallbackPrice,
    platformFee: amount * 0.0002,
    source: 'simulated',
  };
}
