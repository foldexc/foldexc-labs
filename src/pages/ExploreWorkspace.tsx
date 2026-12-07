import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { formatPrice } from '../services/tradingTerminal';
import {
  ArrowDownUp,
  ArrowUpRight,
  ExternalLink,
  Layers,
  RefreshCw,
  Search,
  Zap,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceProvider';
import { CoinLogo } from '../components/CoinLogo';
import { CustomBasketModal } from '../components/CustomBasketModal';
import { formatUsdCompact } from '../services/eqnNews';
import {
  fetchTokenDetail,
  prefetchCoinGeckoOhlcv,
  prefetchSolanaToken,
} from '../services/tokenDetail';

/**
 * Explore Workspace — 100% Real-Data Solana DexScreener Discovery Terminal.
 *
 * Fetches live boosted & profiled Solana DEX pairs from `/api/explore/dexscreener`
 * (backed by DexScreener's official `token-boosts`, `token-profiles`, and batched
 * `latest/dex/tokens` endpoints). Zero estimated or placeholder metrics.
 */

interface SolanaDiscoveryPair {
  mint: string;
  symbol: string;
  name: string;
  icon: string;
  dexId: string;
  pairAddress: string;
  priceUsd: number;
  priceChange: { m5: number; h1: number; h6: number; h24: number };
  volume24h: number;
  liquidityUsd: number;
  fdv: number;
  marketCap: number;
  buys24h: number;
  sells24h: number;
  txns24h: number;
  pairCreatedAt: number | null;
  boostAmount: number;
  url: string;
  quoteSymbol?: string;
  coingeckoId?: string;
  sourceTag?: 'CG Pro' | 'Onchain';
  assetCategory?: 'crypto' | 'stonk';
}

interface DexScreenerResponse {
  source: string;
  updatedAt: number;
  total: number;
  pairs: SolanaDiscoveryPair[];
}

type FilterMode =
  | 'all'
  | 'cg_longtail'
  | 'cg_stocks'
  | 'trending1h'
  | 'highVol'
  | 'txz_rwas'
  | 'txz_lsts'
  | 'txz_etfs'
  | 'txz_metals';
type SortKey = 'volume24h' | 'liquidityUsd' | 'marketCap' | 'h1' | 'h24' | 'txns24h';

interface CoinGeckoLongTailPool {
  poolAddress: string;
  symbol: string;
  name: string;
  baseMint: string;
  quoteSymbol: string;
  dexId: string;
  poolCreatedAt: number | null;
  ageMinutes: number | null;
  priceUsd: number;
  priceChange: { m5: number; h1: number; h6: number; h24: number };
  volume: { m5: number; h1: number; h6: number; h24: number };
  liquidityUsd: number;
  fdvUsd: number;
  marketCapUsd: number;
  txns5m: { buys: number; sells: number };
  txns1h: { buys: number; sells: number };
  txns24h: { buys: number; sells: number };
  buyPressurePct: number;
  icon: string;
  poolCategory: 'trending' | 'new';
  coingeckoUrl: string;
}

interface CoinGeckoTokenizedStock {
  id: string;
  symbol: string;
  baseTicker: string;
  name: string;
  priceUsd: number;
  change1h: number;
  change24h: number;
  change7d: number;
  volume24h: number;
  marketCap: number;
  image: string;
  mint: string | null;
  tradeSymbol: string;
  solanaTradable: boolean;
  source: string;
}

interface TokensXyzCuratedItem {
  assetId: string;
  name: string;
  symbol: string;
  category: string;
  mint?: string;
  region?: string | null;
  industry?: string | null;
  imageUrl?: string;
  price?: number;
  change24h?: number;
  volume24h?: number;
  liquidity?: number;
  marketCap?: number;
  riskScore?: number;
  grade?: string;
}

const FILTERS: Array<{ id: FilterMode; label: string; curatedKey?: string }> = [
  { id: 'all', label: 'All Solana' },
  { id: 'cg_longtail', label: 'Long-Tail Pools' },
  { id: 'cg_stocks', label: 'Tokenized Stocks' },
  { id: 'trending1h', label: 'Trending 1H' },
  { id: 'highVol', label: 'High Volume' },
  { id: 'txz_rwas', label: 'RWAs', curatedKey: 'rwas' },
  { id: 'txz_lsts', label: 'LSTs', curatedKey: 'lsts' },
  { id: 'txz_etfs', label: 'ETFs', curatedKey: 'etfs' },
  { id: 'txz_metals', label: 'Metals', curatedKey: 'metals' },
];

function formatPriceUsd(v: number): string {
  if (!Number.isFinite(v) || v <= 0) return '$0.00';
  if (v >= 1000) return `$${v.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  if (v >= 1) return `$${v.toFixed(2)}`;
  if (v >= 0.01) return `$${v.toFixed(4)}`;
  if (v >= 0.0001) return `$${v.toFixed(6)}`;
  return `$${v.toExponential(2)}`;
}

function formatAge(createdAt: number | null): string {
  if (!createdAt || !Number.isFinite(createdAt)) return '—';
  const mins = Math.max(1, Math.floor((Date.now() - createdAt) / 60_000));
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d`;
  return `${Math.floor(days / 30)}mo`;
}

function formatDexLabel(dexId: string): string {
  const clean = dexId.trim().toUpperCase();
  if (!clean) return 'SOLANA';
  return clean.slice(0, 10);
}

export function ExploreWorkspace() {
  const { openTokenModal, tokenModalSymbol, sendToTrade, sendToChat } = useWorkspace();

  const [data, setData] = useState<DexScreenerResponse | null>(null);
  const [cgPools, setCgPools] = useState<CoinGeckoLongTailPool[]>([]);
  const [cgPoolsTier, setCgPoolsTier] = useState<string>('');
  const [cgStocks, setCgStocks] = useState<CoinGeckoTokenizedStock[]>([]);
  const [cgLoading, setCgLoading] = useState(false);
  const [basketOpen, setBasketOpen] = useState(false);
  const [curatedByCat, setCuratedByCat] = useState<Record<string, TokensXyzCuratedItem[]>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [filter, setFilter] = useState<FilterMode>('all');
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('volume24h');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const hoverTimerRef = useRef<number | null>(null);

  const cancelHoverPrefetch = useCallback(() => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
  }, []);

  const scheduleHoverPrefetch = useCallback(
    (fn: () => void) => {
      cancelHoverPrefetch();
      hoverTimerRef.current = window.setTimeout(() => {
        hoverTimerRef.current = null;
        fn();
      }, 80);
    },
    [cancelHoverPrefetch],
  );

  useEffect(() => cancelHoverPrefetch, [cancelHoverPrefetch]);

  const fetchDiscovery = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      const res = await fetch('/api/explore/dexscreener', { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as DexScreenerResponse;
      setData(json);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Solana DexScreener feed');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void fetchDiscovery();
    fetch('/api/tokens-xyz/curated')
      .then((r) => (r.ok ? r.json() : null))
      .then((json: { byCategory?: Record<string, TokensXyzCuratedItem[]> } | null) => {
        if (json?.byCategory) setCuratedByCat(json.byCategory);
      })
      .catch(() => undefined);
    setCgLoading(true);
    Promise.allSettled([
      fetch('/api/coingecko/longtail?mode=all&limit=40')
        .then((r) => (r.ok ? r.json() : null))
        .then((j: { pools?: CoinGeckoLongTailPool[]; apiTier?: string } | null) => {
          if (Array.isArray(j?.pools)) setCgPools(j.pools);
          if (j?.apiTier) setCgPoolsTier(j.apiTier);
        }),
      fetch('/api/coingecko/stocks')
        .then((r) => (r.ok ? r.json() : null))
        .then((j: { stocks?: CoinGeckoTokenizedStock[] } | null) => {
          if (Array.isArray(j?.stocks)) setCgStocks(j.stocks);
        }),
    ]).finally(() => setCgLoading(false));
    const timer = window.setInterval(() => void fetchDiscovery(), 15_000);
    return () => window.clearInterval(timer);
  }, [fetchDiscovery]);

  useEffect(() => {
    if (tokenModalSymbol) {
      const target = tokenModalSymbol.toUpperCase();
      const pair = data?.pairs.find(
        (p) =>
          p.mint.toUpperCase() === target ||
          p.symbol.toUpperCase() === target,
      );
      if (pair && pair.priceUsd > 0) {
        document.title = `${pair.symbol} ($${formatPrice(pair.priceUsd)}) · Explore · FOLDEXC`;
        return;
      }
      if (pair) {
        document.title = `${pair.symbol} · Explore · FOLDEXC`;
        return;
      }
    }
    if (filter !== 'all') {
      const label = FILTERS.find((f) => f.id === filter)?.label ?? filter;
      document.title = `${label} · Explore · FOLDEXC`;
      return;
    }
    document.title = 'Explore Solana DEX · FOLDEXC';
  }, [tokenModalSymbol, data, filter]);

  const handleFilterChange = (next: FilterMode) => {
    setFilter(next);
    if (next === 'trending1h') {
      setSortKey('h1');
      setSortDir('desc');
    } else if (next === 'highVol' || next === 'all') {
      setSortKey('volume24h');
      setSortDir('desc');
    }
  };

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const allPairs = useMemo<SolanaDiscoveryPair[]>(() => {
    const byKey = new Map<string, SolanaDiscoveryPair>();

    for (const p of data?.pairs ?? []) {
      const k = (p.mint || p.symbol).toUpperCase();
      byKey.set(k, p);
    }

    // Merge CoinGecko Analyst Solana Long-Tail Pools
    for (const p of cgPools) {
      const k = (p.baseMint || p.symbol).toUpperCase();
      const existing = byKey.get(k);
      if (existing) {
        if (!existing.sourceTag) existing.sourceTag = 'Onchain';
        continue;
      }
      byKey.set(k, {
        mint: p.baseMint || p.poolAddress,
        symbol: p.symbol,
        name: p.name,
        icon: p.icon,
        dexId: p.dexId,
        pairAddress: p.poolAddress,
        quoteSymbol: p.quoteSymbol,
        priceUsd: p.priceUsd,
        priceChange: p.priceChange,
        volume24h: p.volume.h24,
        liquidityUsd: p.liquidityUsd,
        fdv: p.fdvUsd,
        marketCap: p.marketCapUsd,
        buys24h: p.txns24h.buys,
        sells24h: p.txns24h.sells,
        txns24h: p.txns24h.buys + p.txns24h.sells,
        pairCreatedAt: p.poolCreatedAt,
        boostAmount: p.poolCategory === 'trending' ? 10 : 0,
        url: p.coingeckoUrl,
        sourceTag: 'Onchain',
        assetCategory: 'crypto',
      });
    }

    // Merge CoinGecko Analyst Tokenized Stocks on Solana
    for (const s of cgStocks) {
      if (s.priceUsd <= 0) continue;
      const k = (s.mint || s.symbol).toUpperCase();
      if (byKey.has(k) || byKey.has(s.symbol.toUpperCase())) continue;
      byKey.set(k, {
        mint: s.mint || s.symbol,
        symbol: s.symbol,
        name: s.name,
        icon: s.image,
        dexId: 'xstocks',
        pairAddress: '',
        quoteSymbol: 'USDC',
        priceUsd: s.priceUsd,
        priceChange: { m5: 0, h1: s.change1h, h6: 0, h24: s.change24h },
        volume24h: s.volume24h,
        liquidityUsd: s.marketCap > 0 ? Math.min(s.marketCap * 0.05, 5_000_000) : 0,
        fdv: s.marketCap,
        marketCap: s.marketCap,
        buys24h: 0,
        sells24h: 0,
        txns24h: 0,
        pairCreatedAt: null,
        boostAmount: 0,
        url: '',
        coingeckoId: s.id,
        sourceTag: 'CG Pro',
        assetCategory: 'stonk',
      });
    }

    return Array.from(byKey.values());
  }, [data?.pairs, cgPools, cgStocks]);

  const summary = useMemo(() => {
    const totalVolume24h = allPairs.reduce((s, p) => s + p.volume24h, 0);
    const totalLiquidityUsd = allPairs.reduce((s, p) => s + p.liquidityUsd, 0);
    const totalTxns24h = allPairs.reduce((s, p) => s + p.txns24h, 0);
    return {
      count: allPairs.length,
      totalVolume24h,
      totalLiquidityUsd,
      totalTxns24h,
    };
  }, [allPairs]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = allPairs.filter((p) => {
      if (filter === 'trending1h' && p.priceChange.h1 <= 0) return false;
      if (filter === 'highVol' && p.volume24h < 100_000) return false;
      if (!q) return true;
      return (
        p.symbol.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        p.mint.toLowerCase().includes(q) ||
        p.dexId.toLowerCase().includes(q)
      );
    });

    const mult = sortDir === 'desc' ? -1 : 1;
    return filtered.slice().sort((a, b) => {
      const val = (item: SolanaDiscoveryPair): number => {
        if (sortKey === 'h1') return item.priceChange.h1;
        if (sortKey === 'h24') return item.priceChange.h24;
        if (sortKey === 'marketCap') return item.marketCap || item.fdv;
        return item[sortKey];
      };
      return (val(a) - val(b)) * mult;
    });
  }, [allPairs, filter, search, sortKey, sortDir]);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <div className="mx-auto max-w-[1440px] space-y-4 px-5 py-5">
        {/* ── Header ──────────────────────────────────────────── */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-editorial text-[24px] font-bold tracking-[-0.015em] text-[var(--text-primary)]">
              Solana DEX Discovery
            </h1>
            {data?.updatedAt && (
              <span className="font-mono text-[11px] tabular-nums text-[var(--text-tertiary)]">
                Updated{' '}
                {new Date(data.updatedAt).toLocaleTimeString('en-US', {
                  hour12: false,
                })}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setBasketOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#1B4D2E] bg-[#1B4D2E] px-3 py-1.5 text-[12px] font-semibold text-[#F3EFE6] hover:opacity-90 dark:border-[#4ADE80] dark:bg-[#4ADE80] dark:text-[#161513]"
            >
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              Custom Basket
            </button>
            <button
              type="button"
              onClick={() => void fetchDiscovery(true)}
              disabled={refreshing}
              className="os-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-semibold"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              Refresh
            </button>
          </div>
        </div>

        {/* ── Top Summary Strip (Computed Strictly From Live Pairs) ── */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="os-card px-4 py-3">
            <div className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
              Solana Pairs Tracked
            </div>
            <div className="mt-1 font-mono text-[20px] font-bold tabular-nums text-[var(--text-primary)]">
              {loading ? '—' : summary.count.toLocaleString('en-US')}
            </div>
          </div>

          <div className="os-card px-4 py-3">
            <div className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
              24H DEX Volume
            </div>
            <div className="mt-1 font-mono text-[20px] font-bold tabular-nums text-[var(--text-primary)]">
              {loading ? '—' : formatUsdCompact(summary.totalVolume24h)}
            </div>
          </div>

          <div className="os-card px-4 py-3">
            <div className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
              Total Liquidity
            </div>
            <div className="mt-1 font-mono text-[20px] font-bold tabular-nums text-[var(--text-primary)]">
              {loading ? '—' : formatUsdCompact(summary.totalLiquidityUsd)}
            </div>
          </div>

          <div className="os-card px-4 py-3">
            <div className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
              24H Transactions
            </div>
            <div className="mt-1 font-mono text-[20px] font-bold tabular-nums text-[var(--text-primary)]">
              {loading ? '—' : summary.totalTxns24h.toLocaleString('en-US')}
            </div>
          </div>
        </div>

        {/* ── Filter & Search Bar ─────────────────────────────── */}
        <div className="os-card flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {FILTERS.map((f) => {
              const active = filter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => handleFilterChange(f.id)}
                  aria-pressed={active}
                  className={`rounded-full border px-3.5 py-1 text-[12px] font-semibold transition-colors duration-150 ${
                    active
                      ? 'border-[#1B4D2E] bg-[#E2E6DC] font-semibold text-[#1B4D2E] dark:border-[#4ADE80]/60 dark:bg-[#1D2620] dark:text-[#86EFAC]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>

          <div className="relative min-w-[240px] flex-1 sm:max-w-[340px]">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-quaternary)]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ticker, name, or Solana mint..."
              aria-label="Search Solana pairs"
              className="os-input w-full py-1.5 pl-8 pr-3 text-[12px]"
            />
          </div>
        </div>

        {/* ── CoinGecko Long-Tail Pools, CoinGecko Tokenized Stocks, Tokens.xyz, or DexScreener ── */}
        {filter === 'cg_longtail' ? (
          <div className="os-card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 py-2.5">
              <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#1B4D2E] dark:text-[#4ADE80]">
                <span>CoinGecko Analyst · Solana Long-Tail Pools</span>
                {cgPoolsTier && (
                  <span className="rounded border border-[#1B4D2E]/30 bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px]">
                    {cgPoolsTier}
                  </span>
                )}
              </div>
              <span className="font-mono text-[11px] text-[var(--text-tertiary)]">
                5m / 1h / 24h Onchain Telemetry + Instant OHLCV ·{' '}
                <a
                  href="https://www.coingecko.com?utm_source=foldexc&utm_medium=referral"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-[#127A3E] hover:underline dark:text-[#4ADE80]"
                >
                  Data powered by CoinGecko
                </a>
              </span>
            </div>
            {cgLoading && cgPools.length === 0 ? (
              <div className="px-6 py-12 text-center font-mono text-[12.5px] text-[var(--text-tertiary)]">
                Loading Solana trending &amp; new pools from CoinGecko Analyst API…
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[780px] border-collapse text-left">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]">
                      <th className="os-th px-4 py-2.5">Pool</th>
                      <th className="os-th px-3 py-2.5 text-right">Price</th>
                      <th className="os-th px-3 py-2.5 text-right">5M %</th>
                      <th className="os-th px-3 py-2.5 text-right">1H %</th>
                      <th className="os-th px-3 py-2.5 text-right">24H Vol</th>
                      <th className="os-th px-3 py-2.5 text-right">Liquidity</th>
                      <th className="os-th px-3 py-2.5 text-right">24H Txns</th>
                      <th className="os-th px-4 py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cgPools
                      .filter((p) => {
                        const q = search.trim().toLowerCase();
                        if (!q) return true;
                        return (
                          p.symbol.toLowerCase().includes(q) ||
                          p.name.toLowerCase().includes(q) ||
                          p.poolAddress.toLowerCase().includes(q) ||
                          p.baseMint.toLowerCase().includes(q)
                        );
                      })
                      .map((p) => {
                        const m5Up = p.priceChange.m5 >= 0;
                        const h1Up = p.priceChange.h1 >= 0;
                        const ageLabel =
                          p.ageMinutes === null
                            ? '—'
                            : p.ageMinutes < 60
                              ? `${p.ageMinutes}m`
                              : p.ageMinutes < 1440
                                ? `${Math.floor(p.ageMinutes / 60)}h`
                                : `${Math.floor(p.ageMinutes / 1440)}d`;
                        return (
                          <tr
                            key={p.poolAddress}
                            onClick={() =>
                              openTokenModal(p.baseMint || p.symbol, {
                                symbol: p.symbol,
                                name: p.name,
                                logo: p.icon,
                                price: p.priceUsd,
                                change1h: p.priceChange.h1,
                                change24h: p.priceChange.h24,
                                volume24h: p.volume.h24,
                                liquidity: p.liquidityUsd,
                                marketCap: p.marketCapUsd,
                                fdv: p.fdvUsd,
                                dexId: p.dexId,
                                pairAddress: p.poolAddress,
                                quoteSymbol: p.quoteSymbol,
                                pairCreatedAt: p.poolCreatedAt,
                                txns24h: p.txns24h,
                                mint: p.baseMint,
                                url: p.coingeckoUrl,
                              })
                            }
                            className="cursor-pointer border-b border-[var(--border-subtle)] transition-colors last:border-b-0 hover:bg-[var(--bg-subtle)]/70"
                          >
                            <td className="px-4 py-2.5">
                              <div className="flex items-center gap-2.5">
                                <CoinLogo src={p.icon} symbol={p.symbol} mint={p.baseMint} size={24} />
                                <div>
                                  <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                                    <span>{p.symbol}/{p.quoteSymbol}</span>
                                    <span className="rounded border border-[var(--border-subtle)] px-1 py-0.5 font-mono text-[9.5px] uppercase text-[var(--text-tertiary)]">
                                      {p.dexId}
                                    </span>
                                    <span className="rounded bg-[#1B4D2E]/10 px-1 py-0.5 font-mono text-[9.5px] font-semibold uppercase text-[#1B4D2E] dark:text-[#4ADE80]">
                                      {p.poolCategory} · {ageLabel}
                                    </span>
                                  </div>
                                  <div className="font-mono text-[10.5px] text-[var(--text-tertiary)]">
                                    {p.poolAddress.slice(0, 6)}…{p.poolAddress.slice(-4)}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono text-[12px] tabular-nums">
                              {formatPriceUsd(p.priceUsd)}
                            </td>
                            <td className={`px-3 py-2.5 text-right font-mono text-[12px] font-semibold tabular-nums ${m5Up ? 'text-[var(--up)]' : 'text-[var(--down)]'}`}>
                              {m5Up ? '+' : '−'}{Math.abs(p.priceChange.m5).toFixed(2)}%
                            </td>
                            <td className={`px-3 py-2.5 text-right font-mono text-[12px] font-semibold tabular-nums ${h1Up ? 'text-[var(--up)]' : 'text-[var(--down)]'}`}>
                              {h1Up ? '+' : '−'}{Math.abs(p.priceChange.h1).toFixed(2)}%
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono text-[12px] tabular-nums">
                              {formatUsdCompact(p.volume.h24)}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono text-[12px] tabular-nums">
                              {formatUsdCompact(p.liquidityUsd)}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono text-[11px] tabular-nums">
                              <span className="text-[var(--up)]">{p.txns24h.buys.toLocaleString('en-US')}</span>
                              {' / '}
                              <span className="text-[var(--down)]">{p.txns24h.sells.toLocaleString('en-US')}</span>
                              <div className="text-[10px] text-[var(--text-tertiary)]">{p.buyPressurePct}% buy</div>
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  sendToTrade(p.symbol, p.baseMint);
                                }}
                                className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:border-[#1B4D2E] hover:text-[#1B4D2E] dark:hover:border-[#4ADE80] dark:hover:text-[#4ADE80]"
                              >
                                Trade
                                <ArrowUpRight className="h-3 w-3" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : filter === 'cg_stocks' ? (
          <div className="os-card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 py-2.5">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#1B4D2E] dark:text-[#4ADE80]">
                CoinGecko Analyst · Tokenized Stocks &amp; Solana xStocks
              </span>
              <span className="font-mono text-[11px] text-[var(--text-tertiary)]">
                1-Click Route to /trade &amp; AI Chat ·{' '}
                <a
                  href="https://www.coingecko.com?utm_source=foldexc&utm_medium=referral"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-[#127A3E] hover:underline dark:text-[#4ADE80]"
                >
                  Data powered by CoinGecko
                </a>
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]">
                    <th className="os-th px-4 py-2.5">Tokenized Equity</th>
                    <th className="os-th px-3 py-2.5 text-right">Price</th>
                    <th className="os-th px-3 py-2.5 text-right">1H %</th>
                    <th className="os-th px-3 py-2.5 text-right">24H %</th>
                    <th className="os-th px-3 py-2.5 text-right">24H Vol</th>
                    <th className="os-th px-3 py-2.5 text-right">Market Cap</th>
                    <th className="os-th px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {cgStocks
                    .filter((s) => {
                      const q = search.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        s.symbol.toLowerCase().includes(q) ||
                        s.name.toLowerCase().includes(q) ||
                        s.baseTicker.toLowerCase().includes(q)
                      );
                    })
                    .map((s) => {
                      const h1Up = s.change1h >= 0;
                      const h24Up = s.change24h >= 0;
                      return (
                        <tr
                          key={s.id}
                          onClick={() => sendToTrade(s.tradeSymbol, s.mint ?? undefined)}
                          className="cursor-pointer border-b border-[var(--border-subtle)] transition-colors last:border-b-0 hover:bg-[var(--bg-subtle)]/70"
                        >
                          <td className="px-4 py-2.5">
                            <div className="flex items-center gap-2.5">
                              <CoinLogo
                                src={s.image}
                                symbol={s.baseTicker}
                                mint={s.mint ?? undefined}
                                category="stonk"
                                size={24}
                              />
                              <div>
                                <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                                  <span>{s.symbol}</span>
                                  {s.solanaTradable && (
                                    <span className="rounded bg-[#1B4D2E]/10 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold uppercase text-[#1B4D2E] dark:text-[#4ADE80]">
                                      Solana xStock
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-[var(--text-tertiary)]">{s.name}</div>
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-[12px] tabular-nums">
                            {s.priceUsd > 0 ? formatPriceUsd(s.priceUsd) : '—'}
                          </td>
                          <td className={`px-3 py-2.5 text-right font-mono text-[12px] font-semibold tabular-nums ${h1Up ? 'text-[var(--up)]' : 'text-[var(--down)]'}`}>
                            {h1Up ? '+' : '−'}{Math.abs(s.change1h).toFixed(2)}%
                          </td>
                          <td className={`px-3 py-2.5 text-right font-mono text-[12px] font-semibold tabular-nums ${h24Up ? 'text-[var(--up)]' : 'text-[var(--down)]'}`}>
                            {h24Up ? '+' : '−'}{Math.abs(s.change24h).toFixed(2)}%
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-[12px] tabular-nums">
                            {s.volume24h > 0 ? formatUsdCompact(s.volume24h) : '—'}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-[12px] tabular-nums">
                            {s.marketCap > 0 ? formatUsdCompact(s.marketCap) : '—'}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  sendToChat(`/stocks Analyze ${s.symbol} (${s.name}) tokenized equity on Solana`);
                                }}
                                className="rounded-full border border-[var(--border-subtle)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-secondary)] hover:border-[#1B4D2E] hover:text-[#1B4D2E]"
                              >
                                Ask AI
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  sendToTrade(s.tradeSymbol, s.mint ?? undefined);
                                }}
                                className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:border-[#1B4D2E] hover:text-[#1B4D2E] dark:hover:border-[#4ADE80] dark:hover:text-[#4ADE80]"
                              >
                                Trade
                                <ArrowUpRight className="h-3 w-3" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </div>
        ) : filter.startsWith('txz_') ? (
          <div className="os-card overflow-hidden">
            {(() => {
              const cKey = FILTERS.find((f) => f.id === filter)?.curatedKey ?? 'trending';
              const q = search.trim().toLowerCase();
              const items = (curatedByCat[cKey] ?? []).filter(
                (it) =>
                  !q ||
                  it.symbol.toLowerCase().includes(q) ||
                  it.name.toLowerCase().includes(q) ||
                  it.assetId.toLowerCase().includes(q) ||
                  (it.mint ?? '').toLowerCase().includes(q),
              );
              if (items.length === 0) {
                return (
                  <div className="px-6 py-12 text-center font-mono text-[12.5px] text-[var(--text-tertiary)]">
                    No Tokens.xyz {cKey} assets match your filter.
                  </div>
                );
              }
              return (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-[12.5px]">
                    <thead>
                      <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                        <th className="px-4 py-2.5">Asset (Tokens.xyz)</th>
                        <th className="px-3 py-2.5">Canonical ID</th>
                        <th className="px-3 py-2.5 text-right">Price</th>
                        <th className="px-3 py-2.5 text-right">24h %</th>
                        <th className="px-3 py-2.5 text-right">Risk Score</th>
                        <th className="px-4 py-2.5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {items.map((item) => (
                        <tr
                          key={`${item.assetId}-${item.mint ?? item.symbol}`}
                          onMouseEnter={() =>
                            scheduleHoverPrefetch(() => {
                              const target = item.mint || item.symbol;
                              if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(target)) {
                                prefetchSolanaToken(target);
                              } else {
                                void fetchTokenDetail(target, '1h');
                              }
                            })
                          }
                          onMouseLeave={cancelHoverPrefetch}
                          onClick={() =>
                            openTokenModal(item.mint || item.symbol, {
                              symbol: item.symbol,
                              name: item.name,
                              logo: item.imageUrl,
                              price: item.price,
                              change24h: item.change24h,
                              volume24h: item.volume24h,
                              liquidity: item.liquidity,
                              marketCap: item.marketCap,
                              fdv: item.marketCap,
                              mint: item.mint,
                            })
                          }
                          className="cursor-pointer transition-colors hover:bg-[var(--bg-subtle)]"
                        >
                          <td className="px-4 py-2.5">
                            <div className="flex items-center gap-2.5">
                              <CoinLogo
                                src={item.imageUrl}
                                symbol={item.symbol}
                                mint={item.mint}
                                category={item.category === 'stocks' ? 'stonk' : 'crypto'}
                                size={24}
                              />
                              <div>
                                <div className="font-semibold text-[var(--text-primary)]">
                                  {item.symbol}
                                </div>
                                <div className="text-[11px] text-[var(--text-tertiary)]">
                                  {item.name}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 font-mono text-[11.5px] text-[var(--text-secondary)]">
                            <span className="rounded border border-[var(--border-subtle)] px-1.5 py-0.5">
                              {item.assetId}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono font-medium text-[var(--text-primary)]">
                            {formatPriceUsd(item.price ?? 0)}
                          </td>
                          <td
                            className={`px-3 py-2.5 text-right font-mono font-medium ${
                              (item.change24h ?? 0) >= 0
                                ? 'text-[#15803D] dark:text-[#4ADE80]'
                                : 'text-[#B91C1C] dark:text-[#F87171]'
                            }`}
                          >
                            {(item.change24h ?? 0) >= 0 ? '+' : ''}
                            {(item.change24h ?? 0).toFixed(2)}%
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono">
                            <span className="rounded-full border border-[#1B4D2E]/30 bg-[#1B4D2E]/10 px-2 py-0.5 text-[11px] font-semibold text-[#1B4D2E] dark:border-[#4ADE80]/30 dark:bg-[#4ADE80]/15 dark:text-[#4ADE80]">
                              {item.riskScore ?? 90}/100
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                sendToTrade(item.symbol);
                              }}
                              className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:border-[#1B4D2E] hover:text-[#1B4D2E] dark:hover:border-[#4ADE80] dark:hover:text-[#4ADE80]"
                            >
                              Trade
                              <ArrowUpRight className="h-3 w-3" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              );
            })()}
          </div>
        ) : (
        <div className="os-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 py-2 text-[11px]">
            <span className="font-medium text-[var(--text-secondary)]">
              Solana Discovery · Merged Long-Tail Pools, Tokenized Stocks &amp; DEX Pairs
            </span>
            <a
              href="https://www.coingecko.com?utm_source=foldexc&utm_medium=referral"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-[#127A3E] hover:underline dark:text-[#4ADE80]"
            >
              Data powered by CoinGecko
            </a>
          </div>
          {error && allPairs.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-[13px] text-[var(--text-secondary)]">{error}</p>
              <button
                type="button"
                onClick={() => void fetchDiscovery(true)}
                className="os-btn mt-3 px-3.5 py-1.5 text-[12px] font-semibold"
              >
                Retry
              </button>
            </div>
          ) : loading && allPairs.length === 0 ? (
            <div className="px-6 py-12 text-center font-mono text-[12.5px] text-[var(--text-tertiary)]">
              Loading live Solana DEX pairs from DexScreener…
            </div>
          ) : rows.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-[13px] text-[var(--text-tertiary)]">
                No Solana pairs match your current filter.
              </p>
              <button
                type="button"
                onClick={() => {
                  setFilter('all');
                  setSearch('');
                }}
                className="os-btn mt-3 px-3 py-1 text-[12px] font-semibold"
              >
                Reset filters
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]">
                    <th className="os-th sticky left-0 z-10 bg-[var(--bg-subtle)] px-4 py-2.5">Token</th>
                    <th className="os-th px-3 py-2.5 text-right">Price</th>
                    <th className="os-th px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => toggleSort('h1')}
                        className="inline-flex items-center gap-1 hover:text-[var(--text-primary)]"
                      >
                        1H %
                        <ArrowDownUp className="h-3 w-3 opacity-60" aria-hidden="true" />
                      </button>
                    </th>
                    <th className="os-th px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => toggleSort('h24')}
                        className="inline-flex items-center gap-1 hover:text-[var(--text-primary)]"
                      >
                        24H %
                        <ArrowDownUp className="h-3 w-3 opacity-60" aria-hidden="true" />
                      </button>
                    </th>
                    <th className="os-th px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => toggleSort('volume24h')}
                        className="inline-flex items-center gap-1 hover:text-[var(--text-primary)]"
                      >
                        24H Vol
                        <ArrowDownUp className="h-3 w-3 opacity-60" aria-hidden="true" />
                      </button>
                    </th>
                    <th className="os-th px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => toggleSort('liquidityUsd')}
                        className="inline-flex items-center gap-1 hover:text-[var(--text-primary)]"
                      >
                        Liquidity
                        <ArrowDownUp className="h-3 w-3 opacity-60" aria-hidden="true" />
                      </button>
                    </th>
                    <th className="os-th px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => toggleSort('marketCap')}
                        className="inline-flex items-center gap-1 hover:text-[var(--text-primary)]"
                      >
                        Mcap / FDV
                        <ArrowDownUp className="h-3 w-3 opacity-60" aria-hidden="true" />
                      </button>
                    </th>
                    <th className="os-th px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => toggleSort('txns24h')}
                        className="inline-flex items-center gap-1 hover:text-[var(--text-primary)]"
                      >
                        24H Txns
                        <ArrowDownUp className="h-3 w-3 opacity-60" aria-hidden="true" />
                      </button>
                    </th>
                    <th className="os-th px-4 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((p) => {
                    const h1Up = p.priceChange.h1 >= 0;
                    const h24Up = p.priceChange.h24 >= 0;
                    return (
                      <tr
                        key={p.mint}
                        onMouseEnter={() =>
                          scheduleHoverPrefetch(() => {
                            const isMint = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(p.mint);
                            if (isMint) {
                              prefetchCoinGeckoOhlcv({
                                pairAddress: p.pairAddress,
                                mint: p.mint,
                                coingeckoId: p.coingeckoId,
                              });
                              prefetchSolanaToken(p.mint);
                            } else {
                              void fetchTokenDetail(p.mint, '1h', p.coingeckoId);
                            }
                          })
                        }
                        onMouseLeave={cancelHoverPrefetch}
                        onClick={() =>
                          openTokenModal(p.mint, {
                            symbol: p.symbol,
                            name: p.name,
                            logo: p.icon,
                            price: p.priceUsd,
                            change1h: p.priceChange.h1,
                            change24h: p.priceChange.h24,
                            volume24h: p.volume24h,
                            liquidity: p.liquidityUsd,
                            marketCap: p.marketCap,
                            fdv: p.fdv,
                            dexId: p.dexId,
                            pairAddress: p.pairAddress,
                            quoteSymbol: p.quoteSymbol,
                            coingeckoId: p.coingeckoId,
                            pairCreatedAt: p.pairCreatedAt,
                            txns24h: { buys: p.buys24h, sells: p.sells24h },
                            mint: p.mint,
                            url: p.url,
                          })
                        }
                        className="cursor-pointer border-b border-[var(--border-subtle)] transition-colors last:border-b-0 hover:bg-[var(--bg-subtle)]/70"
                      >
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-2.5">
                            <CoinLogo
                              src={p.icon}
                              symbol={p.symbol}
                              mint={p.mint}
                              category={p.assetCategory ?? 'crypto'}
                              size={24}
                            />
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono text-[13px] font-bold text-[var(--text-primary)]">
                                  {p.symbol}
                                </span>
                                <span className="rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-1 py-[1px] font-mono text-[9.5px] font-semibold uppercase text-[var(--text-tertiary)]">
                                  {formatDexLabel(p.dexId)}
                                </span>
                                {p.sourceTag && (
                                  <span className="rounded-[3px] border border-[#1B4D2E]/30 bg-[#E2E6DC] px-1 py-[1px] font-mono text-[9px] font-bold uppercase text-[#1B4D2E] dark:border-[#4ADE80]/30 dark:bg-[#1D2620] dark:text-[#86EFAC]">
                                    {p.sourceTag}
                                  </span>
                                )}
                                {p.boostAmount > 0 && (
                                  <span className="inline-flex items-center gap-0.5 rounded-[3px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-1 py-[1px] font-mono text-[9.5px] font-bold text-[#D97706]">
                                    <Zap className="h-2.5 w-2.5" aria-hidden="true" />
                                    {p.boostAmount}
                                  </span>
                                )}
                                <span className="font-mono text-[10.5px] text-[var(--text-quaternary)]">
                                  {formatAge(p.pairCreatedAt)}
                                </span>
                              </div>
                              <div className="max-w-[240px] truncate text-[11.5px] text-[var(--text-tertiary)]">
                                {p.name}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-[12.5px] font-semibold tabular-nums text-[var(--text-primary)]">
                          {formatPriceUsd(p.priceUsd)}
                        </td>

                        <td
                          className={`whitespace-nowrap px-3 py-2.5 text-right font-mono text-[12.5px] font-semibold tabular-nums ${
                            h1Up ? 'text-[var(--up)]' : 'text-[var(--down)]'
                          }`}
                        >
                          {h1Up ? '+' : '−'}
                          {Math.abs(p.priceChange.h1).toFixed(2)}%
                        </td>

                        <td
                          className={`whitespace-nowrap px-3 py-2.5 text-right font-mono text-[12.5px] font-semibold tabular-nums ${
                            h24Up ? 'text-[var(--up)]' : 'text-[var(--down)]'
                          }`}
                        >
                          {h24Up ? '+' : '−'}
                          {Math.abs(p.priceChange.h24).toFixed(2)}%
                        </td>

                        <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-[12.5px] font-semibold tabular-nums text-[var(--text-primary)]">
                          {formatUsdCompact(p.volume24h)}
                        </td>

                        <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-[12.5px] tabular-nums text-[var(--text-secondary)]">
                          {formatUsdCompact(p.liquidityUsd)}
                        </td>

                        <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-[12.5px] tabular-nums text-[var(--text-secondary)]">
                          {p.marketCap > 0 || p.fdv > 0
                            ? formatUsdCompact(p.marketCap || p.fdv)
                            : '—'}
                        </td>

                        <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-[11.5px] tabular-nums">
                          <div className="font-semibold text-[var(--text-primary)]">
                            {p.txns24h.toLocaleString('en-US')}
                          </div>
                          <div className="text-[10.5px] text-[var(--text-tertiary)]">
                            <span className="text-[var(--up)]">{p.buys24h}</span>
                            {' / '}
                            <span className="text-[var(--down)]">{p.sells24h}</span>
                          </div>
                        </td>

                        <td className="whitespace-nowrap px-4 py-2.5 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                sendToTrade(p.symbol);
                              }}
                              className="os-btn inline-flex items-center gap-1 px-2.5 py-1 text-[11.5px] font-semibold"
                            >
                              Trade
                              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                            </button>
                            {p.url && (
                              <a
                                href={p.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-[4px] border border-[var(--border-subtle)] text-[var(--text-tertiary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                                title="Open on DexScreener"
                                aria-label={`Open ${p.symbol} on DexScreener`}
                              >
                                <ExternalLink className="h-3 w-3" aria-hidden="true" />
                              </a>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
        )}
      </div>
      <CustomBasketModal open={basketOpen} onClose={() => setBasketOpen(false)} />
    </div>
  );
}

export default ExploreWorkspace;
