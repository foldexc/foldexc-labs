import { useEffect, useState } from 'react';
import { Check, Code2, Copy, Terminal } from 'lucide-react';
import { CoinLogo } from '../components/CoinLogo';
import { ProviderLogo } from '../components/ProviderLogo';
import { StandalonePageShell } from '../components/StandalonePageShell';

type ClientId = 'claude' | 'cursor' | 'codex' | 'opencode';

const CLIENTS: Array<{ id: ClientId; label: string; providerKey: string; filename: string; format: 'JSON' | 'TOML' }> = [
  { id: 'claude', label: 'Claude Code', providerKey: 'Claude Code', filename: '.mcp.json', format: 'JSON' },
  { id: 'cursor', label: 'Cursor', providerKey: 'Cursor', filename: '.cursor/mcp.json', format: 'JSON' },
  { id: 'codex', label: 'Codex', providerKey: 'Codex', filename: '~/.codex/config.toml', format: 'TOML' },
  { id: 'opencode', label: 'OpenCode', providerKey: 'OpenCode', filename: 'opencode.json', format: 'JSON' },
];

export default function SdkPage() {
  const [client, setClient] = useState<ClientId>('claude');
  const [network, setNetwork] = useState<'mainnet-beta' | 'devnet'>('mainnet-beta');
  const [wallet, setWallet] = useState('');
  const [copiedConfig, setCopiedConfig] = useState(false);
  const [copiedCli, setCopiedCli] = useState(false);

  useEffect(() => {
    document.title = 'MCP SDK & Client Config Generator · FOLDEXC';
  }, []);

  const trimmedWallet = wallet.trim();
  const activeClient = CLIENTS.find((c) => c.id === client) ?? CLIENTS[0];

  const envVars: Record<string, string> = {
    SOLANA_NETWORK: network,
    ...(trimmedWallet ? { X402_PAYER_WALLET: trimmedWallet } : {}),
  };

  const generatedConfig = (() => {
    if (client === 'codex') {
      const envLines = [
        `SOLANA_NETWORK = "${network}"`,
        ...(trimmedWallet ? [`X402_PAYER_WALLET = "${trimmedWallet.replace(/"/g, '')}"`] : []),
      ];
      return [
        '[mcp_servers.foldexc]',
        'command = "npx"',
        'args = ["-y", "mcp-remote", "https://foldexc.xyz/api/mcp"]',
        '',
        '[mcp_servers.foldexc.env]',
        ...envLines,
      ].join('\n');
    }

    if (client === 'opencode') {
      return JSON.stringify(
        {
          $schema: 'https://opencode.ai/config.json',
          mcp: {
            foldexc: {
              type: 'local',
              command: ['npx', '-y', 'mcp-remote', 'https://foldexc.xyz/api/mcp'],
              env: envVars,
            },
          },
        },
        null,
        2,
      );
    }

    // Claude Code (.mcp.json) & Cursor (.cursor/mcp.json)
    return JSON.stringify(
      {
        mcpServers: {
          foldexc: {
            command: 'npx',
            args: ['-y', 'mcp-remote', 'https://foldexc.xyz/api/mcp'],
            env: envVars,
          },
        },
      },
      null,
      2,
    );
  })();

  const cliCommand =
    client === 'claude'
      ? 'claude mcp add foldexc -- npx -y mcp-remote https://foldexc.xyz/api/mcp'
      : 'npx -y mcp-remote https://foldexc.xyz/api/mcp';

  const handleCopyConfig = () => {
    void navigator.clipboard?.writeText(generatedConfig);
    setCopiedConfig(true);
    window.setTimeout(() => setCopiedConfig(false), 1600);
  };

  const handleCopyCli = () => {
    void navigator.clipboard?.writeText(cliCommand);
    setCopiedCli(true);
    window.setTimeout(() => setCopiedCli(false), 1600);
  };

  return (
    <StandalonePageShell activeNav="sdk">
      <div>
        <div className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-widest text-[#1B4D2E] dark:text-[#4ADE80]">
          <Code2 className="h-3.5 w-3.5" />
          <span>Solana-Native Model Context Protocol</span>
        </div>
        <h1 className="font-editorial mt-2 text-3xl font-normal tracking-tight text-[#161513] sm:text-4xl dark:text-[#F2EFE9]">
          FOLDEXC MCP SDK &amp; Configurator
        </h1>
        <p className="mt-1.5 text-[14.5px] leading-relaxed text-[#5C5951] dark:text-[#A39E93]">
          Generate a copy-paste ready MCP configuration for Claude Code, Cursor, Codex, or OpenCode in one click.
        </p>
      </div>

      <div className="mt-7 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Controls Card */}
        <div className="space-y-5 rounded-2xl border border-[#DCD6C8] bg-[#EBE6DA] p-5 lg:col-span-5 dark:border-[#2A2926] dark:bg-[#1E1D1A]">
          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[#6E6A61] dark:text-[#A39E93]">
              AI Coding Client
            </label>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {CLIENTS.map((c) => {
                const active = client === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setClient(c.id)}
                    className={`inline-flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 font-mono text-[12px] font-semibold transition-colors ${
                      active
                        ? 'border-[#1B4D2E] bg-[#E2E6DC] text-[#1B4D2E] dark:border-[#4ADE80]/70 dark:bg-[#1D2620] dark:text-[#86EFAC]'
                        : 'border-[#DCD6C8] bg-[#F3EFE6] text-[#5C5951] hover:border-[#1B4D2E]/50 hover:text-[#161513] dark:border-[#2A2926] dark:bg-[#161513] dark:text-[#A39E93] dark:hover:text-[#F2EFE9]'
                    }`}
                  >
                    <ProviderLogo provider={c.providerKey} size={16} />
                    <span>{c.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[#6E6A61] dark:text-[#A39E93]">
              Solana Network
            </label>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {(['mainnet-beta', 'devnet'] as const).map((net) => {
                const active = network === net;
                return (
                  <button
                    key={net}
                    type="button"
                    onClick={() => setNetwork(net)}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg border py-2 font-mono text-[12px] font-semibold transition-colors ${
                      active
                        ? 'border-[#161513] bg-[#161513] text-[#F3EFE6] dark:border-[#F2EFE9] dark:bg-[#F2EFE9] dark:text-[#161513]'
                        : 'border-[#DCD6C8] bg-[#F3EFE6] text-[#5C5951] hover:text-[#161513] dark:border-[#2A2926] dark:bg-[#161513] dark:text-[#A39E93] dark:hover:text-[#F2EFE9]'
                    }`}
                  >
                    <CoinLogo symbol="SOL" size={14} />
                    <span>{net}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label
              htmlFor="sdk-payer-wallet"
              className="flex items-center justify-between font-mono text-[11px] font-semibold uppercase tracking-wider text-[#6E6A61] dark:text-[#A39E93]"
            >
              <span>Solana Payer Wallet (SPL USDC)</span>
              <CoinLogo symbol="USDC" size={14} />
            </label>
            <input
              id="sdk-payer-wallet"
              type="text"
              value={wallet}
              onChange={(e) => setWallet(e.target.value)}
              placeholder="Enter Solana public key (optional for free tier)"
              className="mt-1.5 h-10 w-full rounded-lg border border-[#DCD6C8] bg-[#F3EFE6] px-3 font-mono text-[12px] text-[#161513] placeholder-[#8E897E] focus:border-[#1B4D2E] focus:outline-none dark:border-[#2A2926] dark:bg-[#161513] dark:text-[#F2EFE9] dark:placeholder-[#6E6A61] dark:focus:border-[#4ADE80]"
            />
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-[#6E6A61] dark:text-[#A39E93]">
              Leave blank to use free-tier Solana Perps, Tokens.xyz, Predictions, and Newswire tools immediately.
            </p>
          </div>
        </div>

        {/* Output Config + CLI Quickstart */}
        <div className="space-y-4 lg:col-span-7">
          <div className="overflow-hidden rounded-2xl border border-[#DCD6C8] bg-[#EBE6DA] dark:border-[#2A2926] dark:bg-[#1E1D1A]">
            <div className="flex items-center justify-between border-b border-[#DCD6C8] px-5 py-3 dark:border-[#2A2926]">
              <span className="inline-flex items-center gap-2 font-mono text-[12px] font-semibold text-[#161513] dark:text-[#F2EFE9]">
                <ProviderLogo provider={activeClient.providerKey} size={16} />
                <span>{activeClient.filename}</span>
              </span>
              <button
                type="button"
                onClick={handleCopyConfig}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCD6C8] bg-[#F3EFE6] px-3 py-1 font-mono text-[11.5px] font-semibold text-[#161513] transition-colors hover:border-[#1B4D2E] dark:border-[#2A2926] dark:bg-[#161513] dark:text-[#F2EFE9] dark:hover:border-[#4ADE80]"
              >
                {copiedConfig ? (
                  <Check className="h-3.5 w-3.5 text-[#1B4D2E] dark:text-[#4ADE80]" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copiedConfig ? 'Copied' : `Copy ${activeClient.format}`}</span>
              </button>
            </div>
            <pre className="overflow-x-auto bg-[#F3EFE6]/70 p-5 font-mono text-[12.5px] leading-relaxed text-[#161513] dark:bg-[#161513]/70 dark:text-[#86EFAC]">
              <code>{generatedConfig}</code>
            </pre>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#DCD6C8] bg-[#EBE6DA] px-5 py-4 font-mono text-[12px] dark:border-[#2A2926] dark:bg-[#1E1D1A]">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#6E6A61] dark:text-[#A39E93]">
                <Terminal className="h-3.5 w-3.5 text-[#1B4D2E] dark:text-[#4ADE80]" />
                <span>
                  {client === 'claude' ? 'Claude Code One-Line CLI Add' : 'One-Line CLI Quickstart'}
                </span>
              </div>
              <code className="mt-1.5 block break-all font-semibold text-[#1B4D2E] dark:text-[#4ADE80]">
                $ {cliCommand}
              </code>
            </div>
            <button
              type="button"
              onClick={handleCopyCli}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#DCD6C8] bg-[#F3EFE6] px-3 py-1.5 font-mono text-[11.5px] font-semibold text-[#161513] transition-colors hover:border-[#1B4D2E] dark:border-[#2A2926] dark:bg-[#161513] dark:text-[#F2EFE9] dark:hover:border-[#4ADE80]"
            >
              {copiedCli ? (
                <Check className="h-3.5 w-3.5 text-[#1B4D2E] dark:text-[#4ADE80]" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>{copiedCli ? 'Copied' : 'Copy CLI'}</span>
            </button>
          </div>
        </div>
      </div>
    </StandalonePageShell>
  );
}
