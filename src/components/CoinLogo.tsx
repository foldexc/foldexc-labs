import { useEffect, useState } from 'react';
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
  USDC: 'https://assets.coingecko.com/coins/images/6319/small/USD_Coin_icon.png',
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
  SNX: 'https://assets.coingecko.com/coins/images/3406/small/SNX.png',
  RLUSD: 'https://assets.coingecko.com/coins/images/52157/small/RLUSD.png',
  ORCA: 'https://assets.coingecko.com/coins/images/17547/small/Orca_Logo.png',
  DRIFT: 'https://www.google.com/s2/favicons?domain=drift.trade&sz=128',
  JTO: 'https://assets.coingecko.com/coins/images/33228/small/jto.png',
  HNT: 'https://assets.coingecko.com/coins/images/4284/small/Helium_HNT.png',
  KMNO: 'https://static.datapi.jup.ag/token-icons/43e704d18752ae331e0d07834a12a706db060d19401f2569473b4175e5ae4b61.webp',
  JLP: 'https://static.datapi.jup.ag/token-icons/440e487b2a189574be366562c5ec3a60fdcbaf1fb00dd26b26cddaa641a0a74a.webp',
  PUMP: 'https://static.datapi.jup.ag/token-icons/e426066c7221bda4e28418128a96a2bf9075656abcc82c2955326acda605feec.webp',
  MEW: 'https://assets.coingecko.com/coins/images/36440/small/MEW.png',
  BOME: 'https://assets.coingecko.com/coins/images/36071/small/bome.png',
  PENGU: 'https://assets.coingecko.com/coins/images/52622/small/PUDGY_PENGUINS_PENGU_PFP.png',
  MSOL: 'https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So/logo.png',
  JITOSOL: 'https://storage.googleapis.com/token-metadata/JitoSOL-256.png',
  BSOL: 'https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1/logo.png',
};

const LOGO_CACHE_STORAGE_KEY = 'foldexc:logo-cache:v1';
const memoryLogoCache = new Map<string, string | null>();
const logoInFlight = new Map<string, Promise<string | null>>();

function readSessionLogoCache(key: string): string | null | undefined {
  if (memoryLogoCache.has(key)) return memoryLogoCache.get(key);
  try {
    const raw = sessionStorage.getItem(LOGO_CACHE_STORAGE_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as Record<string, string | null>;
    if (Object.prototype.hasOwnProperty.call(parsed, key)) {
      memoryLogoCache.set(key, parsed[key]);
      return parsed[key];
    }
  } catch {
    // ignore storage errors
  }
  return undefined;
}

function writeSessionLogoCache(key: string, value: string | null): void {
  memoryLogoCache.set(key, value);
  try {
    const raw = sessionStorage.getItem(LOGO_CACHE_STORAGE_KEY);
    const parsed: Record<string, string | null> = raw ? JSON.parse(raw) : {};
    const keys = Object.keys(parsed);
    if (keys.length > 300) {
      for (const k of keys.slice(0, 100)) delete parsed[k];
    }
    parsed[key] = value;
    sessionStorage.setItem(LOGO_CACHE_STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    // ignore storage errors
  }
}

async function fetchResolvedLogoClient(mint?: string, symbol?: string): Promise<string | null> {
  const key = (mint || symbol || '').trim();
  if (!key) return null;
  const cached = readSessionLogoCache(key);
  if (cached !== undefined) return cached;

  const existing = logoInFlight.get(key);
  if (existing) return existing;

  const req = (async () => {
    try {
      const qs = new URLSearchParams();
      if (mint) qs.set('mint', mint);
      if (symbol) qs.set('symbol', symbol);
      const res = await fetch(`/api/token-logo?${qs.toString()}`);
      if (!res.ok) {
        writeSessionLogoCache(key, null);
        return null;
      }
      const data = (await res.json()) as { logoUrl?: string | null };
      const url = typeof data?.logoUrl === 'string' && data.logoUrl.trim() ? data.logoUrl.trim() : null;
      writeSessionLogoCache(key, url);
      return url;
    } catch {
      return null;
    }
  })();

  logoInFlight.set(key, req);
  try {
    return await req;
  } finally {
    logoInFlight.delete(key);
  }
}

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

/** Strip derivative suffixes & multiplier prefixes (`SNXXUSDT` -> `SNX`, `1000PEPE` -> `PEPE`). */
function normalizeCryptoSymbol(sym: string): string {
  let upper = sym
    .trim()
    .toUpperCase()
    .replace(/-?PERP$/i, '')
    .replace(/^(.+?)(USDT|USDC)$/i, '$1')
    .replace(/[^A-Z0-9]/g, '');
  if (upper === 'SNXX') return 'SNX';
  if (/^1000[A-Z]{2,}$/.test(upper)) return upper.slice(4);
  if (sym.startsWith('k') && sym.length >= 4 && sym[1] === sym[1].toUpperCase()) {
    return upper.slice(1);
  }
  return upper;
}

/** Strip `xyz:` / trailing `x` / `on` / `B` for tokenized equities (`NVDAx` -> `NVDA`, `PYPLB` -> `PYPL`). */
function normalizeEquityTicker(sym: string): string {
  const cleaned = sym
    .trim()
    .replace(/^xyz:/i, '')
    .replace(/(x|on)$/i, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (cleaned === 'PYPLB') return 'PYPL';
  return cleaned;
}

/**
 * Mapped Parqet US / ADR tickers for global equities whose Hyperliquid HIP-3
 * symbol differs from the US-listed ticker.
 */
const EQUITY_LOGO_OVERRIDES: Record<string, string> = {
  TENCENT: 'https://assets.parqet.com/logos/symbol/TCEHY?format=png',
  SMSN: 'https://assets.parqet.com/logos/symbol/SSNLF?format=png',
  SAMSUNG: 'https://assets.parqet.com/logos/symbol/SSNLF?format=png',
  XIAOMI: 'https://assets.parqet.com/logos/symbol/XIACY?format=png',
  BYD: 'https://assets.parqet.com/logos/symbol/BYDDY?format=png',
  LVMH: 'https://assets.parqet.com/logos/symbol/LVMUY?format=png',
  ASML: 'https://assets.parqet.com/logos/symbol/ASML?format=png',
  TSM: 'https://assets.parqet.com/logos/symbol/TSM?format=png',
  HYUNDAI: 'https://assets.parqet.com/logos/symbol/HYMTF?format=png',
  NINTENDO: 'https://assets.parqet.com/logos/symbol/NTDOY?format=png',
  TOYOTA: 'https://assets.parqet.com/logos/symbol/TM?format=png',
  SONY: 'https://assets.parqet.com/logos/symbol/SONY?format=png',
  ALIBABA: 'https://assets.parqet.com/logos/symbol/BABA?format=png',
  BABA: 'https://assets.parqet.com/logos/symbol/BABA?format=png',
  MUU: 'https://assets.parqet.com/logos/symbol/MU?format=png',
};

/**
 * Pre-IPO, private, synthetic compute, and non-US-listed tickers that do not
 * exist on Parqet. Skipping Parqet for these avoids 404 console spam.
 */
const NON_PARQET_TICKERS = new Set([
  'H100',
  'QNT',
  'MINIMAX',
  'BOT',
  'ZHIPU',
  'GIGADEV',
  'SKHY',
  'SKHX',
  'IBIDEN',
  'LYTE',
  'CXMT',
  'NCLD',
  'SHEIN',
  'YMTC',
  'CAMBRICON',
  'HO',
  'CATL',
  'INNOLIGHT',
  'AMEC',
  'JIO',
  'OURA',
  'RELIANCE',
  'SHAZ',
  'ANT',
  'UNITREE',
  'CRCL',
  'OPENAI',
  'SPACEX',
  'SPCX',
  'ANTHROPIC',
  'XAI',
  'ANDURIL',
  'STRIPE',
  'DATABRICKS',
  'PERPLEXITY',
]);

/**
 * Verified corporate domains (200 OK on Google Favicons) for Pre-IPO,
 * private, crypto-native, and global equities on Hyperliquid HIP-3.
 */
const STONK_DOMAIN_MAP: Record<string, string> = {
  OPENAI: 'openai.com',
  SPACEX: 'spacex.com',
  SPCX: 'spacex.com',
  ANTHROPIC: 'anthropic.com',
  XAI: 'x.ai',
  PERPLEXITY: 'perplexity.ai',
  ANDURIL: 'anduril.com',
  STRIPE: 'stripe.com',
  DATABRICKS: 'databricks.com',
  CRCL: 'circle.com',
  SMSN: 'samsung.com',
  SAMSUNG: 'samsung.com',
  TENCENT: 'tencent.com',
  XIAOMI: 'mi.com',
  BYD: 'byd.com',
  ALIBABA: 'alibaba.com',
  BABA: 'alibaba.com',
  SOFTBANK: 'softbank.jp',
  KIOXIA: 'kioxia.com',
  HYUNDAI: 'hyundai.com',
  SKHYNIX: 'skhynix.com',
  SKHY: 'skhynix.com',
  SKHX: 'skhynix.com',
  NINTENDO: 'nintendo.com',
  SONY: 'sony.com',
  TOYOTA: 'toyota.com',
  SHEIN: 'sheingroup.com',
  OURA: 'ouraring.com',
  UNITREE: 'unitree.com',
  CATL: 'catl.com',
  RELIANCE: 'ril.com',
  JIO: 'jio.com',
  ANT: 'alipay.com',
  MINIMAX: 'minimax.io',
  ZHIPU: 'zhipuai.cn',
  CAMBRICON: 'cambricon.com',
  INNOLIGHT: 'innolight.com',
  GIGADEV: 'gigadevice.com',
  YMTC: 'ymtc.com',
  HO: 'thalesgroup.com',
  SNXX: 'tdsynnex.com',
  GME: 'gamestop.com',
  QNT: 'quant.network',
  PURRDAT: 'hyperliquid.xyz',
  BIRD: 'birdeye.so',
  SHAZ: 'shazam.com',
  H100: 'nvidia.com',
  DRAM: 'micron.com',
  BOT: 'bostondynamics.com',
};

type StonkBadgeKind =
  | { group: 'metal'; label: string; bg: string; accent: string; fg: string }
  | { group: 'energy'; label: string; bg: string; accent: string; fg: string }
  | { group: 'index'; label: string; bg: string; accent: string; fg: string }
  | { group: 'fx'; label: string; bg: string; accent: string; fg: string };

const STONK_SVG_BADGES: Record<string, StonkBadgeKind> = {
  // Precious & Industrial Metals
  GOLD: { group: 'metal', label: 'Au', bg: '#78350f', accent: '#fbbf24', fg: '#fef3c7' },
  XAU: { group: 'metal', label: 'Au', bg: '#78350f', accent: '#fbbf24', fg: '#fef3c7' },
  SILVER: { group: 'metal', label: 'Ag', bg: '#334155', accent: '#cbd5e1', fg: '#f8fafc' },
  XAG: { group: 'metal', label: 'Ag', bg: '#334155', accent: '#cbd5e1', fg: '#f8fafc' },
  PLATINUM: { group: 'metal', label: 'Pt', bg: '#1e293b', accent: '#94a3b8', fg: '#f1f5f9' },
  PALLADIUM: { group: 'metal', label: 'Pd', bg: '#3f3f46', accent: '#d4d4d8', fg: '#fafafa' },
  COPPER: { group: 'metal', label: 'Cu', bg: '#7c2d12', accent: '#fb923c', fg: '#ffedd5' },
  ALUMINIUM: { group: 'metal', label: 'Al', bg: '#475569', accent: '#cbd5e1', fg: '#f8fafc' },
  ALUMINUM: { group: 'metal', label: 'Al', bg: '#475569', accent: '#cbd5e1', fg: '#f8fafc' },
  NICKEL: { group: 'metal', label: 'Ni', bg: '#365314', accent: '#a3e635', fg: '#ecfccb' },
  ZINC: { group: 'metal', label: 'Zn', bg: '#1e3a5f', accent: '#7dd3fc', fg: '#f0f9ff' },
  URANIUM: { group: 'metal', label: 'U', bg: '#14532d', accent: '#4ade80', fg: '#dcfce7' },

  // Energy & Agriculture
  BRENTOIL: { group: 'energy', label: 'OIL', bg: '#111827', accent: '#f59e0b', fg: '#fef3c7' },
  WTI: { group: 'energy', label: 'WTI', bg: '#111827', accent: '#f59e0b', fg: '#fef3c7' },
  USOIL: { group: 'energy', label: 'OIL', bg: '#111827', accent: '#f59e0b', fg: '#fef3c7' },
  OIL: { group: 'energy', label: 'OIL', bg: '#111827', accent: '#f59e0b', fg: '#fef3c7' },
  CL: { group: 'energy', label: 'CL', bg: '#111827', accent: '#f59e0b', fg: '#fef3c7' },
  NATGAS: { group: 'energy', label: 'GAS', bg: '#0c4a6e', accent: '#38bdf8', fg: '#e0f2fe' },
  TTF: { group: 'energy', label: 'TTF', bg: '#0c4a6e', accent: '#38bdf8', fg: '#e0f2fe' },
  WHEAT: { group: 'energy', label: 'WHT', bg: '#713f12', accent: '#facc15', fg: '#fef9c3' },
  CORN: { group: 'energy', label: 'CRN', bg: '#713f12', accent: '#fde047', fg: '#fef9c3' },

  // Indices & Volatility
  DXY: { group: 'index', label: 'DXY', bg: '#14532d', accent: '#4ade80', fg: '#dcfce7' },
  VIX: { group: 'index', label: 'VIX', bg: '#7f1d1d', accent: '#f87171', fg: '#fee2e2' },
  VOL: { group: 'index', label: 'VOL', bg: '#7f1d1d', accent: '#f87171', fg: '#fee2e2' },
  SP500: { group: 'index', label: 'SPX', bg: '#1e3a8a', accent: '#60a5fa', fg: '#dbeafe' },
  NDX: { group: 'index', label: 'NDX', bg: '#1e1b4b', accent: '#818cf8', fg: '#e0e7ff' },
  NDX100: { group: 'index', label: 'NDX', bg: '#1e1b4b', accent: '#818cf8', fg: '#e0e7ff' },
  XYZ100: { group: 'index', label: '100', bg: '#1e1b4b', accent: '#818cf8', fg: '#e0e7ff' },
  JP225: { group: 'index', label: '225', bg: '#881337', accent: '#fb7185', fg: '#ffe4e6' },
  KR200: { group: 'index', label: '200', bg: '#1e3a8a', accent: '#60a5fa', fg: '#dbeafe' },
  EWY: { group: 'index', label: 'KR', bg: '#1e3a8a', accent: '#60a5fa', fg: '#dbeafe' },
  EWJ: { group: 'index', label: 'JP', bg: '#881337', accent: '#fb7185', fg: '#ffe4e6' },
  NIFTY: { group: 'index', label: 'NFT', bg: '#7c2d12', accent: '#fb923c', fg: '#ffedd5' },
  IBOV: { group: 'index', label: 'IBV', bg: '#14532d', accent: '#4ade80', fg: '#dcfce7' },

  // FX Pairs & Currencies
  EURUSD: { group: 'fx', label: '€/$', bg: '#1e3a8a', accent: '#fbbf24', fg: '#eff6ff' },
  USDJPY: { group: 'fx', label: '$/¥', bg: '#881337', accent: '#fda4af', fg: '#fff1f2' },
  GBPUSD: { group: 'fx', label: '£/$', bg: '#312e81', accent: '#a5b4fc', fg: '#eef2ff' },
  AUDUSD: { group: 'fx', label: 'A$', bg: '#064e3b', accent: '#34d399', fg: '#ecfdf5' },
  USDCNH: { group: 'fx', label: '$/¥', bg: '#7f1d1d', accent: '#fca5a5', fg: '#fef2f2' },
  EUR: { group: 'fx', label: '€', bg: '#1e3a8a', accent: '#fbbf24', fg: '#eff6ff' },
  JPY: { group: 'fx', label: '¥', bg: '#881337', accent: '#fda4af', fg: '#fff1f2' },
  GBP: { group: 'fx', label: '£', bg: '#312e81', accent: '#a5b4fc', fg: '#eef2ff' },
  KRW: { group: 'fx', label: '₩', bg: '#1e3a8a', accent: '#60a5fa', fg: '#dbeafe' },
};

function StonkBadgeSvg({
  spec,
  size,
  className = '',
}: {
  spec: StonkBadgeKind;
  size: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className={`shrink-0 rounded-full ${className}`}
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="11.2" fill={spec.bg} stroke={spec.accent} strokeWidth="1.4" />
      {spec.group === 'metal' && (
        <polygon points="7,7 17,7 19,11 5,11" fill={spec.accent} opacity="0.28" />
      )}
      {spec.group === 'energy' && (
        <path
          d="M12 4.2 C14.5 7.4 16 9.5 16 11.4 A4 4 0 0 1 8 11.4 C8 9.5 9.5 7.4 12 4.2 Z"
          fill={spec.accent}
          opacity="0.26"
        />
      )}
      {spec.group === 'index' && (
        <polyline
          points="4.5,16 8.5,12.5 11.5,14.5 15.5,8.5 19.5,10"
          fill="none"
          stroke={spec.accent}
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0.42"
        />
      )}
      {spec.group === 'fx' && (
        <circle cx="12" cy="12" r="8.2" fill="none" stroke={spec.accent} strokeWidth="0.9" strokeDasharray="2 1.5" opacity="0.5" />
      )}
      <text
        x="12"
        y="14.5"
        textAnchor="middle"
        fill={spec.fg}
        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
        fontWeight="800"
        fontSize={spec.label.length >= 3 ? '6.6' : '8.4'}
        letterSpacing="-0.3"
      >
        {spec.label}
      </text>
    </svg>
  );
}

/**
 * Rewrite IPFS URLs (`ipfs://...`, `ipfs.io`, `cf-ipfs.com`, `*.ipfs.nftstorage.link`,
 * `/ipfs/<CID>`) to CORS-permissive gateways to prevent `ERR_BLOCKED_BY_RESPONSE.NotSameOrigin`.
 */
function normalizeIpfsUrls(rawUrl: string): string[] {
  const url = rawUrl.trim();
  if (!url) return [];

  let cidPath: string | null = null;
  if (url.startsWith('ipfs://')) {
    cidPath = url.slice('ipfs://'.length).replace(/^ipfs\//, '');
  } else {
    const subMatch = url.match(/^https?:\/\/([a-zA-Z0-9]+)\.ipfs\.(?:nftstorage\.link|w3s\.link|dweb\.link)(\/.*)?$/i);
    if (subMatch) {
      cidPath = `${subMatch[1]}${subMatch[2] ?? ''}`;
    } else {
      const pathMatch = url.match(/^(?:https?:\/\/[^/]+)?\/ipfs\/(.+)$/i);
      if (pathMatch && (/ipfs\.io|cf-ipfs\.com|cloudflare-ipfs\.com|nftstorage/i.test(url) || url.startsWith('/ipfs/'))) {
        cidPath = pathMatch[1];
      }
    }
  }

  if (cidPath) {
    return [
      `https://dweb.link/ipfs/${cidPath}`,
      `https://gateway.pinata.cloud/ipfs/${cidPath}`,
    ];
  }
  return [url];
}

const KNOWN_EQUITY_TICKERS = new Set([
  'TSM', 'NVDA', 'AAPL', 'MSFT', 'GOOGL', 'GOOG', 'AMZN', 'META', 'TSLA',
  'COIN', 'MSTR', 'HOOD', 'SPY', 'QQQ', 'CRCL', 'AMD', 'INTC', 'PLTR',
  'NFLX', 'ORCL', 'CRM', 'AVGO', 'ASML', 'BABA', 'SONY', 'TM', 'PYPL',
  'UBER', 'ARM', 'MU', 'COST', 'WMT', 'JPM', 'GS', 'V', 'MA', 'DIS',
  'KO', 'MCD', 'NKE', 'SMCI', 'GME', 'AMC', 'RDDT', 'SNOW', 'SHOP',
  'ROKU', 'BA', 'LMT', 'XOM', 'CVX', 'LLY', 'UNH', 'PFE', 'GLD', 'SLV',
  'IWM', 'DIA', 'TQQQ', 'SQQQ',
]);

function buildStonkCandidates(cleanEquity: string): string[] {
  if (!cleanEquity) return [];
  const out: string[] = [];
  const override = EQUITY_LOGO_OVERRIDES[cleanEquity];
  if (override) out.push(override);

  if (!NON_PARQET_TICKERS.has(cleanEquity)) {
    const parqet = `https://assets.parqet.com/logos/symbol/${encodeURIComponent(cleanEquity)}?format=png`;
    if (!out.includes(parqet)) out.push(parqet);
    const fmp = `https://financialmodelingprep.com/image-stock/${encodeURIComponent(cleanEquity)}.png`;
    if (!out.includes(fmp)) out.push(fmp);
  }

  const domain = STONK_DOMAIN_MAP[cleanEquity];
  if (domain) {
    out.push(`https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`);
  }
  return out;
}

export function CoinLogo({
  hash,
  src: directSrc,
  symbol,
  mint,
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
  /** Optional Solana mint address for Jupiter/DexScreener/RPC fallback lookup. */
  mint?: string;
  /** Optional asset category (`stonk` triggers equity logo resolution). */
  category?: 'crypto' | 'stonk' | 'prediction';
  /** Rendered box size in pixels. */
  size?: number;
  className?: string;
}) {
  const [candidateIdx, setCandidateIdx] = useState(0);
  const [resolvedRemoteSrc, setResolvedRemoteSrc] = useState<string | null | undefined>(undefined);
  const rawSym = symbol ?? '';

  useEffect(() => {
    setCandidateIdx(0);
    setResolvedRemoteSrc(undefined);
  }, [directSrc, hash, rawSym, mint, category]);

  const upperRaw = rawSym.trim().toUpperCase();
  const isStonk =
    category === 'stonk' ||
    (!SYMBOL_LOGO_FALLBACK[upperRaw] &&
      (KNOWN_EQUITY_TICKERS.has(upperRaw) ||
        Boolean(EQUITY_LOGO_OVERRIDES[upperRaw]))) ||
    (/^[A-Z0-9]{1,8}x$/.test(rawSym) &&
      rawSym !== 'TRX' &&
      rawSym !== 'STX' &&
      rawSym !== 'IMX' &&
      rawSym !== 'GMX' &&
      rawSym !== 'SNX' &&
      rawSym !== 'DYDX' &&
      rawSym !== 'MEMEX');

  const cleanCrypto = normalizeCryptoSymbol(rawSym);
  const cleanEquity = normalizeEquityTicker(rawSym);

  // Built-in crisp SVG emblems for commodities, indices, and FX pairs
  const svgSpec = isStonk ? STONK_SVG_BADGES[cleanEquity] : undefined;
  if (svgSpec) {
    return <StonkBadgeSvg spec={svgSpec} size={size} className={className} />;
  }

  const candidates: string[] = [];
  if (directSrc) {
    for (const u of normalizeIpfsUrls(directSrc)) {
      if (!candidates.includes(u)) candidates.push(u);
    }
  }
  const hashUrl = hash ? coinIconUrl(hash) : undefined;
  if (hashUrl) candidates.push(hashUrl);
  if (isStonk) {
    for (const url of buildStonkCandidates(cleanEquity)) {
      if (!candidates.includes(url)) candidates.push(url);
    }
  } else {
    const cryptoFallback = SYMBOL_LOGO_FALLBACK[cleanCrypto];
    if (cryptoFallback && !candidates.includes(cryptoFallback)) {
      candidates.push(cryptoFallback);
    }
    if (cleanCrypto) {
      const lower = cleanCrypto.toLowerCase();
      const coincapUrl = `https://assets.coincap.io/assets/icons/${lower}@2x.png`;
      const spothqUrl = `https://cdn.jsdelivr.net/gh/spothq/cryptocurrency-icons@master/128/color/${lower}.png`;
      if (!candidates.includes(coincapUrl)) candidates.push(coincapUrl);
      if (!candidates.includes(spothqUrl)) candidates.push(spothqUrl);
    }
  }

  if (resolvedRemoteSrc) {
    for (const u of normalizeIpfsUrls(resolvedRemoteSrc)) {
      if (!candidates.includes(u)) candidates.push(u);
    }
  }

  const activeSrc = candidates[candidateIdx];

  useEffect(() => {
    if (isStonk || activeSrc || resolvedRemoteSrc !== undefined) return;
    const lookupKey = mint || cleanCrypto;
    if (!lookupKey) return;
    let cancelled = false;
    fetchResolvedLogoClient(mint, cleanCrypto).then((url) => {
      if (!cancelled) setResolvedRemoteSrc(url);
    });
    return () => {
      cancelled = true;
    };
  }, [isStonk, activeSrc, resolvedRemoteSrc, mint, cleanCrypto]);

  if (!activeSrc) {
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
      onLoad={(e) => {
        const img = e.currentTarget;
        if (img.naturalWidth <= 16 && img.naturalHeight <= 16) {
          setCandidateIdx((prev) => prev + 1);
        }
      }}
      onError={() => {
        setCandidateIdx((prev) => prev + 1);
      }}
    />
  );
}
