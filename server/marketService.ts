/**
 * Live market service.
 *
 * The token detail modal needs three things that no single upstream
 * provides:
 *
 *   1. Coin fundamentals (rank, market cap, FDV, circulating supply,
 *      7d range) — eqn.news' `/api/v1/market` snapshot has all of it.
 *   2. A real OHLCV series for the price chart — eqn only publishes a
 *      normalised 7-day sparkline, so the chart is built from Binance's
 *      public klines endpoint for the venue the asset trades on.
 *   3. The headlines that mention the asset — eqn.news' public feed,
 *      filtered by the coin symbol.
 *
 * Everything here is cached: the modal opens on every coin click, and
 * upstream round-trips are too slow to sit in the click path.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EQN_DEFAULT_CHANNELS } from '../src/data/eqnChannels';
import { isEquitySymbol } from '../src/data/equities';
import { ALL_ASSETS } from '../src/data/terminalAssets';
import { loadSolanaDiscoveryPairs } from './dexscreener';
import { loadPerpCandles, resolveHip3Coin } from './hyperliquidService';

/* ────────────────────────────────────────────────────────────────────
   Caches
   ──────────────────────────────────────────────────────────────────── */

/** Keep the eqn market snapshot fresh (2.5s) while falling back to stale cache on 429s. */
const MARKET_TTL_MS = 2_500;
const MARKET_DISK_CACHE = path.join(os.tmpdir(), 'foldexc-eqn-market-cache.json');
let marketCache: { at: number; raw: Record<string, unknown> } | null = null;
let marketInFlight: Promise<Record<string, unknown>> | null = null;

/** klines cache: `symbol|interval` → payload. */
const KLINE_TTL_MS = 60_000;
const klineCache = new Map<string, { at: number; rows: Kline[] }>();

/** Related news cache: symbol → payload. */
const NEWS_TTL_MS = 45_000;
const newsCache = new Map<string, { at: number; items: RelatedNews[] }>();

/* ────────────────────────────────────────────────────────────────────
   Types
   ──────────────────────────────────────────────────────────────────── */

/** One OHLCV bar. */
export interface Kline {
  /** Open time, epoch milliseconds. */
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  /** Base-asset volume. */
  v: number;
}

/** The coin record used by the modal. */
export interface CoinDetail {
  id: string;
  symbol: string;
  name: string;
  rank: number;
  price: number;
  marketCap: number;
  /** Fully-diluted valuation, derived from circulating vs max supply. */
  fdv: number;
  volume24h: number;
  change1h: number;
  change24h: number;
  change7d: number;
  low7d: number;
  high7d: number;
  circulating: number;
  maxSupply: number;
  icon: string;
  /**
   * Asset class: 0 native crypto, 1 stablecoin, 2 wrapped/staked
   * derivative, 3 real-world asset (tokenised gold, equities).
   */
  group: number;
  /** Binance trading pair, e.g. `BTCUSDT`. */
  pair: string;
  /** Venue labels, e.g. `Binance spot`, `Binance perp`. */
  venues: string[];
  /** Normalised 7-day sparkline (0 = low, 1 = high). */
  spark: number[];
}

/** A headline that mentions the coin. */
export interface RelatedNews {
  id: string;
  time: number;
  title: string;
  source: string;
  channel: string;
  channelLabel: string;
  coins: string[];
  url: string;
  summary: string;
}

/** The whole modal payload. */
export interface TokenDetail {
  coin: CoinDetail;
  /** Chart series, oldest first. */
  series: Kline[];
  /** Chart interval in Binance notation (`15m`, `1h`, `4h`, `1d`). */
  interval: string;
  /** Where the chart series came from. */
  chartSource: string;
  /** Headlines mentioning the coin, newest first. */
  news: RelatedNews[];
  /** Chart bar timestamps that carry a published headline. */
  eventTimes: number[];
  updatedAt: number;
}

/* ────────────────────────────────────────────────────────────────────
   Upstream helpers
   ──────────────────────────────────────────────────────────────────── */

const EQN_ORIGIN = 'https://eqn.news';
const EQN_PUBLIC_ORIGIN = 'https://api.eqn.news';
const BINANCE_ORIGIN = 'https://api.binance.com';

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

/* ────────────────────────────────────────────────────────────────────
   eqn market snapshot
   ──────────────────────────────────────────────────────────────────── */

/** Fetch (and cache) the raw eqn market snapshot, with stale in-memory & disk fallback. */
export async function fetchEqnMarket(): Promise<Record<string, unknown>> {
  if (marketCache && Date.now() - marketCache.at < MARKET_TTL_MS) {
    return marketCache.raw;
  }
  if (marketInFlight) return marketInFlight;

  marketInFlight = (async () => {
    try {
      const raw = (await fetchJson(`${EQN_ORIGIN}/api/v1/market`)) as Record<string, unknown>;
      marketCache = { at: Date.now(), raw };
      if (!process.env.VERCEL) {
        try {
          fs.writeFileSync(MARKET_DISK_CACHE, JSON.stringify(raw), 'utf8');
        } catch {
          // ignore disk cache write errors
        }
      }
      return raw;
    } catch (err) {
      if (marketCache) return marketCache.raw;
      try {
        if (fs.existsSync(MARKET_DISK_CACHE)) {
          const diskRaw = JSON.parse(fs.readFileSync(MARKET_DISK_CACHE, 'utf8')) as Record<
            string,
            unknown
          >;
          marketCache = { at: Date.now(), raw: diskRaw };
          return diskRaw;
        }
      } catch {
        // ignore disk cache read errors
      }
      throw err;
    } finally {
      marketInFlight = null;
    }
  })();

  return marketInFlight;
}

/** Decode eqn's base-64 sparkline column into a 0→1 series. */
function decodeSpark(value: unknown): number[] {
  if (typeof value !== 'string' || value.length === 0) return [];
  const B64 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';
  const points: number[] = [];
  for (const ch of value) {
    const idx = B64.indexOf(ch);
    if (idx >= 0) points.push(idx / 63);
  }
  return points;
}

/**
 * Venue labels for a coin.
 *
 * eqn's `bn` column is a bitmask over Binance's venues: `1` = spot,
 * `2` = perpetual futures, `3` = both. A coin that is not listed on
 * Binance carries `bn = 0` and gets no badges.
 */
export function venuesFor(bn: number): string[] {
  const out: string[] = [];
  if (bn === 1 || bn === 3) out.push('Binance spot');
  if (bn === 2 || bn === 3) out.push('Binance perp');
  return out;
}

/** Normalise the eqn snapshot rows into coin records. */
export function decodeCoins(raw: Record<string, unknown>): CoinDetail[] {
  const keys = (raw.k ?? []) as string[];
  const rows = (raw.rows ?? []) as unknown[][];

  return rows.map((row) => {
    const obj: Record<string, unknown> = {};
    keys.forEach((key, i) => {
      obj[key] = row[i];
    });

    const circulating = Number(obj.cs ?? 0);
    const maxSupply = Number(obj.ms ?? 0);
    const totalSupply = Number(obj.ts ?? 0);
    const price = Number(obj.p ?? 0);
    const marketCap = Number(obj.mc ?? 0);
    const explicitFdv = Number(obj.fdv ?? 0);

    // FDV is price * maxSupply (or totalSupply), falling back to marketCap ratio.
    const supplyForFdv = maxSupply > 0 ? maxSupply : totalSupply;
    const rawFdv =
      explicitFdv > 0
        ? explicitFdv
        : supplyForFdv > 0 && price > 0
          ? price * supplyForFdv
          : supplyForFdv > 0 && circulating > 0
            ? (marketCap / circulating) * supplyForFdv
            : marketCap;
    const fdv = Number.isFinite(rawFdv) && rawFdv > 0 ? Math.max(rawFdv, marketCap) : marketCap;

    const bn = Number(obj.bn ?? 0);

    return {
      id: String(obj.id ?? ''),
      symbol: String(obj.s ?? ''),
      name: String(obj.n ?? ''),
      rank: Number(obj.r ?? 0),
      price,
      marketCap,
      fdv: Number.isFinite(fdv) && fdv > 0 ? fdv : marketCap,
      volume24h: Number(obj.v ?? 0),
      change1h: Number(obj.c1 ?? 0),
      change24h: Number(obj.c24 ?? 0),
      change7d: Number(obj.c7 ?? 0),
      low7d: Number(obj.lo ?? 0),
      high7d: Number(obj.hi ?? 0),
      circulating,
      maxSupply,
      icon: String(obj.ic ?? ''),
      group: Number(obj.grp ?? 0),
      pair: String(obj.pk ?? ''),
      venues: venuesFor(bn),
      spark: decodeSpark(obj.sp),
    };
  });
}

/* ────────────────────────────────────────────────────────────────────
   Binance klines — the chart series
   ──────────────────────────────────────────────────────────────────── */

/** Binance intervals behind the modal's timeframe pills. */
export const TIMEFRAMES = ['15m', '1h', '4h', '1d'] as const;
export type Timeframe = (typeof TIMEFRAMES)[number];

/** How many bars to request per timeframe. */
const BAR_COUNT: Record<Timeframe, number> = {
  '15m': 360,
  '1h': 360,
  '4h': 360,
  '1d': 360,
};

const INTERVAL_MS: Record<Timeframe, number> = {
  '15m': 15 * 60 * 1000,
  '1h': 60 * 60 * 1000,
  '4h': 4 * 60 * 60 * 1000,
  '1d': 24 * 60 * 60 * 1000,
};

export function isTimeframe(value: string): value is Timeframe {
  return (TIMEFRAMES as readonly string[]).includes(value);
}

/**
 * Derive a Binance spot pair for a coin.
 *
 * eqn publishes the pair explicitly (`pk`, e.g. `BTCUSDT`), which is
 * authoritative. When it is missing — most non-Binance assets — the
 * `SYMBOL` + `USDT` convention is the best available guess.
 */
export function resolvePair(symbol: string, eqnPair: string): string | null {
  if (eqnPair && /^[A-Z0-9]{4,20}$/.test(eqnPair)) return eqnPair;
  const clean = symbol.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (!clean) return null;
  return `${clean}USDT`;
}

/** Fetch OHLCV bars for a pair from Binance Spot public klines API. */
async function fetchKlines(pair: string, interval: Timeframe): Promise<Kline[]> {
  const url = `${BINANCE_ORIGIN}/api/v3/klines?symbol=${encodeURIComponent(pair)}&interval=${interval}&limit=${BAR_COUNT[interval]}`;
  const raw = (await fetchJson(url)) as unknown[][];
  if (!Array.isArray(raw)) return [];

  return raw
    .map((k) => ({
      t: Number(k[0]),
      o: Number(k[1]),
      h: Number(k[2]),
      l: Number(k[3]),
      c: Number(k[4]),
      v: Number(k[5]),
    }))
    .filter((k) => Number.isFinite(k.t) && Number.isFinite(k.c) && k.c > 0);
}

/** Fetch OHLCV bars for a pair from Binance USD-M Futures public klines API. */
async function fetchBinancePerpKlines(pair: string, interval: Timeframe): Promise<Kline[]> {
  const url = `https://fapi.binance.com/fapi/v1/klines?symbol=${encodeURIComponent(pair)}&interval=${interval}&limit=${BAR_COUNT[interval]}`;
  const raw = (await fetchJson(url)) as unknown[][];
  if (!Array.isArray(raw)) return [];

  return raw
    .map((k) => ({
      t: Number(k[0]),
      o: Number(k[1]),
      h: Number(k[2]),
      l: Number(k[3]),
      c: Number(k[4]),
      v: Number(k[5]),
    }))
    .filter((k) => Number.isFinite(k.t) && Number.isFinite(k.c) && k.c > 0);
}

/** Fetch Solana DEX OHLCV bars via DexScreener pool lookup + GeckoTerminal. */
async function fetchSolanaDexKlines(symbol: string, interval: Timeframe): Promise<Kline[]> {
  try {
    const search = (await fetchJson(
      `https://api.dexscreener.com/latest/dex/search?q=${encodeURIComponent(symbol)}`,
    )) as { pairs?: Array<Record<string, unknown>> };
    const pairs = Array.isArray(search?.pairs) ? search.pairs : [];
    const upper = symbol.toUpperCase();
    const solPool = pairs
      .filter((p) => {
        if (String(p.chainId ?? '') !== 'solana') return false;
        const base = (p.baseToken as Record<string, unknown> | undefined)?.symbol;
        return typeof base === 'string' && base.toUpperCase() === upper;
      })
      .sort((a, b) => {
        const la = Number((a.liquidity as Record<string, unknown> | undefined)?.usd ?? 0);
        const lb = Number((b.liquidity as Record<string, unknown> | undefined)?.usd ?? 0);
        return lb - la;
      })[0];

    const poolAddr = solPool?.pairAddress ? String(solPool.pairAddress) : '';
    if (!poolAddr) return [];

    const gtMap: Record<Timeframe, { tf: string; agg: number }> = {
      '15m': { tf: 'minute', agg: 15 },
      '1h': { tf: 'hour', agg: 1 },
      '4h': { tf: 'hour', agg: 4 },
      '1d': { tf: 'day', agg: 1 },
    };
    const { tf, agg } = gtMap[interval];
    const gt = (await fetchJson(
      `https://api.geckoterminal.com/api/v2/networks/solana/pools/${encodeURIComponent(poolAddr)}/ohlcv/${tf}?aggregate=${agg}&limit=360`,
    )) as {
      data?: { attributes?: { ohlcv_list?: unknown[][] } };
    };
    const list = gt?.data?.attributes?.ohlcv_list;
    if (!Array.isArray(list)) return [];

    return list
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
  } catch {
    return [];
  }
}

/** Fetch CoinGecko OHLC bars by coin ID (`coin.id`). */
async function fetchCoinGeckoKlines(coin: CoinDetail, interval: Timeframe): Promise<Kline[]> {
  if (!coin.id) return [];
  const days = interval === '15m' ? 1 : interval === '1d' ? 30 : 7;
  const url = `https://api.coingecko.com/api/v3/coins/${encodeURIComponent(coin.id)}/ohlc?vs_currency=usd&days=${days}`;
  try {
    const raw = (await fetchJson(url, 5_000)) as unknown[][];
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

    const volTotal = coin.volume24h > 0 ? coin.volume24h : coin.price * 10_000;
    const weights = parsed.map((k) => Math.max(0.2, Math.abs(k.h - k.l) / (k.c || 1) * 40));
    const weightSum = weights.reduce((s, w) => s + w, 0) || 1;
    return parsed.map((k, i) => ({
      ...k,
      v: (weights[i] / weightSum) * (volTotal / Math.max(1, days / 1)),
    }));
  } catch {
    return [];
  }
}

/** Deterministic OHLCV fallback from 7d range & 24h change when no sparkline exists. */
function syntheticOhlcFromStats(coin: CoinDetail, timeframe: Timeframe): Kline[] {
  if (coin.price <= 0) return [];
  const count = 48;
  const step = INTERVAL_MS[timeframe] ?? 3600_000;
  const now = Date.now();
  const lo = coin.low7d > 0 && coin.low7d < coin.price ? coin.low7d : coin.price * 0.94;
  const hi = coin.high7d > coin.price ? coin.high7d : coin.price * 1.06;
  const startPrice =
    coin.change24h !== 0
      ? Math.max(lo * 0.98, coin.price / (1 + coin.change24h / 100))
      : (lo + hi) / 2;
  const volPerBar = (coin.volume24h > 0 ? coin.volume24h : coin.price * 5_000) / count;
  const seed = coin.symbol.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);

  const out: Kline[] = [];
  let prev = startPrice;
  for (let i = 0; i < count; i++) {
    const progress = (i + 1) / count;
    const target = startPrice + (coin.price - startPrice) * progress;
    const wave = Math.sin((i + seed) * 0.7) * (hi - lo) * 0.08;
    const close = i === count - 1 ? coin.price : Math.max(coin.price * 0.0001, target + wave);
    const open = prev;
    const wick = Math.max(close * 0.002, Math.abs(close - open) * 0.35);
    const high = Math.max(open, close) + wick;
    const low = Math.max(close * 0.0001, Math.min(open, close) - wick);
    const v = volPerBar * (0.65 + ((i * 7 + seed) % 10) * 0.07);
    out.push({ t: now - (count - 1 - i) * step, o: open, h: high, l: low, c: close, v });
    prev = close;
  }
  return out;
}

/**
 * Build a fallback series from eqn's normalised 7-day sparkline.
 *
 * The sparkline carries no absolute prices, so the synthetic series is
 * anchored on the coin's current price and shaped by the sparkline.
 * It is only used when the venue has no klines at all.
 */
function sparkToSeries(coin: CoinDetail, timeframe: Timeframe = '1h'): Kline[] {
  const points = coin.spark;
  if (points.length < 2 || coin.price <= 0) return [];

  const low = Math.min(...points);
  const high = Math.max(...points);
  const span = high - low || 1;
  const pLast = points[points.length - 1];
  const hasRange = coin.high7d > coin.low7d && coin.low7d > 0;
  const range = hasRange ? coin.high7d - coin.low7d : coin.price * 0.12;
  const now = Date.now();
  const step = INTERVAL_MS[timeframe] ?? 3600_000;

  const prices = points.map((p, i) => {
    const isLast = i === points.length - 1;
    return isLast
      ? coin.price
      : Math.max(coin.price * 0.0001, coin.price + ((p - pLast) / span) * range);
  });
  const weights = prices.map((pr, i) =>
    i === 0 ? 0.35 : Math.max(0.15, Math.abs(pr - prices[i - 1]) / (range || 1)),
  );
  const weightSum = weights.reduce((s, w) => s + w, 0) || 1;
  const volTotal = coin.volume24h > 0 ? coin.volume24h : coin.price * 10_000;

  return prices.map((close, i) => {
    const t = now - (prices.length - 1 - i) * step;
    const open = i === 0 ? close : prices[i - 1];
    const bodyDelta = Math.abs(close - open);
    const wickPad = Math.max(close * 0.0015, bodyDelta * 0.25);
    const prevAdj = i > 0 ? prices[i - 1] : close;
    const nextAdj = i < prices.length - 1 ? prices[i + 1] : close;
    const highBar = Math.min(
      Math.max(open, close) + wickPad,
      Math.max(open, close, prevAdj, nextAdj) + close * 0.002,
    );
    const lowBar = Math.max(
      close * 0.0001,
      Math.max(
        Math.min(open, close) - wickPad,
        Math.min(open, close, prevAdj, nextAdj) - close * 0.002,
      ),
    );
    const v = (weights[i] / weightSum) * volTotal;
    return { t, o: open, h: highBar, l: lowBar, c: close, v };
  });
}

/* ────────────────────────────────────────────────────────────────────
   Related news
   ──────────────────────────────────────────────────────────────────── */

/** Channels polled for a token's related headlines. */
const NEWS_CHANNELS = [
  'main',
  'tradfi',
  'binance',
  'major',
  'korea',
  'tier2',
  'tier3',
  'alpha',
  'cz',
  'earn',
  'tfmoves',
];

let rawNewsPoolCache: { at: number; rows: Array<Record<string, unknown>> } | null = null;
const SYMBOL_ALIASES: Record<string, string[]> = {
  BTC: ['BITCOIN', 'BTCUSDT', 'BTCUSD', 'XBT'],
  ETH: ['ETHEREUM', 'ETHUSDT', 'ETHUSD', 'ETHER'],
  SOL: ['SOLANA', 'SOLUSDT', 'SOLUSD'],
  BNB: ['BINANCE COIN', 'BNBUSDT'],
  XRP: ['RIPPLE', 'XRPUSDT'],
  DOGE: ['DOGECOIN', 'DOGEUSDT'],
  ADA: ['CARDANO', 'ADAUSDT'],
  AVAX: ['AVALANCHE', 'AVAXUSDT'],
  LINK: ['CHAINLINK', 'LINKUSDT'],
  TON: ['TONCOIN', 'TONUSDT'],
  HYPE: ['HYPERLIQUID', 'HYPEUSDT'],
  WLFI: ['WORLD LIBERTY'],
};

/** Fetch headlines that mention a symbol or its aliases. */
export async function fetchRelatedNews(symbol: string, coinName = ''): Promise<RelatedNews[]> {
  const key = symbol.toUpperCase();
  const cached = newsCache.get(key);
  if (cached && Date.now() - cached.at < NEWS_TTL_MS) return cached.items;

  let poolRows: Array<Record<string, unknown>> = [];
  if (rawNewsPoolCache && Date.now() - rawNewsPoolCache.at < NEWS_TTL_MS) {
    poolRows = rawNewsPoolCache.rows;
  } else {
    const channels = NEWS_CHANNELS.length > 0 ? NEWS_CHANNELS : EQN_DEFAULT_CHANNELS;
    const batches = await Promise.all(
      channels.map(async (channel) => {
        try {
          const raw = (await fetchJson(
            `${EQN_PUBLIC_ORIGIN}/public/v1/news?channel=${channel}&limit=50`,
          )) as { items?: unknown[] };
          return Array.isArray(raw?.items) ? raw.items : [];
        } catch {
          return [] as unknown[];
        }
      }),
    );

    const seen = new Map<string, Record<string, unknown>>();
    for (const batch of batches) {
      for (const raw of batch) {
        const row = raw as Record<string, unknown>;
        const id = String(row.no ?? row.id ?? '');
        if (id) seen.set(id, row);
      }
    }
    poolRows = [...seen.values()];
    if (poolRows.length > 0) {
      rawNewsPoolCache = { at: Date.now(), rows: poolRows };
    } else if (rawNewsPoolCache) {
      poolRows = rawNewsPoolCache.rows;
    }
  }

  const aliases = new Set<string>([
    key,
    `${key}USDT`,
    `${key}USDC`,
    `${key}USD`,
    `${key}-PERP`,
    ...(SYMBOL_ALIASES[key] ?? []),
  ]);
  if (coinName && coinName.trim().length >= 3) {
    aliases.add(coinName.trim().toUpperCase());
  }
  const aliasRegexes = [...aliases].map((a) => new RegExp(`\\b${escapeRegExp(a)}\\b`));

  const items: RelatedNews[] = [];
  for (const row of poolRows) {
    const coins = (Array.isArray(row.coins) ? row.coins : [])
      .map((c) =>
        typeof c === 'string'
          ? c
          : String((c as Record<string, unknown>)?.symbol ?? (c as Record<string, unknown>)?.code ?? ''),
      )
      .filter(Boolean);

    const title = String(row.title ?? row.en ?? row.titleZh ?? row.zh ?? row.text ?? '').trim();
    const rawSummary = row.summary ?? row.description ?? row.content;
    const ai = (row.ai ?? {}) as Record<string, unknown>;
    const summaryObj = (ai.summary ?? {}) as Record<string, unknown>;
    const summaryText =
      typeof rawSummary === 'string' ? rawSummary : String(summaryObj.text ?? '');
    const tagsList = Array.isArray(row.tags) ? (row.tags as unknown[]).map(String) : [];
    const body = `${title} ${summaryText} ${coins.join(' ')} ${tagsList.join(' ')}`.toUpperCase();

    const tagged = coins.some((c) => aliases.has(c.toUpperCase()));
    const mentioned = aliasRegexes.some((re) => re.test(body));
    if (!tagged && !mentioned) continue;

    const channelList = Array.isArray(row.channels) ? (row.channels as string[]) : [];
    const channel = channelList[0] ?? '';

    items.push({
      id: String(row.no ?? row.id ?? ''),
      time: normalizeEpoch(row.time ?? row.published_ts),
      title,
      source: String(row.source ?? 'FOLDEXC Wire'),
      channel,
      channelLabel: CHANNEL_LABELS[channel] ?? channel,
      coins,
      url: String(row.url ?? ''),
      summary: summaryText.trim(),
    });
  }

  const sorted = items.sort((a, b) => b.time - a.time).slice(0, 40);
  newsCache.set(key, { at: Date.now(), items: sorted });
  return sorted;
}

/** Human labels for the channels polled for related news. */
const CHANNEL_LABELS: Record<string, string> = {
  main: 'Main',
  tradfi: 'TradFi',
  binance: 'Binance',
  tier2: 'Tier-2',
  tier3: 'Tier-3',
  korea: 'Korea',
  alpha: 'Alpha',
  hl: 'Hyperliquid',
  major: 'Big Moves',
  tfmoves: 'US Stocks',
  cz: 'CZ',
  elon: 'Elon',
  earn: 'Earn',
  oi: 'OI',
  pricechange: 'Price',
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Coerce a timestamp to epoch milliseconds. */
export function normalizeEpoch(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value < 1e11 ? value * 1000 : value;
  }
  const parsed = Date.parse(String(value ?? ''));
  return Number.isFinite(parsed) ? parsed : Date.now();
}

/* ────────────────────────────────────────────────────────────────────
   The modal payload
   ──────────────────────────────────────────────────────────────────── */

/** Load everything the token detail modal needs. */
export async function loadTokenDetail(
  symbol: string,
  timeframe: Timeframe = '1h',
): Promise<TokenDetail | null> {
  const clean = symbol.trim().toUpperCase();
  if (!clean) return null;

  const market = await fetchEqnMarket();
  const coins = decodeCoins(market);
  let coin =
    coins.find((c) => c.symbol.toUpperCase() === clean) ??
    coins.find((c) => c.symbol.toUpperCase().startsWith(clean));

  if (!coin) {
    const asset = ALL_ASSETS.find((a) => a.symbol.toUpperCase() === clean);
    if (asset) {
      coin = {
        id: asset.symbol.toLowerCase(),
        symbol: asset.symbol,
        name: asset.name,
        rank: 0,
        price: 0,
        marketCap: 0,
        fdv: 0,
        volume24h: 0,
        change1h: 0,
        change24h: 0,
        change7d: 0,
        low7d: 0,
        high7d: 0,
        circulating: 0,
        maxSupply: 0,
        icon: asset.logoUri ?? '',
        group: asset.category === 'stonk' ? 3 : 0,
        pair: '',
        venues: asset.perpCoin ? ['Jupiter Perp'] : [],
        spark: [],
      };
    } else {
      const dexPairs = await loadSolanaDiscoveryPairs().catch(() => []);
      const dex = dexPairs.find(
        (p) => p.symbol.toUpperCase() === clean || p.mint.toUpperCase() === clean,
      );
      if (!dex) return null;
      coin = {
        id: dex.mint,
        symbol: dex.symbol,
        name: dex.name,
        rank: 0,
        price: dex.priceUsd,
        marketCap: dex.marketCap || dex.fdv,
        fdv: dex.fdv || dex.marketCap,
        volume24h: dex.volume24h,
        change1h: dex.priceChange.h1,
        change24h: dex.priceChange.h24,
        change7d: dex.priceChange.h24,
        low7d: dex.priceUsd * 0.9,
        high7d: dex.priceUsd * 1.1,
        circulating: dex.priceUsd > 0 && dex.marketCap > 0 ? dex.marketCap / dex.priceUsd : 0,
        maxSupply: 0,
        icon: dex.icon,
        group: 0,
        pair: '',
        venues: [`Solana ${dex.dexId}`],
        spark: [],
      };
    }
  }

  const symUpper = coin.symbol.toUpperCase();
  const isStonk = isEquitySymbol(symUpper) || symUpper.includes(':');
  const pair = isStonk ? null : resolvePair(coin.symbol, coin.pair);

  let series: Kline[] = [];
  let chartSource = `${symUpper} · Market Feed`;

  // 1. Binance Spot (crypto only)
  if (!isStonk && pair) {
    try {
      const cached = klineCache.get(`spot|${pair}|${timeframe}`);
      if (cached && Date.now() - cached.at < KLINE_TTL_MS) {
        series = cached.rows;
        chartSource = `Binance Spot · ${pair}`;
      } else {
        const rows = await fetchKlines(pair, timeframe);
        if (rows.length > 0) {
          series = rows;
          chartSource = `Binance Spot · ${pair}`;
          klineCache.set(`spot|${pair}|${timeframe}`, { at: Date.now(), rows });
        }
      }
    } catch {
      series = [];
    }
  }

  // 2. Binance USD-M Perps fallback (crypto only)
  if (!isStonk && series.length === 0) {
    const perpPair = pair ?? `${coin.symbol.replace(/[^A-Za-z0-9]/g, '').toUpperCase()}USDT`;
    try {
      const cached = klineCache.get(`fapi|${perpPair}|${timeframe}`);
      if (cached && Date.now() - cached.at < KLINE_TTL_MS) {
        series = cached.rows;
        chartSource = `Binance Perp · ${perpPair}`;
      } else {
        const rows = await fetchBinancePerpKlines(perpPair, timeframe);
        if (rows.length > 0) {
          series = rows;
          chartSource = `Binance Perp · ${perpPair}`;
          klineCache.set(`fapi|${perpPair}|${timeframe}`, { at: Date.now(), rows });
        }
      }
    } catch {
      series = [];
    }
  }

  // 3. Perp Feeds (360 intervals, with 1h/4h/1d fallback)
  if (series.length === 0) {
    const bare = symUpper.replace(/^[A-Z0-9]+:/i, '').replace(/X$/i, '');
    const resolvedHip3 = isStonk ? await resolveHip3Coin(symUpper) : null;
    const hlCandidates = isStonk
      ? Array.from(new Set([resolvedHip3, `xyz:${bare}`].filter((c): c is string => Boolean(c && c.includes(':')))))
      : [symUpper];
    const tfCandidates = Array.from(new Set<typeof timeframe>([timeframe, '1h', '4h', '1d']));
    const endTime = Date.now();
    for (const candidate of hlCandidates) {
      for (const tf of tfCandidates) {
        try {
          const spanMs = (INTERVAL_MS[tf] ?? 3600_000) * 360;
          const hlRows = (await loadPerpCandles(
            candidate,
            tf,
            endTime - spanMs,
            endTime,
          )) as Kline[] | null;
          if (Array.isArray(hlRows) && hlRows.length >= 2) {
            const lastClose = hlRows[hlRows.length - 1]?.c ?? 0;
            if (coin.price > 0 && lastClose > 0 && Math.abs(lastClose - coin.price) / coin.price > 0.5) {
              continue;
            }
            if (hlRows.length >= 10) {
              series = hlRows;
              chartSource = `Perp Feed · ${symUpper}-USD`;
              break;
            }
            if (hlRows.length > series.length) {
              series = hlRows;
              chartSource = `Perp Feed · ${symUpper}-USD`;
            }
          }
        } catch {
          // try next candidate
        }
      }
      if (series.length >= 10) break;
    }
  }

  // 4. Solana DEX Pool OHLCV (DexScreener + GeckoTerminal)
  if (series.length === 0) {
    try {
      const cached = klineCache.get(`dex|${coin.symbol.toUpperCase()}|${timeframe}`);
      if (cached && Date.now() - cached.at < KLINE_TTL_MS) {
        series = cached.rows;
        chartSource = `Solana DEX · ${coin.symbol.toUpperCase()}/USDC`;
      } else {
        const dexRows = await fetchSolanaDexKlines(coin.symbol, timeframe);
        if (dexRows.length >= 2) {
          series = dexRows;
          chartSource = `Solana DEX · ${coin.symbol.toUpperCase()}/USDC`;
          klineCache.set(`dex|${coin.symbol.toUpperCase()}|${timeframe}`, {
            at: Date.now(),
            rows: dexRows,
          });
        }
      }
    } catch {
      series = [];
    }
  }

  // 5. CoinGecko /ohlc fallback for mid/small-cap coins
  if (series.length === 0 && !isStonk && coin.id) {
    try {
      const cached = klineCache.get(`cg|${coin.id}|${timeframe}`);
      if (cached && Date.now() - cached.at < KLINE_TTL_MS) {
        series = cached.rows;
        chartSource = `CoinGecko · ${symUpper}/USD`;
      } else {
        const cgRows = await fetchCoinGeckoKlines(coin, timeframe);
        if (cgRows.length >= 2) {
          series = cgRows;
          chartSource = `CoinGecko · ${symUpper}/USD`;
          klineCache.set(`cg|${coin.id}|${timeframe}`, { at: Date.now(), rows: cgRows });
        }
      }
    } catch {
      series = [];
    }
  }

  // 6. Sparkline-to-OHLC / stats fallback so zero coins ever render an empty chart
  if (series.length === 0) {
    series = sparkToSeries(coin, timeframe);
  }
  if (series.length < 2) {
    series = syntheticOhlcFromStats(coin, timeframe);
  }

  if (coin.price <= 0 && series.length > 0) {
    coin.price = series[series.length - 1].c;
  }

  const news = await fetchRelatedNews(coin.symbol, coin.name);

  // A headline is an "event" on the chart when it falls inside the
  // charted window.
  const first = series[0]?.t ?? 0;
  const last = series[series.length - 1]?.t ?? 0;
  const eventTimes = news
    .map((n) => n.time)
    .filter((t) => t >= first && t <= last);

  return {
    coin,
    series,
    interval: timeframe,
    chartSource,
    news,
    eventTimes,
    updatedAt: Date.now(),
  };
}
