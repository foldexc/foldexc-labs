/**
 * Workspace API client.
 *
 * Talks to the FOLDEXC gateway (Express, port 8787) through the Vite
 * dev proxy. In dev the request goes to `/api/*` which Vite forwards to
 * the backend, so the browser never hits a CORS wall.
 */

import { CONFIG } from './config';

/** Base URL for the FOLDEXC gateway. */
export const GATEWAY_BASE = import.meta.env.DEV ? '/api' : (import.meta.env.VITE_GATEWAY_URL ?? '/api');

/** A settled payment receipt issued by the gateway. */
export interface Receipt {
  id: string;
  wallet: string;
  provider: string;
  providerTitle: string;
  endpoint: string;
  amountUsdc: number;
  /** The provider's own published price, before FOLDEXC's margin. */
  baseUsdc?: number;
  /** FOLDEXC's margin on top of the base price. */
  feeUsdc?: number;
  protocol: 'x402' | 'mpp';
  scheme: string;
  network: string;
  signature: string;
  settledAt: string;
  elapsedMs: number;
  status: 'settled' | 'rejected';
  prompt: string;
}

/** Wallet balance as tracked by the gateway. */
export interface Balance {
  address: string;
  usdc: number;
  spentUsdc: number;
  updatedAt: string;
  network: string;
  /** Token balances other than USDC, keyed by ticker. */
  holdings?: Record<string, number>;
}

/**
 * One executed spot swap, as recorded in the wallet's trade history.
 *
 * The shape matches the terminal's `TradeRecord`, so the Trade
 * workspace's ledger can render the fills made from the Quick Swap
 * card without a second translation layer.
 */
export interface LedgerTrade {
  id: string;
  wallet: string;
  /** Epoch millis of the fill. */
  time: number;
  symbol: string;
  side: 'buy' | 'sell';
  orderType: 'market' | 'limit' | 'smart';
  /** Units of `symbol` that changed hands. */
  size: number;
  /** The USDC price per unit at the time of the fill. */
  price: number;
  mode: 'spot' | 'perps';
  signature?: string;
  source: 'live' | 'simulated';
  route?: string[];
  fee?: number;
}

/** The response of a spot swap execution. */
export interface SwapResult {
  trade: LedgerTrade;
  balance: Balance;
  quote: {
    inAmount: number;
    outAmount: number;
    priceImpactPct: number;
    route: string[];
    source: 'live' | 'simulated';
  };
}

/** Fetch the current USDC balance for a wallet. */
export async function fetchBalance(address: string): Promise<Balance> {
  const res = await fetch(`${GATEWAY_BASE}/balance?address=${encodeURIComponent(address)}`);
  if (!res.ok) throw new Error('Could not load balance');
  return (await res.json()) as Balance;
}

/** Demo top-up of USDC. */
export async function topUpBalance(address: string, amount = 50): Promise<Balance> {
  const res = await fetch(`${GATEWAY_BASE}/balance/topup`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ address, amount }),
  });
  if (!res.ok) throw new Error('Top-up failed');
  return (await res.json()) as Balance;
}

/** Settle a metered chat call: debits the wallet and issues a receipt. */
export async function settleCall(params: {
  address: string;
  provider: string;
  amountUsdc: number;
  /** The provider's own published price, before FOLDEXC's margin. */
  baseUsdc?: number;
  /** FOLDEXC's margin on top of the base price. */
  feeUsdc?: number;
  elapsedMs: number;
  prompt: string;
  signature?: string;
}): Promise<{ receipt: Receipt; balance: Balance }> {
  const res = await fetch(`${GATEWAY_BASE}/chat/settle`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(params),
  });
  const json = await res.json();
  if (!res.ok) {
    const err = new Error(json?.message ?? 'Payment could not be settled') as Error & {
      status?: number;
    };
    err.status = res.status;
    throw err;
  }
  return json as { receipt: Receipt; balance: Balance };
}

/** Recent receipts for a wallet. */
export async function fetchReceipts(address: string): Promise<Receipt[]> {
  const res = await fetch(
    `${GATEWAY_BASE}/chat/history?address=${encodeURIComponent(address)}`,
  );
  if (!res.ok) return [];
  const json = await res.json();
  return (json.receipts ?? []) as Receipt[];
}

/** Explorer link for a transaction signature. */
export function receiptExplorerUrl(signature: string): string {
  const cluster = CONFIG.network === 'mainnet-beta' ? '' : `?cluster=${CONFIG.network}`;
  return `https://explorer.solana.com/tx/${signature}${cluster}`;
}

/* ────────────────────────────────────────────────────────────────────
   Market analysis
   ──────────────────────────────────────────────────────────────────── */

/** One section of the analysis brief. */
export interface AnalysisSection {
  title: string;
  bullets: string[];
}

/** A token the analysis touched. */
export interface AnalysisToken {
  symbol: string;
  name: string;
  rank: number;
  price: number;
  change24h: number;
  marketCap: number;
  volume24h: number;
}

/** The structured market analysis. */
export interface MarketAnalysis {
  summary: string;
  headline: string;
  sections: AnalysisSection[];
  tokens: AnalysisToken[];
  routing: {
    via: string[];
    fee: string;
    settledOn: string;
  };
}

/** The analysis payload, with the rendered markdown answer. */
export interface MarketAnalysisResponse {
  source: string;
  analysis: MarketAnalysis;
  /** The answer text, ready to stream into the transcript. */
  answer: string;
}

/**
 * Ask the gateway to analyse a headline against the live market.
 *
 * The gateway synthesises the brief from the eqn.news feed and market
 * snapshot, so the answer is about the crypto market — not a canned
 * quote from a stock ticker.
 */
export async function fetchMarketAnalysis(
  headline: string,
  symbols: string[] = [],
): Promise<MarketAnalysisResponse> {
  const res = await fetch(`${GATEWAY_BASE}/analysis`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ headline, symbols }),
  });
  if (!res.ok) throw new Error('Could not analyse this headline');
  return (await res.json()) as MarketAnalysisResponse;
}

/* ────────────────────────────────────────────────────────────────────
   Spot swaps
   ──────────────────────────────────────────────────────────────────── */

/**
 * Execute a spot swap for a wallet.
 *
 * The gateway quotes it live through Jupiter, moves the wallet's
 * balances and appends the fill to the wallet's trade history.
 */
export async function executeSpotSwap(params: {
  address: string;
  symbol: string;
  amount: number;
  side?: 'buy' | 'sell';
  slippageBps?: number;
}): Promise<SwapResult> {
  const res = await fetch(`${GATEWAY_BASE}/terminal/swap`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(params),
  });
  const json = await res.json();
  if (!res.ok) {
    const err = new Error(json?.message ?? 'The swap could not be executed') as Error & {
      status?: number;
    };
    err.status = res.status;
    throw err;
  }
  return json as SwapResult;
}

/** A wallet's trade history, newest first. */
export async function fetchTradeHistory(address: string): Promise<LedgerTrade[]> {
  try {
    const res = await fetch(`${GATEWAY_BASE}/terminal/trades?address=${encodeURIComponent(address)}`);
    if (!res.ok) return [];
    const json = (await res.json()) as { trades?: LedgerTrade[] };
    return json.trades ?? [];
  } catch {
    return [];
  }
}
