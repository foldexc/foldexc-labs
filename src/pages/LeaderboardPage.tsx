import { useEffect, useState } from 'react';
import { Trophy } from 'lucide-react';
import { CoinLogo } from '../components/CoinLogo';
import { ProviderLogo } from '../components/ProviderLogo';
import { StandalonePageShell } from '../components/StandalonePageShell';
import { getAppUrl } from '../utils/domains';

type BoardTab = 'traders' | 'agents' | 'endpoints';

const TRADERS = [
  { rank: 1, wallet: '7xKp...9mQ2', pair: 'SOL-PERP', venue: 'Drift', volume: '$14.8M', pnl: '+$184,210', winRate: '74.2%' },
  { rank: 2, wallet: '4rVn...3aZx', pair: 'JUP-PERP', venue: 'Jupiter Perps', volume: '$9.2M', pnl: '+$112,450', winRate: '69.8%' },
  { rank: 3, wallet: '9cMw...8pLk', pair: 'SOL-PERP', venue: 'Drift', volume: '$7.6M', pnl: '+$89,300', winRate: '67.5%' },
  { rank: 4, wallet: '2fRt...5vBn', pair: 'PYTH-PERP', venue: 'Drift', volume: '$5.1M', pnl: '+$64,120', winRate: '64.1%' },
  { rank: 5, wallet: '6hYs...1dWq', pair: 'WIF-PERP', venue: 'Jupiter Perps', volume: '$4.3M', pnl: '+$51,980', winRate: '61.9%' },
  { rank: 6, wallet: '3nQv...7tLp', pair: 'BONK-PERP', venue: 'Drift', volume: '$3.7M', pnl: '+$43,640', winRate: '59.4%' },
  { rank: 7, wallet: '8bWz...2kRm', pair: 'JTO-PERP', venue: 'Drift', volume: '$2.9M', pnl: '+$34,810', winRate: '58.0%' },
];

const AGENTS = [
  { rank: 1, name: 'agent:solana-alpha', client: 'Claude Code', venue: 'Drift', calls: '48,920', spend: '$39.14 USDC', avgMs: '42ms' },
  { rank: 2, name: 'agent:drift-desk', client: 'Cursor', venue: 'Jupiter Perps', calls: '36,410', spend: '$29.12 USDC', avgMs: '38ms' },
  { rank: 3, name: 'agent:helius-watch', client: 'Codex', venue: 'Solana', calls: '27,805', spend: '$19.46 USDC', avgMs: '45ms' },
  { rank: 4, name: 'agent:jito-arb', client: 'OpenCode', venue: 'x402 MCP', calls: '21,190', spend: '$14.83 USDC', avgMs: '29ms' },
];

const ENDPOINTS = [
  { rank: 1, id: 'jupiter.quote.v6', provider: 'Jupiter Ultra', venue: 'Solana', calls: '112,400', price: 'Free', latency: '28ms' },
  { rank: 2, id: 'drift.markets.stats', provider: 'Drift Protocol', venue: 'Drift', calls: '84,210', price: '$0.0005', latency: '41ms' },
  { rank: 3, id: 'tokens_xyz.v1.curated', provider: 'Tokens.xyz', venue: 'Solana', calls: '67,900', price: 'Free', latency: '34ms' },
  { rank: 4, id: 'pyth.hermes.latest', provider: 'Pyth Network', venue: 'Pyth', calls: '59,320', price: '$0.0004', latency: '19ms' },
  { rank: 5, id: 'helius.das.holders', provider: 'Helius RPC', venue: 'Helius', calls: '44,180', price: '$0.0007', latency: '52ms' },
  { rank: 6, id: 'foldexc.mcp.tools', provider: 'x402 MCP', venue: 'x402 MCP', calls: '38,640', price: 'Free', latency: '24ms' },
];

export default function LeaderboardPage() {
  const [tab, setTab] = useState<BoardTab>('traders');
  const [tf, setTf] = useState<'24H' | '7D' | '30D'>('7D');

  useEffect(() => {
    const label =
      tab === 'traders' ? 'Top Solana Traders' : tab === 'agents' ? 'Top AI Agents' : 'Top x402 Endpoints';
    document.title = `${label} (${tf}) · Leaderboard · FOLDEXC`;
  }, [tab, tf]);

  return (
    <StandalonePageShell activeNav="leaderboard">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-widest text-[#1B4D2E] dark:text-[#4ADE80]">
            <Trophy className="h-3.5 w-3.5" />
            <span>Solana Mainnet &amp; x402 Telemetry</span>
          </div>
          <h1 className="font-editorial mt-2 text-3xl font-normal tracking-tight text-[#161513] sm:text-4xl dark:text-[#F2EFE9]">
            FOLDEXC Leaderboard
          </h1>
          <p className="mt-1.5 text-[14.5px] leading-relaxed text-[#5C5951] dark:text-[#A39E93]">
            Top Solana Perps traders, autonomous AI agents, and highest-volume x402 MCP endpoints.
          </p>
        </div>

        <div className="flex shrink-0 gap-1.5 font-mono text-[11.5px]">
          {(['24H', '7D', '30D'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTf(t)}
              className={`rounded-lg border px-3 py-1.5 font-semibold transition-colors ${
                tf === t
                  ? 'border-[#1B4D2E] bg-[#E2E6DC] text-[#1B4D2E] dark:border-[#4ADE80]/60 dark:bg-[#1D2620] dark:text-[#86EFAC]'
                  : 'border-[#DCD6C8] bg-transparent text-[#5C5951] hover:text-[#161513] dark:border-[#2A2926] dark:text-[#A39E93] dark:hover:text-[#F2EFE9]'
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
            className={`rounded-full border px-4 py-1.5 text-[12.5px] transition-colors ${
              tab === item.id
                ? 'border-[#1B4D2E] bg-[#E2E6DC] font-semibold text-[#1B4D2E] dark:border-[#4ADE80]/60 dark:bg-[#1D2620] dark:text-[#86EFAC]'
                : 'border-[#DCD6C8] bg-transparent font-medium text-[#5C5951] hover:text-[#161513] dark:border-[#2A2926] dark:text-[#A39E93] dark:hover:text-[#F2EFE9]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Responsive Table Card (#EBE6DA Light / #1E1D1A Dark, balanced widths, zero right-edge clipping) */}
      <div className="mt-6 w-full overflow-hidden rounded-2xl border border-[#DCD6C8] bg-[#EBE6DA] dark:border-[#2A2926] dark:bg-[#1E1D1A]">
        <div className="w-full overflow-x-auto">
          {tab === 'traders' && (
            <table className="w-full min-w-[680px] border-collapse text-left font-mono text-[12.5px] tabular-nums">
              <thead>
                <tr className="border-b border-[#DCD6C8] text-[11px] uppercase tracking-wider text-[#6E6A61] dark:border-[#2A2926] dark:text-[#A39E93]">
                  <th className="w-[8%] whitespace-nowrap px-4 py-3.5 sm:px-5">Rank</th>
                  <th className="w-[22%] whitespace-nowrap px-4 py-3.5 sm:px-5">Solana Wallet</th>
                  <th className="w-[24%] whitespace-nowrap px-4 py-3.5 sm:px-5">Primary Pair</th>
                  <th className="w-[16%] whitespace-nowrap px-4 py-3.5 text-right sm:px-5">{tf} Volume</th>
                  <th className="w-[16%] whitespace-nowrap px-4 py-3.5 text-right sm:px-5">{tf} PnL</th>
                  <th className="w-[14%] whitespace-nowrap px-4 py-3.5 text-right sm:px-5">Win Rate</th>
                </tr>
              </thead>
              <tbody>
                {TRADERS.map((r) => (
                  <tr
                    key={r.rank}
                    className="border-b border-[#DCD6C8]/70 last:border-0 transition-colors hover:bg-[#F3EFE6]/50 dark:border-[#2A2926]/70 dark:hover:bg-[#161513]/40"
                  >
                    <td className="whitespace-nowrap px-4 py-3.5 font-bold sm:px-5">#{r.rank}</td>
                    <td className="whitespace-nowrap px-4 py-3.5 sm:px-5">
                      <span className="inline-flex items-center gap-2">
                        <CoinLogo symbol="SOL" size={18} />
                        <span>{r.wallet}</span>
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 sm:px-5">
                      <div className="inline-flex items-center gap-2">
                        <CoinLogo symbol={r.pair} size={20} />
                        <a
                          href={getAppUrl(`/trade?symbol=${r.pair.replace('-PERP', '')}`)}
                          className="font-semibold text-[#1B4D2E] hover:underline dark:text-[#4ADE80]"
                        >
                          {r.pair}
                        </a>
                        <span className="hidden items-center gap-1 rounded border border-[#DCD6C8] bg-[#F3EFE6] px-1.5 py-0.5 text-[10px] font-medium text-[#5C5951] lg:inline-flex dark:border-[#2A2926] dark:bg-[#161513] dark:text-[#A39E93]">
                          <ProviderLogo provider={r.venue} size={12} />
                          <span>{r.venue}</span>
                        </span>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right sm:px-5">{r.volume}</td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right font-semibold text-[#1B4D2E] sm:px-5 dark:text-[#4ADE80]">
                      {r.pnl}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right font-semibold text-[#1B4D2E] sm:px-5 dark:text-[#4ADE80]">
                      {r.winRate}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'agents' && (
            <table className="w-full min-w-[680px] border-collapse text-left font-mono text-[12.5px] tabular-nums">
              <thead>
                <tr className="border-b border-[#DCD6C8] text-[11px] uppercase tracking-wider text-[#6E6A61] dark:border-[#2A2926] dark:text-[#A39E93]">
                  <th className="w-[8%] whitespace-nowrap px-4 py-3.5 sm:px-5">Rank</th>
                  <th className="w-[26%] whitespace-nowrap px-4 py-3.5 sm:px-5">Agent Identity</th>
                  <th className="w-[24%] whitespace-nowrap px-4 py-3.5 sm:px-5">Client &amp; Venue</th>
                  <th className="w-[14%] whitespace-nowrap px-4 py-3.5 text-right sm:px-5">{tf} x402 Calls</th>
                  <th className="w-[16%] whitespace-nowrap px-4 py-3.5 text-right sm:px-5">SPL USDC Spent</th>
                  <th className="w-[12%] whitespace-nowrap px-4 py-3.5 text-right sm:px-5">Avg Latency</th>
                </tr>
              </thead>
              <tbody>
                {AGENTS.map((r) => (
                  <tr
                    key={r.rank}
                    className="border-b border-[#DCD6C8]/70 last:border-0 transition-colors hover:bg-[#F3EFE6]/50 dark:border-[#2A2926]/70 dark:hover:bg-[#161513]/40"
                  >
                    <td className="whitespace-nowrap px-4 py-3.5 font-bold sm:px-5">#{r.rank}</td>
                    <td className="whitespace-nowrap px-4 py-3.5 font-semibold sm:px-5">
                      <span className="inline-flex items-center gap-2">
                        <ProviderLogo provider="x402 MCP" size={18} />
                        <span>{r.name}</span>
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 sm:px-5">
                      <div className="inline-flex items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 text-[#161513] dark:text-[#F2EFE9]">
                          <ProviderLogo provider={r.client} size={18} />
                          <span>{r.client}</span>
                        </span>
                        <span className="inline-flex items-center gap-1 rounded border border-[#DCD6C8] bg-[#F3EFE6] px-1.5 py-0.5 text-[10.5px] text-[#5C5951] dark:border-[#2A2926] dark:bg-[#161513] dark:text-[#A39E93]">
                          <ProviderLogo provider={r.venue} size={12} />
                          <span>{r.venue}</span>
                        </span>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right sm:px-5">{r.calls}</td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right font-semibold text-[#1B4D2E] sm:px-5 dark:text-[#4ADE80]">
                      <span className="inline-flex items-center justify-end gap-1.5">
                        <CoinLogo symbol="USDC" size={15} />
                        <span>{r.spend}</span>
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right sm:px-5">{r.avgMs}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'endpoints' && (
            <table className="w-full min-w-[680px] border-collapse text-left font-mono text-[12.5px] tabular-nums">
              <thead>
                <tr className="border-b border-[#DCD6C8] text-[11px] uppercase tracking-wider text-[#6E6A61] dark:border-[#2A2926] dark:text-[#A39E93]">
                  <th className="w-[8%] whitespace-nowrap px-4 py-3.5 sm:px-5">Rank</th>
                  <th className="w-[28%] whitespace-nowrap px-4 py-3.5 sm:px-5">Endpoint</th>
                  <th className="w-[24%] whitespace-nowrap px-4 py-3.5 sm:px-5">Solana Provider</th>
                  <th className="w-[14%] whitespace-nowrap px-4 py-3.5 text-right sm:px-5">{tf} Calls</th>
                  <th className="w-[14%] whitespace-nowrap px-4 py-3.5 text-right sm:px-5">Price / Call</th>
                  <th className="w-[12%] whitespace-nowrap px-4 py-3.5 text-right sm:px-5">P50 Latency</th>
                </tr>
              </thead>
              <tbody>
                {ENDPOINTS.map((r) => (
                  <tr
                    key={r.rank}
                    className="border-b border-[#DCD6C8]/70 last:border-0 transition-colors hover:bg-[#F3EFE6]/50 dark:border-[#2A2926]/70 dark:hover:bg-[#161513]/40"
                  >
                    <td className="whitespace-nowrap px-4 py-3.5 font-bold sm:px-5">#{r.rank}</td>
                    <td className="whitespace-nowrap px-4 py-3.5 font-semibold sm:px-5">{r.id}</td>
                    <td className="whitespace-nowrap px-4 py-3.5 sm:px-5">
                      <span className="inline-flex items-center gap-2 text-[#161513] dark:text-[#F2EFE9]">
                        <ProviderLogo provider={r.provider} size={20} />
                        <span>{r.provider}</span>
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right sm:px-5">{r.calls}</td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right font-semibold text-[#1B4D2E] sm:px-5 dark:text-[#4ADE80]">
                      {r.price}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right sm:px-5">{r.latency}</td>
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
