import { useEffect, useState } from 'react';
import { Check, Copy, Play, Search, Sparkles } from 'lucide-react';
import { StandalonePageShell } from '../components/StandalonePageShell';
import { ProviderLogo } from '../components/ProviderLogo';
import { useWorkspace } from '../context/WorkspaceProvider';

interface SkillItem {
  id: string;
  cmd: string;
  title: string;
  category: 'Wallets & Flows' | 'Token Security' | 'Solana Perps' | 'News & Macro';
  provider: string;
  description: string;
  prompt: string;
}

const SKILLS: SkillItem[] = [
  {
    id: 'wallet',
    cmd: '/wallet',
    title: 'Solana Wallet Portfolio & Flows',
    category: 'Wallets & Flows',
    provider: 'Helius DAS',
    description: 'Scan SPL token holdings, staked SOL, and recent whale transfers for any Solana address.',
    prompt: 'Scan the SPL asset portfolio and whale flows of Solana wallet ',
  },
  {
    id: 'whales',
    cmd: '/whales',
    title: 'Whale Flow & Smart Money Attribution',
    category: 'Wallets & Flows',
    provider: 'Helius + Solscan',
    description: 'Track large SPL USDC & SOL movements across labeled smart-money wallets.',
    prompt: 'Track recent whale flows on Solana via Helius & Solscan',
  },
  {
    id: 'screen',
    cmd: '/screen',
    title: 'Wallet Risk Screening',
    category: 'Wallets & Flows',
    provider: 'RugCheck + Helius',
    description: 'Screen a Solana wallet address for risk flags, program interactions, and counterparty labels.',
    prompt: 'Screen the Solana wallet address for risk, labels, and recent interactions: ',
  },
  {
    id: 'token',
    cmd: '/token',
    title: 'Tokens.xyz & RugCheck Mint Audit',
    category: 'Token Security',
    provider: 'Tokens.xyz + RugCheck',
    description: 'Verify mint authority, freeze authority, LP lock, and top-10 holder concentration before swapping.',
    prompt: 'Analyze SOL on Solana via Tokens.xyz and check RugCheck safety score',
  },
  {
    id: 'perps',
    cmd: '/perps',
    title: 'Drift & Jupiter Perps Funding Matrix',
    category: 'Solana Perps',
    provider: 'Drift + Jupiter Perps',
    description: 'Compare 1h funding rates, open interest, and Pyth mark-index spreads across Solana Perps.',
    prompt: 'Analyze Drift Protocol and Jupiter Perps funding & OI for SOL-PERP',
  },
  {
    id: 'news',
    cmd: '/news',
    title: 'Solana Catalyst & Newswire Digest',
    category: 'News & Macro',
    provider: 'FOLDEXC Wire + Tokens.xyz',
    description: 'Summarize breaking Solana & macro headlines and assess immediate price impact.',
    prompt: 'Summarize breaking Solana news and assess its price impact',
  },
];

export default function SkillsPage() {
  const { sendToChat } = useWorkspace();
  const [query, setQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    document.title = 'Agent Skills · MCP & Slash Commands · FOLDEXC';
  }, []);

  const filtered = SKILLS.filter(
    (s) =>
      !query.trim() ||
      s.title.toLowerCase().includes(query.toLowerCase()) ||
      s.cmd.toLowerCase().includes(query.toLowerCase()) ||
      s.description.toLowerCase().includes(query.toLowerCase()),
  );

  const handleCopy = (skill: SkillItem) => {
    navigator.clipboard?.writeText(skill.prompt);
    setCopiedId(skill.id);
    setTimeout(() => setCopiedId(null), 1600);
  };

  return (
    <StandalonePageShell activeNav="skills">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-widest text-[#1B4D2E] dark:text-[#4ADE80]">
            <Sparkles className="h-3.5 w-3.5" />
            <span>MCP Skills &amp; AI Chat Presets</span>
          </div>
          <h1 className="mt-2 font-serif-display text-3xl font-normal sm:text-4xl">
            Solana Agent Skills
          </h1>
          <p className="mt-1 text-[14px] text-[#5C5951] dark:text-[#A39E93]">
            Ready-to-run slash commands and MCP skill templates for FOLDEXC AI Chat and coding agents.
          </p>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6E6A61]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search skills or /command..."
            className="h-9 w-full rounded-lg border border-[#DDD7C9] bg-[#FAF8F3] pl-8 pr-3 text-[12.5px] focus:border-[#1B4D2E] focus:outline-none dark:border-[#2A2926] dark:bg-[#1E1D1A] dark:focus:border-[#4ADE80]"
          />
        </div>
      </div>

      <div className="mt-7 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {filtered.map((s) => (
          <div
            key={s.id}
            className="flex flex-col justify-between rounded-2xl border border-[#DDD7C9] bg-[#FAF8F3] p-5 dark:border-[#2A2926] dark:bg-[#1E1D1A]"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <code className="rounded bg-[#1B4D2E]/10 px-2 py-0.5 font-mono text-[11.5px] font-bold text-[#1B4D2E] dark:bg-[#4ADE80]/15 dark:text-[#4ADE80]">
                  {s.cmd}
                </code>
                <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] text-[#6E6A61] dark:text-[#A39E93]">
                  <ProviderLogo provider={s.provider} size={14} />
                  {s.provider}
                </span>
              </div>
              <h2 className="mt-3 text-[15px] font-semibold">{s.title}</h2>
              <p className="mt-1.5 text-[13px] leading-relaxed text-[#5C5951] dark:text-[#A39E93]">
                {s.description}
              </p>
            </div>

            <div className="mt-5 flex items-center gap-2 border-t border-[#DDD7C9] pt-3.5 dark:border-[#2A2926]">
              <button
                type="button"
                onClick={() => handleCopy(s)}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#DDD7C9] py-1.5 font-mono text-[11.5px] font-medium hover:border-[#141413] dark:border-[#2A2926] dark:hover:border-[#F2EFE9]"
              >
                {copiedId === s.id ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedId === s.id ? 'Copied' : 'Copy Skill'}</span>
              </button>
              <button
                type="button"
                onClick={() => sendToChat(s.prompt)}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#1B4D2E] py-1.5 font-mono text-[11.5px] font-semibold text-[#F3EFE6] hover:opacity-90 dark:bg-[#4ADE80] dark:text-[#161513]"
              >
                <Play className="h-3 w-3" />
                <span>Run in AI Chat</span>
              </button>
            </div>
          </div>
        ))}
      </div>
    </StandalonePageShell>
  );
}
