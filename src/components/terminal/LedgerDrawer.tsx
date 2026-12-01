import { useState } from 'react';
import { ExternalLink, ShieldCheck, Wallet as WalletIcon } from 'lucide-react';
import {
  explorerTx,
  formatCompactUsd,
  formatPrice,
  type TokenStats,
} from '../../services/tradingTerminal';
import type { TradeRecord } from './ExecutionPanel';
import { CoinLogo, Num } from './TerminalPrimitives';

/**
 * The bottom ledger drawer.
 *
 * Four tabs under the chart: the connected wallet's balances, its open
 * orders, the trade history and a wallet risk audit.
 *
 * The drawer is 190px tall — enough for a header row and a handful of
 * lines, which is the whole point of a ledger drawer: the numbers stay
 * in view while you work the chart above them.
 */

/** One holding in the wallet. */
export interface Holding {
  symbol: string;
  name: string;
  amount: number;
  usdValue: number;
  logoUri?: string;
  /** `token` for SPL holdings, `native` for SOL, `stable` for USDC. */
  kind: 'native' | 'token' | 'stable';
}

/** One resting order. */
export interface OpenOrder {
  id: string;
  symbol: string;
  side: 'buy' | 'sell';
  type: 'limit' | 'smart';
  price: number;
  size: number;
  filled: number;
  time: number;
}

/**
 * One open perpetual position.
 *
 * Perps are not resting orders — they are live exposure, so the
 * ledger lists them separately with the two quick actions a trader
 * reaches for: `Breakeven` (a limit order at the entry price) and
 * `Flatten` (close the whole position).
 */
export interface OpenPosition {
  id: string;
  symbol: string;
  /** `long` for a buy, `short` for a sell. */
  side: 'long' | 'short';
  /** The entry price. */
  entryPrice: number;
  /** The current mark price. */
  markPrice: number;
  /** The position size, in units of the underlying. */
  size: number;
  /** The margin the position consumed. */
  margin: number;
  leverage: number;
  /** The estimated liquidation price. */
  liquidationPrice: number;
  /** Unrealised P&L, in USDC. */
  pnl: number;
  /** Unrealised P&L, in percent of the margin. */
  pnlPct: number;
  /** Whether a breakeven stop is already resting on this position. */
  breakevenArmed: boolean;
  openedAt: number;
}

/** The wallet risk audit verdict. */
export interface WalletAudit {
  score: number;
  level: 'safe' | 'caution' | 'risk';
  providers: string[];
  signals: { label: string; detail: string; status: 'pass' | 'warn' | 'fail' }[];
}

const TABS = [
  { id: 'balances', label: 'BALANCES' },
  { id: 'orders', label: 'OPEN ORDERS' },
  { id: 'twap', label: 'TWAP' },
  { id: 'history', label: 'TRADE HISTORY' },
  { id: 'transfers', label: 'TRANSFERS' },
] as const;

type TabId = (typeof TABS)[number]['id'];

export interface LedgerDrawerProps {
  holdings: Holding[];
  openOrders: OpenOrder[];
  /** The open perpetual positions. */
  positions: OpenPosition[];
  /** Arm a breakeven stop on a position. */
  onBreakeven: (id: string) => void;
  /** Close a position outright. */
  onFlatten: (id: string) => void;
  /** Cancel an open limit order. */
  onCancelOrder?: (id: string) => void;
  history: TradeRecord[];
  audit: WalletAudit | null;
  /** The stats of every pair, used to price the holdings. */
  stats: Record<string, TokenStats>;
}

export function LedgerDrawer({
  holdings,
  openOrders,
  positions,
  onBreakeven,
  onFlatten,
  onCancelOrder,
  history,
  audit,
  stats,
}: LedgerDrawerProps) {
  const [tab, setTab] = useState<TabId>('balances');

  const totalValue = holdings.reduce((sum, h) => sum + h.usdValue, 0);
  const openCount = openOrders.length + positions.length;

  return (
    <section
      className="flex shrink-0 flex-col border-t border-[#DDD7C9] dark:border-[#2A2926]
        [background:var(--term-panel)]"
      style={{ height: 'var(--term-ledger-h)' }}
      aria-label="Account ledger"
    >
      {/* ── Tab strip ───────────────────────────────────────────── */}
      <div
        className="flex shrink-0 items-center gap-1 border-b px-2.5 py-1.5
          [border-color:var(--term-line)]"
      >
        {TABS.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              aria-current={active ? 'true' : undefined}
              className={`rounded-lg px-2.5 py-1 text-[10.5px] font-semibold uppercase
                tracking-[0.08em] transition-colors ${
                  active
                    ? 'bg-[#E5E0D5] text-[#181816] dark:bg-[#262522] dark:text-[#F2EFE9]'
                    : '[color:var(--term-fg-3)] hover:[color:var(--term-fg)]'
                }`}
            >
              {t.label}
              {t.id === 'orders' && openCount > 0 && (
                <span className="term-num ml-1 opacity-70">({openCount})</span>
              )}
              {t.id === 'history' && history.length > 0 && (
                <span className="term-num ml-1 opacity-70">({history.length})</span>
              )}
            </button>
          );
        })}

        <div className="ml-auto pr-1.5">
          <span className="term-label">Portfolio</span>{' '}
          <Num className="text-[12.5px] font-semibold [color:var(--term-fg)]">
            {formatCompactUsd(totalValue)}
          </Num>
        </div>
      </div>

      {/* ── Body ────────────────────────────────────────────────── */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {tab === 'balances' && (
          <Balances holdings={holdings} stats={stats} totalValue={totalValue} />
        )}
        {tab === 'orders' && (
          <OpenOrders
            orders={openOrders}
            positions={positions}
            onBreakeven={onBreakeven}
            onFlatten={onFlatten}
            onCancelOrder={onCancelOrder}
          />
        )}
        {tab === 'twap' && (
          <Empty icon={<WalletIcon className="h-4 w-4" aria-hidden="true" />}>
            No active TWAP orders.
          </Empty>
        )}
        {tab === 'history' && <TradeHistory history={history} />}
        {tab === 'transfers' && (
          <Empty icon={<WalletIcon className="h-4 w-4" aria-hidden="true" />}>
            No recent transfers.
          </Empty>
        )}
      </div>
    </section>
  );
}

/* ────────────────────────────────────────────────────────────────────
   Balances
   ──────────────────────────────────────────────────────────────────── */

function Balances({
  holdings,
  stats,
  totalValue,
}: {
  holdings: Holding[];
  stats: Record<string, TokenStats>;
  totalValue: number;
}) {
  if (holdings.length === 0) {
    return (
      <Empty icon={<WalletIcon className="h-4 w-4" aria-hidden="true" />}>
        Connect a wallet to view balances.
      </Empty>
    );
  }

  return (
    <table className="w-full">
      <thead>
        <tr className="[color:var(--term-fg-3)]">
          <Th className="text-left">Asset</Th>
          <Th className="text-right">Amount</Th>
          <Th className="text-right">Price</Th>
          <Th className="text-right">Value</Th>
          <Th className="text-right">Share</Th>
        </tr>
      </thead>
      <tbody>
        {holdings.map((h) => {
          const stat = stats[h.symbol];
          const price = stat?.price ?? h.usdValue / (h.amount || 1);
          return (
            <tr
              key={h.symbol}
              className="border-t [border-color:var(--term-line)] hover:[background:var(--term-elevated)]"
            >
              <td className="px-2 py-[6px]">
                <span className="flex items-center gap-1.5">
                  <CoinLogo src={h.logoUri} symbol={h.symbol} size={16} />
                  <span className="text-[12px] font-medium [color:var(--term-fg)]">
                    {h.symbol}
                  </span>
                  <span className="text-[10px] [color:var(--term-fg-3)]">{h.name}</span>
                </span>
              </td>
              <td className="px-2 py-[6px] text-right">
                <Num className="text-[11.5px] [color:var(--term-fg)]">
                  {formatPrice(h.amount)}
                </Num>
              </td>
              <td className="px-2 py-[6px] text-right">
                <Num className="text-[11.5px] [color:var(--term-fg-2)]">
                  ${formatPrice(price)}
                </Num>
              </td>
              <td className="px-2 py-[6px] text-right">
                <Num className="text-[11.5px] [color:var(--term-fg)]">
                  ${formatPrice(h.usdValue)}
                </Num>
              </td>
              <td className="px-2 py-[6px] text-right">
                <Num className="text-[11.5px] [color:var(--term-fg-3)]">
                  {totalValue > 0 ? `${((h.usdValue / totalValue) * 100).toFixed(1)}%` : '—'}
                </Num>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/* ────────────────────────────────────────────────────────────────────
   Open orders
   ──────────────────────────────────────────────────────────────────── */

function OpenOrders({
  orders,
  positions,
  onBreakeven,
  onFlatten,
  onCancelOrder,
}: {
  orders: OpenOrder[];
  positions: OpenPosition[];
  onBreakeven: (id: string) => void;
  onFlatten: (id: string) => void;
  onCancelOrder?: (id: string) => void;
}) {
  if (orders.length === 0 && positions.length === 0) {
    return <Empty>No open orders or positions.</Empty>;
  }

  return (
    <div className="space-y-0">
      {positions.length > 0 && (
        <div>
          <div className="px-2 py-[5px] text-[9.5px] font-semibold uppercase tracking-[0.12em] [color:var(--term-fg-3)]">
            Open Positions
          </div>
          <table className="w-full">
            <thead>
              <tr className="[color:var(--term-fg-3)]">
                <Th className="text-left">Pair</Th>
                <Th className="text-left">Side</Th>
                <Th className="text-right">Entry</Th>
                <Th className="text-right">Mark</Th>
                <Th className="text-right">Size</Th>
                <Th className="text-right">Leverage</Th>
                <Th className="text-right">Liq. Price</Th>
                <Th className="text-right">Unrealised PnL</Th>
                <Th className="text-right">Actions</Th>
              </tr>
            </thead>
            <tbody>
              {positions.map((p) => (
                <tr
                  key={p.id}
                  className="border-t [border-color:var(--term-line)] hover:[background:var(--term-elevated)]"
                >
                  <td className="px-2 py-[6px]">
                    <span className="text-[12px] font-medium [color:var(--term-fg)]">
                      {p.symbol}
                    </span>
                  </td>
                  <td className="px-2 py-[6px]">
                    <Num
                      className="text-[11.5px] font-medium uppercase"
                      style={{
                        color: p.side === 'long' ? 'var(--term-up)' : 'var(--term-down)',
                      }}
                    >
                      {p.side}
                    </Num>
                  </td>
                  <td className="px-2 py-[6px] text-right">
                    <Num className="text-[11.5px] [color:var(--term-fg-2)]">
                      ${formatPrice(p.entryPrice)}
                    </Num>
                  </td>
                  <td className="px-2 py-[6px] text-right">
                    <Num className="text-[11.5px] [color:var(--term-fg)]">
                      ${formatPrice(p.markPrice)}
                    </Num>
                  </td>
                  <td className="px-2 py-[6px] text-right">
                    <Num className="text-[11.5px] [color:var(--term-fg)]">
                      {formatPrice(p.size)}
                    </Num>
                  </td>
                  <td className="px-2 py-[6px] text-right">
                    <Num className="text-[11.5px] [color:var(--term-fg-2)]">{p.leverage}x</Num>
                  </td>
                  <td className="px-2 py-[6px] text-right">
                    <Num className="text-[11.5px] [color:var(--term-down)]">
                      ${formatPrice(p.liquidationPrice)}
                    </Num>
                  </td>
                  <td className="px-2 py-[6px] text-right">
                    <Num
                      className="text-[11.5px] font-medium"
                      style={{
                        color: p.pnl >= 0 ? 'var(--term-up)' : 'var(--term-down)',
                      }}
                    >
                      {p.pnl >= 0 ? '+' : '-'}${formatPrice(Math.abs(p.pnl))}{' '}
                      <span className="opacity-70">({p.pnlPct.toFixed(2)}%)</span>
                    </Num>
                  </td>
                  <td className="px-2 py-[6px]">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => onBreakeven(p.id)}
                        disabled={p.breakevenArmed}
                        title={
                          p.breakevenArmed
                            ? 'A breakeven stop is already resting on this position'
                            : 'Rest a stop order at the entry price'
                        }
                        className="rounded border px-1.5 py-[3px] text-[10px] font-medium
                          transition-colors disabled:opacity-50
                          [border-color:var(--term-line)] [color:var(--term-fg-2)]
                          hover:[background:var(--term-sunken)] hover:[color:var(--term-fg)]"
                      >
                        {p.breakevenArmed ? 'Breakeven ✓' : 'Breakeven'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onFlatten(p.id)}
                        title="Close the position at the mark price"
                        className="rounded border px-1.5 py-[3px] text-[10px] font-medium
                          transition-colors
                          [border-color:var(--term-line)] [color:var(--term-down)]
                          hover:[background:var(--term-down-soft)]"
                      >
                        Flatten
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {orders.length > 0 && (
        <div>
          {positions.length > 0 && (
            <div className="px-2 py-[5px] text-[9.5px] font-semibold uppercase tracking-[0.12em] [color:var(--term-fg-3)]">
              Open Orders
            </div>
          )}
          <table className="w-full">
            <thead>
              <tr className="[color:var(--term-fg-3)]">
                <Th className="text-left">Time</Th>
                <Th className="text-left">Pair</Th>
                <Th className="text-left">Side</Th>
                <Th className="text-left">Type</Th>
                <Th className="text-right">Price</Th>
                <Th className="text-right">Size</Th>
                <Th className="text-right">Filled</Th>
                <Th className="text-right">Action</Th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr
                  key={o.id}
                  className="border-t [border-color:var(--term-line)] hover:[background:var(--term-elevated)]"
                >
                  <td className="px-2 py-[6px]">
                    <Num className="text-[11.5px] [color:var(--term-fg-2)]">
                      {new Date(o.time).toLocaleTimeString('en-GB', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </Num>
                  </td>
                  <td className="px-2 py-[6px]">
                    <span className="text-[12px] font-medium [color:var(--term-fg)]">{o.symbol}</span>
                  </td>
                  <td className="px-2 py-[6px]">
                    <Num
                      className="text-[11.5px] font-medium uppercase"
                      style={{
                        color: o.side === 'buy' ? 'var(--term-up)' : 'var(--term-down)',
                      }}
                    >
                      {o.side}
                    </Num>
                  </td>
                  <td className="px-2 py-[6px]">
                    <span className="text-[11px] capitalize [color:var(--term-fg-2)]">{o.type}</span>
                  </td>
                  <td className="px-2 py-[6px] text-right">
                    <Num className="text-[11.5px] [color:var(--term-fg)]">
                      ${formatPrice(o.price)}
                    </Num>
                  </td>
                  <td className="px-2 py-[6px] text-right">
                    <Num className="text-[11.5px] [color:var(--term-fg)]">
                      {formatPrice(o.size)}
                    </Num>
                  </td>
                  <td className="px-2 py-[6px] text-right">
                    <Num className="text-[11.5px] [color:var(--term-fg-3)]">
                      {o.filled.toFixed(0)}%
                    </Num>
                  </td>
                  <td className="px-2 py-[6px] text-right">
                    {onCancelOrder && (
                      <button
                        type="button"
                        onClick={() => onCancelOrder(o.id)}
                        className="rounded border px-1.5 py-[3px] text-[10px] font-medium transition-colors
                          [border-color:var(--term-line)] [color:var(--term-down)] hover:[background:var(--term-sunken)]"
                      >
                        Cancel
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/* ────────────────────────────────────────────────────────────────────
   Trade history
   ──────────────────────────────────────────────────────────────────── */

function TradeHistory({ history }: { history: TradeRecord[] }) {
  if (history.length === 0) {
    return <Empty>No trades yet. Execute a swap to record one.</Empty>;
  }

  return (
    <table className="w-full">
      <thead>
        <tr className="[color:var(--term-fg-3)]">
            <Th className="text-left">Time</Th>
            <Th className="text-left">Pair</Th>
            <Th className="text-left">Venue</Th>
            <Th className="text-left">Side</Th>
            <Th className="text-left">Type</Th>
            <Th className="text-right">Size</Th>
            <Th className="text-right">Price</Th>
            <Th className="text-right">Value</Th>
            <Th className="text-right">Tx</Th>
          </tr>
        </thead>
        <tbody>
          {history.map((t) => (
            <tr
              key={t.id}
              className="border-t [border-color:var(--term-line)] hover:[background:var(--term-elevated)]"
            >
              <td className="px-2 py-[6px]">
                <Num className="text-[11.5px] [color:var(--term-fg-2)]">
                  {new Date(t.time).toLocaleString('en-GB', {
                    month: 'short',
                    day: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  })}
                </Num>
              </td>
              <td className="px-2 py-[6px]">
                <span className="text-[12px] font-medium [color:var(--term-fg)]">{t.symbol}</span>
              </td>
              <td className="px-2 py-[6px]">
                <span
                  className="rounded px-1.5 py-[2px] text-[9.5px] font-semibold uppercase
                    leading-[13px]"
                  style={{
                    background:
                      t.mode === 'perps' ? 'var(--term-accent-soft)' : 'var(--term-sunken)',
                    color: t.mode === 'perps' ? 'var(--term-accent)' : 'var(--term-fg-3)',
                  }}
                  title={t.mode === 'perps' ? 'Perp trade' : 'Spot swap'}
                >
                  {t.mode === 'perps' ? 'Perp' : 'Spot'}
                </span>
              </td>
            <td className="px-2 py-[6px]">
              <Num
                className="text-[11.5px] font-medium uppercase"
                style={{
                  color: t.side === 'buy' ? 'var(--term-up)' : 'var(--term-down)',
                }}
              >
                {t.side}
              </Num>
            </td>
            <td className="px-2 py-[6px]">
              <span className="text-[11px] capitalize [color:var(--term-fg-2)]">
                {t.orderType}
              </span>
            </td>
            <td className="px-2 py-[6px] text-right">
              <Num className="text-[11.5px] [color:var(--term-fg)]">
                {formatPrice(t.size)}
              </Num>
            </td>
            <td className="px-2 py-[6px] text-right">
              <Num className="text-[11.5px] [color:var(--term-fg)]">
                ${formatPrice(t.price)}
              </Num>
            </td>
            <td className="px-2 py-[6px] text-right">
              <Num className="text-[11.5px] [color:var(--term-fg-2)]">
                ${formatPrice(t.size * t.price)}
              </Num>
            </td>
            <td className="px-2 py-[6px] text-right">
              {t.signature ? (
                <a
                  href={explorerTx(t.signature)}
                  target="_blank"
                  rel="noreferrer"
                  title="Verify transaction on Solscan"
                  className="inline-flex items-center gap-1 rounded-full border border-[#1B4D2E]/30 bg-[#1B4D2E]/10 px-2 py-0.5 text-[10.5px] font-semibold text-[#1B4D2E] transition-colors hover:bg-[#1B4D2E]/20 dark:border-[#4ADE80]/30 dark:bg-[#4ADE80]/15 dark:text-[#4ADE80]"
                >
                  Solscan ↗
                </a>
              ) : (
                <span className="text-[11px] [color:var(--term-fg-3)]">—</span>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/* ────────────────────────────────────────────────────────────────────
   Wallet risk audit
   ──────────────────────────────────────────────────────────────────── */

function RiskAudit({ audit }: { audit: WalletAudit | null }) {
  if (!audit) {
    return (
      <Empty icon={<ShieldCheck className="h-4 w-4" aria-hidden="true" />}>
        Connect a wallet to run the on-chain risk audit.
      </Empty>
    );
  }

  const color =
    audit.level === 'safe'
      ? 'var(--term-up)'
      : audit.level === 'caution'
        ? 'var(--term-fg-2)'
        : 'var(--term-down)';

  return (
    <div className="px-3 py-2.5">
      <div className="flex items-center gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2">
            <Num className="text-[20px] font-semibold leading-none [color:var(--term-fg)]">
              {audit.score}
            </Num>
            <span className="text-[11px] [color:var(--term-fg-3)]">/100 safety score</span>
            <span
              className="rounded px-1.5 py-[2px] text-[9.5px] font-semibold uppercase
                leading-[13px] text-white"
              style={{ background: color }}
            >
              {audit.level}
            </span>
          </div>
          <div
            className="mt-1.5 h-[5px] w-full overflow-hidden rounded-full
              [background:var(--term-sunken)]"
          >
            <div
              className="h-full rounded-full"
              style={{ width: `${audit.score}%`, background: color }}
            />
          </div>
          <p className="mt-1.5 text-[10px] [color:var(--term-fg-3)]">
            Providers: {audit.providers.join(' · ')}
          </p>
        </div>

        <ul className="min-w-0 flex-1 space-y-1">
          {audit.signals.map((s) => (
            <li key={s.label} className="flex items-start gap-1.5 text-[11px]">
              <span
                className="mt-[5px] h-[5px] w-[5px] shrink-0 rounded-full"
                style={{
                  background:
                    s.status === 'fail'
                      ? 'var(--term-down)'
                      : s.status === 'warn'
                        ? 'var(--term-fg-2)'
                        : 'var(--term-up)',
                }}
                aria-hidden="true"
              />
              <span className="min-w-0">
                <span className="font-medium [color:var(--term-fg)]">{s.label}</span>
                <span className=" [color:var(--term-fg-3)]"> — {s.detail}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/* ────────────────────────────────────────────────────────────────────
   Shared
   ──────────────────────────────────────────────────────────────────── */

/** A table header cell. */
function Th({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <th
      className={`px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.1em]
        [color:var(--term-fg-3)] ${className}`}
    >
      {children}
    </th>
  );
}

/** The empty state for a ledger tab. */
function Empty({
  children,
  icon,
}: {
  children: React.ReactNode;
  icon?: React.ReactNode;
}) {
  return (
    <div
      className="flex h-full items-center justify-center gap-1.5 px-3 py-6 text-center
        text-[11.5px] [color:var(--term-fg-3)]"
    >
      {icon}
      {children}
    </div>
  );
}
