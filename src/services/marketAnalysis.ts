/**
 * Market analysis detection.
 *
 * The chat workspace routes a prompt to one of the 76 metered pay.sh
 * providers, prices the call and settles it on Solana. That payment
 * path is unchanged.
 *
 * What changed is the *answer*. A prompt like
 *
 *   "Analyze the market impact of this headline: "…". Use on-chain and
 *    market data to identify affected tokens and price catalysts."
 *
 * is a question about the crypto market, and a generic provider has no
 * idea what the headline said. So the answer is synthesised by the
 * gateway from the live eqn.news feed and market snapshot — see
 * `server/analysisService.ts`.
 *
 * The detector below decides whether a prompt is one of those
 * market-analysis questions. It looks for the two things such a prompt
 * always has: a quoted headline, or a ticker symbol next to an
 * analysis verb.
 */

/** A market-analysis prompt, decomposed. */
export interface MarketAnalysisIntent {
  /** True when the prompt is a market-analysis question. */
  isAnalysis: boolean;
  /** The headline the user asked about, when one was quoted. */
  headline?: string;
  /** Ticker symbols the prompt mentions. */
  symbols: string[];
}

/** Verbs that signal an analysis request. */
const ANALYSIS_VERBS = [
  'analyze',
  'analyse',
  'assess',
  'evaluate',
  'explain',
  'identify',
  'impact',
  'affect',
  'catalyst',
  'summary',
  'summarize',
  'summarise',
  'outlook',
  'why did',
  'what is driving',
  'what is happening',
  'price impact',
];

/** Tokens that are never a ticker symbol. */
const STOP_SYMBOLS = new Set([
  'AI',
  'API',
  'USDC',
  'USDT',
  'USD',
  'SOL',
  'THE',
  'AND',
  'FOR',
  'WITH',
  'HEADLINE',
  'NEWS',
  'DATA',
  'ON',
  'IN',
  'IS',
  'A',
  'I',
  '24H',
  '7D',
  '1H',
  '1D',
  'P',
  'LP',
  'NFT',
  'DAO',
  'CEX',
  'DEX',
  'FOMO',
  // Symbols that are also ordinary English words. A headline like
  // "price is up 6.3%" must not turn `UP` into an affected token.
  'UP',
  'ON',
  'IN',
  'IT',
  'AN',
  'AS',
  'AT',
  'BE',
  'BY',
  'DO',
  'GO',
  'HE',
  'IF',
  'ME',
  'MY',
  'NO',
  'OF',
  'OR',
  'SO',
  'TO',
  'US',
  'WE',
  'ALL',
  'AND',
  'APE',
  'AXS',
  'BAD',
  'BIG',
  'BOOT',
  'BOX',
  'CAT',
  'CEO',
  'COLD',
  'COT',
  'DEAD',
  'DEEP',
  'DEFI',
  'DOG',
  'DOT',
  'DRY',
  'EARL',
  'END',
  'ETH',
  'EVIL',
  'FARM',
  'FAST',
  'FEW',
  'FOG',
  'FOR',
  'GAS',
  'GET',
  'GOD',
  'GOLD',
  'GOOD',
  'GOT',
  'ICE',
  'JUP',
  'KEY',
  'LEND',
  'LESS',
  'LINE',
  'LIST',
  'LIVE',
  'LOOP',
  'LOT',
  'LUNA',
  'MAN',
  'MAP',
  'MAX',
  'MOON',
  'NEW',
  'NOT',
  'NOVA',
  'OLD',
  'ONE',
  'OPEN',
  'OUT',
  'OWN',
  'PEAK',
  'PI',
  'PIG',
  'PUMP',
  'PY',
  'RAMP',
  'RAY',
  'RED',
  'REEF',
  'RUNE',
  'RUN',
  'SAFE',
  'SAND',
  'SEI',
  'SEND',
  'SHED',
  'SHIP',
  'SHOP',
  'SLIP',
  'SPOT',
  'SUN',
  'SWAP',
  'TAO',
  'TIDE',
  'TOP',
  'TREE',
  'TRUMP',
  'TURN',
  'WAR',
  'WAVE',
  'WAX',
  'WHALE',
  'WIN',
  'WOOD',
  'YIELD',
  'ZEN',
]);

/**
 * Detect a market-analysis prompt and extract its subject matter.
 */
export function detectMarketAnalysis(prompt: string): MarketAnalysisIntent {
  const text = prompt.trim();

  // A quoted headline is the strongest signal — the news workspace
  // always quotes the story it hands over.
  const quoted = text.match(/["“']([^"”']{12,})["”']/);
  const lower = text.toLowerCase();

  const hasVerb = ANALYSIS_VERBS.some((v) => lower.includes(v));
  const hasMarketWord =
    lower.includes('market') ||
    lower.includes('price') ||
    lower.includes('token') ||
    lower.includes('coin') ||
    lower.includes('on-chain') ||
    lower.includes('catalyst');

  /* ── Symbols ─────────────────────────────────────────────────── */
  const symbols = new Set<string>();

  // Tickers only count in a structural position — bracketed, prefixed
  // with `$`, parenthesised or paired with a quote currency. Prose is
  // ignored: "NVIDIA HALTS CHIP SHIPMENTS" contains `CHIP`, which is
  // the symbol of a real (if obscure) token, but it is not what the
  // headline is about.
  for (const match of text.matchAll(/\[([A-Za-z0-9]{2,12})(?:[/-](?:USDT|USDC|USD))?\]/g)) {
    const raw = match[1].toUpperCase();
    // `[BTCUSDT]` is a pair, not a ticker — keep the base asset only.
    const base = raw.replace(/(USDT|USDC|USD)$/, '');
    if (base.length >= 2 && !STOP_SYMBOLS.has(base)) symbols.add(base);
  }
  for (const match of text.matchAll(/\$([A-Za-z]{2,10})\b/g)) {
    const sym = match[1].toUpperCase();
    if (!STOP_SYMBOLS.has(sym)) symbols.add(sym);
  }
  for (const match of text.matchAll(/\b([A-Za-z]{2,8})[/-](?:USDT|USDC|USD)\b/g)) {
    const sym = match[1].toUpperCase();
    if (!STOP_SYMBOLS.has(sym)) symbols.add(sym);
  }
  for (const match of text.matchAll(/\(([A-Za-z]{2,8})\)/g)) {
    const sym = match[1].toUpperCase();
    if (!STOP_SYMBOLS.has(sym)) symbols.add(sym);
  }
  // "Affected tokens: BTC, ETH." — the explicit list the news
  // workspace appends to its handoff prompt.
  for (const match of text.matchAll(/Affected tokens:\s*([A-Z0-9,\s]+)/g)) {
    for (const part of match[1].split(/[,\s]+/)) {
      const sym = part.trim().toUpperCase();
      if (sym.length >= 2 && sym.length <= 10 && !STOP_SYMBOLS.has(sym)) {
        symbols.add(sym);
      }
    }
  }

  /* ── Verdict ─────────────────────────────────────────────────── */
  const isAnalysis = hasVerb && (hasMarketWord || quoted !== null || symbols.size > 0);

  return {
    isAnalysis,
    headline: quoted?.[1]?.trim(),
    symbols: [...symbols].slice(0, 8),
  };
}
