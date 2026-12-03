import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, ArrowRight, RefreshCw, ShieldCheck } from 'lucide-react';
import { StandalonePageShell } from '../components/StandalonePageShell';
import { CoinLogo } from '../components/CoinLogo';
import { ProviderLogo } from '../components/ProviderLogo';

interface PythFeed {
  symbol: string;
  feedId: string;
  price: number;
  conf: number;
  publishTime: number;
  status: 'TRADING' | 'FALLBACK';
}

const PYTH_FEEDS: Array<{ symbol: string; feedId: string; fallbackPrice: number; fallbackConf: number }> = [
  {
    symbol: 'SOL/USD',
    feedId: 'ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d',
    fallbackPrice: 184.58,
    fallbackConf: 0.09,
  },
  {
    symbol: 'BTC/USD',
    feedId: 'e62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43',
    fallbackPrice: 96410.0,
    fallbackConf: 32.5,
  },
  {
    symbol: 'ETH/USD',
    feedId: 'ff61491a931112ddf1bd8147cd1b641375f79f5825126d665480874634fd0ace',
    fallbackPrice: 3411.9,
    fallbackConf: 1.4,
  },
  {
    symbol: 'JUP/USD',
    feedId: '0a0408d619e9380abad35060f9192039ed5042fa6f82301d0e48bb52be830996',
    fallbackPrice: 1.183,
    fallbackConf: 0.0012,
  },
  {
    symbol: 'PYTH/USD',
    feedId: '0bbf28e9a841a1cc788f6a361b17ca072d0ea3098a1e5df1c3922d06719579ff',
    fallbackPrice: 0.412,
    fallbackConf: 0.0005,
  },
  {
    symbol: 'USDC/USD',
    feedId: 'eaa020c61cc479712813461ce153894a96a6c00b21ed0cfc2798d1f9a9e9c94a',
    fallbackPrice: 1.0,
    fallbackConf: 0.0002,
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
    }))
  );
  const [loading, setLoading] = useState(true);

  const fetchPyth = async () => {
    setLoading(true);
    try {
      const qs = PYTH_FEEDS.map((f) => encodeURIComponent(f.feedId)).join(',');
      const res = await fetch(`/api/solana/oracles?ids=${qs}`);
      if (res.ok) {
        const json = await res.json();
        const parsed = Array.isArray(json?.parsed) ? json.parsed : [];
        if (parsed.length > 0) {
          setFeeds(
            PYTH_FEEDS.map((f) => {
              const hit = parsed.find((p: { id?: string }) => p.id === f.feedId);
              if (hit?.price) {
                const expo = Number(hit.price.expo ?? -8);
                const scale = Math.pow(10, expo);
                return {
                  symbol: f.symbol,
                  feedId: f.feedId,
                  price: Number(hit.price.price) * scale,
                  conf: Number(hit.price.conf) * scale,
                  publishTime: Number(hit.price.publish_time || Date.now() / 1000),
                  status: 'TRADING',
                };
              }
              return {
                symbol: f.symbol,
                feedId: f.feedId,
                price: f.fallbackPrice,
                conf: f.fallbackConf,
                publishTime: Math.floor(Date.now() / 1000),
                status: 'FALLBACK',
              };
            })
          );
        }
      }
    } catch {
      // Keep fallback state if Hermes is unreachable
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPyth();
    const id = window.setInterval(fetchPyth, 15000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <StandalonePageShell activeNav="oracles">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
        <div className="mb-4 flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.12em] text-[#7D786F] dark:text-[#A39E93]">
          <Link to="/" className="hover:text-[#141413] dark:hover:text-[#F2EFE9]">FOLDEXC</Link>
          <span>/</span>
          <span>Protocol</span>
          <span>/</span>
          <span className="text-[#141413] dark:text-[#F2EFE9]">Pyth Oracles</span>
        </div>

        <div className="mb-10 flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div className="max-w-2xl">
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
              Pyth Network Oracle Feeds
            </h1>
            <p className="mt-3 text-[15px] leading-relaxed text-[#5F5A52] dark:text-[#B6B0A4]">
              Sub-second pull-oracle price verification powering FOLDEXC Solana perps mark prices,
              liquidation thresholds, and prediction market settlement.
            </p>
          </div>
          <button
            onClick={fetchPyth}
            className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-[#DCD6C8] bg-[#EBE6DA] px-4 py-2.5 font-mono text-[12.5px] font-semibold hover:border-[#141413] dark:border-[#2A2926] dark:bg-[#1E1D1A] dark:hover:border-[#F2EFE9]"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Sync Hermes Feeds
          </button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {feeds.map((feed) => (
            <div
              key={feed.feedId}
              className="rounded-xl border border-[#DCD6C8] bg-[#EBE6DA] p-5 dark:border-[#2A2926] dark:bg-[#1E1D1A]"
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 font-mono text-[15px] font-bold">
                  <CoinLogo symbol={feed.symbol.split('/')[0]} size={20} />
                  <span>{feed.symbol}</span>
                  <ProviderLogo provider="pyth" size={14} />
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-mono text-[10.5px] font-semibold ${
                    feed.status === 'TRADING'
                      ? 'bg-[#1B4D2E]/10 text-[#1B4D2E] dark:bg-[#4ADE80]/15 dark:text-[#4ADE80]'
                      : 'bg-[#DCD6C8]/60 text-[#5F5A52] dark:bg-[#2A2926] dark:text-[#B6B0A4]'
                  }`}
                >
                  <Activity className="h-3 w-3" />
                  {feed.status === 'TRADING' ? 'HERMES LIVE' : 'CACHED'}
                </span>
              </div>

              <div className="mt-4 font-mono text-2xl font-bold">
                ${feed.price.toLocaleString('en-US', {
                  minimumFractionDigits: feed.price < 10 ? 4 : 2,
                  maximumFractionDigits: feed.price < 10 ? 4 : 2,
                })}
              </div>

              <div className="mt-1 font-mono text-[12px] text-[#5F5A52] dark:text-[#B6B0A4]">
                Confidence: ±${feed.conf.toFixed(feed.price < 10 ? 4 : 2)}
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-[#DCD6C8] pt-3 font-mono text-[11px] text-[#7D786F] dark:border-[#2A2926] dark:text-[#A39E93]">
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#1B4D2E] dark:text-[#4ADE80]" />
                  {feed.feedId.slice(0, 8)}...{feed.feedId.slice(-6)}
                </span>
                <span>{new Date(feed.publishTime * 1000).toLocaleTimeString('en-US', { hour12: false })}</span>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-10 flex items-center justify-between rounded-xl border border-[#DCD6C8] bg-[#EBE6DA] p-5 dark:border-[#2A2926] dark:bg-[#1E1D1A]">
          <div>
            <div className="font-semibold">Need oracle feeds inside an AI agent?</div>
            <div className="text-[13px] text-[#5F5A52] dark:text-[#B6B0A4]">
              Query live Pyth prices and Drift/Jupiter mark spreads via <code className="font-mono">/token</code> or <code className="font-mono">npx -y mcp-remote https://foldexc.xyz/api/mcp</code>.
            </div>
          </div>
          <Link
            to="/predictions"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#141413] px-4 py-2 text-[12.5px] font-semibold text-[#F3EFE6] dark:bg-[#F2EFE9] dark:text-[#161513]"
          >
            View Predictions
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </StandalonePageShell>
  );
}
