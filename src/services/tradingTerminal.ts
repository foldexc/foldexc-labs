/**
 * Trading terminal client.
 *
 * Talks to the gateway's `/api/terminal/*` routes for market data and
 * to Jupiter's lite quote API for swap quotes. Every call has a
 * deterministic fallback so the terminal is fully operable during an
 * offline demo.
 */

import { CONFIG, JUPITER_API_BASE } from './config';
import { USDC_MINT, assetBySymbol, type TerminalAsset } from '../data/terminalAssets';

export { USDC_MINT };

/** Base URL for the FOLDEXC gateway. */
const GATEWAY = import.meta.env.DEV ? '/api' : (import.meta.env.VITE_GATEWAY_URL ?? '/api');

/** Timeframes the chart offers. */
export const TERMINAL_TIMEFRAMES = ['15m', '1h', '4h', '1d'] as const;
export type TerminalTimeframe = (typeof TERMINAL_TIMEFRAMES)[number];

/** Label shown on each timeframe pill. */
export const TIMEFRAME_LABEL: Record<TerminalTimeframe, string> = {
  '15m': '15M',
  '1h': '1H',
  '4h': '4H',
  '1d': '1D',
};

/** One OHLCV candle. */
export interface Candle {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

/**
 * The audit verdict for one spot token.
 *
 * Jupiter publishes an organic-activity score (0–100) and the three
 * flags that matter for a pre-trade safety check: the mint authority
 * (can the supply still be inflated?), the freeze authority (can
 * holders be frozen?) and the top-holders share (is the supply
 * concentrated?).
 */
export interface TokenAudit {
  /** Jupiter's organic activity score, 0–100. */
  organicScore: number;
  /** `low` | `medium` | `high` | `unknown`. */
  organicScoreLabel: string;
  /** The mint authority is disabled, so the supply is fixed. */
  mintAuthorityDisabled: boolean;
  /** The freeze authority is disabled, so holders cannot be frozen. */
  freezeAuthorityDisabled: boolean;
  /** Share of supply held by the top holders, in percent. */
  topHoldersPercentage: number;
  /** Jupiter has verified the token. */
  isVerified: boolean;
  /** The token's risk tags — `stocks`, `rwa`, `verified`, … */
  tags: string[];
}

/** Live market stats for one pair. */
export interface TokenStats {
  symbol: string;
  mint: string;
  price: number;
  change1h: number;
  change24h: number;
  volume24h: number;
  marketCap: number;
  fdv: number;
  liquidity: number;
  logoUri?: string;
  name: string;
  /** Optional terminal discovery/routing metadata for dynamic pairs. */
  category?: 'crypto' | 'stonk' | 'prediction';
  underlying?: string;
  decimals?: number;
  venue?: 'xstock' | 'ondo' | 'native';
  binancePair?: string;
  perpCoin?: string;
  maxLeverage?: number;
  openInterest?: number;
  openInterestUsd?: number;
  fundingRate1h?: number;
  predictionMeta?: {
    question: string;
    yesPrice: number;
    noPrice: number;
    resolutionDate: string;
    oracleSource: string;
    category: string;
  };
  /** The audit flags behind the pre-trade safety score. */
  /** Official websites & X handle (enriched from CoinGecko /coins/{id}). */
  websites?: string[];
  twitter?: string;
  audit: TokenAudit;
  source: 'live' | 'fallback';
  updatedAt: number;
}

/** One row of the depth ladder. */
export interface BookLevel {
  price: number;
  size: number;
  total: number;
  depth: number;
  /** How many orders rest at this level (real venue books only). */
  orders?: number;
}

/** The full order-book snapshot. */
export interface OrderBook {
  asks: BookLevel[];
  bids: BookLevel[];
  mid: number;
  spread: number;
  spreadPct: number;
  /** `live` for a real venue book (Hyperliquid), `simulated` otherwise. */
  source: 'live' | 'simulated';
  updatedAt: number;
}

/** One row of the trade tape. */
export interface TapeFill {
  price: number;
  size: number;
  t: number;
  side: 'buy' | 'sell';
  trader: string;
}

/** The full tape snapshot. */
export interface Tape {
  fills: TapeFill[];
  updatedAt: number;
}

/** Everything the terminal needs for one pair. */
export interface TerminalMarket {
  stats: TokenStats;
  candles: Candle[];
  candleSource?: string;
  book: OrderBook;
  tape: Tape;
  timeframe: TerminalTimeframe;
  updatedAt: number;
}

/** Load live stats for every tradable pair. */
export async function fetchTerminalAssets(): Promise<TokenStats[]> {
  try {
    const res = await fetch(`${GATEWAY}/terminal/assets`);
    if (!res.ok) throw new Error(`gateway ${res.status}`);
    const data = (await res.json()) as { assets: TokenStats[] };
    return data.assets ?? [];
  } catch {
    return [];
  }
}

/**
 * Load the live stats for one pair.
 *
 * The whole-table route is the slow one — Jupiter rate-limits the
 * bursts behind it — so the active pair is fetched on its own. That
 * keeps the header strip live without waiting for the full table.
 */
export async function fetchTerminalStats(symbol: string): Promise<TokenStats | null> {
  try {
    const res = await fetch(`${GATEWAY}/terminal/market/${encodeURIComponent(symbol)}?tf=1h`);
    if (!res.ok) throw new Error(`gateway ${res.status}`);
    const data = (await res.json()) as TerminalMarket;
    return data.stats ?? null;
  } catch {
    return null;
  }
}

/** Load the full terminal payload for one pair. */
async function fetchCoinGeckoTerminalCandles(
  symbol: string,
  timeframe: TerminalTimeframe,
  opts?: { mint?: string; coingeckoId?: string; poolAddress?: string },
  signal?: AbortSignal,
): Promise<Candle[]> {
  try {
    const qs = new URLSearchParams({ tf: timeframe });
    if (opts?.poolAddress) qs.set('pair', opts.poolAddress);
    else if (opts?.mint && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(opts.mint)) qs.set('mint', opts.mint);
    else if (opts?.coingeckoId) qs.set('id', opts.coingeckoId);
    else qs.set('id', symbol.toLowerCase());

    const res = await fetch(`${GATEWAY}/coingecko/ohlcv?${qs.toString()}`, { signal });
    if (!res.ok) return [];
    const json = (await res.json()) as {
      series?: Array<{ t: number; o?: number; h?: number; l?: number; c?: number; v?: number; vol?: number }>;
    };
    if (!Array.isArray(json.series) || json.series.length === 0) return [];
    return json.series.map((p) => ({
      t: p.t,
      o: p.o ?? p.c ?? p.v ?? 0,
      h: p.h ?? p.c ?? p.v ?? 0,
      l: p.l ?? p.c ?? p.v ?? 0,
      c: p.c ?? p.v ?? 0,
      v: p.vol ?? 0,
    }));
  } catch {
    return [];
  }
}

export async function fetchTerminalMarket(
  symbol: string,
  timeframe: TerminalTimeframe = '1h',
  signal?: AbortSignal,
  opts?: { mint?: string; coingeckoId?: string; poolAddress?: string; fallbackPrice?: number },
): Promise<TerminalMarket | null> {
  try {
    const qs = new URLSearchParams({ tf: timeframe });
    if (opts?.mint && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(opts.mint)) {
      qs.set('mint', opts.mint);
    }
    const res = await fetch(
      `${GATEWAY}/terminal/market/${encodeURIComponent(symbol)}?${qs.toString()}`,
      { signal },
    );
    let data: TerminalMarket | null = null;
    if (res.ok) {
      data = (await res.json()) as TerminalMarket;
    }

    if (!data || !Array.isArray(data.candles) || data.candles.length === 0) {
      const cgCandles = await fetchCoinGeckoTerminalCandles(symbol, timeframe, opts, signal);
      if (cgCandles.length > 0) {
        const lastPx = cgCandles[cgCandles.length - 1]?.c || opts?.fallbackPrice || 0;
        if (data) {
          data = { ...data, candles: cgCandles, candleSource: 'CoinGecko Analyst Pro' };
        } else {
          data = {
            timeframe,
            updatedAt: Date.now(),
            candleSource: 'CoinGecko Analyst Pro',
            stats: {
              symbol,
              mint: opts?.mint ?? '',
              price: lastPx,
              change1h: 0,
              change24h: 0,
              volume24h: 0,
              marketCap: 0,
              fdv: 0,
              liquidity: 0,
              name: symbol,
              audit: {
                organicScore: 0,
                organicScoreLabel: 'unknown',
                mintAuthorityDisabled: false,
                freezeAuthorityDisabled: false,
                topHoldersPercentage: 0,
                isVerified: false,
                tags: [],
              },
              source: 'live',
              updatedAt: Date.now(),
            },
            candles: cgCandles,
            book: { asks: [], bids: [], mid: lastPx, spread: 0, spreadPct: 0, source: 'simulated', updatedAt: Date.now() },
            tape: { fills: [], updatedAt: Date.now() },
          };
        }
      }
    }

    if (!data) throw new Error(`gateway ${res.status}`);
    return {
      ...data,
      timeframe,
      updatedAt: Date.now(),
    };
  } catch {
    return null;
  }
}

/* ────────────────────────────────────────────────────────────────────
   Perps — Hyperliquid
   ──────────────────────────────────────────────────────────────────── */

/**
 * Which execution venue the ticket is on.
 *
 * `spot` routes through Jupiter; `perps` routes through Hyperliquid's
 * public info API.
 */
export type ExecutionMode = 'spot' | 'perps';

/** The live market context of one perp. */
export interface PerpContext {
  coin: string;
  markPx: number;
  midPx: number;
  oraclePx: number;
  prevDayPx: number;
  /** 24h change, in percent. */
  change24h: number;
  dayNtlVlm: number;
  openInterest: number;
  /** Hourly funding rate, as a fraction. */
  funding: number;
  maxLeverage: number;
  szDecimals: number;
  updatedAt: number;
}

/** The raw L2 book shape Hyperliquid publishes. */
interface RawBook {
  coin: string;
  time: number;
  levels: [{ px: string; sz: string; n: number }[], { px: string; sz: string; n: number }[]];
}

/** The raw fill shape Hyperliquid publishes. */
interface RawTrade {
  side: 'B' | 'A';
  px: string;
  sz: string;
  time: number;
  tid: number;
}

/** Everything the terminal needs for one pair in perps mode. */
export interface PerpMarket {
  symbol: string;
  /** The Hyperliquid coin name — `SOL`, `xyz:NVDA`. */
  coin: string;
  context: PerpContext | null;
  book: OrderBook | null;
  tape: Tape | null;
  candles: Candle[];
  /** The pair's spot stats, for the spot-price comparison. */
  stats: TokenStats | null;
  timeframe: TerminalTimeframe;
  updatedAt: number;
}

/**
 * Normalise Hyperliquid's L2 book into the terminal's ladder shape.
 *
 * Hyperliquid returns bids ascending and asks ascending, so the asks
 * are reversed — in the ladder the best (lowest) ask sits closest to
 * the spread.
 */
function normaliseBook(raw: RawBook): OrderBook {
  const parse = (rows: { px: string; sz: string; n: number }[]) =>
    rows.map((r) => ({ price: Number(r.px), size: Number(r.sz), orders: Number(r.n) || 1 }));

  const rawBids = parse(raw.levels?.[0] ?? []);
  const rawAsks = parse(raw.levels?.[1] ?? []).reverse();

  let total = 0;
  const bids: BookLevel[] = rawBids.map((r) => {
    total += r.size;
    return { ...r, total, depth: 0 };
  });
  total = 0;
  const asks: BookLevel[] = rawAsks.map((r) => {
    total += r.size;
    return { ...r, total, depth: 0 };
  });

  const maxSize = Math.max(...bids.map((b) => b.size), ...asks.map((a) => a.size), 1);
  for (const b of bids) b.depth = b.size / maxSize;
  for (const a of asks) a.depth = a.size / maxSize;

  const bestBid = rawBids[0]?.price ?? 0;
  const bestAsk = rawAsks[rawAsks.length - 1]?.price ?? 0;
  const mid = bestBid > 0 && bestAsk > 0 ? (bestBid + bestAsk) / 2 : bestBid || bestAsk;
  const spread = bestAsk > 0 && bestBid > 0 ? bestAsk - bestBid : 0;

  return {
    bids,
    asks,
    mid,
    spread,
    spreadPct: mid > 0 ? (spread / mid) * 100 : 0,
    source: 'live',
    updatedAt: raw.time ?? Date.now(),
  };
}

/**
 * Load the perps payload for one pair.
 *
 * The split follows the data's half-life:
 *
 *  - The market context (mark price, funding, open interest) and the
 *    candles barely move, so they come from the gateway's cached
 *    `/api/terminal/perp/:symbol` route.
 *  - The L2 book and the fill tape change every second, so they go
 *    straight through the `/api/hl/info` proxy.
 */
export async function fetchPerpMarket(
  symbol: string,
  timeframe: TerminalTimeframe = '1h',
  perpCoinOverride?: string,
  signal?: AbortSignal,
): Promise<PerpMarket | null> {
  const asset = assetBySymbol(symbol);
  const perpCoin = perpCoinOverride ?? asset?.perpCoin;
  if (!perpCoin) return null;

  try {
    const [payload, book, tape] = await Promise.all([
      fetchPerpPayload(symbol, timeframe, signal),
      hlInfo<RawBook>({ type: 'l2Book', coin: perpCoin }).then((raw) => {
        if (!raw) return null;
        const norm = normaliseBook(raw);
        return norm.bids.length >= 3 && norm.asks.length >= 3 ? norm : null;
      }),
      hlInfo<RawTrade[]>({ type: 'recentTrades', coin: perpCoin }).then((raw) => {
        if (!raw) return null;
        const norm = normaliseTape(raw);
        return norm.fills.length > 0 ? norm : null;
      }),
    ]);

    const payloadBook = payload?.book ? normaliseBook(payload.book) : null;
    const validPayloadBook =
      payloadBook && payloadBook.bids.length >= 3 && payloadBook.asks.length >= 3
        ? payloadBook
        : null;
    const payloadTape = payload?.tape ? normaliseTape(payload.tape) : null;
    const validPayloadTape =
      payloadTape && payloadTape.fills.length > 0 ? payloadTape : null;

    return {
      symbol: asset?.symbol ?? symbol.toUpperCase(),
      coin: perpCoin,
      context: payload?.context ?? null,
      book: book ?? validPayloadBook,
      tape: tape ?? validPayloadTape,
      candles: payload?.candles ?? [],
      stats: payload?.stats ?? null,
      timeframe,
      updatedAt: Date.now(),
    };
  } catch {
    return null;
  }
}

/**
 * Normalise Hyperliquid's fill tape.
 *
 * `side` is the *taker* side: `B` means the aggressor bought, `A`
 * means the aggressor sold.
 */
function normaliseTape(raw: RawTrade[]): Tape {
  return {
    fills: raw.map((t) => ({
      price: Number(t.px),
      size: Number(t.sz),
      t: t.time,
      side: t.side === 'B' ? ('buy' as const) : ('sell' as const),
      trader: 'Hyperliquid',
    })),
    updatedAt: Date.now(),
  };
}

/** The cached perp payload the gateway serves. */
interface PerpPayload {
  context: PerpContext | null;
  book: RawBook | null;
  tape: RawTrade[] | null;
  candles: Candle[];
  stats: TokenStats | null;
}

/** Load the cached perp payload for one pair. */
async function fetchPerpPayload(
  symbol: string,
  timeframe: TerminalTimeframe,
  signal?: AbortSignal,
): Promise<PerpPayload | null> {
  try {
    const res = await fetch(
      `${GATEWAY}/terminal/perp/${encodeURIComponent(symbol)}?tf=${timeframe}`,
      { signal },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as PerpPayload;
    return {
      context: data.context ?? null,
      book: data.book ?? null,
      tape: data.tape ?? null,
      candles: Array.isArray(data.candles) ? data.candles : [],
      stats: data.stats ?? null,
    };
  } catch {
    return null;
  }
}

/**
 * Call Hyperliquid's public info endpoint through the gateway.
 *
 * The browser talks to `/api/hl/info`, which forwards the body to
 * `api.hyperliquid.xyz/info`. A failure returns `null` rather than
 * throwing, so a dropped upstream never breaks the terminal.
 */
export async function hlInfo<T>(body: Record<string, unknown>): Promise<T | null> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 9_000);
    const res = await fetch(`${GATEWAY}/hl/info`, {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

/* ────────────────────────────────────────────────────────────────────
   Swap quotes
   ──────────────────────────────────────────────────────────────────── */

/** A Jupiter swap quote, normalised for the order ticket. */
export interface TerminalQuote {
  inputMint: string;
  outputMint: string;
  inAmount: string;
  outAmount: string;
  /** Output units (already divided by the token decimals). */
  outUnits: number;
  /** Input units. */
  inUnits: number;
  priceImpactPct: number;
  slippageBps: number;
  /** Venue names along the route, e.g. `Raydium → Meteora`. */
  route: string[];
  estimatedUsd: number;
  /** Jupiter's platform fee on this quote, in USDC. */
  platformFee: number;
  /** `live` when Jupiter answered, `simulated` when it did not. */
  source: 'live' | 'simulated';
}

/** Convert a human amount into the token's raw base units. */
export function toRaw(amount: number, decimals: number): bigint {
  return BigInt(Math.round(amount * 10 ** decimals));
}

/** Convert raw base units back into a human amount. */
export function fromRaw(raw: string | bigint, decimals: number): number {
  return Number(raw) / 10 ** decimals;
}

/**
 * Fetch a swap quote from Jupiter's lite quote API.
 *
 * Jupiter is mint-addressed, so the asset registry has to supply the
 * mints. When the network is unavailable the quote is derived locally
 * from the asset's fallback price, with the same shape the UI expects.
 */
export async function fetchTerminalQuote(
  input: TerminalAsset,
  output: TerminalAsset,
  amount: number,
  slippageBps = 50,
): Promise<TerminalQuote | null> {
  if (!(amount > 0)) return null;
  const inRaw = toRaw(amount, input.decimals);

  try {
    const url = `${JUPITER_API_BASE}/swap/v1/quote?inputMint=${input.mint}&outputMint=${output.mint}&amount=${inRaw.toString()}&slippageBps=${slippageBps}`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 7_000);
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { accept: 'application/json' },
    });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`Jupiter ${res.status}`);
    const data = await res.json();

    const outUnits = fromRaw(String(data.outAmount), output.decimals);
    const inUnits = fromRaw(String(data.inAmount), input.decimals);

    /**
     * Jupiter's route shape.
     *
     * `routePlan` is an array of route plans, and each plan's `swapInfo`
     * is a single swap object — not an array. Older payloads used an
     * array there, so both shapes are accepted.
     */
    const plans = Array.isArray(data.routePlan) ? data.routePlan : [];
    const firstPlan = plans[0] ?? null;
    const swapInfo = firstPlan?.swapInfo;
    const swaps = Array.isArray(swapInfo) ? swapInfo : swapInfo ? [swapInfo] : [];
    const route = swaps
      .map((s: { label?: string }) => s.label)
      .filter(Boolean) as string[];

    const feeAmount = data.platformFee?.amount;

    return {
      inputMint: input.mint,
      outputMint: output.mint,
      inAmount: String(data.inAmount),
      outAmount: String(data.outAmount),
      outUnits,
      inUnits,
      priceImpactPct: Number(data.priceImpactPct ?? 0) * 100,
      slippageBps,
      route: route.length ? route : ['Jupiter'],
      estimatedUsd: Number(data.swapUsdValue ?? 0) || outUnits * output.fallbackPrice,
      platformFee: feeAmount ? fromRaw(feeAmount, input.decimals) : amount * 0.0002,
      source: 'live',
    };
  } catch {
    return simulateQuote(input, output, amount, slippageBps);
  }
}

/** Derive a quote locally when Jupiter cannot be reached. */
function simulateQuote(
  input: TerminalAsset,
  output: TerminalAsset,
  amount: number,
  slippageBps: number,
): TerminalQuote {
  const impact = 0.0006;
  const outUnits = (amount * input.fallbackPrice * (1 - impact)) / output.fallbackPrice;
  return {
    inputMint: input.mint,
    outputMint: output.mint,
    inAmount: toRaw(amount, input.decimals).toString(),
    outAmount: toRaw(outUnits, output.decimals).toString(),
    outUnits,
    inUnits: amount,
    priceImpactPct: impact * 100,
    slippageBps,
    route: ['Raydium', 'Meteora'],
    estimatedUsd: outUnits * output.fallbackPrice,
    platformFee: amount * 0.0002,
    source: 'simulated',
  };
}

/* ────────────────────────────────────────────────────────────────────
   Formatting helpers
   ──────────────────────────────────────────────────────────────────── */

/** Price with enough precision for both `$71.05` and `$0.0000312`. */
export function formatPrice(value: number): string {
  if (!Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs === 0) return '0.00';
  if (abs >= 1_000) {
    return value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  if (abs >= 1) {
    return value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  }
  if (abs >= 0.01) {
    return value.toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 6 });
  }
  return value.toLocaleString('en-US', { minimumFractionDigits: 6, maximumFractionDigits: 8 });
}

/** Compact money for market caps and volumes. */
export function formatCompactUsd(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '—';
  if (value >= 1e12) return `$${(value / 1e12).toFixed(2)}T`;
  if (value >= 1e9) return `$${(value / 1e9).toFixed(2)}B`;
  if (value >= 1e6) return `$${(value / 1e6).toFixed(2)}M`;
  if (value >= 1e3) return `$${(value / 1e3).toFixed(1)}K`;
  return `$${value.toFixed(2)}`;
}

/** Signed percentage, e.g. `+5.03%`. */
export function formatPct(value: number): string {
  if (!Number.isFinite(value)) return '—';
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(2)}%`;
}

/** A size with thousands separators, trimmed to a sane precision. */
export function formatSize(value: number): string {
  if (!Number.isFinite(value)) return '—';
  if (value >= 1000) return Math.round(value).toLocaleString('en-US');
  if (value >= 1) return value.toFixed(2);
  return value.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
}

/** `7xKq…mP2` — the short mint label used in the copy pill. */
export function shortMint(mint: string, size = 4): string {
  if (!mint) return '';
  if (mint.length <= size * 2 + 3) return mint;
  return `${mint.slice(0, size)}…${mint.slice(-size)}`;
}

/** The Solscan link for a Solana transaction signature. */
export function explorerTx(signature: string): string {
  const cluster = CONFIG.network === 'mainnet-beta' ? '' : `?cluster=${CONFIG.network}`;
  return `https://solscan.io/tx/${signature}${cluster}`;
}
