import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowUpRight,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { useMarketData } from '../context/MarketDataProvider';
import { useFoldexcWallet } from '../context/WalletProvider';
import { useBalance } from '../context/BalanceProvider';
import { useWorkspace } from '../context/WorkspaceProvider';
import {
  fearGreedTone,
  formatUsdCompact,
  nativeCrypto,
} from '../services/eqnNews';
import { CoinLogo } from './CoinLogo';
import { WatchlistPanel } from './WatchlistPanel';
import { fetchQuickSwapQuote, type QuickSwapQuote } from '../services/quickSwap';
import { executeSpotSwap } from '../services/workspaceApi';
import { analyzeToken, SCORE_META } from '../services/riskGuard';

/**
 * The right rail — live pulse and quick trade.
 *
 * Two blocks that answer "what is the market doing right now" and
 * "what can I do about it in two clicks":
 *
 *   - Market Pulse      → Fear & Greed gauge, dominance split, mini heatmap
 *   - Quick Swap & Wallet → USDC <-> SOL quote and a wallet safety check
 *
 * It lives on every page, so the numbers are always one glance away
 * without leaving the surface the user is reading.
 */
export function RightRail() {
  return (
    <aside
      /**
       * The rail scrolls on its own.
       *
       * The four cards together are taller than a short viewport, so
       * the rail is a scroll container of its own rather than letting
       * the cards overflow the shell.
       *
       * `shrink-0` on the cards matters: a flex column shrinks its
       * children to fit by default, which squashed every card into a
       * sliver instead of letting the rail scroll. With the cards held
       * at their natural height the rail overflows and scrolls, which
       * is what a compact viewport needs.
       *
       * `overscroll-contain` keeps the scroll chain inside the rail, so
       * reaching the bottom does not start scrolling the page behind it.
       */
      className="hidden min-h-0 shrink-0 flex-col gap-4 overflow-y-auto overscroll-contain
        border-l border-[var(--surface-line)] bg-[var(--surface-canvas)] p-4
        xl:flex xl:w-[var(--rail-width)]"
      aria-label="Live market and quick trading"
    >
      <div className="flex shrink-0 flex-col gap-4">
        <LivePulse />
        <WatchlistPanel />
        <QuickSwap />
        <WalletCheck />
      </div>
    </aside>
  );
}

/* ────────────────────────────────────────────────────────────────────
   Block 1 — Market pulse
   ──────────────────────────────────────────────────────────────────── */

/**
 * Fear and Greed, the dominance split and a mini heatmap.
 *
 * The heatmap is deliberately small: six coins sized by market cap,
 * tinted by their 24h move. It is a glanceable "shape of the market",
 * not a second version of the Markets page. Every tile opens the token
 * detail modal.
 */
function LivePulse() {
  const { snapshot, native, bySymbol } = useMarketData();
  const { openTokenModal } = useWorkspace();

  const fg = snapshot?.fearGreed ?? null;
  const tone = fg ? fearGreedTone(fg.value) : 'amber';

  const mini = useMemo(() => nativeCrypto(native).slice(0, 6), [native]);

  /**
   * The dominance split.
   *
   * BTC and ETH come straight from the upstream snapshot. SOL has to be
   * derived: it is the asset's own market cap over the total market cap.
   * The remainder is everything else — it used to be labelled `SOL`,
   * which made the card claim SOL had ~31% of the market while the
   * watchlist below it priced SOL at a few percent of the total.
   */
  const dominance = useMemo(() => {
    const g = snapshot?.global;
    if (!g) return [];

    const total = g.totalMarketCap;
    const solCap = bySymbol.get('SOL')?.marketCap ?? 0;

    const solPct =
      total > 0 && solCap > 0
        ? Math.min(100, (solCap / total) * 100)
        : 0;

    const others = Math.max(0, 100 - g.btcDominance - g.ethDominance - solPct);

    return [
      { label: 'BTC', pct: g.btcDominance, cls: 'bg-[var(--accent-blue)]' },
      { label: 'ETH', pct: g.ethDominance, cls: 'bg-[var(--accent-emerald)]' },
      { label: 'SOL', pct: solPct, cls: 'bg-[var(--accent-amber)]' },
      { label: 'Others', pct: others, cls: 'bg-[var(--text-quaternary)]' },
    ];
  }, [snapshot, bySymbol]);

  return (
    <section className="card overflow-hidden" aria-label="Market pulse">
      {/* Module header */}
      <div className="flex min-h-12 items-center justify-between gap-3 border-b border-[var(--surface-line)] px-5">
        <h2 className="font-display text-[15px] font-semibold text-[var(--text-primary)]">
          Market Pulse
        </h2>
        <span className="inline-flex items-center gap-1.5 font-mono text-[12px] text-[var(--text-tertiary)]">
          <span className="live-dot" aria-hidden="true" />
          24h
        </span>
      </div>

      <div className="p-5">
        {/* Fear and Greed gauge pill */}
        <div className="flex items-center justify-between gap-3">
          <span className="text-[12.5px] font-medium text-[var(--text-tertiary)]">
            Fear &amp; Greed
          </span>
          {fg && (
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-[3px] font-mono text-[11.5px] font-medium ${
                tone === 'rose'
                  ? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300'
                  : tone === 'amber'
                    ? 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-300'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300'
              }`}
            >
              <span className="font-semibold tabular-nums">{fg.value}</span>
              <span aria-hidden="true">·</span>
              <span>{fg.label}</span>
            </span>
          )}
        </div>

        {/* Gauge bar */}
        <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-sunken)]">
          <div
            className={`h-full rounded-full ${
              tone === 'rose'
                ? 'bg-[var(--down)]'
                : tone === 'amber'
                  ? 'bg-[var(--accent-amber)]'
                  : 'bg-[var(--up)]'
            }`}
            style={{ width: `${fg ? fg.value : 0}%` }}
          />
        </div>

        {/* Dominance split */}
        <div className="mt-5">
          <span className="text-[12.5px] font-medium text-[var(--text-tertiary)]">
            Dominance
          </span>
          <div className="mt-2 flex h-2 w-full overflow-hidden rounded-full bg-[var(--surface-sunken)]">
            {dominance.map((d) => (
              <div
                key={d.label}
                className={d.cls}
                style={{ width: `${d.pct}%` }}
                title={`${d.label} ${d.pct.toFixed(1)}%`}
              />
            ))}
          </div>
          <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
            {dominance.map((d) => (
              <li key={d.label} className="flex items-center gap-1.5 text-[12px]">
                <span className={`h-1.5 w-1.5 rounded-full ${d.cls}`} aria-hidden="true" />
                <span className="font-medium text-[var(--text-secondary)]">{d.label}</span>
                <span className="font-mono tabular-nums text-[var(--text-tertiary)]">
                  {d.pct.toFixed(1)}%
                </span>
              </li>
            ))}
          </ul>
        </div>

        {/* Mini heatmap — 6 clickable tiles */}
        <div className="mt-5">
          <div className="flex items-center justify-between">
            <span className="text-[12.5px] font-medium text-[var(--text-tertiary)]">
              Heatmap
            </span>
            <span className="font-mono text-[12px] text-[var(--text-quaternary)]">
              {mini.length > 0 ? `${mini.length} native` : ''}
            </span>
          </div>

          <div className="mt-2 grid grid-cols-3 gap-1.5">
            {mini.map((c) => {
              const up = c.change24h >= 0;
              const intensity = Math.min(1, Math.abs(c.change24h) / 12);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => openTokenModal(c.symbol)}
                  title={`${c.name} · ${formatUsdCompact(c.marketCap)} · ${c.change24h.toFixed(2)}% · open token details`}
                  className="rounded-lg px-2 py-1.5 text-left transition hover:ring-1 hover:ring-[var(--surface-line-strong)]"
                  style={{
                    backgroundColor: up
                      ? `rgba(16, 185, 129, ${0.08 + intensity * 0.26})`
                      : `rgba(244, 63, 94, ${0.08 + intensity * 0.26})`,
                  }}
                >
                  <span className="flex items-center gap-1">
                    <CoinLogo hash={c.icon} symbol={c.symbol} size={14} />
                    <span className="text-[11px] font-semibold text-[var(--text-primary)]">
                      {c.symbol}
                    </span>
                  </span>
                  <span
                    className={`mt-0.5 block font-mono text-[10px] tabular-nums ${
                      up ? 'text-[var(--up)]' : 'text-[var(--down)]'
                    }`}
                  >
                    {up ? '+' : ''}
                    {c.change24h.toFixed(1)}%
                  </span>
                </button>
              );
            })}
            {mini.length === 0 && (
              <span className="col-span-3 py-4 text-center text-[12px] text-[var(--text-quaternary)]">
                Loading…
              </span>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

/* ────────────────────────────────────────────────────────────────────
   Block 2 — Quick swap
   ──────────────────────────────────────────────────────────────────── */

/**
 * A one-field swap quote: USDC ↔ SOL.
 *
 * The point is speed — the user sees a live rate and the routes behind
 * it without leaving the page they were reading, and one click
 * executes the swap.
 *
 * The rate comes from the gateway's `/api/terminal/quote`, which prices
 * the swap off the *same* live SOL price the watchlist above it
 * renders. The card used to quote a stale constant instead, so 100 USDC
 * came out as 0.43 SOL while the watchlist said $72.09.
 */
function QuickSwap() {
  const { bySymbol } = useMarketData();
  const { address, connectDemo } = useFoldexcWallet();
  const { balance, setBalance } = useBalance();
  const { sendToTrade } = useWorkspace();

  const [amount, setAmount] = useState('100');
  const [direction, setDirection] = useState<'usdc-to-sol' | 'sol-to-usdc'>('usdc-to-sol');
  const [quote, setQuote] = useState<QuickSwapQuote | null>(null);
  const [loading, setLoading] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  /**
   * The live SOL price.
   *
   * It comes from the shared market snapshot — the same number the
   * watchlist renders — so the card's rate and the watchlist's price
   * can never drift apart.
   */
  const solPrice = bySymbol.get('SOL')?.price ?? 0;

  const inSymbol = direction === 'usdc-to-sol' ? 'USDC' : 'SOL';
  const outSymbol = direction === 'usdc-to-sol' ? 'SOL' : 'USDC';

  const run = useCallback(async () => {
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      setQuote(null);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const q = await fetchQuickSwapQuote(value, direction, solPrice);
      if (q) setQuote(q);
    } catch {
      setError('Could not load a quote. Try again.');
    } finally {
      setLoading(false);
    }
  }, [amount, direction, solPrice]);

  // Re-quote whenever the direction flips or the live SOL price moves.
  useEffect(() => {
    void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [direction, solPrice]);

  /**
   * Execute the swap.
   *
   * The gateway quotes it live through Jupiter, moves the wallet's
   * balances and appends the fill to the wallet's trade history — so
   * the fill shows up in the Trade workspace's "Trade History" tab
   * even though it was made from this card.
   */
  async function execute() {
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0 || executing) return;

    if (!address) {
      // The demo wallet is one click away, so the swap is not blocked
      // by an empty wallet — it just needs one.
      connectDemo();
      setError('Connect a wallet to swap.');
      return;
    }

    setExecuting(true);
    setError(null);
    setDone(null);
    try {
      const result = await executeSpotSwap({
        address,
        symbol: 'SOL',
        amount: value,
        side: direction === 'usdc-to-sol' ? 'buy' : 'sell',
      });

      // Push the fresh balance in rather than refetching it.
      setBalance(result.balance);
      setQuote((prev) =>
        prev
          ? {
              ...prev,
              outAmount: result.quote.outAmount,
              rate: result.quote.outAmount / value,
              priceImpactPct: result.quote.priceImpactPct,
              route: result.quote.route,
              source: result.quote.source === 'live' ? 'live' : 'derived',
            }
          : prev,
      );
      setDone(
        `Swapped ${value.toFixed(2)} ${inSymbol} → ${result.quote.outAmount.toFixed(6)} ${outSymbol}`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The swap could not be executed');
    } finally {
      setExecuting(false);
    }
  }

  /** The CTA label follows the direction of the swap. */
  const ctaLabel =
    direction === 'usdc-to-sol' ? 'Swap USDC → SOL' : 'Swap SOL → USDC';

  return (
    <section className="card overflow-hidden" aria-label="Quick swap">
      <div className="flex min-h-12 items-center justify-between gap-3 border-b border-[var(--surface-line)] px-5">
        <h2 className="font-display text-[15px] font-semibold text-[var(--text-primary)]">
          Quick Swap
        </h2>
        <div className="flex items-center gap-1">
          {/* Reverse the direction. */}
          <button
            type="button"
            onClick={() =>
              setDirection((d) => (d === 'usdc-to-sol' ? 'sol-to-usdc' : 'usdc-to-sol'))
            }
            className="rounded-md p-1 text-[var(--text-quaternary)] transition hover:bg-[var(--surface-sunken)] hover:text-[var(--text-primary)]"
            aria-label="Reverse swap direction"
            title="Reverse"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          {/* Jump to the full trade workspace. */}
          <button
            type="button"
            onClick={() => sendToTrade('SOL')}
            className="rounded-md p-1 text-[var(--text-quaternary)] transition hover:bg-[var(--surface-sunken)] hover:text-[var(--text-primary)]"
            aria-label="Open the full trade workspace"
            title="Open the full trade workspace"
          >
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="p-5">
        {/* You Pay */}
        <label className="block">
          <span className="text-[11.5px] font-medium text-[var(--text-quaternary)]">
            You Pay ({inSymbol})
          </span>
          <div className="mt-1.5 flex items-center gap-2 rounded-lg border border-[var(--surface-line)] bg-[var(--surface-raised)] px-3 py-2">
            <input
              type="number"
              inputMode="decimal"
              min="0"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              onBlur={() => void run()}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void run();
              }}
              aria-label={`Amount of ${inSymbol} to pay`}
              className="min-w-0 flex-1 bg-transparent font-mono text-[15px] tabular-nums text-[var(--text-primary)] outline-none"
            />
            <span className="shrink-0 text-[13px] font-semibold text-[var(--text-secondary)]">
              {inSymbol}
            </span>
          </div>
        </label>

        {/* You Receive */}
        <div className="mt-3">
          <span className="text-[11.5px] font-medium text-[var(--text-quaternary)]">
            You Receive ({outSymbol})
          </span>
          <div className="mt-1.5 flex items-center gap-2 rounded-lg border border-[var(--surface-line)] bg-[var(--surface-sunken)] px-3 py-2">
            <span className="min-w-0 flex-1 truncate font-mono text-[15px] tabular-nums text-[var(--text-primary)]">
              {loading ? '...' : quote ? quote.outAmount.toFixed(6) : '—'}
            </span>
            <span className="shrink-0 text-[13px] font-semibold text-[var(--text-secondary)]">
              {outSymbol}
            </span>
          </div>
        </div>

        {/* Live rate */}
        {quote && (
          <div className="mt-2.5 flex items-center justify-between gap-2 font-mono text-[11.5px] text-[var(--text-tertiary)]">
            <span className="shrink-0">
              1 {inSymbol} = {quote.rate.toFixed(6)} {outSymbol}
            </span>
            <span className="shrink-0">Impact {quote.priceImpactPct.toFixed(3)}%</span>
          </div>
        )}

        {/* The live SOL price the rate was priced off. */}
        {quote && (
          <p className="mt-1 truncate text-[11px] text-[var(--text-quaternary)]">
            SOL ${solPrice.toFixed(3)} · {quote.route.join(' · ')}
            {quote.source === 'derived' ? ' · derived' : ''}
          </p>
        )}

        {error && (
          <p className="mt-2 text-[11.5px] text-[var(--down)]" role="alert">
            {error}
          </p>
        )}

        {done && !error && (
          <p className="mt-2 text-[11.5px] text-[var(--up)]" role="status">
            {done}
          </p>
        )}

        {/* The primary action. */}
        <button
          type="button"
          onClick={() => void execute()}
          disabled={executing || loading || !quote}
          className="btn-emerald mt-3.5 w-full !py-2.5 !text-[13.5px]"
        >
          {executing || loading ? (
            <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          {executing ? 'Swapping…' : ctaLabel}
        </button>

        {/* The wallet the swap settles against. */}
        <p className="mt-2 truncate text-[11px] text-[var(--text-quaternary)]">
          {balance
            ? `Balance ${balance.usdc.toFixed(2)} USDC · ${(balance.holdings?.SOL ?? 0).toFixed(4)} SOL`
            : 'No wallet connected'}
        </p>
      </div>
    </section>
  );
}

/* ────────────────────────────────────────────────────────────────────
   Block 3 — Wallet check
   ──────────────────────────────────────────────────────────────────── */

/**
 * Paste a wallet, get a safety verdict.
 *
 * The risk engine runs locally against the on-chain hygiene of the
 * mint, so the inline safety score appears instantly. At the same time
 * the same address is handed to the AI Chat workspace, which runs the
 * real on-chain audit through the metered providers — the inline score
 * is the fast local read, the chat answer is the full audit.
 */
function WalletCheck() {
  const { address, connectDemo } = useFoldexcWallet();
  const { balance } = useBalance();
  const { sendToChat } = useWorkspace();
  const [input, setInput] = useState('');
  const [result, setResult] = useState<{
    score: number;
    level: 'safe' | 'caution' | 'danger';
    advice: string;
    blockers: string[];
  } | null>(null);
  const [busy, setBusy] = useState(false);

  async function check() {
    const mint = input.trim();
    if (!mint) return;
    setBusy(true);
    try {
      const report = await analyzeToken(mint, mint.slice(0, 8));
      setResult({
        score: report.safetyScore,
        level: report.level,
        advice: SCORE_META[report.level].advice,
        blockers: report.blockers,
      });
    } finally {
      setBusy(false);
    }

    /**
     * Run the live audit in AI Chat.
     *
     * The prompt is phrased so the router picks an on-chain risk
     * provider rather than a general search provider — the wallet
     * screening task phrase is the strongest signal the router has.
     */
    sendToChat(
      `Screen the wallet address ${mint} for on-chain risk: entity labels, sanctioned exposure, whale counterparties and token concentration. Report a safety verdict.`,
    );
  }

  return (
    <section className="card overflow-hidden" aria-label="Wallet safety check">
      <div className="flex min-h-12 items-center justify-between gap-3 border-b border-[var(--surface-line)] px-5">
        <h2 className="font-display text-[15px] font-semibold text-[var(--text-primary)]">
          Wallet Risk Check
        </h2>
        <ShieldCheck className="h-4 w-4 text-[var(--text-quaternary)]" aria-hidden="true" />
      </div>

      <div className="p-5">
        <label className="block text-[11.5px] font-medium text-[var(--text-quaternary)]">
          Wallet address or token mint
        </label>
        <div className="mt-1.5 flex items-center gap-1.5">
          <div className="relative min-w-0 flex-1">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-quaternary)]"
              aria-hidden="true"
            />
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void check();
              }}
              placeholder="Wallet address or token mint…"
              aria-label="Wallet address to check"
              className="input !py-1.5 !pl-8 font-mono text-xs"
            />
          </div>
          <button
            type="button"
            onClick={() => void check()}
            disabled={busy || !input.trim()}
            className="btn-primary !px-3 !py-1.5 text-xs"
          >
            {busy ? '...' : 'Scan'}
          </button>
        </div>

        <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--text-quaternary)]">
          Scan shows the inline safety score and runs the live on-chain audit in AI Chat.
        </p>

        {result && (
          <div className="mt-3 rounded-lg border border-[var(--surface-line)] bg-[var(--surface-raised)] p-3">
            <div className="flex items-baseline gap-2">
              <span
                className={`font-mono text-xl font-semibold tabular-nums ${
                  result.level === 'safe'
                    ? 'text-[var(--up)]'
                    : result.level === 'caution'
                      ? 'text-[var(--accent-amber)]'
                      : 'text-[var(--down)]'
                }`}
              >
                {result.score}
              </span>
              <span className="font-mono text-[11px] text-[var(--text-tertiary)]">/ 100</span>
              <span className="ml-auto font-mono text-[11px] text-[var(--text-quaternary)]">
                {result.blockers.length} red flags
              </span>
            </div>
            <p className="mt-1.5 text-[12px] leading-relaxed text-[var(--text-tertiary)]">
              {result.advice}
            </p>
          </div>
        )}

        {/* Connected wallet summary */}
        <div className="mt-4 border-t border-[var(--surface-line)] pt-3">
          <div className="flex items-center gap-1.5 text-[12px] text-[var(--text-quaternary)]">
            <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="truncate font-mono">
              {address ? `${address.slice(0, 6)}...${address.slice(-4)}` : 'No wallet connected'}
            </span>
            <span className="ml-auto font-mono tabular-nums text-[var(--text-secondary)]">
              {balance ? `${balance.usdc.toFixed(2)} USDC` : '-'}
            </span>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            {!address && (
              <button
                onClick={connectDemo}
                className="btn-emerald !px-2 !py-1.5 text-[12px]"
              >
                Connect wallet
              </button>
            )}
            <button
              onClick={() =>
                sendToChat(
                  'Scan whale flows and check the on-chain risk of my wallet using Arkham and Nansen',
                )
              }
              className="btn-ghost !px-2 !py-1.5 text-[12px]"
            >
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              Ask AI
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
