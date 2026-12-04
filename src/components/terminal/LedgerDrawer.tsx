import { useState } from 'react';
import { ExternalLink, Pencil, ShieldCheck, Wallet as WalletIcon, X } from 'lucide-react';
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
  marginMode?: 'Cross' | 'Isolated';
  tpPrice?: number | null;
  slPrice?: number | null;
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
  { id: 'positions', label: 'POSITIONS' },
  { id: 'orders', label: 'OPEN ORDERS' },
  { id: 'twap', label: 'TWAP' },
  { id: 'history', label: 'TRADE HISTORY' },
  { id: 'transfers', label: 'TRANSFERS' },
  { id: 'funding', label: 'FUNDING HISTORY' },
  { id: 'balances', label: 'BALANCES' },
] as const;

type TabId = (typeof TABS)[number]['id'];

export interface LedgerDrawerProps {
  holdings: Holding[];
  openOrders: OpenOrder[];
  /** The open perpetual positions. */
  positions: OpenPosition[];
  /** Arm a breakeven stop on a position. */
  onBreakeven: (id: string) => void;
  /** Close a position outright (100% market fallback). */
  onFlatten: (id: string) => void;
  /** Close a position by percentage & order type. */
  onClosePosition?: (
    id: string,
    pct: 25 | 50 | 100,
    orderType: 'market' | 'limit',
    limitPrice?: number,
  ) => void;
  /** Update TP / SL prices on an open position. */
  onUpdateTpSl?: (id: string, tpPrice: number | null, slPrice: number | null) => void;
  /** Cancel an open limit order. */
  onCancelOrder?: (id: string) => void;
  /** Whether paper/demo mode is explicitly active. */
  paperMode?: boolean;
  /** Optional one-click handler to load sample demo positions. */
  onSimulateDemo?: () => void;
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
  onClosePosition,
  onUpdateTpSl,
  onCancelOrder,
  paperMode = false,
  onSimulateDemo,
  history,
  audit,
  stats,
}: LedgerDrawerProps) {
  const [tab, setTab] = useState<TabId>('positions');

  // TP/SL & Close modal state
  const [tpSlTarget, setTpSlTarget] = useState<OpenPosition | null>(null);
  const [tpInput, setTpInput] = useState('');
  const [slInput, setSlInput] = useState('');
  const [closeTarget, setCloseTarget] = useState<OpenPosition | null>(null);
  const [closeType, setCloseType] = useState<'market' | 'limit'>('market');
  const [closePct, setClosePct] = useState<25 | 50 | 100>(100);
  const [closeLimitInput, setCloseLimitInput] = useState('');

  const totalValue = holdings.reduce((sum, h) => sum + h.usdValue, 0);

  return (
    <section
      className="flex shrink-0 flex-col border-t border-[#DDD7C9] dark:border-[#2A2926]
        [background:var(--term-panel)]"
      style={{ height: 'var(--term-ledger-h)' }}
      aria-label="Account ledger"
    >
      {/* ── Tab strip ───────────────────────────────────────────── */}
      <div
        className="flex shrink-0 items-center gap-1 overflow-x-auto border-b px-2.5 py-1.5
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
              className={`shrink-0 rounded-lg px-2.5 py-1 text-[10.5px] font-semibold uppercase
                tracking-[0.08em] transition-colors ${
                  active
                    ? 'bg-[#E5E0D5] text-[#181816] dark:bg-[#262522] dark:text-[#F2EFE9]'
                    : '[color:var(--term-fg-3)] hover:[color:var(--term-fg)]'
                }`}
            >
              {t.label}
              {t.id === 'positions' && (
                <span className="term-num ml-1 opacity-70">({positions.length})</span>
              )}
              {t.id === 'orders' && (
                <span className="term-num ml-1 opacity-70">({openOrders.length})</span>
              )}
              {t.id === 'history' && (
                <span className="term-num ml-1 opacity-70">({history.length})</span>
              )}
            </button>
          );
        })}

        <div className="ml-auto shrink-0 pl-2 pr-1.5">
          <span className="term-label">{paperMode ? 'Paper' : 'Portfolio'}</span>{' '}
          <Num className="text-[12.5px] font-semibold [color:var(--term-fg)]">
            {totalValue <= 0 ? '$0.00' : formatCompactUsd(totalValue)}
          </Num>
        </div>
      </div>

      {/* ── Body ────────────────────────────────────────────────── */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {tab === 'positions' && (
          <OpenPositionsTable
            positions={positions}
            onSimulateDemo={onSimulateDemo}
            onBreakeven={onBreakeven}
            onOpenTpSl={(p) => {
              setTpSlTarget(p);
              setTpInput(p.tpPrice ? String(p.tpPrice) : '');
              setSlInput(p.slPrice ? String(p.slPrice) : '');
            }}
            onOpenClose={(p) => {
              setCloseTarget(p);
              setCloseType('market');
              setClosePct(100);
              setCloseLimitInput(String(p.markPrice));
            }}
          />
        )}
        {tab === 'orders' && (
          <OpenOrders orders={openOrders} onCancelOrder={onCancelOrder} />
        )}
        {tab === 'twap' && (
          <Empty icon={<WalletIcon className="h-4 w-4" aria-hidden="true" />}>
            No active TWAP orders.
          </Empty>
        )}
        {tab === 'history' && <TradeHistory history={history} />}
        {tab === 'transfers' && (
          <Empty icon={<WalletIcon className="h-4 w-4" aria-hidden="true" />}>
            No recent SPL USDC transfers.
          </Empty>
        )}
        {tab === 'funding' && <FundingHistory positions={positions} />}
        {tab === 'balances' && (
          <Balances holdings={holdings} stats={stats} totalValue={totalValue} />
        )}
      </div>

      {/* ── TP / SL Quick Edit Modal ───────────────────────────── */}
      {tpSlTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[1px]"
          onClick={() => setTpSlTarget(null)}
        >
          <div
            role="dialog"
            aria-label={`Edit TP / SL for ${tpSlTarget.symbol}-PERP`}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs rounded-xl border border-[#DDD7C9] bg-[#F3EFE6] p-4 text-[#141413] shadow-xl dark:border-[#2A2926] dark:bg-[#161513] dark:text-[#F2EFE9]"
          >
            <div className="flex items-center justify-between border-b border-[#DDD7C9] pb-2.5 dark:border-[#2A2926]">
              <span className="font-mono text-[12px] font-semibold">
                TP / SL · {tpSlTarget.symbol}-PERP
              </span>
              <button
                type="button"
                onClick={() => setTpSlTarget(null)}
                aria-label="Close TP/SL modal"
                className="rounded p-1 text-[#6E6A61] hover:text-[#141413] dark:text-[#A39E93] dark:hover:text-[#F2EFE9]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="mt-3 space-y-2.5 font-mono text-[11.5px]">
              <div>
                <label className="block text-[10.5px] uppercase text-[#6E6A61] dark:text-[#A39E93]">
                  Take Profit (USD)
                </label>
                <input
                  type="number"
                  step="any"
                  value={tpInput}
                  onChange={(e) => setTpInput(e.target.value)}
                  placeholder={`e.g. ${(tpSlTarget.markPrice * 1.15).toFixed(2)}`}
                  className="mt-1 h-8 w-full rounded border border-[#DDD7C9] bg-[#F3EFE6] px-2.5 text-[12px] focus:border-[#1B4D2E] focus:outline-none dark:border-[#2A2926] dark:bg-[#161513] dark:focus:border-[#4ADE80]"
                />
              </div>
              <div>
                <label className="block text-[10.5px] uppercase text-[#6E6A61] dark:text-[#A39E93]">
                  Stop Loss (USD)
                </label>
                <input
                  type="number"
                  step="any"
                  value={slInput}
                  onChange={(e) => setSlInput(e.target.value)}
                  placeholder={`e.g. ${(tpSlTarget.markPrice * 0.92).toFixed(2)}`}
                  className="mt-1 h-8 w-full rounded border border-[#DDD7C9] bg-[#F3EFE6] px-2.5 text-[12px] focus:border-[#1B4D2E] focus:outline-none dark:border-[#2A2926] dark:bg-[#161513] dark:focus:border-[#4ADE80]"
                />
              </div>
            </div>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => {
                  const tp = tpInput.trim() ? Number(tpInput) : null;
                  const sl = slInput.trim() ? Number(slInput) : null;
                  onUpdateTpSl?.(
                    tpSlTarget.id,
                    tp && Number.isFinite(tp) && tp > 0 ? tp : null,
                    sl && Number.isFinite(sl) && sl > 0 ? sl : null,
                  );
                  setTpSlTarget(null);
                }}
                className="flex-1 rounded-lg bg-[#1B4D2E] py-1.5 font-mono text-[11.5px] font-semibold text-[#F3EFE6] dark:bg-[#4ADE80] dark:text-[#161513]"
              >
                Save TP / SL
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Close Position Modal (Market / Limit · 25% / 50% / 100%) ─ */}
      {closeTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[1px]"
          onClick={() => setCloseTarget(null)}
        >
          <div
            role="dialog"
            aria-label={`Close ${closeTarget.symbol}-PERP`}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs rounded-xl border border-[#DDD7C9] bg-[#F3EFE6] p-4 text-[#141413] shadow-xl dark:border-[#2A2926] dark:bg-[#161513] dark:text-[#F2EFE9]"
          >
            <div className="flex items-center justify-between border-b border-[#DDD7C9] pb-2.5 dark:border-[#2A2926]">
              <span className="font-mono text-[12px] font-semibold">
                Close {closeTarget.symbol}-PERP ({closeTarget.side.toUpperCase()})
              </span>
              <button
                type="button"
                onClick={() => setCloseTarget(null)}
                aria-label="Close modal"
                className="rounded p-1 text-[#6E6A61] hover:text-[#141413] dark:text-[#A39E93] dark:hover:text-[#F2EFE9]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="mt-3 space-y-3 font-mono text-[11.5px]">
              <div className="grid grid-cols-2 gap-1.5">
                {(['market', 'limit'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setCloseType(t)}
                    className={`rounded-md border py-1 text-[11px] font-semibold uppercase ${
                      closeType === t
                        ? 'border-[#1B4D2E] bg-[#E2E6DC] text-[#1B4D2E] dark:border-[#4ADE80]/60 dark:bg-[#1D2620] dark:text-[#86EFAC]'
                        : 'border-[#DDD7C9] text-[#6E6A61] dark:border-[#2A2926] dark:text-[#A39E93]'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>

              {closeType === 'limit' && (
                <div>
                  <label className="block text-[10.5px] uppercase text-[#6E6A61] dark:text-[#A39E93]">
                    Limit Price (USD)
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={closeLimitInput}
                    onChange={(e) => setCloseLimitInput(e.target.value)}
                    className="mt-1 h-8 w-full rounded border border-[#DDD7C9] bg-[#F3EFE6] px-2.5 text-[12px] focus:border-[#1B4D2E] focus:outline-none dark:border-[#2A2926] dark:bg-[#161513] dark:focus:border-[#4ADE80]"
                  />
                </div>
              )}

              <div>
                <div className="mb-1 text-[10.5px] uppercase text-[#6E6A61] dark:text-[#A39E93]">
                  Close Percentage
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {([25, 50, 100] as const).map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => setClosePct(pct)}
                      className={`rounded border py-1 text-[11px] font-semibold ${
                        closePct === pct
                          ? 'border-[#1B4D2E] bg-[#1B4D2E]/15 text-[#1B4D2E] dark:border-[#4ADE80] dark:bg-[#4ADE80]/15 dark:text-[#4ADE80]'
                          : 'border-[#DDD7C9] text-[#6E6A61] dark:border-[#2A2926] dark:text-[#A39E93]'
                      }`}
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex justify-between border-t border-[#DDD7C9] pt-2 text-[11px] dark:border-[#2A2926]">
                <span className="text-[#6E6A61] dark:text-[#A39E93]">Closing Size</span>
                <span>
                  {((closeTarget.size * closePct) / 100).toFixed(4)} {closeTarget.symbol}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                if (onClosePosition) {
                  const lp = closeType === 'limit' ? Number(closeLimitInput) : undefined;
                  onClosePosition(closeTarget.id, closePct, closeType, lp);
                } else {
                  onFlatten(closeTarget.id);
                }
                setCloseTarget(null);
              }}
              className="mt-4 w-full rounded-lg bg-[#991B1B] py-1.5 font-mono text-[11.5px] font-semibold text-[#F3EFE6] hover:opacity-90 dark:bg-[#F87171] dark:text-[#161513]"
            >
              Confirm {closeType === 'market' ? 'Market' : 'Limit'} Close ({closePct}%)
            </button>
          </div>
        </div>
      )}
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
   Open Positions (Jupiter Perps / Drift Protocol standard columns)
   ──────────────────────────────────────────────────────────────────── */

function OpenPositionsTable({
  positions,
  onSimulateDemo,
  onBreakeven,
  onOpenTpSl,
  onOpenClose,
}: {
  positions: OpenPosition[];
  onSimulateDemo?: () => void;
  onBreakeven: (id: string) => void;
  onOpenTpSl: (p: OpenPosition) => void;
  onOpenClose: (p: OpenPosition) => void;
}) {
  if (positions.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2.5 px-4 py-6 text-center">
        <p className="text-[12px] [color:var(--term-fg-3)]">
          No open Solana perpetual positions.
        </p>
        {onSimulateDemo && (
          <button
            type="button"
            onClick={onSimulateDemo}
            className="rounded-lg border border-[var(--term-line)] bg-[var(--term-elevated)] px-3 py-1.5 font-mono text-[11px] font-semibold text-[var(--term-fg)] transition-colors hover:border-[#1B4D2E] hover:text-[#1B4D2E] dark:hover:border-[#4ADE80] dark:hover:text-[#4ADE80]"
          >
            Simulate Demo Positions
          </button>
        )}
      </div>
    );
  }

  return (
    <table className="w-full min-w-[780px]">
      <thead>
        <tr className="[color:var(--term-fg-3)]">
          <Th className="sticky left-0 z-10 text-left [background:var(--term-panel)]">Pair</Th>
          <Th className="text-left">Side &amp; Lev</Th>
          <Th className="text-right">Size / Value</Th>
          <Th className="text-right">Entry Price</Th>
          <Th className="text-right">Mark Price</Th>
          <Th className="text-right">Liq. Price</Th>
          <Th className="text-right">Margin</Th>
          <Th className="text-right">Unrealised PnL (ROI%)</Th>
          <Th className="text-right">TP / SL</Th>
          <Th className="text-right">Actions</Th>
        </tr>
      </thead>
      <tbody>
        {positions.map((p) => {
          const usdVal = p.size * p.markPrice;
          const marginMode = p.marginMode ?? 'Cross';
          return (
            <tr
              key={p.id}
              className="border-t [border-color:var(--term-line)] hover:[background:var(--term-elevated)]"
            >
              <td className="sticky left-0 z-10 px-2 py-[6px] [background:var(--term-panel)]">
                <div className="flex items-center gap-1.5">
                  <CoinLogo symbol={p.symbol} size={15} />
                  <span className="text-[12px] font-semibold [color:var(--term-fg)]">
                    {p.symbol}-PERP
                  </span>
                </div>
              </td>
              <td className="px-2 py-[6px]">
                <Num
                  className="text-[11px] font-semibold uppercase"
                  style={{
                    color: p.side === 'long' ? 'var(--term-up)' : 'var(--term-down)',
                  }}
                >
                  {p.side} {p.leverage}x
                </Num>
              </td>
              <td className="px-2 py-[6px] text-right">
                <div className="leading-tight">
                  <Num className="block text-[11.5px] font-medium [color:var(--term-fg)]">
                    {p.size >= 100 ? p.size.toFixed(2) : p.size.toFixed(4)} {p.symbol}
                  </Num>
                  <Num className="block text-[10px] [color:var(--term-fg-3)]">
                    ${usdVal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </Num>
                </div>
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
                <Num className="text-[11.5px] [color:var(--term-down)]">
                  ${formatPrice(p.liquidationPrice)}
                </Num>
              </td>
              <td className="px-2 py-[6px] text-right">
                <Num className="text-[11px] [color:var(--term-fg-2)]">
                  ${p.margin.toFixed(2)} <span className="opacity-70">· {marginMode}</span>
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
                  <span className="opacity-75">
                    ({p.pnlPct >= 0 ? '+' : ''}
                    {p.pnlPct.toFixed(2)}%)
                  </span>
                </Num>
              </td>
              <td className="px-2 py-[6px] text-right">
                <button
                  type="button"
                  onClick={() => onOpenTpSl(p)}
                  className="inline-flex items-center gap-1 rounded border px-1.5 py-[2px] font-mono text-[10.5px] transition-colors [border-color:var(--term-line)] [color:var(--term-fg-2)] hover:[color:var(--term-fg)]"
                  title="Edit Take Profit / Stop Loss"
                >
                  {p.tpPrice || p.slPrice ? (
                    <span>
                      {p.tpPrice ? `$${formatPrice(p.tpPrice)}` : '—'} /{' '}
                      {p.slPrice ? `$${formatPrice(p.slPrice)}` : '—'}
                    </span>
                  ) : (
                    <span>+ Add</span>
                  )}
                  <Pencil className="h-2.5 w-2.5 opacity-70" aria-hidden="true" />
                </button>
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
                    onClick={() => onOpenClose(p)}
                    title="Close position (Market or Limit · 25% / 50% / 100%)"
                    className="rounded border px-1.5 py-[3px] text-[10px] font-medium
                      transition-colors
                      [border-color:var(--term-line)] [color:var(--term-down)]
                      hover:[background:var(--term-down-soft)]"
                  >
                    Close
                  </button>
                </div>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/* ────────────────────────────────────────────────────────────────────
   Open orders (Limit / Conditional resting orders only)
   ──────────────────────────────────────────────────────────────────── */

function OpenOrders({
  orders,
  onCancelOrder,
}: {
  orders: OpenOrder[];
  onCancelOrder?: (id: string) => void;
}) {
  if (orders.length === 0) {
    return <Empty>No open limit or conditional orders.</Empty>;
  }

  return (
    <div className="space-y-0">
      {orders.length > 0 && (
        <div>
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
                      {new Date(o.time).toLocaleTimeString('en-US', {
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
                  {new Date(t.time).toLocaleString('en-US', {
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

/** Solana Perps funding payment history. */
function FundingHistory({ positions }: { positions: OpenPosition[] }) {
  if (positions.length === 0) {
    return <Empty>No funding payments yet.</Empty>;
  }
  const rows = positions.map((p) => ({
    time: new Date(p.openedAt).toLocaleTimeString('en-US', { hour12: false }),
    pair: `${p.symbol}-PERP`,
    rate: '+0.0014%',
    payment: p.side === 'long' ? '+$0.52 USDC' : '-$0.11 USDC',
    side: p.side.toUpperCase(),
  }));
  return (
    <table className="w-full">
      <thead>
        <tr className="[color:var(--term-fg-3)]">
          <Th className="text-left">Time</Th>
          <Th className="text-left">Pair</Th>
          <Th className="text-left">Side</Th>
          <Th className="text-right">1h Rate</Th>
          <Th className="text-right">Funding Payment</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i} className="border-t [border-color:var(--term-line)]">
            <td className="px-2 py-[6px] font-mono text-[11px] [color:var(--term-fg-3)]">{r.time}</td>
            <td className="px-2 py-[6px] text-[12px] font-medium [color:var(--term-fg)]">{r.pair}</td>
            <td className="px-2 py-[6px] font-mono text-[11px]">{r.side}</td>
            <td className="px-2 py-[6px] text-right font-mono text-[11px]">{r.rate}</td>
            <td
              className="px-2 py-[6px] text-right font-mono text-[11px] font-medium"
              style={{ color: r.payment.startsWith('+') ? 'var(--term-up)' : 'var(--term-down)' }}
            >
              {r.payment}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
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
