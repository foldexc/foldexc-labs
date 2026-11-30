/**
 * FOLDEXC's own live data desks.
 *
 * The pay.sh catalog carries the third-party metered APIs (Arkham,
 * Nansen, Birdeye, Exa…). FOLDEXC also runs three live desks of its
 * own, reached through the same paid-call path:
 *
 *   · **Hyperliquid Derivatives Intelligence** — the perps desk. Live
 *     mark prices, funding, open interest, the fill tape and the
 *     liquidation tape, served straight from the venue's public API.
 *   · **Jupiter Spot & Swap Data** — the spot desk. Live quotes, route
 *     quotes and swap simulation for every Solana pair.
 *   · **FOLDEXC Wire News Search** — the news desk. The FOLDEXC wire
 *     plus a semantic web sweep for breaking headlines.
 *
 * They live in their own module rather than inside the pay.sh catalog,
 * because the catalog is a verbatim snapshot of somebody else's
 * registry and must not be edited. The shape is deliberately the same
 * as a catalog entry so the router can treat them uniformly.
 */

import type { PayShProvider } from './payshCatalog';

/** The perps desk — Hyperliquid market structure, tape and liquidations. */
export const HYPERLIQUID_PROVIDER: PayShProvider = {
  fqn: 'foldexc/hyperliquid-derivatives',
  slug: 'foldexc/hyperliquid-derivatives',
  title: 'Hyperliquid Derivatives Intelligence',
  description:
    'Live Hyperliquid market data — mark prices, 24h change, open interest, funding rates, the fill tape and the liquidation tape across every listed perp.',
  useCase:
    'Use for perps and futures questions: long/short positioning, largest trades, open interest, funding rates, liquidations and Hyperliquid market structure.',
  category: 'finance',
  categoryLabel: 'CRYPTO / FINANCE',
  tone: 'brand',
  serviceUrl: 'https://api.hyperliquid.xyz',
  endpointCount: 62,
  metered: true,
  freeTier: false,
  minPriceUsd: 0.01,
  maxPriceUsd: 0.01,
  sha: 'foldexc-hyperliquid-derivatives',
};

/** The spot desk — Jupiter quotes, routes and swap simulation. */
export const JUPITER_PROVIDER: PayShProvider = {
  fqn: 'foldexc/jupiter-spot',
  slug: 'foldexc/jupiter-spot',
  title: 'Jupiter Spot & Swap Data',
  description:
    'Live Solana spot market data — token prices, 24h change, volume, liquidity depth, best swap routes and swap simulation for every listed pair.',
  useCase:
    'Use for spot price, market cap, liquidity, swap and tokenized-equity questions on Solana.',
  category: 'finance',
  categoryLabel: 'CRYPTO / FINANCE',
  tone: 'sky',
  serviceUrl: 'https://lite-api.jup.ag',
  endpointCount: 48,
  metered: true,
  freeTier: false,
  minPriceUsd: 0.01,
  maxPriceUsd: 0.01,
  sha: 'foldexc-jupiter-spot',
};

/** The news desk — the FOLDEXC wire plus a semantic web sweep. */
export const FOLDEXC_WIRE_PROVIDER: PayShProvider = {
  fqn: 'foldexc/foldexc-wire',
  slug: 'foldexc/foldexc-wire',
  title: 'FOLDEXC Wire News Search',
  description:
    'The FOLDEXC wire plus a semantic web sweep — breaking crypto headlines, exchange announcements, listing news and macro stories, each with a timestamp and source.',
  useCase:
    'Use for breaking news, headlines, exchange listings, macro stories and any "what is happening right now" question.',
  category: 'search',
  categoryLabel: 'SEARCH',
  tone: 'teal',
  serviceUrl: 'https://api.eqn.news',
  endpointCount: 24,
  metered: true,
  freeTier: false,
  minPriceUsd: 0.01,
  maxPriceUsd: 0.01,
  sha: 'foldexc-foldexc-wire',
};

/** The Jupiter Shield & Token Audit desk — pre-trade safety, mints & xStocks. */
export const JUPITER_SHIELD_PROVIDER: PayShProvider = {
  fqn: 'foldexc/jupiter-shield',
  slug: 'foldexc/jupiter-shield',
  title: 'Jupiter Shield & Token Audit',
  description:
    'Pre-trade Solana token & xStocks safety audit — live Jupiter Tokens V2 metadata, Shield risk warnings, freeze/mint authority checks, organic score and liquidity depth.',
  useCase:
    'Use for pre-trade safety checks, token audits, mint verification and tokenized equity (xStocks) issuer checks.',
  category: 'finance',
  categoryLabel: 'SECURITY / AUDIT',
  tone: 'emerald',
  serviceUrl: 'https://lite-api.jup.ag',
  endpointCount: 16,
  metered: true,
  freeTier: false,
  minPriceUsd: 0.008,
  maxPriceUsd: 0.008,
  sha: 'foldexc-jupiter-shield',
};

/** General conversational assistant — no market/news lookups or fees. */
export const FOLDEXC_ASSISTANT_PROVIDER: PayShProvider = {
  fqn: 'foldexc/ai-assistant',
  slug: 'foldexc/ai-assistant',
  title: 'FOLDEXC AI Assistant',
  description:
    'General conversational assistant for greetings, onboarding, platform help, and non-market questions without triggering live market or news lookups.',
  useCase:
    'Use for general greetings, platform questions, and conversational queries that do not involve crypto/stock tickers or market data.',
  category: 'ai',
  categoryLabel: 'AI ASSISTANT',
  tone: 'brand',
  serviceUrl: 'foldexc://assistant',
  endpointCount: 1,
  metered: false,
  freeTier: true,
  minPriceUsd: 0,
  maxPriceUsd: 0,
  sha: 'foldexc-ai-assistant',
};

/** Every FOLDEXC-operated desk, in routing order. */
export const FOLDEXC_PROVIDERS: PayShProvider[] = [
  HYPERLIQUID_PROVIDER,
  JUPITER_PROVIDER,
  JUPITER_SHIELD_PROVIDER,
  FOLDEXC_WIRE_PROVIDER,
  FOLDEXC_ASSISTANT_PROVIDER,
];

/** The slugs FOLDEXC operates itself. */
export const FOLDEXC_PROVIDER_SLUGS = new Set(FOLDEXC_PROVIDERS.map((p) => p.slug));

/**
 * The perps desk slug — the target for every derivatives question.
 */
export const PERPS_DESK = HYPERLIQUID_PROVIDER.slug;
/** The spot desk slug — the target for every spot-price question. */
export const SPOT_DESK = JUPITER_PROVIDER.slug;
/** The news desk slug — the target for every breaking-news question. */
export const NEWS_DESK = FOLDEXC_WIRE_PROVIDER.slug;
