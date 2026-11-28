/**
 * Hyperliquid public market-data client.
 *
 * Hyperliquid exposes a keyless REST endpoint at
 * `POST https://api.hyperliquid.xyz/info`. It is called from the local
 * gateway (`/api/hl/info`) rather than straight from the browser, so
 * the request never hits a CORS wall and the upstream can be cached.
 *
 * Four request shapes matter to the terminal:
 *
 *  - `metaAndAssetCtxs` — the perp universe with each market's mark
 *    price, 24h volume, funding and open interest.
 *  - `l2Book` — the real L2 order book: bid and ask levels with their
 *    size and the number of orders at each level.
 *  - `recentTrades` — the live fill tape.
 *  - `candleSnapshot` — OHLCV candles for the chart.
 *
 * Hyperliquid lists crypto perps under their bare ticker (`SOL`) and
 * the HIP-3 equity markets under a prefixed name (`xyz:NVDA`), so the
 * client takes whatever coin name the asset registry hands it.
 */

/** The upstream endpoint. */
export const HL_INFO_URL = 'https://api.hyperliquid.xyz/info';

/** The timeframes the terminal chart offers. */
export type HlInterval = '15m' | '1h' | '4h' | '1d';

/** One OHLCV candle, normalised to the terminal's own candle shape. */
export interface HlCandle {
  /** Open time, epoch ms. */
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

/** One level of the L2 order book. */
export interface HlBookLevel {
  price: number;
  size: number;
  /** How many orders rest at this level. */
  orders: number;
  /** Cumulative size from the top of the book down to this level. */
  total: number;
  /** 0–1, this level's size relative to the largest level. */
  depth: number;
}

/** The full L2 book snapshot. */
export interface HlBook {
  bids: HlBookLevel[];
  asks: HlBookLevel[];
  mid: number;
  spread: number;
  spreadPct: number;
  updatedAt: number;
}

/** One fill on the tape. */
export interface HlTrade {
  price: number;
  size: number;
  /** Epoch ms. */
  t: number;
  side: 'buy' | 'sell';
  /** The trade id Hyperliquid assigns. */
  id: string;
}

/** The live tape snapshot. */
export interface HlTape {
  fills: HlTrade[];
  updatedAt: number;
}

/** The live market context of one perp. */
export interface HlAssetContext {
  coin: string;
  markPx: number;
  midPx: number;
  oraclePx: number;
  prevDayPx: number;
  /** 24h change, in percent. */
  change24h: number;
  dayNtlVlm: number;
  openInterest: number;
  funding: number;
  maxLeverage: number;
  /** Contract size decimals — the raw size unit. */
  szDecimals: number;
  updatedAt: number;
}

/* ────────────────────────────────────────────────────────────────────
   Transport
   ──────────────────────────────────────────────────────────────────── */

/**
 * Call the Hyperliquid info endpoint.
 *
 * The browser talks to the local gateway, which forwards to the real
 * upstream. `HL_INFO_URL` is the fallback for a static build where no
 * gateway is running.
 */
export async function hlInfo<T>(body: Record<string, unknown>): Promise<T | null> {
  const base =
    import.meta.env.DEV ? '/api/hl/info' : (import.meta.env.VITE_HL_INFO_URL ?? HL_INFO_URL);

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 9_000);
    const res = await fetch(base, {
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
   Order book
   ──────────────────────────────────────────────────────────────────── */

/** The raw shape Hyperliquid returns for `l2Book`. */
interface RawBook {
  coin: string;
  time: number;
  levels: [{ px: string; sz: string; n: number }[], { px: string; sz: string; n: number }[]];
}

/**
 * Fetch the real L2 order book.
 *
 * Hyperliquid returns bids first, ascending in price, and asks second,
 * also ascending — so the asks have to be reversed for the ladder,
 * where the best (lowest) ask sits closest to the spread.
 */
export async function fetchHlBook(coin: string): Promise<HlBook | null> {
  const raw = await hlInfo<RawBook>({ type: 'l2Book', coin });
  if (!raw || !Array.isArray(raw.levels) || raw.levels.length < 2) return null;

  const parse = (rows: { px: string; sz: string; n: number }[]) =>
    rows.map((r) => ({
      price: Number(r.px),
      size: Number(r.sz),
      orders: Number(r.n) || 1,
    }));

  const rawBids = parse(raw.levels[0]);
  const rawAsks = parse(raw.levels[1]).reverse();

  // Cumulative totals run from the top of each side down.
  let total = 0;
  const bids = rawBids.map((r) => {
    total += r.size;
    return { ...r, total, depth: 0 };
  });
  total = 0;
  const asks = rawAsks.map((r) => {
    total += r.size;
    return { ...r, total, depth: 0 };
  });

  const maxSize = Math.max(
    ...bids.map((b) => b.size),
    ...asks.map((a) => a.size),
    1,
  );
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
    updatedAt: raw.time ?? Date.now(),
  };
}

/* ────────────────────────────────────────────────────────────────────
   Trades
   ──────────────────────────────────────────────────────────────────── */

/** The raw shape Hyperliquid returns for `recentTrades`. */
interface RawTrade {
  coin: string;
  side: 'B' | 'A';
  px: string;
  sz: string;
  time: number;
  hash: string;
  tid: number;
}

/**
 * Fetch the live fill tape.
 *
 * `side` is the *taker* side: `B` means the aggressor bought, `A`
 * means the aggressor sold.
 */
export async function fetchHlTrades(coin: string): Promise<HlTape | null> {
  const raw = await hlInfo<RawTrade[]>({ type: 'recentTrades', coin });
  if (!raw || !Array.isArray(raw)) return null;

  const fills = raw.map((t) => ({
    price: Number(t.px),
    size: Number(t.sz),
    t: t.time,
    side: t.side === 'B' ? ('buy' as const) : ('sell' as const),
    id: String(t.tid),
  }));

  return { fills, updatedAt: Date.now() };
}

/* ────────────────────────────────────────────────────────────────────
   Candles
   ──────────────────────────────────────────────────────────────────── */

/** The raw shape Hyperliquid returns for `candleSnapshot`. */
interface RawCandle {
  t: number;
  T: number;
  s: string;
  i: string;
  o: string;
  c: string;
  h: string;
  l: string;
  v: string;
  n: number;
}

/** How many candles to request per timeframe. */
const CANDLE_COUNT: Record<HlInterval, number> = {
  '15m': 96,
  '1h': 168,
  '4h': 180,
  '1d': 120,
};

/** The millisecond span of each timeframe, for the request window. */
const INTERVAL_MS: Record<HlInterval, number> = {
  '15m': 15 * 60_000,
  '1h': 60 * 60_000,
  '4h': 4 * 60 * 60_000,
  '1d': 24 * 60 * 60_000,
};

/**
 * Fetch real OHLCV candles.
 *
 * Hyperliquid caps a single `candleSnapshot` request at 5000 candles,
 * so the window is sized to the timeframe's bar count.
 */
export async function fetchHlCandles(
  coin: string,
  interval: HlInterval,
): Promise<HlCandle[] | null> {
  const count = CANDLE_COUNT[interval];
  const endTime = Date.now();
  const startTime = endTime - INTERVAL_MS[interval] * count;

  const raw = await hlInfo<RawCandle[]>({
    type: 'candleSnapshot',
    req: { coin, interval, startTime, endTime },
  });
  if (!raw || !Array.isArray(raw)) return null;

  return raw
    .map((k) => ({
      t: Number(k.t),
      o: Number(k.o),
      h: Number(k.h),
      l: Number(k.l),
      c: Number(k.c),
      v: Number(k.v),
    }))
    .filter((k) => Number.isFinite(k.t) && Number.isFinite(k.c) && k.c > 0);
}

/* ────────────────────────────────────────────────────────────────────
   Market context
   ──────────────────────────────────────────────────────────────────── */

/** The raw shape Hyperliquid returns for `metaAndAssetCtxs`. */
interface RawMetaAndCtxs {
  universe: { name: string; szDecimals: number; maxLeverage: number }[];
  ctxs: {
    markPx?: string;
    midPx?: string;
    oraclePx?: string;
    prevDayPx?: string;
    dayNtlVlm?: string;
    openInterest?: string;
    funding?: string;
  }[];
}

/**
 * Fetch the live market context for one perp.
 *
 * The universe and the contexts come back as two parallel arrays, so
 * the coin's index in the universe is the index of its context.
 */
export async function fetchHlContext(
  coin: string,
  dex?: string,
): Promise<HlAssetContext | null> {
  const raw = await hlInfo<RawMetaAndCtxs>(
    dex ? { type: 'metaAndAssetCtxs', dex } : { type: 'metaAndAssetCtxs' },
  );
  if (!raw || !Array.isArray(raw.universe) || !Array.isArray(raw.ctxs)) return null;

  const idx = raw.universe.findIndex((u) => u.name === coin);
  if (idx < 0) return null;

  const u = raw.universe[idx];
  const c = raw.ctxs[idx] ?? {};
  const markPx = Number(c.markPx ?? 0);
  const midPx = Number(c.midPx ?? 0);
  const prevDayPx = Number(c.prevDayPx ?? 0);

  return {
    coin,
    markPx,
    midPx: midPx || markPx,
    oraclePx: Number(c.oraclePx ?? 0),
    prevDayPx,
    change24h: prevDayPx > 0 ? ((markPx - prevDayPx) / prevDayPx) * 100 : 0,
    dayNtlVlm: Number(c.dayNtlVlm ?? 0),
    openInterest: Number(c.openInterest ?? 0),
    funding: Number(c.funding ?? 0),
    maxLeverage: u.maxLeverage ?? 1,
    szDecimals: u.szDecimals ?? 2,
    updatedAt: Date.now(),
  };
}

/**
 * The leverage a position can be opened with.
 *
 * Hyperliquid's per-market maximum is the hard ceiling; the terminal
 * caps the slider at 20x because the desk does not size beyond that.
 */
export const TERMINAL_MAX_LEVERAGE = 20;
