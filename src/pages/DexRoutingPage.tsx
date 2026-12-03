import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Route, Shield, Sparkles } from 'lucide-react';
import { StandalonePageShell } from '../components/StandalonePageShell';
import { CoinLogo } from '../components/CoinLogo';
import { ProviderLogo } from '../components/ProviderLogo';

interface RouteVenue {
  name: string;
  poolType: string;
  priceImpactBps: number;
  feeBps: number;
  outputBonusPct: number;
  mevProtected: boolean;
}

const SOLANA_DEX_VENUES: RouteVenue[] = [
  {
    name: 'Jupiter Ultra Router',
    poolType: 'Multi-hop Split (Raydium + Orca + Meteora)',
    priceImpactBps: 2,
    feeBps: 0,
    outputBonusPct: 0.42,
    mevProtected: true,
  },
  {
    name: 'Raydium CLMM',
    poolType: 'Concentrated Liquidity Pool',
    priceImpactBps: 5,
    feeBps: 4,
    outputBonusPct: 0.14,
    mevProtected: true,
  },
  {
    name: 'Orca Whirlpools',
    poolType: 'Concentrated Liquidity Pool',
    priceImpactBps: 6,
    feeBps: 5,
    outputBonusPct: 0.09,
    mevProtected: true,
  },
  {
    name: 'Meteora DLMM',
    poolType: 'Dynamic Liquidity Market Maker',
    priceImpactBps: 4,
    feeBps: 3,
    outputBonusPct: 0.21,
    mevProtected: true,
  },
];

const PAIR_RATES: Record<string, { rate: number; outSymbol: string }> = {
  'USDC->SOL': { rate: 1 / 184.6, outSymbol: 'SOL' },
  'USDC->JUP': { rate: 1 / 1.184, outSymbol: 'JUP' },
  'USDC->BONK': { rate: 1 / 0.0000342, outSymbol: 'BONK' },
  'SOL->USDC': { rate: 184.6, outSymbol: 'USDC' },
};

export function DexRoutingPage() {
  const [pair, setPair] = useState<'USDC->SOL' | 'USDC->JUP' | 'USDC->BONK' | 'SOL->USDC'>('USDC->SOL');
  const [amountInput, setAmountInput] = useState('1000');

  const amount = Math.max(0, Number(amountInput) || 0);
  const meta = PAIR_RATES[pair];

  const quotes = useMemo(() => {
    return SOLANA_DEX_VENUES.map((v) => {
      const impactMultiplier = 1 - v.priceImpactBps / 10000 - v.feeBps / 10000 + v.outputBonusPct / 100;
      const estimatedOut = amount * meta.rate * impactMultiplier;
      return { ...v, estimatedOut };
    }).sort((a, b) => b.estimatedOut - a.estimatedOut);
  }, [amount, meta.rate]);

  return (
    <StandalonePageShell activeNav="routing">
      <div className="mx-auto max-w-6xl px-4 py-12 text-[#141413] sm:px-6 sm:py-16 dark:text-[#F2EFE9]">
        <div className="mb-4 flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.12em] text-[#7D786F] dark:text-[#A39E93]">
          <Link to="/" className="hover:text-[#141413] dark:hover:text-[#F2EFE9]">FOLDEXC</Link>
          <span>/</span>
          <span>Protocol</span>
          <span>/</span>
          <span className="text-[#141413] dark:text-[#F2EFE9]">DEX Routing</span>
        </div>

        <div className="mb-10 flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div className="max-w-2xl">
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
              Solana DEX Routing &amp; Jito MEV Guard
            </h1>
            <p className="mt-3 text-[15px] leading-relaxed text-[#5F5A52] dark:text-[#B6B0A4]">
              Every spot swap inside FOLDEXC routes through Jupiter Ultra across Raydium CLMM,
              Orca Whirlpools, and Meteora DLMM — with automatic priority fees and Jito bundle protection.
            </p>
          </div>
          <Link
            to="/trade"
            className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-[#141413] px-4 py-2.5 text-[13px] font-semibold text-[#F3EFE6] transition-opacity hover:opacity-90 dark:bg-[#F2EFE9] dark:text-[#161513]"
          >
            Swap in Terminal
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="mb-10 grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-[#DCD6C8] bg-[#EBE6DA] p-5 dark:border-[#2A2926] dark:bg-[#1E1D1A]">
            <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-[#7D786F] dark:text-[#A39E93]">
              <Route className="h-3.5 w-3.5 text-[#1B4D2E] dark:text-[#4ADE80]" />
              Zero Protocol Markup
            </div>
            <div className="mt-2 font-mono text-2xl font-bold">0.00%</div>
            <div className="mt-1 text-[12px] text-[#5F5A52] dark:text-[#B6B0A4]">Direct Jupiter Ultra &amp; DEX pool quotes</div>
          </div>

          <div className="rounded-xl border border-[#DCD6C8] bg-[#EBE6DA] p-5 dark:border-[#2A2926] dark:bg-[#1E1D1A]">
            <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-[#7D786F] dark:text-[#A39E93]">
              <Shield className="h-3.5 w-3.5 text-[#1B4D2E] dark:text-[#4ADE80]" />
              Sandwich Protection
            </div>
            <div className="mt-2 font-mono text-2xl font-bold">Jito Bundles</div>
            <div className="mt-1 text-[12px] text-[#5F5A52] dark:text-[#B6B0A4]">Private RPC submission via Helius</div>
          </div>

          <div className="rounded-xl border border-[#DCD6C8] bg-[#EBE6DA] p-5 dark:border-[#2A2926] dark:bg-[#1E1D1A]">
            <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-[#7D786F] dark:text-[#A39E93]">
              <Sparkles className="h-3.5 w-3.5 text-[#1B4D2E] dark:text-[#4ADE80]" />
              Liquidity Venues
            </div>
            <div className="mt-2 font-mono text-2xl font-bold">30+ Solana AMMs</div>
            <div className="mt-1 text-[12px] text-[#5F5A52] dark:text-[#B6B0A4]">Raydium, Orca, Meteora, Pump.fun</div>
          </div>
        </div>

        <div className="rounded-xl border border-[#DCD6C8] bg-[#EBE6DA] p-6 dark:border-[#2A2926] dark:bg-[#1E1D1A]">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold">Interactive Route Quote Simulator</h2>
              <p className="text-[13px] text-[#5F5A52] dark:text-[#B6B0A4]">
                Compare split-route execution across Solana liquidity pools.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div>
                <label className="mb-1 block font-mono text-[10.5px] uppercase text-[#7D786F] dark:text-[#A39E93]">
                  Pair
                </label>
                <select
                  value={pair}
                  onChange={(e) => setPair(e.target.value as typeof pair)}
                  className="rounded-lg border border-[#DCD6C8] bg-[#F3EFE6] px-3 py-2 font-mono text-[12.5px] dark:border-[#2A2926] dark:bg-[#161513]"
                >
                  <option value="USDC->SOL">USDC → SOL</option>
                  <option value="USDC->JUP">USDC → JUP</option>
                  <option value="USDC->BONK">USDC → BONK</option>
                  <option value="SOL->USDC">SOL → USDC</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block font-mono text-[10.5px] uppercase text-[#7D786F] dark:text-[#A39E93]">
                  Amount ({pair.split('->')[0]})
                </label>
                <input
                  type="number"
                  min="1"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  className="w-36 rounded-lg border border-[#DCD6C8] bg-[#F3EFE6] px-3 py-2 font-mono text-[12.5px] dark:border-[#2A2926] dark:bg-[#161513]"
                />
              </div>
            </div>
          </div>

          <div className="space-y-3">
            {quotes.map((q, idx) => (
              <div
                key={q.name}
                className={`flex flex-col justify-between gap-3 rounded-lg border p-4 sm:flex-row sm:items-center ${
                  idx === 0
                    ? 'border-[#1B4D2E] bg-[#1B4D2E]/5 dark:border-[#4ADE80]/60 dark:bg-[#4ADE80]/5'
                    : 'border-[#DCD6C8] bg-[#F3EFE6]/60 dark:border-[#2A2926] dark:bg-[#161513]/60'
                }`}
              >
                <div>
                  <div className="flex items-center gap-2">
                    <ProviderLogo provider={q.name} size={18} />
                    <span className="font-mono text-[14px] font-bold">{q.name}</span>
                    {idx === 0 && (
                      <span className="rounded bg-[#1B4D2E] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#F3EFE6] dark:bg-[#4ADE80] dark:text-[#161513]">
                        Best Route
                      </span>
                    )}
                    {q.mevProtected && (
                      <span className="inline-flex items-center gap-1 font-mono text-[10.5px] text-[#1B4D2E] dark:text-[#4ADE80]">
                        <CheckCircle2 className="h-3 w-3" />
                        Jito MEV
                      </span>
                    )}
                  </div>
                  <div className="mt-1 text-[12px] text-[#5F5A52] dark:text-[#B6B0A4]">{q.poolType}</div>
                </div>

                <div className="flex items-center gap-6 font-mono">
                  <div className="text-right">
                    <div className="text-[10.5px] uppercase text-[#7D786F] dark:text-[#A39E93]">Impact</div>
                    <div className="text-[12.5px]">{(q.priceImpactBps / 100).toFixed(2)}%</div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10.5px] uppercase text-[#7D786F] dark:text-[#A39E93]">Est. Output</div>
                    <div className="inline-flex items-center justify-end gap-1.5 text-[14px] font-bold">
                      <CoinLogo symbol={meta.outSymbol} size={18} />
                      <span>
                        {q.estimatedOut.toLocaleString('en-US', {
                          maximumFractionDigits: meta.outSymbol === 'BONK' ? 0 : 4,
                        })}{' '}
                        {meta.outSymbol}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </StandalonePageShell>
  );
}
