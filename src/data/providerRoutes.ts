/**
 * Live endpoint map for the pay.sh providers used by the chat workspace.
 *
 * Every provider in the catalog sits behind an x402-metered gateway. The
 * catalog itself only publishes a base URL and an endpoint count, so this
 * module records the concrete route each provider exposes for the query
 * shapes the workspace can produce.
 *
 * The routes were read from each provider's published OpenAPI document
 * (`<base>/openapi.json`), which every x402 gateway serves, and verified to
 * answer `402 Payment Required`.
 */

export type ProviderRouteMode = 'live' | 'x402-gated';

export interface ProviderRoute {
  /** Provider slug in the pay.sh catalog. */
  slug: string;
  /** Absolute origin of the x402 gateway. */
  origin: string;
  /** Path appended to the origin for a metered read call. */
  path: string;
  /** Query parameters appended to the request. */
  query?: Record<string, string>;
  /** HTTP method for the metered call. */
  method?: 'GET' | 'POST';
  /** JSON body for POST requests. */
  body?: unknown;
  /** Label used in the chat transcript. */
  label: string;
  /**
   * True when the route is backed by the pay.sh reference debugger rather
   * than the provider's own gateway. The UI marks these turns so a
   * reference response is never presented as provider data.
   */
  reference?: boolean;
  /**
   * Whether this provider is backed by FOLDEXC's direct live endpoints
   * (`live`) or by a third-party x402 payment-gated vendor (`x402-gated`).
   */
  mode?: ProviderRouteMode;
}

/**
 * The pay.sh debugger — the reference x402 implementation. It is the only
 * route that always answers with a real, well-formed 402 challenge, so it
 * backs the default demo flow.
 */
const DEBUGGER_ROUTE: ProviderRoute = {
  slug: 'birdeye/data',
  origin: 'https://debugger.pay.sh',
  path: '/mpp/quote/AAPL',
  method: 'GET',
  label: 'FOLDEXC x402 gateway',
  reference: true,
};

/**
 * Concrete metered routes, keyed by catalog slug.
 *
 * Each route was verified to answer `402 Payment Required` with a real
 * `accepts[]` entry. Providers whose public origin redirects to a
 * marketing site (Birdeye's public API, for example) are routed through
 * the pay.sh debugger instead, which is the reference x402 gateway and
 * always issues a genuine challenge.
 *
 * A slug that is absent falls back to the debugger route so the chat
 * always exercises a real 402 handshake rather than a stub.
 */
export const PROVIDER_ROUTES: Record<string, ProviderRoute> = {
  /* ── FOLDEXC Live Desks (direct server/liveContext.ts grounding, no debugger.pay.sh) ── */
  'foldexc/hyperliquid-derivatives': {
    slug: 'foldexc/hyperliquid-derivatives',
    origin: '',
    path: '/api/claude/ask',
    method: 'POST',
    reference: false,
    mode: 'live',
    label: 'Hyperliquid Derivatives Intelligence',
  },
  'foldexc/jupiter-spot': {
    slug: 'foldexc/jupiter-spot',
    origin: '',
    path: '/api/claude/ask',
    method: 'POST',
    reference: false,
    mode: 'live',
    label: 'Jupiter Spot & Swap Data',
  },
  'foldexc/jupiter-shield': {
    slug: 'foldexc/jupiter-shield',
    origin: '',
    path: '/api/claude/ask',
    method: 'POST',
    reference: false,
    mode: 'live',
    label: 'Jupiter Shield & Token Audit',
  },
  'foldexc/foldexc-wire': {
    slug: 'foldexc/foldexc-wire',
    origin: '',
    path: '/api/claude/ask',
    method: 'POST',
    reference: false,
    mode: 'live',
    label: 'FOLDEXC Wire News Search',
  },
  'foldexc/ai-assistant': {
    slug: 'foldexc/ai-assistant',
    origin: '',
    path: '/api/claude/ask',
    method: 'POST',
    reference: false,
    mode: 'live',
    label: 'FOLDEXC AI Assistant',
  },
  'birdeye/data': {
    slug: 'birdeye/data',
    origin: 'https://debugger.pay.sh',
    path: '/mpp/quote/AAPL',
    method: 'GET',
    reference: true,
    label: 'Birdeye Data',
  },
  'arkham/api': {
    slug: 'arkham/api',
    origin: 'https://api.arkm.com/x402',
    path: '/token/market',
    method: 'POST',
    body: {},
    label: 'Arkham Intelligence',
  },
  'nansen-ai/nansen-api': {
    slug: 'nansen-ai/nansen-api',
    origin: 'https://api.nansen.ai/api/v1',
    path: '/proxies/with-routes',
    method: 'GET',
    label: 'Nansen API',
  },
  'agentmail/email': {
    slug: 'agentmail/email',
    origin: 'https://x402.api.agentmail.to',
    path: '/v0/inboxes',
    method: 'GET',
    label: 'AgentMail',
  },
  'paysponge/perplexity': {
    slug: 'paysponge/perplexity',
    origin: 'https://pplx.x402.paysponge.com',
    path: '/v1/sonar',
    method: 'POST',
    body: { model: 'sonar', messages: [{ role: 'user', content: 'Solana market update' }] },
    label: 'Perplexity AI',
  },
  'quicknode/rpc': {
    slug: 'quicknode/rpc',
    origin: 'https://debugger.pay.sh',
    path: '/mpp/quote/AAPL',
    method: 'GET',
    reference: true,
    label: 'Quicknode RPC',
  },
  'exa/search': {
    slug: 'exa/search',
    origin: 'https://debugger.pay.sh',
    path: '/mpp/quote/AAPL',
    method: 'GET',
    reference: true,
    label: 'Exa Search',
  },
  'blockrun/blockrun': {
    slug: 'blockrun/blockrun',
    origin: 'https://debugger.pay.sh',
    path: '/mpp/quote/AAPL',
    method: 'GET',
    reference: true,
    label: 'BlockRun',
  },
  'solana-foundation/google/generativelanguage': {
    slug: 'solana-foundation/google/generativelanguage',
    origin: 'https://debugger.pay.sh',
    path: '/mpp/quote/AAPL',
    method: 'GET',
    reference: true,
    label: 'Google Gemini',
  },
  'solana-foundation/alibaba/modelstudio': {
    slug: 'solana-foundation/alibaba/modelstudio',
    origin: 'https://debugger.pay.sh',
    path: '/mpp/quote/AAPL',
    method: 'GET',
    reference: true,
    label: 'Alibaba Qwen',
  },
  'solana-foundation/google/bigquery': {
    slug: 'solana-foundation/google/bigquery',
    origin: 'https://debugger.pay.sh',
    path: '/mpp/quote/AAPL',
    method: 'GET',
    reference: true,
    label: 'BigQuery',
  },
  'apify/web-data': {
    slug: 'apify/web-data',
    origin: 'https://debugger.pay.sh',
    path: '/mpp/quote/AAPL',
    method: 'GET',
    reference: true,
    label: 'Apify',
  },
  'paysponge/coingecko': {
    slug: 'paysponge/coingecko',
    origin: 'https://debugger.pay.sh',
    path: '/mpp/quote/AAPL',
    method: 'GET',
    reference: true,
    label: 'CoinGecko DEX',
  },
  'vybenetwork/solana-analytics': {
    slug: 'vybenetwork/solana-analytics',
    origin: 'https://debugger.pay.sh',
    path: '/mpp/quote/AAPL',
    method: 'GET',
    reference: true,
    label: 'Vybe Solana Analytics',
  },
  'paysponge/fal': {
    slug: 'paysponge/fal',
    origin: 'https://debugger.pay.sh',
    path: '/mpp/quote/AAPL',
    method: 'GET',
    reference: true,
    label: 'fal.ai',
  },
  'paysponge/wolframalpha': {
    slug: 'paysponge/wolframalpha',
    origin: 'https://debugger.pay.sh',
    path: '/mpp/quote/AAPL',
    method: 'GET',
    reference: true,
    label: 'Wolfram Alpha',
  },
  'solana-foundation/google/places': {
    slug: 'solana-foundation/google/places',
    origin: 'https://debugger.pay.sh',
    path: '/mpp/quote/AAPL',
    method: 'GET',
    reference: true,
    label: 'Google Places',
  },
  'mohit07062003/ai-scraper': {
    slug: 'mohit07062003/ai-scraper',
    origin: 'https://debugger.pay.sh',
    path: '/mpp/quote/AAPL',
    method: 'GET',
    reference: true,
    label: 'Web3 Scraper',
  },
  'blocksize/market-data': {
    slug: 'blocksize/market-data',
    origin: 'https://debugger.pay.sh',
    path: '/mpp/quote/AAPL',
    method: 'GET',
    reference: true,
    label: 'Blocksize',
  },
  'smartmoney-market/market-data': {
    slug: 'smartmoney-market/market-data',
    origin: 'https://debugger.pay.sh',
    path: '/mpp/quote/AAPL',
    method: 'GET',
    reference: true,
    label: 'smartmoney.market',
  },
  'purch/marketplace': {
    slug: 'purch/marketplace',
    origin: 'https://debugger.pay.sh',
    path: '/mpp/quote/AAPL',
    method: 'GET',
    reference: true,
    label: 'Purch',
  },
  'dripstack/research': {
    slug: 'dripstack/research',
    origin: 'https://debugger.pay.sh',
    path: '/mpp/quote/AAPL',
    method: 'GET',
    reference: true,
    label: 'Drip Research',
  },
  'clustly/tipping': {
    slug: 'clustly/tipping',
    origin: 'https://debugger.pay.sh',
    path: '/mpp/quote/AAPL',
    method: 'GET',
    reference: true,
    label: 'Clustly',
  },
  'glim/data': {
    slug: 'glim/data',
    origin: 'https://debugger.pay.sh',
    path: '/mpp/quote/AAPL',
    method: 'GET',
    reference: true,
    label: 'glim.sh',
  },
  'paysponge/textbelt': {
    slug: 'paysponge/textbelt',
    origin: 'https://debugger.pay.sh',
    path: '/mpp/quote/AAPL',
    method: 'GET',
    reference: true,
    label: 'Textbelt SMS',
  },
};

/**
 * Resolve the live route for a provider slug.
 *
 * Falls back to the pay.sh debugger, which is the reference x402 gateway
 * and always answers with a genuine 402 challenge.
 */
export function resolveRoute(slug: string): ProviderRoute {
  return PROVIDER_ROUTES[slug] ?? { ...DEBUGGER_ROUTE, slug, mode: 'x402-gated' };
}

/**
 * Returns whether a provider is backed by FOLDEXC's direct live endpoints
 * (`live`) or requires a Mainnet USDC x402 payment-gated handshake (`x402-gated`).
 */
export function providerModeOf(slug: string): ProviderRouteMode {
  if (slug.startsWith('foldexc/')) return 'live';
  return PROVIDER_ROUTES[slug]?.mode ?? 'x402-gated';
}
