import { CONFIG } from './config';

export interface TokenInfo {
  id: string;
  symbol: string;
  name: string;
  decimals: number;
  logoUri?: string;
  /** approximate price in USD */
  usdPrice: number;
}

export interface JupiterQuote {
  inputMint: string;
  inAmount: string;
  outputMint: string;
  outAmount: string;
  otherAmountThreshold?: string;
  swapMode: string;
  slippageBps: number;
  priceImpactPct: string;
  routePlan: { swapInfo: { label?: string; percent: number }[] }[];
  /** filled by our service */
  outToken?: TokenInfo;
  inToken?: TokenInfo;
  /** true when the quote came from the Jupiter public API */
  live: boolean;
  simulated?: boolean;
  error?: string;
}

export const TOKENS: TokenInfo[] = [
  { id: 'So11111111111111111111111111111111111111112', symbol: 'SOL', name: 'Wrapped SOL', decimals: 9, usdPrice: 231.42 },
  { id: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', symbol: 'USDC', name: 'USD Coin', decimals: 6, usdPrice: 1.0 },
  { id: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', symbol: 'USDT', name: 'Tether USD', decimals: 6, usdPrice: 1.0 },
  { id: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm', symbol: 'WIF', name: 'dogwifhat', decimals: 6, usdPrice: 2.37 },
  { id: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', symbol: 'JUP', name: 'Jupiter', decimals: 6, usdPrice: 0.98 },
  { id: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', symbol: 'BONK', name: 'Bonk', decimals: 5, usdPrice: 0.000031 },
  { id: '7vfCXTUXx5WJV5JADk17DUJ4ksgae7DY8rZBoK3aaF7d', symbol: 'PYTH', name: 'Pyth Network', decimals: 6, usdPrice: 0.42 },
  { id: 'HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3', symbol: 'PYUSD', name: 'PayPal USD', decimals: 6, usdPrice: 1.0 },
  {
    id: 'Sc7RwjPQHpBqmYqLPJqLZrKzWZLz8pXHqCkYfCXqYq6b',
    symbol: 'MOONX',
    name: 'MoonX Community',
    decimals: 6,
    usdPrice: 0.0042,
  },
];

export function tokenByMint(mint: string): TokenInfo | undefined {
  return TOKENS.find((t) => t.id === mint);
}

export function tokenBySymbol(symbol: string): TokenInfo | undefined {
  return TOKENS.find((t) => t.symbol.toLowerCase() === symbol.toLowerCase());
}
