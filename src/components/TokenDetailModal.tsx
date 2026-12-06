import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Briefcase,
  ExternalLink,
  Loader2,
  Radar,
  Sparkles,
  TrendingDown,
  TrendingUp,
  X,
  Zap,
} from 'lucide-react';
import { CoinLogo } from './CoinLogo';
import { AssetLinksBar } from './AssetLinksBar';
import { ChannelLogo } from './ChannelLogo';
import { HistoryChart } from './HistoryChart';
import { PriceChart } from './PriceChart';
import { SolanaTokenModal } from './SolanaTokenModal';
import { eqnChannel, eqnSourceLogo } from '../data/eqnChannels';
import {
  fetchTokenDetail,
  getCachedTokenDetail,
  TIMEFRAMES,
  TIMEFRAME_LABEL,
  type RelatedNews,
  type Timeframe,
  type TokenCoin,
  type TokenDetail,
  type TokenSeedData,
} from '../services/tokenDetail';
import { formatUsdCompact } from '../services/eqnNews';
import { useWorkspace } from '../context/WorkspaceProvider';
import { useMarketData } from '../context/MarketDataProvider';
import { fetchEquityDetail, type EquityDetail } from '../services/equityDetail';
import { isEquitySymbol } from '../data/equities';

/**
 * The token detail modal.
 *
 * A single, focused surface that answers "what is this token doing
 * right now" without leaving the page the user was reading. The layout
 * follows eqn.news' own coin modal:
 *
 *   header   — logo, symbol, name, rank, venue badges
 *   price    — big price, 24h move, 1h / 24h / 7d metrics, timeframe pills
 *   chart    — area chart with volume bars and news event dots
 *   footer   — market stats on the left, related headlines on the right
 *
 * Every headline in the right column can be opened in the AI chat, and
 * the primary action filters the whole newswire down to this token.
 */

/** The token currently open in the modal, if any. */
export interface TokenDetailModalProps {
  /** Symbol of the token to show. `null` closes the modal. */
  symbol: string | null;
  /** Optional row seed for 0ms optimistic hydration. */
  initialData?: TokenSeedData | null;
  /** Called when the modal should close. */
  onClose: () => void;
}

/**
 * The chart views the token dialog offers.
 *
 * eqn's own token dialog switches the same asset between four curves
 * with a tab strip: the price, the traded volume, the market cap and
 * the Fear & Greed index.
 */
type ChartTab = 'price' | 'volume' | 'marketCap' | 'fearGreed';

const CHART_TABS: Array<{ id: ChartTab; label: string }> = [
  { id: 'price', label: 'Price' },
  { id: 'volume', label: 'Volume' },
  { id: 'marketCap', label: 'Market cap' },
  { id: 'fearGreed', label: 'Fear & Greed' },
];

/** The payload the market-history route serves. */
interface MarketHistoryPayload {
  marketCap: Array<{ t: number; v: number }>;
  fearGreed: Array<{ t: number; v: number }>;
  liquidations: Array<{ t: number; v: number }>;
  btcPrice: Array<{ t: number; v: number }>;
}

export function TokenDetailModal({ symbol, initialData, onClose }: TokenDetailModalProps) {
  const { sendToChat, sendToTrade, filterNewsBySymbol } = useWorkspace();
  const { snapshot } = useMarketData();
  const [detail, setDetail] = useState<TokenDetail | null>(null);
  const [timeframe, setTimeframe] = useState<Timeframe>('1h');
  /** Which curve the chart is showing. */
  const [chartTab, setChartTab] = useState<ChartTab>('price');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestIdRef = useRef(0);
  /** The headline the user opened from a chart event dot. */
  const [highlight, setHighlight] = useState<string | null>(null);

  /**
   * The equity payload, when the open symbol is a TradFi name.
   *
   * An equity is not a crypto token, so the modal does not reuse the
   * coin payload for it: there is no market cap, no FDV and no Binance
   * chart. The gateway serves a separate payload for a stonk, and the
   * modal renders a dedicated TradFi layout.
   */
  const [equity, setEquity] = useState<EquityDetail | null>(null);
  const [equityLoading, setEquityLoading] = useState(false);
  const [equityError, setEquityError] = useState<string | null>(null);

  /** Is the open symbol a TradFi equity rather than a crypto token? */
  const isStonk = symbol ? isEquitySymbol(symbol) : false;
  const isSolanaMint = symbol ? /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(symbol.trim()) : false;

  /** Always default to the Price tab and reset stale detail when opening a new token. */
  useEffect(() => {
    setChartTab('price');
    setDetail(null);
  }, [symbol]);

  /* ── Load the equity payload for a stonk ─────────────────────────── */
  useEffect(() => {
    if (!symbol || !isEquitySymbol(symbol)) {
      setEquity(null);
      setEquityError(null);
      return;
    }

    let cancelled = false;
    setEquityLoading(true);
    setEquityError(null);

    fetchEquityDetail(symbol)
      .then((d) => {
        if (!cancelled) setEquity(d);
      })
      .catch((e: Error) => {
        if (!cancelled) setEquityError(e.message);
      })
      .finally(() => {
        if (!cancelled) setEquityLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [symbol]);

  /* ── Load the payload whenever the symbol or timeframe changes ── */
  useEffect(() => {
    if (!symbol || isSolanaMint) {
      setDetail(null);
      setError(null);
      return;
    }

    const reqId = ++requestIdRef.current;
    let cancelled = false;
    setError(null);
    setHighlight(null);

    const cached = getCachedTokenDetail(symbol, timeframe);
    if (cached) {
      setDetail(cached.data);
      setLoading(false);
      if (!cached.stale) {
        void fetchTokenDetail(symbol, timeframe);
        return () => {
          cancelled = true;
        };
      }
    } else {
      setLoading(true);
    }

    fetchTokenDetail(symbol, timeframe)
      .then(async (d) => {
        if (cancelled || reqId !== requestIdRef.current) return;
        if (d.news.length === 0) {
          try {
            const nr = await fetch('/api/news?channel=all&limit=60');
            if (nr.ok) {
              const nj = (await nr.json()) as {
                items?: Array<{
                  id?: string;
                  no?: string;
                  time?: number;
                  published_ts?: number;
                  title?: string;
                  en?: string;
                  source?: string;
                  channel?: string;
                  channelLabel?: string;
                  coins?: unknown[];
                  url?: string;
                  summary?: string;
                }>;
              };
              const symUpper = (d.coin?.symbol || symbol).toUpperCase();
              const nameUpper = (d.coin?.name || '').trim().toUpperCase();
              const symRegex = new RegExp(`\\b${symUpper.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
              const matched = (nj.items ?? [])
                .filter((row) => {
                  const title = String(row.title ?? row.en ?? '');
                  const sum = String(row.summary ?? '');
                  const coinsStr = (Array.isArray(row.coins) ? row.coins : [])
                    .map((c) => (typeof c === 'string' ? c : String((c as { symbol?: string })?.symbol ?? '')))
                    .join(' ');
                  const hay = `${title} ${sum} ${coinsStr}`;
                  if (symRegex.test(hay)) return true;
                  if (nameUpper.length >= 3 && hay.toUpperCase().includes(nameUpper)) return true;
                  return false;
                })
                .slice(0, 12)
                .map((row, idx) => ({
                  id: String(row.id ?? row.no ?? `rel-${idx}`),
                  time: Number(row.time ?? row.published_ts ?? Date.now()),
                  title: String(row.title ?? row.en ?? ''),
                  source: String(row.source ?? 'FOLDEXC Wire'),
                  channel: String(row.channel ?? ''),
                  channelLabel: String(row.channelLabel ?? row.source ?? ''),
                  coins: Array.isArray(row.coins) ? row.coins.map(String) : [],
                  url: String(row.url ?? ''),
                  summary: String(row.summary ?? ''),
                }));
              if (matched.length > 0 && !cancelled) {
                d = {
                  ...d,
                  news: matched,
                  eventTimes: matched.map((m) => m.time),
                };
              }
            }
          } catch {
            // keep empty fallback
          }
        }
        if (!cancelled && reqId === requestIdRef.current) setDetail(d);
      })
      .catch((e: Error) => {
        if (!cancelled && reqId === requestIdRef.current) setError(e.message);
      })
      .finally(() => {
        if (!cancelled && reqId === requestIdRef.current) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [symbol, timeframe]);

  /* ── Escape closes the modal ─────────────────────────────────── */
  useEffect(() => {
    if (!symbol) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [symbol, onClose]);

  /* ── Lock the page behind the modal ──────────────────────────── */
  useEffect(() => {
    if (!symbol) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [symbol]);

  /**
   * The global series behind the market-cap and Fear & Greed tabs.
   *
   * They are market-wide rather than per-token, so one fetch serves
   * every token and the cache in the gateway keeps it cheap.
   */
  const [history, setHistory] = useState<MarketHistoryPayload | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/markets/history')
      .then((res) => (res.ok ? res.json() : null))
      .then((json: MarketHistoryPayload | null) => {
        if (!cancelled && json) setHistory(json);
      })
      .catch(() => {
        // The tabs fall back to the price curve; a missing series is
        // not worth an error state.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const optimisticCoin = useMemo<TokenCoin | null>(() => {
    if (!symbol || isSolanaMint) return null;
    const upper = symbol.trim().toUpperCase();
    const snapCoin = snapshot?.coins?.find((c) => c.symbol.toUpperCase() === upper);
    if (snapCoin) {
      return {
        id: snapCoin.id,
        symbol: snapCoin.symbol,
        name: snapCoin.name,
        rank: snapCoin.rank,
        price: snapCoin.price,
        marketCap: snapCoin.marketCap,
        fdv: snapCoin.marketCap,
        volume24h: snapCoin.volume24h,
        change1h: snapCoin.change1h,
        change24h: snapCoin.change24h,
        change7d: snapCoin.change7d,
        low7d: snapCoin.low7d,
        high7d: snapCoin.high7d,
        circulating: snapCoin.circulating,
        maxSupply: snapCoin.maxSupply,
        icon: snapCoin.icon,
        pair: snapCoin.pair,
        venues: snapCoin.onBinance ? ['Binance spot'] : [],
        spark: snapCoin.spark ?? [],
      };
    }
    if (!initialData) return null;
    return {
      id: (initialData.symbol ?? upper).toLowerCase(),
      symbol: initialData.symbol ?? upper,
      name: initialData.name ?? initialData.symbol ?? upper,
      rank: initialData.rank ?? 0,
      price: initialData.price ?? 0,
      marketCap: initialData.marketCap ?? 0,
      fdv: initialData.fdv ?? initialData.marketCap ?? 0,
      volume24h: initialData.volume24h ?? 0,
      change1h: initialData.change1h ?? 0,
      change24h: initialData.change24h ?? 0,
      change7d: initialData.change7d ?? 0,
      low7d: initialData.low7d ?? 0,
      high7d: initialData.high7d ?? 0,
      circulating: initialData.circulating ?? 0,
      maxSupply: initialData.maxSupply ?? 0,
      icon: initialData.logo ?? '',
      pair: '',
      venues: initialData.venues ?? [],
      spark: initialData.spark ?? [],
    };
  }, [symbol, isSolanaMint, snapshot?.coins, initialData]);

  const coin = detail?.coin ?? optimisticCoin;

  /* ── Claude's desk read on this token ───────────────────────────
     The read is written by the model on top of the live metrics that
     were just loaded, so it quotes the real price action. When no
     model is reachable the panel simply does not appear — the rest of
     the modal is unaffected.
     ──────────────────────────────────────────────────────────────── */
  const [deskRead, setDeskRead] = useState<{
    answer: string;
    model?: string;
    provider?: string;
  } | null>(null);
  const [deskReadLoading, setDeskReadLoading] = useState(false);
  const [txzMeta, setTxzMeta] = useState<{
    assetId: string;
    mint?: string;
    score: number | null;
    tone: string;
  } | null>(null);

  useEffect(() => {
    if (!symbol) {
      setTxzMeta(null);
      return;
    }
    let cancelled = false;
    fetch(`/api/tokens-xyz/asset/${encodeURIComponent(symbol)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          json: {
            assetId?: string;
            mint?: string;
            risk?: { score?: number | null; tone?: string };
          } | null,
        ) => {
          if (!cancelled && json?.assetId) {
            setTxzMeta({
              assetId: json.assetId,
              mint: json.mint,
              score: json.risk?.score ?? null,
              tone: json.risk?.tone ?? 'safe',
            });
          }
        },
      )
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [symbol]);

  useEffect(() => {
    if (!coin) {
      setDeskRead(null);
      return;
    }

    let cancelled = false;
    setDeskReadLoading(true);

    fetch('/api/claude/token', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ symbol: coin.symbol }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (cancelled || !json?.answer) return;
        setDeskRead({ answer: json.answer, model: json.model, provider: json.provider });
      })
      .catch(() => {
        // No model reachable — the panel stays hidden.
      })
      .finally(() => {
        if (!cancelled) setDeskReadLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [coin?.symbol]);

  const metrics = useMemo(() => {
    if (!coin) return [];
    return [
      { label: 'Market cap', value: formatUsdCompact(coin.marketCap) },
      { label: 'FDV', value: formatUsdCompact(coin.fdv) },
      { label: '24h volume', value: formatUsdCompact(coin.volume24h) },
      { label: 'Circulating', value: `${formatCompactNumber(coin.circulating)} ${coin.symbol}` },
      { label: 'Rank', value: coin.rank > 0 ? `#${coin.rank}` : '—' },
      { label: '7d low', value: formatPriceFull(coin.low7d) },
      { label: '7d high', value: formatPriceFull(coin.high7d) },
      { label: 'Max supply', value: coin.maxSupply > 0 ? formatCompactNumber(coin.maxSupply) : '—' },
    ];
  }, [coin]);

  if (!symbol) return null;

  const up = (coin?.change24h ?? 0) >= 0;
  const rank = coin?.rank ?? 0;
  const rawVenues = (coin?.venues ?? []).map((v) =>
    v.toLowerCase().includes('hyperliquid') ? 'Drift Perp' : v,
  );
  const derivedVenue = detail?.chartSource ? detail.chartSource.split('·')[0].trim() : '';
  const venues =
    rawVenues.length > 0
      ? rawVenues
      : derivedVenue && derivedVenue.toUpperCase() !== (coin?.symbol ?? symbol ?? '').toUpperCase()
        ? [derivedVenue]
        : [];

  // ── A stonk gets its own surface ───────────────────────────────────
  // An equity has no crypto market cap, no FDV and no Binance spot
  // chart. Showing it the crypto layout would mean showing a tokenised
  // wrapper's price as "the price of NVIDIA" — so the TradFi layout
  // shows what is actually true: the ticker, the company, the venue
  // and the price stated in the headline.
  if (isSolanaMint && symbol) {
    return (
      <SolanaTokenModal
        mint={symbol.trim()}
        initialData={initialData}
        onClose={onClose}
        onTrade={(sym) => sendToTrade(sym)}
      />
    );
  }

  if (isStonk) {
    return (
      <EquityModal
        symbol={symbol}
        detail={equity}
        loading={equityLoading}
        error={equityError}
        onClose={onClose}
        onAsk={(prompt) => sendToChat(prompt)}
        onFilter={() => {
          filterNewsBySymbol(symbol);
          onClose();
        }}
      />
    );
  }

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center overflow-y-auto p-0 sm:items-start sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={coin ? `${coin.symbol} token details` : 'Token details'}
    >
      {/* Backdrop with blur */}
      <button
        type="button"
        className="fixed inset-0 cursor-default bg-black/45 backdrop-blur-sm"
        onClick={onClose}
        aria-label="Close token details"
        tabIndex={-1}
      />

      <div className="relative z-10 my-0 max-h-[92dvh] w-full max-w-4xl overflow-y-auto rounded-t-2xl border border-[#DDD7C9] bg-[#F3EFE6] text-[#181816] shadow-2xl sm:my-auto sm:max-h-none sm:overflow-hidden sm:rounded-2xl dark:border-[#2A2926] dark:bg-[#161513] dark:text-[#F2EFE9] animate-fade-in">
        {/* ── Header ────────────────────────────────────────────── */}
        <div className="flex items-center gap-3 border-b-[1.5px] border-[var(--ink-border)] bg-[var(--surface-sunken)] px-5 py-3.5">
          {coin && <CoinLogo hash={coin.icon} symbol={coin.symbol} size={36} />}

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-[20px] font-bold leading-tight tracking-[-0.015em] text-[var(--text-primary)]">
                {coin?.symbol ?? symbol}
              </h2>
              {coin?.name && (
                <span className="text-[13.5px] font-medium text-[var(--text-tertiary)]">
                  {coin.name}
                </span>
              )}
              {rank > 0 && (
                <span className="rounded-[3px] border border-[var(--ink-border)] bg-[var(--surface-card)] px-1.5 py-[2px] font-mono text-[10.5px] font-bold tabular-nums text-[var(--text-primary)]">
                  #{rank}
                </span>
              )}
              {venues.map((v) => (
                <span
                  key={v}
                  className="inline-flex items-center gap-1 rounded-[3px] border border-[var(--ink-border)] bg-[var(--surface-card)] px-1.5 py-[2px] font-mono text-[10px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]"
                >
                  {v}
                </span>
              ))}
              {txzMeta && (
                <span
                  className="inline-flex items-center gap-1 rounded-full border border-[#1B4D2E]/30 bg-[#1B4D2E]/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#1B4D2E] dark:border-[#4ADE80]/30 dark:bg-[#4ADE80]/15 dark:text-[#4ADE80]"
                  title={`Tokens.xyz Canonical Registry (${txzMeta.assetId})`}
                >
                  Tokens.xyz Verified{txzMeta.score !== null ? ` · ${txzMeta.score}/100` : ''}
                  {txzMeta.mint ? ` · ${txzMeta.mint.slice(0, 4)}…${txzMeta.mint.slice(-4)}` : ''}
                </span>
              )}
              <AssetLinksBar
                symbol={coin?.symbol ?? symbol ?? ''}
                mint={txzMeta?.mint ?? undefined}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="btn-icon !h-8 !w-8 shrink-0"
            aria-label="Close"
            title="Close"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {loading && !detail && !coin ? (
          <div className="flex items-center justify-center gap-2 px-5 py-24 text-sm text-[var(--text-tertiary)]">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Loading {symbol} market data…
          </div>
        ) : error && !detail && !coin ? (
          <div className="px-5 py-20 text-center">
            <p className="text-sm text-[var(--text-secondary)]">{error}</p>
            <button onClick={onClose} className="btn-ghost mt-4 !py-1.5 text-xs">
              Close
            </button>
          </div>
        ) : (
          <>
            {/* ── Price & 7-Day Range Row ──────────────────────── */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--surface-line)] px-5 py-4">
              <div>
                <div className="flex flex-wrap items-baseline gap-2.5">
                  <span className="font-mono text-[30px] font-bold leading-none tabular-nums tracking-[-0.02em] text-[var(--text-primary)]">
                    {formatPriceFull(coin?.price ?? 0)}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-[4px] border px-2 py-0.5 font-mono text-[12.5px] font-bold tabular-nums ${
                      up
                        ? 'border-[var(--up)] bg-[var(--accent-emerald-soft)] text-[var(--up)]'
                        : 'border-[var(--down)] bg-red-500/10 text-[var(--down)]'
                    }`}
                  >
                    {up ? '▲' : '▼'}
                    {Math.abs(coin?.change24h ?? 0).toFixed(2)}% 24h
                  </span>
                </div>

                {/* 1h / 7d pills */}
                <div className="mt-2.5 flex items-center gap-4">
                  <Metric label="1h" value={coin?.change1h ?? 0} />
                  <Metric label="7d" value={coin?.change7d ?? 0} />
                </div>
              </div>

              {/* Horizontal 7-Day Range Slider Bar */}
              {coin && coin.high7d > coin.low7d && (
                <div className="w-full max-w-[260px]">
                  <div className="flex items-center justify-between text-[10.5px] font-medium text-[var(--text-tertiary)]">
                    <span>7d low</span>
                    <span>7d range</span>
                    <span>7d high</span>
                  </div>
                  <div className="relative mt-1.5 h-2 w-full rounded-[2px] border border-[var(--ink-border)] bg-[var(--surface-sunken)]">
                    <div
                      className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[1.5px] border-[var(--ink-border)] bg-[var(--eq-accent)] shadow-[1px_1px_0px_#181818]"
                      style={{
                        left: `${Math.max(
                          4,
                          Math.min(
                            96,
                            ((coin.price - coin.low7d) / (coin.high7d - coin.low7d)) * 100,
                          ),
                        )}%`,
                      }}
                      title={`Current: ${formatPriceFull(coin.price)}`}
                    />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between font-mono text-[11px] font-semibold tabular-nums text-[var(--text-primary)]">
                    <span>{formatPriceFull(coin.low7d)}</span>
                    <span>{formatPriceFull(coin.high7d)}</span>
                  </div>
                </div>
              )}
            </div>

            {/* ── Chart Controls (Tabs + Timeframes + Legend) ──── */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--surface-line)] px-5 py-2.5">
              <div className="flex items-center gap-1" role="tablist" aria-label="Token chart view">
                {CHART_TABS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={chartTab === t.id}
                    onClick={() => setChartTab(t.id)}
                    className={`rounded-[4px] border px-2.5 py-1 text-[12px] font-semibold transition-colors ${
                      chartTab === t.id
                        ? 'border-[var(--ink-border)] bg-[var(--eq-accent)] text-[var(--surface-card)]'
                        : 'border-transparent text-[var(--text-tertiary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <span className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-tertiary)]">
                  <span className="h-2 w-2 rounded-full bg-[#2563eb]" aria-hidden="true" />
                  News published
                  {detail?.chartSource && (
                    <span className="text-[var(--text-quaternary)]">· {detail.chartSource}</span>
                  )}
                </span>

                <div
                  className="inline-flex items-center gap-0.5 rounded-[4px] border border-[var(--surface-line)] bg-[var(--surface-sunken)] p-0.5"
                  role="group"
                  aria-label="Chart timeframe"
                >
                  {TIMEFRAMES.map((tf) => (
                    <button
                      key={tf}
                      type="button"
                      onClick={() => setTimeframe(tf)}
                      aria-pressed={timeframe === tf}
                      className={`rounded-[3px] px-2 py-0.5 text-[11px] font-medium transition-all duration-150 ${
                        timeframe === tf
                          ? 'bg-[var(--surface-card)] text-[var(--text-primary)] shadow-sm'
                          : 'text-[var(--text-tertiary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {TIMEFRAME_LABEL[tf]}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* ── Candlestick Chart + 4-Card Stats Grid ────────── */}
            <div className="space-y-4 p-5">
              <div className="min-w-0 relative">
                {loading && detail && (
                  <div className="pointer-events-none absolute right-2.5 top-2 z-20 rounded-[4px] border border-[var(--border-subtle)] bg-[var(--bg-surface)]/90 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-[var(--text-tertiary)]">
                    Loading {TIMEFRAME_LABEL[timeframe]}…
                  </div>
                )}
                {(chartTab === 'price' || chartTab === 'volume') && (() => {
                  const rawSeries = detail?.series && detail.series.length > 1 ? detail.series : [];
                  const fallbackSeries = (() => {
                    if (rawSeries.length > 1 || !coin || coin.price <= 0) return [];
                    const now = Date.now();
                    const p0 = coin.price / Math.max(0.2, 1 + (coin.change24h || 0) / 100);
                    return Array.from({ length: 20 }, (_, i) => {
                      const frac = i / 19;
                      const c = i === 19 ? coin.price : p0 + (coin.price - p0) * frac;
                      const o = i === 0 ? p0 : p0 + (coin.price - p0) * ((i - 1) / 19);
                      return {
                        t: Math.round(now - (19 - i) * 3600_000),
                        o,
                        h: Math.max(o, c) * 1.002,
                        l: Math.min(o, c) * 0.998,
                        c,
                        v: coin.volume24h > 0 ? coin.volume24h / 20 : 0,
                      };
                    });
                  })();
                  const chartSeries = rawSeries.length > 1 ? rawSeries : fallbackSeries;
                  if (chartSeries.length > 1) {
                    return (
                      <PriceChart
                        series={chartSeries}
                        eventTimes={detail?.eventTimes ?? []}
                        eventTitles={
                          new Map((detail?.news ?? []).map((n) => [n.time, n.title]))
                        }
                        up={up}
                        height={260}
                        showVolume={true}
                        showPrice={chartTab === 'price'}
                        loading={loading}
                        onEventClick={(time) => {
                          const match = detail?.news.find(
                            (n) => Math.abs(n.time - time) < 30 * 60 * 1000,
                          );
                          if (match) setHighlight(match.id);
                        }}
                      />
                    );
                  }
                  if (loading) {
                    return (
                      <div className="flex h-[260px] flex-col justify-between rounded-[4px] border border-[var(--border-subtle)] bg-[var(--surface-sunken)]/60 p-4 animate-pulse">
                        <div className="h-4 w-48 rounded bg-[var(--surface-line)]" />
                        <div className="flex h-36 items-end gap-1.5">
                          {[35, 52, 44, 68, 60, 75, 58, 82, 70, 90, 65, 78].map((pct, i) => (
                            <div
                              key={i}
                              className="flex-1 rounded-t bg-[var(--surface-line)]/80"
                              style={{ height: `${pct}%` }}
                            />
                          ))}
                        </div>
                        <div className="h-3 w-full rounded bg-[var(--surface-line)]/60" />
                      </div>
                    );
                  }
                  return (
                    <div className="flex h-[240px] items-center justify-center rounded-[4px] border border-dashed border-[var(--surface-line)] text-xs text-[var(--text-quaternary)]">
                      No chart data available for this token.
                    </div>
                  );
                })()}

                {chartTab === 'marketCap' && (() => {
                  const mcapPoints =
                    coin && detail && detail.series.length > 1 && coin.marketCap > 0 && coin.price > 0
                      ? detail.series.map((k) => ({
                          t: k.t,
                          v: k.c * (coin.marketCap / coin.price),
                        }))
                      : (history?.marketCap ?? []);
                  return mcapPoints.length > 1 ? (
                    <HistoryChart
                      points={mcapPoints}
                      color="var(--accent-blue)"
                      format={(v) => formatUsdCompact(v)}
                      formatTime={(t) =>
                        new Date(t).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                        })
                      }
                      height={240}
                      label={coin ? `${coin.symbol} Market Cap Trajectory` : 'Market Cap'}
                    />
                  ) : (
                    <div className="flex h-[240px] items-center justify-center rounded-[4px] border border-dashed border-[var(--surface-line)] text-xs text-[var(--text-quaternary)]">
                      No market cap history available for this token.
                    </div>
                  );
                })()}

                {chartTab === 'fearGreed' && history && (
                  <HistoryChart
                    points={history.fearGreed}
                    color="var(--accent-amber)"
                    yRange={[0, 100]}
                    format={(v) => String(Math.round(v))}
                    formatTime={(t) =>
                      new Date(t).toLocaleDateString('en-US', {
                        month: 'short',
                        day: 'numeric',
                      })
                    }
                    height={240}
                    label="Global Crypto Fear & Greed Index (0–100)"
                  />
                )}
              </div>

              {/* 4-Card Market Stats Grid */}
              {coin && (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-[4px] border-[1.5px] border-[var(--ink-border)] bg-[var(--surface-sunken)] px-3 py-2.5">
                    <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                      Market cap
                    </div>
                    <div className="mt-1 font-mono text-sm font-bold tabular-nums text-[var(--text-primary)]">
                      {formatUsdCompact(coin.marketCap)}
                    </div>
                    <div className="mt-0.5 font-mono text-[10.5px] tabular-nums text-[var(--text-tertiary)]">
                      {snapshot?.global?.totalMarketCap
                        ? `${((coin.marketCap / snapshot.global.totalMarketCap) * 100).toFixed(2)}% of total`
                        : 'Global share'}
                    </div>
                  </div>

                  <div className="rounded-[4px] border-[1.5px] border-[var(--ink-border)] bg-[var(--surface-sunken)] px-3 py-2.5">
                    <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                      FDV
                    </div>
                    <div className="mt-1 font-mono text-sm font-bold tabular-nums text-[var(--text-primary)]">
                      {formatUsdCompact(coin.fdv)}
                    </div>
                    <div className="mt-0.5 font-mono text-[10.5px] text-[var(--text-tertiary)]">
                      Fully diluted
                    </div>
                  </div>

                  <div className="rounded-[4px] border-[1.5px] border-[var(--ink-border)] bg-[var(--surface-sunken)] px-3 py-2.5">
                    <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                      24h volume
                    </div>
                    <div className="mt-1 font-mono text-sm font-bold tabular-nums text-[var(--text-primary)]">
                      {formatUsdCompact(coin.volume24h)}
                    </div>
                    <div className="mt-0.5 font-mono text-[10.5px] text-[var(--text-tertiary)]">
                      Spot &amp; derivatives
                    </div>
                  </div>

                  <div className="rounded-[4px] border-[1.5px] border-[var(--ink-border)] bg-[var(--surface-sunken)] px-3 py-2.5">
                    <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                      Circulating
                    </div>
                    <div className="mt-1 font-mono text-sm font-bold tabular-nums text-[var(--text-primary)]">
                      {formatCompactNumber(coin.circulating)}
                    </div>
                    <div className="mt-0.5 font-mono text-[10.5px] text-[var(--text-tertiary)]">
                      {coin.symbol}
                    </div>
                  </div>
                </div>
              )}

              {/* Quick Actions Bar */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => sendToTrade(coin?.symbol ?? symbol)}
                  className="btn-emerald !py-2 !text-[12.5px]"
                >
                  <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                  Trade {coin?.symbol ?? symbol}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    sendToChat(
                      `Analyze the market impact of ${coin?.symbol ?? symbol} right now: price ${formatPriceFull(coin?.price ?? 0)} (${(coin?.change24h ?? 0).toFixed(2)}% 24h, ${(coin?.change7d ?? 0).toFixed(2)}% 7d). Use on-chain and market data to identify the price catalysts and risks.`,
                    )
                  }
                  className="btn-primary !py-2 !text-[12.5px]"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  Ask FOLDEXC AI
                </button>
                <button
                  type="button"
                  onClick={() => {
                    filterNewsBySymbol(coin?.symbol ?? symbol);
                    onClose();
                  }}
                  className="btn-ghost ml-auto !py-2 !text-[12.5px]"
                >
                  Filter newswire by {coin?.symbol ?? symbol} →
                </button>
              </div>
            </div>

            {/* ── Related news ──────────────────────────────────── */}
            <div className="border-t border-[var(--surface-line)] p-5">
              <div className="flex items-center justify-between">
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-quaternary)]">
                  Related news
                </h3>
                <span className="font-mono text-[11px] tabular-nums text-[var(--text-quaternary)]">
                  {detail?.news.length ?? 0}
                </span>
              </div>

              <div className="mt-3 grid gap-1.5 md:grid-cols-2">
                {detail?.news.length === 0 && (
                  <p className="py-6 text-center text-xs text-[var(--text-quaternary)]">
                    No headlines mention this token yet.
                  </p>
                )}

                {detail?.news.map((item) => (
                  <RelatedRow
                    key={item.id}
                    item={item}
                    highlighted={highlight === item.id}
                    onOpen={() => {
                      if (item.url) window.open(item.url, '_blank', 'noopener');
                    }}
                    onAsk={() =>
                      sendToChat(
                        `Analyze the market impact of this headline: "${item.title}". Use on-chain and market data to identify affected tokens and price catalysts.`,
                      )
                    }
                  />
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/* ────────────────────────────────────────────────────────────────────
   Metric
   ──────────────────────────────────────────────────────────────────── */

/** A signed percentage metric (1h / 24h / 7d). */
function Metric({ label, value }: { label: string; value: number }) {
  const up = value >= 0;
  return (
    <span className="flex items-center gap-1.5">
      <span className="font-mono text-[11.5px] text-[var(--text-quaternary)]">{label}</span>
      <span
        className={`font-mono text-[12.5px] font-medium tabular-nums ${
          up ? 'text-[var(--up)]' : 'text-[var(--down)]'
        }`}
      >
        {up ? '▲' : '▼'} {Math.abs(value).toFixed(2)}%
      </span>
    </span>
  );
}

/* ────────────────────────────────────────────────────────────────────
   Related news row
   ──────────────────────────────────────────────────────────────────── */

function RelatedRow({
  item,
  highlighted,
  onOpen,
  onAsk,
}: {
  item: RelatedNews;
  highlighted: boolean;
  onOpen: () => void;
  onAsk: () => void;
}) {
  const logo = eqnSourceLogo(item.source) ?? eqnChannel(item.channel)?.logo;

  return (
    <article
      className={`group rounded-md border px-2.5 py-2 transition ${
        highlighted
          ? 'border-[var(--accent-blue-line)] bg-[var(--accent-blue-soft)]'
          : 'border-transparent hover:border-[var(--surface-line)] hover:bg-[var(--surface-raised)]'
      }`}
    >
      <div className="flex items-center gap-1.5">
        {logo && <ChannelLogo path={logo} size={13} className="rounded-[3px]" />}
        <span className="rounded px-1.5 py-[1px] text-[10.5px] font-medium text-[var(--text-secondary)]">
          {item.channelLabel || item.source}
        </span>
        <span className="font-mono text-[10.5px] tabular-nums text-[var(--text-quaternary)]">
          {new Date(item.time).toLocaleString('en-US', {
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false,
          })}
        </span>
      </div>

      <button
        type="button"
        onClick={onOpen}
        className="mt-1 block w-full text-left text-[13px] leading-snug text-[var(--text-primary)] transition hover:text-[var(--accent-blue)]"
      >
        {item.title}
      </button>

      <div className="mt-1.5 flex items-center gap-1.5">
        <button
          type="button"
          onClick={onAsk}
          className="btn-ghost !h-[22px] !px-2 !py-0 !text-[11px]"
        >
          <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
          Ask AI
        </button>
        {item.url && (
          <button
            type="button"
            onClick={onOpen}
            className="btn-ghost !h-[22px] !px-2 !py-0 !text-[11px]"
          >
            <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
            Open
          </button>
        )}
      </div>
    </article>
  );
}

/* ────────────────────────────────────────────────────────────────────
   Formatting
   ──────────────────────────────────────────────────────────────────── */

/** Price with full precision for the stats grid. */
function formatPriceFull(value: number): string {
  if (!Number.isFinite(value) || value === 0) return '—';
  const abs = Math.abs(value);
  if (abs >= 1000) return `$${value.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  if (abs >= 1) return `$${value.toLocaleString('en-US', { maximumFractionDigits: 3 })}`;
  if (abs >= 0.01) return `$${value.toLocaleString('en-US', { maximumFractionDigits: 4 })}`;
  return `$${value.toPrecision(3)}`;
}

/** Compact number: 1.23B, 45.6M, 789K. */
function formatCompactNumber(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1e12) return `${(value / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${(value / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${(value / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${(value / 1e3).toFixed(1)}K`;
  return value.toLocaleString('en-US', { maximumFractionDigits: 0 });
}

/* ────────────────────────────────────────────────────────────────────
   EquityModal — the TradFi / Equity layout
   ──────────────────────────────────────────────────────────────────── */

/**
 * The equity detail surface.
 *
 * Deliberately different from the crypto modal:
 *
 *   - A `STOCK` badge and a monogram instead of a crypto logo.
 *   - The venue (NASDAQ, NYSE, HKEX) instead of a market-cap rank.
 *   - The price from the headline, labelled as such — never a crypto
 *     price for a crypto wrapper of the same company.
 *   - No crypto chart, no FDV, no circulating supply. Those numbers do
 *     not exist for an equity.
 */
function EquityModal({
  symbol,
  detail,
  loading,
  error,
  onClose,
  onAsk,
  onFilter,
}: {
  symbol: string;
  detail: EquityDetail | null;
  loading: boolean;
  error: string | null;
  onClose: () => void;
  onAsk: (prompt: string) => void;
  onFilter: () => void;
}) {
  const equity = detail?.equity ?? null;
  const priced = (equity?.price ?? 0) > 0;
  const up = (equity?.changePct ?? 0) >= 0;
  const instrumentLabel =
    equity?.instrument === 'etf'
      ? 'ETF'
      : equity?.instrument === 'commodity'
        ? 'Commodity'
        : equity?.instrument === 'index'
          ? 'Index'
          : 'Equity';

  return (
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={`${symbol} equity details`}
    >
      <button
        type="button"
        className="fixed inset-0 cursor-default bg-black/45 backdrop-blur-sm"
        onClick={onClose}
        aria-label="Close equity details"
        tabIndex={-1}
      />

      <div className="os-card relative z-10 my-auto w-full max-w-3xl overflow-hidden animate-fade-in">
        {/* ── Header ────────────────────────────────────────────── */}
        <div className="flex items-start gap-3 border-b border-[var(--surface-line)] px-5 py-4">
          <span
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[var(--surface-line-strong)] bg-[var(--surface-sunken)] font-mono text-[13px] font-bold uppercase leading-none text-[var(--text-secondary)]"
            aria-hidden="true"
          >
            {symbol.slice(0, 2)}
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-[19px] font-semibold leading-tight tracking-[-0.015em] text-[var(--text-primary)]">
                {equity?.name ?? symbol}
              </h2>
              <span className="ticker-badge">{instrumentLabel}</span>
              {equity?.exchange && (
                <span className="rounded border border-[var(--surface-line)] px-1.5 py-[3px] font-mono text-[10.5px] font-medium leading-none text-[var(--text-tertiary)]">
                  {equity.exchange}
                </span>
              )}
            </div>
            <p className="mt-0.5 font-mono text-[12.5px] text-[var(--text-tertiary)]">
              {symbol}
            </p>
          </div>

          <button type="button" onClick={onClose} className="btn-icon" aria-label="Close" title="Close">
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {loading && !detail ? (
          <div className="flex items-center justify-center gap-2 px-5 py-24 text-sm text-[var(--text-tertiary)]">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Loading {symbol}…
          </div>
        ) : error && !detail ? (
          <div className="px-5 py-20 text-center">
            <p className="text-sm text-[var(--text-secondary)]">{error}</p>
            <button onClick={onClose} className="btn-ghost mt-4 !py-1.5 text-xs">
              Close
            </button>
          </div>
        ) : (
          <>
            {/* ── Price row ─────────────────────────────────────── */}
            <div className="border-b border-[var(--surface-line)] px-5 py-4">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <div className="flex items-baseline gap-2.5">
                    <span className="font-mono text-[30px] font-semibold leading-none tabular-nums tracking-[-0.015em] text-[var(--text-primary)]">
                      {priced ? formatPriceFull(equity?.price ?? 0) : '—'}
                    </span>
                    {priced && (
                      <span
                        className={`flex items-center gap-1 font-mono text-[14px] font-semibold tabular-nums ${
                          up ? 'text-[var(--up)]' : 'text-[var(--down)]'
                        }`}
                      >
                        {up ? (
                          <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <TrendingDown className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {Math.abs(equity?.changePct ?? 0).toFixed(2)}%
                      </span>
                    )}
                  </div>

                  <p className="mt-1.5 text-[11.5px] text-[var(--text-quaternary)]">
                    {priced
                      ? 'Price quoted in the headline — equities are not priced from the crypto feed.'
                      : 'No headline price available. Equities are not priced from the crypto feed.'}
                  </p>
                </div>

                <div className="flex flex-col items-end gap-1.5">
                  <span className="text-[10.5px] uppercase tracking-[0.08em] text-[var(--text-quaternary)]">
                    Asset class
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-mono text-[12px] font-medium text-[var(--text-secondary)]">
                    <Briefcase className="h-3.5 w-3.5" aria-hidden="true" />
                    TradFi · {instrumentLabel}
                  </span>
                </div>
              </div>

              {/* The quote the price came from. */}
              {equity?.priceSource && (
                <blockquote className="mt-3 border-l-2 border-[var(--surface-line-strong)] pl-3 text-[12.5px] leading-relaxed text-[var(--text-tertiary)]">
                  {equity.priceSource}
                </blockquote>
              )}
            </div>

            {/* ── Bottom split ──────────────────────────────────── */}
            <div className="grid gap-5 p-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              {/* Left · what FOLDEXC can do with this name */}
              <div>
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-quaternary)]">
                  Desk actions
                </h3>

                <button type="button" onClick={onFilter} className="btn-primary mt-3 w-full !py-2.5 !text-[13px]">
                  Filter the newswire by {symbol}
                </button>

                <div className="mt-2 grid grid-cols-1 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onAsk(
                        `Analyze the market impact of ${equity?.name ?? symbol} (${symbol})${
                          priced
                            ? `, currently quoted at ${formatPriceFull(equity?.price ?? 0)} (${(equity?.changePct ?? 0).toFixed(2)}%)`
                            : ''
                        }. Use recent headlines and market data to identify the catalysts and risks for this equity.`,
                      )
                    }
                    className="btn-ghost !py-2 !text-[12.5px]"
                  >
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    Ask AI about {symbol}
                  </button>
                </div>

                {/* What this panel deliberately does not show. */}
                <div className="mt-4 rounded-md border border-dashed border-[var(--surface-line)] p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-quaternary)]">
                    Not shown for equities
                  </p>
                  <ul className="mt-1.5 space-y-1 text-[11.5px] leading-relaxed text-[var(--text-quaternary)]">
                    <li>Market cap, FDV and circulating supply</li>
                    <li>Crypto spot chart and venue volume</li>
                    <li>Tokenised wrapper prices</li>
                  </ul>
                </div>
              </div>

              {/* Right · related headlines */}
              <div className="flex min-h-0 flex-col">
                <div className="flex items-center justify-between">
                  <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-quaternary)]">
                    Related headlines
                  </h3>
                  <span className="font-mono text-[11px] tabular-nums text-[var(--text-quaternary)]">
                    {detail?.news.length ?? 0}
                  </span>
                </div>

                <div className="mt-3 max-h-[280px] min-h-0 flex-1 space-y-1 overflow-y-auto pr-1">
                  {detail?.news.length === 0 && (
                    <p className="py-6 text-center text-xs text-[var(--text-quaternary)]">
                      No headlines mention {symbol} yet.
                    </p>
                  )}

                  {detail?.news.map((item) => (
                    <article
                      key={item.id}
                      className="rounded-md border border-transparent px-2.5 py-2 transition hover:border-[var(--surface-line)] hover:bg-[var(--surface-raised)]"
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="rounded px-1.5 py-[1px] text-[10.5px] font-medium text-[var(--text-secondary)]">
                          {item.channelLabel || item.source}
                        </span>
                        <span className="font-mono text-[10.5px] tabular-nums text-[var(--text-quaternary)]">
                          {new Date(item.time).toLocaleString('en-GB', {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>

                      <p className="mt-1 text-[13px] leading-snug text-[var(--text-primary)]">{item.title}</p>

                      <button
                        type="button"
                        onClick={() =>
                          onAsk(
                            `Analyze the market impact of this headline about ${equity?.name ?? symbol}: "${item.title}". Identify the price catalysts and risks for the equity.`,
                          )
                        }
                        className="btn-ghost mt-1.5 !h-[22px] !px-2 !py-0 !text-[11px]"
                      >
                        <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                        Ask AI
                      </button>
                    </article>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
