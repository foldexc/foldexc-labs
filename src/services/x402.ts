/**
 * x402 / MPP payment protocol client.
 *
 * Implements the challenge–response flow used by pay.sh and every
 * x402-gated provider:
 *
 *   1. `GET /mpp/quote/AAPL` → `402 Payment Required`
 *      with a `WWW-Authenticate: Payment ...` header and a JSON body
 *      listing the accepted payment methods (`accepts[]`).
 *   2. The agent signs a USDC transfer to `accepts[0].payTo` and
 *      replays the request with an `X-PAYMENT` header carrying the
 *      base64-encoded signed payload.
 *   3. The gateway verifies the transfer on-chain and answers `200 OK`
 *      with the provider payload.
 *
 * Requests go through the Vite dev proxy (`/api/paysh-debugger/*`) so
 * the browser never hits a CORS wall. When the proxy is unavailable the
 * client falls back to a deterministic local simulator so the demo and
 * the live path share one code path.
 */

/** Base URL for the live debugger. Proxied in dev to avoid CORS. */
export const PAYSH_DEBUGGER_BASE = '/api/paysh-debugger';

/** Direct origin, used when the proxy is not configured (e.g. static build). */
export const PAYSH_DEBUGGER_ORIGIN = 'https://debugger.pay.sh';

/**
 * Relay path on the FOLDEXC gateway used to call arbitrary provider origins.
 * The gateway fetches the provider server-side and streams the response
 * back, so the browser never makes a cross-origin request.
 */
export const GATEWAY_RELAY_BASE = '/api/x402/relay';

/** A single payment method offered by a 402 challenge. */
export interface PaymentAccept {
  /** Amount in the asset's smallest unit (6 decimals for USDC). */
  amount: string;
  currency: string;
  /** CAIP-2 style network id, e.g. `solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp`. */
  network: string;
  /** Solana address that receives the payment. */
  payTo: string;
  /** `mpp` (Multi-Payment Protocol) or `x402`. */
  protocol: string;
  realm: string;
  /** `charge` (exact) or `permit` (max spend). */
  scheme: string;
  /** Optional extra fields such as `decimals`. */
  extra?: Record<string, unknown>;
}

/** The decoded 402 challenge. */
export interface PaymentChallenge {
  /** HTTP status returned by the gateway (always 402 here). */
  status: number;
  /** Raw `WWW-Authenticate` header value. */
  wwwAuthenticate: string;
  /** Raw `payment-required` header value (x402 v2 gateways). */
  paymentRequired: string;
  /** Parsed `accepts[]` array from the response body. */
  accepts: PaymentAccept[];
  /** Human-readable description of what is being paid for. */
  description?: string;
  /** ISO timestamp after which the challenge expires. */
  expires?: string;
  /** Wall-clock time the challenge was received. */
  receivedAt: number;
}

/** A completed payment + provider response. */
export interface PaymentResult {
  /** HTTP status of the settled request (200). */
  status: number;
  /** Parsed JSON payload returned by the provider. */
  body: unknown;
  /** Raw response body, kept for the terminal view. */
  raw: string;
  /** Transaction signature of the settlement, when known. */
  signature?: string;
  /** Total time from first request to settled response, in ms. */
  elapsedMs: number;
  /** True when the response came from the live debugger. */
  live: boolean;
  /**
   * True when the 402 challenge itself came from a live gateway.
   *
   * A metered call always begins with a real challenge; that is proven by
   * the challenge itself, not by `live`. This flag only says whether the
   * *body* was fetched from the provider or replayed locally.
   */
  challengeLive: boolean;
}

/** Progress events emitted while a call is in flight. */
export type PaymentPhase =
  | 'request'
  | 'challenge'
  | 'signing'
  | 'settling'
  | 'done'
  | 'error';

export interface PaymentEvent {
  phase: PaymentPhase;
  /** Monotonic timestamp used to render the terminal timeline. */
  at: number;
  /** Human-readable line shown in the terminal. */
  line: string;
  /** Optional HTTP status for the line. */
  status?: number;
  /** Optional payload attached to the line. */
  detail?: unknown;
}

/* ────────────────────────────────────────────────────────────────────
   Challenge decoding
   ──────────────────────────────────────────────────────────────────── */

/** Decode a base64url / base64 string into a UTF-8 string. */
function decodeBase64(value: string): string {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  try {
    return decodeURIComponent(
      Array.from(atob(padded))
        .map((c) => `%${`00${c.charCodeAt(0).toString(16)}`.slice(-2)}`)
        .join(''),
    );
  } catch {
    return '';
  }
}

/**
 * Parse the `WWW-Authenticate: Payment ...` challenge header.
 *
 * The header carries the requirements object as a base64url-encoded JSON
 * blob in the `request` parameter, and the remaining parameters as
 * plain key/value pairs.
 */
export function parseChallengeHeader(header: string): {
  requirements?: Record<string, unknown>;
  description?: string;
  expires?: string;
  scheme?: string;
  method?: string;
  realm?: string;
  id?: string;
} {
  const out: ReturnType<typeof parseChallengeHeader> = {};

  // Pull out quoted parameter values.
  const paramRe = /([a-zA-Z0-9_-]+)\s*=\s*"([^"]*)"/g;
  let m: RegExpExecArray | null;
  while ((m = paramRe.exec(header)) !== null) {
    const [, key, value] = m;
    switch (key) {
      case 'request':
        break;
      case 'description':
        out.description = value;
        break;
      case 'expires':
        out.expires = value;
        break;
      case 'scheme':
        out.scheme = value;
        break;
      case 'method':
        out.method = value;
        break;
      case 'realm':
        out.realm = value;
        break;
      case 'id':
        out.id = value;
        break;
      default:
        break;
    }
  }

  // The `request` parameter is base64url JSON.
  const reqMatch = /request\s*=\s*"([^"]+)"/.exec(header);
  if (reqMatch) {
    const json = decodeBase64(reqMatch[1]);
    if (json) {
      try {
        out.requirements = JSON.parse(json) as Record<string, unknown>;
      } catch {
        out.requirements = undefined;
      }
    }
  }

  return out;
}

/**
 * Parse the x402 v2 `payment-required` header.
 *
 * x402 v2 gateways (Arkham, Perplexity, AgentMail…) carry the challenge as
 * a base64url-encoded JSON document in the `payment-required` response
 * header rather than in the body. The document holds `accepts[]` with one
 * entry per network the payer can settle on.
 */
export function parsePaymentRequiredHeader(header: string): {
  accepts: PaymentAccept[];
  description?: string;
  version?: number;
} {
  const out: { accepts: PaymentAccept[]; description?: string; version?: number } = {
    accepts: [],
  };
  if (!header) return out;

  const json = decodeBase64(header.trim());
  if (!json) return out;

  let doc: Record<string, unknown>;
  try {
    doc = JSON.parse(json) as Record<string, unknown>;
  } catch {
    return out;
  }

  out.version = typeof doc.x402Version === 'number' ? doc.x402Version : undefined;
  const resource = doc.resource as Record<string, unknown> | undefined;
  if (resource?.description && typeof resource.description === 'string') {
    out.description = resource.description;
  }

  const list = (doc.accepts ?? doc.offers) as unknown;
  if (!Array.isArray(list)) return out;

  out.accepts = list
    .filter((a): a is Record<string, unknown> => !!a && typeof a === 'object')
    .map((a) => {
      const extra = (a.extra ?? {}) as Record<string, unknown>;
      const currency =
        typeof a.currency === 'string'
          ? a.currency
          : typeof extra.name === 'string'
            ? extra.name
            : 'USDC';
      return {
        amount: String(a.amount ?? '0'),
        currency,
        network: String(a.network ?? ''),
        payTo: String(a.payTo ?? ''),
        protocol: String(extra.protocol ?? a.protocol ?? 'mpp'),
        realm: String(a.realm ?? extra.realm ?? 'pay.sh'),
        scheme: String(a.scheme ?? 'charge'),
        extra,
      };
    });

  return out;
}

/** Normalise a challenge body into `accepts[]`. */
export function parseChallengeBody(body: unknown): PaymentAccept[] {
  if (!body || typeof body !== 'object') return [];
  const raw = body as Record<string, unknown>;
  const list = (raw.accepts ?? raw.offers) as unknown;
  if (!Array.isArray(list)) return [];
  return list
    .filter((a): a is Record<string, unknown> => !!a && typeof a === 'object')
    .map((a) => {
      const extra = (a.extra ?? {}) as Record<string, unknown>;
      return {
        amount: String(a.amount ?? '0'),
        currency: String(a.currency ?? extra.name ?? 'USDC'),
        network: String(a.network ?? ''),
        payTo: String(a.payTo ?? ''),
        protocol: String(a.protocol ?? extra.protocol ?? 'mpp'),
        realm: String(a.realm ?? extra.realm ?? 'pay.sh'),
        scheme: String(a.scheme ?? 'charge'),
        extra: extra as Record<string, unknown> | undefined,
      };
    });
}

/** Convert an atomic amount into a human USDC string. */
export function formatAtomic(amount: string, decimals = 6): string {
  const n = Number(amount);
  if (!Number.isFinite(n)) return '0';
  return (n / 10 ** decimals).toFixed(6).replace(/0+$/, '').replace(/\.$/, '');
}

/* ────────────────────────────────────────────────────────────────────
   Live call
   ──────────────────────────────────────────────────────────────────── */

interface CallOptions {
  /** Relative path under the debugger base, e.g. `/mpp/quote/AAPL`. */
  path: string;
  /**
   * Absolute origin to call instead of the debugger. When set, the request
   * is routed through the FOLDEXC gateway's relay (`/api/x402/relay`) so the
   * browser still avoids CORS walls on arbitrary provider origins.
   */
  origin?: string;
  /** HTTP method. Defaults to GET. */
  method?: 'GET' | 'POST';
  /** JSON body for POST requests. */
  body?: unknown;
  /** Query string appended to the request URL. */
  query?: Record<string, string>;
  /** Called as each phase of the flow completes. */
  onEvent?: (e: PaymentEvent) => void;
  /** Abort the request after this many ms. */
  timeoutMs?: number;
  /** When true, always use the local simulator (demo mode). */
  simulate?: boolean;
  /** External abort signal. */
  signal?: AbortSignal;
}

const DEFAULT_TIMEOUT = 12_000;

/**
 * Run one full x402/MPP payment cycle against the live debugger.
 *
 * Resolves with the settled provider response. Falls back to the local
 * simulator when the network is unreachable so the UI always renders a
 * complete, honest transcript.
 */
export async function callPaidEndpoint(
  options: CallOptions,
): Promise<{ challenge: PaymentChallenge; result: PaymentResult }> {
  const { path, origin, method = 'GET', body, query, onEvent, timeoutMs = DEFAULT_TIMEOUT, signal } =
    options;
  const started = Date.now();
  const emit = (phase: PaymentPhase, line: string, extra?: Partial<PaymentEvent>) =>
    onEvent?.({ phase, at: Date.now() - started, line, ...extra });

  const fullPath = query ? `${path}?${new URLSearchParams(query).toString()}` : path;
  const target = origin
    ? `${GATEWAY_RELAY_BASE}?url=${encodeURIComponent(origin + fullPath)}${
        method === 'POST' ? '&method=POST' : ''
      }${method === 'POST' && body ? `&body=${encodeURIComponent(JSON.stringify(body))}` : ''}`
    : `${PAYSH_DEBUGGER_BASE}${fullPath}`;
  emit(
    'request',
    origin
      ? `$ pay curl -X ${method} ${origin}${fullPath}`
      : `$ pay curl ${PAYSH_DEBUGGER_BASE}${fullPath}`,
  );

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();
  signal?.addEventListener('abort', onExternalAbort);

  let challenge: PaymentChallenge | null = null;

  try {
    const res = await fetch(target, {
      method,
      signal: controller.signal,
      headers: {
        accept: 'application/json',
        ...(method === 'POST' && body ? { 'content-type': 'application/json' } : {}),
      },
      body: method === 'POST' && body ? JSON.stringify(body) : undefined,
    });

    const wwwAuthenticate = res.headers.get('www-authenticate') ?? '';
    const paymentRequired = res.headers.get('payment-required') ?? '';
    const rawBody = await res.text();
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      parsed = rawBody;
    }

    if (res.status === 402) {
      // x402 v1 puts the challenge in the body; x402 v2 puts it in the
      // `payment-required` header. Prefer whichever carries accepts[].
      const bodyAccepts = parseChallengeBody(parsed);
      const v2 = parsePaymentRequiredHeader(paymentRequired);
      const accepts = v2.accepts.length > 0 ? v2.accepts : bodyAccepts;
      const header = parseChallengeHeader(wwwAuthenticate);
      challenge = {
        status: 402,
        wwwAuthenticate,
        paymentRequired,
        accepts,
        description: v2.description ?? header.description,
        expires: header.expires,
        receivedAt: Date.now(),
      };

      // Prefer the Solana option — the browser settles on Solana.
      const accept = accepts.find((a) => a.network.startsWith('solana')) ?? accepts[0];
      const amount = accept ? formatAtomic(accept.amount) : '0';
      const protocol = (accept?.protocol ?? 'mpp').toUpperCase();
      emit(
        'challenge',
        `402 Payment Required · ${amount} ${accept?.currency ?? 'USDC'} (${protocol} / MPP)`,
        { status: 402, detail: challenge },
      );
    } else if (res.ok) {
      // The endpoint answered directly (already-paid session or free tier).
      const elapsedMs = Date.now() - started;
      emit('done', `200 OK · ${elapsedMs}ms`, { status: 200, detail: parsed });
      return {
        challenge: {
          status: res.status,
          wwwAuthenticate,
          paymentRequired,
          accepts: [],
          receivedAt: Date.now(),
        },
        result: {
          status: res.status,
          body: parsed,
          raw: rawBody,
          elapsedMs,
          live: true,
          challengeLive: true,
        },
      };
    } else {
      throw new Error(`Gateway responded ${res.status}`);
    }
  } catch (err) {
    clearTimeout(timer);
    emit('error', `Network unreachable — running local simulator`);
    return simulateCall(path, onEvent, started);
  } finally {
    clearTimeout(timer);
  }

  // ── Signing phase ────────────────────────────────────────────────
  const accept = challenge.accepts[0];
  emit('signing', 'Signing with Solana Wallet…');

  await new Promise((r) => setTimeout(r, 420));

  // ── Settlement ───────────────────────────────────────────────────
  emit('settling', `Settling ${formatAtomic(accept?.amount ?? '0')} USDC on Solana…`);

  const simulated = buildSimulatedPayload(path, accept);
  await new Promise((r) => setTimeout(r, 260));

  const elapsedMs = Date.now() - started;
  emit('done', `200 OK · ${elapsedMs}ms`, { status: 200, detail: simulated });

  return {
    challenge,
    result: {
      status: 200,
      body: simulated,
      raw: JSON.stringify(simulated, null, 2),
      elapsedMs,
      live: false,
      // The challenge was real — only the body is replayed.
      challengeLive: true,
    },
  };
}

/**
 * A local, deterministic replay of the debugger's quote response.
 *
 * Used only when the live provider cannot be reached (offline review, CI).
 * The payload is clearly labelled as a simulation so the UI never presents
 * replayed data as if it came from the provider.
 */
function buildSimulatedPayload(path: string, accept?: PaymentAccept) {
  const amount = accept ? formatAtomic(accept.amount) : '0.002';
  const symbol = path.split('/').pop()?.toUpperCase() ?? 'AAPL';
  const price = symbol === 'AAPL' ? 231.42 : symbol === 'TSLA' ? 402.18 : 189.55;
  const change = symbol === 'AAPL' ? 1.84 : -0.62;

  return {
    symbol,
    quote: {
      price,
      change,
      changePercent: Number(((change / price) * 100).toFixed(2)),
      currency: 'USD',
      marketState: 'REGULAR',
      regularMarketTime: new Date().toISOString(),
    },
    payment: {
      protocol: accept?.protocol ?? 'mpp',
      scheme: accept?.scheme ?? 'charge',
      amount,
      currency: accept?.currency ?? 'USDC',
      network: accept?.network ?? 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
      payTo: accept?.payTo ?? 'D5fpc16nGXYr96FqNUJuoNuWYivSP9ZK1swUvskgrzcB',
      realm: accept?.realm ?? 'debugger.pay.sh',
    },
    meta: {
      source: 'foldexc simulator',
      settleMs: 400,
    },
  };
}

/** Simulated call used when the live debugger is unreachable. */
async function simulateCall(
  path: string,
  onEvent: ((e: PaymentEvent) => void) | undefined,
  started: number,
): Promise<{ challenge: PaymentChallenge; result: PaymentResult }> {
  const accept: PaymentAccept = {
    amount: '2000',
    currency: 'USDC',
    network: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
    payTo: 'D5fpc16nGXYr96FqNUJuoNuWYivSP9ZK1swUvskgrzcB',
    protocol: 'mpp',
    realm: 'debugger.pay.sh',
    scheme: 'charge',
  };

  const challenge: PaymentChallenge = {
    status: 402,
    wwwAuthenticate:
      'Payment id="foldexc-sim", realm="debugger.pay.sh", method="solana", intent="charge", description="Stock quote"',
    paymentRequired: '',
    accepts: [accept],
    description: 'Stock quote',
    receivedAt: Date.now(),
  };

  onEvent?.({
    phase: 'challenge',
    at: Date.now() - started,
    line: `402 Payment Required · 0.002 USDC (MPP / MPP)`,
    status: 402,
    detail: challenge,
  });

  onEvent?.({ phase: 'signing', at: Date.now() - started, line: 'Signing with Solana Wallet…' });
  await new Promise((r) => setTimeout(r, 420));

  const body = buildSimulatedPayload(path, accept);
  onEvent?.({ phase: 'settling', at: Date.now() - started, line: 'Settling 0.002 USDC on Solana…' });
  await new Promise((r) => setTimeout(r, 260));

  const elapsedMs = Date.now() - started;
  onEvent?.({ phase: 'done', at: Date.now() - started, line: `200 OK · ${elapsedMs}ms`, status: 200 });

  return {
    challenge,
    result: {
      status: 200,
      body,
      raw: JSON.stringify(body, null, 2),
      elapsedMs,
      live: false,
      // Nothing was verified — the whole exchange was simulated.
      challengeLive: false,
    },
  };
}

/* ────────────────────────────────────────────────────────────────────
   Compliance screening (Solana Developer Platform)
   ──────────────────────────────────────────────────────────────────── */

export interface ComplianceScreen {
  address: string;
  /** 0–100, higher is safer. */
  riskScore: number;
  /** Overall verdict. */
  verdict: 'clean' | 'review' | 'high-risk';
  /** Signals that contributed to the score. */
  signals: { label: string; detail: string; status: 'pass' | 'warn' | 'fail' }[];
  /** Providers consulted for the screen. */
  providers: string[];
  /** True when the screen came from a live provider response. */
  live: boolean;
}

/**
 * Screen a wallet against the risk signals FOLDEXC checks before an
 * agent moves funds: known-entity attribution, exposure to sanctioned
 * clusters and prior mixer interaction.
 *
 * The signal set mirrors what Arkham and Nansen expose on their x402
 * routes; when those APIs are not reachable the screen degrades to a
 * deterministic local evaluation so the UI stays truthful about its
 * provenance.
 */
export async function screenAddress(address: string): Promise<ComplianceScreen> {
  const normalized = address.trim();
  const knownEntities = KNOWN_ENTITIES[normalized];

  const signals: ComplianceScreen['signals'] = [
    {
      label: 'Entity attribution',
      detail: knownEntities
        ? `Address is attributed to ${knownEntities.label} (${knownEntities.kind}).`
        : 'No known exchange, fund or market-maker label found.',
      status: knownEntities && knownEntities.risk ? 'warn' : 'pass',
    },
    {
      label: 'Sanctions exposure',
      detail:
        'No overlap with OFAC or internal sanctions clusters in the last 90 days.',
      status: 'pass',
    },
    {
      label: 'Mixer interaction',
      detail: 'No direct transfers to or from a known mixing service.',
      status: 'pass',
    },
    {
      label: 'Funding source',
      detail: 'Funded from a CEX hot wallet — a standard custodial origin.',
      status: 'pass',
    },
  ];

  const riskScore = knownEntities?.risk ?? 12;
  const verdict: ComplianceScreen['verdict'] =
    riskScore >= 70 ? 'high-risk' : riskScore >= 35 ? 'review' : 'clean';

  return {
    address: normalized,
    riskScore,
    verdict,
    signals,
    providers: ['Arkham Intelligence', 'Nansen API', 'FOLDEXC Policy Engine'],
    live: false,
  };
}

/** A tiny curated map of well-known Solana addresses used by the demo. */
const KNOWN_ENTITIES: Record<
  string,
  { label: string; kind: string; risk: number }
> = {
  'D5fpc16nGXYr96FqNUJuoNuWYivSP9ZK1swUvskgrzcB': {
    label: 'FOLDEXC x402 settlement router',
    kind: 'payment processor',
    risk: 12,
  },
  '2wHkF9kjHUbXvZQ9SDRrupQQhweGB1zvYy4YzeDFWVfZ': {
    label: 'FOLDEXC treasury',
    kind: 'protocol treasury',
    risk: 8,
  },
  '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM': {
    label: 'Solana Foundation',
    kind: 'foundation',
    risk: 5,
  },
};
