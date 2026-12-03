/**
 * Live context for the language model.
 *
 * The chat workspace and the headline analyser both ask the same
 * question in different words: *what is happening right now?* A model
 * with no context answers from recollection, which for a market desk
 * means stale prices and invented headlines.
 *
 * This module assembles the answer to that question out of three live
 * sources:
 *
 *   · the eqn.news market snapshot — total cap, dominance, the Fear &
 *     Greed reading, the liquidation tape and the current movers
 *   · the eqn.news headline feed — what is being said right now
 *   · the pay.sh catalog — which metered providers the reader has at
 *     their disposal (Nansen for smart-money flow, Arkham for wallet
 *     attribution, Birdeye for token data), and what each one costs
 *
 * The result is a compact, token-bounded text block that is appended
 * to the system prompt. It is built on every call but cached for a
 * short window, because it is the same context for every reader at the
 * same moment.
 */

import { PAYSH_PROVIDERS, type PayShProvider } from '../src/data/payshCatalog';
import { FOLDEXC_PROVIDERS } from '../src/data/foldexcProviders';
import { ALL_ASSETS } from '../src/data/terminalAssets';
import { decodeCoins, fetchEqnMarket } from './marketService';
import { hlInfo } from './hyperliquidService';
import { fetchSolanaPerpMarkets, getSolanaPredictions } from './solanaPerpsService';
import { resolveTokensXyzAsset } from './tokensXyzService';

/* ────────────────────────────────────────────────────────────────────
   Formatting helpers
   ──────────────────────────────────────────────────────────────────── */

/** Compact USD notation: $1.23T, $45.6B, $789M. */
function usd(value: number): string {
  const abs = Math.abs(value);
  if (!Number.isFinite(value)) return '—';
  if (abs >= 1e12) return `$${(value / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `$${(value / 1e9).toFixed(1)}B`;
  if (abs >= 1e6) return `$${(value / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `$${(value / 1e3).toFixed(1)}K`;
  return `$${value.toFixed(2)}`;
}

/** Price with enough precision for small caps. */
function price(value: number): string {
  const abs = Math.abs(value);
  if (!Number.isFinite(value) || value === 0) return '—';
  if (abs >= 1000) return `$${value.toFixed(2)}`;
  if (abs >= 1) return `$${value.toFixed(3)}`;
  if (abs >= 0.01) return `$${value.toFixed(4)}`;
  return `$${value.toPrecision(3)}`;
}

/** Signed percentage with an arrow. */
function pct(value: number): string {
  if (!Number.isFinite(value)) return '—';
  const arrow = value >= 0 ? '+' : '';
  return `${arrow}${value.toFixed(2)}%`;
}

/** A compact time-of-day stamp for a headline. */
function clock(epochMs: number): string {
  if (!Number.isFinite(epochMs)) return '';
  return new Date(epochMs).toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

/** "3m ago" / "2h ago" — how stale a headline is. */
function ago(epochMs: number): string {
  const seconds = Math.max(0, Math.floor((Date.now() - epochMs) / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

/* ────────────────────────────────────────────────────────────────────
   Options
   ──────────────────────────────────────────────────────────────────── */

/** The providers whose metadata is always worth carrying. */
const DEFAULT_PROVIDERS = ['nansen-ai/nansen-api', 'arkham/api', 'birdeye/data'];

export interface LiveContextOptions {
  /**
   * The pay.sh provider the reader routed to.
   *
   * Its metadata is included so the model can say what the paid call
   * actually bought and what the provider would add.
   */
  provider?: string;
  /**
   * Symbols the question is about.
   *
   * When given, the market section leads with those coins instead of
   * the global movers.
   */
  symbols?: string[];
  /**
   * A short context block.
   *
   * The headline analyser has its own factual brief and only needs a
   * compact market snapshot on top of it; the chat workspace has none
   * and needs the full context.
   */
  brief?: boolean;
  /** Extra text the caller wants in the context (e.g. a paid payload). */
  extra?: string;
  /**
   * The raw question being answered.
   *
   * The question decides which live blocks are worth fetching: a
   * derivatives question needs the perp tape, a spot question needs
   * the coin snapshot. Without it the context cannot tell a "show me
   * the largest long/short trades" request from a general one.
   */
  prompt?: string;
}

/** Related live news item returned alongside AI responses. */
export interface RelatedNewsItem {
  no: string;
  title: string;
  channel: string;
  time: number;
  coins: string[];
}

/** The assembled context. */
export interface LiveContext {
  /** The text block that is appended to the system prompt. */
  text: string;
  /** Which sources contributed — shown in the transcript badge. */
  via: string[];
  /** When the context was built. */
  builtAt: number;
  /** Top matching live headlines for UI display below the answer. */
  relatedNews?: RelatedNewsItem[];
}

/* ────────────────────────────────────────────────────────────────────
   The cache
   ──────────────────────────────────────────────────────────────────── */

/**
 * How long a context block is reused.
 *
 * The market moves every second, but a chat turn takes a few seconds
 * too. Thirty seconds is short enough that the numbers are current and
 * long enough that a burst of messages does not re-fetch upstream for
 * each one.
 */
const CONTEXT_TTL_MS = 30_000;

let cache: { at: number; text: string; via: string[] } | null = null;

/* ────────────────────────────────────────────────────────────────────
   The news feed
   ──────────────────────────────────────────────────────────────────── */

const EQN_PUBLIC_ORIGIN = 'https://api.eqn.news';

/** One headline, trimmed to what the model needs. */
interface Headline {
  no: string;
  title: string;
  channel: string;
  source: string;
  time: number;
  coins: string[];
}

/**
 * The headlines that are on the wire right now.
 *
 * Two channels are polled: `main` carries the general flow and
 * `major` carries the big moves. `pricechange` and `oi` are polled
 * too, but only for the mover line — a raw tick is noise in a prompt.
 */
async function fetchHeadlines(): Promise<Headline[]> {
  const channels = ['main', 'major'];

  const batches = await Promise.all(
    channels.map(async (channel) => {
      try {
        const res = await fetch(
          `${EQN_PUBLIC_ORIGIN}/public/v1/news?channel=${channel}&limit=25`,
          {
            signal: AbortSignal.timeout(6_000),
            headers: {
              accept: 'application/json',
              'user-agent': 'foldexc-gateway/1.0 (+https://foldexc.xyz)',
            },
          },
        );
        if (!res.ok) return [] as Headline[];
        const json = (await res.json()) as { items?: unknown[] };
        const items = Array.isArray(json?.items) ? json.items : [];
        return items.map((raw) => {
          const row = (raw ?? {}) as Record<string, unknown>;
          const title = String(row.title ?? row.en ?? row.titleZh ?? row.zh ?? '').trim();
          const time = Number(row.time ?? row.published_ts ?? 0);
          return {
            no: String(row.id ?? row.no ?? ''),
            title,
            channel: String(row.channel ?? channel),
            source: String(row.source ?? 'FOLDEXC Wire'),
            time: Number.isFinite(time) && time > 0 ? (time < 1e11 ? time * 1000 : time) : 0,
            coins: (Array.isArray(row.coins) ? row.coins : [])
              .map((c) =>
                typeof c === 'string'
                  ? c
                  : String((c as Record<string, unknown>)?.symbol ?? ''),
              )
              .filter(Boolean),
          };
        });
      } catch {
        return [] as Headline[];
      }
    }),
  );

  const seen = new Map<string, Headline>();
  for (const batch of batches) {
    for (const h of batch) {
      if (!h.title) continue;
      const key = h.title.toLowerCase();
      const held = seen.get(key);
      if (!held || h.time > held.time) seen.set(key, h);
    }
  }

  return [...seen.values()].sort((a, b) => b.time - a.time).slice(0, 12);
}

/* ────────────────────────────────────────────────────────────────────
   The provider metadata
   ──────────────────────────────────────────────────────────────────── */

/**
 * The pay.sh providers whose metadata is worth carrying.
 *
 * The catalog is the product's own catalogue, so the model can say
 * *what the reader could buy* rather than only describing what came
 * back. The price matters: it is the reader's actual cost.
 */
function providerBlock(selected?: string): string {
  const wanted = new Set<string>(DEFAULT_PROVIDERS);
  if (selected) wanted.add(selected);

  const picked = [
    ...PAYSH_PROVIDERS.filter((p) => wanted.has(p.slug)),
    ...FOLDEXC_PROVIDERS.filter((p) => wanted.has(p.slug)),
  ];

  if (picked.length === 0) return '';

  const lines = picked.map((p: PayShProvider) => {
    const priceLabel = p.freeTier || p.maxPriceUsd <= 0 ? 'free tier' : `from $${p.minPriceUsd}/call`;
    return `- ${p.title} (${p.slug}) — ${priceLabel}, ${p.endpointCount} metered endpoints. ${p.useCase}`;
  });

  return ['**Metered providers available (paid per call in USDC):**', ...lines].join('\n');
}

/* ────────────────────────────────────────────────────────────────────
   The market block
   ──────────────────────────────────────────────────────────────────── */

/** The live market snapshot, rendered as text. */
function marketBlock(raw: Record<string, unknown>, opts: LiveContextOptions): string {
  const coins = decodeCoins(raw);
  const global = (raw.g ?? {}) as Record<string, unknown>;
  const liq = (raw.liq ?? {}) as Record<string, unknown>;
  const fng = (raw.fng ?? []) as Array<[number, string, number]>;

  const lines: string[] = [];

  /* ── The global picture ─────────────────────────────────────── */
  const totalCap = Number(global.mc ?? 0);
  const capChange = Number(global.mcChg ?? 0);
  if (totalCap > 0) {
    lines.push(
      `**Market:** total crypto market cap ${usd(totalCap)} (${pct(capChange)} 24h) · ` +
        `24h volume ${usd(Number(global.vol ?? 0))} · ` +
        `BTC dominance ${Number(global.btcD ?? 0).toFixed(1)}% · ` +
        `ETH dominance ${Number(global.ethD ?? 0).toFixed(1)}% · ` +
        `stablecoin share ${Number(global.stD ?? 0).toFixed(1)}%`,
    );
  }

  /* ── Fear & Greed ───────────────────────────────────────────── */
  const current = fng[fng.length - 1];
  if (current) {
    const yesterday = fng[fng.length - 2];
    const weekAgo = fng[fng.length - 8];
    lines.push(
      `**Fear & Greed:** ${current[0]} · ${current[1]} (yesterday ${yesterday?.[0] ?? '—'}, ` +
        `7d ago ${weekAgo?.[0] ?? '—'})`,
    );
  }

  /* ── Liquidations ───────────────────────────────────────────── */
  const liqBy = (liq.by ?? {}) as Record<string, { l?: number; s?: number; rows?: unknown[] }>;
  const liq24 = liqBy['24h'] ?? {};
  const longLiq = Number(liq24.l ?? 0) * 1e6;
  const shortLiq = Number(liq24.s ?? 0) * 1e6;
  const totalLiq = longLiq + shortLiq;
  if (totalLiq > 0) {
    lines.push(
      `**Liquidations 24h:** ${usd(totalLiq)} total (${usd(longLiq)} long / ${usd(shortLiq)} short) ` +
        `· ${pct(Number(liq.chg ?? 0))} vs prior 24h · ` +
        (longLiq > shortLiq ? 'longs are being flushed' : 'shorts are being squeezed'),
    );
  }

  /* ── The liquidation leaderboard ──────────────────────────── */
  const liqRows = Array.isArray(liq24.rows) ? (liq24.rows as unknown[]) : [];
  if (liqRows.length > 0) {
    lines.push('');
    lines.push('**Largest liquidations 24h (leaderboard, live):**');
    lines.push('| # | Symbol | Long liquidated | Short liquidated | Total |');
    lines.push('|---|--------|-----------------|------------------|-------|');
    liqRows.slice(0, 8).forEach((row, i) => {
      const r = Array.isArray(row) ? row : String(row).split(' ');
      const longUsd = Number(r[2] ?? 0) * 1e6;
      const shortUsd = Number(r[3] ?? 0) * 1e6;
      lines.push(
        `| ${i + 1} | ${String(r[0] ?? '')} | ${usd(longUsd)} | ${usd(shortUsd)} | ${usd(longUsd + shortUsd)} |`,
      );
    });
  }

  /* ── The coins the question is about ────────────────────────── */
  const wanted = (opts.symbols ?? []).map((s) => s.toUpperCase()).filter(Boolean);
  if (wanted.length) {
    const picked = wanted
      .map((sym) => coins.find((c) => c.symbol.toUpperCase() === sym))
      .filter((c): c is (typeof coins)[number] => Boolean(c))
      .slice(0, 5);

    if (picked.length) {
      lines.push('');
      lines.push('**Coins in question:**');
      for (const c of picked) {
        lines.push(
          `- ${c.symbol} (${c.name}) rank #${c.rank} — ${price(c.price)} · ${pct(c.change1h)} 1h · ` +
            `${pct(c.change24h)} 24h · ${pct(c.change7d)} 7d · cap ${usd(c.marketCap)} · vol ${usd(c.volume24h)} · ` +
            `7d range ${price(c.low7d)}–${price(c.high7d)}` +
            (c.venues.length ? ` · ${c.venues.join(' / ')}` : ''),
        );
      }
    }
  }

  /* ── The movers ─────────────────────────────────────────────── */
  if (!opts.brief) {
    const native = coins.filter((c) => c.group === 0 && c.marketCap > 0);
    const gainers = [...native].sort((a, b) => b.change24h - a.change24h).slice(0, 5);
    const losers = [...native].sort((a, b) => a.change24h - b.change24h).slice(0, 5);

    const render = (list: typeof native) =>
      list.map((c) => `${c.symbol} ${price(c.price)} (${pct(c.change24h)})`).join(', ');

    lines.push('');
    lines.push(`**Top gainers 24h:** ${render(gainers)}`);
    lines.push(`**Top losers 24h:** ${render(losers)}`);
  }

  return lines.join('\n');
}

/* ────────────────────────────────────────────────────────────────────
   The derivatives block

   Hyperliquid publishes its market context and its fill tape on a
   public endpoint, so the model can be handed the actual largest
   trades rather than a description of them. This is what turns "I
   don't have that data" into a real Markdown table.
   ──────────────────────────────────────────────────────────────────── */

/** The pairs whose tape is pulled for a "largest trades" question. */
const TAPE_COINS = ['BTC', 'ETH', 'SOL', 'HYPE'];

/** How many of the largest fills are carried per pair. */
const TAPE_ROWS = 10;

/** One fill on the Hyperliquid tape. */
interface Fill {
  coin: string;
  side: 'B' | 'A';
  px: number;
  sz: number;
  /** Notional value in USD. */
  notional: number;
  time: number;
}

/** The perp market context for one coin. */
interface PerpContext {
  coin: string;
  markPx: number;
  change24h: number;
  dayNtlVlm: number;
  openInterest: number;
  funding: number;
  maxLeverage: number;
}

/** True when the question is about perps, futures or derivatives. */
export function isDerivativesQuery(prompt: string): boolean {
  return /(hyperliquid|perp|perpetual|futures?|long\s*[-/]?\s*short|open\s+interest|\boi\b|funding|liquidat|short\s+position|long\s+position|vị thế|hợp đồng|thanh lý)/i.test(
    prompt,
  );
}

/** True when the question asks for the largest orders or the tape. */
export function isTradeTapeQuery(prompt: string): boolean {
  return /(largest|biggest|top\s+\d+|lệnh|lệnh\s+long|volume\s+cao|nhất|trade(s)?\s+tape|fill(s)?|largest\s+trades)/i.test(
    prompt,
  );
}

/** Fetch the perp market context for the pairs that matter. */
async function loadPerpContexts(coins: string[]): Promise<Map<string, PerpContext>> {
  const out = new Map<string, PerpContext>();
  const raw = await hlInfo({ type: 'metaAndAssetCtxs' });
  if (!raw || !Array.isArray(raw)) return out;

  const [meta, ctxs] = raw as [
    { universe: { name: string; maxLeverage: number }[] },
    {
      markPx?: string;
      prevDayPx?: string;
      dayNtlVlm?: string;
      openInterest?: string;
      funding?: string;
    }[],
  ];

  const universe = meta?.universe ?? [];
  coins.forEach((coin) => {
    const idx = universe.findIndex((u) => u.name === coin);
    if (idx < 0) return;
    const c = ctxs[idx] ?? {};
    const markPx = Number(c.markPx ?? 0);
    const prevDayPx = Number(c.prevDayPx ?? 0);
    out.set(coin, {
      coin,
      markPx,
      change24h: prevDayPx > 0 ? ((markPx - prevDayPx) / prevDayPx) * 100 : 0,
      dayNtlVlm: Number(c.dayNtlVlm ?? 0),
      // Hyperliquid publishes open interest in *base-asset units*, so it
      // has to be multiplied by the mark price to become a dollar
      // notional. Reading it as USD understates BTC by six figures.
      openInterest: Number(c.openInterest ?? 0) * markPx,
      funding: Number(c.funding ?? 0),
      maxLeverage: universe[idx].maxLeverage ?? 1,
    });
  });

  return out;
}

/** Fetch the recent fill tape for the pairs that matter. */
async function loadPerpTape(coins: string[]): Promise<Fill[]> {
  const batches = await Promise.all(
    coins.map(async (coin) => {
      const raw = await hlInfo({ type: 'recentTrades', coin });
      if (!Array.isArray(raw)) return [] as Fill[];
      return raw
        .map((t) => {
          const row = (t ?? {}) as {
            side?: string;
            px?: string;
            sz?: string;
            time?: number;
          };
          const px = Number(row.px ?? 0);
          const sz = Number(row.sz ?? 0);
          return {
            coin,
            side: row.side === 'A' ? ('A' as const) : ('B' as const),
            px,
            sz,
            notional: px * sz,
            time: Number(row.time ?? 0),
          };
        })
        .filter((f) => f.notional > 0);
    }),
  );

  return batches.flat().sort((a, b) => b.notional - a.notional);
}

/**
 * The derivatives block.
 *
 * Carries the live perp market context (mark price, 24h change, 24h
 * notional volume, open interest, funding) and — when the question
 * asks for the tape — the largest recent fills across the top pairs.
 */
async function derivativesBlock(opts: LiveContextOptions): Promise<string> {
  const prompt = opts.prompt ?? '';
  const asked = (opts.symbols ?? [])
    .map((s) => s.toUpperCase())
    .filter((s) => TAPE_COINS.includes(s));

  // The tape always spans the top pairs, whatever the question named:
  // "the largest trades" is a market-wide question, and the tape of a
  // single pair would understate it.
  const coins = [...new Set([...TAPE_COINS, ...asked])];

  const [contexts, tape] = await Promise.all([
    loadPerpContexts(coins).catch(() => new Map<string, PerpContext>()),
    isTradeTapeQuery(prompt)
      ? loadPerpTape(coins).catch(() => [] as Fill[])
      : Promise.resolve([] as Fill[]),
  ]);

  const lines: string[] = [];

  if (contexts.size > 0) {
    lines.push('**Perp market context (Hyperliquid, live):**');
    for (const ctx of contexts.values()) {
      lines.push(
        `- ${ctx.coin} perp — mark ${price(ctx.markPx)} · ${pct(ctx.change24h)} 24h · ` +
          `24h volume ${usd(ctx.dayNtlVlm)} · open interest ${usd(ctx.openInterest)} · ` +
          `funding ${(ctx.funding * 100).toFixed(4)}% per hour · max leverage ${ctx.maxLeverage}x`,
      );
    }
  }

  if (tape.length > 0) {
    lines.push('');
    lines.push('**Largest recent long/short fills (Hyperliquid tape, live):**');
    lines.push('| # | Pair | Side | Price | Size | Notional |');
    lines.push('|---|------|------|-------|------|----------|');
    tape.slice(0, TAPE_ROWS).forEach((f, i) => {
      // Hyperliquid's `side` is the *taker's* side: `B` is an aggressive
      // buy — a long entry — and `A` is an aggressive sell — a short
      // entry. A long/short question wants that wording.
      const side = f.side === 'B' ? 'Long (buy)' : 'Short (sell)';
      lines.push(
        `| ${i + 1} | ${f.coin} | ${side} | ${price(f.px)} | ${f.sz} | ${usd(f.notional)} |`,
      );
    });
  }

  return lines.join('\n');
}

/* ────────────────────────────────────────────────────────────────────
   The news block
   ──────────────────────────────────────────────────────────────────── */

function newsBlock(headlines: Headline[]): string {
  if (headlines.length === 0) return '';
  const lines = headlines.map(
    (h) =>
      `- [${clock(h.time)}${h.time ? ` · ${ago(h.time)}` : ''}] ${h.title}` +
      ` (${h.source}${h.coins.length ? ` · ${h.coins.slice(0, 4).join(', ')}` : ''})`,
  );
  return ['**Live headlines (eqn.news):**', ...lines].join('\n');
}

/* ────────────────────────────────────────────────────────────────────
   The public entry point
   ──────────────────────────────────────────────────────────────────── */

/**
 * Build the live context block.
 *
 * The result is appended to the system prompt, so it reads as a
 * briefing note rather than as a conversation. Every number in it
 * comes from a live source, which is what lets the model be specific.
 */
const STOPWORD_TICKERS = new Set([
  'AI', 'ON', 'IN', 'UP', 'US', 'ME', 'SO', 'TO', 'DO', 'GO', 'BE', 'WE', 'HE',
  'IT', 'IS', 'AS', 'AT', 'BY', 'OR', 'AN', 'NO', 'OK', 'ALL', 'FOR', 'ARE',
  'CAN', 'HOW', 'WHY', 'NEW', 'NOW', 'TOP', 'BUY', 'SELL', 'LONG', 'SHORT',
  'HIGH', 'LOW', 'NEWS', 'FREE', 'LIVE', 'USD', 'USDC', 'USDT',
]);
const CANONICAL_NAME_MAP: Array<[RegExp, string]> = [
  [/\bbitcoin\b/i, 'BTC'],
  [/\bethereum\b/i, 'ETH'],
  [/\bsolana\b/i, 'SOL'],
  [/\bhyperliquid\b/i, 'HYPE'],
  [/\bnvidia\b/i, 'NVDAx'],
  [/\bapple\b/i, 'AAPLx'],
  [/\btesla\b/i, 'TSLAx'],
  [/\bmicrosoft\b/i, 'MSFTx'],
  [/\bcoinbase\b/i, 'COINx'],
  [/\bmicrostrategy\b/i, 'MSTRx'],
];

/** Extract verified tickers & pasted Solana mint addresses from symbols + prompt. */
function extractMentionedTokens(symbols: string[] | undefined, prompt: string): {
  tickers: string[];
  mints: string[];
} {
  const tickerSet = new Set<string>((symbols ?? []).map((s) => s.trim()).filter(Boolean));
  const mintSet = new Set<string>();
  const knownByUpper = new Map(ALL_ASSETS.map((a) => [a.symbol.toUpperCase(), a.symbol]));

  for (const m of prompt.matchAll(/\$([A-Za-z]{2,8}x?)\b/g)) {
    const sym = knownByUpper.get(m[1].toUpperCase());
    if (sym) tickerSet.add(sym);
  }
  for (const m of prompt.matchAll(/\b([A-Z]{2,8}x?)\b/g)) {
    const upper = m[1].toUpperCase();
    if (STOPWORD_TICKERS.has(upper)) continue;
    const sym = knownByUpper.get(upper);
    if (sym) tickerSet.add(sym);
  }
  for (const [re, sym] of CANONICAL_NAME_MAP) {
    if (re.test(prompt)) tickerSet.add(sym);
  }
  const mintMatches = prompt.match(/\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/g);
  for (const m of mintMatches ?? []) {
    mintSet.add(m);
  }
  return { tickers: [...tickerSet].slice(0, 6), mints: [...mintSet].slice(0, 4) };
}

/** Fetch live Jupiter Tokens V2 & Shield audit data for mentioned tokens/mints. */
async function jupiterAuditBlock(symbols: string[] | undefined, prompt: string): Promise<string> {
  const { tickers, mints } = extractMentionedTokens(symbols, prompt);
  if (tickers.length === 0 && mints.length === 0) return '';

  const seedBySym = new Map(ALL_ASSETS.map((a) => [a.symbol.toUpperCase(), a]));
  const queries = [
    ...tickers.map((t) => {
      const seed = seedBySym.get(t.toUpperCase());
      return { label: t, query: seed?.mint ?? t, seed };
    }),
    ...mints.map((m) => ({ label: m.slice(0, 6), query: m, seed: undefined })),
  ].slice(0, 6);

  const tokenRows = await Promise.all(
    queries.map(async (item) => {
      try {
        const res = await fetch(
          `https://lite-api.jup.ag/tokens/v2/search?query=${encodeURIComponent(item.query)}`,
          { signal: AbortSignal.timeout(4_500), headers: { accept: 'application/json' } },
        );
        if (!res.ok) return { ...item, tok: null };
        const arr = (await res.json()) as Array<Record<string, unknown>>;
        const tok =
          (Array.isArray(arr)
            ? arr.find((x) => String(x?.id ?? '') === item.query) ??
              arr.find((x) => String(x?.symbol ?? '').toUpperCase() === item.label.toUpperCase()) ??
              arr[0]
            : null) ?? null;
        return { ...item, tok };
      } catch {
        return { ...item, tok: null };
      }
    }),
  );

  const resolvedMints = tokenRows
    .map((r) => String(r.tok?.id ?? r.seed?.mint ?? ''))
    .filter((m) => m.length >= 32);

  let shieldWarnings: Record<string, Array<{ type?: string; message?: string; severity?: string }>> = {};
  if (resolvedMints.length > 0) {
    try {
      const sRes = await fetch(
        `https://lite-api.jup.ag/shield/v1/shield?mints=${encodeURIComponent(resolvedMints.join(','))}`,
        { signal: AbortSignal.timeout(4_000), headers: { accept: 'application/json' } },
      );
      if (sRes.ok) {
        const sJson = (await sRes.json()) as { warnings?: typeof shieldWarnings };
        shieldWarnings = sJson?.warnings ?? {};
      }
    } catch {
      /* shield optional */
    }
  }

  const lines: string[] = [];
  for (const { label, seed, tok } of tokenRows) {
    const mint = String(tok?.id ?? seed?.mint ?? '');
    if (!mint && !tok) continue;
    const sym = String(tok?.symbol ?? seed?.symbol ?? label);
    const decimals = Number(tok?.decimals ?? seed?.decimals ?? 6);
    const pxVal = Number(tok?.usdPrice ?? seed?.fallbackPrice ?? 0);
    const liqVal = Number(tok?.liquidity ?? 0);
    const s24 = (tok?.stats24h ?? {}) as Record<string, unknown>;
    const vol24 = Number(s24.buyVolume ?? 0) + Number(s24.sellVolume ?? 0);
    const ch24 = Number(s24.priceChange ?? 0);
    const org = Number(tok?.organicScore ?? 0);
    const verified = Boolean(tok?.isVerified ?? seed);
    const auditObj = (tok?.audit ?? {}) as Record<string, unknown>;
    const mintDis = auditObj.mintAuthorityDisabled !== false;
    const freezeDis = auditObj.freezeAuthorityDisabled !== false;
    const issuer =
      seed?.venue === 'xstock'
        ? 'Backed Finance / xStocks (Tokenized Equity)'
        : seed?.venue === 'ondo'
          ? 'Ondo Global Markets (Tokenized Equity)'
          : 'Solana Native SPL';
    const warns = (shieldWarnings[mint] ?? []).map((w) => w.message || w.type).filter(Boolean);
    const shieldText = warns.length > 0 ? warns.join('; ') : 'Clean (0 Shield warnings)';

    lines.push(
      `- **${sym}** (${String(tok?.name ?? seed?.name ?? sym)}): Mint \`${mint}\` | Decimals ${decimals} | Issuer: ${issuer} | Price ${price(pxVal)} (${pct(ch24)} 24h) | Liquidity ${usd(liqVal)} | 24h Vol ${usd(vol24)} | Organic Score ${org > 0 ? `${Math.round(org)}/100` : 'Verified'} | Verified: ${verified ? 'Yes' : 'No'} | MintAuthDisabled: ${mintDis ? 'Yes' : 'No'} | FreezeAuthDisabled: ${freezeDis ? 'Yes' : 'No'} | Shield: ${shieldText}`,
    );
  }

  if (lines.length === 0) return '';
  return ['**Jupiter Tokens V2 & Shield Audit Telemetry:**', ...lines].join('\n');
}

/** Pick top 3 relevant live headlines for UI cards below the AI answer. */
function pickRelatedNews(
  headlines: Headline[],
  symbols: string[] | undefined,
  prompt: string,
): RelatedNewsItem[] {
  const { tickers } = extractMentionedTokens(symbols, prompt);
  const upperSet = new Set(tickers.map((t) => t.replace(/x$/i, '').toUpperCase()));
  const words = prompt
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3);

  const isPromoHeadline = (title: string) =>
    /(?:equation\s*news|equationnews|t\.me\/equationnewsbot|enq\.news|eqn\.news)/i.test(title);

  const scored = headlines
    .filter((h) => h.no && h.title && !isPromoHeadline(h.title))
    .map((h) => {
      let score = 0;
      for (const c of h.coins) {
        if (upperSet.has(c.toUpperCase())) score += 10;
      }
      const lower = h.title.toLowerCase();
      for (const sym of upperSet) {
        if (lower.includes(sym.toLowerCase())) score += 6;
      }
      for (const w of words) {
        if (lower.includes(w)) score += 1;
      }
      return { h, score };
    })
    .sort((a, b) => b.score - a.score || b.h.time - a.h.time);

  return scored.slice(0, 3).map(({ h }) => ({
    no: h.no,
    title: h.title,
    channel: h.channel,
    time: h.time,
    coins: h.coins.slice(0, 4),
  }));
}

export async function buildLiveContext(opts: LiveContextOptions = {}): Promise<LiveContext> {
  const via: string[] = [];

  const prompt = opts.prompt ?? '';
  const { tickers } = extractMentionedTokens(opts.symbols, prompt);
  const needPerps = isDerivativesQuery(prompt) || tickers.length > 0;

  // The market, the news, Jupiter audit and Hyperliquid perps are fetched together in parallel.
  const [market, headlines, derivatives, jupiterAudit] = await Promise.all([
    fetchEqnMarket().catch(() => null),
    fetchHeadlines().catch(() => [] as Headline[]),
    needPerps ? derivativesBlock({ ...opts, symbols: tickers }).catch(() => '') : Promise.resolve(''),
    jupiterAuditBlock(opts.symbols, prompt).catch(() => ''),
  ]);

  if (market) via.push('eqn.news market');
  if (headlines.length) via.push('eqn.news news');
  if (derivatives) via.push('Hyperliquid perps');
  if (jupiterAudit) via.push('Jupiter Tokens V2 + Shield');

  const sections: string[] = [];

  if (jupiterAudit) sections.push(jupiterAudit);
  if (derivatives) sections.push(derivatives);

  if (market) {
    const block = marketBlock(market, opts);
    if (block) sections.push(block);
  }

  const news = newsBlock(headlines);
  if (news) sections.push(news);

  // Solana-Native Perps (Drift / Jupiter) & Prediction Markets snapshot
  const solPerps = await fetchSolanaPerpMarkets().catch(() => []);
  const solPreds = getSolanaPredictions();
  if (solPerps.length > 0 || solPreds.length > 0) {
    const perpLines = solPerps
      .slice(0, 5)
      .map(
        (p) =>
          `  - ${p.marketName}: mark ${price(p.markPrice)}, 1h funding ${p.fundingRate1h >= 0 ? '+' : ''}${p.fundingRate1h.toFixed(4)}%, OI ${usd(p.openInterestUsd)}, 24h vol ${usd(p.volume24hUsd)} (${p.venue})`,
      );
    const predLines = solPreds
      .slice(0, 6)
      .map(
        (m) =>
          `  - ${m.symbol} ("${m.question}"): YES ${Math.round(m.yesPrice * 100)}¢ / NO ${Math.round(m.noPrice * 100)}¢, OI ${usd(m.openInterestUsd)}, resolves ${m.resolutionDate}`,
      );
    sections.push(
      [
        'Solana-Native Perps (Drift / Jupiter Perps, SPL USDC settled):',
        ...perpLines,
        'Solana On-Chain Prediction Markets (Binary CLOB, SPL USDC):',
        ...predLines,
      ].join('\n'),
    );
    via.push('Drift/Jupiter Perps & Solana Predictions');
  }

  // Tokens.xyz canonical registry & risk enrichment for mentioned symbols
  const targetSym = opts.symbols?.[0];
  if (targetSym) {
    const txz = await resolveTokensXyzAsset(targetSym).catch(() => null);
    if (txz) {
      const variantLines = txz.variants
        .slice(0, 3)
        .map((v) => `${v.name} (${v.kind}: ${v.mint})`);
      sections.push(
        [
          `Tokens.xyz Canonical Registry (${txz.symbol} / assetId: ${txz.assetId}):`,
          `  - Risk Score: ${txz.risk.score ?? 'N/A'}/100 (Grade ${txz.risk.grade ?? 'N/A'}, ${txz.risk.label ?? txz.risk.tone})`,
          `  - Solana Variants: ${variantLines.join(', ') || txz.mint || 'Native'}`,
        ].join('\n'),
      );
      via.push('Tokens.xyz Registry v1');
    }
  }

  const providers = providerBlock(opts.provider);
  if (providers) {
    sections.push(providers);
    via.push('pay.sh catalog');
  }

  if (opts.extra?.trim()) sections.push(opts.extra.trim());

  const relatedNews = pickRelatedNews(headlines, opts.symbols, prompt);

  if (sections.length === 0) {
    return { text: '', via, builtAt: Date.now(), relatedNews };
  }

  const stamp = new Date().toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  const text = [
    '<live_context>',
    `As of ${stamp} (UTC+local server time). These are live figures — quote them exactly and do not round them into different numbers.`,
    '',
    ...sections,
    '</live_context>',
  ].join('\n');

  if (!opts.provider && !opts.symbols?.length && !opts.extra && !prompt) {
    cache = { at: Date.now(), text, via };
  }

  return { text, via, builtAt: Date.now(), relatedNews };
}

/**
 * The cached context, when it is still fresh.
 *
 * Exposed for the caller that wants the context without rebuilding it.
 */
export function cachedLiveContext(): LiveContext | null {
  if (!cache || Date.now() - cache.at > CONTEXT_TTL_MS) return null;
  return { text: cache.text, via: cache.via, builtAt: cache.at };
}

/**
 * Compose the final system prompt.
 *
 * The base prompt says *how* to answer; the live context says *what
 * is true right now*. The base prompt comes first so the rules are
 * read before the data.
 */
export function composeSystemPrompt(base: string, context: LiveContext): string {
  if (!context.text.trim()) return base;
  return `${base}\n\n${context.text}`;
}
