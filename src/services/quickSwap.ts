/**
 * Quick Swap — a live USDC ↔ SOL quote for the right rail.
 *
 * The card sits next to the watchlist, so the numbers it shows have to
 * agree with the numbers above it. That means the quote is priced off
 * the *same* live SOL price the watchlist renders — the shared market
 * snapshot — and not off a hard-coded fallback that can be months old.
 *
 * The quote itself comes from Jupiter's lite API through the gateway
 * (`/api/terminal/quote`), so the browser never makes a cross-origin
 * request and the rate limit is paid once per request instead of once
 * per client. When Jupiter cannot be reached the rate is derived from
 * the live SOL price, so the card still shows a truthful number.
 */

import { GATEWAY_BASE } from './workspaceApi';

/** The quote currency of the card. */
export const QUICK_SWAP_QUOTE = 'USDC';

/** The asset the card trades. */
export const QUICK_SWAP_SYMBOL = 'SOL';

/** One side of a quick-swap quote. */
export interface QuickSwapQuote {
  /** Units of the input token that were quoted. */
  inAmount: number;
  /** Units of the output token the quote buys. */
  outAmount: number;
  /** The output units per input unit — the card's headline rate. */
  rate: number;
  /** The USDC price of one output token. */
  outputPriceUsd: number;
  /** Price impact, in percent. */
  priceImpactPct: number;
  /** The venues along the route. */
  route: string[];
  /** `live` when Jupiter answered, `derived` when the price was local. */
  source: 'live' | 'derived';
  /** Epoch millis of the quote. */
  at: number;
}

/** The shape of the gateway's quote response. */
interface GatewayQuote {
  inAmount?: number;
  outAmount?: number;
  priceImpactPct?: number;
  route?: string[];
  source?: 'live' | 'derived';
  outputPriceUsd?: number;
}

/**
 * Quote a USDC ↔ SOL swap.
 *
 * @param amount    Units of the input token.
 * @param direction Which way the swap goes.
 * @param solPrice  The live SOL price in USDC, used for the fallback.
 */
export async function fetchQuickSwapQuote(
  amount: number,
  direction: 'usdc-to-sol' | 'sol-to-usdc',
  solPrice: number,
): Promise<QuickSwapQuote | null> {
  if (!(amount > 0)) return null;

  try {
    const res = await fetch(
      `${GATEWAY_BASE}/terminal/quote?symbol=${QUICK_SWAP_SYMBOL}&amount=${amount}&direction=${direction}`,
      { headers: { accept: 'application/json' } },
    );
    if (!res.ok) throw new Error(`gateway ${res.status}`);
    const json = (await res.json()) as GatewayQuote;
    const outAmount = Number(json.outAmount ?? 0);
    if (!(outAmount > 0)) throw new Error('empty quote');
    return {
      inAmount: Number(json.inAmount ?? amount),
      outAmount,
      rate: outAmount / amount,
      outputPriceUsd: Number(json.outputPriceUsd ?? 0),
      priceImpactPct: Number(json.priceImpactPct ?? 0),
      route: json.route ?? [],
      source: json.source === 'live' ? 'live' : 'derived',
      at: Date.now(),
    };
  } catch {
    /**
     * The local fallback.
     *
     * It prices the swap off the live SOL price, so the card never
     * shows a number that contradicts the watchlist right above it.
     */
    if (!(solPrice > 0)) return null;

    const impact = 0.06;
    const outAmount =
      direction === 'usdc-to-sol'
        ? (amount * (1 - impact / 100)) / solPrice
        : amount * solPrice * (1 - impact / 100);

    return {
      inAmount: amount,
      outAmount,
      rate: outAmount / amount,
      outputPriceUsd: direction === 'usdc-to-sol' ? solPrice : 1,
      priceImpactPct: impact,
      route: ['Jupiter'],
      source: 'derived',
      at: Date.now(),
    };
  }
}
