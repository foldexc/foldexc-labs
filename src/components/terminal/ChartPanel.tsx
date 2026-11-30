import { useMemo, useState } from 'react';
import { BarChart3, Newspaper } from 'lucide-react';
import {
  TIMEFRAME_LABEL,
  TERMINAL_TIMEFRAMES,
  formatPrice,
  type Candle,
  type ExecutionMode,
  type TerminalTimeframe,
} from '../../services/tradingTerminal';
import { CandleChart } from './CandleChart';
import { Num, deltaTone } from './TerminalPrimitives';

/**
 * Zone 2 — the centre chart panel.
 *
 * A timeframe strip, an OHLC readout bar and the candlestick + volume
 * chart, with clickable news markers on the timestamps where a headline
 * landed for the active pair.
 */

/** The headline a news marker opens. */
export interface TerminalNewsEvent {
  time: number;
  title: string;
  source: string;
  url?: string;
}

export interface ChartPanelProps {
  symbol: string;
  mode?: ExecutionMode;
  candles: Candle[];
  livePrice: number;
  timeframe: TerminalTimeframe;
  onTimeframeChange: (tf: TerminalTimeframe) => void;
  newsEvents: TerminalNewsEvent[];
  onEventClick: (event: TerminalNewsEvent) => void;
}

export function ChartPanel({
  symbol,
  mode = 'spot',
  candles,
  livePrice,
  timeframe,
  onTimeframeChange,
  newsEvents,
  onEventClick,
}: ChartPanelProps) {
  const [showEvents, setShowEvents] = useState(true);

  /** The last candle, used for the O/H/L/C readout. */
  const readout = useMemo(() => {
    if (candles.length === 0) return null;
    return candles[candles.length - 1];
  }, [candles]);

  const eventTimes = useMemo(
    () => (showEvents ? newsEvents.map((e) => e.time) : []),
    [newsEvents, showEvents],
  );

  const prevClose = candles.length > 1 ? candles[candles.length - 2].c : readout?.o ?? 0;
  const change = readout && prevClose > 0 ? ((readout.c - prevClose) / prevClose) * 100 : 0;

  return (
    <section
      className="flex min-h-0 flex-1 flex-col [background:var(--term-panel)]"
      aria-label={`${symbol} price chart`}
    >
      {/* ── Toolbar ──────────────────────────────────────────────── */}
      <div
        className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b px-3 py-1.5
          [border-color:var(--term-line)]"
      >
        {/* Timeframes */}
        <div className="term-seg">
          {TERMINAL_TIMEFRAMES.map((tf) => (
            <button
              key={tf}
              type="button"
              onClick={() => onTimeframeChange(tf)}
              data-active={timeframe === tf}
              className="term-seg-item"
            >
              {TIMEFRAME_LABEL[tf]}
            </button>
          ))}
        </div>

        {/* OHLC readout */}
        {readout && (
          <div className="flex items-center gap-2.5">
            <Readout label="O" value={formatPrice(readout.o)} />
            <Readout label="H" value={formatPrice(readout.h)} />
            <Readout label="L" value={formatPrice(readout.l)} />
            <Readout label="C" value={formatPrice(readout.c)} />
            <span
              className="term-num text-[11px] font-medium"
              style={{ color: deltaTone(change) }}
            >
              {change > 0 ? '+' : ''}
              {change.toFixed(2)}%
            </span>
          </div>
        )}

        <div className="ml-auto flex items-center gap-2">
          {/* News markers toggle */}
          <button
            type="button"
            onClick={() => setShowEvents((v) => !v)}
            aria-pressed={showEvents}
            title="Toggle news markers on the chart"
            className={`inline-flex items-center gap-1 rounded border px-1.5 py-[4px] text-[10.5px]
              leading-none transition-colors ${
                showEvents
                  ? '[border-color:var(--term-line-strong)] [background:var(--term-sunken)] [color:var(--term-fg)]'
                  : '[border-color:var(--term-line)] [color:var(--term-fg-3)]'
              }`}
          >
            <Newspaper className="h-[11px] w-[11px]" aria-hidden="true" />
            News
            {newsEvents.length > 0 && (
              <span className="term-num opacity-70">({newsEvents.length})</span>
            )}
          </button>

          <span className="inline-flex items-center gap-1 text-[10.5px] [color:var(--term-fg-3)]">
            <BarChart3 className="h-[11px] w-[11px]" aria-hidden="true" />
            {mode === 'perps'
              ? `Hyperliquid Perp · ${symbol}-USD`
              : `Jupiter Spot · ${symbol}/USDC`}
          </span>
        </div>
      </div>

      {/* ── Chart ────────────────────────────────────────────────── */}
      <div className="min-h-0 flex-1 overflow-hidden p-1">
        <CandleChart
          candles={candles}
          eventTimes={eventTimes}
          livePrice={livePrice}
          onEventClick={(time) => {
            const hit = newsEvents.find((e) => e.time === time);
            if (hit) onEventClick(hit);
          }}
          height="fill"
        />
      </div>
    </section>
  );
}

/** One O/H/L/C cell. */
function Readout({ label, value }: { label: string; value: string }) {
  return (
    <span className="flex items-baseline gap-1">
      <span className="term-label">{label}</span>
      <Num className="text-[11px] [color:var(--term-fg-2)]">{value}</Num>
    </span>
  );
}
