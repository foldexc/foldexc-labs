import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, ArrowRight, Check, Copy, RefreshCw, ShieldCheck } from 'lucide-react';
import { StandalonePageShell } from '../components/StandalonePageShell';
import { CoinLogo } from '../components/CoinLogo';
import { ProviderLogo } from '../components/ProviderLogo';

interface PythFeed {
  symbol: string;
  feedId: string;
  price: number;
  conf: number;
  publishTime: number;
  status: 'LIVE' | 'FALLBACK';
}

const PYTH_FEEDS: Array<{ symbol: string; feedId: string; fallbackPrice: number; fallbackConf: number }> = [
  {
    symbol: 'SOL/USD',
    feedId: 'ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d',
    fallbackPrice: 68.47,
    fallbackConf: 0.03,
  },
  {
    symbol: 'BTC/USD',
    feedId: 'e62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43',
    fallbackPrice: 54084.3,
    fallbackConf: 42.1,
  },
  {
    symbol: 'ETH/USD',
    feedId: 'ff61491a931112ddf1bd8147cd1b641375f79f5825126d665480874634fd0ace',
    fallbackPrice: 1485.26,
    fallbackConf: 1.4,
  },
  {
    symbol: 'JUP/USD',
    feedId: '0a0408d619e9380abad35060f9192039ed5042fa6f82301d0e48bb52be830996',
    fallbackPrice: 0.2241,
    fallbackConf: 0.0002,
  },
  {
    symbol: 'PYTH/USD',
    feedId: '0bbf28e9a841a1cc788f6a361b17ca072d0ea3098a1e5df1c3922d06719579ff',
    fallbackPrice: 0.046,
    fallbackConf: 0.0001,
  },
  {
    symbol: 'USDC/USD',
    feedId: 'eaa020c61cc479712813461ce153894a96a6c00b21ed0cfc2798d1f9a9e9c94a',
    fallbackPrice: 0.9998,
    fallbackConf: 0.0001,
  },
];

export function PythOraclesPage() {
  const [feeds, setFeeds] = useState<PythFeed[]>(() =>
    PYTH_FEEDS.map((f) => ({
      symbol: f.symbol,
      feedId: f.feedId,
      price: f.fallbackPrice,
      conf: f.fallbackConf,
      publishTime: Math.floor(Date.now() / 1000),
      status: 'FALLBACK',
    })),
  );
  const [loading, setLoading] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const fetchPyth = useCallback(async () => {
    setLoading(true);
    try {
      const qs = PYTH_FEEDS.map((f) => encodeURIComponent(f.feedId)).join(',');
      const res = await fetch(`/api/solana/oracles?ids=${qs}`);
      if (res.ok) {
        const json = (await res.json()) as {
          parsed?: Array<{
            id?: string;
            price?: { price?: string; conf?: string; expo?: number; publish_time?: number };
          }>;
        };
        const parsed = Array.isArray(json?.parsed) ? json.parsed : [];
        if (parsed.length > 0) {
          setFeeds((prev) =>
            PYTH_FEEDS.map((f, idx) => {
              const hit = parsed.find((p) => (p.id ?? '').replace(/^0x/i, '').toLowerCase() === f.feedId);
              if (hit?.price) {
                const expo = Number(hit.price.expo ?? -8);
                const scale = Math.pow(10, expo);
                return {
                  symbol: f.symbol,
                  feedId: f.feedId,
                  price: Number(hit.price.price) * scale,
                  conf: Number(hit.price.conf) * scale,
                  publishTime: Number(hit.price.publish_time || Date.now() / 1000),
                  status: 'LIVE',
                };
              }
              return prev[idx] ?? {
                symbol: f.symbol,
                feedId: f.feedId,
                price: f.fallbackPrice,
                conf: f.fallbackConf,
                publishTime: Math.floor(Date.now() / 1000),
                status: 'FALLBACK',
              };
            }),
          );
        }
      }
    } catch {
      // Keep existing prices if network fails
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    document.title = 'Pyth Network Oracle Feeds · FOLDEXC';
    void fetchPyth();
    const id = window.setInterval(() => void fetchPyth(), 4000);
    return () => window.clearInterval(id);
  }, [fetchPyth]);

  const copyFeedId = (feedId: string) => {
    void navigator.clipboard?.writeText(`0x${feedId}`);
    setCopiedId(feedId);
    window.setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <StandalonePageShell activeNav="oracles">
      <div className="text-[#161513] dark:text-[#F2EFE9]">
        <div className="mb-8 flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-widest text-[#1B4D2E] dark:text-[#4ADE80]">
              <ProviderLogo provider="pyth" size={14} />
              <span>Sub-Second Solana Oracle Telemetry</span>
            </div>
            <h1 className="font-editorial mt-2 text-3xl font-normal tracking-tight sm:text-4xl">
              Pyth Network Oracle Feeds
            </h1>
            <p className="mt-2 text-[14.5px] leading-relaxed text-[#5C5951] dark:text-[#A39E93]">
              Live pull-oracle price verification powering FOLDEXC Solana perps mark prices,
              liquidation thresholds, and prediction market settlement. Auto-syncs every 4s.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void fetchPyth()}
            className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-[#DCD6C8] bg-[#EBE6DA] px-4 py-2.5 font-mono text-[12.5px] font-semibold hover:border-[#1B4D2E] dark:border-[#2A2926] dark:bg-[#1E1D1A] dark:hover:border-[#4ADE80]"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Sync Hermes Feeds
          </button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {feeds.map((feed) => (
            <div
              key={feed.feedId}
              className="rounded-2xl border border-[#DCD6C8] bg-[#EBE6DA] p-5 dark:border-[#2A2926] dark:bg-[#1E1D1A]"
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 font-mono text-[15px] font-bold">
                  <CoinLogo symbol={feed.symbol.split('/')[0]} size={22} />
                  <span>{feed.symbol}</span>
                  <ProviderLogo provider="pyth" size={14} />
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 rounded px-2 py-0.5 font-mono text-[10.5px] font-semibold ${
                    feed.status === 'LIVE'
                      ? 'bg-[#1B4D2E]/12 text-[#1B4D2E] dark:bg-[#4ADE80]/15 dark:text-[#4ADE80]'
                      : 'bg-[#DCD6C8]/60 text-[#5C5951] dark:bg-[#2A2926] dark:text-[#B6B0A4]'
                  }`}
                >
                  <Activity className="h-3 w-3" />
                  {feed.status === 'LIVE' ? 'LIVE · HERMES' : 'CACHED'}
                </span>
              </div>

              <div className="mt-4 font-mono text-2xl font-bold tabular-nums">
                $
                {feed.price.toLocaleString('en-US', {
                  minimumFractionDigits: feed.price < 10 ? 4 : 2,
                  maximumFractionDigits: feed.price < 10 ? 4 : 2,
                })}
              </div>

              <div className="mt-1 font-mono text-[12px] text-[#5C5951] tabular-nums dark:text-[#B6B0A4]">
                Confidence: ±${feed.conf.toFixed(feed.price < 10 ? 4 : 2)}
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-[#DCD6C8] pt-3 font-mono text-[11px] text-[#6E6A61] dark:border-[#2A2926] dark:text-[#A39E93]">
                <button
                  type="button"
                  onClick={() => copyFeedId(feed.feedId)}
                  title={`0x${feed.feedId}`}
                  className="inline-flex items-center gap-1 hover:text-[#161513] dark:hover:text-[#F2EFE9]"
                >
                  <ShieldCheck className="h-3.5 w-3.5 text-[#1B4D2E] dark:text-[#4ADE80]" />
                  <span>
                    0x{feed.feedId.slice(0, 6)}…{feed.feedId.slice(-6)}
                  </span>
                  {copiedId === feed.feedId ? (
                    <Check className="h-3 w-3 text-[#1B4D2E] dark:text-[#4ADE80]" />
                  ) : (
                    <Copy className="h-3 w-3 opacity-60" />
                  )}
                </button>
                <span className="tabular-nums">
                  {new Date(feed.publishTime * 1000).toLocaleTimeString('en-US', { hour12: false })}
                </span>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#DCD6C8] bg-[#EBE6DA] p-5 dark:border-[#2A2926] dark:bg-[#1E1D1A]">
          <div>
            <div className="font-semibold">Need oracle feeds inside an AI agent?</div>
            <div className="mt-0.5 text-[13px] text-[#5C5951] dark:text-[#B6B0A4]">
              Query live Pyth price oracle feeds and Jupiter/CoinGecko mark spreads via{' '}
              <code className="font-mono">/token</code> or{' '}
              <code className="font-mono">npx -y mcp-remote https://foldexc.xyz/api/mcp</code>.
            </div>
          </div>
          <Link
            to="/predictions"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#1B4D2E] px-4 py-2 text-[12.5px] font-semibold text-[#F3EFE6] hover:opacity-90 dark:bg-[#4ADE80] dark:text-[#161513]"
          >
            View Predictions
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </StandalonePageShell>
  );
}
