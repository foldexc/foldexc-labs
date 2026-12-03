/**
 * Asset classification and ticker extraction for news stories.
 *
 * eqn.news tags a story with the coins it is about (`coins[]`), but a
 * lot of stories — especially the TradFi ones — talk about an asset
 * without tagging it. "NVIDIA halts chip shipments" is about NVIDIA
 * even though the story carries no `coins` array at all.
 *
 * This module turns a headline and body into a list of assets that can
 * be matched against the live market snapshot, so the feed can show a
 * pill with a live price for every asset the story mentions.
 *
 * The module draws one hard line, and it is the important one:
 *
 *   **Crypto and equities are different animals.**
 *
 *   - A *crypto* asset is priced from the market snapshot: it has a
 *     real price, a real 24h move and a real logo.
 *   - A *stonk* (a TradFi equity or ETF) is never priced from the
 *     crypto snapshot. eqn lists tokenised wrappers of NVDA and AAPL
 *     alongside Bitcoin, and quoting those wrappers as "the price of
 *     NVIDIA" is wrong — they are a different instrument with a
 *     different liquidity. A stonk therefore carries the ticker and the
 *     company name, and its price comes from the headline itself when
 *     the headline states one.
 *
 * Four rules keep the output honest:
 *
 *   1. A ticker is recognised from a *structural* position — bracketed,
 *      dollar-prefixed, parenthesised, paired with a quote currency, or
 *      written in caps as a standalone word.
 *   2. Capitalisation alone is not evidence. eqn's TradFi headlines are
 *      written entirely in upper case ("NVIDIA HALTS CHIP SHIPMENTS"),
 *      so every word in them looks like a ticker — and several of those
 *      words really are coin symbols (`CHIP`, `FT`, `UP`, `ON`…). A
 *      headline that is mostly upper case therefore contributes no
 *      bare capitalised words; only its structural tickers count.
 *   3. A crypto candidate is only accepted when it resolves to a live
 *      asset in the market snapshot, and the best-ranked asset wins —
 *      so `BTC` is Bitcoin and never an obscure micro-cap that happens
 *      to share the ticker.
 *   4. A stonk is recognised from an explicit equity table, never from
 *      a guess.
 */

import {
  AMBIGUOUS_TICKERS,
  EQUITIES,
  EQUITY_CONTEXT,
  EQUITY_CRYPTO_COLLISIONS,
  isEquitySymbol,
  equitySpec,
  registerEquity,
  type EquityInstrument,
} from '../src/data/equities';

/**
 * The kind of asset a story mentions.
 *
 * `crypto` assets are priced from the live market snapshot.
 * `stonk` assets are equities and ETFs — they get a badge instead of a
 * crypto logo, and their price comes from the headline.
 */
export type AssetType = 'crypto' | 'stonk';

/**
 * Tickers that are also ordinary English words.
 *
 * The market snapshot contains real assets whose symbol is a common
 * word. Matching those inside prose produces a pill for the wrong
 * asset, so they are only accepted when the story tags them or when
 * they appear in a structural position.
 */
const ENGLISH_LOOKALIKES = AMBIGUOUS_TICKERS;

/**
 * Company names that are too generic to identify a stock on their own.
 *
 * "Meta" is a Greek prefix and a crypto project; "Ford" is a car and
 * a river. These only match when the story contains a business word
 * nearby — "Meta shares", "Ford Motor".
 */
const GENERIC_EQUITY_NAMES = new Set([
  'meta',
  'ford',
  'disney',
  'boeing',
  'goldman sachs',
  'morgan stanley',
  'exxon',
  'apple',
  'amazon',
  'oracle',
  'uber',
  'tesla',
  'intel',
  'amd',
  'byd',
  'samsung',
  'general motors',
  'bank of america',
  'coca-cola',
  'pepsi',
  'pfizer',
  'johnson & johnson',
  'merck',
  'chevron',
  'verizon',
  'at&t',
  'palantir',
  'netflix',
  'salesforce',
  'robinhood',
  'walmart',
  'nike',
  'starbucks',
  // "A gold TrumpCare health insurance card" is not the metal.
  'gold',
  'silver',
]);

/**
 * Structural ticker forms.
 *
 * Each pattern pulls the symbol out of a context that unambiguously
 * means "this is a ticker".
 */
const STRUCTURAL_PATTERNS: RegExp[] = [
  // `[BTC]`, `[BTCUSDT]`, `[BTC/USDT]`
  /\[\s*([A-Z][A-Z0-9]{1,9})(?:\s*[/\-]\s*(?:USDT|USDC|USD))?\s*\]/g,
  // `$BTC`
  /\$([A-Z]{2,10})\b/g,
  // `(BTC)`
  /\(([A-Z]{2,10})\)/g,
  // `BTC/USDT`, `BTC-USDC`, `BTC/USD`
  /\b([A-Z]{2,10})[/\-](?:USDT|USDC|USD)\b/g,
  // `BTCUSDT` / `SNXXUSDT` / `BTC-PERP` — strip derivative suffixes.
  /\b([A-Z][A-Z0-9]{1,12}?)(?:-?PERP|USDT|USDC)\b/g,
  // `MU (Micron Technology, Inc.)` — eqn's US-equity move feed writes
  // every story as a bare ticker followed by the company's legal name.
  // This is an unambiguous ticker position, so it counts even when the
  // rest of the headline is shouted.
  /\b([A-Z]{1,5})\s*\(([A-Z][A-Za-z0-9 .,'&/-]{2,60}(?:Inc|Corp|Corporation|Ltd|Limited|PLC|N\.V|NV|Company|Holdings|Group|Technologies|Therapeutics|Pharmaceuticals|SA|AG|SE|LP)\.?)\)/g,
];

/**
 * The same "ticker then company name" shape, on its own.
 *
 * It is matched separately because the structural pass above only
 * yields the symbol, while the equity pass also needs the company
 * name to decide whether the symbol really is a listed company.
 */
const TICKER_COMPANY =
  /\b([A-Z]{1,5})\s*\(([A-Z][A-Za-z0-9 .,'&/-]{2,60}(?:Inc|Corp|Corporation|Ltd|Limited|PLC|N\.V|NV|Company|Holdings|Group|Technologies|Therapeutics|Pharmaceuticals|SA|AG|SE|LP)\.?)\)/g;

/** A standalone uppercase word — `BTC`, `XIAOMI`, `NVDA`. */
const CAPS_WORD = /\b([A-Z][A-Z0-9]{2,9})\b/g;

/**
 * Is this text written mostly in upper case?
 *
 * eqn's TradFi headlines are shouted ("NVIDIA HALTS CHIP SHIPMENTS"),
 * and so are exchange notices ("STARKNET ADDS TRADING SUPPORT"). In
 * such a text every word is capitalised, so capitalisation carries no
 * information and bare capitalised words must not be read as tickers.
 */
function isShouty(text: string): boolean {
  const words = text.split(/\s+/).filter((w) => /[A-Za-z]{2}/.test(w));
  if (words.length < 5) return false;
  const shouted = words.filter((w) => /^[A-Z0-9][A-Z0-9'&.\-]*$/.test(w)).length;
  return shouted / words.length > 0.6;
}

/** Escape a string for use inside a regular expression. */
function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Does the text mention a tokenised-stock wrapper?
 *
 * Exchanges list the equity as a tokenised stock: `NVDAX`, `NVDAB`,
 * `GOOGLB`, `SPYX`. Those are crypto instruments — a wrapper with its
 * own price and its own liquidity. Quoting them as "the price of
 * NVIDIA" is wrong in the same way that quoting a perp is wrong.
 */
function mentionsTokenisedWrapper(text: string): boolean {
  return /TOKENIZED|TOKENISED|XSTOCK|BSTOCK|B STOCKS/i.test(text);
}

/**
 * Is this ticker a *derivative* of an equity rather than the equity?
 *
 * Two kinds of derivative appear on eqn.news:
 *
 *   - A **tokenised wrapper** (`NVDAX`, `NVDAB`, `SPYX`). This is a
 *     real crypto asset in the snapshot with its own price, so the
 *     story is about the wrapper and the equity must not be shown.
 *
 *   - A **USDT-margin perpetual** (`JNJUSDT`, `AMDLUSDT`). This is a
 *     crypto contract, but it has no independent market data in the
 *     snapshot, and the underlying is still the equity. The pill
 *     therefore stays an equity pill — just without a crypto price.
 */
function isTokenisedWrapper(ticker: string, text: string): boolean {
  const sym = ticker.toUpperCase();
  if (!isEquitySymbol(sym)) return false;

  // The wrapper has its own symbol in the snapshot — `NVDAX` for
  // NVIDIA, `SPYX` for the S&P 500. When the story names it, the
  // story is about the wrapper.
  const wrapperSymbol = new RegExp(`\\b${escapeRegExp(sym)}[XB]\\b`, 'i');
  if (wrapperSymbol.test(text) && mentionsTokenisedWrapper(text)) return true;

  return false;
}

/**
 * Tickers that are aliases of one another.
 *
 * `GOOG` and `GOOGL` are two share classes of the same company; a
 * story that mentions one is a story about both, and showing two pills
 * for it is noise. The first ticker in each group is the one that is
 * shown.
 */
const EQUITY_ALIASES: Record<string, string> = {
  GOOGL: 'GOOG',
  XIAOMI: 'HK1888',
};

/**
 * Is the text at this position a *market* reference rather than a
 * mention of an asset?
 *
 * eqn's equity feed closes every headline with the market's move:
 *
 *   "MU (Micron) fell 12.6% … $629.97 → $550.71 (market QQQ -4.5%)"
 *
 * That `QQQ` names the market, not a story about the QQQ ETF. Showing
 * a QQQ pill with an empty price on a Micron story is noise, so a
 * ticker whose *only* appearances are market references is dropped.
 *
 * "pre-market" and "after hours" are session qualifiers, not a
 * different market, so they do not count.
 */
function isMarketReference(text: string, at: number): boolean {
  const before = text
    .slice(Math.max(0, at - 30), at)
    .toLowerCase()
    .replace(/pre-market|premarket|post-market|after[- ]hours|extended hours/g, ' ');
  return /\b(market|s&p|dow|nasdaq|nasdaq-100|breadth|index|russell)\s*$/.test(before);
}

/**
 * Equity tickers mentioned in the text.
 *
 * Matched on the ticker itself or on one of the company's names, which
 * must appear on word boundaries. Generic company names ("apple",
 * "meta") additionally require a business context word nearby.
 */
function extractEquities(text: string): string[] {
  const lower = text.toLowerCase();
  const words = lower.split(/[^a-z]+/).filter(Boolean);
  const out: string[] = [];

  // eqn's US-equity feed names the ticker and the company together:
  //   "MU (Micron Technology, Inc.) fell 12.6% from previous close"
  // A ticker in that position is unambiguous, so it is matched here
  // even when the company name is not in the equity table.
  const tickerCompany = new Map<string, string>();
  for (const m of text.matchAll(TICKER_COMPANY)) {
    const sym = m[1].toUpperCase();
    if (!tickerCompany.has(sym)) tickerCompany.set(sym, m[2]);
  }

  for (const [ticker, spec] of Object.entries(EQUITIES)) {
    if (spec.words.length === 0) continue;

    let matched = false;

    // The ticker is named in front of its company name.
    if (tickerCompany.has(ticker)) {
      matched = true;
    } else {
      for (const name of spec.words) {
        // A one-word company name is only trusted when it is specific
        // enough to identify the company on its own ("coinbase",
        // "palantir"). A generic one ("meta", "ford") needs a business
        // context word nearby.
        const specific = name.includes(' ') || !GENERIC_EQUITY_NAMES.has(name);

        const re = new RegExp(`(?:^|[^a-z])${escapeRegExp(name)}(?:[^a-z]|$)`, 'i');
        const hit = re.exec(lower);
        if (!hit) continue;

        // A name that only appears as a *market* reference is not a
        // mention of the asset. "… (market QQQ -4.5%)" names the
        // market, not the QQQ ETF.
        if (isMarketReference(text, hit.index)) continue;

        if (!specific) {
          const hasContext =
            spec.context.some((c) => words.includes(c)) ||
            EQUITY_CONTEXT.some((c) => words.includes(c));
          if (!hasContext) continue;
        }

        matched = true;
        break;
      }
    }

    if (!matched) continue;

    // A tokenised wrapper of the equity is a different instrument. When
    // the story is about `NVDAX`, it is not about NVIDIA.
    if (isTokenisedWrapper(ticker, text)) continue;

    // Two share classes of one company are one story. Show the
    // canonical ticker only.
    const canonical = EQUITY_ALIASES[ticker] ?? ticker;
    if (canonical !== ticker) continue;

    out.push(canonical);
  }

  // A ticker named in front of its company name that is not in the
  // equity table is still a listed equity — eqn's feed is written that
  // way for every US stock. It is added as a stonk, but only when the
  // company name confirms it is a company (the pattern already
  // requires a legal suffix).
  for (const [sym, company] of tickerCompany) {
    if (isEquitySymbol(sym)) continue;
    if (EQUITY_CRYPTO_COLLISIONS.has(sym)) continue;
    if (AMBIGUOUS_TICKERS.has(sym)) continue;
    if (out.includes(sym)) continue;

    // Only accept it when the company name is a real one — the pattern
    // requires a legal suffix such as "Inc." or "Corporation".
    //
    // The name is registered so the browser knows this ticker is an
    // equity too, and can open the TradFi modal for it.
    registerEquity(sym, {
      name: tidyCompanyName(company),
      words: [],
      instrument: 'equity',
    });
    out.push(sym);
  }

  return out;
}

/**
 * The company name from eqn's "TICKER (Legal Name)" form.
 *
 * "Micron Technology, Inc." → "Micron Technology"
 * "Alphabet Inc." → "Alphabet"
 */
function tidyCompanyName(raw: string): string {
  return raw
    .replace(/\s*,\s*$/, '')
    .replace(/\s+(Inc|Corp|Corporation|Ltd|Limited|PLC|Company|Holdings|Group|LP)\.?$/i, '')
    .replace(/,\s*(Inc|Corp|Corporation|Ltd|Limited|PLC|Company)\.?$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Candidate crypto tickers found in a piece of text.
 *
 * Structural forms are always accepted. Bare capitalised words are only
 * accepted when the text is not mostly upper case, and never when the
 * word is a common English term.
 */
export function extractTickers(text: string): string[] {
  if (!text) return [];

  const found: string[] = [];
  const seen = new Set<string>();

  const push = (raw: string) => {
    const sym = raw.replace(/[^A-Z0-9]/g, '').toUpperCase();
    if (sym.length < 2 || sym.length > 10) return;
    if (seen.has(sym)) return;
    seen.add(sym);
    found.push(sym);
  };

  for (const pattern of STRUCTURAL_PATTERNS) {
    pattern.lastIndex = 0;
    for (const match of text.matchAll(pattern)) push(match[1]);
  }

  // Bare capitalised words. Skipped entirely when the text is shouted,
  // and skipped for words that are common English terms.
  if (!isShouty(text)) {
    for (const match of text.matchAll(CAPS_WORD)) {
      const sym = match[1].toUpperCase();
      if (ENGLISH_LOOKALIKES.has(sym)) continue;
      push(sym);
    }
  }

  return found;
}

/* ────────────────────────────────────────────────────────────────────
   Price parsing from the headline
   ──────────────────────────────────────────────────────────────────── */

/** A price and move read out of a headline. */
export interface HeadlineQuote {
  price: number;
  changePct: number;
}

/**
 * Read a price and a percentage move out of a headline.
 *
 * A TradFi headline often states the move inline:
 *
 *   "Tesla falls to $238.15 from $252.40 (-5.6%)"
 *   "Nvidia trades at $151.82, down 3.2%"
 *   "Apple ($212.40, -1.8%)"
 *
 * The equity markets are closed most of the time on a crypto feed, and
 * the tokenised wrappers eqn lists are a different instrument — so the
 * headline is the only honest source for an equity's price.
 */
export function parseHeadlineQuote(text: string): HeadlineQuote | null {
  return parseQuoteIn(text, '').quote;
}

/**
 * The price that belongs to one ticker inside a headline.
 *
 * `parseHeadlineQuote` returns the headline's primary quote, which is
 * the wrong one whenever a headline names several tickers. This
 * returns the quote that belongs to `symbol` specifically.
 */
export function parseQuoteForSymbol(
  text: string,
  symbol: string,
  aliases: string[] = [],
): HeadlineQuote | null {
  return parseQuoteIn(text, symbol, aliases).quote;
}

/**
 * A price quote together with where in the text it was found.
 *
 * The offset matters: eqn's US-equity feed writes several quotes in a
 * single headline, each one belonging to a different ticker.
 *
 *   "MU (Micron) fell 12.6%: $629.97 → $550.71 (market QQQ -4.5%)"
 *
 * The Micron quote belongs to `MU`; the QQQ figure belongs to `QQQ`.
 * Without the offsets every stonk in the story would be shown the same
 * price, which is worse than showing none.
 */
interface PositionedQuote {
  quote: HeadlineQuote;
  /** Character offset of the quote in the source text. */
  at: number;
  /** The ticker the quote was attached to, when the text names one. */
  ticker?: string;
}

/**
 * Find every price quote in a text, with its offset.
 *
 * A quote is only accepted when it is clearly a *price of an asset*:
 * a dollar amount, optionally paired with a move. Percentages that
 * belong to a named market — "S&P 500 -1.5%" — are not prices, and
 * neither are sizes — "volume $16.2B", "revenue $7.83B".
 */
function parseQuotesIn(text: string): PositionedQuote[] {
  if (!text) return [];

  interface Candidate extends PositionedQuote {
    /** Character span the quote occupies, for overlap detection. */
    end: number;
  }

  const candidates: Candidate[] = [];

  const push = (from: number, to: number, quote: HeadlineQuote) => {
    candidates.push({ quote, at: from, end: to });
  };

  // `$638.12 → $612.25 (-4.1%)` / `$638.12 -> $612.25 (-4.1%)`
  const arrow =
    /\$[\s]*([\d,]+(?:\.\d+)?)\s*(?:→|->|➜|to)\s*\$[\s]*([\d,]+(?:\.\d+)?)\s*\(\s*([+-]?\d+(?:\.\d+)?)\s*%\s*\)/gi;
  for (const m of text.matchAll(arrow)) {
    const from = Number(m[1].replace(/,/g, ''));
    const to = Number(m[2].replace(/,/g, ''));
    const pct = Number(m[3]);
    if (!Number.isFinite(to) || to <= 0 || !Number.isFinite(pct)) continue;
    push(m.index ?? 0, (m.index ?? 0) + m[0].length, {
      price: to,
      changePct: pct,
    });
  }

  // `$629.97 → $550.71, volume $16.2B` — an arrow quote without a
  // percentage. The move is derived from the two prices.
  const bareArrow = /\$[\s]*([\d,]+(?:\.\d+)?)\s*(?:→|->|➜)\s*\$[\s]*([\d,]+(?:\.\d+)?)/g;
  for (const m of text.matchAll(bareArrow)) {
    const from = Number(m[1].replace(/,/g, ''));
    const to = Number(m[2].replace(/,/g, ''));
    if (!Number.isFinite(to) || to <= 0 || !Number.isFinite(from) || from <= 0) continue;
    push(m.index ?? 0, (m.index ?? 0) + m[0].length, {
      price: to,
      changePct: ((to - from) / from) * 100,
    });
  }

  // `$212.40 (-1.8%)` — a single price with its move.
  const single = /\$[\s]*([\d,]+(?:\.\d+)?)\s*\(\s*([+-]?\d+(?:\.\d+)?)\s*%\s*\)/g;
  for (const m of text.matchAll(single)) {
    const price = Number(m[1].replace(/,/g, ''));
    const pct = Number(m[2]);
    if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(pct)) continue;
    push(m.index ?? 0, (m.index ?? 0) + m[0].length, { price, changePct: pct });
  }

  // `down 3.91% at $149.30` / `fell 5.9% to $612.25` — the move comes
  // *before* the price. eqn's equity feed writes it this way.
  const moveFirst =
    /\b(down|fell|lower|slipped|dropped|up|rose|gained|higher|jumped|climbed|advanced)\s+([\d.]+)\s*%\s*(?:at|to|around|vs\.?|versus)\s*\$?\s*([\d,]+(?:\.\d+)?)/gi;
  for (const m of text.matchAll(moveFirst)) {
    const pct = Number(m[2]);
    const price = Number(m[3].replace(/,/g, ''));
    if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(pct)) continue;
    const down = /down|fell|lower|slipped|dropped/i.test(m[1]);
    push(m.index ?? 0, (m.index ?? 0) + m[0].length, {
      price,
      changePct: down ? -Math.abs(pct) : Math.abs(pct),
    });
  }

  // `$212.40, down 1.8%` / `$212.40 down 1.8%` / `$212.40 -1.8%`
  const trailing =
    /\$[\s]*([\d,]+(?:\.\d+)?)\s*[,\s]?\s*(?:down|up|fell|rose|gained|lower|higher)?\s*([+-]?\d+(?:\.\d+)?)\s*%/gi;
  for (const m of text.matchAll(trailing)) {
    const price = Number(m[1].replace(/,/g, ''));
    let pct = Number(m[2]);
    if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(pct)) continue;
    if (/down|fell|lower/i.test(m[0])) pct = -Math.abs(pct);
    if (/up|rose|gained|higher/i.test(m[0])) pct = Math.abs(pct);
    push(m.index ?? 0, (m.index ?? 0) + m[0].length, { price, changePct: pct });
  }

  // `$212.40` on its own — a price with no stated move. The move is
  // unknown rather than zero, so the pill shows the price alone.
  const lone = /\$\s*([\d,]+(?:\.\d+)?)\s*([BMKT])?\b/g;
  for (const m of text.matchAll(lone)) {
    const price = Number(m[1].replace(/,/g, ''));
    if (!Number.isFinite(price) || price <= 0) continue;
    // `$16.2B`, `$7.83M` — a size suffix means this is an amount, not
    // a price. The unit is part of the match, so the span covers it.
    push(m.index ?? 0, (m.index ?? 0) + m[0].length, { price, changePct: 0 });
  }

  // Longer, more specific patterns win over the bare `$number` they
  // contain, so a quote that carries a move keeps it.
  const accepted: Candidate[] = [];
  for (const cand of candidates.sort((a, b) => b.end - b.at - (a.end - a.at))) {
    if (accepted.some((q) => q.at < cand.end && cand.at < q.end)) continue;
    accepted.push(cand);
  }

  // A dollar amount that is *not* a price — "volume $16.2B", "revenue
  // $7.83B", "market cap $2T", "$500 million in loans". These are
  // sizes, not quotes, and showing them as a price would be wrong.
  //
  // The word that disqualifies the amount may sit on either side of
  // it: "loans of $500 million" puts "loans" before, "$500 million in
  // loans" puts it after. Both are checked.
  const SIZE_WORDS =
    'volume|revenue|market\\s*cap|valuation|budget|capex|spend|sales|profit|assets|equity|deal|funding|fraising|loss|fee|cost|worth|total|net|raised|loan|loans|amount|income|oper|estimate|est\\.|guidance|turnover|grants|stake|face value|billion|million|trillion';

  const notAPrice = (index: number, span: string): boolean => {
    // A magnitude suffix (`$16.2B`) makes it a size, not a price.
    if (/[BMKT]$/.test(span)) return true;

    const before = text.slice(Math.max(0, index - 34), index).toLowerCase();
    const after = text.slice(index + span.length, index + span.length + 34).toLowerCase();

    const beforeHit = new RegExp(`\\b(${SIZE_WORDS})\\b[^$]{0,24}$`).test(before);
    const afterHit = new RegExp(`^\\s*(?:in|of|to|for|from)?\\s*\\b(${SIZE_WORDS})\\b`).test(after);

    return beforeHit || afterHit;
  };

  return accepted
    .filter((q) => !notAPrice(q.at, text.slice(q.at, q.end)))
    .sort((a, b) => a.at - b.at);
}

/**
 * The price that belongs to one ticker.
 *
 * The rule is *sentence-scoped*: a quote belongs to the ticker that is
 * named in the same sentence, as long as no other ticker intervenes.
 * So in
 *
 *   "MU (Micron) fell 12.6%: $629.97 → $550.71 (market QQQ -4.5%)"
 *
 * the Micron quote sits between `MU` and the next ticker, and is
 * therefore Micron's. The QQQ figure is a market context, not a price
 * of QQQ, so it is ignored — QQQ's own price is stated in the QQQ
 * stories.
 *
 * Sentence scoping is what keeps one story's price off another
 * company's pill. The Anthropic IPO story names Google and Nvidia in
 * one sentence and Anthropic's own opening price in the next; without
 * the sentence boundary, Google's and Nvidia's pills would both show
 * Anthropic's $111.50.
 */
function parseQuoteIn(
  text: string,
  symbol: string,
  aliases: string[] = [],
): { quote: HeadlineQuote | null; at: number } {
  const quotes = parseQuotesIn(text);
  if (quotes.length === 0) return { quote: null, at: -1 };

  // Where is this ticker named? The symbol itself, plus every name
  // the company is written as in prose.
  //
  // A headline says "Nvidia" and "Google", not "NVDA" and "GOOG".
  // Matching only the symbol would find no mention at all and fall
  // back to the headline's first price — which is how Anthropic's IPO
  // price ended up on Google's and Nvidia's pills.
  const mentions: number[] = [];
  for (const name of [symbol, ...aliases].filter(Boolean)) {
    const re = new RegExp(`\\b${escapeRegExp(name)}\\b`, 'gi');
    for (const m of text.matchAll(re)) mentions.push(m.index ?? 0);
  }
  mentions.sort((a, b) => a - b);

  // A quote that is introduced as market context — "market QQQ -4.5%",
  // "S&P 500 -1.5%" — is the move of the *market*, not of the ticker.
  // It must not be shown as the ticker's own price.
  //
  // "pre-market" and "after hours" are session qualifiers, not a
  // different market, so they do not count.
  const isMarketContext = (at: number): boolean => {
    const before = text
      .slice(Math.max(0, at - 34), at)
      .toLowerCase()
      .replace(/pre-market|premarket|post-market|after[- ]hours|extended hours/g, ' ');
    return /\b(market|s&p|dow|nasdaq|nasdaq-100|breadth|index|russell)\b[^%]{0,20}$/.test(
      before,
    );
  };

  /**
   * Is this *mention* of the ticker a market reference?
   *
   * "(market QQQ -4.5%)" names QQQ, but it names the market's move,
   * not QQQ's price. Such a mention must not claim the quote that
   * belongs to another ticker — otherwise Micron's price shows up on
   * the QQQ pill.
   */
  const isMarketMention = (at: number): boolean => {
    const before = text
      .slice(Math.max(0, at - 26), at)
      .toLowerCase()
      .replace(/pre-market|premarket|post-market|after[- ]hours|extended hours/g, ' ');
    return /\b(market|s&p|dow|nasdaq|nasdaq-100|breadth|index|russell)\s*$/.test(before);
  };

  // With no ticker named, the first quote in the text is the primary
  // one — that is the price the headline is about.
  if (mentions.length === 0) {
    const first = quotes.find((q) => !isMarketContext(q.at));
    return first ? { quote: first.quote, at: first.at } : { quote: null, at: -1 };
  }

  // Only a mention that is *not* a market reference can claim a quote.
  const own = mentions.filter((at) => !isMarketMention(at));
  if (own.length === 0) return { quote: null, at: -1 };

  /**
   * The bounds of the sentence a mention sits in.
   *
   * A sentence ends at a `.`, `!` or `?` followed by whitespace, or at
   * a hard line break. Numbers such as "Nov. 19" contain a period but
   * are followed by a digit, so they do not end a sentence.
   */
  const sentenceBounds = (at: number): { start: number; end: number } => {
    let start = 0;
    for (let i = at - 1; i >= 0; i--) {
      const ch = text[i];
      if (ch === '\n') {
        start = i + 1;
        break;
      }
      if (ch === '.' || ch === '!' || ch === '?') {
        // Not a sentence break when it is part of a number ("$1.50")
        // or an abbreviation followed by more of the same sentence
        // ("Nov. 19").
        const next = text[i + 1];
        const after = text.slice(i + 1).match(/^\s*/)?.[0] ?? '';
        const isAbbreviation = /\b(no|inc|corp|ltd|co|jr|sr|st|vs|etc|approx|vol|am|pm)\.$/i.test(
          text.slice(Math.max(0, i - 6), i + 1),
        );
        if (next && !/\s/.test(next) && !/[,;:%)\]]/.test(next)) break;
        if (isAbbreviation) continue;
        if (after.length > 0 && text[i + 1 + after.length] === undefined) break;
        start = i + 1 + after.length;
        break;
      }
    }

    let end = text.length;
    for (let i = at; i < text.length; i++) {
      const ch = text[i];
      if (ch === '\n') {
        end = i;
        break;
      }
      if (ch === '.' || ch === '!' || ch === '?') {
        const next = text[i + 1];
        if (next && !/\s/.test(next) && !/[,;:%)\]]/.test(next)) continue;
        const isAbbreviation = /\b(no|inc|corp|ltd|co|jr|sr|st|vs|etc|approx|vol|am|pm)\.$/i.test(
          text.slice(Math.max(0, i - 6), i + 1),
        );
        if (isAbbreviation) continue;
        end = i;
        break;
      }
    }

    return { start, end };
  };

  // Walk the mentions in order. For each one, look at the quote in its
  // own sentence — the nearest one that is not market context and
  // that is not preceded by a different ticker in the same sentence.
  for (const mention of own) {
    const { start, end } = sentenceBounds(mention);

    // Another ticker named in the same sentence, before this one, ends
    // this ticker's claim on the sentence's quotes.
    const competing = own.filter((at) => at > mention && at < end);
    const boundary = competing.length ? Math.min(...competing) : end;

    // The quote that follows this ticker, inside its sentence.
    const after = quotes.find(
      (q) => q.at > mention && q.at < boundary && !isMarketContext(q.at),
    );
    if (after) return { quote: after.quote, at: after.at };

    // Otherwise the quote that precedes it, inside the same sentence —
    // "$212.40: Apple (AAPL) fell 2.1%".
    const before = [...quotes]
      .reverse()
      .find((q) => q.at < mention && q.at > start && !isMarketContext(q.at));
    if (before) return { quote: before.quote, at: before.at };
  }

  return { quote: null, at: -1 };
}

/* ────────────────────────────────────────────────────────────────────
   Resolution
   ──────────────────────────────────────────────────────────────────── */

/** A resolved asset the news feed can price and link to. */
export interface MarketAsset {
  symbol: string;
  name: string;
  price: number;
  change24h: number;
  icon: string;
  rank: number;
  /** 0 native crypto, 1 stablecoin, 2 derivative, 3 real-world asset. */
  group: number;
}

/**
 * The resolved asset attached to a story.
 *
 * A `stonk` has no crypto icon and no crypto price: its price comes
 * from the headline when the headline states one.
 */
export interface ResolvedAsset {
  symbol: string;
  name: string;
  assetType: AssetType;
  price: number;
  change24h: number;
  /** eqn's icon hash — empty for a stonk, which has no crypto logo. */
  icon: string;
  rank: number;
  /** True when the price came from the headline rather than the feed. */
  priceFromHeadline: boolean;
  /** ETF / commodity / index, when the asset is not a single company. */
  instrument?: EquityInstrument;
}

/**
 * Build the resolved asset list for one news story.
 *
 * Combines the story's own `coins[]` tags with tickers extracted from
 * the headline, summary and body paragraphs, then resolves them:
 *
 *   - A ticker in the equity table becomes a *stonk*. It never gets a
 *     crypto logo and never gets a crypto price.
 *   - Any other ticker becomes a *crypto* asset, priced from the live
 *     market snapshot, and is dropped when it does not resolve.
 */
export function buildRelatedTokens(
  story: {
    title: string;
    summary?: string;
    points?: string[];
    paragraphs?: string[];
    coins?: string[];
  },
  assets: MarketAsset[],
): ResolvedAsset[] {
  const assetsBySymbol = new Map<string, MarketAsset>();
  for (const asset of assets) {
    const key = asset.symbol.toUpperCase();
    const current = assetsBySymbol.get(key);
    if (!current || asset.rank < current.rank) assetsBySymbol.set(key, asset);
  }

  const text = [
    story.title,
    story.summary ?? '',
    ...(story.points ?? []),
    ...(story.paragraphs ?? []),
  ].join(' ');

  // ── Candidates, in priority order ──────────────────────────────
  const equities: string[] = [];
  const cryptos: string[] = [];

  const pushEquity = (ticker: string) => {
    const sym = ticker.toUpperCase();
    if (!equities.includes(sym)) equities.push(sym);
  };
  const pushCrypto = (ticker: string) => {
    const sym = ticker.toUpperCase();
    if (!cryptos.includes(sym) && !equities.includes(sym)) cryptos.push(sym);
  };

  /**
   * Is this ticker a *private* company with no listed stock?
   *
   * OpenAI, Anthropic and SpaceX are named in headlines all the time,
   * but they have no ticker, no exchange and no quote. Showing them as
   * a `STOCK` pill with an empty price would misrepresent them, so
   * they are recognised as company mentions and then dropped.
   */
  const isPrivate = (sym: string): boolean => equitySpec(sym)?.private === true;

  // The text comes first: a headline that names NVIDIA or Coinbase is
  // about that company, and the tag list that follows can then be
  // reconciled against it.
  for (const ticker of extractEquities(text)) pushEquity(ticker);

const CRYPTO_DERIV_ALIASES: Record<string, string> = {
  SNXX: 'SNX',
  PYPLB: 'PYPL',
};

const FORCE_CRYPTO_TICKERS = new Set([
  'SNX', 'RLUSD', 'XRP', 'SOL', 'JUP', 'WIF', 'BONK', 'PEPE', 'SHIB',
  'BTC', 'ETH', 'USDC', 'USDT', 'PYTH', 'JTO', 'RAY', 'ORCA', 'DRIFT',
  'KMNO', 'POPCAT', 'RENDER', 'HNT', 'DOGE', 'SUI', 'TRX', 'TON', 'ADA', 'AVAX',
]);

function normalizeNewsTicker(raw: string): string {
  let sym = raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  sym = sym.replace(/-?PERP$/i, '').replace(/(USDT|USDC|USD)$/i, '').replace(/-/g, '');
  if (/^1000[A-Z]{2,}$/.test(sym)) sym = sym.slice(4);
  if (/^K[A-Z]{3,}$/.test(sym) && !isEquitySymbol(sym)) sym = sym.slice(1);
  if (CRYPTO_DERIV_ALIASES[sym]) return CRYPTO_DERIV_ALIASES[sym];
  // Tokenized stock wrappers (NVDAx -> NVDA, TSLAx -> TSLA, etc.)
  if (/^[A-Z]{2,5}X$/.test(sym) && isEquitySymbol(sym.slice(0, -1))) {
    return sym.slice(0, -1);
  }
  return sym;
}

  // The story's own tags next. A tag that is also an equity ticker is
  // only treated as an equity when the text agrees — otherwise it is
  // the crypto asset of the same name. eqn files both under `coins`,
  // and MetaDAO (rank 332) is a different thing from Meta Platforms.
  for (const coin of story.coins ?? []) {
    const sym = normalizeNewsTicker(coin);
    if (!sym) continue;

    // Upstream eqn.news sometimes tags `SNXXUSDT` (Synthetix) as `SNDK` (Sandisk).
    if (sym === 'SNDK' && /\bSNXX/i.test(text) && !/\b(SNDK|SANDISK)\b/i.test(text)) {
      pushCrypto('SNX');
      continue;
    }

    if (FORCE_CRYPTO_TICKERS.has(sym)) {
      pushCrypto(sym);
      continue;
    }

    if (isEquitySymbol(sym)) {
      // Already identified as an equity by the text — keep it.
      if (equities.includes(sym)) continue;

      // Not named in the text. When the crypto snapshot has the same
      // symbol, the crypto asset is the one the story is about — the
      // equity table only wins when the snapshot has nothing.
      const crypto = assetsBySymbol.get(sym);
      if (crypto) {
        pushCrypto(sym);
        continue;
      }
      pushEquity(sym);
      continue;
    }

    pushCrypto(sym);
  }
  // Structural tickers — `[BTC]`, `$BTC`, `(BTC)`, `BTC/USDT`.
  for (const pattern of STRUCTURAL_PATTERNS) {
    pattern.lastIndex = 0;
    for (const match of text.matchAll(pattern)) {
      const sym = normalizeNewsTicker(match[1]);
      if (!sym) continue;
      if (FORCE_CRYPTO_TICKERS.has(sym)) pushCrypto(sym);
      else if (isEquitySymbol(sym)) pushEquity(sym);
      else pushCrypto(sym);
    }
  }

  // A perpetual on an equity — `JNJUSDT`, `AMDLUSDT` — is a crypto
  // contract with no independent market data in the snapshot. The
  // underlying is still the equity, so the equity pill stays; the
  // resolution below simply gives it no crypto price.

  // Bare capitalised words, when the text is not shouted.
  if (!isShouty(text)) {
    for (const match of text.matchAll(CAPS_WORD)) {
      const sym = match[1].toUpperCase();

      if (isEquitySymbol(sym)) {
        // A ticker that is also an ordinary word — "COIN", "META", "F" —
        // only counts when the story writes it as a ticker, not as a
        // word. Those are marked `tickerOnly` and are skipped here.
        if (EQUITIES[sym]?.tickerOnly) continue;
        // A ticker that only appears as a market reference ("market
        // QQQ -4.5%") is not a mention of the asset.
        if (isMarketReference(text, match.index ?? 0)) continue;
        pushEquity(sym);
        continue;
      }

      if (ENGLISH_LOOKALIKES.has(sym)) continue;
      pushCrypto(sym);
    }
  }

  // ── Resolve ────────────────────────────────────────────────────
  const out: ResolvedAsset[] = [];
  const seen = new Set<string>();

  for (const ticker of equities) {
    if (seen.has(ticker)) continue;

    const spec = equitySpec(ticker);

    // A private company has no listed stock. It is skipped entirely —
    // there is no quote, no exchange and no badge to show.
    if (spec?.private) continue;

    seen.add(ticker);

    // The quote that belongs to *this* ticker — not to whichever
    // ticker happened to be mentioned first in the story.
    //
    // The company name is passed as an alias so a headline that says
    // "Nvidia" is matched just like one that says "NVDA".
    const aliases = [spec?.name, ...(spec?.words ?? [])].filter(
      (w): w is string => !!w && w.length > 2,
    );
    const quote = parseQuoteIn(text, ticker, aliases).quote;

    out.push({
      symbol: ticker,
      name: spec?.name ?? ticker,
      assetType: 'stonk',
      // A stonk's price comes from the headline, never from the crypto
      // snapshot. Without a stated price there is simply no price.
      price: quote?.price ?? 0,
      change24h: quote?.changePct ?? 0,
      icon: '',
      rank: 0,
      priceFromHeadline: !!quote,
      instrument: spec?.instrument,
    });
  }

  for (const ticker of cryptos) {
    if (seen.has(ticker)) continue;

    // A crypto asset whose symbol collides with a listed company is
    // never shown when the story names the company. `ADI` is Analog
    // Devices on the equity side and a micro-cap token on the crypto
    // side; showing the token's $7.17 price next to an Analog Devices
    // headline is simply wrong.
    if (EQUITY_CRYPTO_COLLISIONS.has(ticker) && equities.includes(ticker)) continue;

    const coin = assetsBySymbol.get(ticker);
    if (!coin) continue;
    seen.add(ticker);

    out.push({
      symbol: coin.symbol.toUpperCase(),
      name: coin.name,
      assetType: 'crypto',
      price: coin.price,
      change24h: coin.change24h,
      icon: coin.icon,
      rank: coin.rank,
      priceFromHeadline: false,
    });
  }

  return out.slice(0, 6);
}
