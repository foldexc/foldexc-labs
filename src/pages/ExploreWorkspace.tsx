import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowDownUp,
  ArrowUpRight,
  Boxes,
  RefreshCw,
  Search,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceProvider';
import { CoinLogo } from '../components/CoinLogo';
import { Sparkline } from '../components/Sparkline';
import { PAYSH_CATEGORIES, PAYSH_PROVIDERS } from '../data/payshCatalog';
import { FOLDEXC_PROVIDERS } from '../data/foldexcProviders';
import { formatUsdCompact } from '../services/eqnNews';

/**
 * Explore Workspace — Live App Flow Radar & Token Momentum.
 *
 * Clones the high-density app.jtx.com/explore?view=live structure in
 * FOLDEXC's 1-Bit Retro OS Paper & Ink aesthetic:
 *   1. View mode switcher (Live, 1h, 24h, 7d) + category pills + search
 *   2. Live summary strip (Net flow, Inflow/Outflow, Trades, Assets, Traders)
 *   3. App Flow Lanes with diverging horizontal inflow/outflow bars
 *   4. Live Token Flow & Momentum table with CoinLogo, Sparkline, and
 *      1-click TokenDetailModal + Trade / Ask AI handoffs.
 */

type ExploreWindow = 'live' | '1h' | '24h' | '7d';
type ExploreCategory = 'all' | 'solana' | 'perps' | 'memecoins' | 'ai_depin';
type ExploreTab = 'flows' | 'apis';
type SortKey = 'volume' | 'netFlow' | 'change' | 'mcap' | 'inflow';

interface AppLane {
  id: string;
  name: string;
  inflowUsd: number;
  outflowUsd: number;
  netFlowUsd: number;
  trades: number;
  dominantToken: string;
}

interface ExploreToken {
  symbol: string;
  name: string;
  category: 'solana' | 'perps' | 'memecoins' | 'ai_depin';
  venue: 'SOL' | 'PERP' | 'xSTOCK';
  price: number;
  change24h: number;
  marketCap: number;
  volume24h: number;
  inflowUsd: number;
  outflowUsd: number;
  netFlowUsd: number;
  dominantApp: string;
  iconHash?: string;
  logoUri?: string;
  sparkline: number[];
  mint?: string;
}

interface ExplorePayload {
  source: string;
  window: ExploreWindow;
  updatedAt: number;
  summary: {
    netFlowUsd: number;
    inflowUsd: number;
    outflowUsd: number;
    trades: number;
    assets: number;
    traders: number;
    tradesPerSec: number;
  };
  appLanes: AppLane[];
  tokens: ExploreToken[];
}

const WINDOWS: Array<{ id: ExploreWindow; label: string }> = [
  { id: 'live', label: 'Live' },
  { id: '1h', label: '1h' },
  { id: '24h', label: '24h' },
  { id: '7d', label: '7d' },
];

const CATEGORIES: Array<{ id: ExploreCategory; label: string }> = [
  { id: 'all', label: 'All Flows' },
  { id: 'solana', label: 'Solana DEX' },
  { id: 'perps', label: 'Perps & Stonks' },
  { id: 'memecoins', label: 'Memecoins' },
  { id: 'ai_depin', label: 'AI & DePIN' },
];

const APP_GLYPHS: Record<string, string> = {
  Axiom: 'AX',
  GMGN: 'GM',
  Photon: 'PH',
  Trojan: 'TJ',
  Phantom: 'PT',
  Jupiter: 'JP',
  Hyperliquid: 'HL',
};

function formatPrice(price: number): string {
  if (!Number.isFinite(price) || price <= 0) return '$0.00';
  if (price >= 1000) return `$${price.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
  if (price >= 1) return `$${price.toFixed(2)}`;
  if (price >= 0.01) return `$${price.toFixed(4)}`;
  return `$${price.toFixed(6)}`;
}

function formatSignedUsd(n: number): string {
  const abs = Math.abs(n);
  const sign = n > 0 ? '+' : n < 0 ? '-' : '';
  return `${sign}${formatUsdCompact(abs)}`;
}

export default function ExploreWorkspace() {
  const { openTokenModal, sendToTrade, sendToChat } = useWorkspace();
  const [tab, setTab] = useState<ExploreTab>('flows');
  const [windowMode, setWindowMode] = useState<ExploreWindow>('live');
  const [category, setCategory] = useState<ExploreCategory>('all');
  const [selectedApp, setSelectedApp] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('volume');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const [data, setData] = useState<ExplorePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [apiCategory, setApiCategory] = useState<string>('all');

  const loadExplore = useCallback(async (win: ExploreWindow) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/explore?window=${encodeURIComponent(win)}`);
      if (!res.ok) throw new Error(`Gateway responded ${res.status}`);
      const json = (await res.json()) as ExplorePayload;
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load explore feed');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadExplore(windowMode);
    if (windowMode !== 'live') return;
    const id = window.setInterval(() => void loadExplore('live'), 15_000);
    return () => window.clearInterval(id);
  }, [windowMode, loadExplore]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const visibleTokens = useMemo(() => {
    const list = data?.tokens ?? [];
    const q = query.trim().toLowerCase();
    const filtered = list.filter((t) => {
      if (category !== 'all' && t.category !== category) return false;
      if (selectedApp && t.dominantApp.toLowerCase() !== selectedApp.toLowerCase()) return false;
      if (!q) return true;
      return (
        t.symbol.toLowerCase().includes(q) ||
        t.name.toLowerCase().includes(q) ||
        t.dominantApp.toLowerCase().includes(q) ||
        t.venue.toLowerCase().includes(q)
      );
    });

    const mult = sortDir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      switch (sortKey) {
        case 'netFlow':
          return (a.netFlowUsd - b.netFlowUsd) * mult;
        case 'change':
          return (a.change24h - b.change24h) * mult;
        case 'mcap':
          return (a.marketCap - b.marketCap) * mult;
        case 'inflow':
          return (a.inflowUsd - b.inflowUsd) * mult;
        case 'volume':
        default:
          return (a.volume24h - b.volume24h) * mult;
      }
    });
  }, [data, category, selectedApp, query, sortKey, sortDir]);

  const maxLaneAbs = useMemo(() => {
    const lanes = data?.appLanes ?? [];
    return Math.max(1, ...lanes.map((l) => Math.max(l.inflowUsd, l.outflowUsd, Math.abs(l.netFlowUsd))));
  }, [data]);

  const maxTokenFlowAbs = useMemo(() => {
    return Math.max(1, ...visibleTokens.map((t) => Math.max(t.inflowUsd, t.outflowUsd)));
  }, [visibleTokens]);

  const allProviders = useMemo(() => [...FOLDEXC_PROVIDERS, ...PAYSH_PROVIDERS], []);
  const visibleApis = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allProviders.filter((p) => {
      if (apiCategory !== 'all' && p.category !== apiCategory) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.slug.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q)
      );
    });
  }, [allProviders, apiCategory, query]);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6">
      <div className="mx-auto max-w-[1360px] space-y-4">
        {/* ── Top Control & Filter Bar ──────────────────────────── */}
        <div className="card p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {/* Primary Surface Switcher */}
              <div className="inline-flex rounded-[4px] border-[1.5px] border-[var(--ink-border)] bg-[var(--surface-sunken)] p-0.5">
                <button
                  type="button"
                  onClick={() => setTab('flows')}
                  className={`inline-flex items-center gap-1.5 rounded-[3px] px-2.5 py-1 text-xs font-semibold transition ${
                    tab === 'flows'
                      ? 'bg-[var(--eq-accent)] text-[var(--surface-card)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                  Live Flows
                </button>
                <button
                  type="button"
                  onClick={() => setTab('apis')}
                  className={`inline-flex items-center gap-1.5 rounded-[3px] px-2.5 py-1 text-xs font-semibold transition ${
                    tab === 'apis'
                      ? 'bg-[var(--eq-accent)] text-[var(--surface-card)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Boxes className="h-3.5 w-3.5" aria-hidden="true" />
                  pay.sh APIs ({allProviders.length})
                </button>
              </div>

              {/* Window Switcher (Live, 1h, 24h, 7d) */}
              {tab === 'flows' && (
                <div
                  role="radiogroup"
                  aria-label="Flow window"
                  className="inline-flex rounded-[4px] border-[1.5px] border-[var(--ink-border)] bg-[var(--surface-sunken)] p-0.5"
                >
                  {WINDOWS.map((w) => {
                    const active = windowMode === w.id;
                    return (
                      <button
                        key={w.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setWindowMode(w.id)}
                        className={`rounded-[3px] px-2.5 py-1 font-mono text-xs font-semibold transition ${
                          active
                            ? 'bg-[var(--surface-card)] text-[var(--text-primary)] shadow-[1px_1px_0px_#181818] dark:shadow-[1px_1px_0px_#000000]'
                            : 'text-[var(--text-tertiary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {w.label}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Pulsing Live indicator */}
              <span className="inline-flex items-center gap-1.5 rounded-[4px] border-[1.5px] border-[var(--ink-border)] bg-[var(--surface-sunken)] px-2 py-1 font-mono text-[11px] font-semibold text-[var(--text-primary)]">
                <span className="relative flex h-2 w-2" aria-hidden="true">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--up)] opacity-75" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-[var(--up)]" />
                </span>
                Live
                {data?.summary?.tradesPerSec ? (
                  <span className="text-[var(--text-tertiary)]">· {data.summary.tradesPerSec}/s</span>
                ) : null}
              </span>
            </div>

            {/* Instant Search + Refresh */}
            <div className="flex flex-1 items-center justify-end gap-2 sm:max-w-sm">
              <div className="relative flex-1">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-tertiary)]"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={
                    tab === 'apis'
                      ? 'Search 79 metered APIs by name, category, or capability...'
                      : 'Filter token, ticker, or app lane...'
                  }
                  className="input pl-8 text-xs"
                  aria-label={
                    tab === 'apis'
                      ? 'Search 79 metered APIs by name, category, or capability'
                      : 'Filter token, ticker, or app lane'
                  }
                />
              </div>
              <button
                type="button"
                onClick={() => void loadExplore(windowMode)}
                disabled={loading}
                className="btn-ghost !px-2.5 !py-1.5 text-xs"
                aria-label="Refresh explore flows"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Category / Ecosystem Filter Pills */}
          {tab === 'flows' ? (
            <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-[var(--surface-line)] pt-3">
              {CATEGORIES.map((c) => {
                const active = category === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCategory(c.id)}
                    className={`rounded-[4px] border-[1.5px] px-2.5 py-1 text-xs font-semibold transition ${
                      active
                        ? 'border-[var(--ink-border)] bg-[var(--eq-accent)] text-[var(--surface-card)] shadow-[1px_1px_0px_#181818] dark:shadow-[1px_1px_0px_#000000]'
                        : 'border-[var(--surface-line)] bg-[var(--surface-card)] text-[var(--text-secondary)] hover:border-[var(--ink-border)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {c.label}
                  </button>
                );
              })}

              {selectedApp && (
                <button
                  type="button"
                  onClick={() => setSelectedApp(null)}
                  className="ml-auto rounded-[4px] border-[1.5px] border-[var(--ink-border)] bg-[var(--surface-sunken)] px-2.5 py-1 font-mono text-[11px] font-semibold text-[var(--text-primary)]"
                >
                  App: {selectedApp} ×
                </button>
              )}
            </div>
          ) : (
            <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-[var(--surface-line)] pt-3">
              <button
                type="button"
                onClick={() => setApiCategory('all')}
                className={`rounded-[4px] border-[1.5px] px-2.5 py-1 text-xs font-semibold transition ${
                  apiCategory === 'all'
                    ? 'border-[var(--ink-border)] bg-[var(--eq-accent)] text-[var(--surface-card)]'
                    : 'border-[var(--surface-line)] bg-[var(--surface-card)] text-[var(--text-secondary)]'
                }`}
              >
                All ({allProviders.length})
              </button>
              {PAYSH_CATEGORIES.map((cat) => (
                <button
                  key={cat.key}
                  type="button"
                  onClick={() => setApiCategory(cat.key)}
                  className={`rounded-[4px] border-[1.5px] px-2.5 py-1 text-xs font-semibold transition ${
                    apiCategory === cat.key
                      ? 'border-[var(--ink-border)] bg-[var(--eq-accent)] text-[var(--surface-card)]'
                      : 'border-[var(--surface-line)] bg-[var(--surface-card)] text-[var(--text-secondary)]'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {tab === 'flows' ? (
          <>
            {/* ── Live Summary Strip ──────────────────────────────── */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="card px-3.5 py-2.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                  Net Flow ({windowMode})
                </div>
                <div
                  className={`mt-1 font-mono text-lg font-bold tabular-nums ${
                    (data?.summary?.netFlowUsd ?? 0) >= 0 ? 'text-[var(--up)]' : 'text-[var(--down)]'
                  }`}
                >
                  {data ? formatSignedUsd(data.summary.netFlowUsd) : '—'}
                </div>
                <div className="mt-0.5 font-mono text-[11px] text-[var(--text-tertiary)] tabular-nums">
                  {data
                    ? `${formatUsdCompact(data.summary.inflowUsd)} in · ${formatUsdCompact(data.summary.outflowUsd)} out`
                    : 'Loading…'}
                </div>
              </div>

              <div className="card px-3.5 py-2.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                  Tracked Trades
                </div>
                <div className="mt-1 font-mono text-lg font-bold text-[var(--text-primary)] tabular-nums">
                  {data ? data.summary.trades.toLocaleString('en-US') : '—'}
                </div>
                <div className="mt-0.5 font-mono text-[11px] text-[var(--text-tertiary)]">
                  Multi-venue Solana &amp; HL
                </div>
              </div>

              <div className="card px-3.5 py-2.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                  Active Assets
                </div>
                <div className="mt-1 font-mono text-lg font-bold text-[var(--text-primary)] tabular-nums">
                  {data ? data.summary.assets : '—'}
                </div>
                <div className="mt-0.5 font-mono text-[11px] text-[var(--text-tertiary)]">
                  Spot · Perps · xStocks
                </div>
              </div>

              <div className="card px-3.5 py-2.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                  Active Traders
                </div>
                <div className="mt-1 font-mono text-lg font-bold text-[var(--text-primary)] tabular-nums">
                  {data ? data.summary.traders.toLocaleString('en-US') : '—'}
                </div>
                <div className="mt-0.5 font-mono text-[11px] text-[var(--text-tertiary)]">
                  7 Solana &amp; Perp app lanes
                </div>
              </div>
            </div>

            {/* ── App Flow Lanes (Diverging Inflow / Outflow Bars) ── */}
            <section className="card overflow-hidden" aria-label="App flow lanes">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b-[1.5px] border-[var(--ink-border)] bg-[var(--surface-sunken)] px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-[var(--text-primary)]" aria-hidden="true" />
                  <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
                    DEX / Perp Flow Lanes — Estimated Flow Attribution
                  </h2>
                </div>
                <span className="font-mono text-[11px] text-[var(--text-tertiary)]">
                  Click an app lane to filter tokens
                </span>
              </div>

              <div className="grid gap-2.5 p-4 sm:grid-cols-2 lg:grid-cols-4 2xl:grid-cols-7">
                {(data?.appLanes ?? []).map((lane) => {
                  const isSelected = selectedApp?.toLowerCase() === lane.name.toLowerCase();
                  const inPct = Math.min(100, Math.round((lane.inflowUsd / maxLaneAbs) * 100));
                  const outPct = Math.min(100, Math.round((lane.outflowUsd / maxLaneAbs) * 100));
                  const isPos = lane.netFlowUsd >= 0;

                  return (
                    <button
                      key={lane.id}
                      type="button"
                      onClick={() => setSelectedApp(isSelected ? null : lane.name)}
                      className={`flex flex-col justify-between rounded-[4px] border-[1.5px] p-2.5 text-left transition ${
                        isSelected
                          ? 'border-[var(--ink-border)] bg-[var(--surface-sunken)] shadow-[2px_2px_0px_#181818] dark:shadow-[2px_2px_0px_#000000]'
                          : 'border-[var(--surface-line)] bg-[var(--surface-card)] hover:border-[var(--ink-border)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="inline-flex h-5 w-5 items-center justify-center rounded-[3px] border border-[var(--ink-border)] bg-[var(--surface-sunken)] font-mono text-[10px] font-bold text-[var(--text-primary)]">
                            {APP_GLYPHS[lane.name] ?? lane.name.slice(0, 2).toUpperCase()}
                          </span>
                          <span className="text-xs font-bold text-[var(--text-primary)]">{lane.name}</span>
                        </span>
                        <span
                          className={`font-mono text-[11px] font-bold tabular-nums ${
                            isPos ? 'text-[var(--up)]' : 'text-[var(--down)]'
                          }`}
                        >
                          {formatSignedUsd(lane.netFlowUsd)}
                        </span>
                      </div>

                      {/* Diverging inflow / outflow bars */}
                      <div className="mt-2.5 space-y-1">
                        <div className="flex items-center gap-1.5">
                          <span className="w-6 font-mono text-[10px] text-[var(--text-tertiary)]">IN</span>
                          <div className="h-1.5 flex-1 overflow-hidden rounded-[2px] bg-[var(--surface-sunken)]">
                            <div
                              className="h-full bg-[var(--up)]"
                              style={{ width: `${Math.max(8, inPct)}%` }}
                            />
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="w-6 font-mono text-[10px] text-[var(--text-tertiary)]">OUT</span>
                          <div className="h-1.5 flex-1 overflow-hidden rounded-[2px] bg-[var(--surface-sunken)]">
                            <div
                              className="h-full bg-[var(--down)]"
                              style={{ width: `${Math.max(8, outPct)}%` }}
                            />
                          </div>
                        </div>
                      </div>

                      <div className="mt-2 flex items-center justify-between font-mono text-[10px] text-[var(--text-tertiary)]">
                        <span>{lane.trades.toLocaleString('en-US')} tx</span>
                        <span className="font-semibold text-[var(--text-secondary)]">Top: {lane.dominantToken}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* ── Live Token Flow & Momentum Table ────────────────── */}
            <section className="card overflow-hidden" aria-label="Token flow and momentum table">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b-[1.5px] border-[var(--ink-border)] bg-[var(--surface-sunken)] px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <ArrowDownUp className="h-4 w-4 text-[var(--text-primary)]" aria-hidden="true" />
                  <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
                    Token Flow &amp; Momentum ({visibleTokens.length})
                  </h2>
                </div>
                <span className="font-mono text-[11px] text-[var(--text-tertiary)]">
                  Click any token for interactive chart, audit &amp; 1-click trade
                </span>
              </div>

              {error && !data ? (
                <div className="p-6 text-center text-sm text-[var(--down)]">
                  {error}{' '}
                  <button
                    type="button"
                    onClick={() => void loadExplore(windowMode)}
                    className="btn-ghost ml-2 text-xs"
                  >
                    Retry
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[860px] border-collapse text-left">
                    <thead>
                      <tr className="border-b-[1.5px] border-[var(--ink-border)] bg-[var(--surface-sunken)] font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                        <th className="px-4 py-2.5">Asset</th>
                        <th className="px-3 py-2.5 text-right">Price</th>
                        <th className="px-3 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => toggleSort('change')}
                            className="inline-flex items-center gap-1 hover:text-[var(--text-primary)]"
                          >
                            24h % {sortKey === 'change' ? (sortDir === 'desc' ? '↓' : '↑') : ''}
                          </button>
                        </th>
                        <th className="px-3 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => toggleSort('mcap')}
                            className="inline-flex items-center gap-1 hover:text-[var(--text-primary)]"
                          >
                            Mcap {sortKey === 'mcap' ? (sortDir === 'desc' ? '↓' : '↑') : ''}
                          </button>
                        </th>
                        <th className="px-3 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => toggleSort('netFlow')}
                            className="inline-flex items-center gap-1 hover:text-[var(--text-primary)]"
                          >
                            Net Flow {sortKey === 'netFlow' ? (sortDir === 'desc' ? '↓' : '↑') : ''}
                          </button>
                        </th>
                        <th className="px-3 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => toggleSort('volume')}
                            className="inline-flex items-center gap-1 hover:text-[var(--text-primary)]"
                          >
                            24h Vol {sortKey === 'volume' ? (sortDir === 'desc' ? '↓' : '↑') : ''}
                          </button>
                        </th>
                        <th className="px-3 py-2.5">App</th>
                        <th className="px-4 py-2.5 text-right">24h Trend</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--surface-line)]">
                      {visibleTokens.map((t) => {
                        const isUp = t.change24h >= 0;
                        const netUp = t.netFlowUsd >= 0;
                        const flowWidth = Math.min(
                          100,
                          Math.max(12, Math.round((Math.abs(t.netFlowUsd) / maxTokenFlowAbs) * 100)),
                        );

                        return (
                          <tr
                            key={t.symbol}
                            onClick={() => openTokenModal(t.symbol)}
                            className="group cursor-pointer transition-colors hover:bg-[var(--surface-sunken)]"
                          >
                            <td className="px-4 py-2.5">
                              <div className="flex items-center gap-2.5">
                                <CoinLogo
                                  hash={t.iconHash}
                                  src={t.logoUri}
                                  symbol={t.symbol}
                                  size={24}
                                />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-mono text-xs font-bold text-[var(--text-primary)]">
                                      {t.symbol}
                                    </span>
                                    <span className="rounded-[3px] border border-[var(--ink-border)] bg-[var(--surface-sunken)] px-1 py-[1px] font-mono text-[9px] font-bold text-[var(--text-secondary)]">
                                      {t.venue}
                                    </span>
                                  </div>
                                  <div className="truncate text-[11px] text-[var(--text-tertiary)]">
                                    {t.name}
                                  </div>
                                </div>
                              </div>
                            </td>

                            <td className="px-3 py-2.5 text-right font-mono text-xs font-semibold text-[var(--text-primary)] tabular-nums">
                              {formatPrice(t.price)}
                            </td>

                            <td
                              className={`px-3 py-2.5 text-right font-mono text-xs font-bold tabular-nums ${
                                isUp ? 'text-[var(--up)]' : 'text-[var(--down)]'
                              }`}
                            >
                              {isUp ? '+' : ''}
                              {t.change24h.toFixed(2)}%
                            </td>

                            <td className="px-3 py-2.5 text-right font-mono text-xs text-[var(--text-secondary)] tabular-nums">
                              {t.marketCap > 0 ? formatUsdCompact(t.marketCap) : '—'}
                            </td>

                            <td className="px-3 py-2.5 text-right">
                              <div className="ml-auto flex max-w-[140px] flex-col items-end gap-1">
                                <span
                                  className={`font-mono text-xs font-bold tabular-nums ${
                                    netUp ? 'text-[var(--up)]' : 'text-[var(--down)]'
                                  }`}
                                >
                                  {formatSignedUsd(t.netFlowUsd)}
                                </span>
                                <div className="h-1.5 w-24 overflow-hidden rounded-[2px] bg-[var(--surface-sunken)]">
                                  <div
                                    className={`h-full ${netUp ? 'bg-[var(--up)]' : 'bg-[var(--down)]'}`}
                                    style={{ width: `${flowWidth}%` }}
                                  />
                                </div>
                              </div>
                            </td>

                            <td className="px-3 py-2.5 text-right font-mono text-xs text-[var(--text-secondary)] tabular-nums">
                              {formatUsdCompact(t.volume24h)}
                            </td>

                            <td className="px-3 py-2.5">
                              <span className="inline-flex items-center gap-1 rounded-[3px] border border-[var(--ink-border)] bg-[var(--surface-card)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--text-primary)]">
                                {t.dominantApp}
                              </span>
                            </td>

                            <td className="px-2.5 py-2 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <Sparkline
                                  data={t.sparkline}
                                  width={60}
                                  height={22}
                                  tone={isUp ? 'up' : 'down'}
                                  label={`${t.symbol} 24h trend`}
                                />
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    sendToTrade(t.symbol);
                                  }}
                                  className="rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-surface)]"
                                  aria-label={`Trade ${t.symbol}`}
                                >
                                  Trade
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                      {!loading && visibleTokens.length === 0 && (
                        <tr>
                          <td
                            colSpan={8}
                            className="px-4 py-10 text-center text-sm text-[var(--text-tertiary)]"
                          >
                            No tokens match the current filter.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        ) : (
          /* ── pay.sh Metered API Catalog ────────────────────────── */
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label="pay.sh APIs">
            {visibleApis.map((p) => (
              <div key={p.slug} className="card flex flex-col justify-between p-4">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-[var(--text-primary)]">{p.title}</h3>
                      <p className="font-mono text-[11px] text-[var(--text-tertiary)]">{p.slug}</p>
                    </div>
                    <span className="rounded-[3px] border border-[var(--ink-border)] bg-[var(--surface-sunken)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--text-primary)]">
                      {p.freeTier || p.minPriceUsd <= 0 || p.maxPriceUsd <= 0
                        ? 'FREE'
                        : `$${p.minPriceUsd.toFixed(3)}`}
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {p.description}
                  </p>
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-[var(--surface-line)] pt-2.5">
                  <span className="font-mono text-[10px] uppercase text-[var(--text-tertiary)]">
                    {p.category}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      sendToChat(`Run ${p.title} (${p.slug}) on current Solana market conditions`)
                    }
                    className="btn-primary !px-2.5 !py-1 text-xs"
                  >
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                    Ask AI
                    <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </section>
        )}
      </div>
    </div>
  );
}
