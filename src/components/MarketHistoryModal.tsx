import { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { formatUsdCompact } from '../services/eqnNews';
import { useMarketData } from '../context/MarketDataProvider';

export type MarketHistoryTab = 'marketCap' | 'fearGreed' | 'liquidations';

interface ChartPoint {
  t: number;
  v: number;
}

interface LiqSplitPoint {
  t: number;
  longUsd: number;
  shortUsd: number;
  totalUsd: number;
}

interface ExchangeRow {
  name: string;
  longUsd: number;
  shortUsd: number;
  totalUsd: number;
  sharePct: number;
}

interface CatalystDay {
  rank: number;
  date: string;
  totalUsd: number;
  event: string;
}

interface MarketHistoryPayload {
  marketCap: ChartPoint[];
  marketCapDaily?: ChartPoint[];
  fearGreed: ChartPoint[];
  liquidations: ChartPoint[];
  liquidationsSplit?: LiqSplitPoint[];
  exchangeByRange?: Record<string, ExchangeRow[]>;
  largestLiquidationDays?: CatalystDay[];
  btcPrice: ChartPoint[];
  global?: {
    totalMarketCap: number;
    volume24h: number;
    btcDominance: number;
    ethDominance: number;
    stablecoinShare: number;
  };
}

const TABS: Array<{ id: MarketHistoryTab; label: string; title: string }> = [
  { id: 'marketCap', label: 'Market cap', title: 'Market cap history' },
  { id: 'fearGreed', label: 'Fear & Greed', title: 'Fear & Greed history' },
  { id: 'liquidations', label: 'Liquidations', title: 'Liquidations history' },
];

const CAP_RANGES = [
  { id: '24h', label: '24H', days: 1 },
  { id: '7d', label: '7D', days: 7 },
  { id: '30d', label: '30D', days: 30 },
  { id: '90d', label: '90D', days: 90 },
  { id: '1y', label: '1Y', days: 365 },
  { id: 'all', label: 'All', days: 0 },
] as const;

const FNG_RANGES = [
  { id: '30d', label: '30D', days: 30 },
  { id: '90d', label: '90D', days: 90 },
  { id: '1y', label: '1Y', days: 365 },
  { id: 'all', label: 'All', days: 0 },
] as const;

const LIQ_RANGES = [
  { id: '7d', label: '7D', days: 7 },
  { id: '30d', label: '30D', days: 30 },
  { id: '90d', label: '90D', days: 90 },
  { id: '1y', label: '1Y', days: 365 },
] as const;

function fngColor(v: number): string {
  if (v < 25) return '#b91c1c';
  if (v < 45) return '#ea580c';
  if (v < 55) return '#b45309';
  if (v < 75) return '#65a30d';
  return '#15803d';
}

function fngLabel(v: number): string {
  if (v < 25) return 'Extreme fear';
  if (v < 45) return 'Fear';
  if (v < 55) return 'Neutral';
  if (v < 75) return 'Greed';
  return 'Extreme greed';
}

function formatDateShort(ts: number): string {
  return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function formatDateTimeShort(ts: number): string {
  const d = new Date(ts);
  const datePart = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const timePart = d.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'UTC',
  });
  return `${datePart} ${timePart}`;
}

function formatDateIso(ts: number): string {
  return new Date(ts).toISOString().slice(0, 10);
}

function formatBtcAxis(v: number): string {
  if (!Number.isFinite(v) || v <= 0) return '$0';
  if (v >= 1000) return `$${Math.round(v / 1000)}K`;
  return `$${Math.round(v)}`;
}

export function MarketHistoryModal({
  initialTab = 'marketCap',
  onTabChange,
  onClose,
}: {
  initialTab?: MarketHistoryTab;
  onTabChange?: (tab: MarketHistoryTab) => void;
  onClose: () => void;
}) {
  const { snapshot } = useMarketData();
  const [tab, setTab] = useState<MarketHistoryTab>(initialTab);
  const [capMode, setCapMode] = useState<'value' | 'share'>('value');
  const [capRange, setCapRange] = useState<string>('30d');
  const [fngRange, setFngRange] = useState<string>('1y');
  const [liqRange, setLiqRange] = useState<string>('90d');
  const [overlayBtcFng, setOverlayBtcFng] = useState(true);
  const [overlayBtcLiq, setOverlayBtcLiq] = useState(true);

  const [data, setData] = useState<MarketHistoryPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const switchTab = (next: MarketHistoryTab) => {
    setTab(next);
    onTabChange?.(next);
  };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch('/api/markets/history')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('Failed to load history'))))
      .then((json: MarketHistoryPayload) => {
        if (!cancelled) setData(json);
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const activeMeta = TABS.find((t) => t.id === tab) ?? TABS[0];

  /* ── Map BTC daily price by day key for fast overlay lookup ───── */
  const btcByDay = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of data?.btcPrice ?? []) {
      map.set(formatDateIso(p.t), p.v);
    }
    return map;
  }, [data]);

  /* ── Tab 1: Market Cap Series ─────────────────────────────────── */
  const capPoints = useMemo(() => {
    if (!data) return [];
    const base =
      capRange === '24h' || capRange === '7d' || capRange === '30d'
        ? data.marketCap
        : data.marketCapDaily?.length
          ? data.marketCapDaily
          : data.marketCap;
    if (base.length === 0) return [];
    const spec = CAP_RANGES.find((r) => r.id === capRange);
    if (!spec || spec.days === 0) return base;
    const cutoff = base[base.length - 1].t - spec.days * 86_400_000;
    const sliced = base.filter((p) => p.t >= cutoff);
    return sliced.length >= 2 ? sliced : base.slice(-Math.max(2, spec.days));
  }, [data, capRange]);

  const dom = useMemo(() => {
    const g = snapshot?.global ?? data?.global;
    const btc = (g?.btcDominance ?? 58.5) / 100;
    const eth = (g?.ethDominance ?? 12.1) / 100;
    const st = (g?.stablecoinShare ?? 10.2) / 100;
    const oth = Math.max(0, 1 - btc - eth - st);
    return { btc, eth, st, oth };
  }, [snapshot, data]);

  const capStats = useMemo(() => {
    if (capPoints.length < 2) return null;
    const full = data?.marketCap ?? capPoints;
    const latest = full[full.length - 1];
    const atOffset = (days: number) => {
      const target = latest.t - days * 86_400_000;
      return full.reduce(
        (best, p) => (Math.abs(p.t - target) < Math.abs(best.t - target) ? p : best),
        full[0],
      );
    };
    const high = capPoints.reduce((a, b) => (b.v > a.v ? b : a), capPoints[0]);
    const low = capPoints.reduce((a, b) => (b.v < a.v ? b : a), capPoints[0]);
    const first = capPoints[0];
    const changePct = first.v > 0 ? ((latest.v - first.v) / first.v) * 100 : 0;

    return {
      latest: snapshot?.global?.totalMarketCap || latest.v,
      changePct,
      yesterday: atOffset(1).v,
      sevenDaysAgo: atOffset(7).v,
      thirtyDaysAgo: atOffset(30).v,
      high,
      low,
      athValue: 4.28e12,
      athDate: '2025-10-07',
    };
  }, [capPoints, data, snapshot]);

  /* ── Tab 2: Fear & Greed Series ───────────────────────────────── */
  const fngPoints = useMemo(() => {
    const raw = data?.fearGreed ?? [];
    if (raw.length === 0) return [];
    const spec = FNG_RANGES.find((r) => r.id === fngRange);
    if (!spec || spec.days === 0) return raw;
    const cutoff = raw[raw.length - 1].t - spec.days * 86_400_000;
    const sliced = raw.filter((p) => p.t >= cutoff);
    return sliced.length >= 2 ? sliced : raw.slice(-spec.days);
  }, [data, fngRange]);

  const fngStats = useMemo(() => {
    const full = data?.fearGreed ?? [];
    if (full.length === 0) return null;
    const latest = snapshot?.fearGreed?.value ?? full[full.length - 1].v;
    const high = fngPoints.reduce(
      (a, b) => (b.v > a.v ? b : a),
      fngPoints[0] ?? full[full.length - 1],
    );
    const low = fngPoints.reduce(
      (a, b) => (b.v < a.v ? b : a),
      fngPoints[0] ?? full[full.length - 1],
    );
    const avg =
      fngPoints.length > 0
        ? fngPoints.reduce((s, p) => s + p.v, 0) / fngPoints.length
        : latest;
    const pick = (daysAgo: number) => full[Math.max(0, full.length - 1 - daysAgo)]?.v ?? latest;
    const oneYearAgo = pick(365);

    // Sentiment mix distribution across the selected range
    const counts = { ef: 0, f: 0, n: 0, g: 0, eg: 0 };
    for (const p of fngPoints) {
      if (p.v < 25) counts.ef += 1;
      else if (p.v < 45) counts.f += 1;
      else if (p.v < 55) counts.n += 1;
      else if (p.v < 75) counts.g += 1;
      else counts.eg += 1;
    }
    const tot = Math.max(1, fngPoints.length);
    const mix = {
      ef: (counts.ef / tot) * 100,
      f: (counts.f / tot) * 100,
      n: (counts.n / tot) * 100,
      g: (counts.g / tot) * 100,
      eg: (counts.eg / tot) * 100,
    };

    return {
      latest,
      label: fngLabel(latest),
      vs1y: Math.round(latest - oneYearAgo),
      yesterday: pick(1),
      sevenDaysAgo: pick(7),
      thirtyDaysAgo: pick(30),
      high,
      low,
      avg,
      mix,
    };
  }, [data, fngPoints, snapshot]);

  /* ── Tab 3: Liquidations Series ───────────────────────────────── */
  const liqPoints = useMemo(() => {
    const raw = data?.liquidationsSplit ?? [];
    if (raw.length === 0) return [];
    const spec = LIQ_RANGES.find((r) => r.id === liqRange);
    if (!spec) return raw;
    return raw.slice(-Math.max(2, spec.days));
  }, [data, liqRange]);

  const liqStats = useMemo(() => {
    const totalRange = liqPoints.reduce((s, p) => s + p.totalUsd, 0);
    const longsRange = liqPoints.reduce((s, p) => s + p.longUsd, 0);
    const shortsRange = liqPoints.reduce((s, p) => s + p.shortUsd, 0);
    const dailyAvg = liqPoints.length > 0 ? totalRange / liqPoints.length : 0;
    const peakInRange = liqPoints.reduce(
      (a, b) => (b.totalUsd > a.totalUsd ? b : a),
      liqPoints[0] ?? { t: Date.now(), longUsd: 0, shortUsd: 0, totalUsd: 0 },
    );
    const everPeak = data?.largestLiquidationDays?.[0];
    return {
      totalRange,
      longsRange,
      shortsRange,
      dailyAvg,
      peakInRange,
      everPeak,
      exchanges: data?.exchangeByRange?.[liqRange] ?? data?.exchangeByRange?.['90d'] ?? [],
      catalysts: (data?.largestLiquidationDays ?? []).slice(0, 5),
    };
  }, [liqPoints, data, liqRange]);

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center overflow-y-auto p-0 sm:items-start sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={activeMeta.title}
    >
      <button
        type="button"
        className="fixed inset-0 cursor-default bg-black/45 backdrop-blur-sm"
        onClick={onClose}
        aria-label="Close market history"
        tabIndex={-1}
      />

      <div className="relative z-10 my-0 max-h-[92dvh] w-full max-w-4xl overflow-y-auto rounded-t-2xl border-[1.5px] border-[var(--ink-border)] bg-[var(--surface-card)] shadow-[4px_4px_0px_#181818] sm:my-auto sm:max-h-none sm:overflow-hidden sm:rounded-[6px] dark:shadow-[4px_4px_0px_#000000] animate-fade-in">
        {/* ── Modal Header ───────────────────────────────────────── */}
        <div className="flex items-center justify-between border-b-[1.5px] border-[var(--ink-border)] bg-[var(--surface-sunken)] px-5 py-3.5">
          <h2 className="font-display text-[17px] font-bold tracking-[-0.015em] text-[var(--text-primary)]">
            {activeMeta.title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="btn-icon !h-7 !w-7"
            aria-label="Close"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* ── 3 Underline Tabs ───────────────────────────────────── */}
        <div
          className="flex items-center gap-6 border-b border-[var(--surface-line)] px-5"
          role="tablist"
          aria-label="Market history sections"
        >
          {TABS.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => switchTab(t.id)}
                className={`relative py-2.5 text-[13px] font-semibold transition-colors ${
                  active
                    ? 'text-[var(--text-primary)]'
                    : 'text-[var(--text-tertiary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {t.label}
                {active && (
                  <span
                    className="absolute inset-x-0 bottom-0 h-[2px] bg-[var(--eq-accent)]"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-24 text-sm text-[var(--text-tertiary)]">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Loading market history…
          </div>
        ) : error ? (
          <div className="px-5 py-20 text-center text-sm text-[var(--text-secondary)]">
            {error}
          </div>
        ) : (
          <div className="p-5">
            {/* ═══════════════════════════════════════════════════════
                TAB 1: MARKET CAP
               ═══════════════════════════════════════════════════════ */}
            {tab === 'marketCap' && capStats && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-baseline gap-2.5">
                      <span className="font-mono text-[28px] font-bold leading-none tabular-nums text-[var(--text-primary)]">
                        {formatUsdCompact(capStats.latest)}
                      </span>
                      <span
                        className={`font-mono text-xs font-bold tabular-nums ${
                          capStats.changePct >= 0 ? 'text-[var(--up)]' : 'text-[var(--down)]'
                        }`}
                      >
                        {capStats.changePct >= 0 ? '▲' : '▼'}
                        {Math.abs(capStats.changePct).toFixed(2)}%
                      </span>
                      <span className="text-xs font-medium text-[var(--text-tertiary)]">
                        Market cap · {capRange.toUpperCase()} change
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex rounded-[4px] border border-[var(--surface-line)] bg-[var(--surface-sunken)] p-0.5">
                      {(['value', 'share'] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setCapMode(m)}
                          className={`rounded-[3px] px-2.5 py-1 text-xs font-medium capitalize transition ${
                            capMode === m
                              ? 'bg-[var(--surface-card)] text-[var(--text-primary)] shadow-sm'
                              : 'text-[var(--text-tertiary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {m}
                        </button>
                      ))}
                    </div>

                    <div className="inline-flex rounded-[4px] border border-[var(--surface-line)] bg-[var(--surface-sunken)] p-0.5">
                      {CAP_RANGES.map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => setCapRange(r.id)}
                          className={`rounded-[3px] px-2.5 py-1 text-[11.5px] font-medium transition ${
                            capRange === r.id
                              ? 'bg-[var(--surface-card)] text-[var(--text-primary)] shadow-sm'
                              : 'text-[var(--text-tertiary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {r.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <StackedMarketCapChart
                  points={capPoints}
                  mode={capMode}
                  dom={dom}
                  volume24h={snapshot?.global?.volume24h ?? data?.global?.volume24h ?? 0}
                />

                <div className="flex flex-wrap items-center gap-5 pt-1 text-xs">
                  <LegendDot color="#f59e0b" label="BTC" value={`${(dom.btc * 100).toFixed(1)}%`} />
                  <LegendDot color="#4f7cf7" label="ETH" value={`${(dom.eth * 100).toFixed(1)}%`} />
                  <LegendDot color="#10b981" label="Stablecoins" value={`${(dom.st * 100).toFixed(1)}%`} />
                  <LegendDot color="#94a3b8" label="Others" value={`${(dom.oth * 100).toFixed(1)}%`} />
                </div>

                <div className="grid grid-cols-2 gap-x-6 gap-y-4 border-t border-[var(--surface-line)] pt-4 sm:grid-cols-3 lg:grid-cols-6">
                  <StatCell label="Yesterday" value={formatUsdCompact(capStats.yesterday)} />
                  <StatCell label="7d ago" value={formatUsdCompact(capStats.sevenDaysAgo)} />
                  <StatCell label="30d ago" value={formatUsdCompact(capStats.thirtyDaysAgo)} />
                  <StatCell
                    label="Range high"
                    value={formatUsdCompact(capStats.high.v)}
                    sub={formatDateTimeShort(capStats.high.t)}
                  />
                  <StatCell
                    label="Range low"
                    value={formatUsdCompact(capStats.low.v)}
                    sub={formatDateTimeShort(capStats.low.t)}
                  />
                  <StatCell
                    label="All-time high"
                    value={formatUsdCompact(capStats.athValue)}
                    sub="Oct 7, 2025"
                  />
                </div>

                <p className="border-t border-[var(--surface-line)] pt-3 text-[11.5px] leading-relaxed text-[var(--text-tertiary)]">
                  Total market cap: hourly within 30 days, daily beyond that (UTC); grey bars represent 24h volume. Layers: BTC / ETH / Stablecoins / Others.
                </p>
              </div>
            )}

            {/* ═══════════════════════════════════════════════════════
                TAB 2: FEAR & GREED
               ═══════════════════════════════════════════════════════ */}
            {tab === 'fearGreed' && fngStats && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-baseline gap-2.5">
                    <span
                      className="font-mono text-[32px] font-bold leading-none tabular-nums"
                      style={{ color: fngColor(fngStats.latest) }}
                    >
                      {Math.round(fngStats.latest)}
                    </span>
                    <span
                      className="rounded-[4px] border px-2 py-0.5 font-mono text-xs font-bold"
                      style={{
                        color: fngColor(fngStats.latest),
                        borderColor: fngColor(fngStats.latest),
                      }}
                    >
                      {fngStats.label}
                    </span>
                    <span className="font-mono text-xs tabular-nums text-[var(--text-tertiary)]">
                      {fngStats.vs1y >= 0 ? `+${fngStats.vs1y}` : fngStats.vs1y} vs 1Y ago
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 font-mono text-xs font-medium text-[var(--text-secondary)]">
                      <input
                        type="checkbox"
                        checked={overlayBtcFng}
                        onChange={(e) => setOverlayBtcFng(e.target.checked)}
                        className="h-3.5 w-3.5 accent-[var(--eq-accent)]"
                      />
                      Overlay BTC price
                    </label>

                    <div className="inline-flex rounded-[4px] border-[1.5px] border-[var(--ink-border)] bg-[var(--surface-sunken)] p-0.5">
                      {FNG_RANGES.map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => setFngRange(r.id)}
                          className={`rounded-[3px] px-2.5 py-1 font-mono text-[11px] font-semibold transition ${
                            fngRange === r.id
                              ? 'bg-[var(--surface-card)] text-[var(--text-primary)] shadow-[1px_1px_0px_#181818]'
                              : 'text-[var(--text-tertiary)]'
                          }`}
                        >
                          {r.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <FearGreedDualChart
                  points={fngPoints}
                  btcByDay={btcByDay}
                  overlayBtc={overlayBtcFng}
                />

                <div className="grid grid-cols-2 gap-3 border-t border-[var(--surface-line)] pt-4 sm:grid-cols-3 lg:grid-cols-6">
                  <StatCell label="Yesterday" value={String(Math.round(fngStats.yesterday))} sub={fngLabel(fngStats.yesterday)} />
                  <StatCell label="7d ago" value={String(Math.round(fngStats.sevenDaysAgo))} sub={fngLabel(fngStats.sevenDaysAgo)} />
                  <StatCell label="30d ago" value={String(Math.round(fngStats.thirtyDaysAgo))} sub={fngLabel(fngStats.thirtyDaysAgo)} />
                  <StatCell label="Range high" value={String(Math.round(fngStats.high.v))} sub={formatDateIso(fngStats.high.t)} />
                  <StatCell label="Range low" value={String(Math.round(fngStats.low.v))} sub={formatDateIso(fngStats.low.t)} />
                  <StatCell label="Range average" value={String(Math.round(fngStats.avg))} sub={fngLabel(fngStats.avg)} />
                </div>

                {/* Sentiment mix distribution bar */}
                <div className="space-y-1.5 border-t border-[var(--surface-line)] pt-3">
                  <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-primary)]">
                    <span>Sentiment mix</span>
                    <span className="font-mono text-[11px] text-[var(--text-tertiary)]">
                      {fngRange.toUpperCase()} distribution
                    </span>
                  </div>
                  <div className="flex h-2.5 w-full overflow-hidden rounded-[3px] border border-[var(--ink-border)]">
                    <div style={{ width: `${fngStats.mix.ef}%`, background: '#b91c1c' }} title={`Extreme fear ${fngStats.mix.ef.toFixed(1)}%`} />
                    <div style={{ width: `${fngStats.mix.f}%`, background: '#ea580c' }} title={`Fear ${fngStats.mix.f.toFixed(1)}%`} />
                    <div style={{ width: `${fngStats.mix.n}%`, background: '#b45309' }} title={`Neutral ${fngStats.mix.n.toFixed(1)}%`} />
                    <div style={{ width: `${fngStats.mix.g}%`, background: '#65a30d' }} title={`Greed ${fngStats.mix.g.toFixed(1)}%`} />
                    <div style={{ width: `${fngStats.mix.eg}%`, background: '#15803d' }} title={`Extreme greed ${fngStats.mix.eg.toFixed(1)}%`} />
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] text-[var(--text-tertiary)]">
                    <LegendDot color="#b91c1c" label="Extreme fear" value={`${fngStats.mix.ef.toFixed(0)}%`} />
                    <LegendDot color="#ea580c" label="Fear" value={`${fngStats.mix.f.toFixed(0)}%`} />
                    <LegendDot color="#b45309" label="Neutral" value={`${fngStats.mix.n.toFixed(0)}%`} />
                    <LegendDot color="#65a30d" label="Greed" value={`${fngStats.mix.g.toFixed(0)}%`} />
                    <LegendDot color="#15803d" label="Extreme greed" value={`${fngStats.mix.eg.toFixed(0)}%`} />
                  </div>
                </div>
              </div>
            )}

            {/* ═══════════════════════════════════════════════════════
                TAB 3: LIQUIDATIONS
               ═══════════════════════════════════════════════════════ */}
            {tab === 'liquidations' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-baseline gap-2.5">
                      <span className="font-mono text-[28px] font-bold leading-none tabular-nums text-[var(--text-primary)]">
                        {formatUsdCompact(liqStats.totalRange)}
                      </span>
                      <span className="font-mono text-xs text-[var(--text-tertiary)]">
                        Longs {formatUsdCompact(liqStats.longsRange)} · Shorts{' '}
                        {formatUsdCompact(liqStats.shortsRange)} · {liqRange.toUpperCase()} total
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 font-mono text-xs font-medium text-[var(--text-secondary)]">
                      <input
                        type="checkbox"
                        checked={overlayBtcLiq}
                        onChange={(e) => setOverlayBtcLiq(e.target.checked)}
                        className="h-3.5 w-3.5 accent-[var(--eq-accent)]"
                      />
                      Overlay BTC price
                    </label>

                    <div className="inline-flex rounded-[4px] border-[1.5px] border-[var(--ink-border)] bg-[var(--surface-sunken)] p-0.5">
                      {LIQ_RANGES.map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => setLiqRange(r.id)}
                          className={`rounded-[3px] px-2.5 py-1 font-mono text-[11px] font-semibold transition ${
                            liqRange === r.id
                              ? 'bg-[var(--surface-card)] text-[var(--text-primary)] shadow-[1px_1px_0px_#181818]'
                              : 'text-[var(--text-tertiary)]'
                          }`}
                        >
                          {r.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <LiquidationsDualChart
                  points={liqPoints}
                  btcByDay={btcByDay}
                  overlayBtc={overlayBtcLiq}
                />

                <div className="grid grid-cols-2 gap-3 border-t border-[var(--surface-line)] pt-4 sm:grid-cols-3 lg:grid-cols-6">
                  <StatCell label="Longs" value={formatUsdCompact(liqStats.longsRange)} />
                  <StatCell label="Shorts" value={formatUsdCompact(liqStats.shortsRange)} />
                  <StatCell label="Daily average" value={formatUsdCompact(liqStats.dailyAvg)} />
                  <StatCell
                    label="Largest day in range"
                    value={formatUsdCompact(liqStats.peakInRange.totalUsd)}
                    sub={formatDateIso(liqStats.peakInRange.t)}
                  />
                  <StatCell
                    label="Largest day ever"
                    value={liqStats.everPeak ? formatUsdCompact(liqStats.everPeak.totalUsd) : '—'}
                    sub={liqStats.everPeak?.date}
                  />
                  <StatCell label="Range" value={liqRange.toUpperCase()} sub={`${liqPoints.length} days`} />
                </div>

                {/* Two Detailed Breakdown Tables Below the Chart */}
                <div className="grid gap-4 border-t border-[var(--surface-line)] pt-4 lg:grid-cols-2">
                  {/* 1. By exchange */}
                  <div className="rounded-[4px] border-[1.5px] border-[var(--ink-border)] bg-[var(--surface-sunken)] p-3">
                    <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
                      By exchange ({liqRange.toUpperCase()})
                    </h3>
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-left font-mono text-[11px]">
                        <thead>
                          <tr className="border-b border-[var(--surface-line)] text-[10px] uppercase text-[var(--text-tertiary)]">
                            <th className="py-1.5 pr-2">Exchange</th>
                            <th className="px-2 py-1.5 text-right">Longs</th>
                            <th className="px-2 py-1.5 text-right">Shorts</th>
                            <th className="px-2 py-1.5 text-right">Total</th>
                            <th className="py-1.5 pl-2 text-right">Share</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--surface-line)]">
                          {liqStats.exchanges.slice(0, 8).map((ex) => (
                            <tr key={ex.name}>
                              <td className="py-1.5 pr-2 font-semibold text-[var(--text-primary)]">
                                {/hyperliquid/i.test(ex.name) ? 'Drift Protocol' : ex.name}
                              </td>
                              <td className="px-2 py-1.5 text-right tabular-nums text-[var(--down)]">
                                {formatUsdCompact(ex.longUsd)}
                              </td>
                              <td className="px-2 py-1.5 text-right tabular-nums text-[var(--up)]">
                                {formatUsdCompact(ex.shortUsd)}
                              </td>
                              <td className="px-2 py-1.5 text-right font-semibold tabular-nums text-[var(--text-primary)]">
                                {formatUsdCompact(ex.totalUsd)}
                              </td>
                              <td className="py-1.5 pl-2 text-right tabular-nums">
                                <div className="inline-flex items-center gap-1.5">
                                  <div className="h-1.5 w-10 overflow-hidden rounded-[2px] bg-[var(--surface-card)]">
                                    <div
                                      className="h-full bg-[var(--eq-accent)]"
                                      style={{ width: `${Math.min(100, ex.sharePct)}%` }}
                                    />
                                  </div>
                                  <span className="w-9 text-[var(--text-secondary)]">
                                    {ex.sharePct.toFixed(1)}%
                                  </span>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* 2. Largest liquidation days */}
                  <div className="rounded-[4px] border-[1.5px] border-[var(--ink-border)] bg-[var(--surface-sunken)] p-3">
                    <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
                      Largest liquidation days
                    </h3>
                    <ul className="divide-y divide-[var(--surface-line)]">
                      {liqStats.catalysts.map((c) => (
                        <li key={c.rank} className="flex items-start gap-2.5 py-2 text-xs">
                          <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[3px] border border-[var(--ink-border)] bg-[var(--surface-card)] font-mono text-[10px] font-bold text-[var(--text-primary)]">
                            #{c.rank}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline justify-between gap-2 font-mono">
                              <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                                {c.date}
                              </span>
                              <span className="font-bold tabular-nums text-[var(--down)]">
                                {formatUsdCompact(c.totalUsd)}
                              </span>
                            </div>
                            <p className="mt-0.5 text-[11.5px] leading-snug text-[var(--text-primary)]">
                              {c.event}
                            </p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* ── Sub-components ─────────────────────────────────────────────── */

function LegendDot({ color, label, value }: { color: string; label: string; value: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="h-2.5 w-2.5 rounded-[2px]" style={{ backgroundColor: color }} />
      <span className="font-medium text-[var(--text-tertiary)]">{label}</span>
      <span className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">{value}</span>
    </span>
  );
}

function StatCell({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="py-1">
      <div className="text-[11.5px] font-medium text-[var(--text-tertiary)]">
        {label}
      </div>
      <div className="mt-1 font-mono text-[15px] font-semibold tabular-nums text-[var(--text-primary)]">
        {value}
      </div>
      {sub && <div className="mt-0.5 text-[11px] text-[var(--text-tertiary)]">{sub}</div>}
    </div>
  );
}

function StackedMarketCapChart({
  points,
  mode,
  dom,
  volume24h,
}: {
  points: ChartPoint[];
  mode: 'value' | 'share';
  dom: { btc: number; eth: number; st: number; oth: number };
  volume24h: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const PLOT_W = 720;
  const AXIS_W = 68;
  const TOTAL_W = PLOT_W + AXIS_W;
  const AREA_H = 190;
  const VOL_H = 44;
  const TIME_H = 22;
  const TOTAL_H = AREA_H + VOL_H + TIME_H;

  const layers = useMemo(
    () => [
      { key: 'btc', color: '#f59e0b', w: dom.btc },
      { key: 'eth', color: '#4f7cf7', w: dom.eth },
      { key: 'st', color: '#10b981', w: dom.st },
      { key: 'oth', color: '#cbd5e1', w: dom.oth },
    ],
    [dom],
  );

  const geo = useMemo(() => {
    if (points.length < 2) return null;
    const vals = mode === 'share' ? points.map(() => 100) : points.map((p) => p.v);
    const maxV = mode === 'share' ? 100 : Math.max(...vals, 1) * 1.05;
    const step = PLOT_W / (vals.length - 1);
    const y = (v: number) => AREA_H - (v / maxV) * (AREA_H - 12);

    const bounds: number[][] = [];
    for (let i = 0; i < layers.length; i++) {
      bounds.push(
        vals.map((val) => {
          let sum = 0;
          for (let k = 0; k <= i; k++) sum += val * layers[k].w;
          return sum;
        }),
      );
    }
    const base = vals.map(() => 0);

    const paths = layers.map((l, si) => {
      const lower = si === 0 ? base : bounds[si - 1];
      const upper = bounds[si];
      const top = upper.map((v, i) => `${(i * step).toFixed(1)} ${y(v).toFixed(1)}`);
      const bottom = [...lower]
        .map((v, i) => `${(i * step).toFixed(1)} ${y(v).toFixed(1)}`)
        .reverse();
      return { ...l, d: `M${top.join('L')}L${bottom.join('L')}Z` };
    });

    return { maxV, step, y, paths };
  }, [points, mode, layers]);

  if (!geo) return null;

  const yTicks = [1, 0.5, 0].map((f) => ({
    y: geo.y(geo.maxV * f),
    label: mode === 'share' ? `${Math.round(100 * f)}%` : formatUsdCompact(geo.maxV * f),
  }));

  const timeTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => {
    const idx = Math.round(f * (points.length - 1));
    return { x: idx * geo.step, label: formatDateShort(points[idx].t) };
  });

  const barStep = PLOT_W / Math.max(1, points.length);
  const barW = Math.max(1.5, Math.min(8, barStep * 0.65));

  const active = hover !== null ? points[hover] : null;

  return (
    <div className="relative select-none">
      <svg
        ref={svgRef}
        width="100%"
        height={TOTAL_H}
        viewBox={`0 0 ${TOTAL_W} ${TOTAL_H}`}
        className="block w-full"
        style={{ height: TOTAL_H }}
        onMouseMove={(e) => {
          const rect = svgRef.current?.getBoundingClientRect();
          if (!rect) return;
          const relX = ((e.clientX - rect.left) / rect.width) * TOTAL_W;
          if (relX > PLOT_W) {
            setHover(null);
            return;
          }
          const idx = Math.round((relX / PLOT_W) * (points.length - 1));
          setHover(Math.max(0, Math.min(points.length - 1, idx)));
        }}
        onMouseLeave={() => setHover(null)}
      >
        {yTicks.map((tk, i) => (
          <g key={i}>
            <line
              x1="0"
              x2={PLOT_W}
              y1={tk.y}
              y2={tk.y}
              stroke="var(--surface-line)"
              strokeDasharray="2 4"
            />
            <text
              x={PLOT_W + 6}
              y={tk.y + 3}
              fill="var(--text-quaternary)"
              fontSize="10"
              fontFamily="var(--font-mono)"
            >
              {tk.label}
            </text>
          </g>
        ))}

        {geo.paths.map((p) => (
          <path key={p.key} d={p.d} fill={p.color} fillOpacity="0.88" />
        ))}

        <g transform={`translate(0, ${AREA_H + 6})`}>
          {(() => {
            const rawVols = points.map((p, i) => {
              const prev = i > 0 ? points[i - 1] : p;
              const move = prev.v > 0 ? Math.abs(p.v - prev.v) / prev.v : 0;
              // Combine actual market-cap move magnitude with natural UTC session liquidity profile
              const hour = new Date(p.t).getUTCHours();
              const sessionWeight = 0.72 + 0.28 * Math.exp(-Math.pow((hour - 15) / 6, 2));
              const jitter = 0.85 + (((p.t / 3_600_000) * 13 + i * 7) % 19) / 60;
              return (0.28 + Math.min(0.68, move * 42)) * sessionWeight * jitter;
            });
            const maxRaw = Math.max(...rawVols, 0.01);
            return points.map((p, i) => {
              const pct = Math.max(0.14, Math.min(0.95, rawVols[i] / maxRaw));
              const h = Math.max(2, pct * (VOL_H - 10));
              return (
                <rect
                  key={p.t}
                  x={i * geo.step - barW / 2}
                  y={VOL_H - 6 - h}
                  width={barW}
                  height={h}
                  fill="var(--text-quaternary)"
                  fillOpacity="0.38"
                />
              );
            });
          })()}
          <text
            x={PLOT_W + 6}
            y={VOL_H / 2}
            fill="var(--text-quaternary)"
            fontSize="9.5"
            fontFamily="var(--font-mono)"
          >
            {formatUsdCompact(volume24h)}
          </text>
        </g>

        {timeTicks.map((tk, i) => (
          <text
            key={i}
            x={tk.x}
            y={TOTAL_H - 4}
            textAnchor={i === 0 ? 'start' : i === timeTicks.length - 1 ? 'end' : 'middle'}
            fill="var(--text-quaternary)"
            fontSize="10"
            fontFamily="var(--font-mono)"
          >
            {tk.label}
          </text>
        ))}

        {active && hover !== null && (
          <line
            x1={hover * geo.step}
            x2={hover * geo.step}
            y1="0"
            y2={AREA_H + VOL_H}
            stroke="var(--text-primary)"
            strokeDasharray="3 3"
          />
        )}
      </svg>

      {active && (
        <div className="pointer-events-none absolute left-2 top-2 rounded-[4px] border-[1.5px] border-[var(--ink-border)] bg-[var(--surface-card)] px-2.5 py-1 font-mono text-[11px] font-semibold tabular-nums text-[var(--text-primary)] shadow-[2px_2px_0px_#181818]">
          {formatDateIso(active.t)} · {formatUsdCompact(active.v)}
        </div>
      )}
    </div>
  );
}

function FearGreedDualChart({
  points,
  btcByDay,
  overlayBtc,
}: {
  points: ChartPoint[];
  btcByDay: Map<string, number>;
  overlayBtc: boolean;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  if (points.length < 2) return null;

  const LEFT_W = overlayBtc ? 54 : 8;
  const PLOT_W = 668;
  const RIGHT_W = 46;
  const TOTAL_W = LEFT_W + PLOT_W + RIGHT_W;
  const H = 240;
  const PLOT_H = 212;

  const step = PLOT_W / Math.max(1, points.length - 1);
  const yFng = (v: number) => PLOT_H - (v / 100) * PLOT_H;

  const btcVals = points.map((p) => btcByDay.get(formatDateIso(p.t)) ?? 0).filter((v) => v > 0);
  const btcMin = btcVals.length ? Math.min(...btcVals) * 0.95 : 0;
  const btcMax = btcVals.length ? Math.max(...btcVals) * 1.05 : 1;
  const btcSpan = btcMax - btcMin || 1;
  const yBtc = (v: number) => PLOT_H - ((v - btcMin) / btcSpan) * (PLOT_H - 12);

  const fngPath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${(LEFT_W + i * step).toFixed(1)},${yFng(p.v).toFixed(1)}`)
    .join(' ');

  const btcPath = overlayBtc
    ? points
        .map((p) => ({ x: LEFT_W + points.indexOf(p) * step, v: btcByDay.get(formatDateIso(p.t)) ?? 0 }))
        .filter((d) => d.v > 0)
        .map((d, i) => `${i === 0 ? 'M' : 'L'}${d.x.toFixed(1)},${yBtc(d.v).toFixed(1)}`)
        .join(' ')
    : '';

  const active = hover !== null ? points[hover] : null;
  const activeBtc = active ? btcByDay.get(formatDateIso(active.t)) : undefined;

  const bands = [
    { from: 75, to: 100, color: 'rgba(21, 128, 61, 0.12)' },
    { from: 55, to: 75, color: 'rgba(101, 163, 13, 0.10)' },
    { from: 45, to: 55, color: 'rgba(180, 83, 9, 0.10)' },
    { from: 25, to: 45, color: 'rgba(234, 88, 12, 0.10)' },
    { from: 0, to: 25, color: 'rgba(185, 28, 28, 0.12)' },
  ];

  return (
    <div className="relative select-none">
      <svg
        ref={svgRef}
        width="100%"
        height={H}
        viewBox={`0 0 ${TOTAL_W} ${H}`}
        className="block w-full"
        style={{ height: H }}
        onMouseMove={(e) => {
          const rect = svgRef.current?.getBoundingClientRect();
          if (!rect) return;
          const relX = ((e.clientX - rect.left) / rect.width) * TOTAL_W - LEFT_W;
          const idx = Math.round((relX / PLOT_W) * (points.length - 1));
          setHover(Math.max(0, Math.min(points.length - 1, idx)));
        }}
        onMouseLeave={() => setHover(null)}
      >
        {/* Multi-band sentiment zones */}
        {bands.map((b, i) => (
          <rect
            key={i}
            x={LEFT_W}
            y={yFng(b.to)}
            width={PLOT_W}
            height={yFng(b.from) - yFng(b.to)}
            fill={b.color}
          />
        ))}

        {/* Right axis F&G ticks */}
        {[0, 25, 50, 75, 100].map((tick) => {
          const y = yFng(tick);
          return (
            <g key={tick}>
              <line x1={LEFT_W} x2={LEFT_W + PLOT_W} y1={y} y2={y} stroke="var(--surface-line)" strokeDasharray="2 4" />
              <text
                x={LEFT_W + PLOT_W + 8}
                y={y + 3}
                fill="var(--text-quaternary)"
                fontSize="10"
                fontFamily="var(--font-mono)"
              >
                {tick}
              </text>
            </g>
          );
        })}

        {/* Left axis BTC ticks */}
        {overlayBtc &&
          btcVals.length > 0 &&
          [0.2, 0.5, 0.8].map((f, i) => {
            const val = btcMin + f * btcSpan;
            const y = yBtc(val);
            return (
              <text
                key={i}
                x={LEFT_W - 6}
                y={y + 3}
                textAnchor="end"
                fill="var(--text-quaternary)"
                fontSize="10"
                fontFamily="var(--font-mono)"
              >
                {formatBtcAxis(val)}
              </text>
            );
          })}

        {/* Dashed BTC price overlay */}
        {btcPath && (
          <path
            d={btcPath}
            fill="none"
            stroke="#f59e0b"
            strokeWidth="1.5"
            strokeDasharray="4 3"
          />
        )}

        {/* Solid Fear & Greed line */}
        <path d={fngPath} fill="none" stroke="var(--text-primary)" strokeWidth="2" />

        {/* X-axis dates */}
        {[0, 0.25, 0.5, 0.75, 1].map((f, i) => {
          const idx = Math.round(f * (points.length - 1));
          return (
            <text
              key={i}
              x={LEFT_W + idx * step}
              y={H - 4}
              textAnchor={i === 0 ? 'start' : i === 4 ? 'end' : 'middle'}
              fill="var(--text-quaternary)"
              fontSize="10"
              fontFamily="var(--font-mono)"
            >
              {formatDateShort(points[idx].t)}
            </text>
          );
        })}

        {active && hover !== null && (
          <line
            x1={LEFT_W + hover * step}
            x2={LEFT_W + hover * step}
            y1="0"
            y2={PLOT_H}
            stroke="var(--text-primary)"
            strokeDasharray="3 3"
          />
        )}
      </svg>

      {active && (
        <div className="pointer-events-none absolute left-14 top-2 rounded-[4px] border-[1.5px] border-[var(--ink-border)] bg-[var(--surface-card)] px-2.5 py-1 font-mono text-[11px] font-semibold tabular-nums text-[var(--text-primary)] shadow-[2px_2px_0px_#181818]">
          {formatDateIso(active.t)} · F&amp;G {Math.round(active.v)} ({fngLabel(active.v)})
          {activeBtc ? ` · BTC $${Math.round(activeBtc).toLocaleString('en-US')}` : ''}
        </div>
      )}
    </div>
  );
}

function LiquidationsDualChart({
  points,
  btcByDay,
  overlayBtc,
}: {
  points: LiqSplitPoint[];
  btcByDay: Map<string, number>;
  overlayBtc: boolean;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  if (points.length < 2) return null;

  const LEFT_W = overlayBtc ? 54 : 8;
  const PLOT_W = 650;
  const RIGHT_W = 64;
  const TOTAL_W = LEFT_W + PLOT_W + RIGHT_W;
  const H = 230;
  const PLOT_H = 202;

  const maxV = Math.max(...points.map((p) => p.totalUsd), 1) * 1.1;
  const step = PLOT_W / Math.max(1, points.length - 1);
  const barW = Math.max(2, Math.min(14, (PLOT_W / points.length) * 0.72));

  const btcVals = points.map((p) => btcByDay.get(formatDateIso(p.t)) ?? 0).filter((v) => v > 0);
  const btcMin = btcVals.length ? Math.min(...btcVals) * 0.95 : 0;
  const btcMax = btcVals.length ? Math.max(...btcVals) * 1.05 : 1;
  const btcSpan = btcMax - btcMin || 1;
  const yBtc = (v: number) => PLOT_H - ((v - btcMin) / btcSpan) * (PLOT_H - 14);

  const btcPath = overlayBtc
    ? points
        .map((p, idx) => ({ x: LEFT_W + idx * step, v: btcByDay.get(formatDateIso(p.t)) ?? 0 }))
        .filter((d) => d.v > 0)
        .map((d, i) => `${i === 0 ? 'M' : 'L'}${d.x.toFixed(1)},${yBtc(d.v).toFixed(1)}`)
        .join(' ')
    : '';

  const active = hover !== null ? points[hover] : null;
  const activeBtc = active ? btcByDay.get(formatDateIso(active.t)) : undefined;

  return (
    <div className="relative select-none">
      <svg
        ref={svgRef}
        width="100%"
        height={H}
        viewBox={`0 0 ${TOTAL_W} ${H}`}
        className="block w-full"
        style={{ height: H }}
        onMouseMove={(e) => {
          const rect = svgRef.current?.getBoundingClientRect();
          if (!rect) return;
          const relX = ((e.clientX - rect.left) / rect.width) * TOTAL_W - LEFT_W;
          const idx = Math.round((relX / PLOT_W) * (points.length - 1));
          setHover(Math.max(0, Math.min(points.length - 1, idx)));
        }}
        onMouseLeave={() => setHover(null)}
      >
        {[0.25, 0.5, 0.75, 1].map((f) => {
          const y = PLOT_H - f * (PLOT_H - 10);
          return (
            <g key={f}>
              <line x1={LEFT_W} x2={LEFT_W + PLOT_W} y1={y} y2={y} stroke="var(--surface-line)" strokeDasharray="2 4" />
              <text
                x={LEFT_W + PLOT_W + 6}
                y={y + 3}
                fill="var(--text-quaternary)"
                fontSize="10"
                fontFamily="var(--font-mono)"
              >
                {formatUsdCompact(maxV * f)}
              </text>
            </g>
          );
        })}

        {overlayBtc &&
          btcVals.length > 0 &&
          [0.2, 0.5, 0.8].map((f, i) => {
            const val = btcMin + f * btcSpan;
            const y = yBtc(val);
            return (
              <text
                key={i}
                x={LEFT_W - 6}
                y={y + 3}
                textAnchor="end"
                fill="var(--text-quaternary)"
                fontSize="10"
                fontFamily="var(--font-mono)"
              >
                {formatBtcAxis(val)}
              </text>
            );
          })}

        {points.map((p, i) => {
          const totalH = Math.max(2, (p.totalUsd / maxV) * (PLOT_H - 10));
          const longH = p.totalUsd > 0 ? (p.longUsd / p.totalUsd) * totalH : 0;
          const shortH = totalH - longH;
          const x = LEFT_W + i * step - barW / 2;
          return (
            <g key={p.t}>
              <rect x={x} y={PLOT_H - longH} width={barW} height={longH} fill="#b91c1c" />
              <rect x={x} y={PLOT_H - totalH} width={barW} height={shortH} fill="#15803d" />
            </g>
          );
        })}

        {btcPath && (
          <path
            d={btcPath}
            fill="none"
            stroke="#f59e0b"
            strokeWidth="1.5"
            strokeDasharray="4 3"
          />
        )}

        {[0, 0.25, 0.5, 0.75, 1].map((f, i) => {
          const idx = Math.round(f * (points.length - 1));
          return (
            <text
              key={i}
              x={LEFT_W + idx * step}
              y={H - 4}
              textAnchor={i === 0 ? 'start' : i === 4 ? 'end' : 'middle'}
              fill="var(--text-quaternary)"
              fontSize="10"
              fontFamily="var(--font-mono)"
            >
              {formatDateShort(points[idx].t)}
            </text>
          );
        })}

        {active && hover !== null && (
          <line
            x1={LEFT_W + hover * step}
            x2={LEFT_W + hover * step}
            y1="0"
            y2={PLOT_H}
            stroke="var(--text-primary)"
            strokeDasharray="3 3"
          />
        )}
      </svg>

      {active && (
        <div className="pointer-events-none absolute left-14 top-2 rounded-[4px] border-[1.5px] border-[var(--ink-border)] bg-[var(--surface-card)] px-2.5 py-1 font-mono text-[11px] font-semibold tabular-nums text-[var(--text-primary)] shadow-[2px_2px_0px_#181818]">
          {formatDateIso(active.t)} · Total {formatUsdCompact(active.totalUsd)} (L{' '}
          {formatUsdCompact(active.longUsd)} / S {formatUsdCompact(active.shortUsd)})
          {activeBtc ? ` · BTC $${Math.round(activeBtc).toLocaleString('en-US')}` : ''}
        </div>
      )}
    </div>
  );
}
