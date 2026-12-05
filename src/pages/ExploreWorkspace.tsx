import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { formatPrice } from '../services/tradingTerminal';
import {
  ArrowDownUp,
  ArrowUpRight,
  ExternalLink,
  RefreshCw,
  Search,
  Zap,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceProvider';
import { CoinLogo } from '../components/CoinLogo';
import { formatUsdCompact } from '../services/eqnNews';
import { fetchTokenDetail, prefetchSolanaToken } from '../services/tokenDetail';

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
}

interface DexScreenerResponse {
  source: string;
  updatedAt: number;
  total: number;
  pairs: SolanaDiscoveryPair[];
}

type FilterMode =
  | 'all'
  | 'boosted'
  | 'trending1h'
  | 'highVol'
  | 'txz_trending'
  | 'txz_stocks'
  | 'txz_rwas'
  | 'txz_lsts'
  | 'txz_etfs'
  | 'txz_metals';
type SortKey = 'volume24h' | 'liquidityUsd' | 'marketCap' | 'h1' | 'h24' | 'txns24h';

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
  { id: 'boosted', label: 'Top Boosted' },
  { id: 'trending1h', label: 'Trending 1H' },
  { id: 'highVol', label: 'High Volume' },
  { id: 'txz_trending', label: 'Trending', curatedKey: 'trending' },
  { id: 'txz_stocks', label: 'Stocks', curatedKey: 'stocks' },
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
  const { openTokenModal, tokenModalSymbol, sendToTrade } = useWorkspace();

  const [data, setData] = useState<DexScreenerResponse | null>(null);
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

  const allPairs = data?.pairs ?? [];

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
      if (filter === 'boosted' && p.boostAmount <= 0) return false;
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

        {/* ── Tokens.xyz Curated Table or DexScreener Live Table ── */}
        {filter.startsWith('txz_') ? (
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
                          scheduleHoverPrefetch(() => prefetchSolanaToken(p.mint))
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
                            <CoinLogo src={p.icon} symbol={p.symbol} mint={p.mint} size={24} />
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono text-[13px] font-bold text-[var(--text-primary)]">
                                  {p.symbol}
                                </span>
                                <span className="rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-1 py-[1px] font-mono text-[9.5px] font-semibold uppercase text-[var(--text-tertiary)]">
                                  {formatDexLabel(p.dexId)}
                                </span>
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
    </div>
  );
}

export default ExploreWorkspace;
