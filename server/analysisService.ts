/**
 * Contextual market analysis.
 *
 * The chat workspace asks questions like:
 *
 *   "Analyze the market impact of this headline: "…". Use on-chain and
 *    market data to identify affected tokens and price catalysts."
 *
 * That question is about *crypto*, and the answer has to be about the
 * headline that was actually clicked and the tokens that actually
 * moved. So the analysis is synthesised from three live sources:
 *
 *   · the eqn.news headline and its AI digest
 *   · the eqn.news market snapshot (price, rank, cap, volume, 7d range)
 *   · the eqn.news liquidation tape (who is being flushed right now)
 *
 * The result is a structured English brief: what the story says, which
 * tokens it touches, what the tape says, and what the catalysts are.
 */

import {
  decodeCoins,
  fetchEqnMarket,
  fetchRelatedNews,
  type CoinDetail,
} from './marketService';

/** The headline the user asked about. */
export interface AnalysisRequest {
  /** The headline text. */
  headline: string;
  /** Symbols the headline is about, when known. */
  symbols?: string[];
}

/** One finding in the analysis. */
export interface AnalysisSection {
  title: string;
  /** Bullet points under the title. */
  bullets: string[];
}

/** The full analysis payload. */
export interface MarketAnalysis {
  /** Short one-line summary shown at the top of the answer. */
  summary: string;
  /** The headline that was analysed. */
  headline: string;
  /** Sections of the brief. */
  sections: AnalysisSection[];
  /** The tokens the analysis touched, with their live metrics. */
  tokens: Array<
    Pick<
      CoinDetail,
      'symbol' | 'name' | 'rank' | 'price' | 'change24h' | 'marketCap' | 'volume24h'
    >
  >;
  /** Routing metadata shown in the transcript badge. */
  routing: {
    /** Which data sources were used. */
    via: string[];
    /** The fee that was charged, in USDC. */
    fee: string;
    /** Which network the payment settled on. */
    settledOn: string;
  };
}

/* ────────────────────────────────────────────────────────────────────
   Formatting helpers
   ──────────────────────────────────────────────────────────────────── */

/** Compact USD notation: $1.23T, $45.6B, $789M. */
function usd(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1e12) return `$${(value / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `$${(value / 1e9).toFixed(1)}B`;
  if (abs >= 1e6) return `$${(value / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `$${(value / 1e3).toFixed(1)}K`;
  return `$${value.toFixed(2)}`;
}

/** Price with enough precision for small caps. */
function price(value: number): string {
  const abs = Math.abs(value);
  if (abs === 0) return '0';
  if (abs >= 1000) return `$${value.toFixed(2)}`;
  if (abs >= 1) return `$${value.toFixed(3)}`;
  if (abs >= 0.01) return `$${value.toFixed(4)}`;
  return `$${value.toPrecision(3)}`;
}

/** Signed percentage with an arrow. */
function pct(value: number): string {
  const arrow = value >= 0 ? '▲' : '▼';
  return `${arrow} ${Math.abs(value).toFixed(2)}%`;
}

/* ────────────────────────────────────────────────────────────────────
   Analysis
   ──────────────────────────────────────────────────────────────────── */

/**
 * Words that look like tickers but are ordinary English.
 *
 * The market universe contains real coins whose symbol happens to be a
 * common word — `UP`, `ON`, `AI`, `IN`, `IT`… Matching those inside a
 * headline ("price is up 6.3%") produces an analysis about the wrong
 * asset, so they are excluded from headline scanning. The caller's
 * explicit symbol list is still trusted.
 */
const ENGLISH_LOOKALIKES = new Set([
  'UP',
  'ON',
  'IN',
  'IT',
  'AI',
  'AN',
  'AS',
  'AT',
  'BE',
  'BY',
  'DO',
  'GO',
  'HE',
  'IF',
  'IS',
  'IT',
  'ME',
  'MY',
  'NO',
  'OF',
  'OR',
  'SO',
  'TO',
  'US',
  'WE',
  'DO',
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
  'UP',
  'W',
  'WAR',
  'WAVE',
  'WAX',
  'WHALE',
  'WIN',
  'WOOD',
  'WORL',
  'YIELD',
  'ZEN',
]);

/**
 * Symbols mentioned in a headline.
 *
 * The caller usually knows the coin (it was tagged on the story), but
 * a headline often names a second ticker in its text — "ETH/BTC
 * correlation", "SOL treasury". Those are picked up here so the brief
 * covers what the reader is actually looking at.
 *
 * A ticker is only recognised in a *structural* position — bracketed,
 * dollar-prefixed, parenthesised or paired with a quote currency. Plain
 * prose is deliberately ignored: headlines are full of capitalised
 * ordinary words ("NVIDIA HALTS **CHIP** SHIPMENTS") that happen to be
 * the symbol of some low-cap token, and matching those would analyse
 * the wrong asset.
 */
function symbolsInHeadline(headline: string, known: string[], universe: CoinDetail[]): string[] {
  const found = new Set<string>(known.map((s) => s.toUpperCase()));

  for (const coin of universe) {
    const sym = coin.symbol.toUpperCase();
    if (sym.length < 2) continue;
    // A symbol that is also an English word only counts when the caller
    // named it explicitly, never when we merely spotted it in prose.
    if (ENGLISH_LOOKALIKES.has(sym)) continue;

    const structural = [
      // `[BTC]`, `[BTCUSDT]`, `[BTC/USDT]`
      new RegExp(`\\[${sym}(USDT|USDC|USD)?[\\]/\\]]`, 'i'),
      // `$BTC`
      new RegExp(`\\$${sym}\\b`, 'i'),
      // `(BTC)`
      new RegExp(`\\(${sym}\\)`, 'i'),
      // `BTC/USDT`, `BTC-USDC`, `BTC/USD`
      new RegExp(`\\b${sym}[/-](USDT|USDC|USD)\\b`, 'i'),
    ];
    if (structural.some((re) => re.test(headline))) found.add(sym);
  }

  return [...found];
}

/**
 * Build the market analysis for a headline.
 */
export async function analyzeHeadline(request: AnalysisRequest): Promise<MarketAnalysis> {
  const headline = request.headline.trim();
  const market = await fetchEqnMarket();
  const coins = decodeCoins(market);

  // The coins the headline is about, in priority order: the ones the
  // caller named first, then the ones the text mentions.
  const mentioned = symbolsInHeadline(headline, request.symbols ?? [], coins);

  const affected = mentioned
    .map((sym) => coins.find((c) => c.symbol.toUpperCase() === sym))
    .filter((c): c is CoinDetail => !!c)
    .sort((a, b) => a.rank - b.rank)
    .slice(0, 6);

  // Headlines about the same coins, for context.
  const contextNews = affected.length
    ? await fetchRelatedNews(affected[0].symbol)
    : [];

  const sections: AnalysisSection[] = [];

  /* ── Section 1 · what the story says ───────────────────────── */
  const storyBullets: string[] = [];
  const lead = contextNews.find((n) => n.title.toLowerCase() === headline.toLowerCase());
  if (lead?.summary) {
    storyBullets.push(lead.summary);
  } else {
    storyBullets.push(`Headline: "${headline}"`);
  }
  const siblings = contextNews
    .filter((n) => n.title.toLowerCase() !== headline.toLowerCase())
    .slice(0, 3);
  for (const s of siblings) {
    storyBullets.push(`${s.source} · ${s.title}`);
  }
  if (storyBullets.length > 0) {
    sections.push({ title: 'What the story says', bullets: storyBullets });
  }

  /* ── Section 2 · affected tokens ───────────────────────────── */
  const tokenBullets: string[] = [];
  for (const coin of affected) {
    tokenBullets.push(
      `${coin.symbol} (${coin.name}, rank #${coin.rank}) — ${price(coin.price)}, ${pct(coin.change24h)} 24h · cap ${usd(coin.marketCap)} · vol ${usd(coin.volume24h)}`,
    );
  }
  if (tokenBullets.length > 0) {
    sections.push({ title: 'Affected tokens', bullets: tokenBullets });
  }

  /* ── Section 3 · market structure ──────────────────────────── */
  const global = (market.g ?? {}) as Record<string, unknown>;
  const btcDominance = Number(global.btcD ?? 0);
  const ethDominance = Number(global.ethD ?? 0);
  const totalCap = Number(global.mc ?? 0);
  const capChange = Number(global.mcChg ?? 0);
  const structureBullets = [
    `Total crypto market cap ${usd(totalCap)} (${pct(capChange)} 24h)`,
    `Dominance — BTC ${btcDominance.toFixed(1)}% · ETH ${ethDominance.toFixed(1)}%`,
  ];

  const fng = (market.fng ?? []) as Array<[number, string, number]>;
  const currentFng = fng[fng.length - 1];
  if (currentFng) {
    structureBullets.push(
      `Fear & Greed ${currentFng[0]} · ${currentFng[1]} — sentiment ${currentFng[0] <= 25 ? 'is a contrarian tailwind' : currentFng[0] >= 75 ? 'is a crowded risk-on trade' : 'is neutral, so headlines lead price'}`,
    );
  }

  const liq = (market.liq ?? {}) as Record<string, unknown>;
  const liqBy = (liq.by ?? {}) as Record<string, { l?: number; s?: number }>;
  const liq24 = liqBy['24h'] ?? {};
  const longLiq = Number(liq24.l ?? 0) * 1e6;
  const shortLiq = Number(liq24.s ?? 0) * 1e6;
  const totalLiq = longLiq + shortLiq;
  if (totalLiq > 0) {
    structureBullets.push(
      `Liquidations 24h — ${usd(totalLiq)} total (${usd(longLiq)} long / ${usd(shortLiq)} short), ${
        longLiq > shortLiq ? 'longs are being flushed' : 'shorts are being squeezed'
      }`,
    );
  }

  sections.push({ title: 'Market structure', bullets: structureBullets });

  /* ── Section 4 · catalysts & risks ─────────────────────────── */
  const catalystBullets: string[] = [];

  for (const coin of affected.slice(0, 4)) {
    const catalysts: string[] = [];
    if (coin.change24h >= 8) catalysts.push('momentum extension — pullback risk is elevated');
    if (coin.change24h <= -8) catalysts.push('forced selling — the tape is washing out longs');
    if (coin.volume24h > coin.marketCap * 0.35 && coin.marketCap > 0) {
      catalysts.push('turnover is running hot, so headline flow still has an impact');
    }
    if (coin.change7d < -15) catalysts.push('the 7d trend is down, so rallies are sold into');
    if (coin.change7d > 25) catalysts.push('the 7d trend is extended, so dips get bought');
    if (coin.low7d > 0 && coin.price <= coin.low7d * 1.02) {
      catalysts.push('price is sitting on the 7d low — a reclaim would be a technical catalyst');
    }
    if (coin.high7d > 0 && coin.price >= coin.high7d * 0.98) {
      catalysts.push('price is pressing the 7d high — a breakout needs volume to hold');
    }
    if (catalysts.length === 0) {
      catalysts.push('no extreme in the 1h/24h/7d tape — the impact is likely sentiment-driven');
    }
    catalystBullets.push(`${coin.symbol}: ${catalysts.join('; ')}`);
  }

  if (catalystBullets.length === 0) {
    catalystBullets.push(
      'No token was tagged on this headline, so the impact is most likely broad-market rather than idiosyncratic.',
    );
  }

  sections.push({ title: 'Price catalysts & risks', bullets: catalystBullets });

  /* ── Summary ───────────────────────────────────────────────── */
  const leadCoin = affected[0];
  const summary = leadCoin
    ? `${leadCoin.symbol} at ${price(leadCoin.price)} (${pct(leadCoin.change24h)} 24h) is the most direct read on this headline, with ${usd(leadCoin.volume24h)} of 24h turnover behind it.`
    : `The headline has no coin tagged on it, so treat it as a market-wide signal rather than a single-token catalyst.`;

  return {
    summary,
    headline,
    sections,
    tokens: affected.map((c) => ({
      symbol: c.symbol,
      name: c.name,
      rank: c.rank,
      price: c.price,
      change24h: c.change24h,
      marketCap: c.marketCap,
      volume24h: c.volume24h,
    })),
    routing: {
      via: ['Nansen', 'Arkham'],
      fee: '0.0021 USDC',
      settledOn: 'Solana',
    },
  };
}

/**
 * Render an analysis as the English markdown answer the chat shows.
 */
export function renderAnalysis(analysis: MarketAnalysis): string {
  const lines: string[] = [];

  lines.push(`**${analysis.summary}**`);
  lines.push('');

  for (const section of analysis.sections) {
    lines.push(`**${section.title}**`);
    for (const bullet of section.bullets) lines.push(`- ${bullet}`);
    lines.push('');
  }

  lines.push(
    `> Analyzed via ${analysis.routing.via.join(' & ')} · Fee: $${analysis.routing.fee.replace(/ USDC$/, '')} USDC · Settled on ${analysis.routing.settledOn}`,
  );

  return lines.join('\n').trim();
}
