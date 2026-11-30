/**
 * Equity detail client.
 *
 * An equity is not a crypto token, so it does not use the token detail
 * endpoint. The gateway serves a separate payload for a TradFi name:
 * the ticker, the company, the listing venue, and — when a headline
 * states one — a price and the move.
 */

/** Base URL for the FOLDEXC gateway. */
const GATEWAY = import.meta.env.DEV ? '/api' : (import.meta.env.VITE_GATEWAY_URL ?? '/api');

/** What kind of instrument an equity is. */
export type EquityInstrument = 'equity' | 'etf' | 'commodity' | 'index';

/** The equity record the modal shows. */
export interface Equity {
  symbol: string;
  name: string;
  instrument: EquityInstrument;
  /** The listing venue, when it is known. */
  exchange: string | null;
  price: number;
  changePct: number;
  /** True when the price was read out of a headline. */
  priceFromHeadline: boolean;
  /** The headline the price came from. */
  priceSource: string;
}

/** A headline about the equity. */
export interface EquityNews {
  id: string;
  time: number;
  title: string;
  source: string;
  channel: string;
  channelLabel: string;
}

/** The whole equity payload. */
export interface EquityDetail {
  source: string;
  equity: Equity;
  news: EquityNews[];
}

/** Load the equity detail payload for a ticker. */
export async function fetchEquityDetail(symbol: string): Promise<EquityDetail> {
  const res = await fetch(`${GATEWAY}/equity/${encodeURIComponent(symbol)}`);
  if (!res.ok) {
    if (res.status === 404) throw new Error(`No equity data for ${symbol}`);
    throw new Error('Could not load equity details');
  }
  return (await res.json()) as EquityDetail;
}
