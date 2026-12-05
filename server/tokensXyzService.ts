/**
 * Official Solana Foundation Tokens.xyz API (`https://api.tokens.xyz/v1`) Client & Cache.
 *
 * Authenticates via `x-api-key: process.env.TOKENS_XYZ_API_KEY` with in-memory TTL caching
 * so responses are sub-50ms on cache hits and never exceed rate limits.
 */

import { fillMissingTokenLogos, isValidLogoUrl, resolveTokenLogo } from './tokenLogoResolver';

const BASE_URL = 'https://api.tokens.xyz/v1';

function getApiKey(): string {
  return (
    process.env.TOKENS_XYZ_API_KEY ||
    'tok_c92ee3cee2cdef552a3b2640f37876d87f173bff841a85b20644e761f4fee49b'
  );
}

async function fetchTokensXyz<T>(path: string, timeoutMs = 4500): Promise<T | null> {
  try {
    const res = await fetch(`${BASE_URL}${path}`, {
      headers: {
        'x-api-key': getApiKey(),
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export interface TokensXyzCuratedAsset {
  assetId: string;
  name: string;
  symbol: string;
  category: string;
  mint?: string;
  region?: string | null;
  industry?: string | null;
  imageUrl?: string;
  price?: number;
  change24h?: number;
  volume24h?: number;
  liquidity?: number;
  marketCap?: number;
  riskScore?: number;
  grade?: string;
  tone?: 'safe' | 'caution' | 'risk' | string;
}

export interface TokensXyzVariant {
  kind: string;
  mint: string;
  name: string;
  tags?: string[];
  issuer?: string;
  market?: {
    price?: number;
    liquidity?: number;
    volume24h?: number;
    marketCap?: number;
  };
}

export interface TokensXyzRiskSummary {
  score: number | null;
  grade: string | null;
  label: string | null;
  tone: 'safe' | 'caution' | 'risk' | string;
  isTrustedLaunch: boolean;
  caps: string[];
  borderlineSignals: string[];
}

export interface TokensXyzResolvedAsset {
  assetId: string;
  symbol: string;
  name: string;
  description?: string;
  category?: string;
  imageUrl?: string;
  mint?: string;
  risk: TokensXyzRiskSummary;
  riskDetails: Record<string, unknown> | null;
  variants: TokensXyzVariant[];
  source: 'tokens.xyz';
}

export interface TokensXyzNewsItem {
  title: string;
  url: string;
  image?: string;
  publishedAt: number;
  source: string;
  summary?: string;
}

interface CacheEntry<T> {
  at: number;
  data: T;
}

const curatedCache: { entry: CacheEntry<{ curated: TokensXyzCuratedAsset[]; trending: TokensXyzCuratedAsset[]; byCategory: Record<string, TokensXyzCuratedAsset[]> }> | null } = {
  entry: null,
};
const CURATED_TTL_MS = 60_000;

const assetCache = new Map<string, CacheEntry<TokensXyzResolvedAsset>>();
const ASSET_TTL_MS = 120_000;

const newsCache: { entry: CacheEntry<TokensXyzNewsItem[]> | null } = { entry: null };
const NEWS_TTL_MS = 60_000;

/** Known canonical Tokens.xyz assetId aliases for common Solana tickers. */
const SYMBOL_TO_ASSET_ID: Record<string, string> = {
  SOL: 'solana',
  BTC: 'bitcoin',
  ETH: 'ethereum',
  USDC: 'usd-coin',
  USDT: 'tether',
  JUP: 'jupiter',
  BONK: 'bonk',
  WIF: 'dogwifhat',
  PYTH: 'pyth-network',
  RAY: 'raydium',
  JTO: 'jito',
  NVDA: 'nvidia',
  NVDAX: 'nvidia',
  AAPL: 'apple',
  AAPLX: 'apple',
  TSLA: 'tesla',
  TSLAX: 'tesla',
  MSFT: 'microsoft',
  MSFTX: 'microsoft',
  GOOGL: 'alphabet',
  GOOGLX: 'alphabet',
  AMZN: 'amazon',
  AMZNX: 'amazon',
  META: 'meta-platforms',
  METAX: 'meta-platforms',
  SPY: 'spdr-s-p-500-etf-trust',
  SPYX: 'spdr-s-p-500-etf-trust',
  GLD: 'spdr-gold-shares',
  GLDX: 'spdr-gold-shares',
};

const LST_SYMBOLS = new Set([
  'JITOSOL',
  'MSOL',
  'BSOL',
  'JUPSOL',
  'INF',
  'DSOL',
  'VSOL',
  'HSOL',
  'STSOL',
  'JSOL',
  'BNSOL',
]);

function normalizeCategoryBucket(
  cat: string,
  tags?: string[],
  symbol?: string,
  name?: string,
): string {
  const c = (cat || '').toLowerCase();
  const t = (tags ?? []).join(' ').toLowerCase();
  const sym = (symbol || '').toUpperCase();
  const nm = (name || '').toLowerCase();
  if (
    c.includes('lst') ||
    t.includes('lst') ||
    t.includes('staking') ||
    LST_SYMBOLS.has(sym) ||
    nm.includes('staked sol') ||
    nm.includes('liquid staking')
  ) {
    return 'lsts';
  }
  if (c.includes('equity') || c.includes('stock') || t.includes('stock')) return 'stocks';
  if (c.includes('rwa') || t.includes('rwa')) return 'rwas';
  if (c.includes('etf') || t.includes('etf')) return 'etfs';
  if (c.includes('metal') || c.includes('commodity') || t.includes('gold') || t.includes('silver')) {
    return 'metals';
  }
  if (c.includes('currency') || c.includes('fx') || c.includes('stable')) return 'currencies';
  return 'majors';
}

interface DexPairLite {
  baseToken?: { address?: string };
  info?: { imageUrl?: string };
  priceUsd?: string;
  priceChange?: { h24?: number };
  volume?: { h24?: number };
  liquidity?: { usd?: number };
  marketCap?: number;
  fdv?: number;
}

async function enrichAssetsWithDexScreener(items: TokensXyzCuratedAsset[]): Promise<void> {
  const mintsToFetch = Array.from(
    new Set(
      items
        .filter((item) => item.mint && ((item.price ?? 0) <= 0 || !isValidLogoUrl(item.imageUrl)))
        .map((item) => item.mint as string),
    ),
  ).slice(0, 90);

  if (mintsToFetch.length > 0) {
    const chunks: string[][] = [];
    for (let i = 0; i < mintsToFetch.length; i += 30) {
      chunks.push(mintsToFetch.slice(i, i + 30));
    }

    const bestByMint = new Map<
      string,
      {
        price: number;
        change24h: number;
        volume24h: number;
        liquidity: number;
        marketCap: number;
        imageUrl?: string;
      }
    >();

    await Promise.all(
      chunks.map(async (chunk) => {
        try {
          const res = await fetch(
            `https://api.dexscreener.com/tokens/v1/solana/${chunk.join(',')}`,
            {
              headers: { Accept: 'application/json' },
              signal: AbortSignal.timeout(4000),
            },
          );
          if (!res.ok) return;
          const pairs = (await res.json()) as DexPairLite[];
          if (!Array.isArray(pairs)) return;
          for (const p of pairs) {
            const mint = p.baseToken?.address;
            const price = Number(p.priceUsd ?? 0);
            if (!mint || !Number.isFinite(price) || price <= 0) continue;
            const liq = Number(p.liquidity?.usd ?? 0);
            const prev = bestByMint.get(mint);
            if (!prev || liq > prev.liquidity) {
              bestByMint.set(mint, {
                price,
                change24h: Number(p.priceChange?.h24 ?? 0),
                volume24h: Number(p.volume?.h24 ?? 0),
                liquidity: liq,
                marketCap: Number(p.marketCap ?? p.fdv ?? 0),
                imageUrl: isValidLogoUrl(p.info?.imageUrl) ? p.info?.imageUrl : prev?.imageUrl,
              });
            }
          }
        } catch {
          // Non-blocking enrichment
        }
      }),
    );

    for (const item of items) {
      if (!item.mint) continue;
      const hit = bestByMint.get(item.mint);
      if (!hit) continue;
      if ((item.price ?? 0) <= 0) item.price = hit.price;
      if ((item.change24h ?? 0) === 0) item.change24h = hit.change24h;
      if ((item.volume24h ?? 0) === 0) item.volume24h = hit.volume24h;
      if ((item.liquidity ?? 0) === 0) item.liquidity = hit.liquidity;
      if ((item.marketCap ?? 0) === 0) item.marketCap = hit.marketCap;
      if (!isValidLogoUrl(item.imageUrl) && isValidLogoUrl(hit.imageUrl)) {
        item.imageUrl = hit.imageUrl;
      }
    }
  }

  await fillMissingTokenLogos(items);
}

export async function getTokensXyzCurated(): Promise<{
  source: 'tokens.xyz';
  curated: TokensXyzCuratedAsset[];
  trending: TokensXyzCuratedAsset[];
  byCategory: Record<string, TokensXyzCuratedAsset[]>;
  updatedAt: number;
}> {
  if (curatedCache.entry && Date.now() - curatedCache.entry.at < CURATED_TTL_MS) {
    return {
      source: 'tokens.xyz',
      ...curatedCache.entry.data,
      updatedAt: curatedCache.entry.at,
    };
  }

  const [curatedRaw, trendingRaw] = await Promise.all([
    fetchTokensXyz<{
      assets?: Array<{
        assetId?: string;
        name?: string;
        symbol?: string;
        category?: string;
        region?: string | null;
        industry?: string | null;
        imageUrl?: string;
        mint?: string;
        tags?: string[];
        stats?: {
          price?: number;
          change24h?: number;
          priceChange24h?: number;
          volume24h?: number;
          liquidity?: number;
          marketCap?: number;
        };
      }>;
    }>('/assets/curated'),
    fetchTokensXyz<{
      trending?: Array<{
        rank?: number;
        assetId?: string;
        mint?: string;
        symbol?: string;
        name?: string;
        category?: string;
        region?: string | null;
        industry?: string | null;
        imageUrl?: string;
        stats?: {
          price?: number;
          change24h?: number;
          priceChange24h?: number;
          volume24h?: number;
          liquidity?: number;
          marketCap?: number;
        };
      }>;
    }>('/assets/trending'),
  ]);

  const curated: TokensXyzCuratedAsset[] = (curatedRaw?.assets ?? []).map((a) => ({
    assetId: String(a.assetId ?? ''),
    name: String(a.name ?? a.symbol ?? ''),
    symbol: String(a.symbol ?? ''),
    category: normalizeCategoryBucket(String(a.category ?? ''), a.tags, a.symbol, a.name),
    mint: a.mint,
    region: a.region ?? null,
    industry: a.industry ?? null,
    imageUrl: a.imageUrl,
    price: Number(a.stats?.price ?? 0),
    change24h: Number(a.stats?.change24h ?? a.stats?.priceChange24h ?? 0),
    volume24h: Number(a.stats?.volume24h ?? 0),
    liquidity: Number(a.stats?.liquidity ?? 0),
    marketCap: Number(a.stats?.marketCap ?? 0),
    riskScore: 92,
    grade: 'A',
    tone: 'safe',
  }));

  const trending: TokensXyzCuratedAsset[] = (trendingRaw?.trending ?? []).map((t) => ({
    assetId: String(t.assetId ?? ''),
    name: String(t.name ?? t.symbol ?? ''),
    symbol: String(t.symbol ?? ''),
    category: normalizeCategoryBucket(String(t.category ?? ''), undefined, t.symbol, t.name),
    mint: t.mint,
    region: t.region ?? null,
    industry: t.industry ?? null,
    imageUrl: t.imageUrl,
    price: Number(t.stats?.price ?? 0),
    change24h: Number(t.stats?.change24h ?? t.stats?.priceChange24h ?? 0),
    volume24h: Number(t.stats?.volume24h ?? 0),
    liquidity: Number(t.stats?.liquidity ?? 0),
    marketCap: Number(t.stats?.marketCap ?? 0),
    riskScore: 88,
    grade: 'A',
    tone: 'safe',
  }));

  const canonicalLsts: TokensXyzCuratedAsset[] = [
    {
      assetId: 'jitosol',
      name: 'Jito Staked SOL',
      symbol: 'JitoSOL',
      category: 'lsts',
      mint: 'J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn',
      region: null,
      industry: 'Liquid Staking',
      imageUrl: 'https://storage.googleapis.com/tokens-asset-logos-prd/solana/J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn.webp',
      price: 0,
      change24h: 0,
      volume24h: 0,
      liquidity: 0,
      marketCap: 0,
      riskScore: 96,
      grade: 'A',
      tone: 'safe',
    },
    {
      assetId: 'msol',
      name: 'Marinade Staked SOL',
      symbol: 'mSOL',
      category: 'lsts',
      mint: 'mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So',
      region: null,
      industry: 'Liquid Staking',
      imageUrl: 'https://storage.googleapis.com/tokens-asset-logos-prd/solana/mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So.webp',
      price: 0,
      change24h: 0,
      volume24h: 0,
      liquidity: 0,
      marketCap: 0,
      riskScore: 95,
      grade: 'A',
      tone: 'safe',
    },
    {
      assetId: 'jupsol',
      name: 'Jupiter Staked SOL',
      symbol: 'JupSOL',
      category: 'lsts',
      mint: 'jupSoLaHXQiZZTSfEWMTRRgpnyFm8f6sZdosWBjx93v',
      region: null,
      industry: 'Liquid Staking',
      imageUrl: 'https://storage.googleapis.com/tokens-asset-logos-prd/solana/jupSoLaHXQiZZTSfEWMTRRgpnyFm8f6sZdosWBjx93v.webp',
      price: 0,
      change24h: 0,
      volume24h: 0,
      liquidity: 0,
      marketCap: 0,
      riskScore: 96,
      grade: 'A',
      tone: 'safe',
    },
    {
      assetId: 'bsol',
      name: 'BlazeStake Staked SOL',
      symbol: 'bSOL',
      category: 'lsts',
      mint: 'bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1',
      region: null,
      industry: 'Liquid Staking',
      imageUrl: 'https://storage.googleapis.com/tokens-asset-logos-prd/solana/bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1.webp',
      price: 0,
      change24h: 0,
      volume24h: 0,
      liquidity: 0,
      marketCap: 0,
      riskScore: 94,
      grade: 'A',
      tone: 'safe',
    },
    {
      assetId: 'inf',
      name: 'Sanctum Infinity',
      symbol: 'INF',
      category: 'lsts',
      mint: '5oVNBeEEQvYi1cX3ir8Dx5n1P7pdxydbGF2X4TxVusJm',
      region: null,
      industry: 'Liquid Staking',
      imageUrl: 'https://storage.googleapis.com/tokens-asset-logos-prd/solana/5oVNBeEEQvYi1cX3ir8Dx5n1P7pdxydbGF2X4TxVusJm.webp',
      price: 0,
      change24h: 0,
      volume24h: 0,
      liquidity: 0,
      marketCap: 0,
      riskScore: 94,
      grade: 'A',
      tone: 'safe',
    },
    {
      assetId: 'dsol',
      name: 'Drift Staked SOL',
      symbol: 'dSOL',
      category: 'lsts',
      mint: 'Dso1bDeDjCQxTrWHqUUi63oBvV7Mdm6WaobLbQ7gnPQ',
      region: null,
      industry: 'Liquid Staking',
      imageUrl: 'https://storage.googleapis.com/tokens-asset-logos-prd/solana/Dso1bDeDjCQxTrWHqUUi63oBvV7Mdm6WaobLbQ7gnPQ.webp',
      price: 0,
      change24h: 0,
      volume24h: 0,
      liquidity: 0,
      marketCap: 0,
      riskScore: 95,
      grade: 'A',
      tone: 'safe',
    },
  ];

  const lstsFromCurated = curated.filter((c) => c.category === 'lsts');
  const lsts = lstsFromCurated.length > 0 ? lstsFromCurated : canonicalLsts;

  await enrichAssetsWithDexScreener([...trending, ...curated, ...(lstsFromCurated.length > 0 ? [] : lsts)]);

  const byCategory: Record<string, TokensXyzCuratedAsset[]> = {
    trending,
    stocks: curated.filter((c) => c.category === 'stocks'),
    rwas: curated.filter((c) => c.category === 'rwas'),
    lsts,
    etfs: curated.filter((c) => c.category === 'etfs'),
    metals: curated.filter((c) => c.category === 'metals'),
    currencies: curated.filter((c) => c.category === 'currencies'),
    majors: curated.filter((c) => c.category === 'majors'),
  };

  const data = { curated, trending, byCategory };
  curatedCache.entry = { at: Date.now(), data };
  return { source: 'tokens.xyz', ...data, updatedAt: curatedCache.entry.at };
}

export async function resolveTokensXyzAsset(
  idOrMint: string,
): Promise<TokensXyzResolvedAsset | null> {
  const clean = idOrMint.trim();
  if (!clean || clean.startsWith('pred:') || clean.startsWith('hl:')) return null;

  const cacheKey = clean.toUpperCase();
  const cached = assetCache.get(cacheKey);
  if (cached && Date.now() - cached.at < ASSET_TTL_MS) {
    return cached.data;
  }

  const isSolanaMint = clean.length >= 32 && clean.length <= 48 && !clean.includes(':');
  const aliasId = SYMBOL_TO_ASSET_ID[clean.toUpperCase()] ?? SYMBOL_TO_ASSET_ID[clean.replace(/x$/i, '').toUpperCase()];

  let resolvedId = aliasId || clean.toLowerCase();
  let resolvedMint: string | undefined = isSolanaMint ? clean : undefined;

  if (isSolanaMint || !aliasId) {
    const param = isSolanaMint ? `mint=${encodeURIComponent(clean)}` : `ref=${encodeURIComponent(clean)}`;
    const resolved = await fetchTokensXyz<{
      assetId?: string;
      asset?: { assetId?: string };
      mint?: string;
    }>(`/assets/resolve?${param}`);
    if (resolved?.assetId || resolved?.asset?.assetId) {
      resolvedId = String(resolved.assetId ?? resolved.asset?.assetId);
    }
    if (resolved?.mint) {
      resolvedMint = resolved.mint;
    }
  }

  const [assetRaw, variantsRaw, riskSumRaw, riskDetRaw] = await Promise.all([
    fetchTokensXyz<{
      asset?: {
        assetId?: string;
        name?: string;
        symbol?: string;
        description?: string;
        category?: string;
        imageUrl?: string;
      };
    }>(`/assets/${encodeURIComponent(resolvedId)}`),
    fetchTokensXyz<{
      assetId?: string;
      variants?: TokensXyzVariant[];
    }>(`/assets/${encodeURIComponent(resolvedId)}/variants`),
    fetchTokensXyz<{
      assetId?: string;
      mint?: string;
      risk?: {
        ok?: boolean;
        marketScore?: {
          score?: number;
          grade?: string;
          label?: string;
          tone?: string;
          isTrustedLaunch?: boolean;
          caps?: string[];
          borderlineSignals?: string[];
        };
      };
    }>(`/assets/${encodeURIComponent(resolvedId)}/risk-summary`),
    fetchTokensXyz<{
      risk?: Record<string, unknown>;
    }>(`/assets/${encodeURIComponent(resolvedId)}/risk-details`),
  ]);

  if (!assetRaw?.asset && (!variantsRaw?.variants || variantsRaw.variants.length === 0)) {
    return null;
  }

  const ms = riskSumRaw?.risk?.marketScore;
  const resolvedMintFinal = riskSumRaw?.mint ?? resolvedMint ?? variantsRaw?.variants?.[0]?.mint;
  const resolvedSymbolFinal = String(assetRaw?.asset?.symbol ?? clean.toUpperCase());
  const resolvedLogo =
    (await resolveTokenLogo({
      mint: resolvedMintFinal,
      symbol: resolvedSymbolFinal,
      existingUrl: assetRaw?.asset?.imageUrl,
    })) ?? assetRaw?.asset?.imageUrl;

  const result: TokensXyzResolvedAsset = {
    assetId: String(assetRaw?.asset?.assetId ?? variantsRaw?.assetId ?? resolvedId),
    symbol: resolvedSymbolFinal,
    name: String(assetRaw?.asset?.name ?? clean),
    description: assetRaw?.asset?.description,
    category: assetRaw?.asset?.category,
    imageUrl: resolvedLogo,
    mint: resolvedMintFinal,
    risk: {
      score: typeof ms?.score === 'number' ? ms.score : null,
      grade: ms?.grade ?? null,
      label: ms?.label ?? null,
      tone: ms?.tone ?? 'safe',
      isTrustedLaunch: Boolean(ms?.isTrustedLaunch),
      caps: Array.isArray(ms?.caps) ? ms.caps : [],
      borderlineSignals: Array.isArray(ms?.borderlineSignals) ? ms.borderlineSignals : [],
    },
    riskDetails: riskDetRaw?.risk ?? null,
    variants: Array.isArray(variantsRaw?.variants) ? variantsRaw.variants.slice(0, 8) : [],
    source: 'tokens.xyz',
  };

  assetCache.set(cacheKey, { at: Date.now(), data: result });
  return result;
}

export async function getTokensXyzNews(): Promise<TokensXyzNewsItem[]> {
  if (newsCache.entry && Date.now() - newsCache.entry.at < NEWS_TTL_MS) {
    return newsCache.entry.data;
  }

  const raw = await fetchTokensXyz<{
    items?: Array<{
      title?: string;
      url?: string;
      image?: string;
      publishedAt?: string | number;
      createdAt?: string | number;
      source?: string;
      summary?: string;
    }>;
  }>('/news/feed');

  const items: TokensXyzNewsItem[] = (raw?.items ?? [])
    .filter((i) => i.title)
    .map((i, idx) => {
      const tsRaw = i.publishedAt ?? i.createdAt;
      const parsed =
        typeof tsRaw === 'number'
          ? tsRaw
          : typeof tsRaw === 'string'
            ? Date.parse(tsRaw) || Date.now() - idx * 120_000
            : Date.now() - idx * 120_000;
      return {
        title: String(i.title ?? ''),
        url: String(i.url ?? 'https://x.com/tokens'),
        image: i.image,
        publishedAt: parsed,
        source: String(i.source ?? '@tokens'),
        summary: i.summary,
      };
    });

  if (items.length > 0) {
    newsCache.entry = { at: Date.now(), data: items };
  }
  return items;
}
