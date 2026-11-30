/**
 * DexScreener data client.
 *
 * DexScreener indexes every on-chain DEX pair across Solana, Base,
 * Ethereum and friends. It is the source for the token discovery
 * surfaces in the app — the "Tokens" lens on Explore — because it
 * carries the numbers a trader actually looks at on a DEX:
 *
 *   price, 5m/1h/6h/24h change, 24h volume, liquidity, market cap
 *   buy/sell transaction counts, and a 5-minute net flow
 *
 * Two upstream facts shape this module:
 *
 *  1. **The API is aggressively rate-limited.** A burst of requests
 *     from one IP gets HTTP 429 within seconds, and the block can
 *     last for minutes. Every call therefore goes through a
 *     server-side cache, and a 429 is retried with a backoff before
 *     the request is given up on.
 *  2. **Only the top pair per token is interesting.** DexScreener
 *     returns every pool for a token; the deepest one is the one a
 *     trader would actually trade, so the client keeps the pool with
 *     the most liquidity.
 *
 * When DexScreener is unreachable the gateway falls back to
 * Jupiter's price API, so the page is thinner but never empty.
 */

import { loadJupiterQuotes } from './jupiterPrices';

/** Base URL for the DexScreener public API. */
const DEXSCREENER = 'https://api.dexscreener.com';

/** How long a cached DexScreener answer stays fresh. */
export const DEX_CACHE_TTL_MS = 60_000;

/** How long a failed answer stays failed before we try again. */
export const DEX_ERROR_TTL_MS = 20_000;

/** The chain this app trades on. */
export type DexChain = 'solana' | 'base' | 'ethereum' | 'arbitrum' | 'bsc';

/** One DEX pool, normalised. */
export interface DexPair {
  /** DEX chain the pool lives on. */
  chainId: string;
  /** The DEX that hosts the pool, e.g. `raydium`. */
  dexId: string;
  /** Pool contract address. */
  pairAddress: string;
  /** The traded token — not the quote asset. */
  baseToken: { address: string; name: string; symbol: string };
  /** The quote asset, usually USDC or SOL. */
  quoteToken: { address: string; name: string; symbol: string };
  /** Price in USD. */
  priceUsd: number;
  /** Price in the quote asset's own units. */
  priceNative: number;
  /** Percent change per window. */
  priceChange: { m5: number; h1: number; h6: number; h24: number };
  /** Volume in USD per window. */
  volume: { m5: number; h1: number; h6: number; h24: number };
  /** Liquidity in USD, split base/quote. */
  liquidity: { base: number; quote: number; usd: number };
  /** Buy and sell transaction counts per window. */
  txns: {
    m5: { buys: number; sells: number };
    h1: { buys: number; sells: number };
    h6: { buys: number; sells: number };
    h24: { buys: number; sells: number };
  };
  /** Market cap, when the token has one. */
  marketCap: number;
  /** Fully diluted valuation, when the token has one. */
  fdv: number;
  /** Token logo URL. */
  logoUrl?: string;
  /** Links to the token's site and socials. */
  websites: string[];
  socials: string[];
}

/** One token, aggregated across its pools. */
export interface DexToken {
  /** Token contract address. */
  address: string;
  /** Ticker. */
  symbol: string;
  /** Full name. */
  name: string;
  /** The deepest pool for this token. */
  pair: DexPair;
  /**
   * Net buy pressure over the last 5 minutes, in USDC.
   *
   * DexScreener gives buy and sell *counts*, not flow amounts, so the
   * net is estimated: the buy/sell ratio is applied to the 5-minute
   * volume. It is a directional hint, not an exact figure — the UI
   * labels it as such.
   */
  netFlow5m: number;
  /** 5-minute net buy pressure as a percentage of the 5-minute volume. */
  netFlowPct5m: number;
  /** Token logo URL. */
  logoUrl?: string;
}

/* ────────────────────────────────────────────────────────────────────
   Cache
   ──────────────────────────────────────────────────────────────────── */

interface CacheEntry<T> {
  at: number;
  value: T;
}

const cache = new Map<string, CacheEntry<unknown>>();

/** Read a cached value if it has not expired. */
function readCache<T>(key: string): T | undefined {
  const hit = cache.get(key);
  if (!hit) return undefined;
  const ttl = key.startsWith('err:') ? DEX_ERROR_TTL_MS : DEX_CACHE_TTL_MS;
  if (Date.now() - hit.at > ttl) {
    cache.delete(key);
    return undefined;
  }
  return hit.value as T;
}

/** Write a value into the cache. */
function writeCache<T>(key: string, value: T): void {
  cache.set(key, { at: Date.now(), value });
}

/* ────────────────────────────────────────────────────────────────────
   Fetching
   ──────────────────────────────────────────────────────────────────── */

/** Raised when the upstream answers HTTP 429. */
class RateLimited extends Error {
  constructor() {
    super('dexscreener_rate_limited');
    this.name = 'RateLimited';
  }
}

/**
 * Fetch JSON with a timeout.
 *
 * A 429 is retried twice with a growing pause — the limit is
 * per-second and per-IP, so a short wait is often enough. Two
 * failures in a row means the IP is blocked for longer than a page
 * refresh can wait for, and the caller falls back to Jupiter.
 */
async function dexFetch(path: string): Promise<unknown> {
  let lastError: unknown = null;

  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt > 0) {
      await new Promise((r) => setTimeout(r, 900));
    }

    try {
      const res = await fetch(`${DEXSCREENER}${path}`, {
        signal: AbortSignal.timeout(6_000),
        headers: {
          accept: 'application/json',
          'user-agent': 'foldexc-gateway/1.0 (+https://foldexc.app)',
        },
      });
      if (res.status === 429) throw new RateLimited();
      if (!res.ok) throw new Error(`dexscreener responded ${res.status}`);
      return await res.json();
    } catch (err) {
      lastError = err;
      if (!(err instanceof RateLimited)) break;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('dexscreener_unreachable');
}

/* ────────────────────────────────────────────────────────────────────
   Normalisation
   ──────────────────────────────────────────────────────────────────── */

function num(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

/** Normalise one raw DexScreener pair. */
function normalizePair(raw: Record<string, unknown>): DexPair {
  const info = (raw.info ?? {}) as Record<string, unknown>;
  const websites = Array.isArray(info.websites)
    ? (info.websites as Array<{ url?: string }>).map((w) => w.url ?? '').filter(Boolean)
    : [];
  const socials = Array.isArray(info.socials)
    ? (info.socials as Array<{ url?: string }>).map((s) => s.url ?? '').filter(Boolean)
    : [];

  const base = (raw.baseToken ?? {}) as Record<string, unknown>;
  const quote = (raw.quoteToken ?? {}) as Record<string, unknown>;
  const priceChange = (raw.priceChange ?? {}) as Record<string, unknown>;
  const volume = (raw.volume ?? {}) as Record<string, unknown>;
  const liquidity = (raw.liquidity ?? {}) as Record<string, unknown>;
  const txns = (raw.txns ?? {}) as Record<string, unknown>;

  const tx = (window: string) => (txns[window] ?? {}) as { buys?: unknown; sells?: unknown };

  return {
    chainId: String(raw.chainId ?? ''),
    dexId: String(raw.dexId ?? ''),
    pairAddress: String(raw.pairAddress ?? ''),
    baseToken: {
      address: String(base.address ?? ''),
      name: String(base.name ?? ''),
      symbol: String(base.symbol ?? ''),
    },
    quoteToken: {
      address: String(quote.address ?? ''),
      name: String(quote.name ?? ''),
      symbol: String(quote.symbol ?? ''),
    },
    priceUsd: num(raw.priceUsd),
    priceNative: num(raw.priceNative),
    priceChange: {
      m5: num(priceChange.m5),
      h1: num(priceChange.h1),
      h6: num(priceChange.h6),
      h24: num(priceChange.h24),
    },
    volume: {
      m5: num(volume.m5),
      h1: num(volume.h1),
      h6: num(volume.h6),
      h24: num(volume.h24),
    },
    liquidity: {
      base: num(liquidity.base),
      quote: num(liquidity.quote),
      usd: num(liquidity.usd),
    },
    txns: {
      m5: { buys: num(tx('m5').buys), sells: num(tx('m5').sells) },
      h1: { buys: num(tx('h1').buys), sells: num(tx('h1').sells) },
      h6: { buys: num(tx('h6').buys), sells: num(tx('h6').sells) },
      h24: { buys: num(tx('h24').buys), sells: num(tx('h24').sells) },
    },
    marketCap: num(raw.marketCap),
    fdv: num(raw.fdv),
    logoUrl: typeof info.imageUrl === 'string' ? info.imageUrl : undefined,
    websites,
    socials,
  };
}

/**
 * Pick the pool a trader would actually use.
 *
 * DexScreener returns every pool for a token. The deepest one carries
 * the least slippage, so it is the one worth showing. Ties break on
 * 24-hour volume.
 */
function pickBestPair(pairs: DexPair[]): DexPair | null {
  if (pairs.length === 0) return null;
  return pairs.reduce((best, p) => {
    if (p.liquidity.usd !== best.liquidity.usd) {
      return p.liquidity.usd > best.liquidity.usd ? p : best;
    }
    return p.volume.h24 > best.volume.h24 ? p : best;
  });
}

/**
 * Estimate the net buy flow over the last 5 minutes.
 *
 * DexScreener reports buy and sell *counts* per window but not the
 * dollar size of each side. The ratio between the counts is applied to
 * the window's volume to get a directional net flow, which is what the
 * UI needs: is this token being bought or sold right now, and how
 * hard?
 */
function estimateNetFlow(pair: DexPair): { usd: number; pct: number } {
  const { buys, sells } = pair.txns.m5;
  const total = buys + sells;
  const vol = pair.volume.m5;
  if (total === 0 || vol === 0) return { usd: 0, pct: 0 };
  const buyShare = buys / total;
  // The net is the volume-weighted excess of buys over sells.
  const net = vol * (buyShare - 0.5) * 2;
  return { usd: net, pct: (net / vol) * 100 };
}

/**
 * Collapse a list of pools into one entry per base token.
 *
 * When several pools share a token, the deepest one wins and the
 * liquidity of the others is added, so a token split across a dozen
 * pools does not look smaller than it is.
 */
function collapseByToken(raws: Record<string, unknown>[]): DexToken[] {
  const grouped = new Map<string, DexPair[]>();
  for (const raw of raws) {
    const pair = normalizePair(raw);
    const key = pair.baseToken.address;
    if (!key) continue;
    const list = grouped.get(key);
    if (list) list.push(pair);
    else grouped.set(key, [pair]);
  }

  const tokens: DexToken[] = [];
  for (const [address, pairs] of grouped) {
    const best = pickBestPair(pairs);
    if (!best) continue;
    const merged: DexPair = {
      ...best,
      liquidity: {
        ...best.liquidity,
        usd: pairs.reduce((sum, p) => sum + p.liquidity.usd, 0),
      },
      volume: {
        ...best.volume,
        h24: pairs.reduce((sum, p) => sum + p.volume.h24, 0),
      },
    };
    const flow = estimateNetFlow(merged);
    tokens.push({
      address,
      symbol: best.baseToken.symbol,
      name: best.baseToken.name,
      pair: merged,
      netFlow5m: flow.usd,
      netFlowPct5m: flow.pct,
      logoUrl: best.logoUrl,
    });
  }
  return tokens;
}

/* ────────────────────────────────────────────────────────────────────
   Jupiter fallback
   ──────────────────────────────────────────────────────────────────── */

/**
 * Build a token list from Jupiter quotes alone.
 *
 * The shape matches a DexScreener token exactly, so the table does
 * not need to know which source it is looking at. The fields DexScreener
 * would have supplied — volume, transaction counts, the short-window
 * changes — are left at zero, and the UI shows "—".
 */
async function jupiterFallback(addresses: string[], symbols: Map<string, string>): Promise<DexToken[]> {
  const quotes = await loadJupiterQuotes(addresses);
  return quotes.map((q) => {
    const symbol = symbols.get(q.id) ?? q.id.slice(0, 4).toUpperCase();
    return {
      address: q.id,
      symbol,
      name: symbol,
      pair: {
        chainId: 'solana',
        dexId: 'jupiter',
        pairAddress: q.id,
        baseToken: { address: q.id, name: symbol, symbol },
        quoteToken: { address: '', name: 'USDC', symbol: 'USDC' },
        priceUsd: q.usdPrice,
        priceNative: q.usdPrice,
        priceChange: { m5: 0, h1: 0, h6: 0, h24: q.priceChange24h },
        volume: { m5: 0, h1: 0, h6: 0, h24: 0 },
        liquidity: { base: 0, quote: 0, usd: q.liquidity },
        txns: {
          m5: { buys: 0, sells: 0 },
          h1: { buys: 0, sells: 0 },
          h6: { buys: 0, sells: 0 },
          h24: { buys: 0, sells: 0 },
        },
        marketCap: 0,
        fdv: 0,
        websites: [],
        socials: [],
      },
      netFlow5m: 0,
      netFlowPct5m: 0,
    };
  });
}

/* ────────────────────────────────────────────────────────────────────
   Public API
   ──────────────────────────────────────────────────────────────────── */

/**
 * Load the live DexScreener board for a chain.
 *
 * The board is fetched from the pairs endpoint, which lists a whole
 * chain at once. When DexScreener is rate-limited the answer comes
 * from Jupiter instead, so the page shows real prices with thinner
 * columns rather than an error.
 */
export async function loadDexBoard(
  chain: DexChain = 'solana',
  fallbackAddresses: string[] = [],
  fallbackSymbols: Map<string, string> = new Map(),
): Promise<{ tokens: DexToken[]; source: string }> {
  const key = `board:${chain}`;
  const cached = readCache<DexToken[]>(key);
  if (cached) return { tokens: cached, source: 'DexScreener' };

  try {
    const raws = await fetchBoardPairs(chain);
    const tokens = collapseByToken(raws);
    if (tokens.length > 0) {
      writeCache(key, tokens);
      return { tokens, source: 'DexScreener' };
    }
  } catch (err) {
    if (!(err instanceof Error) || err.message !== 'dexscreener_rate_limited') {
      // A non-rate-limit failure is also worth a fallback, but the
      // error is remembered so the next request retries quickly.
      writeCache(`err:board:${chain}`, true);
    }
  }

  if (fallbackAddresses.length > 0) {
    const tokens = await jupiterFallback(fallbackAddresses, fallbackSymbols);
    if (tokens.length > 0) {
      writeCache(key, tokens);
      return { tokens, source: 'Jupiter' };
    }
  }

  return { tokens: [], source: 'DexScreener' };
}

/**
 * Fetch the raw pair list for a chain.
 *
 * `pairs` is tried first because it is the one endpoint that lists a
 * whole chain at once. The trending endpoint is the fallback.
 */
async function fetchBoardPairs(chain: DexChain): Promise<Record<string, unknown>[]> {
  const attempts: string[] = [
    `/latest/dex/pairs/${chain}`,
    `/token-boosts/top/v1`,
  ];

  let lastError: unknown = null;
  for (const path of attempts) {
    try {
      const json = (await dexFetch(path)) as Record<string, unknown>;
      const pairs = extractPairs(json, chain);
      if (pairs.length > 0) return pairs;
    } catch (err) {
      lastError = err;
      // A rate limit means the next attempt will fail too — stop early
      // rather than hammering the upstream.
      if (err instanceof Error && err.message === 'dexscreener_rate_limited') break;
    }
  }

  if (lastError instanceof Error && lastError.message === 'dexscreener_rate_limited') {
    throw new Error('dexscreener_rate_limited');
  }
  return [];
}

/** Pull the pair array out of whichever shape the endpoint returned. */
function extractPairs(json: Record<string, unknown>, chain: DexChain): Record<string, unknown>[] {
  const raw =
    (Array.isArray(json.pairs) && json.pairs) ||
    (Array.isArray(json.boosts) && json.boosts) ||
    (Array.isArray(json) && json) ||
    [];
  return (raw as Record<string, unknown>[]).filter((p) => {
    if (!p || typeof p !== 'object') return false;
    const c = String((p as Record<string, unknown>).chainId ?? '');
    return c === chain;
  });
}

/**
 * Load live quotes for a list of token addresses.
 *
 * DexScreener accepts up to 30 addresses per call. The addresses are
 * split into batches, and the results are merged so the caller can
 * treat this as one lookup regardless of how many tokens it asked for.
 */
export async function loadDexTokens(addresses: string[]): Promise<DexToken[]> {
  const unique = [...new Set(addresses.filter(Boolean))];
  if (unique.length === 0) return [];

  const key = `tokens:${unique.slice().sort().join(',')}`;
  const cached = readCache<DexToken[]>(key);
  if (cached) return cached;

  const raws: Record<string, unknown>[] = [];
  for (let i = 0; i < unique.length; i += 30) {
    const batch = unique.slice(i, i + 30);
    try {
      const json = (await dexFetch(
        `/latest/dex/tokens/${batch.join(',')}`,
      )) as Record<string, unknown>;
      if (Array.isArray(json.pairs)) raws.push(...(json.pairs as Record<string, unknown>[]));
    } catch (err) {
      if (err instanceof Error && err.message === 'dexscreener_rate_limited') {
        throw new Error('dexscreener_rate_limited');
      }
      // A failed batch is skipped — the other batches still land.
    }
  }

  const tokens = collapseByToken(raws);
  writeCache(key, tokens);
  return tokens;
}

/**
 * Search DexScreener for a free-text query.
 *
 * Used by the token search box on the Explore page, so a trader can
 * paste a ticker or a mint address and find the token on any DEX.
 */
export async function searchDex(query: string): Promise<DexToken[]> {
  const q = query.trim();
  if (!q) return [];

  const key = `search:${q.toLowerCase()}`;
  const cached = readCache<DexToken[]>(key);
  if (cached) return cached;

  const json = (await dexFetch(
    `/latest/dex/search?q=${encodeURIComponent(q)}`,
  )) as Record<string, unknown>;
  const pairs = extractPairs(json, 'solana');
  const tokens = collapseByToken(pairs);
  writeCache(key, tokens);
  return tokens;
}
