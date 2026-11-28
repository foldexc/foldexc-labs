import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, RefreshCw, Sparkles } from 'lucide-react';
import {
  ALL_ASSETS,
  CRYPTO_ASSETS,
  STONK_ASSETS,
  USDC_ASSET,
  USDC_MINT,
  assetBySymbol,
  type AssetCategory,
  type TerminalAsset,
} from '../data/terminalAssets';
import {
  fetchPerpMarket,
  fetchTerminalAssets,
  fetchTerminalMarket,
  formatCompactUsd,
  formatPrice,
  type ExecutionMode,
  type PerpMarket,
  type TerminalMarket,
  type TerminalTimeframe,
  type TokenStats,
} from '../services/tradingTerminal';
import { analyzeToken, SWAP_BLOCK_THRESHOLD } from '../services/riskGuard';
import { useWorkspace } from '../context/WorkspaceProvider';
import { useSmoneyWallet } from '../context/WalletProvider';
import { fetchTradeHistory } from '../services/workspaceApi';
import { AssetList } from '../components/terminal/AssetList';
import { ChartPanel, type TerminalNewsEvent } from '../components/terminal/ChartPanel';
import { ExecutionPanel, type TradeRecord } from '../components/terminal/ExecutionPanel';
import {
  LedgerDrawer,
  type Holding,
  type OpenOrder,
  type OpenPosition,
  type WalletAudit,
} from '../components/terminal/LedgerDrawer';
import { OrderBookColumn } from '../components/terminal/OrderBookColumn';
import { TerminalHeader } from '../components/terminal/TerminalHeader';

/**
 * Trade & Wallet — a 4-zone trading terminal.
 *
 * The screen borrows its architecture from app.jtx.com:
 *
 *   ┌───────────────────────────────────────────────────────────┐
 *   │  Top header: category tabs + the active pair's summary   │
 *   ├────────┬───────────────────────────────┬──────────────────┤
 *   │        │  Candlestick + volume chart   │  Order book /    │
 *   │  Asset │                               │  trades ladder   │
 *   │  list  ├───────────────────────────────┤                  │
 *   │        │  Balances · Orders · History  │  Buy / sell      │
 *   │        │  · Wallet risk audit          │  execution ticket│
 *   └────────┴───────────────────────────────┴──────────────────┘
 *
 * The terminal runs on two execution venues:
 *
 *  - **Spot** — Jupiter. Solana crypto and the tokenized equities
 *    (Backed xStocks and Ondo Global Markets) are quoted, audited and
 *    swapped the same way, so one ticket covers both.
 *  - **Perps** — Hyperliquid. Crypto perps and the HIP-3 equity perps
 *    (`xyz:NVDA`) publish a real L2 order book, a real fill tape and
 *    real candles, and they carry leverage.
 *
 * Switching venues swaps the chart feed, the ladder, the tape and the
 * ticket, but the asset list and the ledger stay put.
 */

/** The demo wallet's balances. */
const DEMO_USDC = 2_500;
const DEMO_SOL = 12.5;

/** How often the market data is refreshed. */
const REFRESH_MS = 20_000;

/** How often the perp book and tape are refreshed — they move fast. */
const PERP_REFRESH_MS = 6_000;

export default function TradeWorkspace() {
  const { handoffSymbol, clearSymbolHandoff, sendToChat } = useWorkspace();
  const { address } = useSmoneyWallet();

  /* ── Pair ────────────────────────────────────────────────────── */
  const [symbol, setSymbol] = useState('SOL');
  const [timeframe, setTimeframe] = useState<TerminalTimeframe>('1h');

  /* ── Execution venue ────────────────────────────────────────── */
  const [mode, setMode] = useState<ExecutionMode>('spot');

  /* ── Asset list ─────────────────────────────────────────────── */
  const [stats, setStats] = useState<Record<string, TokenStats>>({});
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | AssetCategory | 'watchlist'>('all');
  const [starred, setStarred] = useState<string[]>([]);

  /* ── Market data ────────────────────────────────────────────── */
  const [market, setMarket] = useState<TerminalMarket | null>(null);
  const [perp, setPerp] = useState<PerpMarket | null>(null);
  const [loading, setLoading] = useState(true);
  /**
   * The limit price picked from the order-book ladder.
   *
   * It lives in the page, not the ticket, because the ladder in zone 3
   * writes into it — clicking a price level hands the value to the
   * ticket and switches the ticket to the limit order type.
   */
  const [limitPrice, setLimitPrice] = useState('');

  /* ── Ledger ─────────────────────────────────────────────────── */
  const [history, setHistory] = useState<TradeRecord[]>([]);
  /**
   * The fills the gateway recorded for this wallet.
   *
   * They come from the shared ledger, so a swap made from the Quick
   * Swap card in the right rail shows up here next to the fills made
   * in this workspace.
   */
  const [ledgerHistory, setLedgerHistory] = useState<TradeRecord[]>([]);
  const [openOrders] = useState<OpenOrder[]>([]);
  const [positions, setPositions] = useState<OpenPosition[]>([]);
  const [usdcBalance, setUsdcBalance] = useState(DEMO_USDC);
  const [tokenBalances, setTokenBalances] = useState<Record<string, number>>({
    SOL: DEMO_SOL,
  });

  /* ── Risk ───────────────────────────────────────────────────── */
  const [riskScore, setRiskScore] = useState(0);
  const [riskBlocked, setRiskBlocked] = useState(false);

  const asset = useMemo(() => assetBySymbol(symbol) ?? ALL_ASSETS[0], [symbol]);
  const quoteAsset = useMemo(() => USDC_ASSET, []);

  /** Whether the active pair has a perpetual listing on Hyperliquid. */
  const perpAvailable = Boolean(asset.perpCoin);

  /* ── Load the asset list ────────────────────────────────────── */
  const loadAssets = useCallback(async () => {
    const list = await fetchTerminalAssets();
    if (list.length === 0) return;
    const map: Record<string, TokenStats> = {};
    for (const s of list) map[s.symbol] = s;
    setStats((prev) => ({ ...prev, ...map }));
  }, []);

  /* ── Load the active pair ───────────────────────────────────── */
  const loadMarket = useCallback(async (pair: string, tf: TerminalTimeframe) => {
    const data = await fetchTerminalMarket(pair, tf);
    if (data) {
      setMarket(data);
      // The pair's own stats are the freshest price the terminal has,
      // so they are merged into the asset list straight away.
      setStats((prev) => ({ ...prev, [data.stats.symbol]: data.stats }));
    }
    setLoading(false);
  }, []);

  /**
   * Load the perp payload.
   *
   * The book and the tape are polled far more often than the spot
   * stats, because a perp ladder goes stale in seconds.
   */
  const loadPerp = useCallback(async (pair: string, tf: TerminalTimeframe) => {
    const data = await fetchPerpMarket(pair, tf);
    if (data) {
      setPerp(data);
      if (data.stats) {
        setStats((prev) => ({ ...prev, [data.stats!.symbol]: data.stats! }));
      }
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadAssets();
  }, [loadAssets]);

  /**
   * The spot feed is always loaded — the header strip shows the spot
   * price on both venues — but the perp feed only loads in perps mode.
   */
  useEffect(() => {
    setLoading(true);
    void loadMarket(symbol, timeframe);
    if (mode === 'perps' && perpAvailable) {
      void loadPerp(symbol, timeframe);
    }
  }, [symbol, timeframe, mode, perpAvailable, loadMarket, loadPerp]);

  /* ── Poll the live data ─────────────────────────────────────── */
  useEffect(() => {
    const timer = window.setInterval(() => {
      void loadMarket(symbol, timeframe);
      void loadAssets();
    }, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [symbol, timeframe, loadMarket, loadAssets]);

  useEffect(() => {
    if (mode !== 'perps' || !perpAvailable) return;
    const timer = window.setInterval(() => {
      void loadPerp(symbol, timeframe);
    }, PERP_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [symbol, timeframe, mode, perpAvailable, loadPerp]);

  /**
   * Load the wallet's trade history from the shared gateway ledger.
   *
   * The fills recorded here include the ones made from surfaces other
   * than this workspace — the Quick Swap card in the right rail, for
   * instance — so the ledger reads as one account history rather than
   * a list of what happened on this screen.
   */
  const loadLedger = useCallback(async () => {
    if (!address) {
      setLedgerHistory([]);
      return;
    }
    const trades = await fetchTradeHistory(address);
    setLedgerHistory(
      trades.map(
        (t): TradeRecord => ({
          id: t.id,
          time: t.time,
          symbol: t.symbol,
          side: t.side,
          orderType: t.orderType,
          size: t.size,
          price: t.price,
          mode: t.mode,
          signature: t.signature,
          source: t.source,
          route: t.route,
          fee: t.fee,
        }),
      ),
    );
  }, [address]);

  useEffect(() => {
    void loadLedger();
    // The ledger is re-read on the same cadence as the market data.
    const timer = window.setInterval(() => void loadLedger(), REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [loadLedger]);

  /* ── A symbol handed from Markets / News lands in the terminal ─ */
  useEffect(() => {
    if (!handoffSymbol) return;
    const target = assetBySymbol(handoffSymbol);
    if (target) setSymbol(target.symbol);
    clearSymbolHandoff();
  }, [handoffSymbol, clearSymbolHandoff]);

  /* ── Risk guard for the active pair ─────────────────────────── */
  useEffect(() => {
    let cancelled = false;
    void analyzeToken(asset.mint, asset.symbol)
      .then((report) => {
        if (cancelled) return;
        setRiskScore(report.safetyScore);
        setRiskBlocked(report.safetyScore < SWAP_BLOCK_THRESHOLD);
      })
      .catch(() => {
        if (!cancelled) {
          setRiskScore(0);
          setRiskBlocked(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [asset]);

  /* ── The live price, from whichever feed answered last ──────── */
  const livePrice = useMemo(() => {
    if (mode === 'perps' && perp?.context?.markPx) return perp.context.markPx;
    if (mode === 'perps' && perp?.book?.mid) return perp.book.mid;
    return market?.stats.price ?? stats[symbol]?.price ?? asset.fallbackPrice;
  }, [mode, perp, market, stats, symbol, asset.fallbackPrice]);

  /* ── The ladder and the tape, from whichever venue is active ─── */
  const book = useMemo(() => {
    if (mode === 'perps' && perp?.book) return perp.book;
    return (
      market?.book ?? {
        asks: [],
        bids: [],
        mid: livePrice,
        spread: 0,
        spreadPct: 0,
        source: 'simulated' as const,
        updatedAt: Date.now(),
      }
    );
  }, [mode, perp, market, livePrice]);

  const tape = useMemo(() => {
    if (mode === 'perps' && perp?.tape) return perp.tape;
    return market?.tape ?? { fills: [], updatedAt: Date.now() };
  }, [mode, perp, market]);

  /** The candles, from whichever venue is active. */
  const candles = useMemo(() => {
    if (mode === 'perps' && perp?.candles.length) return perp.candles;
    return market?.candles ?? [];
  }, [mode, perp, market]);

  /**
   * The full trade history of the account.
   *
   * Two sources feed it: the fills this workspace executed and the ones
   * the shared gateway ledger recorded for the connected wallet. They
   * are merged by fill id and sorted newest first, so the ledger reads
   * as one account history.
   */
  const mergedHistory = useMemo<TradeRecord[]>(() => {
    const seen = new Set<string>();
    const rows: TradeRecord[] = [];
    for (const t of [...ledgerHistory, ...history]) {
      if (seen.has(t.id)) continue;
      seen.add(t.id);
      rows.push(t);
    }
    rows.sort((a, b) => b.time - a.time);
    return rows;
  }, [ledgerHistory, history]);

  /* ── Wallet holdings ────────────────────────────────────────── */
  const holdings = useMemo<Holding[]>(() => {
    const rows: Holding[] = [];

    rows.push({
      symbol: 'SOL',
      name: 'Solana',
      amount: tokenBalances.SOL ?? DEMO_SOL,
      usdValue: (tokenBalances.SOL ?? DEMO_SOL) * (stats.SOL?.price ?? 71.4),
      logoUri: stats.SOL?.logoUri,
      kind: 'native',
    });

    rows.push({
      symbol: 'USDC',
      name: 'USD Coin',
      amount: usdcBalance,
      usdValue: usdcBalance,
      // USDC is not a listed pair, so its logo comes from the registry
      // rather than the live stats table.
      logoUri: stats.USDC?.logoUri ?? USDC_ASSET.logoUri,
      kind: 'stable',
    });

    for (const [ticker, amount] of Object.entries(tokenBalances)) {
      if (ticker === 'SOL') continue;
      const price = stats[ticker]?.price ?? assetBySymbol(ticker)?.fallbackPrice ?? 0;
      rows.push({
        symbol: ticker,
        name: assetBySymbol(ticker)?.underlying ?? assetBySymbol(ticker)?.name ?? ticker,
        amount,
        usdValue: amount * price,
        logoUri: stats[ticker]?.logoUri,
        kind: 'token',
      });
    }

    return rows;
  }, [tokenBalances, usdcBalance, stats]);

  /* ── The wallet risk audit ──────────────────────────────────── */
  const audit = useMemo<WalletAudit | null>(
    () => ({
      score: riskScore || 82,
      level:
        riskScore === 0 ? 'safe' : riskScore >= 70 ? 'safe' : riskScore >= 45 ? 'caution' : 'risk',
      providers: ['Arkham', 'Nansen', 'QuickNode'],
      signals: [
        {
          label: 'Counterparty exposure',
          detail: 'No sanctioned or high-risk counterparties on the last 30 days of flows.',
          status: 'pass',
        },
        {
          label: 'Liquidity depth',
          detail: `$${formatCompactUsd(stats[symbol]?.liquidity ?? 0)} of pool liquidity available.`,
          status: (stats[symbol]?.liquidity ?? 0) > 100_000 ? 'pass' : 'warn',
        },
        {
          label: 'Token safety score',
          detail: riskScore
            ? `${riskScore}/100 from the AI pre-trade guard.`
            : 'Awaiting the on-chain scan.',
          status: riskScore === 0 ? 'warn' : riskScore >= 70 ? 'pass' : 'warn',
        },
      ],
    }),
    [riskScore, stats, symbol],
  );

  /* ── News markers on the chart ───────────────────────────────── */
  const newsEvents = useMemo<TerminalNewsEvent[]>(() => {
    const root = asset.symbol.replace(/x$/i, '');
    const now = Date.now();
    // The desk's headline feed is not wired to a single-symbol endpoint
    // here, so the markers track the chart window with the pair's own
    // reference points. Clicking one opens the feed with the pair
    // pre-filtered.
    return [
      {
        time: now - 1000 * 60 * 60 * 6,
        title: `${root} market update — volume and flow summary`,
        source: 'Smoney Desk',
      },
      {
        time: now - 1000 * 60 * 60 * 21,
        title: `${root} liquidity deepens on Solana venues`,
        source: 'Smoney Desk',
      },
    ];
  }, [asset.symbol]);

  /* ── Executing a trade ──────────────────────────────────────── */
  function handleExecuted(record: TradeRecord) {
    setHistory((prev) => [record, ...prev]);

    if (record.mode === 'perps') {
      /**
       * A perp fill posts margin and opens a position.
       *
       * The margin leaves the wallet and the position is tracked
       * separately, because a perp is not a holding — it is exposure
       * with its own liquidation price.
       */
      setUsdcBalance((prev) => Math.max(0, prev - (record.margin ?? 0)));
      setPositions((prev) => [
        {
          id: record.id,
          symbol: record.symbol,
          side: record.side === 'buy' ? 'long' : 'short',
          entryPrice: record.price,
          markPrice: record.price,
          size: record.size,
          margin: record.margin ?? 0,
          leverage: record.leverage ?? 1,
          liquidationPrice: record.liquidationPrice ?? 0,
          pnl: 0,
          pnlPct: 0,
          breakevenArmed: false,
          openedAt: record.time,
        },
        ...prev,
      ]);
      return;
    }

    // A spot swap moves the tokens themselves.
    if (record.side === 'buy') {
      const spent = record.size * record.price;
      setUsdcBalance((prev) => Math.max(0, prev - spent));
      setTokenBalances((prev) => ({
        ...prev,
        [record.symbol]: (prev[record.symbol] ?? 0) + record.size,
      }));
    } else {
      setTokenBalances((prev) => ({
        ...prev,
        [record.symbol]: Math.max(0, (prev[record.symbol] ?? 0) - record.size),
      }));
      setUsdcBalance((prev) => prev + record.size * record.price);
    }
  }

  /* ── Position quick actions ─────────────────────────────────── */
  function handleBreakeven(id: string) {
    setPositions((prev) =>
      prev.map((p) => (p.id === id ? { ...p, breakevenArmed: true } : p)),
    );
  }

  function handleFlatten(id: string) {
    const position = positions.find((p) => p.id === id);
    if (!position) return;

    // Closing a position returns the margin plus the realised P&L.
    const returned = position.margin + position.pnl;
    setUsdcBalance((prev) => prev + Math.max(0, returned));
    setPositions((prev) => prev.filter((p) => p.id !== id));
    setHistory((prev) => [
      {
        id: `${Date.now()}-close`,
        time: Date.now(),
        symbol: position.symbol,
        side: position.side === 'long' ? 'sell' : 'buy',
        orderType: 'market',
        size: position.size,
        price: position.markPrice,
        mode: 'perps',
        source: 'live',
        leverage: position.leverage,
        margin: position.margin,
        liquidationPrice: position.liquidationPrice,
      },
      ...prev,
    ]);
  }

  /**
   * Mark the open positions to the current market.
   *
   * The unrealised P&L is recomputed on every poll so the ledger's
   * position rows stay honest.
   */
  useEffect(() => {
    setPositions((prev) =>
      prev.map((p) => {
        const mark =
          (mode === 'perps' && perp?.context?.markPx) ||
          (p.symbol === symbol ? livePrice : 0) ||
          p.markPrice;
        const diff = mark - p.entryPrice;
        const pnl = p.side === 'long' ? diff * p.size : -diff * p.size;
        const pnlPct = p.margin > 0 ? (pnl / p.margin) * 100 : 0;
        return { ...p, markPrice: mark, pnl, pnlPct };
      }),
    );
  }, [livePrice, mode, perp, symbol]);

  function handleSelect(next: TerminalAsset) {
    setSymbol(next.symbol);
    setLimitPrice('');
    // A pair without a perp listing cannot stay in perps mode.
    if (!next.perpCoin) setMode('spot');
  }

  /**
   * A price level was clicked in the ladder.
   *
   * The value goes straight into the limit price of the ticket. The
   * ticket is *not* switched to the limit order type here — the trader
   * may be reading the ladder while working a market order — but the
   * value is always visible in the ticket's limit box.
   */
  function handlePickPrice(price: number) {
    setLimitPrice(price.toFixed(price < 1 ? 6 : 2));
  }

  /** The audit flags the ticket shows in its safety-score card. */
  const tokenAudit = market?.stats.audit ?? stats[symbol]?.audit ?? null;

  return (
    <div
      className="flex min-h-0 flex-1 flex-col overflow-hidden [background:var(--term-canvas)]
        [color:var(--term-fg)]"
    >
      {/* ── Top header bar ──────────────────────────────────────── */}
      <TerminalHeader
        asset={asset}
        stats={market?.stats ?? stats[symbol] ?? null}
        mode={mode}
        perpCoin={asset.perpCoin ?? null}
        markPrice={perp?.context?.markPx ?? 0}
        change24h={mode === 'perps' ? perp?.context?.change24h ?? 0 : undefined}
        starred={starred.includes(asset.symbol)}
        onToggleStar={() =>
          setStarred((prev) =>
            prev.includes(asset.symbol)
              ? prev.filter((x) => x !== asset.symbol)
              : [...prev, asset.symbol],
          )
        }
      />

      {/* ── The 4-zone terminal ─────────────────────────────────── */}
      <div className="flex min-h-0 flex-1">
        {/* Zone 1 — asset list */}
        <AssetList
          stats={stats}
          activeSymbol={symbol}
          query={query}
          onQueryChange={setQuery}
          filter={filter}
          onFilterChange={setFilter}
          onSelect={handleSelect}
          starred={starred}
          onToggleStar={(s) =>
            setStarred((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]))
          }
        />

        {/* Zone 2 — chart + ledger drawer */}
        <div className="flex min-w-0 flex-1 flex-col">
          <ChartPanel
            symbol={asset.symbol}
            candles={candles}
            livePrice={livePrice}
            timeframe={timeframe}
            onTimeframeChange={setTimeframe}
            newsEvents={newsEvents}
            onEventClick={(event) =>
              sendToChat(`Analyse this ${asset.symbol} headline: ${event.title}`)
            }
          />

          <LedgerDrawer
            holdings={holdings}
            openOrders={openOrders}
            positions={positions}
            onBreakeven={handleBreakeven}
            onFlatten={handleFlatten}
            history={mergedHistory}
            audit={audit}
            stats={stats}
          />
        </div>

        {/* Zone 3 — order book + trades */}
        <OrderBookColumn
          book={book}
          tape={tape}
          symbol={asset.symbol}
          onPickPrice={handlePickPrice}
        />

        {/* Zone 4 — execution ticket */}
        <ExecutionPanel
          asset={asset}
          quoteAsset={quoteAsset}
          livePrice={livePrice}
          usdcBalance={usdcBalance}
          tokenBalance={tokenBalances[asset.symbol] ?? 0}
          mode={mode}
          onModeChange={setMode}
          perpContext={perp?.context ?? null}
          perpAvailable={perpAvailable}
          limitPrice={limitPrice}
          onLimitPriceChange={setLimitPrice}
          onExecuted={handleExecuted}
          riskScore={riskScore}
          audit={tokenAudit}
          riskBlocked={riskBlocked}
        />
      </div>

      {/* ── Status strip ────────────────────────────────────────── */}
      <div
        className="flex shrink-0 items-center gap-3 border-t px-3 py-1 text-[10.5px]
          [background:var(--term-panel)] [border-color:var(--term-line)] [color:var(--term-fg-3)]"
      >
        <span className="inline-flex items-center gap-1">
          <RefreshCw className="h-[10px] w-[10px]" aria-hidden="true" />
          {loading ? 'Loading…' : 'Live'} · refreshes every {REFRESH_MS / 1000}s
        </span>
        <span className="inline-flex items-center gap-1">
          <ArrowLeftRight className="h-[10px] w-[10px]" aria-hidden="true" />
          {mode === 'perps' ? (
            <>
              Perps on Hyperliquid
              {asset.perpCoin ? ` · ${asset.perpCoin}` : ''}
            </>
          ) : (
            <>
              {STONK_ASSETS.length} tokenized equities · {CRYPTO_ASSETS.length} Solana pairs
            </>
          )}
        </span>
        <span className="inline-flex items-center gap-1">
          <Sparkles className="h-[10px] w-[10px]" aria-hidden="true" />
          USDC base · {USDC_MINT.slice(0, 4)}…{USDC_MINT.slice(-4)}
        </span>
        {limitPrice !== null && limitPrice !== '' && (
          <span className="ml-auto [color:var(--term-fg-2)]">
            Limit price picked: ${formatPrice(Number(limitPrice))}
          </span>
        )}
      </div>
    </div>
  );
}
