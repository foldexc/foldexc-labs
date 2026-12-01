import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeftRight, ChevronDown } from 'lucide-react';
import {
  formatPrice,
  formatSize,
  type BookLevel,
  type OrderBook,
  type Tape,
} from '../../services/tradingTerminal';
import { Num } from './TerminalPrimitives';

export interface OrderBookColumnProps {
  book: OrderBook;
  tape: Tape;
  symbol: string;
  /** Called when a price level is clicked — fills the limit price. */
  onPickPrice: (price: number) => void;
}

type BookViewMode = 'both' | 'bids' | 'asks';
type UnitMode = 'base' | 'usd';

const FIXED_SIDE_ROWS = 11;

/** Dynamic tick increments adapted to the active asset's price scale. */
function getTickOptions(mid: number): number[] {
  const abs = Math.abs(mid);
  if (abs >= 10_000) return [1, 5, 10, 50];
  if (abs >= 1_000) return [0.1, 0.5, 1, 5];
  if (abs >= 100) return [0.01, 0.05, 0.1, 0.5];
  if (abs >= 10) return [0.005, 0.01, 0.05, 0.1];
  if (abs >= 1) return [0.001, 0.005, 0.01, 0.05];
  if (abs >= 0.01) return [0.0001, 0.0005, 0.001, 0.005];
  return [0.000001, 0.000005, 0.00001, 0.00005];
}

function decimalsForTick(tick: number): number {
  if (tick >= 1) return 2;
  const str = tick.toString();
  if (str.includes('e-')) {
    return Number(str.split('e-')[1]) || 6;
  }
  const dot = str.indexOf('.');
  return dot === -1 ? 2 : str.length - dot - 1;
}

function formatTickOption(tick: number): string {
  if (tick >= 1) return String(tick);
  return tick.toFixed(decimalsForTick(tick)).replace(/0+$/, '').replace(/\.$/, '');
}

function formatTickPrice(price: number, tick: number): string {
  if (!Number.isFinite(price)) return '—';
  const decimals = decimalsForTick(tick);
  return price.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function formatBookAmount(value: number, unitMode: UnitMode): string {
  if (!Number.isFinite(value)) return '—';
  if (unitMode === 'usd') {
    if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
    if (value >= 1_000) return Math.round(value).toLocaleString('en-US');
    if (value >= 10) return value.toFixed(1);
    return value.toFixed(2);
  }
  return formatSize(value);
}

interface AggregatedLevel {
  price: number;
  size: number;
  total: number;
  depth: number;
}

/** Aggregate raw L2 levels into fixed tick buckets and compute cumulative depth. */
function aggregateLevels(
  levels: BookLevel[],
  side: 'ask' | 'bid',
  tick: number,
  unitMode: UnitMode,
): AggregatedLevel[] {
  if (levels.length === 0 || tick <= 0) return [];

  const buckets = new Map<number, number>();
  const decimals = Math.max(decimalsForTick(tick), 6);

  for (const row of levels) {
    if (!Number.isFinite(row.price) || !Number.isFinite(row.size) || row.size <= 0) continue;
    const rawBucket =
      side === 'ask'
        ? Math.ceil(row.price / tick) * tick
        : Math.floor(row.price / tick) * tick;
    const bucketPrice = Number(rawBucket.toFixed(decimals));
    const amt = unitMode === 'usd' ? row.size * row.price : row.size;
    buckets.set(bucketPrice, (buckets.get(bucketPrice) ?? 0) + amt);
  }

  const sorted = Array.from(buckets.entries())
    .map(([price, size]) => ({ price, size }))
    .sort((a, b) => (side === 'ask' ? a.price - b.price : b.price - a.price))
    .slice(0, FIXED_SIDE_ROWS);

  // Pad outward by tick steps if narrow venue depth has fewer than 11 buckets
  if (sorted.length > 0 && sorted.length < FIXED_SIDE_ROWS) {
    let last = sorted[sorted.length - 1];
    while (sorted.length < FIXED_SIDE_ROWS) {
      const nextPrice = Number(
        (side === 'ask' ? last.price + tick : Math.max(tick, last.price - tick)).toFixed(decimals),
      );
      if (nextPrice === last.price) break;
      const nextSize = Math.max(last.size * 0.85, 1e-4);
      last = { price: nextPrice, size: nextSize };
      sorted.push(last);
    }
  }

  let running = 0;
  const withTotals = sorted.map((item) => {
    running += item.size;
    return { ...item, total: running, depth: 0 };
  });

  const maxTotal = withTotals[withTotals.length - 1]?.total || 1;
  for (const item of withTotals) {
    item.depth = item.total / maxTotal;
  }

  // Asks render descending from top down to the lowest ask right above mid-price.
  return side === 'ask' ? withTotals.reverse() : withTotals;
}

export function OrderBookColumn({ book, tape, symbol, onPickPrice }: OrderBookColumnProps) {
  const [tab, setTab] = useState<'book' | 'trades'>('book');
  const [viewMode, setViewMode] = useState<BookViewMode>('both');
  const [unitMode, setUnitMode] = useState<UnitMode>('base');
  const [tickOpen, setTickOpen] = useState(false);
  const tickMenuRef = useRef<HTMLDivElement>(null);

  const tickKey = getTickOptions(book.mid).join(',');
  const tickOptions = useMemo(() => getTickOptions(book.mid), [tickKey]);
  const [selectedTick, setSelectedTick] = useState<number>(() => tickOptions[0]);

  // Reset tick increment only when switching symbols or when price scale bucket changes.
  useEffect(() => {
    setSelectedTick(tickOptions[0]);
    setTickOpen(false);
  }, [symbol, tickKey]);

  useEffect(() => {
    if (!tickOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (tickMenuRef.current && !tickMenuRef.current.contains(e.target as Node)) {
        setTickOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, [tickOpen]);

  const cycleViewMode = () => {
    setViewMode((prev) => (prev === 'both' ? 'bids' : prev === 'bids' ? 'asks' : 'both'));
  };

  const viewModeLabel =
    viewMode === 'both'
      ? 'Book view: Both (Asks & Bids)'
      : viewMode === 'bids'
        ? 'Book view: Bids only'
        : 'Book view: Asks only';

  return (
    <aside
      className="flex h-full min-h-0 shrink-0 flex-col overflow-hidden border-l [background:var(--term-panel)]
        [border-color:var(--term-line)]"
      style={{ width: 'var(--term-book-col)' }}
    >
      {/* ── Header segmented tabs & view mode toggle ──────────────── */}
      <div className="flex shrink-0 items-center justify-between gap-1 px-2 pt-2 pb-1.5">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setTab('book')}
            aria-current={tab === 'book' ? 'true' : undefined}
            className={`whitespace-nowrap rounded-md px-2.5 py-1 text-[11px] tracking-wide transition-colors ${
              tab === 'book'
                ? 'bg-[#E5E0D5] font-semibold text-[#181816] dark:bg-[#262522] dark:text-[#F2EFE9]'
                : 'font-medium text-[#6E6B63] hover:text-[#181816] dark:text-[#9A968E] dark:hover:text-[#F2EFE9]'
            }`}
          >
            ORDER BOOK
          </button>
          <button
            type="button"
            onClick={() => setTab('trades')}
            aria-current={tab === 'trades' ? 'true' : undefined}
            className={`whitespace-nowrap rounded-md px-2.5 py-1 text-[11px] tracking-wide transition-colors ${
              tab === 'trades'
                ? 'bg-[#E5E0D5] font-semibold text-[#181816] dark:bg-[#262522] dark:text-[#F2EFE9]'
                : 'font-medium text-[#6E6B63] hover:text-[#181816] dark:text-[#9A968E] dark:hover:text-[#F2EFE9]'
            }`}
          >
            TRADES
          </button>
        </div>

        {tab === 'book' && (
          <button
            type="button"
            onClick={cycleViewMode}
            title={viewModeLabel}
            aria-label={viewModeLabel}
            className="rounded-md p-1.5 text-[#6E6B63] transition-colors hover:bg-[#E5E0D5]/70 hover:text-[#181816] dark:text-[#9A968E] dark:hover:bg-[#262522] dark:hover:text-[#F2EFE9]"
          >
            <BookViewIcon mode={viewMode} />
          </button>
        )}
      </div>

      {tab === 'book' ? (
        <BookView
          book={book}
          symbol={symbol}
          tick={selectedTick}
          tickOptions={tickOptions}
          tickOpen={tickOpen}
          tickMenuRef={tickMenuRef}
          onToggleTickMenu={() => setTickOpen((v) => !v)}
          onSelectTick={(t) => {
            setSelectedTick(t);
            setTickOpen(false);
          }}
          unitMode={unitMode}
          onToggleUnitMode={() => setUnitMode((u) => (u === 'base' ? 'usd' : 'base'))}
          viewMode={viewMode}
          onPickPrice={onPickPrice}
        />
      ) : (
        <TradesView tape={tape} symbol={symbol} />
      )}
    </aside>
  );
}

function BookViewIcon({ mode }: { mode: BookViewMode }) {
  return (
    <svg className="h-3.5 w-3.5" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      {/* Top ask bars */}
      <rect
        x="2"
        y="2.5"
        width="5"
        height="2.2"
        rx="0.6"
        fill={mode === 'bids' ? 'currentColor' : '#B91C1C'}
        opacity={mode === 'bids' ? 0.3 : 1}
      />
      <rect
        x="2"
        y="6.9"
        width="5"
        height="2.2"
        rx="0.6"
        fill={mode === 'bids' ? '#15803D' : mode === 'asks' ? '#B91C1C' : '#B91C1C'}
      />
      {/* Bottom bid bar */}
      <rect
        x="2"
        y="11.3"
        width="5"
        height="2.2"
        rx="0.6"
        fill={mode === 'asks' ? 'currentColor' : '#15803D'}
        opacity={mode === 'asks' ? 0.3 : 1}
      />
      {/* Right neutral lines */}
      <rect x="8.5" y="2.5" width="5.5" height="2.2" rx="0.6" fill="currentColor" opacity="0.45" />
      <rect x="8.5" y="6.9" width="5.5" height="2.2" rx="0.6" fill="currentColor" opacity="0.45" />
      <rect x="8.5" y="11.3" width="5.5" height="2.2" rx="0.6" fill="currentColor" opacity="0.45" />
    </svg>
  );
}

/* ────────────────────────────────────────────────────────────────────
   Order book
   ──────────────────────────────────────────────────────────────────── */

function BookView({
  book,
  symbol,
  tick,
  tickOptions,
  tickOpen,
  tickMenuRef,
  onToggleTickMenu,
  onSelectTick,
  unitMode,
  onToggleUnitMode,
  viewMode,
  onPickPrice,
}: {
  book: OrderBook;
  symbol: string;
  tick: number;
  tickOptions: number[];
  tickOpen: boolean;
  tickMenuRef: React.RefObject<HTMLDivElement>;
  onToggleTickMenu: () => void;
  onSelectTick: (t: number) => void;
  unitMode: UnitMode;
  onToggleUnitMode: () => void;
  viewMode: BookViewMode;
  onPickPrice: (price: number) => void;
}) {
  const asks = useMemo(
    () => aggregateLevels(book.asks, 'ask', tick, unitMode),
    [book.asks, tick, unitMode],
  );
  const bids = useMemo(
    () => aggregateLevels(book.bids, 'bid', tick, unitMode),
    [book.bids, tick, unitMode],
  );

  const showAsks = viewMode === 'both' || viewMode === 'asks';
  const showBids = viewMode === 'both' || viewMode === 'bids';

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* ── Sub-row: Tick selector & Base/USD unit switcher ────────── */}
      <div className="flex shrink-0 items-center justify-between px-3 py-1">
        <div ref={tickMenuRef} className="relative">
          <button
            type="button"
            onClick={onToggleTickMenu}
            aria-haspopup="listbox"
            aria-expanded={tickOpen}
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[11.5px] font-medium text-[#181816] transition-colors hover:bg-[#E5E0D5]/70 dark:text-[#F2EFE9] dark:hover:bg-[#262522]"
          >
            <span>{formatTickOption(tick)}</span>
            <ChevronDown className="h-3 w-3 text-[#6E6B63] dark:text-[#9A968E]" />
          </button>

          {tickOpen && (
            <div
              role="listbox"
              aria-label="Tick size"
              className="absolute left-0 top-full z-20 mt-1 min-w-[84px] rounded-lg border border-[#DDD7C9] bg-[#F3EFE6] py-1 shadow-lg dark:border-[#2A2926] dark:bg-[#161513]"
            >
              {tickOptions.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  role="option"
                  aria-selected={opt === tick}
                  onClick={() => onSelectTick(opt)}
                  className={`flex w-full items-center justify-between px-2.5 py-1 text-left font-mono text-[11.5px] transition-colors ${
                    opt === tick
                      ? 'bg-[#E5E0D5] font-semibold text-[#181816] dark:bg-[#262522] dark:text-[#F2EFE9]'
                      : 'text-[#4A4842] hover:bg-[#EAE4D7] dark:text-[#B8B4AC] dark:hover:bg-[#22211E]'
                  }`}
                >
                  <span>{formatTickOption(opt)}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleUnitMode}
          title={`Switch Size & Total units (${unitMode === 'base' ? symbol : 'USDC'})`}
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11.5px] font-semibold text-[#181816] transition-colors hover:bg-[#E5E0D5]/70 dark:text-[#F2EFE9] dark:hover:bg-[#262522]"
        >
          <span>{unitMode === 'base' ? symbol : 'USDC'}</span>
          <ArrowLeftRight className="h-3 w-3 text-[#6E6B63] dark:text-[#9A968E]" />
        </button>
      </div>

      {/* ── Column headers ─────────────────────────────────────────── */}
      <div className="grid shrink-0 grid-cols-3 gap-x-2 px-3 py-1.5 text-[11px] font-medium text-[#6E6B63] dark:text-[#9A968E]">
        <span>Price</span>
        <span className="text-right">
          <span className="underline decoration-[#6E6B63]/60 decoration-dotted underline-offset-4 dark:decoration-[#9A968E]/60">
            Size
          </span>
        </span>
        <span className="text-right">
          <span className="underline decoration-[#6E6B63]/60 decoration-dotted underline-offset-4 dark:decoration-[#9A968E]/60">
            Total
          </span>
        </span>
      </div>

      {/* ── Fixed non-scrolling 11-Ask + Mid + 11-Bid ladder ───────── */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {showAsks && (
          <div className="flex min-h-0 flex-1 flex-col justify-end overflow-hidden">
            {asks.map((row) => (
              <LevelRow
                key={`a-${row.price}`}
                level={row}
                side="ask"
                tick={tick}
                unitMode={unitMode}
                onPick={onPickPrice}
              />
            ))}
          </div>
        )}

        {/* Unboxed bold mid-price row */}
        <div className="shrink-0 px-3 py-1.5">
          <span className="text-base font-bold tabular-nums leading-none text-[#181816] dark:text-[#F2EFE9]">
            ${formatPrice(book.mid)}
          </span>
        </div>

        {showBids && (
          <div className="flex min-h-0 flex-1 flex-col justify-start overflow-hidden">
            {bids.map((row) => (
              <LevelRow
                key={`b-${row.price}`}
                level={row}
                side="bid"
                tick={tick}
                unitMode={unitMode}
                onPick={onPickPrice}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** One ladder row: right-anchored cumulative depth bar + tabular price, size, total. */
function LevelRow({
  level,
  side,
  tick,
  unitMode,
  onPick,
}: {
  level: AggregatedLevel;
  side: 'ask' | 'bid';
  tick: number;
  unitMode: UnitMode;
  onPick: (price: number) => void;
}) {
  const isAsk = side === 'ask';

  return (
    <button
      type="button"
      onClick={() => onPick(level.price)}
      title={`Use ${formatTickPrice(level.price, tick)} as the limit price`}
      className="relative grid h-[21px] max-h-[21px] w-full flex-1 grid-cols-3 items-center gap-x-2 px-3 text-left leading-none hover:[background:var(--term-sunken)]"
    >
      {/* Right-anchored cumulative depth bar */}
      <span
        className="pointer-events-none absolute inset-y-[1px] right-0"
        style={{
          width: `${Math.max(3, level.depth * 100)}%`,
          background: isAsk ? 'rgba(185, 28, 28, 0.22)' : 'rgba(21, 128, 61, 0.24)',
        }}
        aria-hidden="true"
      />
      <Num
        className={`relative text-[11.5px] font-medium tabular-nums leading-none ${
          isAsk ? 'text-[#B91C1C] dark:text-[#F87171]' : 'text-[#15803D] dark:text-[#4ADE80]'
        }`}
      >
        {formatTickPrice(level.price, tick)}
      </Num>
      <Num className="relative text-right text-[11.5px] tabular-nums leading-none text-[#181816] dark:text-[#F2EFE9]">
        {formatBookAmount(level.size, unitMode)}
      </Num>
      <Num className="relative text-right text-[11.5px] tabular-nums leading-none text-[#4A4842] dark:text-[#B8B4AC]">
        {formatBookAmount(level.total, unitMode)}
      </Num>
    </button>
  );
}

/* ────────────────────────────────────────────────────────────────────
   Trades
   ──────────────────────────────────────────────────────────────────── */

function formatTradeAge(ts: number, now: number): string {
  const sec = Math.max(0, Math.floor((now - ts) / 1000));
  if (sec < 60) return `${sec}s`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m`;
  const hr = Math.floor(min / 60);
  return `${hr}h`;
}

function TradesView({ tape, symbol }: { tape: Tape; symbol: string }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(id);
  }, []);

  const maxSize = useMemo(
    () => Math.max(...tape.fills.map((f) => f.size), 1e-9),
    [tape.fills],
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="grid shrink-0 grid-cols-[1fr_1fr_44px_34px] gap-x-1.5 border-b px-2.5 py-1.5 text-[11px] font-medium text-[#6E6B63] [border-color:var(--term-line)] dark:text-[#9A968E]">
        <span>Price</span>
        <span className="text-right">Size {symbol}</span>
        <span className="text-right">Trader</span>
        <span className="text-right">Age</span>
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {tape.fills.slice(0, 22).map((fill, i) => {
          const isBuy = fill.side === 'buy';
          const color = isBuy ? 'var(--term-up)' : 'var(--term-down)';
          const fillPct = Math.max(4, Math.min(100, (fill.size / maxSize) * 100));
          const traderCode = fill.trader.slice(0, 4);
          return (
            <div
              key={`${fill.t}-${fill.price}-${i}`}
              className="relative grid h-[21px] max-h-[21px] flex-1 grid-cols-[1fr_1fr_44px_34px] items-center gap-x-1.5 px-2.5 leading-none"
              title={`${isBuy ? 'Buy' : 'Sell'} ${fill.size} ${symbol} @ ${formatPrice(fill.price)}`}
            >
              <span
                className="pointer-events-none absolute inset-y-0 left-0"
                style={{
                  width: `${fillPct}%`,
                  background: color,
                  opacity: isBuy ? 0.1 : 0.11,
                }}
                aria-hidden="true"
              />
              <Num className="relative text-[11px] font-medium leading-none" style={{ color }}>
                {formatPrice(fill.price)}
              </Num>
              <Num className="relative text-right text-[11px] leading-none [color:var(--term-fg)]">
                {formatSize(fill.size)}
              </Num>
              <span className="relative truncate text-right font-mono text-[10.5px] leading-none [color:var(--term-fg-3)]">
                {traderCode}
              </span>
              <Num className="relative text-right text-[10.5px] leading-none [color:var(--term-fg-3)]">
                {formatTradeAge(fill.t, now)}
              </Num>
            </div>
          );
        })}
      </div>
    </div>
  );
}
