import { useState } from 'react';
import { coinIconUrl } from '../services/eqnNews';

/**
 * Reliable CDN fallbacks for crypto tickers when an upstream icon hash
 * is absent or fails to load.
 */
const SYMBOL_LOGO_FALLBACK: Record<string, string> = {
  BTC: 'https://assets.coingecko.com/coins/images/1/small/bitcoin.png',
  ETH: 'https://assets.coingecko.com/coins/images/279/small/ethereum.png',
  SOL: 'https://assets.coingecko.com/coins/images/4128/small/solana.png',
  USDT: 'https://assets.coingecko.com/coins/images/325/small/Tether.png',
  USDC: 'https://assets.coingecko.com/coins/images/6319/small/usdc.png',
  BNB: 'https://assets.coingecko.com/coins/images/825/small/bnb-icon2_2x.png',
  XRP: 'https://assets.coingecko.com/coins/images/44/small/xrp-symbol-white-128.png',
  DOGE: 'https://assets.coingecko.com/coins/images/5/small/dogecoin.png',
  TRX: 'https://assets.coingecko.com/coins/images/1094/small/tron-logo.png',
  ADA: 'https://assets.coingecko.com/coins/images/975/small/cardano.png',
  AVAX: 'https://assets.coingecko.com/coins/images/12559/small/Avalanche_Circle_RedWhite_Trans.png',
  SUI: 'https://assets.coingecko.com/coins/images/26375/small/sui-ocean-square.png',
  TON: 'https://assets.coingecko.com/coins/images/17980/small/ton_symbol.png',
  LINK: 'https://assets.coingecko.com/coins/images/877/small/chainlink-new-logo.png',
  HYPE: 'https://assets.coingecko.com/coins/images/50882/small/hyperliquid.jpg',
  JUP: 'https://static.jup.ag/jup/icon.png',
  BONK: 'https://assets.coingecko.com/coins/images/28600/small/bonk.jpg',
  WIF: 'https://assets.coingecko.com/coins/images/33566/small/dogwifhat.jpg',
  POPCAT: 'https://assets.coingecko.com/coins/images/33760/small/image.jpg',
  PYTH: 'https://assets.coingecko.com/coins/images/31924/small/pyth.png',
  RAY: 'https://assets.coingecko.com/coins/images/13928/small/PSigc4ie_400x400.jpg',
  PEPE: 'https://assets.coingecko.com/coins/images/29850/small/pepe-token.jpeg',
  SHIB: 'https://assets.coingecko.com/coins/images/11939/small/shiba.png',
  FLOKI: 'https://assets.coingecko.com/coins/images/16746/small/PNG_image.png',
  LUNC: 'https://assets.coingecko.com/coins/images/8284/small/01_LunaClassic_color.png',
  ATOM: 'https://assets.coingecko.com/coins/images/1481/small/cosmos_hub.png',
  RUNE: 'https://assets.coingecko.com/coins/images/6595/small/Rune200x200.png',
  SEI: 'https://assets.coingecko.com/coins/images/28205/small/Sei_Logo_-_Transparent.png',
  HBAR: 'https://assets.coingecko.com/coins/images/3688/small/hbar.png',
  TIA: 'https://assets.coingecko.com/coins/images/31967/small/tia.jpg',
  LDO: 'https://assets.coingecko.com/coins/images/13573/small/Lido_DAO.png',
  ARB: 'https://assets.coingecko.com/coins/images/16547/small/photo_2023-03-29_21.47.00.jpeg',
  OP: 'https://assets.coingecko.com/coins/images/25244/small/Optimism.png',
  APT: 'https://assets.coingecko.com/coins/images/26455/small/aptos_round.png',
  AAVE: 'https://assets.coingecko.com/coins/images/12645/small/AAVE.png',
  ONDO: 'https://assets.coingecko.com/coins/images/26580/small/ONDO.png',
  NEAR: 'https://assets.coingecko.com/coins/images/10365/small/near.jpg',
  INJ: 'https://assets.coingecko.com/coins/images/12882/small/Secondary_Symbol.png',
  TAO: 'https://assets.coingecko.com/coins/images/28452/small/ARUsPeNQ_400x400.jpeg',
  RENDER: 'https://assets.coingecko.com/coins/images/11636/small/rndr.png',
  FET: 'https://assets.coingecko.com/coins/images/5681/small/Fetch.jpg',
  MNT: 'https://assets.coingecko.com/coins/images/30980/small/token-logo.png',
  GRASS: 'https://assets.coingecko.com/coins/images/40094/small/grass.jpg',
  GOAT: 'https://assets.coingecko.com/coins/images/50717/small/goat.jpg',
  MORPHO: 'https://assets.coingecko.com/coins/images/29837/small/Morpho-token-icon.png',
  TRUMP: 'https://assets.coingecko.com/coins/images/53746/small/trump.png',
  MELANIA: 'https://assets.coingecko.com/coins/images/53775/small/melania.jpg',
  FARTCOIN: 'https://assets.coingecko.com/coins/images/50891/small/fart.jpg',
};

const MONOGRAM_PALETTE = [
  '#15803d',
  '#1d4ed8',
  '#b45309',
  '#6d28d9',
  '#0e7490',
  '#b91c1c',
  '#374151',
];

function monogramBg(symbol?: string): string {
  if (!symbol) return MONOGRAM_PALETTE[0];
  let hash = 0;
  for (let i = 0; i < symbol.length; i++) hash = (hash * 31 + symbol.charCodeAt(i)) | 0;
  return MONOGRAM_PALETTE[Math.abs(hash) % MONOGRAM_PALETTE.length];
}

/** Strip Hyperliquid multiplier prefixes (`kBONK` -> `BONK`, `1000PEPE` -> `PEPE`). */
function normalizeCryptoSymbol(sym: string): string {
  const upper = sym.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (/^1000[A-Z]{2,}$/.test(upper)) return upper.slice(4);
  if (sym.startsWith('k') && sym.length >= 4 && sym[1] === sym[1].toUpperCase()) {
    return upper.slice(1);
  }
  return upper;
}

/** Strip `xyz:` / trailing `x` / `on` for tokenized equities (`ARMx` -> `ARM`). */
function normalizeEquityTicker(sym: string): string {
  return sym
    .trim()
    .replace(/^xyz:/i, '')
    .replace(/(x|on)$/i, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

export function CoinLogo({
  hash,
  src: directSrc,
  symbol,
  category,
  size = 16,
  className = '',
}: {
  /** eqn icon content hash, e.g. `50a1901684f223bf2659.png`. */
  hash?: string;
  /** Optional direct image URL (e.g. Jupiter logoUri or DexScreener logoUrl). */
  src?: string;
  /** Ticker symbol, used for CDN fallback and monogram initials. */
  symbol?: string;
  /** Optional asset category (`stonk` triggers equity logo resolution). */
  category?: 'crypto' | 'stonk';
  /** Rendered box size in pixels. */
  size?: number;
  className?: string;
}) {
  const [stage, setStage] = useState<'primary' | 'fallback' | 'monogram'>('primary');
  const rawSym = symbol ?? '';
  const isStonk =
    category === 'stonk' ||
    (/^[A-Z0-9]{1,6}x$/.test(rawSym) &&
      rawSym !== 'TRX' &&
      rawSym !== 'STX' &&
      rawSym !== 'IMX' &&
      rawSym !== 'GMX' &&
      rawSym !== 'SNX' &&
      rawSym !== 'DYDX' &&
      rawSym !== 'MEMEX');

  const cleanCrypto = normalizeCryptoSymbol(rawSym);
  const cleanEquity = normalizeEquityTicker(rawSym);

  const primarySrc = directSrc || (hash ? coinIconUrl(hash) : undefined);
  const fallbackSrc = isStonk ? undefined : SYMBOL_LOGO_FALLBACK[cleanCrypto];

  const activeSrc =
    stage === 'primary'
      ? primarySrc ?? fallbackSrc
      : stage === 'fallback'
        ? fallbackSrc
        : undefined;

  if (!activeSrc || stage === 'monogram') {
    const label = (isStonk ? cleanEquity : cleanCrypto || rawSym || '?').slice(0, 2);
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center rounded-full border border-[var(--ink-border)] font-mono font-bold uppercase leading-none text-white ${className}`}
        style={{
          width: size,
          height: size,
          backgroundColor: monogramBg(cleanCrypto || cleanEquity),
          fontSize: Math.max(8, Math.round(size * 0.4)),
        }}
        aria-hidden="true"
      >
        {label}
      </span>
    );
  }

  return (
    <img
      src={activeSrc}
      alt=""
      className={`shrink-0 rounded-full object-contain ${className}`}
      style={{ width: size, height: size }}
      loading="lazy"
      decoding="async"
      onError={() => {
        if (stage === 'primary' && fallbackSrc && activeSrc !== fallbackSrc) {
          setStage('fallback');
        } else {
          setStage('monogram');
        }
      }}
    />
  );
}
