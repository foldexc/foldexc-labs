/**
 * eqn.news data client.
 *
 * The News and Markets workspaces read live data from eqn.news through
 * the FOLDEXC gateway (port 8787), which proxies the upstream and
 * normalises the wire format. This module only deals with the
 * normalised shapes the gateway returns.
 */
/** Base URL for the FOLDEXC gateway. */
const GATEWAY = import.meta.env.DEV ? '/api' : (import.meta.env.VITE_GATEWAY_URL ?? '/api');

/* ────────────────────────────────────────────────────────────────────
   News
   ──────────────────────────────────────────────────────────────────── */

/**
 * The kind of asset a story mentions.
 *
 * `crypto` assets are priced from the live market snapshot and carry a
 * crypto logo. `stonk` assets are equities and ETFs — they never get a
 * crypto logo, and their price comes from the headline when the
 * headline states one.
 */
export type AssetType = 'crypto' | 'stonk';

/** One asset mentioned by a story. */
export interface RelatedToken {
  symbol: string;
  name: string;
  /** Whether this is a crypto token or a TradFi equity. */
  assetType: AssetType;
  price: number;
  change24h: number;
  /** eqn's icon content-hash filename — empty for a stonk. */
  icon: string;
  rank: number;
  /** True when the price was read out of the headline. */
  priceFromHeadline: boolean;
  /** ETF / commodity / index, when the asset is not a single company. */
  instrument?: 'etf' | 'commodity' | 'index';
}

/**
 * The nested reply or quote a social post carries.
 *
 * A reply answers another post; a quote reposts another post. Either
 * way the original post travels with the story, and the feed renders
 * it as a sub-card beneath the headline.
 */
export interface NewsContext {
  /** `reply` or `quote`. */
  kind: 'reply' | 'quote';
  /** The handle the context came from, without the `@`. */
  handle: string;
  /** The display name of that handle, when upstream has one. */
  name: string;
  /** The text of the context post. */
  text: string;
  /** How many photos the context post carried. */
  photos: number;
  /** How many videos the context post carried. */
  videos: number;
}

/** One headline from the eqn.news feed. */
export interface NewsStory {
  id: string;
  /** Epoch milliseconds of publication. */
  time: number;
  /** Every channel the story was cross-posted to. */
  channels: string[];
  /** The channel the story is filed under. */
  channel: string;
  /** Short label for that channel, e.g. "Binance". */
  channelLabel: string;
  /** Coarse content type: news, macro, listing, major, tweet, price… */
  kind: string;
  /** The publisher's display name, e.g. "Binance EN". */
  source: string;
  /** The publisher's stable key, e.g. `binance_en`. */
  sourceSlug?: string;
  /** The publisher's mark, e.g. `src/binance.webp`. */
  sourceIcon?: string;
  title: string;
  titleZh: string;
  summary: string;
  /** AI-generated bullet points, when the feed provides them. */
  points: string[];
  /** Longer AI digest paragraphs. */
  paragraphs: string[];
  coins: string[];
  /**
   * Assets this story mentions, with a live price and 24h move.
   *
   * Combines the story's own `coins[]` tags with tickers extracted from
   * the headline and body, then resolves them against the live market
   * snapshot.
   */
  relatedTokens: RelatedToken[];
  /**
   * The nested reply / quote this post carries.
   *
   * `undefined` for an ordinary headline — the feed only draws the
   * sub-card for the posts that actually answer or quote another one.
   */
  context?: NewsContext;
  /** Permalink on eqn.news. */
  url: string;
  /** Original article / tweet. */
  sourceUrl: string;
}

/** The full flash feed response. */
export interface NewsFeed {
  source: string;
  /** Channels that were polled. */
  channels: string[];
  total: number;
  nextCursor: string | null;
  items: NewsStory[];
}

/* ────────────────────────────────────────────────────────────────────
   Markets
   ──────────────────────────────────────────────────────────────────── */

/** One coin in the global market snapshot. */
export interface MarketCoin {
  id: string;
  symbol: string;
  name: string;
  rank: number;
  price: number;
  marketCap: number;
  volume24h: number;
  change1h: number;
  change24h: number;
  change7d: number;
  /**
   * Asset class: 0 native crypto, 1 stablecoin, 2 wrapped/staked
   * derivative, 3 real-world asset (tokenised gold, treasuries…).
   */
  group: number;
  low7d: number;
  high7d: number;
  circulating: number;
  maxSupply: number;
  /** Normalised 7-day sparkline, 0 = low, 1 = high. */
  spark: number[];
  icon: string;
  pair: string;
  onBinance: boolean;
  /** Bitmask over Binance venues: 1 = spot, 2 = perp, 3 = both. */
  binanceMask?: number;
  /**
   * Crypto or a real-world asset.
   *
   * A tokenised wrapper of NVIDIA is a stock, not a coin, and the
   * two must never be confused on screen.
   */
  assetType: 'crypto' | 'stonk';
  /** What kind of real-world instrument, when `assetType` is `stonk`. */
  instrument: 'equity' | 'etf' | 'commodity' | 'index' | '';
  /** The ticker a reader would actually type, e.g. `NVDA` for `NVDAB`. */
  underlying: string;
}

/** Fear & Greed index reading. */
export interface FearGreed {
  value: number;
  label: string;
  /** Epoch milliseconds of the reading. */
  at: number;
  /** Recent daily readings, oldest first. */
  history: Array<{ value: number; at: number }>;
}
/** One row of the liquidation leaderboard. */
export interface LiquidationRow {
  symbol: string;
  name: string;
  /** Long-liquidation volume in USD. */
  longUsd: number;
  /** Short-liquidation volume in USD. */
  shortUsd: number;
  /** Combined liquidation volume in USD. */
  totalUsd: number;
  icon: string;
}

/** Exchange-level long/short liquidation split. */
export interface ExchangeLiquidation {
  name: string;
  longUsd: number;
  shortUsd: number;
  totalUsd: number;
}

/** The full global market snapshot. */
export interface MarketSnapshot {
  source: string;
  updatedAt: number;
  global: {
    totalMarketCap: number;
    volume24h: number;
    marketCapChange24h: number;
    btcDominance: number;
    ethDominance: number;
    stablecoinShare: number;
    /** Total market cap over 7 days, in billions. */
    marketCapHistory: number[];
  };
  fearGreed: FearGreed | null;
  liquidations: {
    longUsd: number;
    shortUsd: number;
    totalUsd: number;
    change24h: number;
    /** Breakdown per window, keyed "1h" / "4h" / "24h". */
    windows: Record<string, { longUsd: number; shortUsd: number; totalUsd: number }>;
    top: LiquidationRow[];
    /** 30-day daily history: [epoch seconds, long millions, short millions]. */
    history: number[][];
  };
  exchanges: ExchangeLiquidation[];
  coins: MarketCoin[];
}

/* ────────────────────────────────────────────────────────────────────
   Fetchers
   ──────────────────────────────────────────────────────────────────── */

/**
 * Fetch the live headline feed.
 *
 * `channels` may be a single channel or a list. The gateway polls them
 * in parallel and merges the results.
 */
export async function fetchNews(
  options: { limit?: number; channels?: string[] } = {},
): Promise<NewsFeed> {
  const params = new URLSearchParams();
  params.set('limit', String(options.limit ?? 40));
  if (options.channels?.length) {
    params.set('ch', options.channels.join(','));
  }
  const res = await fetch(`${GATEWAY}/news?${params.toString()}`, { cache: 'no-store' });
  if (!res.ok) throw new Error('Could not load the news feed');
  const json = (await res.json()) as NewsFeed;
  return { ...json, items: json.items ?? [] };
}

/**
 * Fetch one story in full.
 *
 * The upstream REST API exposes a single-story endpoint that carries the
 * whole text in every language plus the structured `ai` block. The
 * article reader calls this when a story is opened, so the reader shows
 * the complete article rather than only the digest that happens to be
 * on the feed row.
 *
 * A failure here is not fatal — the caller keeps the feed row's copy.
 */
export async function fetchNewsStory(no: string | number): Promise<NewsStory | null> {
  if (no === '' || no === null || no === undefined) return null;
  try {
    const res = await fetch(`${GATEWAY}/news/${encodeURIComponent(String(no))}`);
    if (!res.ok) return null;
    const json = (await res.json()) as { story?: NewsStory };
    return json.story ?? null;
  } catch {
    return null;
  }
}

/** Fetch the live global market snapshot. */
export async function fetchMarkets(): Promise<MarketSnapshot> {
  const res = await fetch(`${GATEWAY}/markets?live=1`, { cache: 'no-store' });
  if (!res.ok) throw new Error('Could not load market data');
  return (await res.json()) as MarketSnapshot;
}

/**
 * The per-channel counts shown in the left rail.
 *
 * `today` is how many stories each channel published since midnight,
 * and `lastActive` is the epoch of its most recent story — so a
 * channel that is quiet today can still show when it last spoke.
 */
export interface ChannelCounts {
  /** Stories published today, keyed by channel. */
  counts: Record<string, number>;
  /** The most recent story per channel, as epoch milliseconds. */
  lastActive: Record<string, number>;
  /** The sum of every channel's count. */
  total: number;
}

/**
 * Fetch the per-channel story counts.
 *
 * Used by the left rail to badge each channel. The gateway caches
 * the answer for a minute, so this call is cheap.
 */
export async function fetchChannelCounts(): Promise<ChannelCounts> {
  const res = await fetch(`${GATEWAY}/news/channels`);
  if (!res.ok) throw new Error('Could not load channel counts');
  const json = (await res.json()) as Partial<ChannelCounts>;
  return {
    counts: json.counts ?? {},
    lastActive: json.lastActive ?? {},
    total: json.total ?? 0,
  };
}

/**
 * URL of a coin icon proxied through the gateway.
 *
 * eqn.news serves icons by content-hash filename; the gateway proxies
 * them so the browser never makes a cross-origin request.
 */
export function coinIconUrl(filename: string | undefined): string | undefined {
  if (!filename) return undefined;
  if (/^(https?:\/\/|\/)/i.test(filename)) return filename;
  return `${GATEWAY}/eqn/icon/${encodeURIComponent(filename)}`;
}

/* ────────────────────────────────────────────────────────────────────
   Formatting helpers
   ──────────────────────────────────────────────────────────────────── */

/** Compact USD notation: $1.23T, $45.6B, $789M. */
export function formatUsdCompact(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1e12) return `$${(value / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `$${(value / 1e9).toFixed(1)}B`;
  if (abs >= 1e6) return `$${(value / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `$${(value / 1e3).toFixed(1)}K`;
  return `$${value.toFixed(2)}`;
}

/** Compact price that keeps small-cap tokens readable. */
export function formatPrice(value: number): string {
  const abs = Math.abs(value);
  if (abs === 0) return '0';
  if (abs >= 1000) return value.toFixed(2);
  if (abs >= 1) return value.toFixed(3);
  if (abs >= 0.01) return value.toFixed(4);
  return value.toPrecision(3);
}

/** Relative time for a feed row. */
export function timeAgo(epochMs: number): string {
  const seconds = Math.max(0, Math.floor((Date.now() - epochMs) / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}

/**
 * Format a live price for a token pill.
 *
 * Shows a dollar sign and keeps small-cap tokens readable — a token
 * trading at $0.000192 must not collapse to `$0`.
 */
export function formatTokenPrice(value: number): string {
  const abs = Math.abs(value);
  if (abs === 0) return '$0';
  if (abs >= 1000) return `$${value.toFixed(2)}`;
  if (abs >= 1) return `$${value.toFixed(3)}`;
  if (abs >= 0.01) return `$${value.toFixed(4)}`;
  return `$${value.toPrecision(3)}`;
}

/** Clock time (HH:MM:SS) for a feed row. */
export function clockTime(epochMs: number): string {
  return new Date(epochMs).toLocaleTimeString('en-US', { hour12: false });
}

/** Fear & Greed bucket → colour tone. */
export function fearGreedTone(value: number): 'rose' | 'amber' | 'emerald' {
  if (value <= 25) return 'rose';
  if (value <= 55) return 'amber';
  return 'emerald';
}

/**
 * Filter the market down to native crypto assets.
 *
 * eqn.news' own market page excludes stablecoins, wrapped derivatives
 * and tokenised real-world assets; matching that keeps the heatmap and
 * the movers lists consistent with the source.
 */
export function nativeCrypto(coins: MarketCoin[]): MarketCoin[] {
  return dedupeBySymbol(coins.filter((c) => c.group === 0));
}

/**
 * Collapse the coins that share a ticker.
 *
 * The upstream market lists several chains under one ticker — `DAI`
 * is both Dai and DAI on PulseChain, `B` is both BounceBit and
 * another network's `B`. Every table here is keyed by the ticker and
 * every row opens the token modal by ticker, so a duplicate would
 * render two rows for the same key and make the modal jump between
 * the two coins.
 *
 * The largest coin of a ticker wins — it is the one the ticker
 * actually refers to.
 */
export function dedupeBySymbol(coins: MarketCoin[]): MarketCoin[] {
  const best = new Map<string, MarketCoin>();
  for (const c of coins) {
    const key = c.symbol.toUpperCase();
    const held = best.get(key);
    if (!held || (c.marketCap ?? 0) > (held.marketCap ?? 0)) best.set(key, c);
  }
  return [...best.values()];
}
