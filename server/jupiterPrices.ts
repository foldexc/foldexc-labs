/**
 * Jupiter price service.
 *
 * A fallback source for token quotes.
 *
 * DexScreener is the richer source — it carries volume, transaction
 * counts and per-window changes — but it rate-limits aggressively and
 * can block a whole network for minutes at a time. Jupiter's price API
 * is on the same infrastructure the terminal already depends on, so it
 * always answers.
 *
 * The fallback is deliberately thinner: price, 24h change and
 * liquidity. The UI knows how to render a token without the flow
 * column, because DexScreener sometimes cannot fill it either.
 */

/** Base URL for Jupiter's public API. */
const JUPITER = 'https://lite-api.jup.ag';

/** One Jupiter price quote. */
export interface JupiterQuote {
  /** The token mint. */
  id: string;
  /** Price in USD. */
  usdPrice: number;
  /** 24-hour change, in percent. */
  priceChange24h: number;
  /** Pool liquidity in USD. */
  liquidity: number;
  /** Token decimals. */
  decimals: number;
}

const lastGoodQuotes = new Map<string, JupiterQuote>();

/** Fetch quotes for a list of mints, with in-memory fallback on timeout or upstream error. */
export async function loadJupiterQuotes(ids: string[]): Promise<JupiterQuote[]> {
  const unique = [...new Set(ids.filter(Boolean))].slice(0, 50);
  if (unique.length === 0) return [];

  try {
    const res = await fetch(`${JUPITER}/price/v3?ids=${unique.join(',')}`, {
      signal: AbortSignal.timeout(6_000),
      headers: { accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`jupiter responded ${res.status}`);
    const json = (await res.json()) as Record<
      string,
      { usdPrice?: number; priceChange24h?: number; liquidity?: number; decimals?: number }
    >;
    const quotes = Object.entries(json).map(([id, q]) => {
      const quote: JupiterQuote = {
        id,
        usdPrice: Number(q.usdPrice ?? 0),
        priceChange24h: Number(q.priceChange24h ?? 0),
        liquidity: Number(q.liquidity ?? 0),
        decimals: Number(q.decimals ?? 0),
      };
      lastGoodQuotes.set(id, quote);
      return quote;
    });
    return quotes;
  } catch (err) {
    const fallback = unique
      .map((id) => lastGoodQuotes.get(id))
      .filter((q): q is JupiterQuote => q !== undefined);
    if (fallback.length > 0) return fallback;
    throw err;
  }
}
