/**
 * Terminal asset registry — crypto + tokenized equities.
 *
 * The trading terminal runs two execution modes against one asset list:
 *
 *  - **Spot** — Jupiter. Every asset needs a Solana mint, because
 *    Jupiter's quote, price and audit APIs are all mint-addressed.
 *  - **Perps** — Hyperliquid. Every asset needs a coin name in
 *    Hyperliquid's own naming scheme, which is either the bare ticker
 *    for a crypto perp (`SOL`, `BTC`) or a prefixed HIP-3 market name
 *    for an equity perp (`xyz:NVDA`).
 *
 * So an equity has two mints and two perp names:
 *
 *   NVDA → spot `NVDAx` (Backed xStock) · spot `NVDAon` (Ondo Global
 *          Markets) · perp `xyz:NVDA` (HIP-3 equity perp)
 *
 * The registry keeps them together so the terminal can switch mode
 * without re-resolving anything.
 */

/** Which side of the terminal a pair belongs to. */
export type AssetCategory = 'crypto' | 'stonk' | 'prediction';

/** Where a spot leg's mint comes from. */
export type SpotVenue = 'xstock' | 'ondo' | 'native';

/** One tradable pair on the terminal. */
export interface TerminalAsset {
  /** Ticker shown in every column. */
  symbol: string;
  /** Full name for the tooltip / search. */
  name: string;
  /** Underlying company for stonks, chain for crypto. */
  underlying?: string;

  /** ── Spot legs (Jupiter) ─────────────────────────────────── */

  /** The primary Jupiter mint used for quotes and swaps. */
  mint: string;
  /** Token decimals for the primary mint. */
  decimals: number;
  /** Which issuer minted the primary spot leg. */
  venue: SpotVenue;
  /**
   * Alternative spot mints for the same equity.
   *
   * The terminal can swap either leg — a Backed xStock or an Ondo
   * Global Markets token — so both are listed and the venue switcher
   * picks between them.
   */
  altMints?: { mint: string; decimals: number; venue: SpotVenue; label: string }[];

  /**
   * Binance spot pair used for the spot OHLCV candles.
   *
   * Empty for assets Binance does not list (xStocks and Ondo Global
   * Markets are not on Binance), in which case the chart falls back to
   * the Hyperliquid candles.
   */
  binancePair?: string;

  /** ── Perp leg (Hyperliquid) ──────────────────────────────── */

  /**
   * The Hyperliquid coin name.
   *
   * `SOL` for a crypto perp, `xyz:NVDA` for a HIP-3 equity perp.
   * Empty when the asset has no perp listing.
   */
  perpCoin?: string;
  /** Maximum leverage Hyperliquid allows for this perp. */
  maxLeverage?: number;

  /** ── Presentation ────────────────────────────────────────── */

  category: AssetCategory;
  /** Coin logo URL served by Jupiter's token list. */
  logoUri?: string;
  /** Optional CoinGecko coin ID for single-hop OHLCV fallback. */
  coingeckoId?: string;
  /** Optional Solana pool address for single-hop on-chain OHLCV fallback. */
  poolAddress?: string;
  /** Fallback USD price when the price feed is offline. */
  fallbackPrice: number;
  /** Whether the pair is in the user's watchlist by default. */
  watch?: boolean;
}

/** USDC — the quote currency every terminal pair is priced in. */
export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

/**
 * USDC — the quote currency every terminal pair is priced in.
 *
 * It is not a tradable pair in the asset list, but it is the pay-with
 * leg on every spot swap, so it needs a full registry entry.
 */
export const USDC_ASSET: TerminalAsset = {
  symbol: 'USDC',
  name: 'USD Coin',
  underlying: 'USD Coin',
  mint: USDC_MINT,
  decimals: 6,
  venue: 'native',
  category: 'crypto',
  logoUri:
    'https://static.datapi.jup.ag/token-icons/6c4e5669d2a438653105399865445682e4a6cb51e19e1e61dc97578cd27bb9b2.webp',
  fallbackPrice: 1,
};

/** Wrapped SOL. */
export const SOL_MINT = 'So11111111111111111111111111111111111111112';

/**
 * The xStocks mints (Backed Finance) and the Ondo Global Markets
 * mints for the same eight equities.
 *
 * The two issuers use the same `…ondo` / `X…` mint conventions and
 * both settle against USDC, so both are quotable through Jupiter.
 */
const EQUITY_LEGS: {
  symbol: string;
  name: string;
  underlying: string;
  xstockMint: string;
  xstockLogo: string;
  ondoMint: string;
  ondoLogo: string;
  perpCoin: string;
  fallbackPrice: number;
  watch?: boolean;
}[] = [
  {
    symbol: 'NVDA',
    name: 'NVIDIA',
    underlying: 'NVIDIA Corp.',
    xstockMint: 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh',
    xstockLogo:
      'https://static.datapi.jup.ag/token-icons/5550a81a36c9cce2af5d8b738bcf665c7b4da250a4652dd025107a5d6f0b9458.webp',
    ondoMint: 'gEGtLTPNQ7jcg25zTetkbmF7teoDLcrfTnQfmn2ondo',
    ondoLogo:
      'https://static.datapi.jup.ag/token-icons/40a757d626ad1bbe5abafd31925920ae40966bed0508a194ba94a6534f869cdf.webp',
    perpCoin: 'xyz:NVDA',
    fallbackPrice: 152.5,
    watch: true,
  },
  {
    symbol: 'AAPL',
    name: 'Apple',
    underlying: 'Apple Inc.',
    xstockMint: 'XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp',
    xstockLogo:
      'https://static.datapi.jup.ag/token-icons/90317b8915c9a1527a0b6380150503edec7d75b5040220e8c9e7932239cf2675.webp',
    ondoMint: '123mYEnRLM2LLYsJW3K6oyYh8uP1fngj732iG638ondo',
    ondoLogo:
      'https://cdn.ondo.finance/tokens/logos/aaplon_160x160.png',
    perpCoin: 'xyz:AAPL',
    fallbackPrice: 356.9,
    watch: true,
  },
  {
    symbol: 'TSLA',
    name: 'Tesla',
    underlying: 'Tesla, Inc.',
    xstockMint: 'XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB',
    xstockLogo:
      'https://static.datapi.jup.ag/token-icons/e1d90902b191d70826c331e81dee1c19bf7d8884e436626153ff09397c36d278.webp',
    ondoMint: 'KeGv7bsfR4MheC1CkmnAVceoApjrkvBhHYjWb67ondo',
    ondoLogo:
      'https://cdn.ondo.finance/tokens/logos/tslaon_160x160.png',
    perpCoin: 'xyz:TSLA',
    fallbackPrice: 381.2,
  },
  {
    symbol: 'QQQ',
    name: 'Nasdaq-100',
    underlying: 'Invesco QQQ Trust',
    xstockMint: 'Xs8S1uUs1zvS2p7iwtsG3b6fkhpvmwz4GYU3gWAmWHZ',
    xstockLogo:
      'https://static.datapi.jup.ag/token-icons/187b77f0c508707d3842db094b5190868180bdd555ed84805abb477c1c76c341.webp',
    ondoMint: 'HrYNm6jTQ71LoFphjVKBTdAE4uja7WsmLG8VxB8ondo',
    ondoLogo:
      'https://cdn.ondo.finance/tokens/logos/qqqon_160x160.png',
    // Nasdaq-100 equity perp on Hyperliquid.
    perpCoin: 'xyz:TQQQ',
    fallbackPrice: 636.0,
    watch: true,
  },
  {
    symbol: 'MSTR',
    name: 'Strategy',
    underlying: 'Strategy Inc.',
    xstockMint: 'XsP7xzNPvEHS1m6qfanPUGjNmdnmsLKEoNAnHjdxxyZ',
    xstockLogo:
      'https://static.datapi.jup.ag/token-icons/80e0f9b2b1a97b8aee2ce90f161e9c9557f9afdb81abc86e2d543197e996d470.webp',
    ondoMint: 'FSz4ouiqXpHuGPcpacZfTzbMjScoj5FfzHkiyu2ondo',
    ondoLogo:
      'https://cdn.ondo.finance/tokens/logos/mstron_160x160.png',
    perpCoin: 'xyz:MSTR',
    fallbackPrice: 81.9,
  },
  {
    symbol: 'GOOGL',
    name: 'Alphabet',
    underlying: 'Alphabet Inc. Class A',
    xstockMint: 'XsCPL9dNWBMvFtTmwcCA5v3xWPSMEBCszbQdiLLq6aN',
    xstockLogo:
      'https://static.datapi.jup.ag/token-icons/12d3b57880ed15dda32a5f89564aa9adf6e30f5dd8a44d1a645b3dc00f7e45be.webp',
    ondoMint: 'bbahNA5vT9WJeYft8tALrH1LXWffjwqVoUbqYa1ondo',
    ondoLogo:
      'https://cdn.ondo.finance/tokens/logos/googlon_160x160.png',
    perpCoin: 'xyz:GOOGL',
    fallbackPrice: 277.6,
  },
  {
    symbol: 'COIN',
    name: 'Coinbase',
    underlying: 'Coinbase Global, Inc.',
    xstockMint: 'Xs7ZdzSHLU9ftNJsii5fCeJhoRWSC32SQGzGQtePxNu',
    xstockLogo:
      'https://static.datapi.jup.ag/token-icons/d95c668d2d4e17851363fcb0dace80aaab79ea61cb5e8cc9200faa420eda41e4.webp',
    ondoMint: '5u6KDiNJXxX4rGMfYT4BApZQC5CuDNrG6MHkwp1ondo',
    ondoLogo:
      'https://cdn.ondo.finance/tokens/logos/coinon_160x160.png',
    perpCoin: 'xyz:COIN',
    fallbackPrice: 106.9,
  },
  {
    symbol: 'SPY',
    name: 'S&P 500',
    underlying: 'SPDR S&P 500 ETF Trust',
    xstockMint: 'XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W',
    xstockLogo:
      'https://static.datapi.jup.ag/token-icons/4d04cfdd8396f0c9274d49f135a458b7d4726cc098e3fc69bb3b4124eb24a2f2.webp',
    ondoMint: 'k18WJUULWheRkSpSquYGdNNmtuE2Vbw1hpuUi92ondo',
    ondoLogo:
      'https://cdn.ondo.finance/tokens/logos/spyon_160x160.png',
    // S&P 500 equity index perp on Hyperliquid.
    perpCoin: 'xyz:SP500',
    fallbackPrice: 724.0,
  },
];

/** The equity spot legs, assembled from the two issuers. */
export const STONK_ASSETS: TerminalAsset[] = EQUITY_LEGS.map((leg) => ({
  symbol: leg.symbol,
  name: leg.name,
  underlying: leg.underlying,
  mint: leg.xstockMint,
  decimals: 8,
  venue: 'xstock' as const,
  altMints: [
    {
      mint: leg.ondoMint,
      decimals: 8,
      venue: 'ondo' as const,
      label: 'Ondo Global Markets',
    },
  ],
  perpCoin: leg.perpCoin,
  maxLeverage: 10,
  category: 'stonk' as const,
  logoUri: leg.xstockLogo,
  fallbackPrice: leg.fallbackPrice,
  watch: leg.watch,
}));

/** Solana-native crypto pairs. */
export const CRYPTO_ASSETS: TerminalAsset[] = [
  {
    symbol: 'SOL',
    name: 'Solana',
    underlying: 'Solana',
    mint: SOL_MINT,
    decimals: 9,
    venue: 'native',
    binancePair: 'SOLUSDT',
    perpCoin: 'SOL',
    maxLeverage: 20,
    category: 'crypto',
    logoUri:
      'https://static.datapi.jup.ag/token-icons/79a96c7b893fd899512411dd07a8adf6f9e26dd135989f51d46ddb50f0b8bb6c.webp',
    fallbackPrice: 71.4,
    watch: true,
  },
  {
    symbol: 'BTC',
    name: 'Bitcoin',
    underlying: 'Bitcoin',
    mint: '3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh',
    decimals: 8,
    venue: 'native',
    binancePair: 'BTCUSDT',
    perpCoin: 'BTC',
    maxLeverage: 40,
    category: 'crypto',
    logoUri:
      'https://static.datapi.jup.ag/token-icons/010fb6db6c343cd0f90214ab1770278012d0c58a091d1f64715343817dbfb27e.webp',
    fallbackPrice: 60795,
    watch: true,
  },
  {
    symbol: 'ETH',
    name: 'Ethereum',
    underlying: 'Ethereum',
    mint: '7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs',
    decimals: 8,
    venue: 'native',
    binancePair: 'ETHUSDT',
    perpCoin: 'ETH',
    maxLeverage: 25,
    category: 'crypto',
    logoUri:
      'https://static.datapi.jup.ag/token-icons/c575a248bb3d2411cfcf5483e768987eac04333b8ccf4ddf1ab11ca1970fa28b.webp',
    fallbackPrice: 1701,
    watch: true,
  },
  {
    symbol: 'ORCA',
    name: 'Orca',
    underlying: 'Orca',
    mint: 'orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE',
    decimals: 6,
    venue: 'native',
    binancePair: 'ORCAUSDT',
    perpCoin: 'ORCA',
    maxLeverage: 10,
    category: 'crypto',
    fallbackPrice: 2.15,
    watch: true,
  },
  {
    symbol: 'DRIFT',
    name: 'Drift Protocol',
    underlying: 'Drift',
    mint: 'DriFtupJYLTosbwoN8koMbEYSx54aFAVLddWsbksjwg7',
    decimals: 6,
    venue: 'native',
    perpCoin: 'DRIFT',
    maxLeverage: 20,
    category: 'crypto',
    fallbackPrice: 0.62,
    watch: true,
  },
  {
    symbol: 'KMNO',
    name: 'Kamino Finance',
    underlying: 'Kamino',
    mint: 'KMNo3nJsBXfcpJTVhZcXLW7RmTwTt4GVFE7suUBo9sS',
    decimals: 6,
    venue: 'native',
    perpCoin: 'KMNO',
    maxLeverage: 10,
    category: 'crypto',
    fallbackPrice: 0.085,
  },
  {
    symbol: 'POPCAT',
    name: 'Popcat',
    underlying: 'Popcat',
    mint: '7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr',
    decimals: 9,
    venue: 'native',
    perpCoin: 'POPCAT',
    maxLeverage: 10,
    category: 'crypto',
    fallbackPrice: 0.24,
  },
  {
    symbol: 'RENDER',
    name: 'Render',
    underlying: 'Render',
    mint: 'rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof',
    decimals: 8,
    venue: 'native',
    binancePair: 'RENDERUSDT',
    perpCoin: 'RENDER',
    maxLeverage: 10,
    category: 'crypto',
    fallbackPrice: 4.1,
  },
  {
    symbol: 'HNT',
    name: 'Helium',
    underlying: 'Helium',
    mint: 'hntyVP6YFm1Hg25TN9WGLqM12b8TQmcknKrdu1oxWux',
    decimals: 8,
    venue: 'native',
    perpCoin: 'HNT',
    maxLeverage: 10,
    category: 'crypto',
    fallbackPrice: 3.4,
  },
  {
    symbol: 'JLP',
    name: 'Jupiter Perps LP',
    underlying: 'Jupiter Perps LP',
    mint: '27G8MtK7VtTcCHkpASjSDdkWWYfoqT6ggEuKidVJidD4',
    decimals: 6,
    venue: 'native',
    category: 'crypto',
    fallbackPrice: 3.85,
  },
  {
    symbol: 'JUP',
    name: 'Jupiter',
    underlying: 'Jupiter',
    mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
    decimals: 6,
    venue: 'native',
    binancePair: 'JUPUSDT',
    perpCoin: 'JUP',
    maxLeverage: 10,
    category: 'crypto',
    logoUri:
      'https://static.datapi.jup.ag/token-icons/12254fdd34fa9a0ad62075bd3872df61e28584f9519fe00c744b71b514d4c3d7.webp',
    fallbackPrice: 0.239,
  },
  {
    symbol: 'RAY',
    name: 'Raydium',
    underlying: 'Raydium',
    mint: '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R',
    decimals: 6,
    venue: 'native',
    binancePair: 'RAYUSDT',
    // Hyperliquid does not list a RAY perp.
    perpCoin: undefined,
    category: 'crypto',
    logoUri:
      'https://static.datapi.jup.ag/token-icons/e3a3487516776ef5cd3166a0861525d053845b5aa0cf27442a56ca65e673b265.webp',
    fallbackPrice: 1.32,
  },
  {
    symbol: 'JTO',
    name: 'Jito',
    underlying: 'Jito',
    mint: 'jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL',
    decimals: 9,
    venue: 'native',
    binancePair: 'JTOUSDT',
    perpCoin: 'JTO',
    maxLeverage: 5,
    category: 'crypto',
    logoUri:
      'https://static.datapi.jup.ag/token-icons/86932ec91f48cf380c8b694112b68ec9c18528deecfb82b11a88dadd927c2c6e.webp',
    fallbackPrice: 0.2307,
  },
  {
    symbol: 'PYTH',
    name: 'Pyth Network',
    underlying: 'Pyth Network',
    mint: 'HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3',
    decimals: 6,
    venue: 'native',
    binancePair: 'PYTHUSDT',
    perpCoin: 'PYTH',
    maxLeverage: 10,
    category: 'crypto',
    logoUri:
      'https://static.datapi.jup.ag/token-icons/2e7287e5e03af0bdcbc4e442da5f687d3b5d28836b958a926302a5aff7d6accd.webp',
    fallbackPrice: 0.049,
  },
  {
    symbol: 'WIF',
    name: 'dogwifhat',
    underlying: 'dogwifhat',
    mint: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm',
    decimals: 6,
    venue: 'native',
    binancePair: 'WIFUSDT',
    perpCoin: 'WIF',
    maxLeverage: 5,
    category: 'crypto',
    logoUri:
      'https://static.datapi.jup.ag/token-icons/485a5bf35f136e6a00400c38e1f9a40dd1289c98bbe52eed6da47378f065c4bc.webp',
    fallbackPrice: 0.136,
  },
  {
    symbol: 'BONK',
    name: 'Bonk',
    underlying: 'Bonk',
    mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
    decimals: 5,
    venue: 'native',
    binancePair: 'BONKUSDT',
    // Hyperliquid lists it as the 1000x-prefixed `kBONK`.
    perpCoin: 'kBONK',
    maxLeverage: 10,
    category: 'crypto',
    logoUri:
      'https://static.datapi.jup.ag/token-icons/7461f749f396872bdba0559323970190e22056d87f08792ce597c00f3c23a6d0.webp',
    fallbackPrice: 0.00218,
  },
];

/** Every asset the terminal can chart, in display order. */
export const ALL_ASSETS: TerminalAsset[] = [...CRYPTO_ASSETS, ...STONK_ASSETS];

/** Look up an asset by ticker (case-insensitive). */
export function assetBySymbol(symbol: string): TerminalAsset | undefined {
  const clean = symbol.trim().toLowerCase();
  if (clean === 'usdc') return USDC_ASSET;
  return ALL_ASSETS.find((a) => a.symbol.toLowerCase() === clean);
}

/** Look up an asset by Jupiter mint. */
export function assetByMint(mint: string): TerminalAsset | undefined {
  return ALL_ASSETS.find(
    (a) => a.mint === mint || a.altMints?.some((m) => m.mint === mint),
  );
}

/**
 * Resolve a pasted mint address or ticker to an asset.
 *
 * The search box says "Search asset or paste mint…", so the same input
 * may be a ticker, a company name or a full mint address.
 */
export function resolveAssetQuery(query: string): TerminalAsset | undefined {
  const clean = query.trim();
  if (!clean) return undefined;
  const lower = clean.toLowerCase();
  return (
    ALL_ASSETS.find((a) => a.mint === clean || a.altMints?.some((m) => m.mint === clean)) ??
    ALL_ASSETS.find((a) => a.symbol.toLowerCase() === lower) ??
    ALL_ASSETS.find((a) => a.underlying?.toLowerCase() === lower) ??
    ALL_ASSETS.find((a) => a.name.toLowerCase().includes(lower))
  );
}

/** `SOL` → `SOL`, `NVDA` → `NVDA`, `AAPL` → `AAPL`. */
export function rootTicker(symbol: string): string {
  return symbol.replace(/x$/i, '');
}

/**
 * The spot leg the terminal should quote for an asset.
 *
 * `venue` picks between the issuer's two mints; `null` means the
 * default (the primary xStock mint).
 */
export function spotLeg(
  asset: TerminalAsset,
  venue: SpotVenue | null,
): { mint: string; decimals: number; venue: SpotVenue; label: string } {
  if (venue && venue !== 'native') {
    const alt = asset.altMints?.find((m) => m.venue === venue);
    if (alt) return alt;
  }
  return {
    mint: asset.mint,
    decimals: asset.decimals,
    venue: asset.venue,
    label: asset.venue === 'xstock' ? 'xStock' : asset.venue === 'ondo' ? 'Ondo' : 'SPL',
  };
}
