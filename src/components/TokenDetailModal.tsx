import { useEffect, useMemo, useState } from 'react';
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
import { ChannelLogo } from './ChannelLogo';
import { HistoryChart } from './HistoryChart';
import { PriceChart } from './PriceChart';
import { eqnChannel, eqnSourceLogo } from '../data/eqnChannels';
import {
  fetchTokenDetail,
  TIMEFRAMES,
  TIMEFRAME_LABEL,
  type RelatedNews,
  type Timeframe,
  type TokenDetail,
} from '../services/tokenDetail';
import { formatUsdCompact } from '../services/eqnNews';
import { useWorkspace } from '../context/WorkspaceProvider';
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

export function TokenDetailModal({ symbol, onClose }: TokenDetailModalProps) {
  const { sendToChat, sendToTrade, filterNewsBySymbol } = useWorkspace();
  const [detail, setDetail] = useState<TokenDetail | null>(null);
  const [timeframe, setTimeframe] = useState<Timeframe>('1h');
  /** Which curve the chart is showing. */
  const [chartTab, setChartTab] = useState<ChartTab>('price');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
    if (!symbol) {
      setDetail(null);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    setHighlight(null);

    fetchTokenDetail(symbol, timeframe)
      .then((d) => {
        if (!cancelled) setDetail(d);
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

  const coin = detail?.coin ?? null;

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
  const venues = coin?.venues ?? [];

  // ── A stonk gets its own surface ───────────────────────────────────
  // An equity has no crypto market cap, no FDV and no Binance spot
  // chart. Showing it the crypto layout would mean showing a tokenised
  // wrapper's price as "the price of NVIDIA" — so the TradFi layout
  // shows what is actually true: the ticker, the company, the venue
  // and the price stated in the headline.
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
      className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto p-4 sm:p-6"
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

      <div className="relative z-10 my-auto w-full max-w-4xl overflow-hidden rounded-lg border border-[var(--surface-line)] bg-[var(--surface-card)] shadow-pop animate-fade-in">
        {/* ── Header ────────────────────────────────────────────── */}
        <div className="flex items-start gap-3 border-b border-[var(--surface-line)] px-5 py-4">
          {coin && <CoinLogo hash={coin.icon} symbol={coin.symbol} size={28} />}

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-[19px] font-semibold leading-tight tracking-[-0.015em] text-[var(--text-primary)]">
                {coin?.symbol ?? symbol}
              </h2>
              {rank > 0 && (
                <span className="rounded border border-[var(--surface-line)] px-1.5 py-[2px] font-mono text-[10.5px] font-medium tabular-nums text-[var(--text-tertiary)]">
                  #{rank}
                </span>
              )}
              {venues.map((v) => (
                <span
                  key={v}
                  className="inline-flex items-center gap-1 rounded border border-[var(--surface-line)] bg-[var(--surface-sunken)] px-1.5 py-[2px] font-mono text-[10px] font-medium uppercase tracking-[0.05em] text-[var(--text-secondary)]"
                >
                  {v}
                </span>
              ))}
            </div>
            {coin?.name && (
              <p className="mt-0.5 text-[13px] text-[var(--text-tertiary)]">{coin.name}</p>
            )}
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

        {loading && !detail ? (
          <div className="flex items-center justify-center gap-2 px-5 py-24 text-sm text-[var(--text-tertiary)]">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Loading {symbol} market data…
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
            {/* ── Price & timeframe row ────────────────────────── */}
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--surface-line)] px-5 py-4">
              <div>
                <div className="flex items-baseline gap-2.5">
                  <span className="font-mono text-[30px] font-semibold leading-none tabular-nums tracking-[-0.02em] text-[var(--text-primary)]">
                    {formatPriceFull(coin?.price ?? 0)}
                  </span>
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
                    {Math.abs(coin?.change24h ?? 0).toFixed(2)}%
                  </span>
                  <span className="font-mono text-[12px] text-[var(--text-quaternary)]">24h</span>
                </div>

                {/* 1h / 24h / 7d metrics */}
                <div className="mt-2 flex items-center gap-4">
                  <Metric label="1h" value={coin?.change1h ?? 0} />
                  <Metric label="24h" value={coin?.change24h ?? 0} />
                  <Metric label="7d" value={coin?.change7d ?? 0} />
                </div>
              </div>

              {/* Timeframe pills + event legend */}
              <div className="flex flex-col items-end gap-2">
                <div
                  className="inline-flex items-center gap-0.5 rounded-lg border border-[var(--surface-line)] bg-[var(--surface-sunken)] p-0.5"
                  role="group"
                  aria-label="Chart timeframe"
                >
                  {TIMEFRAMES.map((tf) => (
                    <button
                      key={tf}
                      type="button"
                      onClick={() => setTimeframe(tf)}
                      aria-pressed={timeframe === tf}
                      className={`rounded-[6px] px-2.5 py-1 font-mono text-[11.5px] font-medium transition ${
                        timeframe === tf
                          ? 'bg-[var(--surface-card)] text-[var(--text-primary)] shadow-sm'
                          : 'text-[var(--text-tertiary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {TIMEFRAME_LABEL[tf]}
                    </button>
                  ))}
                </div>

                <span className="flex items-center gap-1.5 text-[11px] text-[var(--text-quaternary)]">
                  <span className="h-2 w-2 rounded-full bg-[#3b82f6]" aria-hidden="true" />
                  News published
                  {detail?.chartSource && (
                    <span className="text-[var(--text-quaternary)]">· {detail.chartSource}</span>
                  )}
                </span>
              </div>
            </div>

            {/* ── Chart ─────────────────────────────────────────── */}
            {/* The tab strip mirrors eqn's own token dialog: the price
                curve, the volume, the market cap and the Fear & Greed
                index are four views of the same asset. */}
            <div
              className="flex items-center gap-0.5 border-b border-[var(--surface-line)] px-5 py-2"
              role="tablist"
              aria-label="Token chart view"
            >
              {CHART_TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={chartTab === t.id}
                  onClick={() => setChartTab(t.id)}
                  className={`rounded-md px-2.5 py-1 text-[12.5px] font-medium transition-colors ${
                    chartTab === t.id
                      ? 'bg-[var(--surface-sunken)] text-[var(--text-primary)]'
                      : 'text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* ── Chart + side panel ────────────────────────────── */}
            {/* eqn puts the curve on the left and the token's facts
                on the right, in one row. The facts stay visible while
                the chart is being read, which is the whole point of
                the layout. */}
            <div className="grid gap-5 p-5 lg:grid-cols-[minmax(0,1fr)_250px]">
              {/* Left · the curve */}
              <div className="min-w-0">
                {detail && detail.series.length > 1 ? (
                  <PriceChart
                    series={detail.series}
                    eventTimes={detail.eventTimes}
                    up={up}
                    showVolume={chartTab === 'price'}
                    showPrice={chartTab !== 'volume'}
                    onEventClick={(time) => {
                      const match = detail.news.find(
                        (n) => Math.abs(n.time - time) < 30 * 60 * 1000,
                      );
                      if (match) setHighlight(match.id);
                    }}
                  />
                ) : (
                  <div className="flex h-[220px] items-center justify-center rounded-lg border border-dashed border-[var(--surface-line)] text-xs text-[var(--text-quaternary)]">
                    No chart data available for this token.
                  </div>
                )}

                {/* The market-cap and Fear & Greed tabs draw the
                    market-wide series instead of the token's own
                    curve — the same curves the Markets page shows. */}
                {(chartTab === 'marketCap' || chartTab === 'fearGreed') && history && (
                  <div className="mt-3">
                    <HistoryChart
                      points={
                        chartTab === 'marketCap' ? history.marketCap : history.fearGreed
                      }
                      color={chartTab === 'marketCap' ? 'var(--accent-blue)' : 'var(--accent-amber)'}
                      format={(v) =>
                        chartTab === 'marketCap' ? formatUsdCompact(v) : String(Math.round(v))
                      }
                      formatTime={(t) =>
                        new Date(t).toLocaleDateString('en-GB', {
                          day: 'numeric',
                          month: 'short',
                        })
                      }
                      height={200}
                      label={chartTab === 'marketCap' ? 'Market cap' : 'Fear & Greed'}
                    />
                  </div>
                )}
              </div>

              {/* Right · the token's facts */}
              <aside className="min-w-0">
                <dl className="space-y-2.5">
                  {metrics.map((m) => (
                    <div key={m.label}>
                      <dt className="text-[10.5px] uppercase tracking-[0.06em] text-[var(--text-quaternary)]">
                        {m.label}
                      </dt>
                      <dd className="mt-0.5 font-mono text-[13px] font-medium tabular-nums text-[var(--text-primary)]">
                        {m.value}
                      </dd>
                    </div>
                  ))}
                </dl>

                {/* The venue and the supply, as eqn lists them. */}
                {venues.length > 0 && (
                  <div className="mt-4">
                    <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--text-quaternary)]">
                      Exchanges
                    </h3>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {venues.map((v) => (
                        <span
                          key={v}
                          className="rounded border border-[var(--surface-line)] px-1.5 py-[2px] font-mono text-[10px] uppercase tracking-[0.04em] text-[var(--text-secondary)]"
                        >
                          {v}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* The actions live in the side panel, where the
                    facts do. */}
                <button
                  type="button"
                  onClick={() => {
                    filterNewsBySymbol(coin?.symbol ?? symbol);
                    onClose();
                  }}
                  className="btn-primary mt-4 w-full !py-2.5 !text-[13px]"
                >
                  Filter the newswire by {coin?.symbol ?? symbol} →
                </button>

                <div className="mt-2 grid grid-cols-1 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      sendToChat(
                        `Analyze the market impact of ${coin?.symbol ?? symbol} right now: price ${formatPriceFull(coin?.price ?? 0)} (${(coin?.change24h ?? 0).toFixed(2)}% 24h, ${(coin?.change7d ?? 0).toFixed(2)}% 7d). Use on-chain and market data to identify the price catalysts and risks.`,
                      )
                    }
                    className="btn-ghost !py-2 !text-[12.5px]"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-[var(--accent-blue)]" aria-hidden="true" />
                    Ask AI about {coin?.symbol ?? symbol}
                  </button>
                  <button
                    type="button"
                    onClick={() => sendToTrade(coin?.symbol ?? symbol)}
                    className="btn-emerald !py-2 !text-[12.5px]"
                  >
                    <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                    Trade {coin?.symbol ?? symbol}
                  </button>
                </div>

                {/* ── Claude's desk read ─────────────────────────────
                    The model's own read on the token, grounded on the
                    live metrics above. It appears only when a model
                    actually answered — the panel never fakes one. */}
                {(deskRead || deskReadLoading) && (
                  <div className="mt-4 rounded-lg border border-[var(--surface-line)] bg-[var(--surface-sunken)] p-3">
                    <div className="flex items-center gap-1.5">
                      <Sparkles
                        className="h-3 w-3 text-[var(--accent-violet)]"
                        aria-hidden="true"
                      />
                      <span className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[var(--text-tertiary)]">
                        Claude&apos;s desk read
                      </span>
                      {deskRead?.model && (
                        <span className="ml-auto font-mono text-[10px] text-[var(--text-quaternary)]">
                          {deskRead.model}
                        </span>
                      )}
                    </div>

                    {deskReadLoading ? (
                      <p className="mt-2 flex items-center gap-1.5 text-[12px] text-[var(--text-quaternary)]">
                        <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                        Reading the tape…
                      </p>
                    ) : (
                      <p className="mt-2 whitespace-pre-wrap text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
                        {deskRead?.answer}
                      </p>
                    )}
                  </div>
                )}
              </aside>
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
          {new Date(item.time).toLocaleString('en-GB', {
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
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

      <div className="relative z-10 my-auto w-full max-w-3xl overflow-hidden rounded-lg border border-[var(--surface-line-strong)] bg-[var(--surface-card)] shadow-pop animate-fade-in">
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
              {/* Left · what Smoney can do with this name */}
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
