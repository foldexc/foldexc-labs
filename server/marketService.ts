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

import { EQN_DEFAULT_CHANNELS } from '../src/data/eqnChannels';

/* ────────────────────────────────────────────────────────────────────
   Caches
   ──────────────────────────────────────────────────────────────────── */

/** The eqn market snapshot is heavy; keep it for 20 seconds. */
const MARKET_TTL_MS = 20_000;
let marketCache: { at: number; raw: Record<string, unknown> } | null = null;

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
      'user-agent': 'smoney-gateway/1.0 (+https://smoney.app)',
    },
  });
  if (!res.ok) throw new Error(`upstream responded ${res.status}`);
  return await res.json();
}

/* ────────────────────────────────────────────────────────────────────
   eqn market snapshot
   ──────────────────────────────────────────────────────────────────── */

/** Fetch (and cache) the raw eqn market snapshot, with stale in-memory fallback. */
export async function fetchEqnMarket(): Promise<Record<string, unknown>> {
  if (marketCache && Date.now() - marketCache.at < MARKET_TTL_MS) {
    return marketCache.raw;
  }
  try {
    const raw = (await fetchJson(`${EQN_ORIGIN}/api/v1/market`)) as Record<string, unknown>;
    marketCache = { at: Date.now(), raw };
    return raw;
  } catch (err) {
    if (marketCache) return marketCache.raw;
    throw err;
  }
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
    const price = Number(obj.p ?? 0);
    const marketCap = Number(obj.mc ?? 0);

    // FDV is the price times the maximum supply. eqn does not publish
    // it directly, but the two inputs it does publish are exact.
    const fdv =
      maxSupply > 0 && circulating > 0
        ? (marketCap / circulating) * maxSupply
        : marketCap;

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
  '15m': 96,
  '1h': 168,
  '4h': 180,
  '1d': 120,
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

/** Fetch OHLCV bars for a pair from Binance's public klines API. */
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

/**
 * Build a fallback series from eqn's normalised 7-day sparkline.
 *
 * The sparkline carries no absolute prices, so the synthetic series is
 * anchored on the coin's current price and shaped by the sparkline.
 * It is only used when the venue has no klines at all.
 */
function sparkToSeries(coin: CoinDetail): Kline[] {
  const points = coin.spark;
  if (points.length < 2 || coin.price <= 0) return [];

  const low = Math.min(...points);
  const high = Math.max(...points);
  const span = high - low || 1;
  const now = Date.now();
  const step = (7 * 24 * 3600 * 1000) / (points.length - 1);

  return points.map((p, i) => {
    const price = coin.price * (0.94 + ((p - low) / span) * 0.12);
    const t = now - (points.length - 1 - i) * step;
    return { t, o: price, h: price, l: price, c: price, v: 0 };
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

/** Fetch headlines that mention a symbol. */
export async function fetchRelatedNews(symbol: string): Promise<RelatedNews[]> {
  const key = symbol.toUpperCase();
  const cached = newsCache.get(key);
  if (cached && Date.now() - cached.at < NEWS_TTL_MS) return cached.items;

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

  const items: RelatedNews[] = [];
  for (const row of seen.values()) {
    const coins = (Array.isArray(row.coins) ? row.coins : [])
      .map((c) =>
        typeof c === 'string'
          ? c
          : String((c as Record<string, unknown>)?.symbol ?? (c as Record<string, unknown>)?.code ?? ''),
      )
      .filter(Boolean);

    // The public API serves `title` (English) and `titleZh`; the older
    // website API served `en`/`zh`. Accept both so the related-news
    // panel never renders an empty headline.
    const title = String(row.title ?? row.en ?? row.titleZh ?? row.zh ?? '').trim();
    const body = `${title} ${coins.join(' ')}`.toUpperCase();

    // A story is "related" when the coin is tagged on it, or the
    // headline mentions the ticker outright.
    const tagged = coins.some((c) => c.toUpperCase() === key);
    const mentioned = new RegExp(`\\b${escapeRegExp(key)}\\b`).test(body);
    if (!tagged && !mentioned) continue;

    const channelList = Array.isArray(row.channels) ? (row.channels as string[]) : [];
    const channel = channelList[0] ?? '';
    const ai = (row.ai ?? {}) as Record<string, unknown>;
    const summary = (ai.summary ?? {}) as Record<string, unknown>;
    // `summary` is a plain string on the public API and an object on the
    // legacy one.
    const rawSummary = row.summary;
    const summaryText =
      typeof rawSummary === 'string'
        ? rawSummary
        : String(summary.text ?? '');

    items.push({
      id: String(row.no ?? row.id ?? ''),
      time: normalizeEpoch(row.time ?? row.published_ts),
      title,
      source: String(row.source ?? 'Equation News'),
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
  const coin =
    coins.find((c) => c.symbol.toUpperCase() === clean) ??
    coins.find((c) => c.symbol.toUpperCase().startsWith(clean));

  if (!coin) return null;

  const pair = resolvePair(coin.symbol, coin.pair);

  let series: Kline[] = [];
  let chartSource = 'eqn.news sparkline';
  if (pair) {
    try {
      const cached = klineCache.get(`${pair}|${timeframe}`);
      if (cached && Date.now() - cached.at < KLINE_TTL_MS) {
        series = cached.rows;
        chartSource = `${pair} · Binance spot`;
      } else {
        const rows = await fetchKlines(pair, timeframe);
        if (rows.length > 0) {
          series = rows;
          chartSource = `${pair} · Binance spot`;
          klineCache.set(`${pair}|${timeframe}`, { at: Date.now(), rows });
        }
      }
    } catch {
      series = [];
    }
  }

  if (series.length === 0) {
    series = sparkToSeries(coin);
  }

  const news = await fetchRelatedNews(coin.symbol);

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
