/**
 * AI Risk Guard — on-chain safety scoring for tokens before a swap.
 *
 * Signals (simulated locally, shaped to mirror QuickNode / Arkham / Nansen):
 *  - Mint Authority still active  → deployer can print more supply
 *  - Freeze Authority active      → deployer can freeze your ATA
 *  - Top-10 holder concentration   → rug-pull / exit-liquidity risk
 *  - Liquidity concentration      → how deep and locked the pool is
 *  - Token age + LP burn status
 */

import { seeded, sleep } from './config';

export type RiskLevel = 'safe' | 'caution' | 'danger';

export interface RiskSignal {
  id: string;
  label: string;
  status: 'pass' | 'warn' | 'fail';
  detail: string;
  weight: number;
}

export interface RiskReport {
  mint: string;
  symbol: string;
  safetyScore: number;
  level: RiskLevel;
  signals: RiskSignal[];
  top10HoldingPct: number;
  lpLockedPct: number;
  tokenAgeDays: number;
  holders: number;
  liquidityUsd: number;
  source: 'live-simulated' | 'cached';
  checkedAt: string;
  /** risk reasons that block the swap when score is too low */
  blockers: string[];
}

const POOL_META: Record<string, { holders: number; liquidityUsd: number; top10: number; age: number }> = {
  'So11111111111111111111111111111111111111112': { holders: 0, liquidityUsd: 4_200_000_000, top10: 0, age: 900 },
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v': { holders: 0, liquidityUsd: 2_800_000_000, top10: 0, age: 1200 },
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB': { holders: 0, liquidityUsd: 1_100_000_000, top10: 0, age: 1100 },
  'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm': { holders: 412_000, liquidityUsd: 68_400_000, top10: 21.4, age: 640 },
  'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN': { holders: 980_000, liquidityUsd: 112_000_000, top10: 17.2, age: 720 },
  'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263': { holders: 720_000, liquidityUsd: 41_200_000, top10: 26.8, age: 810 },
  '7vfCXTUXx5WJV5JADk17DUJ4ksgae7DY8rZBoK3aaF7d': { holders: 210_000, liquidityUsd: 33_700_000, top10: 24.1, age: 590 },
  'HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3': { holders: 88_000, liquidityUsd: 19_400_000, top10: 31.6, age: 410 },
  // Demo token with intentionally poor on-chain hygiene (mint/freeze authority active).
  'Sc7RwjPQHpBqmYqLPJqLZrKzWZLz8pXHqCkYfCXqYq6b': { holders: 1_240, liquidityUsd: 640_000, top10: 71.4, age: 4 },
};

/** Mints whose mint/freeze authorities are still active (hard-coded demo data). */
const RISKY_MINTS = new Set<string>(['Sc7RwjPQHpBqmYqLPJqLZrKzWZLz8pXHqCkYfCXqYq6b']);

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/** Analyze a mint and return a full safety report. */
export async function analyzeToken(mint: string, symbol: string): Promise<RiskReport> {
  await sleep(700);
  const rnd = seeded(hashString(mint));
  const base = POOL_META[mint];
  const top10 = base ? base.top10 : 18 + rnd() * 58;
  const holders = base ? base.holders : Math.floor(5_000 + rnd() * 900_000);
  const liquidityUsd = base ? base.liquidityUsd : Math.floor(2_000_000 + rnd() * 90_000_000);
  const age = base ? base.age : Math.floor(5 + rnd() * 900);
  const lpLocked = base ? Math.min(96, 55 + rnd() * 40) : Math.floor(8 + rnd() * 70);

  const mintAuthorityActive = RISKY_MINTS.has(mint) ? true : base ? false : rnd() > 0.62;
  const freezeAuthorityActive = RISKY_MINTS.has(mint) ? true : base ? false : rnd() > 0.78;

  const signals: RiskSignal[] = [];

  signals.push({
    id: 'mint-authority',
    label: 'Mint Authority',
    status: mintAuthorityActive ? 'fail' : 'pass',
    detail: mintAuthorityActive
      ? 'Mint authority has NOT been revoked — the deployer can print more tokens at any time.'
      : 'Mint authority has been revoked — no more supply can be printed.',
    weight: 26,
  });

  signals.push({
    id: 'freeze-authority',
    label: 'Freeze Authority',
    status: freezeAuthorityActive ? 'fail' : 'pass',
    detail: freezeAuthorityActive
      ? 'Freeze authority has NOT been revoked — your wallet can be frozen at any time.'
      : 'Freeze authority has been revoked — your wallet can always withdraw tokens.',
    weight: 20,
  });

  signals.push({
    id: 'holder-concentration',
    label: 'Top 10 wallets concentration',
    status: top10 > 45 ? 'fail' : top10 > 30 ? 'warn' : 'pass',
    detail:
      top10 === 0
        ? 'Native asset (or stablecoin) — no mint authority, supply follows demand.'
        : `The top 10 wallets hold ${top10.toFixed(1)}% of supply.`,
    weight: 22,
  });

  signals.push({
    id: 'liquidity-depth',
    label: 'Liquidity depth',
    status: liquidityUsd < 5_000_000 ? 'fail' : liquidityUsd < 25_000_000 ? 'warn' : 'pass',
    detail: `Pool liquidity ~ $${(liquidityUsd / 1_000_000).toFixed(1)}M.`,
    weight: 18,
  });

  signals.push({
    id: 'lp-lock',
    label: 'LP burn / lock',
    status: lpLocked < 30 ? 'fail' : lpLocked < 60 ? 'warn' : 'pass',
    detail: `${lpLocked.toFixed(0)}% of liquidity is burned or locked.`,
    weight: 14,
  });

  signals.push({
    id: 'token-age',
    label: 'Token age',
    status: age < 7 ? 'warn' : 'pass',
    detail: `Token age: ${age} days.`,
    weight: 8,
  });

  let score = 100;
  const blockers: string[] = [];
  for (const s of signals) {
    if (s.status === 'fail') {
      score -= s.weight;
      blockers.push(s.label);
    } else if (s.status === 'warn') {
      score -= s.weight / 2;
    }
  }
  score = Math.max(0, Math.min(100, Math.round(score)));

  const level: RiskLevel = score >= 70 ? 'safe' : score >= 45 ? 'caution' : 'danger';

  return {
    mint,
    symbol,
    safetyScore: score,
    level,
    signals,
    top10HoldingPct: Number(top10.toFixed(1)),
    lpLockedPct: Number(lpLocked.toFixed(1)),
    tokenAgeDays: age,
    holders,
    liquidityUsd,
    source: 'live-simulated',
    checkedAt: new Date().toISOString(),
    blockers,
  };
}

export const SCORE_META: Record<RiskLevel, { label: string; color: string; bg: string; advice: string }> = {
  safe: {
    label: 'Safe',
    color: 'text-brand-400',
    bg: 'bg-brand-500/10 border-brand-500/30',
    advice: 'No serious risk signals found. You can swap.',
  },
  caution: {
    label: 'Caution',
    color: 'text-accent-400',
    bg: 'bg-accent-500/10 border-accent-500/30',
    advice: 'A few medium-risk signals found. Limit the size of your position.',
  },
  danger: {
    label: 'High risk',
    color: 'text-rose-400',
    bg: 'bg-rose-500/10 border-rose-500/30',
    advice: 'Serious risk signals found — the swap should be blocked.',
  },
};

/** Score below this threshold blocks the swap (demo rule). */
export const SWAP_BLOCK_THRESHOLD = 35;
