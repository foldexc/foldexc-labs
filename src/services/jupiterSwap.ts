/**
 * Jupiter Swap integration (public Quote API) with a graceful simulated
 * fallback so the Safe Swap demo always works, even offline.
 */

import { CONFIG, JUPITER_API_BASE, seeded, sleep } from './config';
import { TOKENS, TokenInfo, tokenByMint, tokenBySymbol } from './jupiterTokens';

export interface SwapQuote {
  inputMint: string;
  outputMint: string;
  inAmount: string;
  outAmount: string;
  priceImpactPct: number;
  slippageBps: number;
  route: string[];
  estimatedUsd: number;
  live: boolean;
  simulated: boolean;
  error?: string;
}

export interface SwapExecution {
  signature: string;
  explorerUrl: string;
  quote: SwapQuote;
  demo: boolean;
}

function simulateQuote(
  inputMint: string,
  outputMint: string,
  amountRaw: bigint,
  slippageBps: number,
): SwapQuote {
  const inTok = tokenByMint(inputMint) ?? TOKENS[0];
  const outTok = tokenByMint(outputMint) ?? TOKENS[1];
  const rnd = seeded(
    Number(amountRaw.toString().slice(-8)) + inTok.symbol.length * 31 + outTok.symbol.length,
  );
  const inUnits = Number(amountRaw) / 10 ** inTok.decimals;
  const inUsd = inUnits * inTok.usdPrice;
  const impact = 0.0004 + rnd() * 0.012;
  const outUsd = inUsd * (1 - impact);
  const outUnits = outUsd / outTok.usdPrice;
  const outRaw = BigInt(Math.round(outUnits * 10 ** outTok.decimals));
  const routes = ['Jupiter', 'Orca', 'Raydium', 'Meteora'].filter(() => rnd() > 0.45);
  return {
    inputMint,
    outputMint,
    inAmount: amountRaw.toString(),
    outAmount: outRaw.toString(),
    priceImpactPct: impact * 100,
    slippageBps,
    route: routes.length ? routes : ['Jupiter'],
    estimatedUsd: outUsd,
    live: false,
    simulated: true,
  };
}

/**
 * Fetch a quote from Jupiter's lite quote API. Falls back to a deterministic
 * simulation when the network is unavailable (common in offline reviews).
 */
export async function getQuote(
  inputMint: string,
  outputMint: string,
  amountRaw: bigint,
  slippageBps = 50,
): Promise<SwapQuote> {
  try {
    const url = `${JUPITER_API_BASE}/swap/v1/quote?inputMint=${inputMint}&outputMint=${outputMint}&amount=${amountRaw.toString()}&slippageBps=${slippageBps}`;    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 7000);
    const res = await fetch(url, { signal: ctrl.signal, headers: { accept: 'application/json' } });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`Jupiter ${res.status}`);
    const data = await res.json();
    const inTok = tokenByMint(inputMint);
    const outTok = tokenByMint(outputMint);
    const inUnits = Number(data.inAmount) / 10 ** (inTok?.decimals ?? 6);
    const outUnits = Number(data.outAmount) / 10 ** (outTok?.decimals ?? 6);
    const route = (data.routePlan?.[0]?.swapInfo ?? [])
      .map((s: { label?: string }) => s.label)
      .filter(Boolean) as string[];
    return {
      inputMint,
      outputMint,
      inAmount: data.inAmount,
      outAmount: data.outAmount,
      priceImpactPct: Number(data.priceImpactPct ?? 0) * 100,
      slippageBps,
      route: route.length ? route : ['Jupiter'],
      estimatedUsd: outUnits * (outTok?.usdPrice ?? 0),
      live: true,
      simulated: false,
    };
  } catch (err) {
    const q = simulateQuote(inputMint, outputMint, amountRaw, slippageBps);
    q.error = (err as Error).message;
    return q;
  }
}

/** Execute the swap. Demo mode returns a fabricated signature. */
export async function executeSwap(quote: SwapQuote): Promise<SwapExecution> {
  if (CONFIG.demoMode) {
    await sleep(1600);
    const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
    let sig = '';
    for (let i = 0; i < 88; i += 1) sig += alphabet[Math.floor(Math.random() * alphabet.length)];
    return {
      signature: sig,
      explorerUrl: `https://explorer.solana.com/tx/${sig}?cluster=${CONFIG.network}`,
      quote,
      demo: true,
    };
  }
  throw new Error(
    'Live swap execution requires a real Solana wallet. Enable Demo Mode (VITE_DEMO_MODE=true) to try the full flow.',
  );
}

export function amountToRaw(amount: number, token: TokenInfo): bigint {
  return BigInt(Math.round(amount * 10 ** token.decimals));
}

export function rawToAmount(raw: bigint | string, token: TokenInfo): number {
  return Number(raw) / 10 ** token.decimals;
}

export { tokenBySymbol, tokenByMint, TOKENS };
export type { TokenInfo };
