import { useEffect, useState } from 'react';
import { Check, Code2, Copy } from 'lucide-react';
import { StandalonePageShell } from '../components/StandalonePageShell';

type ClientId = 'claude' | 'cursor' | 'codex' | 'opencode';

export default function SdkPage() {
  const [client, setClient] = useState<ClientId>('claude');
  const [network, setNetwork] = useState<'mainnet-beta' | 'devnet'>('mainnet-beta');
  const [wallet, setWallet] = useState('7pyg...D39J');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    document.title = 'MCP SDK & Client Config Generator · FOLDEXC';
  }, []);

  const jsonConfig = JSON.stringify(
    {
      mcpServers: {
        'foldexc-solana-mcp': {
          command: 'npx',
          args: ['-y', 'foldexc-mcp', '--gateway', 'https://x402.foldexc.xyz/mcp'],
          env: {
            SOLANA_NETWORK: network,
            X402_PAYER_WALLET: wallet,
          },
        },
      },
    },
    null,
    2,
  );

  const cliInstall = `npx foldexc-mcp --gateway https://x402.foldexc.xyz/mcp --network ${network}`;

  const copyConfig = () => {
    navigator.clipboard?.writeText(jsonConfig);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <StandalonePageShell activeNav="sdk">
      <div>
        <div className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-widest text-[#1B4D2E] dark:text-[#4ADE80]">
          <Code2 className="h-3.5 w-3.5" />
          <span>Solana-Native Model Context Protocol</span>
        </div>
        <h1 className="mt-2 font-serif-display text-3xl font-normal sm:text-4xl">
          FOLDEXC MCP SDK &amp; Configurator
        </h1>
        <p className="mt-1 text-[14px] text-[#5C5951] dark:text-[#A39E93]">
          Generate your MCP configuration for Claude Code, Cursor, Codex, or OpenCode in one click.
        </p>
      </div>

      <div className="mt-7 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Controls */}
        <div className="space-y-4 rounded-2xl border border-[#DDD7C9] bg-[#FAF8F3] p-5 lg:col-span-5 dark:border-[#2A2926] dark:bg-[#1E1D1A]">
          <div>
            <label className="block font-mono text-[11px] uppercase tracking-wider text-[#6E6A61] dark:text-[#A39E93]">
              AI Coding Client
            </label>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {[
                { id: 'claude', label: 'Claude Code' },
                { id: 'cursor', label: 'Cursor' },
                { id: 'codex', label: 'Codex' },
                { id: 'opencode', label: 'OpenCode' },
              ].map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setClient(c.id as ClientId)}
                  className={`rounded-lg border py-2 font-mono text-[12px] font-semibold ${
                    client === c.id
                      ? 'border-[#1B4D2E] bg-[#1B4D2E] text-[#F3EFE6] dark:border-[#4ADE80] dark:bg-[#4ADE80] dark:text-[#161513]'
                      : 'border-[#DDD7C9] text-[#5C5951] dark:border-[#2A2926] dark:text-[#A39E93]'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block font-mono text-[11px] uppercase tracking-wider text-[#6E6A61] dark:text-[#A39E93]">
              Solana Network
            </label>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {(['mainnet-beta', 'devnet'] as const).map((net) => (
                <button
                  key={net}
                  type="button"
                  onClick={() => setNetwork(net)}
                  className={`rounded-lg border py-2 font-mono text-[12px] font-semibold ${
                    network === net
                      ? 'border-[#141413] bg-[#141413] text-[#F3EFE6] dark:border-[#F2EFE9] dark:bg-[#F2EFE9] dark:text-[#161513]'
                      : 'border-[#DDD7C9] text-[#5C5951] dark:border-[#2A2926] dark:text-[#A39E93]'
                  }`}
                >
                  {net}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block font-mono text-[11px] uppercase tracking-wider text-[#6E6A61] dark:text-[#A39E93]">
              Solana Payer Wallet (SPL USDC)
            </label>
            <input
              type="text"
              value={wallet}
              onChange={(e) => setWallet(e.target.value)}
              className="mt-1.5 h-9 w-full rounded-lg border border-[#DDD7C9] bg-[#F3EFE6] px-3 font-mono text-[12.5px] dark:border-[#2A2926] dark:bg-[#161513]"
            />
          </div>
        </div>

        {/* Output JSON + CLI */}
        <div className="space-y-4 lg:col-span-7">
          <div className="rounded-2xl border border-[#2A2926] bg-[#161513] p-5 text-[#F2EFE9]">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11.5px] text-[#A39E93]">
                {client === 'cursor'
                  ? '.cursor/mcp.json'
                  : client === 'claude'
                    ? 'claude_desktop_config.json'
                    : `${client}.mcp.json`}
              </span>
              <button
                type="button"
                onClick={copyConfig}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#F2EFE9] px-3 py-1 font-mono text-[11px] font-semibold text-[#161513] hover:bg-[#4ADE80]"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copied ? 'Copied' : 'Copy JSON'}</span>
              </button>
            </div>
            <pre className="mt-3 overflow-x-auto font-mono text-[12px] leading-relaxed text-[#4ADE80]">
              {jsonConfig}
            </pre>
          </div>

          <div className="rounded-xl border border-[#DDD7C9] bg-[#FAF8F3] p-4 font-mono text-[12px] dark:border-[#2A2926] dark:bg-[#1E1D1A]">
            <div className="text-[11px] uppercase text-[#6E6A61] dark:text-[#A39E93]">
              One-line CLI Quickstart
            </div>
            <code className="mt-1.5 block text-[#1B4D2E] dark:text-[#4ADE80]">$ {cliInstall}</code>
          </div>
        </div>
      </div>
    </StandalonePageShell>
  );
}
