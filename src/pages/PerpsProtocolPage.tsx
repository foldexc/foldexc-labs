import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, RefreshCw, ShieldCheck, Zap, Layers } from 'lucide-react';
import { StandalonePageShell } from '../components/StandalonePageShell';
import { CoinLogo } from '../components/CoinLogo';
import { ProviderLogo } from '../components/ProviderLogo';

interface PerpMarket {
  symbol: string;
  marketName: string;
  venue: string;
  markPrice: number;
  oraclePrice: number;
  fundingRate1h: number;
  openInterestUsd: number;
  volume24hUsd: number;
  change24hPct: number;
  maxLeverage: number;
}

const FALLBACK_PERPS: PerpMarket[] = [
  {
    symbol: 'SOL-PERP',
    marketName: 'Solana',
    venue: 'Drift Protocol',
    markPrice: 184.62,
    oraclePrice: 184.58,
    fundingRate1h: 0.0014,
    openInterestUsd: 192400000,
    volume24hUsd: 642100000,
    change24hPct: 4.82,
    maxLeverage: 50,
  },
  {
    symbol: 'BTC-PERP',
    marketName: 'Bitcoin',
    venue: 'Jupiter Perps',
    markPrice: 96420.5,
    oraclePrice: 96410.0,
    fundingRate1h: 0.0011,
    openInterestUsd: 318500000,
    volume24hUsd: 891200000,
    change24hPct: 1.94,
    maxLeverage: 100,
  },
  {
    symbol: 'ETH-PERP',
    marketName: 'Ethereum',
    venue: 'Jupiter Perps',
    markPrice: 3412.8,
    oraclePrice: 3411.9,
    fundingRate1h: 0.0009,
    openInterestUsd: 164200000,
    volume24hUsd: 418900000,
    change24hPct: 2.35,
    maxLeverage: 100,
  },
  {
    symbol: 'JUP-PERP',
    marketName: 'Jupiter',
    venue: 'Drift Protocol',
    markPrice: 1.184,
    oraclePrice: 1.183,
    fundingRate1h: 0.0021,
    openInterestUsd: 48600000,
    volume24hUsd: 129400000,
    change24hPct: 6.42,
    maxLeverage: 20,
  },
  {
    symbol: 'WIF-PERP',
    marketName: 'dogwifhat',
    venue: 'Drift Protocol',
    markPrice: 2.84,
    oraclePrice: 2.838,
    fundingRate1h: -0.0008,
    openInterestUsd: 34900000,
    volume24hUsd: 112000000,
    change24hPct: -1.42,
    maxLeverage: 20,
  },
  {
    symbol: 'BONK-PERP',
    marketName: 'Bonk',
    venue: 'Drift Protocol',
    markPrice: 0.0000342,
    oraclePrice: 0.00003418,
    fundingRate1h: 0.0018,
    openInterestUsd: 21400000,
    volume24hUsd: 78500000,
    change24hPct: 8.15,
    maxLeverage: 20,
  },
];

function formatUsdCompact(n: number) {
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  return `$${n.toFixed(2)}`;
}

function formatPrice(n: number) {
  if (n >= 1000) return `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  if (n >= 1) return `$${n.toFixed(3)}`;
  return `$${n.toFixed(7)}`;
}

export function PerpsProtocolPage() {
  const [markets, setMarkets] = useState<PerpMarket[]>(FALLBACK_PERPS);
  const [venueFilter, setVenueFilter] = useState<'ALL' | 'Drift Protocol' | 'Jupiter Perps'>('ALL');
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<string>('');

  const fetchMarkets = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/solana/perps');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.markets) && data.markets.length > 0) {
          setMarkets(data.markets);
        }
      }
    } catch {
      // Keep fallback data on transient error
    } finally {
      setLoading(false);
      setLastUpdated(new Date().toLocaleTimeString('en-US', { hour12: false }));
    }
  };

  useEffect(() => {
    fetchMarkets();
  }, []);

  const filtered = venueFilter === 'ALL' ? markets : markets.filter((m) => m.venue === venueFilter);
  const totalOi = markets.reduce((acc, m) => acc + (m.openInterestUsd || 0), 0);
  const totalVol = markets.reduce((acc, m) => acc + (m.volume24hUsd || 0), 0);

  return (
    <StandalonePageShell activeNav="perps">
      <div className="mx-auto max-w-6xl px-4 py-12 text-[#141413] sm:px-6 sm:py-16 dark:text-[#F2EFE9]">
        <div className="mb-4 flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.12em] text-[#7D786F] dark:text-[#A39E93]">
          <Link to="/" className="hover:text-[#141413] dark:hover:text-[#F2EFE9]">FOLDEXC</Link>
          <span>/</span>
          <span>Protocol</span>
          <span>/</span>
          <span className="text-[#141413] dark:text-[#F2EFE9]">Solana Perps</span>
        </div>

        <div className="mb-10 flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div className="max-w-2xl">
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
              Solana Native Perpetuals
            </h1>
            <p className="mt-3 text-[15px] leading-relaxed text-[#5F5A52] dark:text-[#B6B0A4]">
              Unified execution across Drift Protocol and Jupiter Perps on Solana mainnet.
              Non-custodial SPL USDC collateral, sub-second slot confirmation, and Pyth oracle mark pricing.
            </p>
          </div>
          <Link
            to="/trade"
            className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-[#141413] px-4 py-2.5 text-[13px] font-semibold text-[#F3EFE6] transition-opacity hover:opacity-90 dark:bg-[#F2EFE9] dark:text-[#161513]"
          >
            Open Perps Terminal
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="mb-10 grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-[#DCD6C8] bg-[#EBE6DA] p-5 dark:border-[#2A2926] dark:bg-[#1E1D1A]">
            <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-[#7D786F] dark:text-[#A39E93]">
              <Layers className="h-3.5 w-3.5 text-[#1B4D2E] dark:text-[#4ADE80]" />
              Aggregate Open Interest
            </div>
            <div className="mt-2 font-mono text-2xl font-bold">{formatUsdCompact(totalOi)}</div>
            <div className="mt-1 text-[12px] text-[#5F5A52] dark:text-[#B6B0A4]">Across Drift &amp; Jupiter Perps</div>
          </div>

          <div className="rounded-xl border border-[#DCD6C8] bg-[#EBE6DA] p-5 dark:border-[#2A2926] dark:bg-[#1E1D1A]">
            <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-[#7D786F] dark:text-[#A39E93]">
              <Zap className="h-3.5 w-3.5 text-[#1B4D2E] dark:text-[#4ADE80]" />
              24h Perps Volume
            </div>
            <div className="mt-2 font-mono text-2xl font-bold">{formatUsdCompact(totalVol)}</div>
            <div className="mt-1 text-[12px] text-[#5F5A52] dark:text-[#B6B0A4]">Settled on Solana L1 (~400ms slots)</div>
          </div>

          <div className="rounded-xl border border-[#DCD6C8] bg-[#EBE6DA] p-5 dark:border-[#2A2926] dark:bg-[#1E1D1A]">
            <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-[#7D786F] dark:text-[#A39E93]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#1B4D2E] dark:text-[#4ADE80]" />
              Collateral &amp; Custody
            </div>
            <div className="mt-2 font-mono text-2xl font-bold">100% Self-Custody</div>
            <div className="mt-1 text-[12px] text-[#5F5A52] dark:text-[#B6B0A4]">Phantom / Solflare SPL USDC margin</div>
          </div>
        </div>

        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {(['ALL', 'Drift Protocol', 'Jupiter Perps'] as const).map((v) => (
              <button
                key={v}
                onClick={() => setVenueFilter(v)}
                className={`rounded-lg border px-3 py-1.5 font-mono text-[12px] transition-colors ${
                  venueFilter === v
                    ? 'border-[#1B4D2E] bg-[#1B4D2E] text-[#F3EFE6] dark:border-[#4ADE80] dark:bg-[#4ADE80] dark:text-[#161513]'
                    : 'border-[#DCD6C8] bg-[#EBE6DA] text-[#5F5A52] hover:text-[#141413] dark:border-[#2A2926] dark:bg-[#1E1D1A] dark:text-[#B6B0A4] dark:hover:text-[#F2EFE9]'
                }`}
              >
                {v === 'ALL' ? 'All Venues' : v}
              </button>
            ))}
          </div>

          <button
            onClick={fetchMarkets}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCD6C8] bg-[#EBE6DA] px-3 py-1.5 font-mono text-[11.5px] text-[#5F5A52] hover:text-[#141413] dark:border-[#2A2926] dark:bg-[#1E1D1A] dark:text-[#B6B0A4] dark:hover:text-[#F2EFE9]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {lastUpdated ? `Updated ${lastUpdated}` : 'Refresh'}
          </button>
        </div>

        <div className="overflow-x-auto rounded-xl border border-[#DCD6C8] bg-[#EBE6DA] dark:border-[#2A2926] dark:bg-[#1E1D1A]">
          <table className="w-full min-w-[780px] border-collapse text-left">
            <thead>
              <tr className="border-b border-[#DCD6C8] font-mono text-[11px] uppercase tracking-wider text-[#7D786F] dark:border-[#2A2926] dark:text-[#A39E93]">
                <th className="px-4 py-3">Market</th>
                <th className="px-4 py-3">Venue</th>
                <th className="px-4 py-3 text-right">Mark Price</th>
                <th className="px-4 py-3 text-right">24h Change</th>
                <th className="px-4 py-3 text-right">1h Funding</th>
                <th className="px-4 py-3 text-right">Open Interest</th>
                <th className="px-4 py-3 text-right">Max Lev</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCD6C8] text-[13px] dark:divide-[#2A2926]">
              {filtered.map((m) => (
                <tr key={m.symbol} className="hover:bg-[#F3EFE6]/70 dark:hover:bg-[#161513]/60">
                  <td className="px-4 py-3.5">
                    <div className="flex items-center gap-2.5">
                      <CoinLogo symbol={m.symbol} size={22} />
                      <div>
                        <div className="font-mono font-semibold">{m.symbol}</div>
                        <div className="text-[11.5px] text-[#7D786F] dark:text-[#A39E93]">{m.marketName}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3.5">
                    <span className="inline-flex items-center gap-1.5 rounded border border-[#DCD6C8] bg-[#F3EFE6] px-2 py-0.5 font-mono text-[11px] dark:border-[#2A2926] dark:bg-[#161513]">
                      <ProviderLogo provider={m.venue} size={14} />
                      {m.venue}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono">{formatPrice(m.markPrice)}</td>
                  <td
                    className={`px-4 py-3.5 text-right font-mono ${
                      m.change24hPct >= 0
                        ? 'text-[#1B4D2E] dark:text-[#4ADE80]'
                        : 'text-[#B91C1C] dark:text-[#F87171]'
                    }`}
                  >
                    {m.change24hPct >= 0 ? '+' : ''}
                    {m.change24hPct.toFixed(2)}%
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono">
                    {m.fundingRate1h >= 0 ? '+' : ''}
                    {(m.fundingRate1h * 100).toFixed(4)}%
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono">{formatUsdCompact(m.openInterestUsd)}</td>
                  <td className="px-4 py-3.5 text-right font-mono">{m.maxLeverage}x</td>
                  <td className="px-4 py-3.5 text-right">
                    <Link
                      to={`/trade?symbol=${encodeURIComponent(m.symbol)}`}
                      className="inline-flex items-center gap-1 rounded-md border border-[#1B4D2E]/30 bg-[#1B4D2E]/10 px-2.5 py-1 font-mono text-[11.5px] font-semibold text-[#1B4D2E] hover:bg-[#1B4D2E]/20 dark:border-[#4ADE80]/30 dark:bg-[#4ADE80]/10 dark:text-[#4ADE80]"
                    >
                      Trade
                      <ArrowRight className="h-3 w-3" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </StandalonePageShell>
  );
}
