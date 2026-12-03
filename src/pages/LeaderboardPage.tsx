import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Trophy } from 'lucide-react';
import { StandalonePageShell } from '../components/StandalonePageShell';

type BoardTab = 'traders' | 'agents' | 'endpoints';

const TRADERS = [
  { rank: 1, wallet: '7xKp...9mQ2', pair: 'SOL-PERP', volume: '$14.8M', pnl: '+$184,210', roi: '+142.4%' },
  { rank: 2, wallet: '4rVn...3aZx', pair: 'JUP-PERP', volume: '$9.2M', pnl: '+$112,450', roi: '+98.1%' },
  { rank: 3, wallet: '9cMw...8pLk', pair: 'SOL-PERP', volume: '$7.6M', pnl: '+$89,300', roi: '+76.5%' },
  { rank: 4, wallet: '2fRt...5vBn', pair: 'PYTH-PERP', volume: '$5.1M', pnl: '+$64,120', roi: '+61.8%' },
  { rank: 5, wallet: '6hYs...1dWq', pair: 'WIF-PERP', volume: '$4.3M', pnl: '+$51,980', roi: '+54.2%' },
];

const AGENTS = [
  { rank: 1, name: 'agent:solana-alpha', client: 'Claude Code', calls: '48,920', spend: '$39.14 USDC', avgMs: '42ms' },
  { rank: 2, name: 'agent:drift-desk', client: 'Cursor', calls: '36,410', spend: '$29.12 USDC', avgMs: '38ms' },
  { rank: 3, name: 'agent:helius-watch', client: 'Codex', calls: '27,805', spend: '$19.46 USDC', avgMs: '45ms' },
  { rank: 4, name: 'agent:jito-arb', client: 'OpenCode', calls: '21,190', spend: '$14.83 USDC', avgMs: '29ms' },
];

const ENDPOINTS = [
  { rank: 1, id: 'jupiter.quote.v6', provider: 'Jupiter Ultra', calls: '112,400', price: 'Free', latency: '28ms' },
  { rank: 2, id: 'drift.markets.stats', provider: 'Drift Protocol', calls: '84,210', price: '$0.0005', latency: '41ms' },
  { rank: 3, id: 'tokens_xyz.v1.curated', provider: 'Tokens.xyz', calls: '67,900', price: 'Free', latency: '34ms' },
  { rank: 4, id: 'pyth.hermes.latest', provider: 'Pyth Network', calls: '59,320', price: '$0.0004', latency: '19ms' },
  { rank: 5, id: 'helius.das.holders', provider: 'Helius RPC', calls: '44,180', price: '$0.0007', latency: '52ms' },
];

export default function LeaderboardPage() {
  const [tab, setTab] = useState<BoardTab>('traders');
  const [tf, setTf] = useState<'24H' | '7D' | '30D'>('7D');

  useEffect(() => {
    document.title = 'Leaderboard · Solana Traders & AI Agents · FOLDEXC';
  }, []);

  return (
    <StandalonePageShell activeNav="leaderboard">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-widest text-[#1B4D2E] dark:text-[#4ADE80]">
            <Trophy className="h-3.5 w-3.5" />
            <span>Solana Mainnet &amp; x402 Telemetry</span>
          </div>
          <h1 className="mt-2 font-serif-display text-3xl font-normal sm:text-4xl">
            FOLDEXC Leaderboard
          </h1>
          <p className="mt-1 text-[14px] text-[#5C5951] dark:text-[#A39E93]">
            Top Solana Perps traders, autonomous AI agents, and highest-volume x402 MCP endpoints.
          </p>
        </div>

        <div className="flex gap-1.5 font-mono text-[11.5px]">
          {(['24H', '7D', '30D'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTf(t)}
              className={`rounded-lg border px-3 py-1.5 font-semibold ${
                tf === t
                  ? 'border-[#1B4D2E] bg-[#1B4D2E] text-[#F3EFE6] dark:border-[#4ADE80] dark:bg-[#4ADE80] dark:text-[#161513]'
                  : 'border-[#DDD7C9] text-[#5C5951] dark:border-[#2A2926] dark:text-[#A39E93]'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {/* Category Tabs */}
      <div className="mt-6 flex flex-wrap gap-2">
        {[
          { id: 'traders', label: 'Top Solana Traders' },
          { id: 'agents', label: 'Top AI Agents' },
          { id: 'endpoints', label: 'Top x402 Endpoints' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id as BoardTab)}
            className={`rounded-full border px-4 py-1.5 text-[12.5px] font-medium ${
              tab === item.id
                ? 'border-[#141413] bg-[#141413] text-[#F3EFE6] dark:border-[#F2EFE9] dark:bg-[#F2EFE9] dark:text-[#161513]'
                : 'border-[#DDD7C9] text-[#5C5951] dark:border-[#2A2926] dark:text-[#A39E93]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Table */}
      <div className="mt-5 overflow-hidden rounded-2xl border border-[#DDD7C9] bg-[#FAF8F3] dark:border-[#2A2926] dark:bg-[#1E1D1A]">
        <div className="overflow-x-auto">
          {tab === 'traders' && (
            <table className="w-full text-left font-mono text-[12.5px]">
              <thead>
                <tr className="border-b border-[#DDD7C9] text-[11px] uppercase text-[#6E6A61] dark:border-[#2A2926] dark:text-[#A39E93]">
                  <th className="px-5 py-3">Rank</th>
                  <th className="px-5 py-3">Solana Wallet</th>
                  <th className="px-5 py-3">Primary Pair</th>
                  <th className="px-5 py-3 text-right">{tf} Volume</th>
                  <th className="px-5 py-3 text-right">{tf} PnL</th>
                  <th className="px-5 py-3 text-right">ROI</th>
                </tr>
              </thead>
              <tbody>
                {TRADERS.map((r) => (
                  <tr key={r.rank} className="border-b border-[#DDD7C9]/60 last:border-0 dark:border-[#2A2926]/60">
                    <td className="px-5 py-3.5 font-bold">#{r.rank}</td>
                    <td className="px-5 py-3.5">{r.wallet}</td>
                    <td className="px-5 py-3.5">
                      <Link to="/trade" className="text-[#1B4D2E] hover:underline dark:text-[#4ADE80]">
                        {r.pair}
                      </Link>
                    </td>
                    <td className="px-5 py-3.5 text-right">{r.volume}</td>
                    <td className="px-5 py-3.5 text-right font-semibold text-[#1B4D2E] dark:text-[#4ADE80]">{r.pnl}</td>
                    <td className="px-5 py-3.5 text-right text-[#1B4D2E] dark:text-[#4ADE80]">{r.roi}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'agents' && (
            <table className="w-full text-left font-mono text-[12.5px]">
              <thead>
                <tr className="border-b border-[#DDD7C9] text-[11px] uppercase text-[#6E6A61] dark:border-[#2A2926] dark:text-[#A39E93]">
                  <th className="px-5 py-3">Rank</th>
                  <th className="px-5 py-3">Agent Identity</th>
                  <th className="px-5 py-3">Client</th>
                  <th className="px-5 py-3 text-right">{tf} x402 Calls</th>
                  <th className="px-5 py-3 text-right">SPL USDC Spent</th>
                  <th className="px-5 py-3 text-right">Avg Latency</th>
                </tr>
              </thead>
              <tbody>
                {AGENTS.map((r) => (
                  <tr key={r.rank} className="border-b border-[#DDD7C9]/60 last:border-0 dark:border-[#2A2926]/60">
                    <td className="px-5 py-3.5 font-bold">#{r.rank}</td>
                    <td className="px-5 py-3.5 font-semibold">{r.name}</td>
                    <td className="px-5 py-3.5 text-[#6E6A61] dark:text-[#A39E93]">{r.client}</td>
                    <td className="px-5 py-3.5 text-right">{r.calls}</td>
                    <td className="px-5 py-3.5 text-right text-[#1B4D2E] dark:text-[#4ADE80]">{r.spend}</td>
                    <td className="px-5 py-3.5 text-right">{r.avgMs}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'endpoints' && (
            <table className="w-full text-left font-mono text-[12.5px]">
              <thead>
                <tr className="border-b border-[#DDD7C9] text-[11px] uppercase text-[#6E6A61] dark:border-[#2A2926] dark:text-[#A39E93]">
                  <th className="px-5 py-3">Rank</th>
                  <th className="px-5 py-3">Endpoint</th>
                  <th className="px-5 py-3">Solana Provider</th>
                  <th className="px-5 py-3 text-right">{tf} Calls</th>
                  <th className="px-5 py-3 text-right">Price / Call</th>
                  <th className="px-5 py-3 text-right">P50 Latency</th>
                </tr>
              </thead>
              <tbody>
                {ENDPOINTS.map((r) => (
                  <tr key={r.rank} className="border-b border-[#DDD7C9]/60 last:border-0 dark:border-[#2A2926]/60">
                    <td className="px-5 py-3.5 font-bold">#{r.rank}</td>
                    <td className="px-5 py-3.5 font-semibold">{r.id}</td>
                    <td className="px-5 py-3.5 text-[#6E6A61] dark:text-[#A39E93]">{r.provider}</td>
                    <td className="px-5 py-3.5 text-right">{r.calls}</td>
                    <td className="px-5 py-3.5 text-right text-[#1B4D2E] dark:text-[#4ADE80]">{r.price}</td>
                    <td className="px-5 py-3.5 text-right">{r.latency}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </StandalonePageShell>
  );
}
