import { useEffect, useMemo, useState } from 'react';
import { formatPrice, formatSize, type BookLevel, type OrderBook, type Tape } from '../../services/tradingTerminal';
import { Num } from './TerminalPrimitives';

/**
 * Zone 3 — the order book and live trades column.
 *
 * Two views behind a tab strip, exactly like JTX:
 *
 *  - **ORDER BOOK** — a depth ladder around the live mid-price. Asks
 *    sit above the mid in crimson, bids below it in emerald, each row
 *    carries a depth bar and a running total. Clicking a level fills
 *    the limit price in the order ticket.
 *  - **TRADES** — the tape of recent fills.
 *
 * Jupiter publishes no public depth feed, so the ladder is derived from
 * the live mid-price. It is labelled as derived in the footer rather
 * than passed off as real venue depth.
 */

export interface OrderBookColumnProps {
  book: OrderBook;
  tape: Tape;
  symbol: string;
  /** Called when a price level is clicked — fills the limit price. */
  onPickPrice: (price: number) => void;
}

export function OrderBookColumn({ book, tape, symbol, onPickPrice }: OrderBookColumnProps) {
  const [tab, setTab] = useState<'book' | 'trades'>('book');

  return (
    <aside
      className="flex h-full min-h-0 shrink-0 flex-col border-l [background:var(--term-panel)]
        [border-color:var(--term-line)]"
      style={{ width: 'var(--term-book-col)' }}
    >
      {/* ── Tabs ─────────────────────────────────────────────────── */}
      <div
        className="flex shrink-0 items-center gap-1 border-b px-2
          [border-color:var(--term-line)]"
      >
        <Tab active={tab === 'book'} onClick={() => setTab('book')}>
          ORDER BOOK
        </Tab>
        <Tab active={tab === 'trades'} onClick={() => setTab('trades')}>
          TRADES
        </Tab>
      </div>

      {tab === 'book' ? (
        <BookView book={book} onPickPrice={onPickPrice} />
      ) : (
        <TradesView tape={tape} symbol={symbol} />
      )}
    </aside>
  );
}

/** One tab button. */
function Tab({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? 'true' : undefined}
      className={`relative px-2 py-2 text-[10.5px] font-semibold uppercase tracking-[0.1em]
        transition-colors ${
          active
            ? '[color:var(--term-fg)]'
            : '[color:var(--term-fg-3)] hover:[color:var(--term-fg-2)]'
        }`}
    >
      {children}
      {active && (
        <span
          className="absolute inset-x-1 -bottom-px h-[2px] rounded-full [background:var(--term-fg)]"
        />
      )}
    </button>
  );
}

/* ────────────────────────────────────────────────────────────────────
   Order book
   ──────────────────────────────────────────────────────────────────── */

function BookView({
  book,
  onPickPrice,
}: {
  book: OrderBook;
  onPickPrice: (price: number) => void;
}) {
  return (
    <>
      {/* Column header */}
      <div
        className="grid shrink-0 grid-cols-3 gap-x-2 border-b px-3 py-1.5
          [border-color:var(--term-line)]"
      >
        <span className="term-label">Price</span>
        <span className="term-label text-right">Size</span>
        <span className="term-label text-right">Total</span>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto py-1">
        {/* Asks — highest at the top, closest to the mid at the bottom */}
        {book.asks.map((row) => (
          <LevelRow key={`a-${row.price}`} level={row} side="ask" onPick={onPickPrice} />
        ))}

        {/* Spread divider */}
        <div
          className="my-1 flex items-center justify-between gap-2 border-y px-3 py-[7px]
            [background:var(--term-sunken)] [border-color:var(--term-line)]"
        >
          <span className="term-num text-[13px] font-semibold [color:var(--term-fg)]">
            ${formatPrice(book.mid)}
          </span>
          <span className="term-num text-[10px] [color:var(--term-fg-3)]">
            Spread {formatPrice(book.spread)} · {book.spreadPct.toFixed(3)}%
          </span>
        </div>

        {/* Bids */}
        {book.bids.map((row) => (
          <LevelRow key={`b-${row.price}`} level={row} side="bid" onPick={onPickPrice} />
        ))}
      </div>

      <div
        className="shrink-0 border-t px-3 py-1.5 text-[10px] [border-color:var(--term-line)]
          [color:var(--term-fg-3)]"
      >
        {book.source === 'live' ? (
          <span style={{ color: 'var(--term-up)' }}>Live L2 depth · FOLDEXC</span>
        ) : (
          'Depth derived from the live mid-price'
        )}
      </div>
    </>
  );
}

/** One ladder row: a depth bar behind the price, size and total. */
function LevelRow({
  level,
  side,
  onPick,
}: {
  level: BookLevel;
  side: 'ask' | 'bid';
  onPick: (price: number) => void;
}) {
  const color = side === 'ask' ? 'var(--term-down)' : 'var(--term-up)';

  return (
    <button
      type="button"
      onClick={() => onPick(level.price)}
      title={`Use ${formatPrice(level.price)} as the limit price`}
      className="relative grid w-full grid-cols-3 gap-x-2 px-3 text-left hover:[background:var(--term-sunken)]"
      style={{ height: 'var(--term-row-h)' }}
    >
      {/* Depth bar */}
      <span
        className="pointer-events-none absolute inset-y-0 right-0"
        style={{
          width: `${Math.max(2, level.depth * 100)}%`,
          background: color,
          opacity: side === 'ask' ? 0.1 : 0.13,
        }}
        aria-hidden="true"
      />
      <Num className="relative text-[11.5px] font-medium" style={{ color }}>
        {formatPrice(level.price)}
      </Num>
      <Num className="relative text-right text-[11.5px] [color:var(--term-fg)]">
        {formatSize(level.size)}
      </Num>
      <Num className="relative text-right text-[11.5px] [color:var(--term-fg-2)]">
        {formatSize(level.total)}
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
    <>
      <div
        className="grid shrink-0 grid-cols-[1fr_1fr_44px_34px] gap-x-1.5 border-b px-2.5 py-1.5
          [border-color:var(--term-line)]"
      >
        <span className="term-label">Price</span>
        <span className="term-label text-right">Size {symbol}</span>
        <span className="term-label text-right">Trader</span>
        <span className="term-label text-right">Age</span>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {tape.fills.map((fill, i) => {
          const isBuy = fill.side === 'buy';
          const color = isBuy ? 'var(--term-up)' : 'var(--term-down)';
          const fillPct = Math.max(4, Math.min(100, (fill.size / maxSize) * 100));
          const traderCode = fill.trader.slice(0, 4);
          return (
            <div
              key={`${fill.t}-${fill.price}-${i}`}
              className="relative grid grid-cols-[1fr_1fr_44px_34px] items-center gap-x-1.5 px-2.5"
              style={{ height: 'var(--term-row-h)' }}
              title={`${isBuy ? 'Buy' : 'Sell'} ${fill.size} ${symbol} @ ${formatPrice(fill.price)}`}
            >
              {/* Proportional horizontal fill bar */}
              <span
                className="pointer-events-none absolute inset-y-0 left-0"
                style={{
                  width: `${fillPct}%`,
                  background: color,
                  opacity: isBuy ? 0.1 : 0.11,
                }}
                aria-hidden="true"
              />
              <Num className="relative text-[11px] font-medium" style={{ color }}>
                {formatPrice(fill.price)}
              </Num>
              <Num className="relative text-right text-[11px] [color:var(--term-fg)]">
                {formatSize(fill.size)}
              </Num>
              <span className="relative truncate text-right font-mono text-[10.5px] [color:var(--term-fg-3)]">
                {traderCode}
              </span>
              <Num className="relative text-right text-[10.5px] [color:var(--term-fg-3)]">
                {formatTradeAge(fill.t, now)}
              </Num>
            </div>
          );
        })}
      </div>

      <div
        className="shrink-0 border-t px-3 py-1.5 text-[10px] [border-color:var(--term-line)]
          [color:var(--term-fg-3)]"
      >
        Live trades · {symbol}
      </div>
    </>
  );
}