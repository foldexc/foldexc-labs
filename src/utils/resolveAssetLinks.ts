export interface ResolvedAssetLinks {
  isStonk: boolean;
  cleanSymbol: string;
  exchangeBadge?: string;
  explorerUrl: string;
  explorerLabel: string;
  xUrl: string;
  xLabel: string;
  websiteUrl: string;
  websiteLabel: string;
}

const STONK_META: Record<
  string,
  { exchange: string; x: string; website: string }
> = {
  NVDA: { exchange: 'NASDAQ: NVDA', x: 'https://x.com/nvidia', website: 'https://www.nvidia.com' },
  TSLA: { exchange: 'NASDAQ: TSLA', x: 'https://x.com/Tesla', website: 'https://www.tesla.com' },
  AAPL: { exchange: 'NASDAQ: AAPL', x: 'https://x.com/Apple', website: 'https://www.apple.com' },
  MSFT: { exchange: 'NASDAQ: MSFT', x: 'https://x.com/Microsoft', website: 'https://www.microsoft.com' },
  AMZN: { exchange: 'NASDAQ: AMZN', x: 'https://x.com/amazon', website: 'https://www.amazon.com' },
  GOOGL: { exchange: 'NASDAQ: GOOGL', x: 'https://x.com/Google', website: 'https://about.google' },
  GOOG: { exchange: 'NASDAQ: GOOG', x: 'https://x.com/Google', website: 'https://about.google' },
  META: { exchange: 'NASDAQ: META', x: 'https://x.com/Meta', website: 'https://about.meta.com' },
  COIN: { exchange: 'NASDAQ: COIN', x: 'https://x.com/coinbase', website: 'https://www.coinbase.com' },
  MSTR: { exchange: 'NASDAQ: MSTR', x: 'https://x.com/Strategy', website: 'https://www.strategy.com' },
  HOOD: { exchange: 'NASDAQ: HOOD', x: 'https://x.com/RobinhoodApp', website: 'https://robinhood.com' },
  PLTR: { exchange: 'NASDAQ: PLTR', x: 'https://x.com/PalantirTech', website: 'https://www.palantir.com' },
  AMD: { exchange: 'NASDAQ: AMD', x: 'https://x.com/AMD', website: 'https://www.amd.com' },
  PYPL: { exchange: 'NASDAQ: PYPL', x: 'https://x.com/PayPal', website: 'https://www.paypal.com' },
  SNDK: { exchange: 'NASDAQ: SNDK', x: 'https://x.com/Sandisk', website: 'https://www.sandisk.com' },
  SPY: { exchange: 'NYSE: SPY', x: 'https://x.com/StateStreet', website: 'https://www.ssga.com' },
  QQQ: { exchange: 'NASDAQ: QQQ', x: 'https://x.com/InvescoUS', website: 'https://www.invesco.com/qqq-etf' },
  SQQQ: { exchange: 'NASDAQ: SQQQ', x: 'https://x.com/ProShares', website: 'https://www.proshares.com/our-etfs/leveraged-and-inverse/sqqq' },
  TQQQ: { exchange: 'NASDAQ: TQQQ', x: 'https://x.com/ProShares', website: 'https://www.proshares.com/our-etfs/leveraged-and-inverse/tqqq' },
  GLD: { exchange: 'NYSE: GLD', x: 'https://x.com/StateStreet', website: 'https://www.ssga.com/us/en/intermediary/etfs/spdr-gold-shares-gld' },
  SLV: { exchange: 'NYSE: SLV', x: 'https://x.com/iShares', website: 'https://www.ishares.com/us/products/239855/ishares-silver-trust-fund' },
  ANT: { exchange: 'PRE-IPO: ANTHROPIC', x: 'https://x.com/AnthropicAI', website: 'https://www.anthropic.com' },
  SPCX: { exchange: 'PRE-IPO: SPACEX', x: 'https://x.com/SpaceX', website: 'https://www.spacex.com' },
  OPAI: { exchange: 'PRE-IPO: OPENAI', x: 'https://x.com/OpenAI', website: 'https://openai.com' },
  CRCL: { exchange: 'NYSE: CRCL', x: 'https://x.com/circle', website: 'https://www.circle.com' },
};

const CRYPTO_META: Record<string, { x: string; website: string }> = {
  SOL: { x: 'https://x.com/solana', website: 'https://solana.com' },
  JUP: { x: 'https://x.com/JupiterExchange', website: 'https://jup.ag' },
  DRIFT: { x: 'https://x.com/DriftProtocol', website: 'https://www.drift.trade' },
  ORCA: { x: 'https://x.com/orca_so', website: 'https://www.orca.so' },
  RAY: { x: 'https://x.com/RaydiumProtocol', website: 'https://raydium.io' },
  MET: { x: 'https://x.com/MeteoraAG', website: 'https://meteora.ag' },
  PYTH: { x: 'https://x.com/PythNetwork', website: 'https://pyth.network' },
  JTO: { x: 'https://x.com/jito_sol', website: 'https://www.jito.network' },
  WIF: { x: 'https://x.com/dogwifcoin', website: 'https://dogwifcoin.org' },
  BONK: { x: 'https://x.com/bonk_inu', website: 'https://bonkcoin.com' },
  SNX: { x: 'https://x.com/synthetix_io', website: 'https://synthetix.io' },
  KMNO: { x: 'https://x.com/KaminoFinance', website: 'https://kamino.finance' },
  POPCAT: { x: 'https://x.com/POPCATSOLANA', website: 'https://popcatsolana.xyz' },
  RENDER: { x: 'https://x.com/rendernetwork', website: 'https://rendernetwork.com' },
  HNT: { x: 'https://x.com/helium', website: 'https://www.helium.com' },
  JLP: { x: 'https://x.com/JupiterExchange', website: 'https://jup.ag/perps' },
  BTC: { x: 'https://x.com/Bitcoin', website: 'https://bitcoin.org' },
  ETH: { x: 'https://x.com/ethereum', website: 'https://ethereum.org' },
  USDC: { x: 'https://x.com/circle', website: 'https://www.circle.com/usdc' },
  XRP: { x: 'https://x.com/Ripple', website: 'https://ripple.com/xrp' },
  RLUSD: { x: 'https://x.com/Ripple', website: 'https://ripple.com/solutions/stablecoin' },
};

function cleanEquityTicker(symbol: string): string {
  const up = symbol.trim().toUpperCase().replace(/^XYZ:/, '');
  if (up === 'SPCX' || up === 'SQQQ' || up === 'TQQQ' || up === 'ANT' || up === 'OPAI' || up === 'SPX') {
    return up;
  }
  const stripped = up.replace(/(X|ON)$/i, '');
  if (stripped === 'PYPLB') return 'PYPL';
  if (stripped === 'NVDAB') return 'NVDA';
  return stripped;
}

export function resolveAssetLinks(input: {
  symbol: string;
  mint?: string;
  category?: string;
  perpCoin?: string | null;
  websites?: string[];
  twitter?: string;
}): ResolvedAssetLinks {
  const rawSym = (input.symbol || '').trim().toUpperCase();
  const eqSym = cleanEquityTicker(rawSym);
  const isKnownStonk = Boolean(STONK_META[eqSym]);
  const isStonk =
    input.category === 'stonk' ||
    (isKnownStonk && rawSym !== 'SNX');

  if (isStonk) {
    const meta = STONK_META[eqSym];
    return {
      isStonk: true,
      cleanSymbol: eqSym,
      exchangeBadge: meta?.exchange ?? `EQUITY: ${eqSym}`,
      explorerUrl: `https://www.tradingview.com/symbols/${encodeURIComponent(eqSym)}/`,
      explorerLabel: `View ${eqSym} on TradingView`,
      xUrl:
        input.twitter ||
        meta?.x ||
        `https://x.com/search?q=${encodeURIComponent(`$${eqSym}`)}&src=typed_query`,
      xLabel: 'Official X (Twitter)',
      websiteUrl:
        input.websites?.[0] ||
        meta?.website ||
        `https://www.tradingview.com/symbols/${encodeURIComponent(eqSym)}/`,
      websiteLabel: 'Official Website',
    };
  }

  const cryptoSym = rawSym.replace(/-?PERP$/i, '').replace(/(USDT|USDC)$/i, '');
  const normCrypto = cryptoSym === 'SNXX' ? 'SNX' : cryptoSym;
  const meta = CRYPTO_META[normCrypto];
  const validMint = input.mint && !input.mint.startsWith('hl:') ? input.mint : undefined;

  const explorerUrl = validMint
    ? `https://solscan.io/token/${encodeURIComponent(validMint)}`
    : input.perpCoin
      ? `https://app.drift.trade/${encodeURIComponent(input.perpCoin)}-PERP`
      : `https://solscan.io/search?q=${encodeURIComponent(normCrypto)}`;

  const xFallback = `https://x.com/search?q=${encodeURIComponent(
    validMint ? `$${normCrypto} ${validMint}` : `$${normCrypto}`,
  )}&src=typed_query`;

  const websiteFallback = validMint
    ? `https://dexscreener.com/solana/${encodeURIComponent(validMint)}`
    : `https://www.coingecko.com/en/search?query=${encodeURIComponent(normCrypto)}`;

  return {
    isStonk: false,
    cleanSymbol: normCrypto,
    explorerUrl,
    explorerLabel: validMint ? 'View on Solscan / Token Info' : 'View Token Info',
    xUrl: input.twitter || meta?.x || xFallback,
    xLabel: 'Official X (Twitter)',
    websiteUrl: input.websites?.[0] || meta?.website || websiteFallback,
    websiteLabel: 'Official Website',
  };
}
