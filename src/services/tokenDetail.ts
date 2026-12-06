/**
 * Token detail client.
 *
 * Talks to the gateway's `/api/token/:symbol` route, which bundles the
 * coin fundamentals, the OHLCV chart series, the news timestamps that
 * belong on the chart and the related headlines.
 */

import {
  fetchAndCacheOhlcv,
  getCachedOhlcv,
  makeOhlcvKey,
  prefetchOtherTimeframes,
} from './ohlcvCache';

/** Base URL for the FOLDEXC gateway. */
const GATEWAY = import.meta.env.DEV ? '/api' : (import.meta.env.VITE_GATEWAY_URL ?? '/api');

/** The timeframes the chart offers. */
export const TIMEFRAMES = ['15m', '1h', '4h', '1d'] as const;
export type Timeframe = (typeof TIMEFRAMES)[number];

/** Label shown on each timeframe pill. */
export const TIMEFRAME_LABEL: Record<Timeframe, string> = {
  '15m': '15M',
  '1h': '1H',
  '4h': '4H',
  '1d': '1D',
};

/** Synchronous optimistic seed passed from table rows on click. */
export interface TokenSeedData {
  symbol?: string;
  name?: string;
  logo?: string;
  price?: number;
  change1h?: number;
  change24h?: number;
  change7d?: number;
  volume24h?: number;
  liquidity?: number;
  marketCap?: number;
  fdv?: number;
  low7d?: number;
  high7d?: number;
  circulating?: number;
  maxSupply?: number;
  rank?: number;
  venues?: string[];
  dexId?: string;
  pairAddress?: string;
  quoteSymbol?: string;
  coingeckoId?: string;
  pairCreatedAt?: number | null;
  mint?: string;
  url?: string;
  txns24h?: { buys: number; sells: number };
  spark?: number[];
}

/** One OHLCV bar. */
export interface Kline {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

/** The coin record the modal shows. */
export interface TokenCoin {
  id: string;
  symbol: string;
  name: string;
  rank: number;
  price: number;
  marketCap: number;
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
  pair: string;
  venues: string[];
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
  source: string;
  coin: TokenCoin;
  series: Kline[];
  interval: Timeframe;
  chartSource: string;
  news: RelatedNews[];
  eventTimes: number[];
  updatedAt: number;
}

async function fetchTokenDetailRaw(
  symbol: string,
  timeframe: Timeframe,
  coingeckoId?: string,
): Promise<TokenDetail> {
  const qs = new URLSearchParams({ timeframe });
  if (coingeckoId) qs.set('id', coingeckoId);
  const res = await fetch(
    `${GATEWAY}/token/${encodeURIComponent(symbol)}?${qs.toString()}`,
    { cache: 'no-store' },
  );
  if (!res.ok) {
    if (res.status === 404) throw new Error(`No market data for ${symbol}`);
    throw new Error('Could not load token details');
  }
  return (await res.json()) as TokenDetail;
}

/** Synchronous cache lookup for instant 0ms timeframe switching. */
export function getCachedTokenDetail(
  symbol: string,
  timeframe: Timeframe,
): { data: TokenDetail; stale: boolean } | null {
  return getCachedOhlcv<TokenDetail>(makeOhlcvKey('token', symbol, timeframe));
}

/** Prefetch all remaining timeframes for a symbol in parallel in the background. */
export function prefetchTokenTimeframes(
  symbol: string,
  activeTimeframe: Timeframe,
  coingeckoId?: string,
): void {
  prefetchOtherTimeframes(
    TIMEFRAMES,
    activeTimeframe,
    (tf) => makeOhlcvKey('token', symbol, tf),
    (tf) => fetchTokenDetailRaw(symbol, tf, coingeckoId),
  );
}

/** Load the token detail payload for a symbol with 45s SWR cache + background prefetch. */
export async function fetchTokenDetail(
  symbol: string,
  timeframe: Timeframe = '1h',
  coingeckoId?: string,
): Promise<TokenDetail> {
  const key = makeOhlcvKey('token', symbol, timeframe);
  const cached = getCachedOhlcv<TokenDetail>(key);
  if (cached) {
    if (cached.stale) {
      void fetchAndCacheOhlcv(key, () => fetchTokenDetailRaw(symbol, timeframe, coingeckoId));
    }
    prefetchTokenTimeframes(symbol, timeframe, coingeckoId);
    return cached.data;
  }

  const fresh = await fetchAndCacheOhlcv(key, () => fetchTokenDetailRaw(symbol, timeframe, coingeckoId));
  prefetchTokenTimeframes(symbol, timeframe, coingeckoId);
  return fresh;
}

/** Pre-warm CoinGecko OHLCV cache on row hover so modal opens in <300ms. */
export function prefetchCoinGeckoOhlcv(opts: {
  pairAddress?: string;
  mint?: string;
  coingeckoId?: string;
  timeframe?: Timeframe;
}): void {
  const tf = opts.timeframe ?? '1h';
  const param = opts.pairAddress
    ? `pair=${encodeURIComponent(opts.pairAddress)}`
    : opts.coingeckoId
      ? `id=${encodeURIComponent(opts.coingeckoId)}`
      : opts.mint
        ? `mint=${encodeURIComponent(opts.mint)}`
        : '';
  if (!param) return;
  const key = makeOhlcvKey('cg-ohlcv', param, tf);
  const cached = getCachedOhlcv<unknown>(key);
  if (cached && !cached.stale) return;
  void fetchAndCacheOhlcv(key, async () => {
    const res = await fetch(`${GATEWAY}/coingecko/ohlcv?${param}&tf=${tf}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  });
}

/** Warm the Solana token detail cache on row hover before click. */
export function prefetchSolanaToken(mint: string, timeframe: Timeframe = '1h'): void {
  const clean = mint.trim();
  if (!clean) return;
  const key = makeOhlcvKey('solana', clean, timeframe);
  const cached = getCachedOhlcv<unknown>(key);
  if (cached && !cached.stale) return;
  void fetchAndCacheOhlcv(key, async () => {
    const res = await fetch(
      `${GATEWAY}/token/solana/${encodeURIComponent(clean)}?timeframe=${timeframe}`,
      { cache: 'no-store' },
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  });
}
