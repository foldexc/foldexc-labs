import { useEffect, useState } from 'react';
import { Activity, Play, Server } from 'lucide-react';
import { StandalonePageShell } from '../components/StandalonePageShell';
import { ProviderLogo } from '../components/ProviderLogo';

interface CatalogEndpoint {
  id?: string;
  provider?: string;
  title?: string;
  name?: string;
  serviceUrl?: string;
  priceUsd?: number;
  price?: string;
  category?: string;
}

const TESTABLE_ENDPOINTS = [
  { label: 'GET /api/health', path: '/api/health' },
  { label: 'GET /api/solana/perps', path: '/api/solana/perps' },
  { label: 'GET /api/solana/predictions', path: '/api/solana/predictions' },
  { label: 'GET /api/tokens-xyz/curated', path: '/api/tokens-xyz/curated' },
  { label: 'GET /api/catalog', path: '/api/catalog' },
];

export default function GatewayPage() {
  const [endpoints, setEndpoints] = useState<CatalogEndpoint[]>([]);
  const [totalCount, setTotalCount] = useState<number>(81);
  const [selectedTest, setSelectedTest] = useState(TESTABLE_ENDPOINTS[0].path);
  const [testResult, setTestResult] = useState<string>('');
  const [testMeta, setTestMeta] = useState<{ status: number; ms: number } | null>(null);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    document.title = 'x402 Gateway Explorer · FOLDEXC';
    fetch('/api/catalog')
      .then((r) => r.json())
      .then((j: { total?: number; endpoints?: CatalogEndpoint[]; items?: CatalogEndpoint[] }) => {
        const list = j.endpoints ?? j.items ?? [];
        setTotalCount(j.total ?? (list.length || 81));
        setEndpoints(list.slice(0, 18));
      })
      .catch(() => {});
  }, []);

  const runLiveTest = async () => {
    setTesting(true);
    const t0 = performance.now();
    try {
      const res = await fetch(selectedTest);
      const ms = Math.round(performance.now() - t0);
      const txt = await res.text();
      setTestMeta({ status: res.status, ms });
      try {
        setTestResult(JSON.stringify(JSON.parse(txt), null, 2).slice(0, 1800));
      } catch {
        setTestResult(txt.slice(0, 1800));
      }
    } catch (err) {
      setTestMeta({ status: 0, ms: Math.round(performance.now() - t0) });
      setTestResult(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setTesting(false);
    }
  };

  return (
    <StandalonePageShell activeNav="gateway">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-widest text-[#1B4D2E] dark:text-[#4ADE80]">
            <Server className="h-3.5 w-3.5" />
            <span>HTTP 402 · SPL USDC Settlement</span>
          </div>
          <h1 className="mt-2 font-serif-display text-3xl font-normal sm:text-4xl">
            x402 Gateway Explorer
          </h1>
          <p className="mt-1 text-[14px] text-[#5C5951] dark:text-[#A39E93]">
            Live status, SPL USDC per-call pricing, and interactive request tester for {totalCount}+ Solana &amp; market endpoints.
          </p>
        </div>
        <div className="inline-flex items-center gap-2 rounded-full border border-[#DCD6C8] bg-[#EBE6DA] px-3.5 py-1.5 font-mono text-[12px] dark:border-[#2A2926] dark:bg-[#1E1D1A]">
          <Activity className="h-3.5 w-3.5 text-[#1B4D2E] dark:text-[#4ADE80]" />
          <span>{totalCount} endpoints online</span>
        </div>
      </div>

      {/* Live Request Tester */}
      <div className="mt-7 rounded-2xl border border-[#DCD6C8] bg-[#EBE6DA] p-5 dark:border-[#2A2926] dark:bg-[#1E1D1A]">
        <div className="font-mono text-[11.5px] font-semibold uppercase tracking-wider text-[#1B4D2E] dark:text-[#4ADE80]">
          Live Gateway Request Tester
        </div>
        <div className="mt-3 flex flex-col gap-2.5 sm:flex-row">
          <select
            value={selectedTest}
            onChange={(e) => setSelectedTest(e.target.value)}
            className="h-10 flex-1 rounded-lg border border-[#DCD6C8] bg-[#F3EFE6] px-3 font-mono text-[12.5px] dark:border-[#2A2926] dark:bg-[#161513]"
          >
            {TESTABLE_ENDPOINTS.map((ep) => (
              <option key={ep.path} value={ep.path}>
                {ep.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={testing}
            onClick={runLiveTest}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-[#1B4D2E] px-5 font-mono text-[12px] font-semibold text-[#F3EFE6] hover:opacity-90 disabled:opacity-50 dark:bg-[#4ADE80] dark:text-[#161513]"
          >
            <Play className="h-3.5 w-3.5" />
            <span>{testing ? 'Sending...' : 'Send Test Request'}</span>
          </button>
        </div>

        {testMeta && (
          <div className="mt-4">
            <div className="mb-1.5 flex items-center gap-3 font-mono text-[11.5px]">
              <span className="font-semibold text-[#1B4D2E] dark:text-[#4ADE80]">
                HTTP {testMeta.status}
              </span>
              <span className="text-[#6E6A61] dark:text-[#A39E93]">{testMeta.ms}ms</span>
            </div>
            <pre className="max-h-64 overflow-auto rounded-xl border border-[#2A2926] bg-[#161513] p-3.5 font-mono text-[11.5px] text-[#F2EFE9]">
              {testResult}
            </pre>
          </div>
        )}
      </div>

      {/* Live Endpoint Directory Sample */}
      {endpoints.length > 0 && (
        <div className="mt-6 overflow-hidden rounded-2xl border border-[#DCD6C8] bg-[#EBE6DA] dark:border-[#2A2926] dark:bg-[#1E1D1A]">
          <div className="border-b border-[#DCD6C8] px-5 py-3 font-mono text-[11.5px] font-semibold uppercase tracking-wider dark:border-[#2A2926]">
            Active x402 Catalog Endpoints
          </div>
          <div className="divide-y divide-[#DCD6C8]/60 font-mono text-[12px] dark:divide-[#2A2926]/60">
            {endpoints.map((ep, i) => (
              <div key={ep.id ?? i} className="flex items-center justify-between gap-4 px-5 py-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <ProviderLogo
                    provider={ep.provider ?? ep.name ?? ep.id ?? ''}
                    serviceUrl={ep.serviceUrl}
                    size={24}
                  />
                  <span className="truncate font-semibold">{ep.name ?? ep.title ?? ep.id}</span>
                  {ep.provider && (
                    <span className="shrink-0 text-[11px] text-[#6E6A61] dark:text-[#A39E93]">
                      · {ep.provider}
                    </span>
                  )}
                </div>
                <span className="shrink-0 text-[#1B4D2E] dark:text-[#4ADE80]">
                  {ep.price ?? (ep.priceUsd ? `$${ep.priceUsd}` : '$0.001 / call')}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </StandalonePageShell>
  );
}
