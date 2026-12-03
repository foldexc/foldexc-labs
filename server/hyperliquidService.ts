/**
 * Hyperliquid gateway service.
 *
 * The browser cannot call `api.hyperliquid.xyz` directly — the API
 * sends no CORS headers — so the gateway proxies it. That proxy is
 * also the right place to cache: the terminal polls the book and the
 * tape every few seconds, and the upstream does not need to see all of
 * that traffic.
 *
 * The service is deliberately thin. It forwards the `info` request,
 * caches the expensive shapes (`metaAndAssetCtxs`, `candleSnapshot`)
 * briefly, and lets the cheap, highly perishable ones (`l2Book`,
 * `recentTrades`) through.
 */

import { assetBySymbol } from '../src/data/terminalAssets';

/** The upstream endpoint. */
const HL_INFO_URL = 'https://api.hyperliquid.xyz/info';

/** How long a market-context snapshot stays fresh. */
const CONTEXT_TTL_MS = 20_000;
/** How long a candle snapshot stays fresh. */
const CANDLE_TTL_MS = 60_000;

/** The cached market contexts, keyed by `dex:coin`. */
const contextCache = new Map<string, { at: number; data: unknown }>();
/** The cached candle snapshots, keyed by `coin:interval`. */
const candleCache = new Map<string, { at: number; data: unknown }>();

/** Pause helper, used to pace the upstream. */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Forward a request to Hyperliquid's info endpoint.
 *
 * A 429 is retried once after a short pause — the terminal fires
 * several requests at once when a pair changes.
 */
export async function hlInfo(body: Record<string, unknown>): Promise<unknown | null> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await fetch(HL_INFO_URL, {
        method: 'POST',
        signal: AbortSignal.timeout(6_000),
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          'user-agent': 'foldexc-gateway/1.0 (+https://foldexc.xyz)',
        },
        body: JSON.stringify(body),
      });
      if (res.status === 429) {
        await sleep(500 * (attempt + 1));
        continue;
      }
      if (!res.ok) return null;
      return await res.json();
    } catch {
      if (attempt === 1) return null;
      await sleep(400);
    }
  }
  return null;
}

/**
 * The Hyperliquid coin name for a terminal symbol.
 *
 * The registry knows the mapping — `SOL` is a bare ticker, `NVDA` is
 * the HIP-3 market `xyz:NVDA` — so the lookup stays in one place.
 */
export function perpCoinFor(symbol: string): string | null {
  const asset = assetBySymbol(symbol);
  return asset?.perpCoin ?? null;
}

/**
 * The Hyperliquid venue a coin trades on.
 *
 * Hyperliquid's main venue lists the crypto perps under their bare
 * ticker. The HIP-3 equity markets live on their own venues and carry
 * a prefix — `xyz:NVDA` on the `xyz` venue, `km:AAPL` on `km`, and so
 * on. The prefix of the coin name is the venue name, so it can be read
 * straight off the symbol.
 */
export function dexForCoin(coin: string): string | undefined {
  const idx = coin.indexOf(':');
  return idx > 0 ? coin.slice(0, idx) : undefined;
}

/**
 * The market context for one perp.
 *
 * The universe and the contexts come back as two parallel arrays, so
 * the coin's index in the universe is the index of its context.
 */
export async function loadPerpContext(
  coin: string,
  dex?: string,
): Promise<unknown | null> {
  const venue = dex ?? dexForCoin(coin);
  const key = `${venue ?? 'main'}:${coin}`;
  const cached = contextCache.get(key);
  if (cached && Date.now() - cached.at < CONTEXT_TTL_MS) return cached.data;

  const raw = await hlInfo(
    venue ? { type: 'metaAndAssetCtxs', dex: venue } : { type: 'metaAndAssetCtxs' },
  );
  if (!raw) return null;

  const [meta, ctxs] = raw as [
    { universe: { name: string; szDecimals: number; maxLeverage: number }[] },
    {
      markPx?: string;
      midPx?: string;
      oraclePx?: string;
      prevDayPx?: string;
      dayNtlVlm?: string;
      openInterest?: string;
      funding?: string;
    }[],
  ];

  const idx = meta?.universe?.findIndex((u) => u.name === coin) ?? -1;
  if (idx < 0) return null;

  const u = meta.universe[idx];
  const c = ctxs[idx] ?? {};
  const markPx = Number(c.markPx ?? 0);
  const prevDayPx = Number(c.prevDayPx ?? 0);

  const payload = {
    coin,
    markPx,
    midPx: Number(c.midPx ?? 0) || markPx,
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

  contextCache.set(key, { at: Date.now(), data: payload });
  return payload;
}

/**
 * The candle snapshot for one perp.
 *
 * Cached for a minute — a closed candle does not change, and the
 * terminal redraws the chart on every poll.
 *
 * The raw upstream shape carries both `t` (open time) and `T` (close
 * time), which are the same key modulo case. JSON parsers that fold
 * case would collapse them, so the candles are normalised into the
 * terminal's own `{t, o, h, l, c, v}` shape before they leave the
 * gateway.
 */
export async function loadPerpCandles(
  coin: string,
  interval: string,
  startTime: number,
  endTime: number,
): Promise<unknown | null> {
  const key = `${coin}:${interval}:${Math.floor(endTime / 60_000)}`;
  const cached = candleCache.get(key);
  if (cached && Date.now() - cached.at < CANDLE_TTL_MS) return cached.data;

  const raw = await hlInfo({
    type: 'candleSnapshot',
    req: { coin, interval, startTime, endTime },
  });
  if (!raw || !Array.isArray(raw)) return null;

  const candles = raw
    .map((k: RawCandle) => ({
      t: Number(k.t),
      o: Number(k.o),
      h: Number(k.h),
      l: Number(k.l),
      c: Number(k.c),
      v: Number(k.v),
    }))
    .filter((k: { t: number; c: number }) => Number.isFinite(k.t) && k.c > 0);

  candleCache.set(key, { at: Date.now(), data: candles });
  return candles;
}

/** The raw shape Hyperliquid returns for `candleSnapshot`. */
interface RawCandle {
  t: number;
  o: string;
  h: string;
  l: string;
  c: string;
  v: string;
}

/**
 * The list of equity perp markets on Hyperliquid.
 *
 * The HIP-3 `xyz` venue lists 140+ tokenized equities, and the
 * terminal's asset list draws its equity rows from here.
 */
export async function loadPerpDexs(): Promise<unknown | null> {
  return hlInfo({ type: 'perpDexs' });
}

export interface Hip3MetaEntry {
  coin: string;
  dex: string;
  maxLeverage: number;
  szDecimals: number;
}

const ALL_METAS_TTL_MS = 60_000;
let allMetasCache: { at: number; byKey: Map<string, Hip3MetaEntry> } | null = null;

/**
 * Authoritative HIP-3 lookup map from Hyperliquid `allPerpMetas`.
 * Maps both full prefixed names (`xyz:STX`, `vntl:OPENAI`) and bare
 * uppercase tickers (`STX` -> `xyz:STX`) to their exact Hyperliquid coin ID.
 */
export async function loadAllPerpMetasMap(): Promise<Map<string, Hip3MetaEntry>> {
  if (allMetasCache && Date.now() - allMetasCache.at < ALL_METAS_TTL_MS) {
    return allMetasCache.byKey;
  }

  const byKey = new Map<string, Hip3MetaEntry>();
  const raw = await hlInfo({ type: 'allPerpMetas' }).catch(() => null);
  if (Array.isArray(raw)) {
    for (const meta of raw as Array<{ universe?: Array<{ name?: string; szDecimals?: number; maxLeverage?: number }> }>) {
      for (const u of meta?.universe ?? []) {
        const name = String(u?.name ?? '').trim();
        if (!name || !name.includes(':')) continue;
        const [dex, bare] = name.split(':', 2);
        const entry: Hip3MetaEntry = {
          coin: name,
          dex,
          maxLeverage: Number(u.maxLeverage ?? 1),
          szDecimals: Number(u.szDecimals ?? 2),
        };
        byKey.set(name.toUpperCase(), entry);
        const bareKey = bare.toUpperCase();
        // Prefer `xyz` venue when multiple dexes list the same bare ticker
        if (!byKey.has(bareKey) || dex === 'xyz') {
          byKey.set(bareKey, entry);
        }
      }
    }
  }

  allMetasCache = { at: Date.now(), byKey };
  return byKey;
}

/**
 * Resolve the exact HIP-3 Hyperliquid coin name for a Stonk symbol (`STXx` -> `xyz:STX`).
 */
export async function resolveHip3Coin(symbolOrCoin: string): Promise<string | null> {
  const map = await loadAllPerpMetasMap();
  const clean = symbolOrCoin.trim();
  if (!clean) return null;
  const direct = map.get(clean.toUpperCase());
  if (direct) return direct.coin;
  const bare = clean.replace(/^[a-z0-9]+:/i, '').replace(/x$/i, '').toUpperCase();
  return map.get(bare)?.coin ?? null;
}
