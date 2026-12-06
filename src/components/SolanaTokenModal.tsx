import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Loader2,
  ShieldCheck,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { CoinLogo } from './CoinLogo';
import { AssetLinksBar } from './AssetLinksBar';
import { PriceChart } from './PriceChart';
import { TIMEFRAMES, TIMEFRAME_LABEL, type Timeframe, type TokenSeedData } from '../services/tokenDetail';
import {
  fetchAndCacheOhlcv,
  getCachedOhlcv,
  makeOhlcvKey,
  prefetchOtherTimeframes,
} from '../services/ohlcvCache';
import { formatUsdCompact } from '../services/eqnNews';

interface SolanaTokenHolder {
  address: string;
  amount: string;
  uiAmount: number;
  pct: number;
}

interface SolanaTokenAudit {
  mintAuthority: string | null;
  freezeAuthority: string | null;
  lpLockedPct: number | null;
  score: number | null;
  riskLevel: string | null;
  rugged: boolean;
}

interface SolanaTokenDetailPayload {
  source: string;
  mint: string;
  timeframe: string;
  chartSource: string;
  pair: {
    symbol: string;
    name: string;
    icon: string;
    dexId: string;
    pairAddress: string;
    quoteSymbol?: string;
    pairCreatedAt: number | null;
    url: string;
    priceUsd: number;
    priceChange: { m5: number; h1: number; h6: number; h24: number };
    volume: { m5: number; h1: number; h6: number; h24: number };
    liquidityUsd: number;
    fdv: number;
    marketCap: number;
    txns: {
      m5: { buys: number; sells: number };
      h1: { buys: number; sells: number };
      h6: { buys: number; sells: number };
      h24: { buys: number; sells: number };
    };
    websites: Array<{ label?: string; url: string }>;
    socials: Array<{ type: string; url: string }>;
  };
  series: Array<{ t: number; o: number; h: number; l: number; c: number; v: number }>;
  holders: {
    totalSupplyUi: number;
    top10Pct: number;
    list: SolanaTokenHolder[];
  } | null;
  audit: SolanaTokenAudit | null;
  updatedAt: number;
}

function formatPriceUsd(v: number): string {
  if (!Number.isFinite(v) || v <= 0) return '$0.00';
  if (v >= 1000) return `$${v.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  if (v >= 1) return `$${v.toFixed(3)}`;
  if (v >= 0.01) return `$${v.toFixed(4)}`;
  if (v >= 0.0001) return `$${v.toFixed(6)}`;
  return `$${v.toExponential(2)}`;
}

function formatAge(createdAt: number | null): string {
  if (!createdAt) return '—';
  const mins = Math.max(1, Math.floor((Date.now() - createdAt) / 60_000));
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.floor(hrs / 24);
  return `${days}d`;
}

function shortAddr(addr: string): string {
  if (addr.length <= 12) return addr;
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

function buildSyntheticSeries(
  priceUsd: number,
  change: { m5: number; h1: number; h6: number; h24: number },
  volume24h: number,
): Array<{ t: number; o: number; h: number; l: number; c: number; v: number }> {
  if (!Number.isFinite(priceUsd) || priceUsd <= 0) return [];
  const now = Date.now();
  const safeAnchor = (pct: number) => {
    const denom = 1 + (Number.isFinite(pct) ? pct : 0) / 100;
    return denom > 0.05 ? priceUsd / denom : priceUsd;
  };
  const p24 = safeAnchor(change.h24);
  const p6 = safeAnchor(change.h6);
  const p1 = safeAnchor(change.h1);
  const p5 = safeAnchor(change.m5);
  const anchors = [
    { t: now - 24 * 3600_000, p: p24 },
    { t: now - 6 * 3600_000, p: p6 },
    { t: now - 3600_000, p: p1 },
    { t: now - 5 * 60_000, p: p5 },
    { t: now, p: priceUsd },
  ];
  const points = 32;
  const out: Array<{ t: number; o: number; h: number; l: number; c: number; v: number }> = [];
  const startT = anchors[0].t;
  const span = now - startT;
  let prev = p24;
  for (let i = 0; i < points; i++) {
    const t = Math.round(startT + (span * i) / (points - 1));
    let segIdx = 0;
    while (segIdx < anchors.length - 2 && t > anchors[segIdx + 1].t) segIdx++;
    const a = anchors[segIdx];
    const b = anchors[segIdx + 1];
    const frac = b.t > a.t ? Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t))) : 1;
    const c = i === points - 1 ? priceUsd : a.p + (b.p - a.p) * frac;
    const o = prev;
    const hi = Math.max(o, c) * 1.004;
    const lo = Math.min(o, c) * 0.996;
    out.push({ t, o, h: hi, l: lo, c, v: volume24h > 0 ? volume24h / points : 0 });
    prev = c;
  }
  return out;
}

export function SolanaTokenModal({
  mint,
  initialData,
  onClose,
  onTrade,
}: {
  mint: string;
  initialData?: TokenSeedData | null;
  onClose: () => void;
  onTrade: (symbol: string) => void;
}) {
  const [timeframe, setTimeframe] = useState<Timeframe>('1h');
  const [tab, setTab] = useState<'chart' | 'holders'>('chart');
  const [data, setData] = useState<SolanaTokenDetailPayload | null>(null);
  const [fastSeries, setFastSeries] = useState<
    Array<{ t: number; o: number; h: number; l: number; c: number; v: number }>
  >([]);
  const [ohlcvLoading, setOhlcvLoading] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedAddr, setCopiedAddr] = useState<string | null>(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    setTab('chart');
    setData(null);
    setFastSeries([]);
    setOhlcvLoading(true);
  }, [mint]);

  /* ── Fast parallel OHLCV fetch via cached /api/coingecko/ohlcv (2.5s cap) ── */
  const resolvedPairAddress = data?.pair.pairAddress || initialData?.pairAddress || '';
  useEffect(() => {
    if (!resolvedPairAddress && !mint) {
      setOhlcvLoading(false);
      return;
    }
    let cancelled = false;
    const controller = new AbortController();
    const hardTimer = window.setTimeout(() => {
      controller.abort();
      if (!cancelled) setOhlcvLoading(false);
    }, 2_500);

    setOhlcvLoading(true);
    const queryParam = resolvedPairAddress
      ? `pair=${encodeURIComponent(resolvedPairAddress)}`
      : `mint=${encodeURIComponent(mint)}`;
    fetch(
      `/api/coingecko/ohlcv?${queryParam}&tf=${timeframe}`,
      { signal: controller.signal },
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { series?: SolanaTokenDetailPayload['series'] } | null) => {
        if (cancelled) return;
        if (Array.isArray(j?.series) && j.series.length >= 2) {
          setFastSeries(j.series);
        } else {
          setFastSeries([]);
        }
      })
      .catch(() => {
        if (!cancelled) setFastSeries([]);
      })
      .finally(() => {
        window.clearTimeout(hardTimer);
        if (!cancelled) setOhlcvLoading(false);
      });

    return () => {
      cancelled = true;
      window.clearTimeout(hardTimer);
      controller.abort();
    };
  }, [resolvedPairAddress, mint, timeframe]);

  useEffect(() => {
    const reqId = ++requestIdRef.current;
    let cancelled = false;
    setError(null);

    const fetchSolanaTf = async (tf: Timeframe) => {
      const res = await fetch(`/api/token/solana/${encodeURIComponent(mint)}?timeframe=${tf}`, {
        cache: 'no-store',
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()) as SolanaTokenDetailPayload;
    };

    const key = makeOhlcvKey('solana', mint, timeframe);
    const cached = getCachedOhlcv<SolanaTokenDetailPayload>(key);
    if (cached) {
      setData(cached.data);
      setLoading(false);
      prefetchOtherTimeframes(
        TIMEFRAMES,
        timeframe,
        (tf) => makeOhlcvKey('solana', mint, tf),
        fetchSolanaTf,
      );
      if (!cached.stale) {
        return () => {
          cancelled = true;
        };
      }
    } else {
      setLoading(true);
    }

    fetchAndCacheOhlcv(key, () => fetchSolanaTf(timeframe))
      .then((json) => {
        if (cancelled || reqId !== requestIdRef.current) return;
        setData(json);
        prefetchOtherTimeframes(
          TIMEFRAMES,
          timeframe,
          (tf) => makeOhlcvKey('solana', mint, tf),
          fetchSolanaTf,
        );
      })
      .catch((err: Error) => {
        if (!cancelled && reqId === requestIdRef.current) setError(err.message);
      })
      .finally(() => {
        if (!cancelled && reqId === requestIdRef.current) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [mint, timeframe]);

  const copyText = (value: string) => {
    void navigator.clipboard?.writeText(value);
    setCopiedAddr(value);
    window.setTimeout(() => setCopiedAddr((cur) => (cur === value ? null : cur)), 1400);
  };

  const optimisticPair = useMemo<SolanaTokenDetailPayload['pair'] | null>(() => {
    if (!initialData) return null;
    const sym = initialData.symbol?.trim() || mint.slice(0, 6);
    const name = initialData.name?.trim() || sym;
    return {
      symbol: sym,
      name,
      icon: initialData.logo ?? '',
      dexId: initialData.dexId ?? 'solana',
      pairAddress: initialData.pairAddress ?? '',
      quoteSymbol: initialData.quoteSymbol ?? 'SOL',
      pairCreatedAt: initialData.pairCreatedAt ?? null,
      url: initialData.url ?? '',
      priceUsd: initialData.price ?? 0,
      priceChange: {
        m5: 0,
        h1: initialData.change1h ?? 0,
        h6: 0,
        h24: initialData.change24h ?? 0,
      },
      volume: { m5: 0, h1: 0, h6: 0, h24: initialData.volume24h ?? 0 },
      liquidityUsd: initialData.liquidity ?? 0,
      fdv: initialData.fdv ?? initialData.marketCap ?? 0,
      marketCap: initialData.marketCap ?? initialData.fdv ?? 0,
      txns: {
        m5: { buys: 0, sells: 0 },
        h1: { buys: 0, sells: 0 },
        h6: { buys: 0, sells: 0 },
        h24: initialData.txns24h ?? { buys: 0, sells: 0 },
      },
      websites: [],
      socials: [],
    };
  }, [initialData, mint]);

  const pair = data?.pair ?? optimisticPair;
  const quoteSymbol = (pair?.quoteSymbol || optimisticPair?.quoteSymbol || 'SOL').toUpperCase();
  const up = (pair?.priceChange.h24 ?? 0) >= 0;
  const rawBuys24 = data?.pair.txns.h24.buys ?? 0;
  const rawSells24 = data?.pair.txns.h24.sells ?? 0;
  const seedBuys24 = optimisticPair?.txns.h24.buys ?? 0;
  const seedSells24 = optimisticPair?.txns.h24.sells ?? 0;
  const buys24 = rawBuys24 + rawSells24 > 0 ? rawBuys24 : seedBuys24;
  const sells24 = rawBuys24 + rawSells24 > 0 ? rawSells24 : seedSells24;
  const totalTxns24 = buys24 + sells24;
  const buyRatioPct = totalTxns24 > 0 ? (buys24 / totalTxns24) * 100 : 50;

  const liveSeries = useMemo(() => {
    if (fastSeries.length >= 2) return fastSeries;
    if (data?.series && data.series.length >= 2) return data.series;
    return [];
  }, [fastSeries, data?.series]);

  const syntheticFallbackSeries = useMemo(() => {
    if (!pair) return [];
    return buildSyntheticSeries(pair.priceUsd, pair.priceChange, pair.volume.h24);
  }, [pair]);

  const chartStillLoading = ohlcvLoading && liveSeries.length < 2 && (!data || loading);
  const useDexScreenerEmbed = !chartStillLoading && liveSeries.length < 2 && Boolean(pair?.pairAddress);
  const isDarkTheme =
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark');

  return (
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={`${pair?.symbol ?? mint} Solana token details`}
    >
      <button
        type="button"
        onClick={onClose}
        className="fixed inset-0 bg-black/55 backdrop-blur-[2px]"
        aria-label="Close modal"
      />

      <div className="relative z-10 my-4 w-full max-w-[820px] overflow-hidden rounded-2xl border border-[#DDD7C9] bg-[#F3EFE6] text-[#181816] shadow-2xl dark:border-[#2A2926] dark:bg-[#161513] dark:text-[#F2EFE9]">
        {/* ── Header ────────────────────────────────────────────── */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <CoinLogo src={pair?.icon} symbol={pair?.symbol ?? mint.slice(0, 4)} size={32} />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-editorial text-[20px] font-bold text-[var(--text-primary)]">
                  {pair?.symbol ?? mint.slice(0, 6)}
                </h2>
                {pair?.name && (
                  <span className="truncate text-[13px] text-[var(--text-tertiary)]">
                    {pair.name}
                  </span>
                )}
                {pair?.dexId && (
                  <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-[1px] font-mono text-[10px] font-semibold uppercase text-[var(--text-primary)]">
                    {pair.dexId}
                  </span>
                )}
                {pair?.pairCreatedAt && (
                  <span className="font-mono text-[11px] text-[var(--text-tertiary)]">
                    Age {formatAge(pair.pairCreatedAt)}
                  </span>
                )}
              </div>
              <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[11px] text-[var(--text-tertiary)]">
                <span>{shortAddr(mint)}</span>
                <button
                  type="button"
                  onClick={() => copyText(mint)}
                  className="inline-flex items-center gap-0.5 hover:text-[var(--text-primary)]"
                  title="Copy mint address"
                >
                  {copiedAddr === mint ? (
                    <Check className="h-3 w-3 text-[#16A34A]" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                </button>
                <AssetLinksBar symbol={pair?.symbol ?? mint} mint={mint} />
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {pair && (
              <button
                type="button"
                onClick={() => {
                  onTrade(pair.symbol);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#1B4D2E] bg-[#1B4D2E] px-3.5 py-1.5 font-mono text-[12px] font-semibold text-white transition hover:bg-[#143B23] dark:border-[#2E7D4B] dark:bg-[#2E7D4B] dark:hover:bg-[#38945A]"
              >
                <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                Trade {pair.symbol}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="os-btn flex h-8 w-8 items-center justify-center"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {loading && !pair ? (
          <div className="flex items-center justify-center gap-2 py-20 font-mono text-[12.5px] text-[var(--text-tertiary)]">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading DexScreener, GeckoTerminal, Solana RPC & Audit…
          </div>
        ) : error && !pair ? (
          <div className="p-8 text-center text-[13px] text-[var(--text-secondary)]">
            {error}
          </div>
        ) : pair ? (
          <>
            {/* ── Price Hero + Buy/Sell Ratio + Socials ─────────── */}
            <div className="grid grid-cols-1 gap-4 border-b border-[var(--border-subtle)] px-5 py-4 md:grid-cols-[1fr_280px]">
              <div>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-mono text-[28px] font-bold leading-none tabular-nums text-[var(--text-primary)]">
                    {formatPriceUsd(pair.priceUsd)}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-[4px] border px-2 py-0.5 font-mono text-[12px] font-bold tabular-nums ${
                      up
                        ? 'border-[#16A34A] bg-[#16A34A]/10 text-[#16A34A]'
                        : 'border-[#DC2626] bg-[#DC2626]/10 text-[#DC2626]'
                    }`}
                  >
                    {up ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
                    {up ? '+' : '−'}
                    {Math.abs(pair.priceChange.h24).toFixed(2)}% 24h
                  </span>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center gap-4 font-mono text-[11.5px] tabular-nums">
                  {[
                    { label: '5M', val: pair.priceChange.m5 },
                    { label: '1H', val: pair.priceChange.h1 },
                    { label: '6H', val: pair.priceChange.h6 },
                  ].map((m) => (
                    <span key={m.label} className="text-[var(--text-tertiary)]">
                      {m.label}{' '}
                      <span className={m.val >= 0 ? 'font-semibold text-[var(--up)]' : 'font-semibold text-[var(--down)]'}>
                        {m.val >= 0 ? '+' : '−'}
                        {Math.abs(m.val).toFixed(2)}%
                      </span>
                    </span>
                  ))}
                </div>

                {/* Official Websites & Socials (only links that exist) */}
                {(pair.websites.length > 0 || pair.socials.length > 0 || pair.url) && (
                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    {pair.websites.map((w) => (
                      <a
                        key={w.url}
                        href={w.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-[4px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                      >
                        {w.label || 'Website'}
                        <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                    ))}
                    {pair.socials.map((s) => (
                      <a
                        key={s.url}
                        href={s.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-[4px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] font-medium uppercase text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                      >
                        {s.type}
                        <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                    ))}
                    {pair.url && (
                      <a
                        href={pair.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-[4px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                      >
                        DexScreener
                        <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                    )}
                  </div>
                )}
              </div>

              {/* Buy/Sell Ratio Bar */}
              <div className="flex flex-col justify-center rounded-[4px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-2.5">
                <div className="flex items-center justify-between font-mono text-[11px] font-semibold">
                  <span className="text-[var(--up)]">Buys {buys24.toLocaleString('en-US')}</span>
                  <span className="text-[var(--text-tertiary)]">24H Txns</span>
                  <span className="text-[var(--down)]">Sells {sells24.toLocaleString('en-US')}</span>
                </div>
                <div className="mt-1.5 flex h-2 w-full overflow-hidden rounded-full bg-[var(--bg-surface)]">
                  <div className="h-full bg-[#16A34A]" style={{ width: `${buyRatioPct}%` }} />
                  <div className="h-full bg-[#DC2626]" style={{ width: `${100 - buyRatioPct}%` }} />
                </div>
                <div className="mt-1.5 flex justify-between font-mono text-[10.5px] text-[var(--text-tertiary)]">
                  <span>{buyRatioPct.toFixed(1)}% buy</span>
                  <span>{(100 - buyRatioPct).toFixed(1)}% sell</span>
                </div>
              </div>
            </div>

            {/* ── Tabs + Timeframe Controls ───────────────────────── */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-5 py-2.5">
              <div className="flex items-center gap-1.5" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'chart'}
                  onClick={() => setTab('chart')}
                  className={`rounded-[4px] border px-2.5 py-1 text-[12px] font-semibold transition-colors ${
                    tab === 'chart'
                      ? 'border-[var(--border-strong)] bg-[var(--text-primary)] text-[var(--bg-surface)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Chart
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'holders'}
                  onClick={() => setTab('holders')}
                  className={`inline-flex items-center gap-1.5 rounded-[4px] border px-2.5 py-1 text-[12px] font-semibold transition-colors ${
                    tab === 'holders'
                      ? 'border-[var(--border-strong)] bg-[var(--text-primary)] text-[var(--bg-surface)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Users className="h-3.5 w-3.5" aria-hidden="true" />
                  Top Holders
                  {data?.holders && (
                    <span className="font-mono text-[10.5px] opacity-80">
                      ({data.holders.top10Pct.toFixed(1)}%)
                    </span>
                  )}
                </button>
              </div>

              {tab === 'chart' && (
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] text-[var(--text-tertiary)]">
                    {data?.chartSource ??
                      (pair.dexId
                        ? `${pair.dexId.toUpperCase()} · ${pair.symbol}/${quoteSymbol}`
                        : `Solana DEX · ${pair.symbol}/${quoteSymbol}`)}
                  </span>
                  <div className="inline-flex items-center gap-0.5 rounded-[4px] border-[1.5px] border-[var(--border-strong)] bg-[var(--bg-subtle)] p-0.5">
                    {TIMEFRAMES.map((tf) => (
                      <button
                        key={tf}
                        type="button"
                        onClick={() => setTimeframe(tf)}
                        aria-pressed={timeframe === tf}
                        className={`rounded-[3px] px-2 py-0.5 font-mono text-[11px] font-semibold transition-all duration-150 ${
                          timeframe === tf
                            ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[1px_1px_0px_#181818]'
                            : 'text-[var(--text-tertiary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {TIMEFRAME_LABEL[tf]}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* ── Main Body ───────────────────────────────────────── */}
            <div className="space-y-4 p-5">
              {tab === 'chart' ? (
                <div className="relative min-w-0">
                  {ohlcvLoading && liveSeries.length >= 2 && (
                    <div className="pointer-events-none absolute right-2.5 top-2 z-20 rounded-[4px] border border-[var(--border-subtle)] bg-[var(--bg-surface)]/90 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-[var(--text-tertiary)]">
                      Loading {TIMEFRAME_LABEL[timeframe]}…
                    </div>
                  )}
                  {chartStillLoading ? (
                    <div className="flex h-[260px] flex-col justify-between rounded-[4px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60 p-4 animate-pulse">
                      <div className="h-4 w-48 rounded bg-[var(--border-subtle)]" />
                      <div className="flex h-36 items-end gap-1.5">
                        {[35, 52, 44, 68, 60, 75, 58, 82, 70, 90, 65, 78].map((pct, i) => (
                          <div
                            key={i}
                            className="flex-1 rounded-t bg-[var(--border-subtle)]/80"
                            style={{ height: `${pct}%` }}
                          />
                        ))}
                      </div>
                      <div className="h-3 w-full rounded bg-[var(--border-subtle)]/60" />
                    </div>
                  ) : useDexScreenerEmbed ? (
                    <div className="overflow-hidden rounded-[4px] border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                      <iframe
                        src={`https://dexscreener.com/solana/${encodeURIComponent(pair.pairAddress)}?embed=1&theme=${isDarkTheme ? 'dark' : 'light'}&trades=0&info=0`}
                        title={`${pair.symbol}/${quoteSymbol} live DexScreener chart`}
                        className="h-[300px] w-full border-0"
                        loading="eager"
                      />
                    </div>
                  ) : (
                    <PriceChart
                      series={liveSeries.length >= 2 ? liveSeries : syntheticFallbackSeries}
                      eventTimes={[]}
                      up={up}
                      height={260}
                      showVolume={true}
                      showPrice={true}
                      loading={false}
                    />
                  )}
                </div>
              ) : (
                <div className="overflow-hidden rounded-[4px] border border-[var(--border-subtle)]">
                  {data?.holders && data.holders.list.length > 0 ? (
                    <table className="w-full border-collapse text-left">
                      <thead>
                        <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]">
                          <th className="os-th px-3 py-2">#</th>
                          <th className="os-th px-3 py-2">Holder Account</th>
                          <th className="os-th px-3 py-2 text-right">Amount</th>
                          <th className="os-th px-3 py-2 text-right">% Supply</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.holders.list.map((h, idx) => (
                          <tr
                            key={h.address}
                            className="border-b border-[var(--border-subtle)] last:border-b-0"
                          >
                            <td className="px-3 py-2 font-mono text-[11.5px] text-[var(--text-tertiary)]">
                              {idx + 1}
                            </td>
                            <td className="px-3 py-2">
                              <div className="flex items-center gap-2 font-mono text-[12px]">
                                <span className="text-[var(--text-primary)]">
                                  {shortAddr(h.address)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => copyText(h.address)}
                                  className="text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
                                  title="Copy holder address"
                                >
                                  {copiedAddr === h.address ? (
                                    <Check className="h-3 w-3 text-[#16A34A]" />
                                  ) : (
                                    <Copy className="h-3 w-3" />
                                  )}
                                </button>
                                <a
                                  href={`https://solscan.io/account/${h.address}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-[var(--text-tertiary)] hover:text-[var(--accent-blue)]"
                                  title="View on Solscan"
                                >
                                  <ExternalLink className="h-3 w-3" />
                                </a>
                              </div>
                            </td>
                            <td className="px-3 py-2 text-right font-mono text-[12px] tabular-nums text-[var(--text-secondary)]">
                              {h.uiAmount.toLocaleString('en-US', { maximumFractionDigits: 2 })}
                            </td>
                            <td className="px-3 py-2 text-right">
                              <div className="inline-flex items-center justify-end gap-2">
                                <div className="h-1.5 w-16 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                                  <div
                                    className="h-full bg-[var(--accent-blue)]"
                                    style={{ width: `${Math.min(100, h.pct)}%` }}
                                  />
                                </div>
                                <span className="w-12 text-right font-mono text-[12px] font-semibold tabular-nums text-[var(--text-primary)]">
                                  {h.pct.toFixed(2)}%
                                </span>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <div className="px-4 py-8 text-center font-mono text-[12px] text-[var(--text-tertiary)]">
                      Holder distribution unavailable from Solana RPC right now.
                    </div>
                  )}
                </div>
              )}

              {/* Security / Audit Strip (only shown if RugCheck returned data) */}
              {data?.audit && (
                <div className="flex flex-wrap items-center gap-2 rounded-[4px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-2.5 text-[11.5px]">
                  <span className="inline-flex items-center gap-1 font-mono font-bold text-[var(--text-primary)]">
                    {data.audit.rugged || data.audit.riskLevel === 'danger' ? (
                      <ShieldAlert className="h-3.5 w-3.5 text-[#DC2626]" />
                    ) : (
                      <ShieldCheck className="h-3.5 w-3.5 text-[#16A34A]" />
                    )}
                    On-Chain Audit
                  </span>
                  <span className="rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono">
                    Mint Authority:{' '}
                    <strong className={data.audit.mintAuthority ? 'text-[#D97706]' : 'text-[#16A34A]'}>
                      {data.audit.mintAuthority ? 'Active' : 'Disabled'}
                    </strong>
                  </span>
                  <span className="rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono">
                    Freeze Authority:{' '}
                    <strong className={data.audit.freezeAuthority ? 'text-[#DC2626]' : 'text-[#16A34A]'}>
                      {data.audit.freezeAuthority ? 'Active' : 'Disabled'}
                    </strong>
                  </span>
                  {data.audit.lpLockedPct !== null && (
                    <span className="rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono">
                      LP Locked: <strong>{data.audit.lpLockedPct.toFixed(1)}%</strong>
                    </span>
                  )}
                  {data.audit.riskLevel && (
                    <span className="rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono uppercase">
                      Risk: <strong>{data.audit.riskLevel}</strong>
                    </span>
                  )}
                </div>
              )}

              {/* 4-Card Stats Grid */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-[4px] border-[1.5px] border-[var(--border-strong)] bg-[var(--bg-subtle)] px-3 py-2.5">
                  <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                    Market Cap
                  </div>
                  <div className="mt-1 font-mono text-sm font-bold tabular-nums text-[var(--text-primary)]">
                    {pair.marketCap > 0 ? formatUsdCompact(pair.marketCap) : '—'}
                  </div>
                </div>
                <div className="rounded-[4px] border-[1.5px] border-[var(--border-strong)] bg-[var(--bg-subtle)] px-3 py-2.5">
                  <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                    FDV
                  </div>
                  <div className="mt-1 font-mono text-sm font-bold tabular-nums text-[var(--text-primary)]">
                    {pair.fdv > 0 ? formatUsdCompact(pair.fdv) : '—'}
                  </div>
                </div>
                <div className="rounded-[4px] border-[1.5px] border-[var(--border-strong)] bg-[var(--bg-subtle)] px-3 py-2.5">
                  <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                    24H Volume
                  </div>
                  <div className="mt-1 font-mono text-sm font-bold tabular-nums text-[var(--text-primary)]">
                    {formatUsdCompact(pair.volume.h24)}
                  </div>
                </div>
                <div className="rounded-[4px] border-[1.5px] border-[var(--border-strong)] bg-[var(--bg-subtle)] px-3 py-2.5">
                  <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                    Liquidity
                  </div>
                  <div className="mt-1 font-mono text-sm font-bold tabular-nums text-[var(--text-primary)]">
                    {formatUsdCompact(pair.liquidityUsd)}
                  </div>
                </div>
              </div>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
