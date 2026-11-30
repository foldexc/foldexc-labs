/**
 * The TradFi equity universe.
 *
 * FOLDEXC covers two asset classes and they must never be confused:
 *
 *   - **Crypto tokens** are priced from the live crypto market snapshot.
 *     They have a real price, a real 24h move and a real logo.
 *   - **Stonks** — equities, ETFs and commodities — are not crypto. eqn's
 *     snapshot lists tokenised wrappers of NVIDIA and Apple alongside
 *     Bitcoin, and quoting those wrappers as "the price of NVIDIA" is
 *     wrong: they are a different instrument with a different liquidity
 *     and a different price. An equity therefore never gets a crypto
 *     logo and never gets a crypto price.
 *
 * This table is the single source of truth for that distinction. It is
 * imported by the gateway (which classifies news mentions) and by the
 * browser (which renders the badge and the equity layout), so the two
 * can never drift apart.
 */

/** What kind of instrument an equity entry describes. */
export type EquityInstrument = 'equity' | 'etf' | 'commodity' | 'index';

export interface EquitySpec {
  /** The company or fund name shown on the badge. */
  name: string;
  /**
   * The ways the company is written in headlines.
   *
   * Used to catch a story that names the company rather than the ticker.
   * An empty list means the ticker is only ever written as the ticker.
   */
  words: string[];
  /**
   * Extra words that make a generic company name unambiguous.
   *
   * "Apple" in a headline about fruit is not a stock; "Apple Inc" or
   * "Apple shares" is.
   */
  context: string[];
  /** What kind of instrument this is. */
  instrument: EquityInstrument;
  /** The listing venue, when it is known. */
  exchange?: string;
  /**
   * The ticker must appear literally for this name to match.
   *
   * Some tickers are ordinary words: "COIN" is a crypto noun, "META"
   * is a Greek prefix and a real crypto project. Matching the bare
   * word would put a Coinbase pill on every headline that says "coin".
   *
   * When this is true the name list only matches the *full company
   * name* — "Coinbase", "Meta Platforms" — never the bare word.
   */
  tickerOnly?: boolean;
  /**
   * A private company with no listed stock.
   *
   * OpenAI, Anthropic and SpaceX have no ticker, no exchange and no
   * quote. Showing them as a `STOCK` pill with an empty price is
   * misleading, so they are recognised — their names still count as
   * company mentions — but never produce a price pill.
   */
  private?: boolean;
}

/** The equities FOLDEXC recognises. */
export const EQUITIES: Record<string, EquitySpec> = {
  // ── Technology ──────────────────────────────────────────────────────
  NVDA: { name: 'NVIDIA', words: ['nvidia'], context: [], instrument: 'equity', exchange: 'NASDAQ' },
  AAPL: {
    name: 'Apple',
    words: ['apple'],
    context: ['inc', 'corp', 'shares', 'stock', 'iphone', 'macbook', 'ipad', 'tim', 'cupertino'],
    instrument: 'equity',
    exchange: 'NASDAQ',
  },
  MSFT: {
    name: 'Microsoft',
    words: ['microsoft'],
    context: ['inc', 'corp', 'shares', 'stock', 'azure', 'windows', 'copilot', 'bing', 'redmond'],
    instrument: 'equity',
    exchange: 'NASDAQ',
  },
  GOOG: {
    name: 'Alphabet',
    words: ['google', 'alphabet'],
    context: ['inc', 'corp', 'shares', 'stock', 'search', 'gemini', 'youtube', 'android', 'alphabet'],
    instrument: 'equity',
    exchange: 'NASDAQ',
  },
  GOOGL: {
    name: 'Alphabet',
    words: ['alphabet', 'google'],
    context: ['inc', 'corp', 'shares', 'stock', 'search', 'gemini', 'youtube', 'android'],
    instrument: 'equity',
    exchange: 'NASDAQ',
  },
  AMZN: {
    name: 'Amazon',
    words: ['amazon'],
    context: ['inc', 'corp', 'shares', 'stock', 'aws', 'prime', 'retail', 'shopping', 'ecommerce'],
    instrument: 'equity',
    exchange: 'NASDAQ',
  },
  META: {
    name: 'Meta Platforms',
    // "meta" alone is a Greek prefix and a real crypto project, so
    // only the full company name or "Facebook" counts.
    words: ['meta platforms', 'facebook'],
    context: [],
    instrument: 'equity',
    exchange: 'NASDAQ',
    tickerOnly: true,
  },
  TSLA: {
    name: 'Tesla',
    words: ['tesla'],
    context: ['inc', 'corp', 'shares', 'stock', 'musk', 'vehicle', 'deliveries', 'robotaxi'],
    instrument: 'equity',
    exchange: 'NASDAQ',
  },
  AMD: {
    name: 'AMD',
    words: ['amd', 'advanced micro devices'],
    context: ['inc', 'corp', 'shares', 'stock', 'chip', 'gpu', 'ryzen', 'radeon'],
    instrument: 'equity',
    exchange: 'NASDAQ',
  },
  INTC: {
    name: 'Intel',
    words: ['intel'],
    context: ['inc', 'corp', 'shares', 'stock', 'chip', 'foundry', 'processor'],
    instrument: 'equity',
    exchange: 'NASDAQ',
  },
  TSM: {
    name: 'TSMC',
    words: ['tsmc', 'taiwan semiconductor'],
    context: ['shares', 'stock', 'foundry', 'chip', 'wafer'],
    instrument: 'equity',
    exchange: 'NYSE',
  },
  ORCL: {
    name: 'Oracle',
    words: ['oracle'],
    context: ['shares', 'stock', 'cloud', 'database'],
    instrument: 'equity',
    exchange: 'NYSE',
  },
  CRM: { name: 'Salesforce', words: ['salesforce'], context: [], instrument: 'equity', exchange: 'NYSE' },
  PLTR: { name: 'Palantir', words: ['palantir'], context: [], instrument: 'equity', exchange: 'NASDAQ' },
  NFLX: { name: 'Netflix', words: ['netflix'], context: [], instrument: 'equity', exchange: 'NASDAQ' },
  UBER: {
    name: 'Uber',
    words: ['uber'],
    context: ['trip', 'ride', 'driver', 'shares', 'stock'],
    instrument: 'equity',
    exchange: 'NYSE',
  },
  COIN: {
    name: 'Coinbase',
    // "coin" alone is a crypto noun, so only the full company name
    // counts.
    words: ['coinbase'],
    context: [],
    instrument: 'equity',
    exchange: 'NASDAQ',
    tickerOnly: true,
  },
  HOOD: { name: 'Robinhood', words: ['robinhood'], context: [], instrument: 'equity', exchange: 'NASDAQ' },
  MSTR: {
    name: 'MicroStrategy',
    words: ['microstrategy', 'strategy inc'],
    context: ['shares', 'stock', 'bitcoin', 'treasury', 'btc'],
    instrument: 'equity',
    exchange: 'NASDAQ',
  },
  DIS: { name: 'Disney', words: ['disney'], context: [], instrument: 'equity', exchange: 'NYSE' },
  BA: {
    name: 'Boeing',
    words: ['boeing'],
    context: [],
    instrument: 'equity',
    exchange: 'NYSE',
    tickerOnly: true,
  },
  F: { name: 'Ford', words: ['ford'], context: [], instrument: 'equity', exchange: 'NYSE', tickerOnly: true },
  GM: { name: 'General Motors', words: ['general motors'], context: [], instrument: 'equity', exchange: 'NYSE' },
  NKE: { name: 'Nike', words: ['nike'], context: [], instrument: 'equity', exchange: 'NYSE' },
  SBUX: { name: 'Starbucks', words: ['starbucks'], context: [], instrument: 'equity', exchange: 'NASDAQ' },
  WMT: { name: 'Walmart', words: ['walmart'], context: [], instrument: 'equity', exchange: 'NYSE' },
  XOM: {
    name: 'Exxon Mobil',
    words: ['exxon', 'exxonmobil'],
    context: [],
    instrument: 'equity',
    exchange: 'NYSE',
    tickerOnly: true,
  },
  CVX: { name: 'Chevron', words: ['chevron'], context: [], instrument: 'equity', exchange: 'NYSE' },
  KO: { name: 'Coca-Cola', words: ['coca-cola', 'coca cola'], context: [], instrument: 'equity', exchange: 'NYSE' },
  PEP: { name: 'PepsiCo', words: ['pepsi'], context: [], instrument: 'equity', exchange: 'NASDAQ' },
  PFE: { name: 'Pfizer', words: ['pfizer'], context: [], instrument: 'equity', exchange: 'NYSE' },
  JNJ: { name: 'Johnson & Johnson', words: ['johnson & johnson'], context: [], instrument: 'equity', exchange: 'NYSE' },
  MRK: { name: 'Merck', words: ['merck'], context: [], instrument: 'equity', exchange: 'NYSE' },
  T: { name: 'AT&T', words: ['at&t'], context: [], instrument: 'equity', exchange: 'NYSE', tickerOnly: true },
  VZ: { name: 'Verizon', words: ['verizon'], context: [], instrument: 'equity', exchange: 'NYSE' },
  JPM: { name: 'JPMorgan', words: ['jpmorgan', 'jp morgan'], context: [], instrument: 'equity', exchange: 'NYSE' },
  GS: {
    name: 'Goldman Sachs',
    words: ['goldman sachs'],
    context: [],
    instrument: 'equity',
    exchange: 'NYSE',
    tickerOnly: true,
  },
  MS: {
    name: 'Morgan Stanley',
    words: ['morgan stanley'],
    context: [],
    instrument: 'equity',
    exchange: 'NYSE',
    tickerOnly: true,
  },
  BAC: { name: 'Bank of America', words: ['bank of america'], context: [], instrument: 'equity', exchange: 'NYSE' },
  BYD: { name: 'BYD', words: ['byd'], context: [], instrument: 'equity', exchange: 'HKEX' },
  HK1888: { name: 'Xiaomi', words: ['xiaomi', 'hk1888'], context: [], instrument: 'equity', exchange: 'HKEX' },
  XIAOMI: { name: 'Xiaomi', words: ['xiaomi', 'hk1888'], context: [], instrument: 'equity', exchange: 'HKEX' },
  SAMSUNG: { name: 'Samsung', words: ['samsung'], context: [], instrument: 'equity', exchange: 'KRX' },

  // ── Funds & indices ────────────────────────────────────────────────
  QQQ: { name: 'Invesco QQQ Trust', words: ['qqq'], context: [], instrument: 'etf', exchange: 'NASDAQ' },
  SPY: { name: 'SPDR S&P 500 ETF', words: ['spy'], context: [], instrument: 'etf', exchange: 'NYSE ARCA' },

  // ── Commodities ────────────────────────────────────────────────────
  // "Gold" and "silver" are ordinary words — a gold-coloured health
  // card is not the metal. They need a market word nearby, which the
  // `context` list supplies.
  XAU: {
    name: 'Gold',
    words: ['gold', 'xau'],
    context: ['price', 'ounce', 'oz', 'futures', 'spot', 'bullion', 'treasury', 'market', 'comex'],
    instrument: 'commodity',
  },
  XAG: {
    name: 'Silver',
    words: ['silver', 'xag'],
    context: ['price', 'ounce', 'oz', 'futures', 'spot', 'bullion', 'market'],
    instrument: 'commodity',
  },

  // ── Private & unlisted ──────────────────────────────────────────────
  // Recognised so a story about them is not mistaken for a story about
  // some unrelated crypto token with a similar name — but they have no
  // listed stock, so they never render as a tradable pill.
  OPENAI: { name: 'OpenAI', words: ['openai'], context: [], instrument: 'equity', private: true },
  ANTHROPIC: { name: 'Anthropic', words: ['anthropic'], context: [], instrument: 'equity', private: true },
  SPACEX: { name: 'SpaceX', words: ['spacex'], context: [], instrument: 'equity', private: true },

  // Anthropic and SpaceX listed during the feed's window, so eqn's
  // equity feed writes them like any other listed name:
  //   "ANT (Anthropic, PBC Class A Common Stock) fell 13.5% …"
  //   "SPCX (Space Exploration Technologies Corp.) fell 6.5% …"
  // Both are real, tradable listings and get a real pill.
  ANT: { name: 'Anthropic', words: ['anthropic'], context: [], instrument: 'equity', exchange: 'NASDAQ' },
  SPCX: { name: 'SpaceX', words: ['space exploration technologies'], context: [], instrument: 'equity', exchange: 'NASDAQ' },

  // ── Tickers read from eqn's US-equity move feed ────────────────────
  // The `tfmoves` channel writes every story as
  //   "MU (Micron Technology, Inc.) fell 12.6% from previous close: …"
  // — a bare ticker in front of the company's legal name. Those tickers
  // never appear as bare words in prose, so they are listed here with
  // the company name as the only matching word. Without this table the
  // feed shows no pill at all for the company the story is about.
  MU: { name: 'Micron Technology', words: ['micron technology'], context: [], instrument: 'equity', exchange: 'NASDAQ' },
  NTNX: { name: 'Nutanix', words: ['nutanix'], context: [], instrument: 'equity', exchange: 'NASDAQ' },
  ADI: { name: 'Analog Devices', words: ['analog devices'], context: [], instrument: 'equity', exchange: 'NASDAQ' },
  KYMR: { name: 'Kymera Therapeutics', words: ['kymera therapeutics'], context: [], instrument: 'equity', exchange: 'NASDAQ' },
  DELL: { name: 'Dell Technologies', words: ['dell technologies'], context: [], instrument: 'equity', exchange: 'NYSE' },
  AXTI: { name: 'AXT', words: ['axt, inc'], context: [], instrument: 'equity', exchange: 'NASDAQ' },
  IREN: { name: 'IREN', words: ['iren limited'], context: [], instrument: 'equity', exchange: 'NASDAQ' },
  SNDK: { name: 'Sandisk', words: ['sandisk'], context: [], instrument: 'equity', exchange: 'NASDAQ' },
  LITE: { name: 'Lumentum', words: ['lumentum holdings'], context: [], instrument: 'equity', exchange: 'NASDAQ' },
  KLAC: { name: 'KLA', words: ['kla corporation'], context: [], instrument: 'equity', exchange: 'NASDAQ' },
  NBIS: { name: 'Nebius Group', words: ['nebius group'], context: [], instrument: 'equity', exchange: 'NASDAQ' },
  CRWV: { name: 'CoreWeave', words: ['coreweave'], context: [], instrument: 'equity', exchange: 'NASDAQ' },
  ZS: { name: 'Zscaler', words: ['zscaler'], context: [], instrument: 'equity', exchange: 'NASDAQ' },
  GPN: { name: 'Global Payments', words: ['global payments'], context: [], instrument: 'equity', exchange: 'NYSE' },
  AVGO: { name: 'Broadcom', words: ['broadcom'], context: [], instrument: 'equity', exchange: 'NASDAQ' },
  SKHY: { name: 'SK Hynix', words: ['sk hynix'], context: [], instrument: 'equity', exchange: 'KRX' },
};

/**
 * Tickers that a crypto asset also uses.
 *
 * `ADI` is Analog Devices on the equity side and a small crypto token
 * on the market-snapshot side; `ANT` is Anthropic on the equity side
 * and an ant-themed micro-cap on the crypto side. When a story names
 * one of these it is talking about the *company*, so the crypto asset
 * of the same name must never win.
 */
export const EQUITY_CRYPTO_COLLISIONS = new Set(['ADI', 'ANT']);

/**
 * Business words that make a generic company name unambiguous.
 *
 * These apply to every entry whose `context` list is empty — a company
 * whose name is a common word needs a market word nearby before it
 * counts as a mention of the stock.
 */
export const EQUITY_CONTEXT = [
  'inc',
  'corp',
  'corporation',
  'shares',
  'share',
  'stock',
  'stocks',
  'earnings',
  'quarter',
  'revenue',
  'profit',
  'guidance',
  'ipo',
  'valuation',
  'market',
  'price',
  'rally',
  'plunge',
  'wall',
  'nasdaq',
  'nyse',
  'ticker',
];

/**
 * Tickers that are common English words.
 *
 * These are only accepted when the story mentions them in a structural
 * position (`[UP]`, `$UP`, `(UP)`) or tags them explicitly. "The price
 * is up 6.3%" is not about the token UP.
 *
 * The list is checked against the live market snapshot, which holds
 * 87 such symbols today — `LINK`, `NEAR`, `GRAM`, `RAIN`, `SKY`, `PUMP`,
 * `NIGHT`, `CAKE`, `DASH`, `STABLE`, `KITE`, `SUN`, `CASH`, `FLUID`,
 * `AUTO`, `SAND`, `EDGE`, `RAIL`, `SOON`, `SUPER`, `ONE`, `GAS`, `FORM`,
 * `TREE`, `MASK`, `SIGN`, `DATA`, `PEOPLE`, `SPY`, `MOVE`, `RISE`,
 * `DEEP`, `NOT`, `OPEN`, `TAKE`, `ME`, `LION`, `FLOW`, `INC`, `REAL`,
 * `BEAT`, `OCEAN`, `RIVER`, `HOME`, `HAIR`, `BURN`, `HUNT`, `ON`, `AT`,
 * `MY`, `IDLE`… A headline that happens to contain one of these words
 * must not produce a crypto pill for it.
 */
export const AMBIGUOUS_TICKERS = new Set([
  'A', 'AI', 'ALL', 'AND', 'AN', 'APE', 'AS', 'AT', 'AXS', 'BAD', 'BE',
  'BIG', 'BOOT', 'BOX', 'BY', 'CAT', 'CEO', 'COLD', 'COT', 'DEAD', 'DEEP',
  'DEFI', 'DO', 'DOG', 'DOT', 'DRY', 'EARL', 'END', 'EVIL', 'FARM', 'FAST',
  'FEW', 'FOG', 'FOR', 'GAS', 'GET', 'GOD', 'GOLD', 'GOOD', 'GOT', 'GO',
  'HE', 'ICE', 'IF', 'IN', 'IT', 'JUP', 'KEY', 'LEND', 'LESS', 'LINE',
  'LIST', 'LIVE', 'LOOP', 'LOT', 'LUNA', 'MAN', 'MAP', 'MAX', 'MOON', 'NEW',
  'NO', 'NOT', 'NOVA', 'OF', 'OLD', 'ONE', 'ON', 'OPEN', 'OR', 'OUT', 'OWN',
  'PEAK', 'PI', 'PIG', 'PUMP', 'PY', 'RAMP', 'RAY', 'RED', 'REEF', 'RUN',
  'RUNE', 'SAFE', 'SAND', 'SEI', 'SEND', 'SHED', 'SHIP', 'SHOP', 'SLIP',
  'SO', 'SPOT', 'SUN', 'SWAP', 'TAO', 'TIDE', 'TO', 'TOP', 'TREE', 'TRUMP',
  'TURN', 'UP', 'US', 'WAR', 'WAVE', 'WAX', 'WE', 'WHALE', 'WIN', 'WOOD',
  'YIELD', 'ZEN',

  // ── Ordinary English words that are also live tickers ───────────
  'AID', 'AT', 'AUTO', 'BAND', 'BEAT', 'BRIDGE', 'BURN', 'CAKE', 'CAP',
  'CARDS', 'CASH', 'CHIP', 'COLLECT', 'CORE', 'COW', 'DASH', 'DATA',
  'DNA', 'DOG', 'DUSK', 'EDGE', 'ELEPHANT', 'FLIP', 'FLOCK', 'FLUID',
  'FLOW', 'FORM', 'FUN', 'GAME', 'GAS', 'GRAM', 'HAIR', 'HIVE', 'HOME',
  'HUNT', 'IDLE', 'INC', 'KEEP', 'KITE', 'LION', 'MASK', 'ME', 'MOVE',
  'MY', 'NEAR', 'NIGHT', 'OCEAN', 'ON', 'PEOPLE', 'PRIZE', 'RAIN', 'REAL',
  'RISE', 'RIVER', 'ROSE', 'SKY', 'SOON', 'SPY', 'STABLE', 'SUPER',
  'TAKE', 'TORN', 'TRIBE', 'USUAL', 'VELVET', 'WIN', 'REAL',
]);

/**
 * Equities discovered at runtime.
 *
 * eqn's US-equity move feed names hundreds of listed companies in the
 * "TICKER (Legal Name)" form. The table above covers the ones FOLDEXC
 * is built around, but the feed names far more, and a pill for `MU`
 * must still open the TradFi modal rather than the crypto one.
 *
 * The gateway fills this in from the feed, so the browser and the
 * gateway always agree on what is an equity.
 */
const runtimeEquities = new Map<string, EquitySpec>();

/**
 * Register an equity that was seen in the feed.
 *
 * Called by the gateway as it parses the feed, and by the client when
 * it receives a stonk asset it does not know yet.
 */
export function registerEquity(symbol: string, spec: Partial<EquitySpec> = {}): void {
  const key = symbol.trim().toUpperCase();
  if (!key) return;
  const existing = runtimeEquities.get(key);
  runtimeEquities.set(key, {
    name: spec.name ?? existing?.name ?? key,
    words: spec.words ?? existing?.words ?? [],
    context: spec.context ?? existing?.context ?? [],
    instrument: spec.instrument ?? existing?.instrument ?? 'equity',
    exchange: spec.exchange ?? existing?.exchange,
    tickerOnly: spec.tickerOnly ?? existing?.tickerOnly,
    private: spec.private ?? existing?.private,
  });
}

/** Is this ticker an equity rather than a crypto token? */
export function isEquitySymbol(symbol: string): boolean {
  const key = symbol.trim().toUpperCase();
  return (
    Object.prototype.hasOwnProperty.call(EQUITIES, key) || runtimeEquities.has(key)
  );
}

/** The equity spec for a ticker, if it is one. */
export function equitySpec(symbol: string): EquitySpec | undefined {
  const key = symbol.trim().toUpperCase();
  return EQUITIES[key] ?? runtimeEquities.get(key);
}

/** The equities as a list, for pickers and search. */
export function equityList(): Array<{ symbol: string } & EquitySpec> {
  const out: Array<{ symbol: string } & EquitySpec> = Object.entries(EQUITIES).map(
    ([symbol, spec]) => ({ symbol, ...spec }),
  );
  for (const [symbol, spec] of runtimeEquities) {
    out.push({ symbol, ...spec });
  }
  return out;
}
