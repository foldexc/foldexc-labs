import { useEffect, useMemo, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { HistoryChart, type ChartPoint } from './HistoryChart';
import { formatUsdCompact } from '../services/eqnNews';

/**
 * The market history dialog.
 *
 * eqn.news draws four curves behind a "历史" button — total market
 * cap, the Fear & Greed index, the liquidation volume and Bitcoin's
 * price — and switches between them with a tab strip. This dialog
 * reproduces that: the same four tabs, the same curve, the same
 * right-hand axis.
 *
 * The series come from `GET /api/markets/history`, which normalises
 * the upstream units into plain dollars and plain index points.
 */

/** The four curves the dialog can show. */
type HistoryTab = 'marketCap' | 'fearGreed' | 'liquidations' | 'btcPrice';

interface HistoryTabMeta {
  id: HistoryTab;
  /** The tab's label. */
  label: string;
  /** The heading above the chart. */
  title: string;
  /** Formats a value for the axis and the readout. */
  format: (value: number) => string;
  /** The curve's colour. */
  color: string;
}

const TABS: HistoryTabMeta[] = [
  {
    id: 'marketCap',
    label: 'Market cap',
    title: 'Total market cap',
    format: (v) => formatUsdCompact(v),
    color: 'var(--accent-blue)',
  },
  {
    id: 'fearGreed',
    label: 'Fear & Greed',
    title: 'Fear & Greed index',
    format: (v) => String(Math.round(v)),
    color: 'var(--accent-amber)',
  },
  {
    id: 'liquidations',
    label: 'Liquidations',
    title: 'Liquidations',
    format: (v) => formatUsdCompact(v),
    color: 'var(--down)',
  },
  {
    id: 'btcPrice',
    label: 'BTC',
    title: 'Bitcoin price',
    format: (v) => `$${Math.round(v).toLocaleString('en-US')}`,
    color: 'var(--accent-emerald)',
  },
];

/** The payload the gateway serves. */
interface MarketHistory {
  marketCap: ChartPoint[];
  fearGreed: ChartPoint[];
  liquidations: ChartPoint[];
  btcPrice: ChartPoint[];
}

/** The ranges the dialog offers. */
const RANGES = [
  { id: '7d', label: '1w', days: 7 },
  { id: '30d', label: '1M', days: 30 },
  { id: '90d', label: '3M', days: 90 },
  { id: '1y', label: '1Y', days: 365 },
  { id: 'all', label: 'All', days: 0 },
];

export function MarketHistoryModal({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<HistoryTab>('marketCap');
  const [range, setRange] = useState('30d');
  const [data, setData] = useState<MarketHistory | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  /* ── Load the series ─────────────────────────────────────────── */
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetch('/api/markets/history')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('request failed'))))
      .then((json: MarketHistory) => {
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

  /* ── Escape closes the dialog ────────────────────────────────── */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const meta = TABS.find((t) => t.id === tab)!;

  /**
   * The visible slice of the series.
   *
   * The upstream sends the whole history — years of daily samples —
   * so the range buttons slice it here rather than refetching.
   */
  const points = useMemo(() => {
    if (!data) return [];
    const all = data[tab] ?? [];
    const days = RANGES.find((r) => r.id === range)?.days ?? 30;
    if (!days) return all;
    const cutoff = Date.now() - days * 86_400_000;
    const sliced = all.filter((p) => p.t >= cutoff);
    // A range that would leave too few points is widened — a chart
    // with two samples is not a chart.
    return sliced.length >= 3 ? sliced : all.slice(-30);
  }, [data, tab, range]);

  /** The change over the visible window. */
  const change = useMemo(() => {
    if (points.length < 2) return null;
    const from = points[0].v;
    const to = points[points.length - 1].v;
    if (!from) return null;
    return ((to - from) / Math.abs(from)) * 100;
  }, [points]);

  const now = points.length ? points[points.length - 1].v : 0;

  return (
    <div
      className="fixed inset-0 z-[110] flex items-start justify-center overflow-y-auto p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Market history"
    >
      <button
        type="button"
        className="fixed inset-0 cursor-default bg-black/45 backdrop-blur-sm"
        onClick={onClose}
        aria-label="Close market history"
        tabIndex={-1}
      />

      <div className="relative z-10 my-auto w-full max-w-3xl overflow-hidden rounded-lg border border-[var(--surface-line)] bg-[var(--surface-card)] shadow-pop animate-fade-in">
        {/* ── Header ────────────────────────────────────────────── */}
        <div className="flex items-center gap-3 border-b border-[var(--surface-line)] px-5 py-3.5">
          <h2 className="font-display text-[16px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
            {meta.title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="btn-icon ml-auto !h-7 !w-7"
            aria-label="Close"
            title="Close"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* ── Tab strip ─────────────────────────────────────────── */}
        <div
          className="flex items-center gap-0.5 border-b border-[var(--surface-line)] px-5 py-2"
          role="tablist"
          aria-label="History series"
        >
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`rounded-md px-2.5 py-1 text-[12.5px] font-medium transition-colors ${
                tab === t.id
                  ? 'bg-[var(--surface-sunken)] text-[var(--text-primary)]'
                  : 'text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* ── Body ──────────────────────────────────────────────── */}
        {loading ? (
          <div className="flex items-center justify-center gap-2 px-5 py-24 text-sm text-[var(--text-tertiary)]">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Loading history…
          </div>
        ) : error ? (
          <div className="px-5 py-20 text-center">
            <p className="text-sm text-[var(--text-secondary)]">{error}</p>
            <button onClick={onClose} className="btn-ghost mt-3 !py-1.5 text-xs">
              Close
            </button>
          </div>
        ) : (
          <>
            {/* The current value and its move over the window. */}
            <div className="flex items-baseline gap-2.5 px-5 pt-4">
              <span className="font-mono text-[24px] font-semibold leading-none tabular-nums tracking-[-0.02em] text-[var(--text-primary)]">
                {meta.format(now)}
              </span>
              {change !== null && (
                <span
                  className={`font-mono text-[13px] font-medium tabular-nums ${
                    change >= 0 ? 'text-[var(--up)]' : 'text-[var(--down)]'
                  }`}
                >
                  {change >= 0 ? '▲' : '▼'}
                  {Math.abs(change).toFixed(2)}%
                </span>
              )}
              <span className="font-mono text-[11px] text-[var(--text-quaternary)]">
                over {RANGES.find((r) => r.id === range)?.label ?? '1M'}
              </span>
            </div>

            {/* The chart. */}
            <div className="px-5 py-3">
              <HistoryChart
                points={points}
                color={meta.color}
                format={meta.format}
                formatTime={(t) =>
                  new Date(t).toLocaleDateString('en-GB', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })
                }
                height={250}
                label={meta.title}
              />
            </div>

            {/* The range buttons. */}
            <div className="flex items-center justify-center gap-1 border-t border-[var(--surface-line)] px-5 py-3">
              {RANGES.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setRange(r.id)}
                  aria-pressed={range === r.id}
                  className={`h-[24px] rounded px-2.5 font-mono text-[11.5px] font-medium transition-colors ${
                    range === r.id
                      ? 'bg-[var(--surface-sunken)] text-[var(--text-primary)]'
                      : 'text-[var(--text-quaternary)] hover:text-[var(--text-secondary)]'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>

            {/* The footnote. */}
            <p className="px-5 pb-4 text-center text-[10.5px] text-[var(--text-quaternary)]">
              Source: eqn.news · the series is refreshed every hour
            </p>
          </>
        )}
      </div>
    </div>
  );
}
