/**
 * CoinGecko Analyst API Service (Server-Only).
 *
 * Powers the CoinGecko × Superteam Long Tail Solana Hackathon suite:
 *   - Solana Long-Tail Pools: /onchain/networks/solana/trending_pools & new_pools
 *   - Onchain Candlestick OHLCV: /onchain/networks/solana/pools/{pool}/ohlcv/{timeframe}
 *   - Tokenized Stocks on Solana: /coins/markets?category=tokenized-stock + Solana mint mapping
 *
 * Security: reads `process.env.COINGECKO_API_KEY` strictly on the backend and
 * sends `x-cg-pro-api-key` to `https://pro-api.coingecko.com/api/v3`.
 * Never imported by client code.
 */

import { ALL_ASSETS } from '../src/data/terminalAssets';

const CG_PRO_BASE = 'https://pro-api.coingecko.com/api/v3';
const CG_PUBLIC_BASE = 'https://api.coingecko.com/api/v3';
const GT_PUBLIC_BASE = 'https://api.geckoterminal.com/api/v2';

export interface CoinGeckoLongTailPool {
  poolAddress: string;
  symbol: string;
  name: string;
  baseMint: string;
  quoteSymbol: string;
  dexId: string;
  poolCreatedAt: number | null;
  ageMinutes: number | null;
  priceUsd: number;
  priceChange: { m5: number; h1: number; h6: number; h24: number };
  volume: { m5: number; h1: number; h6: number; h24: number };
  liquidityUsd: number;
  fdvUsd: number;
  marketCapUsd: number;
  txns5m: { buys: number; sells: number };
  txns1h: { buys: number; sells: number };
  txns24h: { buys: number; sells: number };
  buyPressurePct: number;
  icon: string;
  poolCategory: 'trending' | 'new';
  coingeckoUrl: string;
}

export interface CoinGeckoTokenizedStock {
  id: string;
  symbol: string;
  baseTicker: string;
  name: string;
  priceUsd: number;
  change1h: number;
  change24h: number;
  change7d: number;
  volume24h: number;
  marketCap: number;
  image: string;
  mint: string | null;
  tradeSymbol: string;
  solanaTradable: boolean;
  source: string;
}

export interface CoinGeckoOhlcvBar {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

function getApiKey(): string {
  return (process.env.COINGECKO_API_KEY ?? '').trim();
}

export function getCoinGeckoTier(): 'coingecko-analyst-pro' | 'coingecko-public-fallback' {
  return getApiKey() ? 'coingecko-analyst-pro' : 'coingecko-public-fallback';
}

async function cgFetchJson<T>(
  proPath: string,
  publicFallbackUrl?: string,
  timeoutMs = 3_500,
): Promise<{ data: T; apiTier: 'coingecko-analyst-pro' | 'coingecko-public-fallback' }> {
  const key = getApiKey();
  if (key) {
    try {
      const res = await fetch(`${CG_PRO_BASE}${proPath}`, {
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          accept: 'application/json',
          'x-cg-pro-api-key': key,
          'user-agent': 'foldexc-coingecko-analyst/1.0 (+https://foldexc.xyz)',
        },
      });
      if (res.ok) {
        return { data: (await res.json()) as T, apiTier: 'coingecko-analyst-pro' };
      }
    } catch {
      // Fall through to public fallback if Pro endpoint times out or rate-limits
    }
  }

  const fallback = publicFallbackUrl ?? `${CG_PUBLIC_BASE}${proPath}`;
  const res = await fetch(fallback, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      accept: 'application/json',
      'user-agent': 'foldexc-coingecko-analyst/1.0 (+https://foldexc.xyz)',
    },
  });
  if (!res.ok) {
    throw new Error(`CoinGecko upstream HTTP ${res.status}`);
  }
  return { data: (await res.json()) as T, apiTier: 'coingecko-public-fallback' };
}

/* ── Caches ─────────────────────────────────────────────────────────────────── */

const POOLS_TTL_MS = 15_000;
let poolsCache: {
  at: number;
  pools: CoinGeckoLongTailPool[];
  apiTier: 'coingecko-analyst-pro' | 'coingecko-public-fallback';
} | null = null;
let poolsInFlight: Promise<{
  pools: CoinGeckoLongTailPool[];
  apiTier: 'coingecko-analyst-pro' | 'coingecko-public-fallback';
}> | null = null;

const STOCKS_TTL_MS = 20_000;
let stocksCache: {
  at: number;
  stocks: CoinGeckoTokenizedStock[];
  apiTier: 'coingecko-analyst-pro' | 'coingecko-public-fallback';
} | null = null;
let stocksInFlight: Promise<{
  stocks: CoinGeckoTokenizedStock[];
  apiTier: 'coingecko-analyst-pro' | 'coingecko-public-fallback';
}> | null = null;

const OHLCV_TTL_MS = 10_000;
const ohlcvCache = new Map<
  string,
  {
    at: number;
    series: CoinGeckoOhlcvBar[];
    apiTier: 'coingecko-analyst-pro' | 'coingecko-public-fallback';
  }
>();

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function parseIncludedTokens(included: unknown): Map<string, { address: string; symbol: string; name: string; imageUrl: string }> {
  const map = new Map<string, { address: string; symbol: string; name: string; imageUrl: string }>();
  if (!Array.isArray(included)) return map;
  for (const item of included) {
    const rec = item as { id?: string; type?: string; attributes?: Record<string, unknown> };
    if (rec?.type !== 'token' || !rec.id) continue;
    const attr = rec.attributes ?? {};
    map.set(rec.id, {
      address: String(attr.address ?? rec.id.replace(/^solana_/, '')),
      symbol: String(attr.symbol ?? '').trim(),
      name: String(attr.name ?? '').trim(),
      imageUrl: String(attr.image_url ?? '').trim(),
    });
  }
  return map;
}

function normalizeOnchainPool(
  raw: Record<string, unknown>,
  tokensMap: Map<string, { address: string; symbol: string; name: string; imageUrl: string }>,
  poolCategory: 'trending' | 'new',
): CoinGeckoLongTailPool | null {
  const attr = (raw.attributes ?? {}) as Record<string, unknown>;
  const rel = (raw.relationships ?? {}) as Record<string, { data?: { id?: string } }>;
  const poolAddress = String(attr.address ?? raw.id ?? '').replace(/^solana_/, '').trim();
  if (!poolAddress) return null;

  const baseId = rel.base_token?.data?.id ?? '';
  const quoteId = rel.quote_token?.data?.id ?? '';
  const dexRaw = rel.dex?.data?.id ?? 'solana';
  const baseTok = tokensMap.get(baseId);
  const quoteTok = tokensMap.get(quoteId);

  const rawName = String(attr.name ?? '').trim();
  const [leftSym, rightSym] = rawName.split('/').map((s) => s.trim());
  const symbol = (baseTok?.symbol || leftSym || poolAddress.slice(0, 6)).toUpperCase();
  const quoteSymbol = (quoteTok?.symbol || rightSym || 'SOL').toUpperCase();
  const name = baseTok?.name || symbol;
  const baseMint = baseTok?.address || baseId.replace(/^solana_/, '');

  const createdStr = attr.pool_created_at ? String(attr.pool_created_at) : '';
  const createdMs = createdStr ? Date.parse(createdStr) : NaN;
  const poolCreatedAt = Number.isFinite(createdMs) ? createdMs : null;
  const ageMinutes = poolCreatedAt ? Math.max(1, Math.floor((Date.now() - poolCreatedAt) / 60_000)) : null;

  const pc = (attr.price_change_percentage ?? {}) as Record<string, unknown>;
  const vol = (attr.volume_usd ?? {}) as Record<string, unknown>;
  const txns = (attr.transactions ?? {}) as Record<string, { buys?: unknown; sells?: unknown }>;

  const m5 = { buys: num(txns.m5?.buys), sells: num(txns.m5?.sells) };
  const h1 = { buys: num(txns.h1?.buys), sells: num(txns.h1?.sells) };
  const h24 = { buys: num(txns.h24?.buys), sells: num(txns.h24?.sells) };
  const total24 = h24.buys + h24.sells;
  const buyPressurePct = total24 > 0 ? Number(((h24.buys / total24) * 100).toFixed(1)) : 50;

  return {
    poolAddress,
    symbol,
    name,
    baseMint,
    quoteSymbol,
    dexId: String(dexRaw).toLowerCase(),
    poolCreatedAt,
    ageMinutes,
    priceUsd: num(attr.base_token_price_usd),
    priceChange: {
      m5: num(pc.m5),
      h1: num(pc.h1),
      h6: num(pc.h6),
      h24: num(pc.h24),
    },
    volume: {
      m5: num(vol.m5),
      h1: num(vol.h1),
      h6: num(vol.h6),
      h24: num(vol.h24),
    },
    liquidityUsd: num(attr.reserve_in_usd),
    fdvUsd: num(attr.fdv_usd),
    marketCapUsd: num(attr.market_cap_usd) || num(attr.fdv_usd),
    txns5m: m5,
    txns1h: h1,
    txns24h: h24,
    buyPressurePct,
    icon: baseTok?.imageUrl && !baseTok.imageUrl.includes('missing.png') ? baseTok.imageUrl : '',
    poolCategory,
    coingeckoUrl: `https://www.geckoterminal.com/solana/pools/${poolAddress}`,
  };
}

export async function fetchCoinGeckoLongTailPools(opts?: {
  mode?: 'trending' | 'new' | 'all';
  minLiquidityUsd?: number;
  minVolume24hUsd?: number;
  maxAgeHours?: number;
  limit?: number;
}): Promise<{
  pools: CoinGeckoLongTailPool[];
  apiTier: 'coingecko-analyst-pro' | 'coingecko-public-fallback';
  updatedAt: number;
}> {
  const mode = opts?.mode ?? 'all';
  const minLiq = opts?.minLiquidityUsd ?? 0;
  const minVol = opts?.minVolume24hUsd ?? 0;
  const maxAgeHours = opts?.maxAgeHours ?? 0;
  const limit = opts?.limit ?? 40;

  let basePools: CoinGeckoLongTailPool[] = [];
  let apiTier: 'coingecko-analyst-pro' | 'coingecko-public-fallback' = getCoinGeckoTier();

  if (poolsCache && Date.now() - poolsCache.at < POOLS_TTL_MS) {
    basePools = poolsCache.pools;
    apiTier = poolsCache.apiTier;
  } else {
    if (!poolsInFlight) {
      poolsInFlight = (async () => {
        try {
          const [trendRes, newRes] = await Promise.allSettled([
            cgFetchJson<{ data?: Array<Record<string, unknown>>; included?: unknown[] }>(
              '/onchain/networks/solana/trending_pools?include=base_token,quote_token,dex&page=1',
              `${GT_PUBLIC_BASE}/networks/solana/trending_pools?include=base_token,quote_token,dex&page=1`,
              4_000,
            ),
            cgFetchJson<{ data?: Array<Record<string, unknown>>; included?: unknown[] }>(
              '/onchain/networks/solana/new_pools?include=base_token,quote_token,dex&page=1',
              `${GT_PUBLIC_BASE}/networks/solana/new_pools?include=base_token,quote_token,dex&page=1`,
              4_000,
            ),
          ]);

          const byPool = new Map<string, CoinGeckoLongTailPool>();
          let tier: 'coingecko-analyst-pro' | 'coingecko-public-fallback' = getCoinGeckoTier();

          const ingest = (
            res: PromiseSettledResult<{
              data: { data?: Array<Record<string, unknown>>; included?: unknown[] };
              apiTier: 'coingecko-analyst-pro' | 'coingecko-public-fallback';
            }>,
            cat: 'trending' | 'new',
          ) => {
            if (res.status !== 'fulfilled') return;
            tier = res.value.apiTier;
            const tokMap = parseIncludedTokens(res.value.data?.included);
            for (const raw of res.value.data?.data ?? []) {
              const norm = normalizeOnchainPool(raw, tokMap, cat);
              if (norm && !byPool.has(norm.poolAddress)) {
                byPool.set(norm.poolAddress, norm);
              }
            }
          };

          ingest(trendRes, 'trending');
          ingest(newRes, 'new');

          const list = Array.from(byPool.values()).sort((a, b) => b.volume.h24 - a.volume.h24);
          if (list.length > 0) {
            poolsCache = { at: Date.now(), pools: list, apiTier: tier };
          }
          return { pools: list.length > 0 ? list : (poolsCache?.pools ?? []), apiTier: tier };
        } finally {
          poolsInFlight = null;
        }
      })();
    }
    const loaded = await poolsInFlight;
    basePools = loaded.pools;
    apiTier = loaded.apiTier;
  }

  let filtered = basePools;
  if (mode === 'trending' || mode === 'new') {
    filtered = filtered.filter((p) => p.poolCategory === mode);
  }
  if (minLiq > 0) {
    filtered = filtered.filter((p) => p.liquidityUsd >= minLiq);
  }
  if (minVol > 0) {
    filtered = filtered.filter((p) => p.volume.h24 >= minVol);
  }
  if (maxAgeHours > 0) {
    const maxMins = maxAgeHours * 60;
    filtered = filtered.filter((p) => p.ageMinutes !== null && p.ageMinutes <= maxMins);
  }

  return {
    pools: filtered.slice(0, limit),
    apiTier,
    updatedAt: Date.now(),
  };
}

export async function fetchCoinGeckoPoolOhlcv(
  poolAddress: string,
  timeframe: '15m' | '1h' | '4h' | '1d' = '1h',
): Promise<{
  pairAddress: string;
  timeframe: '15m' | '1h' | '4h' | '1d';
  source: string;
  apiTier: 'coingecko-analyst-pro' | 'coingecko-public-fallback';
  series: CoinGeckoOhlcvBar[];
  updatedAt: number;
}> {
  const cleanPool = poolAddress.trim();
  const key = `${cleanPool}:${timeframe}`;
  const cached = ohlcvCache.get(key);
  if (cached && Date.now() - cached.at < OHLCV_TTL_MS) {
    return {
      pairAddress: cleanPool,
      timeframe,
      source: cached.series.length >= 2 ? cached.apiTier : 'empty',
      apiTier: cached.apiTier,
      series: cached.series,
      updatedAt: cached.at,
    };
  }

  const tfMap: Record<string, { tf: string; agg: number }> = {
    '15m': { tf: 'minute', agg: 15 },
    '1h': { tf: 'hour', agg: 1 },
    '4h': { tf: 'hour', agg: 4 },
    '1d': { tf: 'day', agg: 1 },
  };
  const cfg = tfMap[timeframe] ?? tfMap['1h'];

  let series: CoinGeckoOhlcvBar[] = [];
  let apiTier = getCoinGeckoTier();

  if (cleanPool) {
    try {
      const path = `/onchain/networks/solana/pools/${encodeURIComponent(cleanPool)}/ohlcv/${cfg.tf}?aggregate=${cfg.agg}&limit=240`;
      const res = await cgFetchJson<{ data?: { attributes?: { ohlcv_list?: unknown[][] } } }>(
        path,
        `${GT_PUBLIC_BASE}/networks/solana/pools/${encodeURIComponent(cleanPool)}/ohlcv/${cfg.tf}?aggregate=${cfg.agg}&limit=240`,
        2_500,
      );
      apiTier = res.apiTier;
      const list = res.data?.data?.attributes?.ohlcv_list;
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
      series = [];
    }
  }

  ohlcvCache.set(key, { at: Date.now(), series, apiTier });
  return {
    pairAddress: cleanPool,
    timeframe,
    source: series.length >= 2 ? apiTier : 'empty',
    apiTier,
    series,
    updatedAt: Date.now(),
  };
}

export async function fetchCoinGeckoTokenizedStocks(): Promise<{
  stocks: CoinGeckoTokenizedStock[];
  apiTier: 'coingecko-analyst-pro' | 'coingecko-public-fallback';
  updatedAt: number;
}> {
  if (stocksCache && Date.now() - stocksCache.at < STOCKS_TTL_MS) {
    return {
      stocks: stocksCache.stocks,
      apiTier: stocksCache.apiTier,
      updatedAt: stocksCache.at,
    };
  }
  if (stocksInFlight) {
    const r = await stocksInFlight;
    return { ...r, updatedAt: Date.now() };
  }

  stocksInFlight = (async () => {
    try {
      const solanaEquities = ALL_ASSETS.filter(
        (a) => a.category === 'stonk' || /x$/i.test(a.symbol),
      );
      const mintByBase = new Map<string, { mint: string; symbol: string; name: string }>();
      for (const a of solanaEquities) {
        const base = a.symbol.replace(/x$/i, '').toUpperCase();
        if (a.mint) {
          mintByBase.set(base, { mint: a.mint, symbol: a.symbol, name: a.name });
        }
      }

      const marketPath =
        '/coins/markets?vs_currency=usd&category=tokenized-stock&order=market_cap_desc&per_page=50&page=1&sparkline=false&price_change_percentage=1h,24h,7d';
      const { data: rows, apiTier } = await cgFetchJson<Array<Record<string, unknown>>>(
        marketPath,
        `${CG_PUBLIC_BASE}${marketPath}`,
        4_500,
      ).catch(() => ({ data: [] as Array<Record<string, unknown>>, apiTier: getCoinGeckoTier() }));

      const merged = new Map<string, CoinGeckoTokenizedStock>();

      for (const r of Array.isArray(rows) ? rows : []) {
        const rawSym = String(r.symbol ?? '').trim().toUpperCase();
        if (!rawSym) continue;
        const baseTicker = rawSym.replace(/X$/i, '');
        const solMatch = mintByBase.get(baseTicker);
        const priceUsd = num(r.current_price);
        if (priceUsd <= 0) continue;

        const displaySym = solMatch?.symbol ?? rawSym;
        merged.set(displaySym, {
          id: String(r.id ?? rawSym.toLowerCase()),
          symbol: displaySym,
          baseTicker,
          name: String(r.name ?? solMatch?.name ?? displaySym),
          priceUsd,
          change1h: num(r.price_change_percentage_1h_in_currency),
          change24h: num(r.price_change_percentage_24h_in_currency ?? r.price_change_percentage_24h),
          change7d: num(r.price_change_percentage_7d_in_currency),
          volume24h: num(r.total_volume),
          marketCap: num(r.market_cap),
          image: String(r.image ?? ''),
          mint: solMatch?.mint ?? null,
          tradeSymbol: solMatch?.symbol ?? rawSym,
          solanaTradable: Boolean(solMatch),
          source: apiTier,
        });
      }

      // Ensure flagship Solana xStocks are present even if CoinGecko pagination omits any
      for (const a of solanaEquities.slice(0, 16)) {
        if (!merged.has(a.symbol) && !merged.has(a.symbol.replace(/x$/i, ''))) {
          merged.set(a.symbol, {
            id: a.symbol.toLowerCase(),
            symbol: a.symbol,
            baseTicker: a.symbol.replace(/x$/i, '').toUpperCase(),
            name: a.name,
            priceUsd: 0,
            change1h: 0,
            change24h: 0,
            change7d: 0,
            volume24h: 0,
            marketCap: 0,
            image: `https://assets.parqet.com/logos/symbol/${a.symbol.replace(/x$/i, '').toUpperCase()}?format=png`,
            mint: a.mint ?? null,
            tradeSymbol: a.symbol,
            solanaTradable: true,
            source: 'solana-xstocks-registry',
          });
        }
      }

      const stocks = Array.from(merged.values())
        .filter((s) => s.priceUsd > 0 || s.solanaTradable)
        .sort((a, b) => {
          if (a.solanaTradable !== b.solanaTradable) return a.solanaTradable ? -1 : 1;
          return b.marketCap - a.marketCap;
        });

      if (stocks.length > 0) {
        stocksCache = { at: Date.now(), stocks, apiTier };
      }
      return {
        stocks: stocks.length > 0 ? stocks : (stocksCache?.stocks ?? []),
        apiTier,
      };
    } finally {
      stocksInFlight = null;
    }
  })();

  const result = await stocksInFlight;
  return { ...result, updatedAt: Date.now() };
}
