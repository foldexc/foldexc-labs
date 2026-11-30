/**
 * Token detail client.
 *
 * Talks to the gateway's `/api/token/:symbol` route, which bundles the
 * coin fundamentals, the OHLCV chart series, the news timestamps that
 * belong on the chart and the related headlines.
 */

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

/** Load the token detail payload for a symbol. */
export async function fetchTokenDetail(
  symbol: string,
  timeframe: Timeframe = '1h',
): Promise<TokenDetail> {
  const res = await fetch(
    `${GATEWAY}/token/${encodeURIComponent(symbol)}?timeframe=${timeframe}`,
    { cache: 'no-store' },
  );
  if (!res.ok) {
    if (res.status === 404) throw new Error(`No market data for ${symbol}`);
    throw new Error('Could not load token details');
  }
  return (await res.json()) as TokenDetail;
}
