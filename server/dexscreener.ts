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
          'user-agent': 'foldexc-gateway/1.0 (+https://foldexc.xyz)',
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

/* ────────────────────────────────────────────────────────────────────
   Solana DexScreener Discovery Terminal (/api/explore/dexscreener)
   ──────────────────────────────────────────────────────────────────── */

export interface SolanaDiscoveryPair {
  mint: string;
  symbol: string;
  name: string;
  icon: string;
  dexId: string;
  pairAddress: string;
  priceUsd: number;
  priceChange: { m5: number; h1: number; h6: number; h24: number };
  volume24h: number;
  liquidityUsd: number;
  fdv: number;
  marketCap: number;
  buys24h: number;
  sells24h: number;
  txns24h: number;
  pairCreatedAt: number | null;
  boostAmount: number;
  url: string;
  quoteSymbol: string;
}

const SOLANA_DISCOVERY_TTL_MS = 15_000;
let solanaDiscoveryCache: { at: number; pairs: SolanaDiscoveryPair[] } | null = null;
let solanaDiscoveryInFlight: Promise<SolanaDiscoveryPair[]> | null = null;

async function fetchDexJson(url: string, timeoutMs = 6_000): Promise<unknown> {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      accept: 'application/json',
      'user-agent': 'foldexc-gateway/1.0 (+https://foldexc.xyz)',
    },
  });
  if (!res.ok) throw new Error(`DexScreener ${res.status}`);
  return res.json();
}

export async function loadSolanaDiscoveryPairs(): Promise<SolanaDiscoveryPair[]> {
  if (
    solanaDiscoveryCache &&
    Date.now() - solanaDiscoveryCache.at < SOLANA_DISCOVERY_TTL_MS
  ) {
    return solanaDiscoveryCache.pairs;
  }
  if (solanaDiscoveryInFlight) return solanaDiscoveryInFlight;

  solanaDiscoveryInFlight = (async () => {
    try {
      const [
        topBoostsRes,
        latestBoostsRes,
        profilesRes,
        searchSolRes,
        searchUsdcRes,
        searchPumpRes,
        searchRayRes,
        gtPage1Res,
        gtPage2Res,
      ] = await Promise.allSettled([
        fetchDexJson(`${DEXSCREENER}/token-boosts/top/v1`),
        fetchDexJson(`${DEXSCREENER}/token-boosts/latest/v1`),
        fetchDexJson(`${DEXSCREENER}/token-profiles/latest/v1`),
        fetchDexJson(`${DEXSCREENER}/latest/dex/search?q=SOL`),
        fetchDexJson(`${DEXSCREENER}/latest/dex/search?q=USDC`),
        fetchDexJson(`${DEXSCREENER}/latest/dex/search?q=pump`),
        fetchDexJson(`${DEXSCREENER}/latest/dex/search?q=raydium`),
        fetchDexJson('https://api.geckoterminal.com/api/v2/networks/solana/trending_pools?page=1'),
        fetchDexJson('https://api.geckoterminal.com/api/v2/networks/solana/trending_pools?page=2'),
      ]);

      const boostByMint = new Map<string, number>();
      const iconByMint = new Map<string, string>();
      const orderedMints: string[] = [];
      const seenMint = new Set<string>();

      const pushMint = (mint: string) => {
        const clean = mint.trim();
        if (!clean || clean === 'So11111111111111111111111111111111111111112') return;
        if (clean === 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v') return;
        if (!seenMint.has(clean)) {
          seenMint.add(clean);
          orderedMints.push(clean);
        }
      };

      const addBoostOrProfile = (raw: Record<string, unknown>, isBoost: boolean) => {
        if (String(raw.chainId ?? '') !== 'solana') return;
        const mint = String(raw.tokenAddress ?? '').trim();
        if (!mint) return;
        if (isBoost) {
          const amt = Number(raw.totalAmount ?? raw.amount ?? 0);
          if (amt > 0) {
            boostByMint.set(mint, Math.max(boostByMint.get(mint) ?? 0, amt));
          }
        }
        const icon = String(raw.icon ?? '').trim();
        if (icon && !iconByMint.has(mint)) {
          iconByMint.set(
            mint,
            icon.startsWith('http') ? icon : `https://cdn.dexscreener.com/cms/images/${icon}`,
          );
        }
        pushMint(mint);
      };

      const extractList = (r: PromiseSettledResult<unknown>) =>
        r.status === 'fulfilled' && Array.isArray(r.value)
          ? (r.value as Array<Record<string, unknown>>)
          : [];

      for (const item of extractList(topBoostsRes)) addBoostOrProfile(item, true);
      for (const item of extractList(latestBoostsRes)) addBoostOrProfile(item, true);
      for (const item of extractList(profilesRes)) addBoostOrProfile(item, false);

      // Extract mints from GeckoTerminal trending Solana pools
      for (const gtRes of [gtPage1Res, gtPage2Res]) {
        if (gtRes.status !== 'fulfilled') continue;
        const data = (gtRes.value as { data?: Array<Record<string, unknown>> })?.data;
        if (!Array.isArray(data)) continue;
        for (const pool of data) {
          const rel = (pool.relationships ?? {}) as Record<string, unknown>;
          const baseToken = (rel.base_token ?? {}) as Record<string, unknown>;
          const baseData = (baseToken.data ?? {}) as Record<string, unknown>;
          const id = String(baseData.id ?? '');
          if (id.startsWith('solana_')) {
            pushMint(id.slice('solana_'.length));
          }
        }
      }

      // Extract mints from DexScreener SOL / USDC / pump / raydium searches (liquidity >= $5k)
      for (const sr of [searchSolRes, searchUsdcRes, searchPumpRes, searchRayRes]) {
        if (sr.status !== 'fulfilled') continue;
        const pairs = (sr.value as { pairs?: Array<Record<string, unknown>> })?.pairs;
        if (!Array.isArray(pairs)) continue;
        for (const pair of pairs) {
          if (String(pair.chainId ?? '') !== 'solana') continue;
          const liq = Number(((pair.liquidity ?? {}) as Record<string, unknown>).usd ?? 0);
          if (liq < 5_000) continue;
          const base = (pair.baseToken ?? {}) as Record<string, unknown>;
          pushMint(String(base.address ?? ''));
        }
      }

      const targetMints = orderedMints.slice(0, 150);
      const chunks: string[][] = [];
      for (let i = 0; i < targetMints.length; i += 30) {
        chunks.push(targetMints.slice(i, i + 30));
      }

      const batchResults = await Promise.allSettled(
        chunks.map((chunk) =>
          fetchDexJson(`${DEXSCREENER}/latest/dex/tokens/${chunk.join(',')}`),
        ),
      );

      const bestByMint = new Map<string, Record<string, unknown>>();
      for (const br of batchResults) {
        if (br.status !== 'fulfilled') continue;
        const pairs = (br.value as { pairs?: Array<Record<string, unknown>> })?.pairs;
        if (!Array.isArray(pairs)) continue;
        for (const pair of pairs) {
          if (String(pair.chainId ?? '') !== 'solana') continue;
          const base = (pair.baseToken ?? {}) as Record<string, unknown>;
          const mint = String(base.address ?? '').trim();
          if (!mint) continue;
          const liq = Number(((pair.liquidity ?? {}) as Record<string, unknown>).usd ?? 0);
          if (liq <= 0) continue;
          const prev = bestByMint.get(mint);
          const prevLiq = prev
            ? Number(((prev.liquidity ?? {}) as Record<string, unknown>).usd ?? 0)
            : -1;
          if (liq > prevLiq) bestByMint.set(mint, pair);
        }
      }

      const out: SolanaDiscoveryPair[] = [];
      for (const [mint, pair] of bestByMint.entries()) {
        const base = (pair.baseToken ?? {}) as Record<string, unknown>;
        const priceUsd = Number(pair.priceUsd ?? 0);
        const vol = (pair.volume ?? {}) as Record<string, unknown>;
        const volume24h = Number(vol.h24 ?? 0);
        const liq = (pair.liquidity ?? {}) as Record<string, unknown>;
        const liquidityUsd = Number(liq.usd ?? 0);
        if (!Number.isFinite(priceUsd) || priceUsd <= 0 || volume24h <= 0 || liquidityUsd <= 1000) {
          continue;
        }
        const pc = (pair.priceChange ?? {}) as Record<string, unknown>;
        const tx = ((pair.txns ?? {}) as Record<string, unknown>).h24 as
          | Record<string, unknown>
          | undefined;
        const buys24h = Number(tx?.buys ?? 0);
        const sells24h = Number(tx?.sells ?? 0);
        const info = (pair.info ?? {}) as Record<string, unknown>;
        const icon = String(info.imageUrl ?? '').trim() || iconByMint.get(mint) || '';

        const quote = (pair.quoteToken ?? {}) as Record<string, unknown>;
        const quoteSymbol = String(quote.symbol ?? '').trim().toUpperCase() || 'SOL';
        out.push({
          mint,
          symbol: String(base.symbol ?? '').trim() || mint.slice(0, 6),
          name: String(base.name ?? '').trim() || String(base.symbol ?? mint.slice(0, 6)),
          icon,
          dexId: String(pair.dexId ?? 'solana').toLowerCase(),
          pairAddress: String(pair.pairAddress ?? ''),
          priceUsd,
          priceChange: {
            m5: Number(pc.m5 ?? 0),
            h1: Number(pc.h1 ?? 0),
            h6: Number(pc.h6 ?? 0),
            h24: Number(pc.h24 ?? 0),
          },
          volume24h,
          liquidityUsd,
          fdv: Number(pair.fdv ?? 0),
          marketCap: Number(pair.marketCap ?? pair.fdv ?? 0),
          buys24h,
          sells24h,
          txns24h: buys24h + sells24h,
          pairCreatedAt: pair.pairCreatedAt ? Number(pair.pairCreatedAt) : null,
          boostAmount: boostByMint.get(mint) ?? 0,
          url: String(pair.url ?? ''),
          quoteSymbol,
        });
      }

      out.sort((a, b) => b.volume24h - a.volume24h);
      if (out.length > 0) {
        solanaDiscoveryCache = { at: Date.now(), pairs: out };
      }
      return out.length > 0 ? out : (solanaDiscoveryCache?.pairs ?? []);
    } catch {
      return solanaDiscoveryCache?.pairs ?? [];
    } finally {
      solanaDiscoveryInFlight = null;
    }
  })();

  return solanaDiscoveryInFlight;
}

/* ────────────────────────────────────────────────────────────────────
   Solana Token Detail Modal Payload (/api/token/solana/:mint)
   ──────────────────────────────────────────────────────────────────── */

export interface SolanaTokenHolder {
  address: string;
  amount: string;
  uiAmount: number;
  pct: number;
}

export interface SolanaTokenAudit {
  mintAuthority: string | null;
  freezeAuthority: string | null;
  lpLockedPct: number | null;
  score: number | null;
  riskLevel: string | null;
  rugged: boolean;
}

export interface SolanaTokenDetailPayload {
  source: string;
  mint: string;
  timeframe: string;
  chartSource: string;
  pair: {
    symbol: string;
    name: string;
    icon: string;
    dexId: string;
    pairAddress: string;
    quoteSymbol: string;
    pairCreatedAt: number | null;
    url: string;
    priceUsd: number;
    priceChange: { m5: number; h1: number; h6: number; h24: number };
    volume: { m5: number; h1: number; h6: number; h24: number };
    liquidityUsd: number;
    fdv: number;
    marketCap: number;
    txns: {
      m5: { buys: number; sells: number };
      h1: { buys: number; sells: number };
      h6: { buys: number; sells: number };
      h24: { buys: number; sells: number };
    };
    websites: Array<{ label?: string; url: string }>;
    socials: Array<{ type: string; url: string }>;
  };
  series: Array<{ t: number; o: number; h: number; l: number; c: number; v: number }>;
  holders: {
    totalSupplyUi: number;
    top10Pct: number;
    list: SolanaTokenHolder[];
  } | null;
  audit: SolanaTokenAudit | null;
  updatedAt: number;
}

const solanaTokenDetailCache = new Map<
  string,
  { at: number; payload: SolanaTokenDetailPayload }
>();
const SOLANA_TOKEN_DETAIL_TTL_MS = 20_000;

export interface SolanaPoolOhlcvPayload {
  pairAddress: string;
  timeframe: '15m' | '1h' | '4h' | '1d';
  source: 'geckoterminal' | 'empty';
  series: Array<{ t: number; o: number; h: number; l: number; c: number; v: number }>;
  updatedAt: number;
}

const SOLANA_OHLCV_TTL_MS = 12_000;
const solanaOhlcvCache = new Map<string, { at: number; payload: SolanaPoolOhlcvPayload }>();
const solanaOhlcvInFlight = new Map<string, Promise<SolanaPoolOhlcvPayload>>();

export async function fetchSolanaPoolOhlcv(
  pairAddress: string,
  timeframe: '15m' | '1h' | '4h' | '1d' = '1h',
): Promise<SolanaPoolOhlcvPayload> {
  const cleanPair = pairAddress.trim();
  const key = `${cleanPair}:${timeframe}`;
  const cached = solanaOhlcvCache.get(key);
  if (cached && Date.now() - cached.at < SOLANA_OHLCV_TTL_MS) {
    return cached.payload;
  }
  const existing = solanaOhlcvInFlight.get(key);
  if (existing) return existing;

  const gtMap: Record<string, { tf: string; agg: number }> = {
    '15m': { tf: 'minute', agg: 15 },
    '1h': { tf: 'hour', agg: 1 },
    '4h': { tf: 'hour', agg: 4 },
    '1d': { tf: 'day', agg: 1 },
  };
  const gt = gtMap[timeframe] ?? gtMap['1h'];

  const job = (async (): Promise<SolanaPoolOhlcvPayload> => {
    let series: SolanaPoolOhlcvPayload['series'] = [];
    if (cleanPair) {
      try {
        const raw = (await fetchDexJson(
          `https://api.geckoterminal.com/api/v2/networks/solana/pools/${encodeURIComponent(cleanPair)}/ohlcv/${gt.tf}?aggregate=${gt.agg}&limit=240`,
          2_500,
        )) as { data?: { attributes?: { ohlcv_list?: unknown[][] } } };
        const list = raw?.data?.attributes?.ohlcv_list;
        if (Array.isArray(list)) {
          series = list
            .map((row) => ({
              t: Number(row[0]) * 1000,
              o: Number(row[1]),
              h: Number(row[2]),
              l: Number(row[3]),
              c: Number(row[4]),
              v: Number(row[5]),
            }))
            .filter((k) => Number.isFinite(k.t) && Number.isFinite(k.c) && k.c > 0)
            .sort((a, b) => a.t - b.t);
        }
      } catch {
        // Strict 2.5s timeout or GeckoTerminal rate limit -> return empty for instant fallback
      }
    }
    const payload: SolanaPoolOhlcvPayload = {
      pairAddress: cleanPair,
      timeframe,
      source: series.length >= 2 ? 'geckoterminal' : 'empty',
      series,
      updatedAt: Date.now(),
    };
    solanaOhlcvCache.set(key, { at: Date.now(), payload });
    return payload;
  })().finally(() => {
    solanaOhlcvInFlight.delete(key);
  });

  solanaOhlcvInFlight.set(key, job);
  return job;
}

async function solanaRpc(method: string, params: unknown[]): Promise<unknown> {
  const endpoints = [
    'https://solana-rpc.publicnode.com',
    'https://api.mainnet-beta.solana.com',
  ];
  let lastErr: unknown;
  for (const rpcUrl of endpoints) {
    try {
      const res = await fetch(rpcUrl, {
        method: 'POST',
        signal: AbortSignal.timeout(2_200),
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      });
      if (!res.ok) throw new Error(`Solana RPC ${res.status}`);
      const json = (await res.json()) as { result?: unknown; error?: unknown };
      if (json.error) throw new Error('Solana RPC error');
      return json.result;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr ?? new Error('Solana RPC unavailable');
}

export async function loadSolanaTokenDetail(
  mint: string,
  timeframe: '15m' | '1h' | '4h' | '1d' = '1h',
): Promise<SolanaTokenDetailPayload | null> {
  const cleanMint = mint.trim();
  const key = `${cleanMint}:${timeframe}`;
  const cached = solanaTokenDetailCache.get(key);
  if (cached && Date.now() - cached.at < SOLANA_TOKEN_DETAIL_TTL_MS) {
    return cached.payload;
  }

  // 1. DexScreener pair details
  const dexRaw = (await fetchDexJson(
    `${DEXSCREENER}/latest/dex/tokens/${encodeURIComponent(cleanMint)}`,
  ).catch(() => null)) as { pairs?: Array<Record<string, unknown>> } | null;

  const solPairs = (Array.isArray(dexRaw?.pairs) ? dexRaw.pairs : []).filter(
    (p) => String(p.chainId ?? '') === 'solana',
  );
  solPairs.sort((a, b) => {
    const la = Number(((a.liquidity ?? {}) as Record<string, unknown>).usd ?? 0);
    const lb = Number(((b.liquidity ?? {}) as Record<string, unknown>).usd ?? 0);
    return lb - la;
  });

  const best = solPairs[0];
  if (!best) return null;

  const base = (best.baseToken ?? {}) as Record<string, unknown>;
  const quote = (best.quoteToken ?? {}) as Record<string, unknown>;
  const symbol = String(base.symbol ?? '').trim() || cleanMint.slice(0, 6);
  const name = String(base.name ?? '').trim() || symbol;
  const quoteSymbol = String(quote.symbol ?? '').trim().toUpperCase() || 'SOL';
  const dexId = String(best.dexId ?? 'solana').toLowerCase();
  const pairAddress = String(best.pairAddress ?? '');
  const info = (best.info ?? {}) as Record<string, unknown>;
  const pc = (best.priceChange ?? {}) as Record<string, unknown>;
  const vol = (best.volume ?? {}) as Record<string, unknown>;
  const liq = (best.liquidity ?? {}) as Record<string, unknown>;
  const txns = (best.txns ?? {}) as Record<string, Record<string, unknown>>;

  // 2. Parallel: Cached GeckoTerminal OHLCV (strict 2.5s timeout) + Solana RPC Holders + RugCheck Audit
  const [ohlcvRes, supplyRes, largestRes, rugRes] = await Promise.allSettled([
    pairAddress ? fetchSolanaPoolOhlcv(pairAddress, timeframe) : Promise.resolve(null),
    solanaRpc('getTokenSupply', [cleanMint]),
    solanaRpc('getTokenLargestAccounts', [cleanMint]),
    fetchDexJson(
      `https://api.rugcheck.xyz/v1/tokens/${encodeURIComponent(cleanMint)}/report/summary`,
      2_500,
    ),
  ]);

  const series =
    ohlcvRes.status === 'fulfilled' && ohlcvRes.value ? ohlcvRes.value.series : [];

  // Parse Solana RPC Top 10 Holders
  let holders: SolanaTokenDetailPayload['holders'] = null;
  if (supplyRes.status === 'fulfilled' && largestRes.status === 'fulfilled') {
    const supVal = (supplyRes.value as { value?: { amount?: string; uiAmount?: number } })?.value;
    const totalRaw = Number(supVal?.amount ?? 0);
    const totalUi = Number(supVal?.uiAmount ?? 0);
    const accounts = (
      largestRes.value as {
        value?: Array<{ address?: string; amount?: string; uiAmount?: number }>;
      }
    )?.value;
    if (totalRaw > 0 && Array.isArray(accounts) && accounts.length > 0) {
      const list: SolanaTokenHolder[] = accounts.slice(0, 10).map((acc) => {
        const amtNum = Number(acc.amount ?? 0);
        const pct = totalRaw > 0 ? (amtNum / totalRaw) * 100 : 0;
        return {
          address: String(acc.address ?? ''),
          amount: String(acc.amount ?? '0'),
          uiAmount: Number(acc.uiAmount ?? 0),
          pct,
        };
      });
      const top10Pct = list.reduce((s, h) => s + h.pct, 0);
      holders = { totalSupplyUi: totalUi, top10Pct, list };
    }
  }

  // Parse RugCheck Audit
  let audit: SolanaTokenAudit | null = null;
  if (rugRes.status === 'fulfilled' && rugRes.value && typeof rugRes.value === 'object') {
    const rug = rugRes.value as Record<string, unknown>;
    const tokenMeta = (rug.tokenMeta ?? {}) as Record<string, unknown>;
    const risks = Array.isArray(rug.risks) ? (rug.risks as Array<Record<string, unknown>>) : [];
    const topRisk = risks[0];
    const lpObj = (rug.markets as Array<Record<string, unknown>> | undefined)?.[0]?.lp as
      | Record<string, unknown>
      | undefined;
    const lpPctRaw = rug.lpLockedPct ?? lpObj?.lpLockedPct;
    audit = {
      mintAuthority:
        tokenMeta.mintAuthority === null || tokenMeta.mintAuthority === undefined
          ? null
          : String(tokenMeta.mintAuthority || '') || null,
      freezeAuthority:
        tokenMeta.freezeAuthority === null || tokenMeta.freezeAuthority === undefined
          ? null
          : String(tokenMeta.freezeAuthority || '') || null,
      lpLockedPct:
        lpPctRaw !== undefined && lpPctRaw !== null && Number.isFinite(Number(lpPctRaw))
          ? Number(lpPctRaw)
          : null,
      score: Number.isFinite(Number(rug.score)) ? Number(rug.score) : null,
      riskLevel: topRisk?.level ? String(topRisk.level) : risks.length === 0 ? 'good' : null,
      rugged: Boolean(rug.rugged),
    };
  }

  const websites = Array.isArray(info.websites)
    ? (info.websites as Array<Record<string, unknown>>)
        .map((w) => ({ label: w.label ? String(w.label) : undefined, url: String(w.url ?? '') }))
        .filter((w) => w.url.startsWith('http'))
    : [];

  const socials = Array.isArray(info.socials)
    ? (info.socials as Array<Record<string, unknown>>)
        .map((s) => ({ type: String(s.type ?? 'social').toLowerCase(), url: String(s.url ?? '') }))
        .filter((s) => s.url.startsWith('http'))
    : [];

  const payload: SolanaTokenDetailPayload = {
    source: 'DexScreener + GeckoTerminal + Solana RPC',
    mint: cleanMint,
    timeframe,
    chartSource: `${dexId.toUpperCase()} · ${symbol}/${quoteSymbol}`,
    pair: {
      symbol,
      name,
      icon: String(info.imageUrl ?? ''),
      dexId,
      pairAddress,
      quoteSymbol,
      pairCreatedAt: best.pairCreatedAt ? Number(best.pairCreatedAt) : null,
      url: String(best.url ?? ''),
      priceUsd: Number(best.priceUsd ?? 0),
      priceChange: {
        m5: Number(pc.m5 ?? 0),
        h1: Number(pc.h1 ?? 0),
        h6: Number(pc.h6 ?? 0),
        h24: Number(pc.h24 ?? 0),
      },
      volume: {
        m5: Number(vol.m5 ?? 0),
        h1: Number(vol.h1 ?? 0),
        h6: Number(vol.h6 ?? 0),
        h24: Number(vol.h24 ?? 0),
      },
      liquidityUsd: Number(liq.usd ?? 0),
      fdv: Number(best.fdv ?? 0),
      marketCap: Number(best.marketCap ?? best.fdv ?? 0),
      txns: {
        m5: { buys: Number(txns.m5?.buys ?? 0), sells: Number(txns.m5?.sells ?? 0) },
        h1: { buys: Number(txns.h1?.buys ?? 0), sells: Number(txns.h1?.sells ?? 0) },
        h6: { buys: Number(txns.h6?.buys ?? 0), sells: Number(txns.h6?.sells ?? 0) },
        h24: { buys: Number(txns.h24?.buys ?? 0), sells: Number(txns.h24?.sells ?? 0) },
      },
      websites,
      socials,
    },
    series,
    holders,
    audit,
    updatedAt: Date.now(),
  };

  solanaTokenDetailCache.set(key, { at: Date.now(), payload });
  return payload;
}
