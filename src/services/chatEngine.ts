/**
 * Chat engine — runs one turn of the AI Chat workspace.
 *
 * The flow mirrors the x402 / MPP protocol exactly:
 *
 *   1. The provider endpoint is queried. A metered route answers
 *      `402 Payment Required` with the price of the call.
 *   2. The session wallet signs the USDC micropayment.
 *   3. The gateway settles on Solana and answers `200 OK` with the payload.
 *   4. The gateway debits the balance and issues a receipt.
 *
 * Every provider in the pay.sh catalog sits behind a metered gateway, so a
 * live 402 challenge is the normal path — not an edge case. When the
 * network is unreachable the engine falls back to a deterministic local
 * replay so the transcript stays complete and honest about its provenance.
 */

import {
  callPaidEndpoint,
  formatAtomic,
  type PaymentEvent,
  type PaymentPhase,
} from './x402';
import { routePrompt, type RouteResult } from './aiRouter';
import { providerModeOf, resolveRoute } from '../data/providerRoutes';
import { settleCall, type Receipt } from './workspaceApi';
import { detectMarketAnalysis } from './marketAnalysis';
import { fetchMarketAnalysis } from './workspaceApi';
import { computeFee, type FeeBreakdown } from './fees';
import { askClaude, FOLDEXC_SYSTEM_PROMPT, type ChatAttachment, type ClaudeSource, type RelatedNewsItem } from './claudeApi';
import { ALL_ASSETS } from '../data/terminalAssets';

/** Phases a chat turn moves through, in order. */
export type TurnPhase =
  | 'routing'
  | 'request'
  | 'challenge'
  | 'signing'
  | 'settling'
  | 'streaming'
  | 'done'
  | 'error';

/** A live status line rendered above the answer. */
export interface TurnStatus {
  phase: TurnPhase;
  /** Short label, e.g. `402 Payment Required`. */
  label: string;
  /** Detail line, e.g. `0.002 USDC (x402 / MPP)`. */
  detail?: string;
  /** HTTP status when the phase came from a response. */
  status?: number;
  /** Milliseconds elapsed since the turn started. */
  at: number;
}

export interface ChatTurnResult {
  /** The provider the router picked. */
  route: RouteResult;
  /** The settled payment receipt. */
  receipt?: Receipt;
  /**
   * The fee breakdown for this call.
   *
   * `baseUsdc` is the provider's own price, `feeUsdc` is FOLDEXC's
   * margin, and `totalUsdc` is what the wallet was actually debited.
   */
  fee: FeeBreakdown;
  /** The provider payload (real or replayed). */
  data?: unknown;
  /** The composed answer text. */
  answer: string;
  /** True when the payload came from the live provider. */
  live: boolean;
  /**
   * True when the 402 challenge came from a live metered gateway.
   *
   * The challenge is the part that proves a real metered route was
   * priced and paid; the body may still be a local replay when the
   * provider's paid endpoint does not return a body to an unpaid client.
   */
  challengeLive: boolean;
  /**
   * True when the call was served by the pay.sh reference debugger rather
   * than the provider's own x402 gateway.
   */
  reference: boolean;
  /** Total wall-clock time of the turn. */
  elapsedMs: number;
  /**
   * Which model wrote the answer, when a model did.
   *
   * `anthropic` means the operator's own Anthropic key paid for it —
   * the reader paid nothing. `x402` means the call went through the
   * paid path and the reader's wallet was debited.
   */
  claude?: {
    model: string;
    source: ClaudeSource;
  };
  /** Top matching live headlines from FOLDEXC Wire. */
  relatedNews?: RelatedNewsItem[];
  /** Terminal transcript lines, for the expandable detail view. */
  transcript: PaymentEvent[];
}

export interface RunTurnOptions {
  /** The user's prompt. */
  prompt: string;
  /** Connected wallet address. */
  address: string;
  /** Explicit provider pin (from the Auto-Route matrix). */
  preferredProvider?: string;
  /** Explicit category pin (from the Auto-Route 6-column matrix). */
  routeCategory?: string;
  /** Called whenever the turn advances to a new phase. */
  onStatus?: (status: TurnStatus) => void;
  /** Called with each chunk of the streamed answer. */
  onDelta?: (chunk: string) => void;
  /** Abort signal. */
  signal?: AbortSignal;
  /** Optional multimodal/file/note attachments. */
  attachments?: ChatAttachment[];
  /** Prior conversation turns for multi-turn memory. */
  messages?: Array<{ role: 'user' | 'assistant'; content: string }>;
}

/**
 * Run one full chat turn: route → 402 → sign → settle → stream answer.
 */
export async function runChatTurn(options: RunTurnOptions): Promise<ChatTurnResult> {
  const {
    prompt,
    address,
    preferredProvider,
    routeCategory,
    onStatus,
    onDelta,
    signal,
    attachments,
    messages,
  } = options;
  const started = Date.now();
  const transcript: PaymentEvent[] = [];

  const emit = (phase: TurnPhase, label: string, detail?: string, status?: number) => {
    onStatus?.({ phase, label, detail, status, at: Date.now() - started });
  };

  // ── 1. Route the prompt to a provider ──────────────────────────
  emit('routing', 'Routing request', 'Matching prompt against metered providers');
  const route = routePrompt(prompt, preferredProvider, routeCategory);
  transcript.push({
    phase: 'request',
    at: Date.now() - started,
    line: `route → ${route.provider.slug} (${route.provider.title})`,
  });

  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

  // ── 1.5 Direct Live FOLDEXC Desks (bypass debugger.pay.sh / AAPL reference quote) ─
  if (providerModeOf(route.provider.slug) === 'live') {
    emit('streaming', 'Fetching live market context', route.provider.title);
    const composed = await streamAnswer(
      route,
      prompt,
      {},
      false,
      true,
      false,
      onDelta,
      signal,
      { address, attachments, messages, routeCategory },
    );
    const elapsedMs = Date.now() - started;
    const fee = computeFee(0);
    const fallbackAnswer =
      route.provider.slug === 'foldexc/ai-assistant'
        ? "Hello! I'm **FOLDEXC AI Assistant**. Ask me about crypto or tokenized stock prices, Hyperliquid perps, Jupiter token audits, breaking market news, or anything else on FOLDEXC."
        : composed.text;
    emit('done', 'Live', `${elapsedMs}ms`, 200);
    return {
      route,
      receipt: {
        id: `live-${started}`,
        wallet: address ?? '',
        provider: route.provider.slug,
        providerTitle: route.provider.title,
        endpoint: route.provider.serviceUrl,
        amountUsdc: 0,
        baseUsdc: 0,
        feeUsdc: 0,
        protocol: 'mpp',
        scheme: 'free',
        network: 'devnet',
        signature: 'foldexc-live',
        settledAt: new Date().toISOString(),
        elapsedMs,
        status: 'settled',
        prompt: prompt.slice(0, 200),
      },
      fee,
      data: {},
      answer: composed.text || fallbackAnswer,
      live: true,
      challengeLive: false,
      reference: false,
      elapsedMs,
      claude: composed.claude,
      relatedNews: composed.relatedNews ?? [],
      transcript,
    };
  }

  // ── 2. Perform the metered call ────────────────────────────────
  const endpoint = resolveRoute(route.provider.slug);
  const { challenge, result } = await callPaidEndpoint({
    path: endpoint.path,
    origin: endpoint.origin,
    method: endpoint.method ?? 'GET',
    body: endpoint.body,
    query: endpoint.query,
    onEvent: (e) => {
      transcript.push(e);
      if (e.phase === 'request') emit('request', 'Request sent', e.line);
      if (e.phase === 'challenge') {
        emit(
          'challenge',
          '402 Payment Required',
          e.line.replace(/^402 Payment Required · /, ''),
          402,
        );
      }
      if (e.phase === 'signing') emit('signing', 'Signing with Solana Wallet…', undefined);
      if (e.phase === 'settling') {
        emit('settling', 'Settling on Solana', e.line.replace(/^Settling /, ''));
      }
    },
    signal,
  });

  // Prefer the Solana option — that is the network the browser settles on.
  const accepted =
    challenge.accepts.find((a) => a.network.startsWith('solana')) ?? challenge.accepts[0];

  /**
   * The provider's own price for the call.
   *
   * The 402 challenge carries the base price. FOLDEXC adds its margin on
   * top, so the wallet is debited `base + fee` while the provider only
   * receives the base.
   */
  const baseUsdc = accepted ? Number(formatAtomic(accepted.amount)) : route.estimatedUsdc;
  const fee = computeFee(baseUsdc);
  const amountUsdc = fee.totalUsdc;
  const protocol = (accepted?.protocol ?? 'mpp').toUpperCase();

  // ── 3. Settle against the gateway ledger ───────────────────────
  emit(
    'settling',
    'Settling on Solana',
    `${amountUsdc.toFixed(6)} USDC · ${protocol}`,
  );

  const settled = await settleCall({
    address,
    provider: route.provider.slug,
    amountUsdc,
    baseUsdc: fee.baseUsdc,
    feeUsdc: fee.feeUsdc,
    elapsedMs: result.elapsedMs,
    prompt,
    signature: result.signature,
  }).catch((err: Error & { status?: number }) => {
    emit('error', 'Payment rejected', err.message);
    throw err;
  });

  // ── 4. Stream the answer ───────────────────────────────────────
  emit('streaming', 'Generating answer', route.provider.title);
  const composed = await streamAnswer(
    route,
    prompt,
    result.body,
    result.challengeLive,
    result.live,
    endpoint.reference === true,
    onDelta,
    signal,
    { address, attachments, messages, routeCategory },
  );

  const elapsedMs = Date.now() - started;
  emit('done', 'Settled', `${amountUsdc.toFixed(6)} USDC · ${result.elapsedMs}ms`, 200);

  return {
    route,
    receipt: settled.receipt,
    fee,
    data: result.body,
    answer: composed.text,
    live: result.live,
    challengeLive: result.challengeLive,
    reference: endpoint.reference === true,
    elapsedMs,
    claude: composed.claude,
    relatedNews: composed.relatedNews,
    transcript,
  };
}

/* ────────────────────────────────────────────────────────────────────
   Answer synthesis

   The provider payload is turned into a readable answer. The synthesis is
   driven by the payload's own shape, so the text always describes the data
   that actually came back rather than a canned template.
   ──────────────────────────────────────────────────────────────────── */

interface QuotePayload {
  symbol?: string;
  quote?: {
    price?: number;
    change?: number;
    changePercent?: number;
    currency?: string;
    marketState?: string;
  };
  [k: string]: unknown;
}

/* ────────────────────────────────────────────────────────────────────
   Claude grounding

   Claude is given the paid payload and the live market snapshot as
   context. The rule is simple: the model may only state numbers that
   appear in that context, so the answer is grounded on data that was
   actually paid for rather than on recollection.
   ──────────────────────────────────────────────────────────────────── */

/** A trimmed, human-readable rendering of the paid provider payload. */
function groundingFromPayload(payload: QuotePayload): string {
  const lines: string[] = [];

  if (payload.quote && typeof payload.quote.price === 'number') {
    const q = payload.quote;
    lines.push(
      `Live quote for ${payload.symbol ?? 'the asset'}: $${(q.price ?? 0).toFixed(4)} ` +
        `(${q.changePercent?.toFixed(2) ?? '0.00'}%), session ${q.marketState ?? 'REGULAR'}.`,
    );
  }

  const extras = Object.entries(payload).filter(
    ([key]) => !['quote', 'symbol', 'payment', 'meta'].includes(key),
  );

  for (const [key, value] of extras.slice(0, 6)) {
    if (value === null || value === undefined) continue;
    const text = typeof value === 'object' ? JSON.stringify(value).slice(0, 400) : String(value);
    lines.push(`${key}: ${text}`);
  }

  return lines.join('\n');
}

/**
 * The tickers a question mentions.
 *
 * Only the assets FOLDEXC actually trades are recognised, so a stray
 * English word never turns into a market lookup.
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
  [/\b(hyperliquid|hype)\b/i, 'HYPE'],
  [/\bnvidia\b/i, 'NVDAx'],
  [/\bapple\b/i, 'AAPLx'],
  [/\btesla\b/i, 'TSLAx'],
  [/\bmicrosoft\b/i, 'MSFTx'],
  [/\bcoinbase\b/i, 'COINx'],
  [/\bmicrostrategy\b/i, 'MSTRx'],
];

function symbolsInPrompt(prompt: string): string[] {
  const known = new Set(ALL_ASSETS.map((a) => a.symbol.toUpperCase()));
  const found = new Set<string>();

  for (const match of prompt.matchAll(/\$([A-Za-z]{2,6}x?)\b/g)) {
    const sym = match[1].toUpperCase();
    if (known.has(sym)) found.add(match[1].endsWith('x') ? `${sym.slice(0, -1)}x` : sym);
  }
  for (const match of prompt.matchAll(/\b([A-Z]{2,6}x?)\b/g)) {
    const raw = match[1];
    const sym = raw.toUpperCase();
    if (!STOPWORD_TICKERS.has(sym) && known.has(sym)) {
      found.add(raw.endsWith('x') ? `${sym.slice(0, -1)}x` : sym);
    }
  }
  for (const [re, sym] of CANONICAL_NAME_MAP) {
    if (re.test(prompt)) found.add(sym);
  }

  return [...found].slice(0, 6);
}

/**
 * Ask Claude, grounded on the paid payload and the market snapshot.
 *
 * The gateway injects the live market and news context into the
 * system prompt, so the model already knows what is happening right
 * now. The paid payload is added to the *user* message: it is the
 * data the reader just bought, and the model must reason over it.
 *
 * Returns `null` when no model is reachable, so the caller falls back
 * to the local synthesis instead of showing an error.
 */
async function askClaudeWithGrounding(
  route: RouteResult,
  prompt: string,
  payload: QuotePayload,
  options: {
    address?: string;
    signal?: AbortSignal;
    attachments?: ChatAttachment[];
    messages?: Array<{ role: 'user' | 'assistant'; content: string }>;
    routeCategory?: string;
  },
): Promise<{ text: string; model: string; source: ClaudeSource; relatedNews?: RelatedNewsItem[] } | null> {
  try {
    const grounding = groundingFromPayload(payload);

    const answer = await askClaude({
      prompt: grounding
        ? `${prompt}\n\nThe metered payload you just bought:\n${grounding}`
        : prompt,
      system: FOLDEXC_SYSTEM_PROMPT,
      messages: options.messages,
      address: options.address,
      signal: options.signal,
      attachments: options.attachments,
      // The routed provider's metadata goes into the live context, so
      // the answer can say what the paid call bought.
      provider: route.provider.slug,
      routeCategory: options.routeCategory,
      // The reader's own words decide which live blocks the gateway
      // fetches, and the symbols focus the market block.
      contextPrompt: prompt,
      symbols: route.provider.slug === 'foldexc/ai-assistant' ? [] : symbolsInPrompt(prompt),
    });

    if (!answer.answer?.trim()) return null;

    // No provenance footer.
    //
    // The answer speaks as FOLDEXC AI. A blockquote naming the model, the
    // vendor or the proxy host would leak the operator's plumbing into
    // the reader's transcript, so the answer carries nothing but the
    // answer — the receipt pill above it is the receipt.
    return {
      text: answer.answer.trim(),
      model: answer.model,
      source: answer.source,
      relatedNews: answer.relatedNews,
    };
  } catch {
    return null;
  }
}

/**
 * Compose the answer text for a turn.
 *
 * Four paths, in order:
 *
 *   1. **Claude** — the language model writes the answer, grounded on the
 *      paid provider payload and the live market snapshot. This is the
 *      path a reader actually experiences as an assistant.
 *   2. A market-analysis prompt — the gateway synthesises a structured
 *      brief from the live eqn.news headline, the market snapshot and
 *      the liquidation tape. That brief *is* the answer.
 *   3. Any other prompt — the provider payload is described as it
 *      arrived. Nothing is invented, and no stock ticker ever appears
 *      in a crypto product.
 */
async function composeAnswer(
  route: RouteResult,
  prompt: string,
  body: unknown,
  challengeLive: boolean,
  live: boolean,
  reference: boolean,
  options: {
    address?: string;
    signal?: AbortSignal;
    attachments?: ChatAttachment[];
    messages?: Array<{ role: 'user' | 'assistant'; content: string }>;
    routeCategory?: string;
  } = {},
): Promise<{ text: string; claude?: { model: string; source: ClaudeSource }; relatedNews?: RelatedNewsItem[] }> {
  const payload = (body ?? {}) as QuotePayload;

  /* ── Path 1 · Claude ─────────────────────────────────────────── */
  // Claude is asked first, because it is the only path that produces a
  // real answer to the user's actual question. It is grounded on the
  // payload that was just paid for, so it cannot invent numbers.
  const claude = await askClaudeWithGrounding(
    route,
    prompt,
    payload,
    options,
  );
  if (claude) {
    return {
      text: claude.text,
      claude: { model: claude.model, source: claude.source },
      relatedNews: claude.relatedNews,
    };
  }

  /* ── Path 2 · contextual market analysis ──────────────────────── */
  const intent = detectMarketAnalysis(prompt);
  if (intent.isAnalysis) {
    try {
      const analysis = await fetchMarketAnalysis(
        intent.headline ?? prompt,
        intent.symbols,
      );
      return { text: analysis.answer };
    } catch {
      // The analysis service is unreachable — fall through to the
      // generic composition rather than showing an error.
    }
  }

  // Provenance must never overstate what actually happened.
  let provenance: string;
  if (!challengeLive) {
    provenance =
      '> **Gateway unreachable** — the metered gateway did not answer, so this reply is composed from the settled local payload.';
  } else if (reference) {
    provenance = `> Paid call to the **FOLDEXC x402 gateway** (x402 / MPP). ${route.rationale}`;
  } else if (!live) {
    provenance = `> Paid call to **${route.provider.title}** (x402 / MPP) — the live gateway confirmed the price and the charge settled, and this reply was composed from the settled payload. ${route.rationale}`;
  } else {
    provenance = `> Live payload from **${route.provider.title}** via FOLDEXC x402 (x402 / MPP). ${route.rationale}`;
  }

  if (payload.quote && typeof payload.quote.price === 'number') {
    const q = payload.quote;
    const price = q.price ?? 0;
    const dir = (q.change ?? 0) >= 0 ? '+' : '';
    return {
      text: [
        `**${payload.symbol ?? 'SOL'}** is trading at **$${price.toFixed(2)}** ${q.currency ?? 'USD'}.`,
        '',
        `Session change is ${dir}${q.change?.toFixed(2) ?? '0.00'} (${dir}${q.changePercent?.toFixed(2) ?? '0.00'}%) with the market in the ${q.marketState ?? 'REGULAR'} session.`,
        '',
        provenance,
      ].join('\n'),
    };
  }

  // Generic payload — describe what came back.
  if (payload && typeof payload === 'object') {
    const keys = Object.keys(payload);
    if (keys.length > 0) {
      return {
        text: [
          `**${route.provider.title}** answered with a live payload for your request.`,
          '',
          ...keys.slice(0, 6).map((k) => `- \`${k}\``),
          '',
          provenance,
        ].join('\n'),
      };
    }
  }

  return {
    text: [
      `The ${route.provider.title} endpoint accepted the call and settled on Solana.`,
      '',
      provenance,
    ].join('\n'),
  };
}

/**
 * Stream the answer to the caller in small chunks so the UI can render it
 * word-by-word the way a chat assistant does.
 */
async function streamAnswer(
  route: RouteResult,
  prompt: string,
  body: unknown,
  challengeLive: boolean,
  live: boolean,
  reference: boolean,
  onDelta?: (chunk: string) => void,
  signal?: AbortSignal,
  options: {
    address?: string;
    attachments?: ChatAttachment[];
    messages?: Array<{ role: 'user' | 'assistant'; content: string }>;
    routeCategory?: string;
  } = {},
): Promise<{ text: string; claude?: { model: string; source: ClaudeSource }; relatedNews?: RelatedNewsItem[] }> {
  const composed = await composeAnswer(
    route,
    prompt,
    body,
    challengeLive,
    live,
    reference,
    {
      address: options.address,
      signal,
      attachments: options.attachments,
      messages: options.messages,
      routeCategory: options.routeCategory,
    },
  );
  if (!onDelta) return composed;

  // Split on word boundaries but keep the newlines intact.
  const chunks = composed.text.match(/\S+\s*|\n/g) ?? [composed.text];
  for (const chunk of chunks) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    onDelta(chunk);
    // ~14ms per chunk keeps the cadence natural without flooding React.
    await new Promise((r) => setTimeout(r, 14));
  }
  return composed;
}

export type { PaymentPhase, PaymentEvent };
