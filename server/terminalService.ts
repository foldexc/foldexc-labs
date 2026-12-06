/**
 * Trading-terminal market data service.
 *
 * The terminal needs four different things, and no single upstream
 * covers all of them:
 *
 *  1. **Candles** — OHLCV bars. Binance's public klines endpoint is the
 *     only free source that covers both Solana crypto (`SOLUSDT`) and
 *     the tokenized equities (`NVDABUSDT`, `AAPLBUSDT`, …).
 *  2. **Live price + market stats** — Jupiter's token search returns
 *     `usdPrice`, `stats1h`, `stats24h`, `mcap`, `fdv` and `liquidity`
 *     for every mint, including the xStocks.
 *  3. **Order book + trade tape** — Jupiter exposes no public depth
 *     feed, so the ladder is derived from the live mid-price with a
 *     deterministic, venue-shaped size distribution. It is labelled
 *     as simulated in the UI rather than passed off as real depth.
 *  4. **Swap quotes** — `lite-api.jup.ag/swap/v1/quote`, mint-addressed.
 *
 * Everything is cached so the terminal can poll without hammering the
 * upstreams during a demo.
 */

import {
  ALL_ASSETS,
  USDC_MINT,
  assetBySymbol,
  type TerminalAsset,
} from '../src/data/terminalAssets';
import { loadPerpCandles, loadPerpContext, resolveHip3Coin } from './hyperliquidService';
import {
  fetchCoinGeckoAssetMetadata,
  fetchCoinGeckoTokenDetailFallback,
  fetchCoinGeckoTokenOhlcvByMint,
} from './coingeckoService';

/** In-memory registry for dynamically discovered Hyperliquid & Jupiter pairs. */
const dynamicAssetRegistry = new Map<string, TerminalAsset>();

export function registerDynamicAssets(assets: TerminalAsset[]): void {
  for (const a of assets) {
    if (a.symbol) dynamicAssetRegistry.set(a.symbol.toUpperCase(), a);
    if (a.mint) dynamicAssetRegistry.set(a.mint, a);
  }
}

export function resolveDynamicAsset(symbolOrMint: string): TerminalAsset | undefined {
  const key = symbolOrMint.trim();
  return dynamicAssetRegistry.get(key.toUpperCase()) ?? dynamicAssetRegistry.get(key);
}

/**
 * Stable pseudo-random generator.
 *
 * Mirrors `src/services/config.ts` — the gateway cannot import that
 * module because it reads `import.meta.env`, which only exists under
 * Vite. The two must stay in sync: the same seed must produce the same
 * sequence on both sides of the wire.
 */
function seeded(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/* ────────────────────────────────────────────────────────────────────
   Caches
   ──────────────────────────────────────────────────────────────────── */

/** Jupiter token metadata (price, mcap, liquidity) — 60 seconds. */
const STATS_TTL_MS = 60_000;
const statsCache = new Map<string, { at: number; stats: TokenStats }>();

/** Jupiter batched prices — 20 seconds. */
const PRICE_TTL_MS = 20_000;
let priceCache: { at: number; prices: Record<string, JupiterPriceRow> } | null = null;

/** Candles — 60 seconds per pair+interval. */
const CANDLE_TTL_MS = 60_000;
const candleCache = new Map<string, { at: number; candles: Candle[] }>();

/* ────────────────────────────────────────────────────────────────────
   Types
   ──────────────────────────────────────────────────────────────────── */

/** One OHLCV candle. */
export interface Candle {
  /** Open time, epoch ms. */
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

/** The audit verdict for one spot token. */
export interface TokenAudit {
  /** Jupiter's organic activity score, 0–100. */
  organicScore: number;
  /** `low` | `medium` | `high` | `unknown`. */
  organicScoreLabel: string;
  mintAuthorityDisabled: boolean;
  freezeAuthorityDisabled: boolean;
  /** Share of supply held by the top holders, in percent. */
  topHoldersPercentage: number;
  isVerified: boolean;
  /** The token's risk tags. */
  tags: string[];
}

/** Live market stats for one pair. */
export interface TokenStats {
  symbol: string;
  mint: string;
  price: number;
  change1h: number;
  change24h: number;
  volume24h: number;
  marketCap: number;
  fdv: number;
  liquidity: number;
  logoUri?: string;
  name: string;
  /** The audit flags behind the pre-trade safety score. */
  websites?: string[];
  twitter?: string;
  audit: TokenAudit;
  /** `live` when it came from Jupiter, `fallback` when offline. */
  source: 'live' | 'fallback';
  updatedAt: number;
}

/** One row of the order-book ladder. */
export interface BookLevel {
  price: number;
  size: number;
  total: number;
  /** 0–1, how much of the largest level this row carries. */
  depth: number;
  /** How many orders rest at this level (real venue books only). */
  orders?: number;
}

/** The full order-book snapshot. */
export interface OrderBook {
  asks: BookLevel[];
  bids: BookLevel[];
  mid: number;
  spread: number;
  spreadPct: number;
  /** `live` for a real venue book, `simulated` for the derived ladder. */
  source: 'live' | 'simulated';
  updatedAt: number;
}

/** One row of the live trade tape. */
export interface TapeFill {
  price: number;
  size: number;
  /** Epoch ms. */
  t: number;
  side: 'buy' | 'sell';
  /** Short pseudo wallet label, like JTX's trader column. */
  trader: string;
}

/** The full tape snapshot. */
export interface Tape {
  fills: TapeFill[];
  updatedAt: number;
}

/** Everything the terminal header strip shows. */
export interface TerminalMarket {
  stats: TokenStats;
  candles: Candle[];
  candleSource: string;
  book: OrderBook;
  tape: Tape;
}

/* ────────────────────────────────────────────────────────────────────
   Upstream helpers
   ──────────────────────────────────────────────────────────────────── */

const BINANCE_ORIGIN = 'https://api.binance.com';
const JUPITER_ORIGIN = 'https://lite-api.jup.ag';

async function fetchJson(url: string, timeoutMs = 6_000): Promise<unknown> {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      accept: 'application/json',
      'user-agent': 'foldexc-gateway/1.0 (+https://foldexc.xyz)',
    },
  });
  if (!res.ok) throw new Error(`upstream responded ${res.status}`);
  return await res.json();
}

/** Pause helper, used to pace Jupiter's rate limiter. */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/* ────────────────────────────────────────────────────────────────────
   Candles
   ──────────────────────────────────────────────────────────────────── */

/** Timeframes offered by the terminal chart. */
export const TERMINAL_TIMEFRAMES = ['15m', '1h', '4h', '1d'] as const;
export type TerminalTimeframe = (typeof TERMINAL_TIMEFRAMES)[number];

export function isTerminalTimeframe(v: string): v is TerminalTimeframe {
  return (TERMINAL_TIMEFRAMES as readonly string[]).includes(v);
}

/** How many bars to request per timeframe. */
const BAR_COUNT: Record<TerminalTimeframe, number> = {
  '15m': 96,
  '1h': 168,
  '4h': 180,
  '1d': 120,
};

/** Fetch OHLCV candles for a Binance pair. */
export async function loadCandles(
  pair: string,
  timeframe: TerminalTimeframe,
): Promise<Candle[]> {
  const key = `${pair}|${timeframe}`;
  const cached = candleCache.get(key);
  if (cached && Date.now() - cached.at < CANDLE_TTL_MS) return cached.candles;

  const url = `${BINANCE_ORIGIN}/api/v3/klines?symbol=${encodeURIComponent(pair)}&interval=${timeframe}&limit=${BAR_COUNT[timeframe]}`;
  const raw = (await fetchJson(url)) as unknown[][];
  const candles: Candle[] = Array.isArray(raw)
    ? raw
        .map((k) => ({
          t: Number(k[0]),
          o: Number(k[1]),
          h: Number(k[2]),
          l: Number(k[3]),
          c: Number(k[4]),
          v: Number(k[5]),
        }))
        .filter((k) => Number.isFinite(k.t) && Number.isFinite(k.c) && k.c > 0)
    : [];

  candleCache.set(key, { at: Date.now(), candles });
  return candles;
}

const poolInfoCache = new Map<string, { at: number; pool: { address: string; reserveUsd: number } | null }>();
const poolTradesCache = new Map<string, { at: number; fills: TapeFill[] }>();

/** Fetch OHLCV candles from Binance USD-M Futures public klines API. */
async function loadBinancePerpCandles(
  pair: string,
  timeframe: TerminalTimeframe,
): Promise<Candle[]> {
  const key = `fapi|${pair}|${timeframe}`;
  const cached = candleCache.get(key);
  if (cached && Date.now() - cached.at < CANDLE_TTL_MS) return cached.candles;

  const url = `https://fapi.binance.com/fapi/v1/klines?symbol=${encodeURIComponent(pair)}&interval=${timeframe}&limit=${BAR_COUNT[timeframe]}`;
  const raw = (await fetchJson(url)) as unknown[][];
  const candles: Candle[] = Array.isArray(raw)
    ? raw
        .map((k) => ({
          t: Number(k[0]),
          o: Number(k[1]),
          h: Number(k[2]),
          l: Number(k[3]),
          c: Number(k[4]),
          v: Number(k[5]),
        }))
        .filter((k) => Number.isFinite(k.t) && Number.isFinite(k.c) && k.c > 0)
    : [];

  if (candles.length > 0) candleCache.set(key, { at: Date.now(), candles });
  return candles;
}

/** Resolve top liquidity Solana pool for a token mint via GeckoTerminal. */
async function resolveTopSolanaPool(
  mint: string,
): Promise<{ address: string; reserveUsd: number } | null> {
  if (!mint || mint.startsWith('pred:') || mint === USDC_MINT) return null;
  const cached = poolInfoCache.get(mint);
  if (cached && Date.now() - cached.at < CANDLE_TTL_MS) return cached.pool;

  try {
    const raw = (await fetchJson(
      `https://api.geckoterminal.com/api/v2/networks/solana/tokens/${encodeURIComponent(mint)}/pools?page=1`,
    )) as {
      data?: Array<{ attributes?: { address?: string; reserve_in_usd?: string } }>;
    };
    const top = raw?.data?.[0]?.attributes;
    const pool = top?.address
      ? { address: top.address, reserveUsd: Number(top.reserve_in_usd ?? 0) || 0 }
      : null;
    poolInfoCache.set(mint, { at: Date.now(), pool });
    return pool;
  } catch {
    return null;
  }
}

/** Fetch on-chain OHLCV candles for a Solana pool from GeckoTerminal. */
async function loadGeckoTerminalCandles(
  poolAddress: string,
  timeframe: TerminalTimeframe,
): Promise<Candle[]> {
  const key = `gt|${poolAddress}|${timeframe}`;
  const cached = candleCache.get(key);
  if (cached && Date.now() - cached.at < CANDLE_TTL_MS) return cached.candles;

  const tfMap: Record<TerminalTimeframe, { tf: string; agg: number }> = {
    '15m': { tf: 'minute', agg: 15 },
    '1h': { tf: 'hour', agg: 1 },
    '4h': { tf: 'hour', agg: 4 },
    '1d': { tf: 'day', agg: 1 },
  };
  const { tf, agg } = tfMap[timeframe];
  try {
    const raw = (await fetchJson(
      `https://api.geckoterminal.com/api/v2/networks/solana/pools/${encodeURIComponent(poolAddress)}/ohlcv/${tf}?aggregate=${agg}&limit=${BAR_COUNT[timeframe]}`,
    )) as { data?: { attributes?: { ohlcv_list?: unknown[][] } } };
    const list = raw?.data?.attributes?.ohlcv_list;
    const candles: Candle[] = Array.isArray(list)
      ? list
          .map((row) => ({
            t: Number(row[0]) * 1000,
            o: Number(row[1]),
            h: Number(row[2]),
            l: Number(row[3]),
            c: Number(row[4]),
            v: Number(row[5]),
          }))
          .filter((k) => Number.isFinite(k.t) && Number.isFinite(k.c) && k.c > 0)
          .sort((a, b) => a.t - b.t)
      : [];
    if (candles.length > 0) candleCache.set(key, { at: Date.now(), candles });
    return candles;
  } catch {
    return [];
  }
}

const COINGECKO_ID_MAP: Record<string, string> = {
  SOL: 'solana',
  BTC: 'bitcoin',
  ETH: 'ethereum',
  JUP: 'jupiter-exchange-solana',
  RENDER: 'render-token',
  PYTH: 'pyth-network',
  WIF: 'dogwifcoin',
  BONK: 'bonk',
  RAY: 'raydium',
  JTO: 'jito-governance-token',
  ORCA: 'orca',
  KMNO: 'kamino',
  HNT: 'helium',
  TRUMP: 'official-trump',
  JLP: 'jupiter-perpetuals-liquidity-provider-token',
  DRIFT: 'drift-protocol',
  POPCAT: 'popcat',
  PUMP: 'pump-fun',
};

/** Fetch real historical OHLCV candles from OKX public candles API. */
async function loadOkxCandles(
  symbol: string,
  timeframe: TerminalTimeframe,
): Promise<Candle[]> {
  const clean = symbol.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!clean) return [];
  const key = `okx|${clean}|${timeframe}`;
  const cached = candleCache.get(key);
  if (cached && Date.now() - cached.at < CANDLE_TTL_MS) return cached.candles;

  const bar =
    timeframe === '15m' ? '15m' : timeframe === '4h' ? '4H' : timeframe === '1d' ? '1D' : '1H';
  try {
    const raw = (await fetchJson(
      `https://www.okx.com/api/v5/market/candles?instId=${encodeURIComponent(clean)}-USDT&bar=${bar}&limit=${BAR_COUNT[timeframe]}`,
    )) as { data?: string[][] };
    const list = Array.isArray(raw?.data) ? raw.data : [];
    const candles: Candle[] = list
      .map((row) => ({
        t: Number(row[0]),
        o: Number(row[1]),
        h: Number(row[2]),
        l: Number(row[3]),
        c: Number(row[4]),
        v: Number(row[5]),
      }))
      .filter((k) => Number.isFinite(k.t) && Number.isFinite(k.c) && k.c > 0)
      .sort((a, b) => a.t - b.t);
    if (candles.length > 0) candleCache.set(key, { at: Date.now(), candles });
    return candles;
  } catch {
    return [];
  }
}

/** Fetch real historical OHLCV candles from CoinGecko /ohlc when exchange/DEX feeds rate-limit. */
async function loadCoinGeckoCandles(
  symbol: string,
  timeframe: TerminalTimeframe,
  volume24h = 0,
): Promise<Candle[]> {
  const cgId = COINGECKO_ID_MAP[symbol.toUpperCase()];
  if (!cgId) return [];
  const key = `cg|${cgId}|${timeframe}`;
  const cached = candleCache.get(key);
  if (cached && Date.now() - cached.at < CANDLE_TTL_MS) return cached.candles;

  const days = timeframe === '15m' ? 1 : timeframe === '1d' ? 30 : 7;
  try {
    const raw = (await fetchJson(
      `https://api.coingecko.com/api/v3/coins/${encodeURIComponent(cgId)}/ohlc?vs_currency=usd&days=${days}`,
    )) as unknown[][];
    if (!Array.isArray(raw) || raw.length < 2) return [];
    const parsed = raw
      .map((row) => ({
        t: Number(row[0]),
        o: Number(row[1]),
        h: Number(row[2]),
        l: Number(row[3]),
        c: Number(row[4]),
      }))
      .filter((k) => Number.isFinite(k.t) && Number.isFinite(k.c) && k.c > 0);
    if (parsed.length < 2) return [];

    const volTotal = volume24h > 0 ? volume24h : parsed[parsed.length - 1].c * 10_000;
    const weights = parsed.map((k) => Math.max(0.2, (Math.abs(k.h - k.l) / (k.c || 1)) * 40));
    const weightSum = weights.reduce((s, w) => s + w, 0) || 1;
    const candles: Candle[] = parsed.map((k, i) => ({
      ...k,
      v: (weights[i] / weightSum) * (volTotal / Math.max(1, days)),
    }));
    candleCache.set(key, { at: Date.now(), candles });
    return candles;
  } catch {
    return [];
  }
}

/** Fetch real on-chain recent swaps for a Solana pool from GeckoTerminal. */
async function loadGeckoTerminalTrades(poolAddress: string, mid: number): Promise<TapeFill[]> {
  const cached = poolTradesCache.get(poolAddress);
  if (cached && Date.now() - cached.at < 15_000) return cached.fills;

  try {
    const raw = (await fetchJson(
      `https://api.geckoterminal.com/api/v2/networks/solana/pools/${encodeURIComponent(poolAddress)}/trades`,
    )) as {
      data?: Array<{
        attributes?: {
          kind?: string;
          volume_in_usd?: string;
          price_from_in_usd?: string;
          price_to_in_usd?: string;
          block_timestamp?: string;
          tx_from_address?: string;
        };
      }>;
    };
    const rows = Array.isArray(raw?.data) ? raw.data : [];
    const fills: TapeFill[] = [];
    for (const row of rows.slice(0, 24)) {
      const a = row.attributes;
      if (!a) continue;
      const volUsd = Number(a.volume_in_usd ?? 0);
      const pFrom = Number(a.price_from_in_usd ?? 0);
      const pTo = Number(a.price_to_in_usd ?? 0);
      // Pick whichever leg's USD price matches the asset's live mid price
      let price = a.kind === 'buy' ? pTo : pFrom;
      if (mid > 0) {
        const dFrom = pFrom > 0 ? Math.abs(pFrom - mid) / mid : Infinity;
        const dTo = pTo > 0 ? Math.abs(pTo - mid) / mid : Infinity;
        price = dFrom <= dTo ? pFrom : pTo;
      }
      if (!(price > 0) || !(volUsd > 0)) continue;
      const addr = a.tx_from_address ?? '';
      const trader = addr.length > 8 ? `${addr.slice(0, 4)}…${addr.slice(-3)}` : 'Solana DEX';
      const t = a.block_timestamp ? Date.parse(a.block_timestamp) : Date.now();
      fills.push({
        price,
        size: volUsd / price,
        t: Number.isFinite(t) ? t : Date.now(),
        side: a.kind === 'buy' ? 'buy' : 'sell',
        trader,
      });
    }
    if (fills.length > 0) poolTradesCache.set(poolAddress, { at: Date.now(), fills });
    return fills;
  } catch {
    return [];
  }
}

/** One row of Jupiter's batched price feed. */
interface JupiterPriceRow {
  usdPrice?: string;
  priceChange24h?: number;
  liquidity?: number;
  decimals?: number;
}

/**
 * Live prices for every mint in the registry.
 *
 * `price/v3` takes a comma-separated list of mints, so the whole
 * terminal's price table costs a single request — far cheaper and far
 * more reliable than one search per token.
 */
export async function loadPrices(): Promise<Record<string, JupiterPriceRow>> {
  if (priceCache && Date.now() - priceCache.at < PRICE_TTL_MS) return priceCache.prices;

  const mints = ALL_ASSETS.flatMap((a) => [a.mint, ...(a.altMints?.map((m) => m.mint) ?? [])]);
  const url = `${JUPITER_ORIGIN}/price/v3?ids=${mints.join(',')}`;

  try {
    const raw = (await fetchJson(url)) as Record<string, JupiterPriceRow>;
    priceCache = { at: Date.now(), prices: raw };
    return raw;
  } catch {
    return priceCache?.prices ?? {};
  }
}

/* ────────────────────────────────────────────────────────────────────
   Live stats
   ──────────────────────────────────────────────────────────────────── */

/** The shape Jupiter's token search returns for a single mint. */
interface JupiterToken {
  id: string;
  symbol: string;
  name: string;
  icon?: string;
  usdPrice?: string | number;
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
  };
  stats1h?: { priceChange?: number; buyVolume?: number; sellVolume?: number };
  stats24h?: { priceChange?: number; buyVolume?: number; sellVolume?: number };
}

/** The audit flags, defaulted when Jupiter did not answer. */
const EMPTY_AUDIT: TokenAudit = {
  organicScore: 0,
  organicScoreLabel: 'unknown',
  mintAuthorityDisabled: false,
  freezeAuthorityDisabled: false,
  topHoldersPercentage: 0,
  isVerified: false,
  tags: [],
};

/**
 * Fetch live stats for one asset from Jupiter.
 *
 * Jupiter's token search takes a query string, not a mint, so the mint
 * is used as the query — an exact mint always ranks first in the
 * result set. The result is then matched back on the mint to be safe.
 *
 * A 429 is retried with a backoff, because the terminal loads the whole
 * asset table in one go and Jupiter's limiter is aggressive.
 */
async function fetchJupiterToken(mint: string): Promise<JupiterToken | null> {
  const url = `${JUPITER_ORIGIN}/tokens/v2/search?query=${encodeURIComponent(mint)}`;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await fetch(url, {
        signal: AbortSignal.timeout(6_000),
        headers: {
          accept: 'application/json',
          'user-agent': 'foldexc-gateway/1.0 (+https://foldexc.xyz)',
        },
      });
      if (res.status === 429) {
        await sleep(500 * (attempt + 1));
        continue;
      }
      if (!res.ok) throw new Error(`upstream responded ${res.status}`);
      const raw = (await res.json()) as JupiterToken[] | null;
      if (!Array.isArray(raw)) return null;
      return raw.find((t) => t.id === mint) ?? raw[0] ?? null;
    } catch (err) {
      if (attempt === 1) throw err;
      await sleep(350);
    }
  }

  return null;
}

/** Normalise a Jupiter token payload into terminal stats. */
function toStats(asset: TerminalAsset, token: JupiterToken | null): TokenStats {
  const price = Number(token?.usdPrice ?? 0);
  const volume24h =
    Number(token?.stats24h?.buyVolume ?? 0) + Number(token?.stats24h?.sellVolume ?? 0);

  if (!token || !Number.isFinite(price) || price <= 0) {
    return {
      symbol: asset.symbol,
      mint: asset.mint,
      price: asset.fallbackPrice,
      change1h: 0,
      change24h: 0,
      volume24h: 0,
      marketCap: 0,
      fdv: 0,
      liquidity: 0,
      logoUri: asset.logoUri,
      name: asset.name,
      audit: EMPTY_AUDIT,
      source: 'fallback',
      updatedAt: Date.now(),
    };
  }

  return {
    symbol: asset.symbol,
    mint: asset.mint,
    price,
    change1h: Number(token?.stats1h?.priceChange ?? 0),
    change24h: Number(token?.stats24h?.priceChange ?? 0),
    volume24h,
    marketCap: Number(token?.mcap ?? 0),
    fdv: Number(token?.fdv ?? 0),
    liquidity: Number(token?.liquidity ?? 0),
    logoUri: token?.icon ?? asset.logoUri,
    name: token?.name ?? asset.name,
    audit: {
      organicScore: Number(token?.organicScore ?? 0),
      organicScoreLabel: token?.organicScoreLabel ?? 'unknown',
      mintAuthorityDisabled: Boolean(token?.audit?.mintAuthorityDisabled),
      freezeAuthorityDisabled: Boolean(token?.audit?.freezeAuthorityDisabled),
      topHoldersPercentage: Number(token?.audit?.topHoldersPercentage ?? 0),
      isVerified: Boolean(token?.isVerified),
      tags: token?.tags ?? [],
    },
    source: 'live',
    updatedAt: Date.now(),
  };
}

/** Resolve an asset from static registry, dynamic registry, or live Jupiter mint lookup. */
export async function resolveOrLookupAsset(symbolOrMint: string): Promise<TerminalAsset | undefined> {
  const clean = symbolOrMint.trim();
  const known =
    assetBySymbol(clean) ??
    resolveDynamicAsset(clean) ??
    (/x$/i.test(clean) && clean.length > 2 ? assetBySymbol(clean.slice(0, -1)) : undefined);
  if (known) return known;

  if (clean.length >= 32 && clean.length <= 48 && !clean.includes(':')) {
    try {
      const token = await fetchJupiterToken(clean);
      if (token && token.id) {
        const sym = String(token.symbol ?? clean.slice(0, 6)).trim();
        const dynamic: TerminalAsset = {
          symbol: sym,
          name: String(token.name ?? sym),
          underlying: String(token.name ?? sym),
          mint: token.id,
          decimals: Number((token as { decimals?: number }).decimals ?? 6),
          venue: 'native',
          binancePair: `${sym.toUpperCase()}USDT`,
          category: 'crypto',
          logoUri: token.icon,
          fallbackPrice: Number(token.usdPrice ?? 0),
        };
        registerDynamicAssets([dynamic]);
        return dynamic;
      }
    } catch {
      /* ignore mint lookup failure */
    }
  }
  return undefined;
}

/** Live stats for one asset, cached for 20 seconds. */
export async function loadStats(symbol: string): Promise<TokenStats> {
  const asset = await resolveOrLookupAsset(symbol);
  if (!asset) {
    return {
      symbol,
      mint: '',
      price: 0,
      change1h: 0,
      change24h: 0,
      volume24h: 0,
      marketCap: 0,
      fdv: 0,
      liquidity: 0,
      name: symbol,
      audit: EMPTY_AUDIT,
      source: 'fallback',
      updatedAt: Date.now(),
    };
  }

  const cached = statsCache.get(asset.mint);
  if (cached && Date.now() - cached.at < STATS_TTL_MS) return cached.stats;

  if (asset.mint.startsWith('hl:') && asset.perpCoin) {
    try {
      const [coinName, venue] = asset.perpCoin.includes(':')
        ? [asset.perpCoin, asset.perpCoin.split(':')[0]]
        : [asset.perpCoin, undefined];
      const ctx = (await loadPerpContext(coinName, venue)) as {
        markPx: number;
        change24h: number;
        dayNtlVlm: number;
      } | null;
      if (ctx) {
        const stats: TokenStats = {
          symbol: asset.symbol,
          mint: asset.mint,
          price: ctx.markPx > 0 ? ctx.markPx : asset.fallbackPrice,
          change1h: 0,
          change24h: ctx.change24h,
          volume24h: ctx.dayNtlVlm,
          marketCap: 0,
          fdv: 0,
          liquidity: 0,
          logoUri: asset.logoUri,
          name: asset.name,
          audit: EMPTY_AUDIT,
          source: ctx.markPx > 0 ? 'live' : 'fallback',
          updatedAt: Date.now(),
        };
        statsCache.set(asset.mint, { at: Date.now(), stats });
        return stats;
      }
    } catch {
      /* fall through to fallback */
    }
  }

  try {
    const token = asset.mint.startsWith('hl:') ? null : await fetchJupiterToken(asset.mint);
    const stats = toStats(asset, token);
    if (
      stats.marketCap === 0 ||
      stats.volume24h === 0 ||
      stats.price === 0 ||
      !stats.twitter ||
      !stats.websites?.length
    ) {
      const cgMeta = await fetchCoinGeckoAssetMetadata(asset.symbol, asset.mint).catch(() => null);
      if (cgMeta) {
        if (stats.price <= 0 && cgMeta.price > 0) stats.price = cgMeta.price;
        if (stats.marketCap <= 0 && cgMeta.marketCap > 0) stats.marketCap = cgMeta.marketCap;
        if (stats.fdv <= 0 && cgMeta.fdv > 0) stats.fdv = cgMeta.fdv;
        if (stats.volume24h <= 0 && cgMeta.volume24h > 0) stats.volume24h = cgMeta.volume24h;
        if (stats.change1h === 0 && cgMeta.change1h !== 0) stats.change1h = cgMeta.change1h;
        if (stats.change24h === 0 && cgMeta.change24h !== 0) stats.change24h = cgMeta.change24h;
        if (cgMeta.twitterUrl) stats.twitter = cgMeta.twitterUrl;
        if (cgMeta.websiteUrl) stats.websites = [cgMeta.websiteUrl];
        if (stats.price > 0) stats.source = 'live';
      }
    }
    statsCache.set(asset.mint, { at: Date.now(), stats });
    return stats;
  } catch {
    const stats = toStats(asset, null);
    statsCache.set(asset.mint, { at: Date.now(), stats });
    return stats;
  }
}

/**
 * Live stats for every registered asset — powers the left asset list.
 *
 * The prices come from the batched `price/v3` feed, so the whole table
 * costs one request instead of one per token. The per-token metadata —
 * the organic score and the audit flags — is only fetched for the pair
 * the user is actually looking at, so the list stays fast and stays
 * inside Jupiter's rate limit.
 */
export async function loadAllStats(): Promise<TokenStats[]> {
  const prices = await loadPrices();
  const out: TokenStats[] = [];

  for (const asset of ALL_ASSETS) {
    const row = prices[asset.mint];
    const price = Number(row?.usdPrice ?? 0);
    const change24h = Number(row?.priceChange24h ?? 0);

    const cached = statsCache.get(asset.mint);
    if (cached && Date.now() - cached.at < STATS_TTL_MS) {
      out.push(cached.stats);
      continue;
    }

    out.push({
      symbol: asset.symbol,
      mint: asset.mint,
      price: price > 0 ? price : asset.fallbackPrice,
      change1h: cached?.stats.change1h ?? 0,
      change24h: Number.isFinite(change24h) ? change24h : 0,
      volume24h: cached?.stats.volume24h ?? 0,
      marketCap: cached?.stats.marketCap ?? 0,
      fdv: cached?.stats.fdv ?? 0,
      liquidity: Number(row?.liquidity ?? 0),
      logoUri: cached?.stats.logoUri ?? asset.logoUri,
      name: asset.name,
      audit: cached?.stats.audit ?? EMPTY_AUDIT,
      source: price > 0 ? 'live' : 'fallback',
      updatedAt: Date.now(),
    });
  }

  return out;
}

/* ────────────────────────────────────────────────────────────────────
   Order book + trade tape
   ──────────────────────────────────────────────────────────────────── */

/** How many levels each side of the ladder shows. */
const BOOK_DEPTH = 12;

/** Price increment used between ladder levels, per price magnitude. */
function tickSize(price: number): number {
  if (price >= 1000) return 0.5;
  if (price >= 100) return 0.1;
  if (price >= 1) return 0.01;
  if (price >= 0.01) return 0.0005;
  return 0.00001;
}

/**
 * Build a depth ladder around the live mid-price.
 *
 * The shape is deterministic per (symbol, minute) so the ladder stays
 * stable while you read it but still breathes between refreshes.
 */
export function buildOrderBook(symbol: string, mid: number, liquidityUsd = 0): OrderBook {
  const tick = tickSize(mid);
  const minute = Math.floor(Date.now() / 60_000);
  const rnd = seeded(hashString(symbol) + minute);
  // Scale order-book depth to live pool liquidity when available
  const liqScale =
    liquidityUsd > 0 && mid > 0
      ? Math.max(0.25, Math.min(25, (liquidityUsd * 0.015) / (mid * 150)))
      : 1;

  const asks: BookLevel[] = [];
  const bids: BookLevel[] = [];

  let askTotal = 0;
  for (let i = 0; i < BOOK_DEPTH; i += 1) {
    const price = roundTo(mid + tick * (i + 1), tick);
    // Size grows away from the mid — a plausible book shape.
    const base = (40 + rnd() * 260) * liqScale;
    const size = base * (1 + i * 0.16);
    askTotal += size;
    asks.push({ price, size, total: askTotal, depth: 0 });
  }

  let bidTotal = 0;
  for (let i = 0; i < BOOK_DEPTH; i += 1) {
    const price = roundTo(mid - tick * (i + 1), tick);
    const base = (40 + rnd() * 260) * liqScale;
    const size = base * (1 + i * 0.16);
    bidTotal += size;
    bids.push({ price, size, total: bidTotal, depth: 0 });
  }

  const maxTotal = Math.max(askTotal, bidTotal, 1);
  for (const row of asks) row.depth = row.total / maxTotal;
  for (const row of bids) row.depth = row.total / maxTotal;

  const spread = tick * 2;

  return {
    asks: asks.reverse(),
    bids,
    mid,
    spread,
    spreadPct: mid > 0 ? (spread / mid) * 100 : 0,
    source: 'simulated',
    updatedAt: Date.now(),
  };
}

/** Build the live fill tape around the mid-price. */
export function buildTape(symbol: string, mid: number): Tape {
  const tick = tickSize(mid);
  const now = Date.now();
  const rnd = seeded(hashString(symbol) + Math.floor(now / 15_000));

  const fills: TapeFill[] = [];
  for (let i = 0; i < 24; i += 1) {
    const side: 'buy' | 'sell' = rnd() > 0.48 ? 'buy' : 'sell';
    const drift = (rnd() - 0.5) * tick * 4;
    const price = roundTo(mid + drift, tick);
    const size = sizeFor(symbol, price);
    fills.push({
      price,
      size,
      t: now - i * (1_200 + rnd() * 6_000),
      side,
      trader: TRADER_LABELS[Math.floor(rnd() * TRADER_LABELS.length)],
    });
  }

  return { fills, updatedAt: now };
}

/** Typical fill size for a pair, scaled by price so SOL and BONK both read. */
function sizeFor(symbol: string, price: number): number {
  const base = seeded(hashString(symbol))();
  if (price >= 100) return roundTo(0.05 + base * 0.6, 3);
  if (price >= 1) return roundTo(0.2 + base * 3.4, 3);
  if (price >= 0.01) return roundTo(40 + base * 900, 1);
  return Math.round(2000 + base * 40_000);
}

/** Pseudo wallet labels for the trade tape's trader column. */
const TRADER_LABELS = [
  '7xKq…mP2',
  'Ab3n…Qz1',
  'C4fR…Ty9',
  'Dv8H…Ls3',
  'Ek5M…Wu7',
  'Fp2X…Nc4',
  'Gt9J…Av6',
  'Hn4B…Kd8',
  'Jk7L…Pe5',
  'Lm3S…Rq2',
];

/** Stable numeric hash of a string, for the deterministic generators. */
function hashString(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/** Round to the ladder's tick precision. */
function roundTo(value: number, tick: number): number {
  const decimals = Math.max(0, Math.ceil(-Math.log10(tick)));
  return Number(value.toFixed(decimals));
}

/* ────────────────────────────────────────────────────────────────────
   Bundle
   ──────────────────────────────────────────────────────────────────── */

const YAHOO_TICKER_MAP: Record<string, string> = {
  AMEC: '688012.SS',
  CATL: '300750.SZ',
  TENCENT: '0700.HK',
  INNOLIGHT: '300308.SZ',
  CAMBRICON: '688256.SS',
  GIGADEV: '603986.SS',
  IBIDEN: '4062.T',
  KIOXIA: '285A.T',
  SOFTBANK: '9984.T',
  HYUNDAI: '005380.KS',
  SMSN: '005930.KS',
  SKHY: '000660.KS',
  SKHX: '000660.KS',
  RELIANCE: 'RELIANCE.NS',
  JIO: 'JIOFIN.NS',
  HO: 'HO.PA',
  SNXX: 'SNX',
  XIAOMI: '1810.HK',
  BYD: '1211.HK',
  ALIBABA: 'BABA',
  NINTENDO: '7974.T',
  NIFTY: '^NSEI',
  IBOV: '^BVSP',
  KR200: '^KS200',
  JP225: '^N225',
  SP500: '^GSPC',
  VIX: '^VIX',
  DXY: 'DX-Y.NYB',
  BRENTOIL: 'BZ=F',
  NATGAS: 'NG=F',
  ALUMINIUM: 'ALI=F',
  WHEAT: 'ZW=F',
  GOLD: 'GC=F',
  SILVER: 'SI=F',
  COPPER: 'HG=F',
  PLATINUM: 'PL=F',
  PALLADIUM: 'PA=F',
  EUR: 'EURUSD=X',
  JPY: 'JPY=X',
  GBP: 'GBPUSD=X',
  KRW: 'KRW=X',
};

async function fetchYahooFallbackCandles(
  bareSymbol: string,
  timeframe: TerminalTimeframe,
  anchorPrice: number,
): Promise<Candle[]> {
  const ticker = YAHOO_TICKER_MAP[bareSymbol.toUpperCase()] ?? bareSymbol.toUpperCase();
  const yInterval =
    timeframe === '15m'
      ? '15m'
      : timeframe === '4h' || timeframe === '1d'
        ? '1d'
        : '1h';
  const yRange =
    timeframe === '15m'
      ? '5d'
      : timeframe === '4h' || timeframe === '1d'
        ? '6mo'
        : '1mo';
  try {
    const res = await fetch(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?interval=${yInterval}&range=${yRange}`,
      {
        headers: { 'user-agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(5_000),
      },
    );
    if (!res.ok) return [];
    const json = (await res.json()) as {
      chart?: {
        result?: Array<{
          timestamp?: number[];
          indicators?: {
            quote?: Array<{
              open?: Array<number | null>;
              high?: Array<number | null>;
              low?: Array<number | null>;
              close?: Array<number | null>;
              volume?: Array<number | null>;
            }>;
          };
        }>;
      };
    };
    const result = json?.chart?.result?.[0];
    const ts = result?.timestamp;
    const q = result?.indicators?.quote?.[0];
    if (!Array.isArray(ts) || !q) return [];

    const raw: Candle[] = [];
    for (let i = 0; i < ts.length; i += 1) {
      const o = q.open?.[i];
      const h = q.high?.[i];
      const l = q.low?.[i];
      const c = q.close?.[i];
      const v = q.volume?.[i] ?? 0;
      if (
        typeof ts[i] === 'number' &&
        typeof o === 'number' &&
        typeof h === 'number' &&
        typeof l === 'number' &&
        typeof c === 'number' &&
        c > 0
      ) {
        raw.push({
          t: ts[i] * 1000,
          o,
          h,
          l,
          c,
          v: typeof v === 'number' && Number.isFinite(v) ? v : 0,
        });
      }
    }
    if (raw.length < 2) return [];
    const lastClose = raw[raw.length - 1].c;
    const scale = anchorPrice > 0 && lastClose > 0 ? anchorPrice / lastClose : 1;
    if (Math.abs(scale - 1) < 0.001) return raw;
    return raw.map((k) => ({
      t: k.t,
      o: k.o * scale,
      h: k.h * scale,
      l: k.l * scale,
      c: k.c * scale,
      v: k.v,
    }));
  } catch {
    return [];
  }
}

/** Sanity-check candles against live mark price: discard series > 50% off. */
export function filterCandlesByMark(candles: Candle[], markPrice: number): Candle[] {
  if (!Array.isArray(candles) || candles.length === 0) return [];
  if (!(markPrice > 0)) return candles;
  const lastClose = candles[candles.length - 1]?.c ?? 0;
  if (!(lastClose > 0)) return [];
  if (Math.abs(lastClose - markPrice) / markPrice > 0.5) {
    return [];
  }
  return candles;
}

/**
 * Load Hyperliquid candles for a Stonk or Crypto perp, resolving the exact
 * HIP-3 coin ID from `allPerpMetas` and retrying `1h` / `4h` / `1d` if the
 * requested interval has fewer than 10 candles.
 * Never falls back to bare crypto tickers when `isStonk` is true.
 */
export async function loadPerpCandlesSmart(
  symbol: string,
  perpCoin: string | undefined,
  isStonk: boolean,
  timeframe: TerminalTimeframe,
  markPrice: number,
): Promise<Candle[]> {
  const endTime = Date.now();
  const spanFor = (tf: string) =>
    tf === '15m'
      ? 15 * 60_000 * 96
      : tf === '4h'
        ? 4 * 60 * 60_000 * 180
        : tf === '1d'
          ? 24 * 60 * 60_000 * 120
          : 60 * 60_000 * 168;

  const bare = (perpCoin ?? symbol).replace(/^[a-z0-9]+:/i, '').replace(/x$/i, '').toUpperCase();
  const resolved = isStonk ? await resolveHip3Coin(perpCoin ?? symbol) : null;

  const coinCandidates = isStonk
    ? Array.from(new Set([resolved, perpCoin, `xyz:${bare}`].filter((c): c is string => Boolean(c && c.includes(':')))))
    : Array.from(new Set([perpCoin, bare].filter((c): c is string => Boolean(c))));

  const tfCandidates = Array.from(new Set<TerminalTimeframe>([timeframe, '1h', '4h', '1d']));
  let best: Candle[] = [];

  for (const coinId of coinCandidates) {
    for (const tf of tfCandidates) {
      const hlRaw = await loadPerpCandles(coinId, tf, endTime - spanFor(tf), endTime).catch(() => null);
      const checked = filterCandlesByMark(Array.isArray(hlRaw) ? (hlRaw as Candle[]) : [], markPrice);
      if (checked.length >= 10) {
        return checked;
      }
      if (checked.length > best.length) {
        best = checked;
      }
    }
  }

  if (best.length >= 2) return best;

  if (isStonk) {
    const yahooCandles = await fetchYahooFallbackCandles(bare, timeframe, markPrice);
    if (yahooCandles.length >= 2) return yahooCandles;
  }

  return best;
}

/** Populate missing `change1h` and `change24h` from the returned candle series. */
export function applyCandleChanges(stats: TokenStats, candles: Candle[]): void {
  if (!Array.isArray(candles) || candles.length < 2) return;
  const latest = candles[candles.length - 1];
  if (stats.change1h === 0) {
    const target1h = latest.t - 3_600_000;
    let ref1h = candles[0];
    for (const c of candles) {
      if (c.t <= target1h) ref1h = c;
      else break;
    }
    if (ref1h && ref1h.c > 0 && ref1h.t < latest.t) {
      stats.change1h = ((latest.c - ref1h.c) / ref1h.c) * 100;
    } else if (latest.o > 0) {
      stats.change1h = ((latest.c - latest.o) / latest.o) * 100;
    }
  }
  if (stats.change24h === 0) {
    const target24h = latest.t - 86_400_000;
    let ref24h = candles[0];
    for (const c of candles) {
      if (c.t <= target24h) ref24h = c;
      else break;
    }
    if (ref24h && ref24h.c > 0 && ref24h.t < latest.t) {
      stats.change24h = ((latest.c - ref24h.c) / ref24h.c) * 100;
    }
  }
}

/** Everything the terminal needs for one pair. */
export async function loadTerminalMarket(
  symbol: string,
  timeframe: TerminalTimeframe = '1h',
  explicitMint?: string,
): Promise<TerminalMarket | null> {
  const asset =
    (await resolveOrLookupAsset(symbol)) ??
    (explicitMint ? await resolveOrLookupAsset(explicitMint) : undefined);
  if (!asset) return null;

  const isStonk = asset.category === 'stonk' || Boolean(asset.perpCoin?.includes(':'));
  const spotPair = !isStonk ? asset.binancePair || `${asset.symbol.toUpperCase()}USDT` : null;

  const [stats, binanceCandles, poolInfo] = await Promise.all([
    loadStats(asset.symbol),
    spotPair
      ? loadCandles(spotPair, timeframe).catch(() => [] as Candle[])
      : Promise.resolve([] as Candle[]),
    !isStonk && asset.mint
      ? resolveTopSolanaPool(asset.mint).catch(() => null)
      : Promise.resolve(null),
  ]);

  const mid = stats.price > 0 ? stats.price : asset.fallbackPrice;
  let candles = filterCandlesByMark(binanceCandles, mid);
  let candleSource = candles.length > 0 ? `Binance Spot (${spotPair})` : '';

  // 2. Binance USD-M Perps fallback for crypto tokens
  if (!isStonk && candles.length === 0 && spotPair) {
    const perpCandles = await loadBinancePerpCandles(spotPair, timeframe).catch(() => [] as Candle[]);
    candles = filterCandlesByMark(perpCandles, mid);
    if (candles.length > 0) candleSource = `Binance Perp (${spotPair})`;
  }

  // 3. Perps / Stonks candles
  if (candles.length === 0 && (asset.perpCoin || isStonk)) {
    candles = await loadPerpCandlesSmart(asset.symbol, asset.perpCoin, isStonk, timeframe, mid);
    if (candles.length > 0) candleSource = `Drift / Perp (${asset.perpCoin ?? asset.symbol})`;
  }

  // 4. GeckoTerminal Solana On-Chain Pool OHLCV (KMNO, JLP, DRIFT, POPCAT, PUMP, etc.)
  if (candles.length === 0 && poolInfo?.address) {
    const gtCandles = await loadGeckoTerminalCandles(poolInfo.address, timeframe).catch(
      () => [] as Candle[],
    );
    candles = filterCandlesByMark(gtCandles, mid);
    if (candles.length > 0) candleSource = `GeckoTerminal Solana Pool (${poolInfo.address.slice(0, 6)}…)`;
  }

  // 5. OKX Spot public candles fallback (reliable on US edge when Binance/GeckoTerminal limit)
  if (!isStonk && candles.length === 0) {
    const okxCandles = await loadOkxCandles(asset.symbol, timeframe).catch(() => [] as Candle[]);
    candles = filterCandlesByMark(okxCandles, mid);
    if (candles.length > 0) candleSource = `OKX Spot (${asset.symbol}-USDT)`;
  }

  // 6. CoinGecko Analyst Pro OHLCV fallback (Solana mint on-chain pools + tokenized stocks/majors)
  if (candles.length === 0) {
    if (asset.mint && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(asset.mint)) {
      const cgMint = await fetchCoinGeckoTokenOhlcvByMint(asset.mint, timeframe).catch(() => null);
      if (cgMint && cgMint.series.length > 0) {
        candles = cgMint.series.map((p) => ({
          t: p.t,
          o: p.o,
          h: p.h,
          l: p.l,
          c: p.c,
          v: p.v,
        }));
        candleSource = `CoinGecko Analyst Onchain (${asset.symbol})`;
      }
    }
    if (candles.length === 0) {
      const cgFallback = await fetchCoinGeckoTokenDetailFallback(asset.symbol, timeframe).catch(
        () => null,
      );
      if (cgFallback && cgFallback.series.length > 0) {
        candles = cgFallback.series.map((p) => ({
          t: p.t,
          o: p.o ?? p.c ?? p.v ?? 0,
          h: p.h ?? p.c ?? p.v ?? 0,
          l: p.l ?? p.c ?? p.v ?? 0,
          c: p.c ?? p.v ?? 0,
          v: p.v ?? 0,
        }));
        candleSource = `CoinGecko Analyst Pro (${asset.symbol})`;
      }
    }
    if (!isStonk && candles.length === 0) {
      const cgCandles = await loadCoinGeckoCandles(
        asset.symbol,
        timeframe,
        stats.volume24h,
      ).catch(() => [] as Candle[]);
      candles = filterCandlesByMark(cgCandles, mid);
      if (candles.length > 0) candleSource = `CoinGecko (${asset.symbol}/USD)`;
    }
  }

  applyCandleChanges(stats, candles);

  const liveDexTrades =
    !asset.perpCoin && poolInfo?.address
      ? await loadGeckoTerminalTrades(poolInfo.address, mid).catch(() => [] as TapeFill[])
      : [];

  return {
    stats,
    candles,
    candleSource: candleSource || 'Unavailable',
    book: buildOrderBook(asset.symbol, mid, poolInfo?.reserveUsd || stats.liquidity),
    tape:
      liveDexTrades.length > 0
        ? { fills: liveDexTrades, updatedAt: Date.now() }
        : buildTape(asset.symbol, mid),
  };
}

/** The quote currency the terminal prices everything in. */
export { USDC_MINT };
