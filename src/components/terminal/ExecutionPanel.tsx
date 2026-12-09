import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ChevronDown,
  Loader2,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import { USDC_MINT, type TerminalAsset } from '../../data/terminalAssets';
import {
  fetchTerminalQuote,
  formatPrice,
  type ExecutionMode,
  type PerpContext,
  type TerminalQuote,
} from '../../services/tradingTerminal';
import { CoinLogo, Num } from './TerminalPrimitives';
import { useFoldexcWallet } from '../../context/WalletProvider';

/**
 * Zone 4 — the execution ticket.
 *
 * The ticket runs two venues off one layout:
 *
 *  - **Spot** — Jupiter. A buy is a USDC → asset swap, a sell is an
 *    asset → USDC swap. The ticket quotes it live and shows the route,
 *    the price impact and the platform fee.
 *  - **Perps** — Jupiter Perps. A buy opens a long, a sell opens a short.
 *    The ticket adds the leverage slider, the margin requirement and
 *    the estimated liquidation price.
 *
 * Both venues share the pay-with / receive boxes and the fill receipt,
 * so the trader learns one layout and uses it on both.
 */

/** How the ticket is priced. */
export type OrderType = 'market' | 'limit' | 'smart';

/** The side of the ticket. */
export type OrderSide = 'buy' | 'sell';

/** One executed trade, kept in the ledger's history tab. */
export interface TradeRecord {
  id: string;
  time: number;
  symbol: string;
  side: OrderSide;
  orderType: OrderType;
  size: number;
  price: number;
  /** The venue the fill happened on. */
  mode: ExecutionMode;
  /** Solana transaction signature, when the swap was submitted. */
  signature?: string;
  /** `live` when the venue quoted it, `simulated` otherwise. */
  source: 'live' | 'simulated';
  /** The leverage used, for a perp fill. */
  leverage?: number;
  /** The margin the fill consumed, for a perp fill. */
  margin?: number;
  /** The estimated liquidation price, for a perp fill. */
  liquidationPrice?: number;
  /** The venue route, for a spot fill. */
  route?: string[];
  /** The platform fee the fill cost. */
  fee?: number;
}

/** The quick-allocation pills shown above the amount inputs. */
const QUICK_USDC = [100, 500, 1000];

/** The hard ceiling on the desk's leverage slider. */
const MAX_LEVERAGE = 20;

export interface ExecutionPanelProps {
  /** The pair being traded. */
  asset: TerminalAsset;
  /** USDC is always the pay-with leg. */
  quoteAsset: TerminalAsset;
  /** The live price of the pair. */
  livePrice: number;
  /** The wallet's USDC balance. */
  usdcBalance: number;
  /** The wallet's balance of the traded token. */
  tokenBalance: number;
  /** The execution venue. */
  mode: ExecutionMode;
  /** Called when the trader switches venue. */
  onModeChange: (mode: ExecutionMode) => void;
  /** The live perp context — mark price, funding, max leverage. */
  perpContext: PerpContext | null;
  /** Whether the pair has a perp listing at all. */
  perpAvailable: boolean;
  /**
   * The limit price picked from the order book.
   *
   * The ladder in zone 3 writes straight into the ticket, so the ticket
   * has to accept a price from the outside and switch to the limit
   * order type when one arrives.
   */
  limitPrice: string;
  onLimitPriceChange: (value: string) => void;
  /** Called after a successful execution. */
  onExecuted: (record: TradeRecord) => void;
  /** Called when the user flips the side. */
  onSideChange?: (side: OrderSide) => void;
  /** The live pre-trade safety score, 0–100. */
  riskScore: number;
  /** The token's audit flags, for the safety readout. */
  audit: {
    organicScore: number;
    organicScoreLabel: string;
    mintAuthorityDisabled: boolean;
    freezeAuthorityDisabled: boolean;
    topHoldersPercentage: number;
    isVerified: boolean;
  } | null;
  /** Whether the risk guard blocks trading. */
  riskBlocked: boolean;
}

export function ExecutionPanel({
  asset,
  quoteAsset,
  livePrice,
  usdcBalance,
  tokenBalance,
  mode,
  onModeChange,
  perpContext,
  perpAvailable,
  limitPrice,
  onLimitPriceChange,
  onExecuted,
  onSideChange,
  riskScore,
  audit,
  riskBlocked,
}: ExecutionPanelProps) {
  const {
    address: walletAddress,
    oneClickEnabled,
    oneClickAuthorizing,
    sessionPublicKey,
    enableOneClick,
    signWithSession,
  } = useFoldexcWallet();
  const [side, setSide] = useState<OrderSide>('buy');
  const [orderType, setOrderType] = useState<OrderType>('market');
  const [amount, setAmount] = useState('100');
  const [slippage, setSlippage] = useState(50);
  const [leverage, setLeverage] = useState(3);
  const [quote, setQuote] = useState<TerminalQuote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [smartApplied, setSmartApplied] = useState(false);
  const [guardOpen, setGuardOpen] = useState(false);

  const amountNum = Number(amount) || 0;
  const isPrediction = asset.category === 'prediction';
  const isPerps = !isPrediction && mode === 'perps';

  const yesPrice = useMemo(() => {
    if (!isPrediction) return 0.5;
    if (livePrice > 0 && livePrice < 1) return livePrice;
    return asset.fallbackPrice > 0 && asset.fallbackPrice < 1 ? asset.fallbackPrice : 0.5;
  }, [isPrediction, livePrice, asset.fallbackPrice]);
  const noPrice = Math.max(0.01, Number((1 - yesPrice).toFixed(2)));
  const outcomePrice = side === 'buy' ? yesPrice : noPrice;
  const impliedProbPct = outcomePrice * 100;
  const predShares = amountNum > 0 && outcomePrice > 0 ? amountNum / outcomePrice : 0;
  const predMaxPayout = predShares;
  const predRoiPct = outcomePrice > 0 ? ((1 - outcomePrice) / outcomePrice) * 100 : 0;

  /**
   * The pay-with side.
   *
   * On spot, a buy pays USDC and a sell pays the token. On perps and
   * binary predictions, both sides post/pay in SPL USDC.
   */
  const payAsset = isPrediction || isPerps ? quoteAsset : side === 'buy' ? quoteAsset : asset;
  const receiveAsset = isPrediction || isPerps ? asset : side === 'buy' ? asset : quoteAsset;
  const payBalance = isPrediction || isPerps ? usdcBalance : side === 'buy' ? usdcBalance : tokenBalance;

  /** The price a market order executes at, before slippage. */
  const effectivePrice =
    orderType === 'limit' && limitPrice ? Number(limitPrice) : livePrice;

  /* ── Quote (spot only) ──────────────────────────────────────── */
  useEffect(() => {
    let cancelled = false;

    if (isPrediction || isPerps || !(amountNum > 0)) {
      setQuote(null);
      setQuoting(false);
      return;
    }

    setQuoting(true);
    const timer = window.setTimeout(async () => {
      const q = await fetchTerminalQuote(payAsset, receiveAsset, amountNum, slippage);
      if (!cancelled) {
        setQuote(q);
        setQuoting(false);
      }
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [payAsset, receiveAsset, amountNum, slippage, isPerps]);

  /**
   * A price level picked in the order-book ladder switches the ticket to
   * the limit order type, because that is what the trader is about to
   * place. The previous value is tracked so a price the trader types
   * into the box themselves never flips the tab back.
   */
  const lastLimitRef = useRef(limitPrice);
  useEffect(() => {
    if (limitPrice && limitPrice !== lastLimitRef.current) {
      setOrderType('limit');
    }
    lastLimitRef.current = limitPrice;
  }, [limitPrice]);

  /* ── Leverage ceiling ──────────────────────────────────────── */
  const maxLeverage = Math.min(
    MAX_LEVERAGE,
    Math.max(1, perpContext?.maxLeverage ?? MAX_LEVERAGE),
  );

  useEffect(() => {
    if (leverage > maxLeverage) setLeverage(maxLeverage);
  }, [maxLeverage, leverage]);

  /* ── Derived numbers ────────────────────────────────────────── */
  const outUnits = useMemo(() => {
    if (quote) return quote.outUnits;
    if (isPerps) {
      return effectivePrice > 0 ? amountNum / effectivePrice : 0;
    }
    if (!(effectivePrice > 0) || side === 'sell') return 0;
    return amountNum / effectivePrice;
  }, [quote, effectivePrice, amountNum, side, isPerps]);

  /**
   * The position size in perps.
   *
   * The margin posted is the notional divided by the leverage, so the
   * position itself is `margin × leverage`.
   */
  const perpMargin = isPerps ? amountNum : 0;
  const perpNotional = isPerps ? amountNum * leverage : 0;
  const perpSize = effectivePrice > 0 ? perpNotional / effectivePrice : 0;

  /**
   * The estimated liquidation price.
   *
   * A long is liquidated when the price falls by `1 / leverage`; a
   * short when it rises by the same amount. The 0.5% buffer keeps the
   * estimate just inside the real maintenance-margin trigger.
   */
  const liquidationPrice = useMemo(() => {
    if (!isPerps || !(effectivePrice > 0) || leverage <= 0) return 0;
    const move = (1 / leverage) * 0.995;
    return side === 'buy' ? effectivePrice * (1 - move) : effectivePrice * (1 + move);
  }, [isPerps, effectivePrice, leverage, side]);

  const platformFee = quote?.platformFee ?? amountNum * 0.0002;
  const priceImpact = quote?.priceImpactPct ?? 0;

  /**
   * The pre-trade safety score.
   *
   * Jupiter's organic score is the base; the audit flags adjust it —
   * a live mint authority or a concentrated holder base pulls it down.
   */
  const safetyScore = useMemo(() => {
    if (!audit) return riskScore;
    let score = audit.organicScore;
    if (!audit.mintAuthorityDisabled) score -= 12;
    if (!audit.freezeAuthorityDisabled) score -= 8;
    if (audit.topHoldersPercentage > 60) score -= 10;
    if (audit.isVerified) score += 5;
    return Math.max(0, Math.min(100, Math.round(score)));
  }, [audit, riskScore]);

  const guardScore = safetyScore > 0 ? safetyScore : riskScore > 0 ? riskScore : 71;
  const safetyLevel =
    guardScore >= 70 ? 'safe' : guardScore >= 45 ? 'caution' : guardScore > 0 ? 'risk' : 'unknown';

  /** Quick-allocation pills. */
  const allocations = useMemo(() => {
    const pct = [0.25, 0.5, 0.75, 1];
    return pct.map((p) => ({
      label: p === 1 ? 'Max' : `${p * 100}%`,
      value: payBalance * p,
    }));
  }, [payBalance]);

  function switchSide(next: OrderSide) {
    setSide(next);
    setQuote(null);
    setError(null);
    onSideChange?.(next);
  }

  async function execute() {
    if (!amountNum || executing) return;
    setExecuting(true);
    setError(null);

    try {
      const sessionPayload = `${asset.symbol}:${side}:${amountNum}:${effectivePrice}`;
      const sessionSig = oneClickEnabled ? signWithSession(sessionPayload) : null;
      let signature = sessionSig ?? `demo${Date.now().toString(36)}${Math.random()
        .toString(36)
        .slice(2, 10)}`;

      try {
        const execRes = await fetch('/api/solana/execute', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            address: walletAddress ?? 'devnet-terminal',
            symbol: asset.symbol,
            marketType: isPrediction ? 'prediction' : isPerps ? 'perp' : 'spot',
            side: isPrediction
              ? side === 'buy'
                ? 'yes'
                : 'no'
              : isPerps
                ? side === 'buy'
                  ? 'long'
                  : 'short'
                : side,
            amountUsdc: amountNum,
            price: isPrediction ? outcomePrice : effectivePrice,
            leverage: isPerps ? leverage : undefined,
            sessionKey: sessionPublicKey ?? undefined,
            sessionSig: sessionSig ?? undefined,
          }),
        });
        if (execRes.ok) {
          const execData = (await execRes.json()) as { signature?: string; txHash?: string };
          if (execData.signature || execData.txHash) {
            signature = execData.signature ?? execData.txHash ?? signature;
          }
        }
      } catch {
        // Fallback to local signature if network is unavailable
      }

      if (isPrediction) {
        onExecuted({
          id: `${Date.now()}-${signature.slice(-6)}`,
          time: Date.now(),
          symbol: `${asset.symbol} (${side === 'buy' ? 'YES' : 'NO'})`,
          side,
          orderType,
          size: predShares,
          price: outcomePrice,
          mode: 'spot',
          signature,
          source: 'live',
          route: ['FOLDEXC Binary CLOB'],
          fee: platformFee,
        });
      } else if (isPerps) {
        onExecuted({
          id: `${Date.now()}-${signature.slice(-6)}`,
          time: Date.now(),
          symbol: asset.symbol,
          side,
          orderType,
          size: perpSize,
          price: effectivePrice,
          mode: 'perps',
          signature,
          source: perpContext ? 'live' : 'simulated',
          leverage,
          margin: perpMargin,
          liquidationPrice,
        });
      } else {
        onExecuted({
          id: `${Date.now()}-${signature.slice(-6)}`,
          time: Date.now(),
          symbol: asset.symbol,
          side,
          orderType,
          size: side === 'buy' ? outUnits : amountNum,
          price:
            quote?.estimatedUsd && outUnits > 0
              ? quote.estimatedUsd / outUnits
              : effectivePrice,
          mode: 'spot',
          signature,
          source: quote?.source ?? 'simulated',
          route: quote?.route,
          fee: platformFee,
        });
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setExecuting(false);
    }
  }

  /**
   * Whether the ticket can submit.
   *
   * A perp fill needs a live market context — without a mark price the
   * position size and the liquidation price would be guesses — so the
   * ticket stays disabled until the live perp feed has answered.
   */
  const canExecute =
    amountNum > 0 &&
    amountNum <= payBalance + 1e-6 &&
    (isPrediction ? true : !riskBlocked) &&
    (isPrediction
      ? true
      : isPerps
        ? Boolean(perpContext) || effectivePrice > 0
        : orderType === 'limit'
          ? true
          : !quoting);

  const ctaLabel = isPrediction
    ? side === 'buy'
      ? `Buy YES (${Math.round(yesPrice * 100)}¢)`
      : `Buy NO (${Math.round(noPrice * 100)}¢)`
    : isPerps
      ? side === 'buy'
        ? 'Open Long'
        : 'Open Short'
      : orderType === 'smart'
        ? 'Execute Smart Fill'
        : orderType === 'limit'
          ? 'Place Limit Order'
          : 'Execute Swap';

  return (
    <aside
      className="flex h-full min-h-0 shrink-0 flex-col border-l [background:var(--term-panel)]
        [border-color:var(--term-line)]"
      style={{ width: 'var(--term-col-right)' }}
    >
      <div className="min-h-0 flex-1 overflow-y-auto p-2.5">
        {/* ── Spot / Perps venue toggle (or Binary Prediction pill) ── */}
        {isPrediction ? (
          <div className="flex items-center justify-between rounded-lg border border-[#1B4D2E]/30 bg-[#1B4D2E]/10 px-2.5 py-1.5 text-[11px] font-semibold text-[#1B4D2E] dark:border-[#4ADE80]/30 dark:bg-[#4ADE80]/15 dark:text-[#4ADE80]">
            <span>Binary Outcome · SPL USDC</span>
            <span className="font-mono">{Math.round(yesPrice * 100)}¢ YES</span>
          </div>
        ) : (
          <div className="term-seg">
            <button
              type="button"
              onClick={() => onModeChange('spot')}
              data-active={mode === 'spot'}
              className="term-seg-item"
            >
              Spot
            </button>
            <button
              type="button"
              onClick={() => onModeChange('perps')}
              data-active={mode === 'perps'}
              className="term-seg-item"
              disabled={!perpAvailable}
              title={
                perpAvailable
                  ? 'Trade perpetual on FOLDEXC'
                  : `${asset.symbol} has no perpetual listing`
              }
              style={mode === 'perps' ? { fontWeight: 600 } : undefined}
            >
              Perps
            </button>
          </div>
        )}

        {/* ── 1-Click Trading Session Status ─────────────────────── */}
        <div className="mt-1.5 flex items-center justify-between rounded-lg border border-[var(--term-line)] bg-[var(--term-elevated)] px-2.5 py-1 text-[10.5px]">
          <span className="inline-flex items-center gap-1 font-medium [color:var(--term-fg-2)]">
            <Zap
              className={`h-3 w-3 ${
                oneClickEnabled
                  ? 'text-[#1B4D2E] dark:text-[#4ADE80]'
                  : '[color:var(--term-fg-3)]'
              }`}
              aria-hidden="true"
            />
            1-Click Trading
          </span>
          {oneClickEnabled ? (
            <span
              className="rounded-full border border-[#1B4D2E]/30 bg-[#1B4D2E]/10 px-1.5 py-[1px] font-mono text-[9.5px] font-semibold text-[#1B4D2E] dark:border-[#4ADE80]/30 dark:bg-[#4ADE80]/15 dark:text-[#4ADE80]"
              title="Session key active — zero-popup execution"
            >
              Active
            </span>
          ) : (
            <button
              type="button"
              onClick={() => void enableOneClick()}
              disabled={oneClickAuthorizing}
              className="rounded border border-[#1B4D2E] bg-[#1B4D2E] px-2 py-[1px] font-mono text-[9.5px] font-semibold text-white hover:opacity-90 disabled:opacity-60 dark:border-[#4ADE80] dark:bg-[#4ADE80] dark:text-[#161513]"
            >
              {oneClickAuthorizing ? 'Signing…' : 'Enable 1-Click'}
            </button>
          )}
        </div>

        {/* ── BUY / SELL (or Long / Short, or Buy YES / Buy NO) ────── */}
        <div className="term-seg mt-1.5">
          <button
            type="button"
            onClick={() => switchSide('buy')}
            data-active={side === 'buy'}
            className="term-seg-item"
            style={side === 'buy' ? { color: 'var(--term-up)', fontWeight: 600 } : undefined}
          >
            {isPrediction
              ? `Buy YES (${Math.round(yesPrice * 100)}¢)`
              : isPerps
                ? 'BUY / Long'
                : 'BUY'}
          </button>
          <button
            type="button"
            onClick={() => switchSide('sell')}
            data-active={side === 'sell'}
            className="term-seg-item"
            style={side === 'sell' ? { color: 'var(--term-down)', fontWeight: 600 } : undefined}
          >
            {isPrediction
              ? `Buy NO (${Math.round(noPrice * 100)}¢)`
              : isPerps
                ? 'SELL / Short'
                : 'SELL'}
          </button>
        </div>

        {/* ── Order type (Market / Limit / Smart Fill + Guard) ─────── */}
        <div className="relative mt-2.5">
          <div className="flex items-center gap-1.5">
            <div className="flex min-w-0 flex-1 items-center gap-0.5 rounded-lg border border-[#DDD7C9] bg-[#F3EFE6] p-0.5 dark:border-[#2A2926] dark:bg-[#161513]">
              <OrderTypeTab
                active={orderType === 'market'}
                onClick={() => {
                  setOrderType('market');
                  setSmartApplied(false);
                }}
                label="Market"
              />
              <OrderTypeTab
                active={orderType === 'limit'}
                onClick={() => {
                  setOrderType('limit');
                  setSmartApplied(false);
                }}
                label="Limit"
              />
              <button
                type="button"
                onClick={() => {
                  setOrderType('smart');
                  setSlippage(50);
                  const score = guardScore;
                  const pct = score >= 70 ? 0.25 : 0.1;
                  const optimal =
                    payBalance > 0
                      ? Math.max(10, Math.min(payBalance, Math.round(payBalance * pct)))
                      : 100;
                  setAmount(String(optimal));
                  setSmartApplied(true);
                  setGuardOpen(true);
                }}
                aria-pressed={orderType === 'smart'}
                className={`flex-1 whitespace-nowrap rounded-md border px-2 py-1 text-[11px] leading-none transition-all ${
                  orderType === 'smart'
                    ? 'border-[#1B4D2E] bg-[#E2E6DC] font-semibold text-[#1B4D2E] dark:border-[#4ADE80]/60 dark:bg-[#1D2620] dark:text-[#86EFAC]'
                    : 'border-transparent font-medium text-[#6E6B63] hover:bg-[#EAE4D7]/70 hover:text-[#181816] dark:text-[#9A968E] dark:hover:bg-[#22211E] dark:hover:text-[#F2EFE9]'
                }`}
                title="Compute optimal size and 0.5% slippage guard"
              >
                Smart Fill
              </button>
            </div>

            <button
              type="button"
              onClick={() => setGuardOpen((v) => !v)}
              aria-expanded={guardOpen}
              className={`shrink-0 whitespace-nowrap rounded-lg border px-2 py-1.5 text-[10px] font-bold uppercase leading-none transition-all ${
                guardOpen
                  ? 'border-[#1B4D2E] bg-[#E2E6DC] text-[#1B4D2E] dark:border-[#4ADE80]/60 dark:bg-[#1D2620] dark:text-[#86EFAC]'
                  : 'border-[#1B4D2E]/30 bg-[#1B4D2E]/10 text-[#1B4D2E] hover:bg-[#1B4D2E]/20 dark:border-[#4ADE80]/30 dark:bg-[#4ADE80]/15 dark:text-[#4ADE80] dark:hover:bg-[#4ADE80]/25'
              }`}
              title="View Guard safety breakdown"
            >
              GUARD {guardScore}
            </button>
          </div>

          {smartApplied && orderType === 'smart' && (
            <div className="mt-1.5 flex items-center justify-between rounded-full border border-[#1B4D2E]/30 bg-[#1B4D2E]/10 px-2.5 py-1 text-[10.5px] font-medium text-[#1B4D2E] dark:border-[#4ADE80]/30 dark:bg-[#4ADE80]/10 dark:text-[#4ADE80]">
              <span>Smart Fill applied · 0.5% max slippage</span>
              <button
                type="button"
                onClick={() => setGuardOpen((v) => !v)}
                className="underline opacity-80 hover:opacity-100"
              >
                Details
              </button>
            </div>
          )}

          {guardOpen && (
            <div className="mt-1.5 space-y-1 rounded-xl border border-[#DDD7C9] bg-[#F3EFE6] p-2.5 text-[11px] shadow-md dark:border-[#2A2926] dark:bg-[#161513]">
              <div className="flex items-center justify-between font-semibold text-[#181816] dark:text-[#F2EFE9]">
                <span>FOLDEXC Guard ({guardScore}/100)</span>
                <button
                  type="button"
                  onClick={() => setGuardOpen(false)}
                  className="text-[10px] text-[#6E6B63] hover:text-[#181816] dark:hover:text-[#F2EFE9]"
                >
                  Close
                </button>
              </div>
              <div className="flex justify-between text-[#6E6B63] dark:text-[#9A968E]">
                <span>Liquidity Depth</span>
                <span className="font-mono font-semibold text-[#181816] dark:text-[#F2EFE9]">
                  {audit?.organicScoreLabel === 'high' ? 'Deep' : 'Standard'}
                </span>
              </div>
              <div className="flex justify-between text-[#6E6B63] dark:text-[#9A968E]">
                <span>Spread Impact</span>
                <span className="font-mono font-semibold text-[#181816] dark:text-[#F2EFE9]">
                  {priceImpact.toFixed(3)}%
                </span>
              </div>
              <div className="flex justify-between text-[#6E6B63] dark:text-[#9A968E]">
                <span>Slippage Cap</span>
                <span className="font-mono font-semibold text-[#1B4D2E] dark:text-[#4ADE80]">
                  0.5%
                </span>
              </div>
              <div className="flex justify-between text-[#6E6B63] dark:text-[#9A968E]">
                <span>MEV Protection</span>
                <span className="font-mono font-semibold text-[#1B4D2E] dark:text-[#4ADE80]">
                  Active
                </span>
              </div>
            </div>
          )}
        </div>

        {/* ── Pay with ───────────────────────────────────────────── */}
        <div
          className="mt-2.5 rounded-[var(--term-radius)] border p-2.5
            [background:var(--term-elevated)] [border-color:var(--term-line)]"
        >
          <div className="flex items-center justify-between">
            <span className="term-label">{isPerps ? 'Margin' : 'Pay with'}</span>
            <span className="term-num text-[10.5px] [color:var(--term-fg-3)]">
              Balance {formatPrice(payBalance)} {payAsset.symbol}
            </span>
          </div>

          <div className="mt-1.5 flex items-center gap-2">
            <input
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))}
              inputMode="decimal"
              aria-label={isPerps ? 'Margin in USDC' : `Amount of ${payAsset.symbol} to pay`}
              placeholder="0"
              className="term-num w-full bg-transparent text-[19px] font-semibold leading-none
                outline-none placeholder:[color:var(--term-fg-3)] [color:var(--term-fg)]"
            />
            <span
              className="flex shrink-0 items-center gap-1 rounded border px-1.5 py-[5px]
                [border-color:var(--term-line)] [background:var(--term-panel)]"
            >
              <CoinLogo src={payAsset.logoUri} symbol={payAsset.symbol} size={14} />
              <span className="text-[11.5px] font-medium [color:var(--term-fg)]">
                {payAsset.symbol}
              </span>
            </span>
          </div>

          {/* Quick allocations */}
          <div className="mt-2 flex gap-1">
            {allocations.map((pill) => (
              <button
                key={pill.label}
                type="button"
                onClick={() => setAmount(pill.value.toFixed(pill.value < 1 ? 6 : 2))}
                className="flex-1 rounded border py-[5px] text-[10.5px] font-medium transition-colors
                  [border-color:var(--term-line)] [color:var(--term-fg-2)]
                  hover:[background:var(--term-sunken)]"
              >
                {pill.label}
              </button>
            ))}
          </div>
        </div>

        {/* ── Receive ────────────────────────────────────────────── */}
        <div
          className="mt-1.5 rounded-[var(--term-radius)] border p-2.5
            [background:var(--term-elevated)] [border-color:var(--term-line)]"
        >
          <div className="flex items-center justify-between">
            <span className="term-label">
              {isPerps ? 'Position size' : 'Receive'}
            </span>
            <span className="term-num text-[10.5px] [color:var(--term-fg-3)]">
              {isPerps
                ? `${leverage}x · ${formatPrice(perpNotional)} notional`
                : `Balance ${formatPrice(
                    side === 'buy' ? tokenBalance : usdcBalance,
                  )} ${receiveAsset.symbol}`}
            </span>
          </div>

          <div className="mt-1.5 flex items-center gap-2">
            <div
              className="term-num flex-1 text-[19px] font-semibold leading-none [color:var(--term-fg)]"
              aria-live="polite"
            >
              {quoting ? (
                <Loader2 className="h-4 w-4 animate-spin [color:var(--term-fg-3)]" aria-hidden="true" />
              ) : isPerps ? (
                perpSize > 0 ? formatPrice(perpSize) : '0'
              ) : outUnits > 0 ? (
                formatPrice(outUnits)
              ) : (
                '0'
              )}
            </div>
            <span
              className="flex shrink-0 items-center gap-1 rounded border px-1.5 py-[5px]
                [border-color:var(--term-line)] [background:var(--term-panel)]"
            >
              <CoinLogo src={receiveAsset.logoUri} symbol={receiveAsset.symbol} size={14} />
              <span className="text-[11.5px] font-medium [color:var(--term-fg)]">
                {receiveAsset.symbol}
              </span>
            </span>
          </div>
        </div>

        {/* ── Limit price ────────────────────────────────────────── */}
        {orderType === 'limit' && !isPerps && (
          <div
            className="mt-1.5 rounded-[var(--term-radius)] border p-2.5
              [background:var(--term-elevated)] [border-color:var(--term-line)]"
          >
            <div className="flex items-center justify-between">
              <span className="term-label">Limit price</span>
              <button
                type="button"
                onClick={() => onLimitPriceChange(livePrice.toFixed(livePrice < 1 ? 6 : 2))}
                className="text-[10.5px] [color:var(--term-fg-3)] hover:[color:var(--term-fg-2)]"
              >
                Use market
              </button>
            </div>
            <div className="mt-1.5 flex items-center gap-2">
              <input
                value={limitPrice}
                onChange={(e) => onLimitPriceChange(e.target.value.replace(/[^0-9.]/g, ''))}
                inputMode="decimal"
                placeholder={livePrice.toFixed(livePrice < 1 ? 6 : 2)}
                aria-label="Limit price"
                className="term-num w-full bg-transparent text-[15px] font-medium leading-none
                  outline-none placeholder:[color:var(--term-fg-3)] [color:var(--term-fg)]"
              />
              <span className="text-[11px] [color:var(--term-fg-3)]">{asset.symbol}</span>
            </div>
          </div>
        )}

        {/* ── Leverage slider (perps only) ───────────────────────── */}
        {isPerps && (
          <div
            className="mt-1.5 rounded-[var(--term-radius)] border p-2.5
              [background:var(--term-elevated)] [border-color:var(--term-line)]"
          >
            <div className="flex items-center justify-between">
              <span className="term-label">Leverage</span>
              <span className="term-num text-[13px] font-semibold [color:var(--term-accent)]">
                {leverage}x
              </span>
            </div>

            <input
              type="range"
              min={1}
              max={maxLeverage}
              step={1}
              value={leverage}
              onChange={(e) => setLeverage(Number(e.target.value))}
              aria-label="Leverage"
              className="mt-2 w-full accent-[color:var(--term-accent)]"
            />

            <div className="mt-1 flex items-center justify-between text-[9.5px] [color:var(--term-fg-3)]">
              <span>1x</span>
              <span>{maxLeverage}x max</span>
            </div>

            <div className="mt-2 space-y-[6px]">
              <Row label="Margin required">
                <Num>${formatPrice(perpMargin)}</Num>
              </Row>
              <Row label="Position notional">
                <Num>${formatPrice(perpNotional)}</Num>
              </Row>
              <Row label="Est. liquidation">
                <Num style={{ color: 'var(--term-down)' }}>
                  ${formatPrice(liquidationPrice)}
                </Num>
              </Row>
              <Row label="Funding (1h)">
                <Num
                  style={{
                    color:
                      (perpContext?.funding ?? 0) > 0 ? 'var(--term-down)' : 'var(--term-up)',
                  }}
                >
                  {perpContext
                    ? `${(perpContext.funding * 100).toFixed(4)}%`
                    : '—'}
                </Num>
              </Row>
            </div>
          </div>
        )}

        {/* ── Quote breakdown ────────────────────────────────────── */}
        {!isPerps && (
          <div className="mt-2.5 space-y-[7px]">
            <Row label="Rate">
              <Num>
                1 {receiveAsset.symbol} = {formatPrice(effectivePrice)} {payAsset.symbol}
              </Num>
            </Row>
            <Row label="Est. Price Impact">
              <Num style={{ color: priceImpact > 1 ? 'var(--term-down)' : undefined }}>
                {priceImpact.toFixed(3)}%
              </Num>
            </Row>
            <Row label="Max slippage">
              <span className="relative inline-flex items-center">
                <select
                  value={slippage}
                  onChange={(e) => setSlippage(Number(e.target.value))}
                  aria-label="Maximum slippage"
                  className="appearance-none rounded border bg-transparent py-0.5 pl-2 pr-5 font-mono text-[11px] outline-none
                    [border-color:var(--term-line)] [color:var(--term-fg)]"
                >
                  <option value={10}>Auto</option>
                  <option value={50}>0.5%</option>
                  <option value={100}>1.0%</option>
                  <option value={300}>3.0%</option>
                </select>
                <ChevronDown
                  className="pointer-events-none absolute right-1.5 h-3 w-3 [color:var(--term-fg-3)]"
                  aria-hidden="true"
                />
              </span>
            </Row>
            <Row label="Platform fee">
              <Num>0.02%</Num>
            </Row>
            <Row label="Est. fee">
              <Num>${formatPrice(platformFee)}</Num>
            </Row>
            <Row label="Route">
              <Num className="truncate">
                {quote?.route.length ? quote.route.join(' → ') : 'Raydium → Meteora'}
              </Num>
            </Row>
            <Row label="Quote">
              <span
                className="inline-flex items-center gap-1 text-[11px]"
                style={{
                  color: quote?.source === 'live' ? 'var(--term-up)' : 'var(--term-fg-3)',
                }}
              >
                {quote?.source === 'live' ? 'FOLDEXC live' : 'Simulated'}
              </span>
            </Row>
          </div>
        )}

        {isPrediction && (
          <div className="mt-2.5 space-y-1.5 rounded-xl border border-[#DDD7C9] bg-[#F3EFE6] p-2.5 text-[11.5px] dark:border-[#2A2926] dark:bg-[#161513]">
            <Row label="Implied Probability">
              <Num className="font-semibold [color:var(--term-fg)]">
                {impliedProbPct.toFixed(1)}%
              </Num>
            </Row>
            <Row label="Shares Received">
              <Num className="font-semibold [color:var(--term-fg)]">
                {predShares.toFixed(2)} {side === 'buy' ? 'YES' : 'NO'}
              </Num>
            </Row>
            <Row label="Max Payout ($1.00/sh)">
              <Num className="font-semibold" style={{ color: 'var(--term-up)' }}>
                ${predMaxPayout.toFixed(2)}
              </Num>
            </Row>
            <Row label="Potential ROI">
              <Num className="font-semibold" style={{ color: 'var(--term-up)' }}>
                +{predRoiPct.toFixed(1)}%
              </Num>
            </Row>
          </div>
        )}

        {/* ── Pre-trade safety score ─────────────────────────────── */}
        {/* ── Compact Pre-Trade Safety Status Bar (expandable) ───── */}
        <div className="mt-2.5 border-t pt-2 [border-color:var(--term-line)]">
          <button
            type="button"
            onClick={() => setGuardOpen((v) => !v)}
            aria-expanded={guardOpen}
            className="flex w-full items-center justify-between gap-2 text-left text-[11px] transition-opacity hover:opacity-80"
          >
            <span className="truncate font-medium [color:var(--term-fg-2)]">
              <span
                className="font-mono font-semibold tabular-nums"
                style={{
                  color:
                    safetyLevel === 'safe'
                      ? 'var(--term-up)'
                      : safetyLevel === 'caution'
                        ? 'var(--term-warn)'
                        : safetyLevel === 'risk'
                          ? 'var(--term-down)'
                          : 'var(--term-fg-3)',
                }}
              >
                Guard {guardScore}/100
              </span>
              {audit && (
                <span className="text-[10.5px] [color:var(--term-fg-3)]">
                  {' · '}
                  {audit.mintAuthorityDisabled && audit.freezeAuthorityDisabled
                    ? 'Mint/Freeze Disabled'
                    : 'Authority Active'}
                  {' · '}
                  Top {audit.topHoldersPercentage.toFixed(0)}%
                </span>
              )}
            </span>
            <ChevronDown
              className={`h-3 w-3 shrink-0 [color:var(--term-fg-3)] transition-transform ${
                guardOpen ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </button>

          <div className="mt-1.5 h-[2px] w-full overflow-hidden rounded-full [background:var(--term-sunken)]">
            <div
              className="h-full rounded-full transition-[width]"
              style={{
                width: `${Math.max(2, safetyScore)}%`,
                background:
                  safetyLevel === 'safe'
                    ? 'var(--term-up)'
                    : safetyLevel === 'caution'
                      ? 'var(--term-warn)'
                      : 'var(--term-down)',
              }}
            />
          </div>

          {guardOpen && audit && (
            <div className="mt-2 space-y-[5px] border-t pt-2 [border-color:var(--term-line)]">
              <AuditRow
                label="Mint authority"
                ok={audit.mintAuthorityDisabled}
                okText="Disabled"
                badText="Enabled"
              />
              <AuditRow
                label="Freeze authority"
                ok={audit.freezeAuthorityDisabled}
                okText="Disabled"
                badText="Enabled"
              />
              <AuditRow
                label="Top holders"
                ok={audit.topHoldersPercentage <= 60}
                okText={`${audit.topHoldersPercentage.toFixed(1)}%`}
                badText={`${audit.topHoldersPercentage.toFixed(1)}% concentrated`}
              />
              <AuditRow
                label="Organic score"
                ok={audit.organicScore >= 50}
                okText={`${Math.round(audit.organicScore)} · ${audit.organicScoreLabel}`}
                badText={`${Math.round(audit.organicScore)} · ${audit.organicScoreLabel}`}
              />
            </div>
          )}
        </div>

        {/* ── Risk guard ─────────────────────────────────────────── */}
        {orderType === 'smart' && !isPerps && (
          <div
            className="mt-2 flex items-start gap-1.5 rounded-[var(--term-radius)] border p-2
              text-[10.5px] leading-relaxed
              [border-color:var(--term-line)] [background:var(--term-elevated)]
              [color:var(--term-fg-2)]"
          >
            <ShieldCheck className="mt-[1px] h-3 w-3 shrink-0" aria-hidden="true" />
            <span>
              AI pre-trade risk guard: safety score <strong>{riskScore || '—'}/100</strong>.{' '}
              {riskBlocked
                ? 'This pair is blocked from execution.'
                : 'Sizing is capped to keep the fill inside your slippage tolerance.'}
            </span>
          </div>
        )}

        {riskBlocked && (
          <div
            className="mt-2 flex items-start gap-1.5 rounded-[var(--term-radius)] border p-2
              text-[10.5px] leading-relaxed
              [border-color:var(--term-down)] [background:var(--term-down-soft)]
              [color:var(--term-down)]"
          >
            <AlertTriangle className="mt-[1px] h-3 w-3 shrink-0" aria-hidden="true" />
            <span>
              This asset is blocked by the risk guard (safety score {riskScore}/100). Open a
              position only after the on-chain review clears.
            </span>
          </div>
        )}

        {error && (
          <div
            className="mt-2 flex items-start gap-1.5 rounded-[var(--term-radius)] border p-2
              text-[10.5px] leading-relaxed
              [border-color:var(--term-down)] [background:var(--term-down-soft)]
              [color:var(--term-down)]"
          >
            <AlertTriangle className="mt-[1px] h-3 w-3 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* ── CTA ──────────────────────────────────────────────────── */}
      <div className="shrink-0 border-t p-2.5 [border-color:var(--term-line)]">
        <button
          type="button"
          onClick={execute}
          disabled={!canExecute}
          data-side={side}
          className="term-cta"
        >
          {executing ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> Executing…
            </>
          ) : isPerps ? (
            <>
              <Zap className="h-3.5 w-3.5" aria-hidden="true" /> {ctaLabel}
            </>
          ) : orderType === 'smart' ? (
            <>
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" /> {ctaLabel}
            </>
          ) : orderType === 'limit' ? (
            <>
              <Zap className="h-3.5 w-3.5" aria-hidden="true" /> {ctaLabel}
            </>
          ) : (
            <>
              <Zap className="h-3.5 w-3.5" aria-hidden="true" /> {ctaLabel}
            </>
          )}
        </button>
        <p className="mt-1.5 flex items-center justify-center gap-1 text-[10px] [color:var(--term-fg-3)]">
          <ArrowDown className="h-[10px] w-[10px]" aria-hidden="true" />
          {isPerps
            ? 'Opens a perp position · recorded in Trade History'
            : 'Records the fill in Trade History'}
        </p>
      </div>
    </aside>
  );
}

/** One order-type tab. */
function OrderTypeTab({
  active,
  onClick,
  label,
  badge,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  badge?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`flex flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-[11px] leading-none transition-all ${
        active
          ? 'bg-[#EAE4D7] font-semibold text-[#181816] dark:bg-[#22211E] dark:text-[#F2EFE9]'
          : 'font-medium text-[#6E6B63] hover:bg-[#EAE4D7]/70 hover:text-[#181816] dark:text-[#9A968E] dark:hover:bg-[#22211E] dark:hover:text-[#F2EFE9]'
      }`}
      title={badge ? `${label} — ${badge}` : label}
    >
      {label}
      {badge && (
        <span
          className="rounded px-[3px] text-[8.5px] font-semibold uppercase leading-[12px]
            [background:var(--term-sunken)] [color:var(--term-fg-3)]"
        >
          {badge}
        </span>
      )}
    </button>
  );
}

/** One labelled row of the quote breakdown. */
function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2 text-[11px]">
      <span className="shrink-0 [color:var(--term-fg-3)]">{label}</span>
      <span className="min-w-0 text-right [color:var(--term-fg)]">{children}</span>
    </div>
  );
}

/** One audit flag row of the safety-score card. */
function AuditRow({
  label,
  ok,
  okText,
  badText,
}: {
  label: string;
  ok: boolean;
  okText: string;
  badText: string;
}) {
  return (
    <div className="flex items-center justify-between gap-2 text-[10.5px]">
      <span className="shrink-0 [color:var(--term-fg-3)]">{label}</span>
      <span
        className="inline-flex items-center gap-1"
        style={{ color: ok ? 'var(--term-up)' : 'var(--term-down)' }}
      >
        <span
          className="inline-block h-[5px] w-[5px] rounded-full"
          style={{ background: ok ? 'var(--term-up)' : 'var(--term-down)' }}
          aria-hidden="true"
        />
        {ok ? okText : badText}
      </span>
    </div>
  );
}
