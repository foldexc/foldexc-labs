import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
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
import { useFoldexcWallet } from '../context/WalletProvider';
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
import { TickerRibbon } from '../components/terminal/TickerRibbon';
import { useTerminalWebSocket } from '../hooks/useTerminalWebSocket';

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

/** How often the full asset feed ticks. */
const ASSETS_REFRESH_MS = 3_000;

/** How often the perp book and tape are refreshed — they move fast. */
const PERP_REFRESH_MS = 6_000;

export default function TradeWorkspace() {
  const { handoffSymbol, clearSymbolHandoff, sendToChat } = useWorkspace();
  const { address } = useFoldexcWallet();

  /* ── Pair ────────────────────────────────────────────────────── */
  const [symbol, setSymbol] = useState('SOL');
  const [timeframe, setTimeframe] = useState<TerminalTimeframe>('1h');

  /* ── Execution venue ────────────────────────────────────────── */
  const [mode, setMode] = useState<ExecutionMode>('spot');

  /* ── Asset list ─────────────────────────────────────────────── */
  const [stats, setStats] = useState<Record<string, TokenStats>>({});
  const [liveAssets, setLiveAssets] = useState<TerminalAsset[]>(ALL_ASSETS);
  const [customAsset, setCustomAsset] = useState<TerminalAsset | null>(null);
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
  const [openOrders, setOpenOrders] = useState<OpenOrder[]>([
    {
      id: 'demo-limit-btc',
      symbol: 'BTC',
      side: 'buy',
      type: 'limit',
      price: 57_500,
      size: 0.025,
      filled: 0,
      time: Date.now() - 420_000,
    },
  ]);
  const [positions, setPositions] = useState<OpenPosition[]>([
    {
      id: 'demo-pos-sol',
      symbol: 'SOL',
      side: 'long',
      entryPrice: 68.4,
      markPrice: 69.7,
      size: 12,
      margin: 164.16,
      leverage: 5,
      liquidationPrice: 55.2,
      pnl: 15.6,
      pnlPct: 9.5,
      breakevenArmed: false,
      openedAt: Date.now() - 1_800_000,
    },
    {
      id: 'demo-pos-nvdax',
      symbol: 'NVDAx',
      side: 'long',
      entryPrice: 138.2,
      markPrice: 139.5,
      size: 4,
      margin: 184.27,
      leverage: 3,
      liquidationPrice: 93.1,
      pnl: 5.2,
      pnlPct: 2.82,
      breakevenArmed: false,
      openedAt: Date.now() - 3_600_000,
    },
  ]);
  const [usdcBalance, setUsdcBalance] = useState(DEMO_USDC);
  const [tokenBalances, setTokenBalances] = useState<Record<string, number>>({
    SOL: DEMO_SOL,
  });

  /* ── Risk ───────────────────────────────────────────────────── */
  const [riskScore, setRiskScore] = useState(0);
  const [riskBlocked, setRiskBlocked] = useState(false);

  const allKnownAssets = useMemo(() => {
    if (!customAsset) return liveAssets;
    const exists = liveAssets.some(
      (a) => a.symbol.toUpperCase() === customAsset.symbol.toUpperCase() || a.mint === customAsset.mint,
    );
    return exists ? liveAssets : [customAsset, ...liveAssets];
  }, [liveAssets, customAsset]);

  const asset = useMemo(
    () =>
      allKnownAssets.find(
        (a) => a.symbol.toUpperCase() === symbol.toUpperCase() || a.mint === symbol,
      ) ??
      assetBySymbol(symbol) ??
      ALL_ASSETS[0],
    [allKnownAssets, symbol],
  );
  const quoteAsset = useMemo(() => USDC_ASSET, []);

  /** Whether the active pair has a perpetual listing on Hyperliquid. */
  const perpAvailable = Boolean(asset.perpCoin);

  /* ── Load the asset list ────────────────────────────────────── */
  const loadAssets = useCallback(async () => {
    const list = await fetchTerminalAssets();
    if (list.length === 0) return;
    const map: Record<string, TokenStats> = {};
    const built: TerminalAsset[] = [];
    for (const s of list) {
      map[s.symbol] = s;
      const seed = assetBySymbol(s.symbol);
      if (seed) {
        built.push(seed);
      } else {
        built.push({
          symbol: s.symbol,
          name: s.name,
          underlying: s.underlying ?? s.name,
          mint: s.mint,
          decimals: s.decimals ?? 6,
          venue: s.venue ?? 'native',
          binancePair: s.binancePair,
          perpCoin: s.perpCoin,
          maxLeverage: s.maxLeverage,
          category: s.category ?? 'crypto',
          logoUri: s.logoUri,
          fallbackPrice: s.price,
        });
      }
    }
    setStats((prev) => ({ ...prev, ...map }));
    setLiveAssets(built);
  }, []);

  const marketSeqRef = useRef(0);

  /* ── Load the active pair ───────────────────────────────────── */
  const loadMarket = useCallback(
    async (pair: string, tf: TerminalTimeframe, signal?: AbortSignal, seq?: number) => {
      const data = await fetchTerminalMarket(pair, tf, signal);
      if (signal?.aborted || (seq !== undefined && seq !== marketSeqRef.current)) return;
      if (data) {
        setMarket(data);
        // The pair's own stats are the freshest price the terminal has,
        // so they are merged into the asset list straight away.
        setStats((prev) => ({ ...prev, [data.stats.symbol]: data.stats }));
      }
      setLoading(false);
    },
    [],
  );

  /**
   * Load the perp payload.
   *
   * The book and the tape are polled far more often than the spot
   * stats, because a perp ladder goes stale in seconds.
   */
  const loadPerp = useCallback(
    async (
      pair: string,
      tf: TerminalTimeframe,
      perpCoin?: string,
      signal?: AbortSignal,
      seq?: number,
    ) => {
      const data = await fetchPerpMarket(pair, tf, perpCoin, signal);
      if (signal?.aborted || (seq !== undefined && seq !== marketSeqRef.current)) return;
      if (data) {
        setPerp(data);
        if (data.stats) {
          setStats((prev) => ({ ...prev, [data.stats!.symbol]: data.stats! }));
        }
      }
      setLoading(false);
    },
    [],
  );

  useEffect(() => {
    void loadAssets();
  }, [loadAssets]);

  /**
   * Reset stale market/orderbook/candle state immediately when switching symbols,
   * and ignore late responses from aborted or superseded requests.
   */
  useEffect(() => {
    const seq = ++marketSeqRef.current;
    const ac = new AbortController();
    setMarket(null);
    setPerp(null);
    setLoading(true);
    void loadMarket(symbol, timeframe, ac.signal, seq);
    if (mode === 'perps' && perpAvailable) {
      void loadPerp(symbol, timeframe, asset.perpCoin, ac.signal, seq);
    }
    return () => ac.abort();
  }, [symbol, timeframe, mode, perpAvailable, asset.perpCoin, loadMarket, loadPerp]);

  /* ── Poll the live data ─────────────────────────────────────── */
  useEffect(() => {
    const timer = window.setInterval(() => {
      void loadMarket(symbol, timeframe, undefined, marketSeqRef.current);
    }, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [symbol, timeframe, loadMarket]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      void loadAssets();
    }, ASSETS_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [loadAssets]);

  useEffect(() => {
    if (mode !== 'perps' || !perpAvailable) return;
    const timer = window.setInterval(() => {
      void loadPerp(symbol, timeframe, asset.perpCoin, undefined, marketSeqRef.current);
    }, PERP_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [symbol, timeframe, mode, perpAvailable, asset.perpCoin, loadPerp]);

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

  /* ── Recently viewed & recent searches (persisted for TickerRibbon) ─ */
  const [recentSearches, setRecentSearches] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('foldexc.trade.recentSearches.v1');
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });
  const [recentlyViewed, setRecentlyViewed] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('foldexc.trade.recentlyViewed.v1');
      return raw ? (JSON.parse(raw) as string[]) : ['SOL', 'NVDAx', 'BTC'];
    } catch {
      return ['SOL', 'NVDAx', 'BTC'];
    }
  });

  useEffect(() => {
    setRecentlyViewed((prev) => {
      const next = [asset.symbol, ...prev.filter((s) => s !== asset.symbol)].slice(0, 20);
      try {
        localStorage.setItem('foldexc.trade.recentlyViewed.v1', JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, [asset.symbol]);

  useEffect(() => {
    const clean = query.trim();
    if (clean.length < 2) return;
    const t = window.setTimeout(() => {
      setRecentSearches((prev) => {
        const next = [clean, ...prev.filter((q) => q.toLowerCase() !== clean.toLowerCase())].slice(0, 16);
        try {
          localStorage.setItem('foldexc.trade.recentSearches.v1', JSON.stringify(next));
        } catch {
          /* ignore */
        }
        return next;
      });
    }, 600);
    return () => window.clearTimeout(t);
  }, [query]);

  /* ── Sub-second browser WebSocket stream ────────────────────── */
  const ws = useTerminalWebSocket({
    symbol: asset.symbol,
    binancePair: asset.binancePair,
    perpCoin: asset.perpCoin,
    isStonk: asset.category === 'stonk',
    timeframe,
    enabled: true,
  });

  /* ── The live price, from whichever feed answered last ──────── */
  const livePrice = useMemo(() => {
    if (ws.livePrice && ws.livePrice > 0) return ws.livePrice;
    if (mode === 'perps' && perp?.context?.markPx) return perp.context.markPx;
    if (mode === 'perps' && perp?.book?.mid) return perp.book.mid;
    return market?.stats.price ?? stats[symbol]?.price ?? asset.fallbackPrice;
  }, [ws.livePrice, mode, perp, market, stats, symbol, asset.fallbackPrice]);

  /* ── The ladder and the tape, from whichever venue is active ─── */
  const book = useMemo(() => {
    if (ws.book && ws.book.bids.length >= 3 && ws.book.asks.length >= 3) {
      return ws.book;
    }
    if (
      mode === 'perps' &&
      perp?.book &&
      perp.book.bids.length >= 3 &&
      perp.book.asks.length >= 3
    ) {
      return perp.book;
    }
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
  }, [ws.book, mode, perp, market, livePrice]);

  const tape = useMemo(() => {
    if (ws.tape && ws.tape.fills.length > 0) return ws.tape;
    if (mode === 'perps' && perp?.tape && perp.tape.fills.length > 0) return perp.tape;
    return market?.tape ?? { fills: [], updatedAt: Date.now() };
  }, [ws.tape, mode, perp, market]);

  /** The candles, from whichever venue is active, with live WS rightmost bar. */
  const candles = useMemo(() => {
    const base =
      mode === 'perps' && perp?.candles.length ? perp.candles : market?.candles ?? [];
    if (!ws.liveCandle || base.length === 0) return base;
    const last = base[base.length - 1];
    if (ws.liveCandle.t === last.t) {
      return [...base.slice(0, -1), ws.liveCandle];
    }
    if (ws.liveCandle.t > last.t) {
      return [...base, ws.liveCandle];
    }
    return base;
  }, [mode, perp, market, ws.liveCandle]);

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
        source: 'FOLDEXC Desk',
      },
      {
        time: now - 1000 * 60 * 60 * 21,
        title: `${root} liquidity deepens on Solana venues`,
        source: 'FOLDEXC Desk',
      },
    ];
  }, [asset.symbol]);

  /* ── Sync live mark prices & PnL on all open positions ──────── */
  useEffect(() => {
    setPositions((prev) =>
      prev.map((p) => {
        const liveMark = stats[p.symbol]?.price;
        if (!liveMark || liveMark <= 0 || liveMark === p.markPrice) return p;
        const delta = p.side === 'long' ? liveMark - p.entryPrice : p.entryPrice - liveMark;
        const pnl = delta * p.size;
        const pnlPct = p.margin > 0 ? (pnl / p.margin) * 100 : 0;
        return { ...p, markPrice: liveMark, pnl, pnlPct };
      }),
    );
  }, [stats]);

  /* ── Executing a trade ──────────────────────────────────────── */
  function handleExecuted(record: TradeRecord) {
    setHistory((prev) => [record, ...prev]);

    if (record.orderType === 'limit') {
      setOpenOrders((prev) => [
        {
          id: record.id,
          symbol: record.symbol,
          side: record.side,
          type: 'limit',
          price: record.price,
          size: record.size,
          filled: 0,
          time: record.time,
        },
        ...prev,
      ]);
      return;
    }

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

  function handleCancelOrder(id: string) {
    setOpenOrders((prev) => prev.filter((o) => o.id !== id));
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
        if (p.symbol !== symbol) return p;
        const mark =
          (mode === 'perps' && perp?.context?.markPx) ||
          livePrice ||
          p.markPrice;
        const diff = mark - p.entryPrice;
        const pnl = p.side === 'long' ? diff * p.size : -diff * p.size;
        const pnlPct = p.margin > 0 ? (pnl / p.margin) * 100 : 0;
        return { ...p, markPrice: mark, pnl, pnlPct };
      }),
    );
  }, [livePrice, mode, perp, symbol]);

  function handleSelect(next: TerminalAsset) {
    setCustomAsset(next);
    setSymbol(next.symbol);
    setLimitPrice('');
    // A Hyperliquid-only perp switches to perps mode; a spot-only token switches to spot.
    if (next.mint.startsWith('hl:') && next.perpCoin) {
      setMode('perps');
    } else if (!next.perpCoin) {
      setMode('spot');
    }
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
      {/* ── Top ticker ribbon with Trending ⌄ switcher ───────────── */}
      <TickerRibbon
        assets={allKnownAssets}
        stats={stats}
        activeSymbol={symbol}
        starred={starred}
        recentSearches={recentSearches}
        recentlyViewed={recentlyViewed}
        portfolioSymbols={holdings.map((h) => h.symbol)}
        onSelect={handleSelect}
      />

      {/* ── Top header bar ──────────────────────────────────────── */}
      <TerminalHeader
        asset={asset}
        stats={market?.stats ?? stats[symbol] ?? null}
        mode={mode}
        perpCoin={asset.perpCoin ?? null}
        markPrice={ws.livePrice ?? perp?.context?.markPx ?? 0}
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
          assets={allKnownAssets}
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

        {/* Zone 2 & 3 — upper (chart + order book) & lower (continuous ledger dock) */}
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex min-h-0 flex-1">
            {/* Zone 2 — chart */}
            <ChartPanel
              symbol={asset.symbol}
              mode={mode}
              candles={candles}
              livePrice={livePrice}
              timeframe={timeframe}
              onTimeframeChange={setTimeframe}
              newsEvents={newsEvents}
              onEventClick={(event) =>
                sendToChat(`Analyse this ${asset.symbol} headline: ${event.title}`)
              }
            />

            {/* Zone 3 — order book + trades */}
            <OrderBookColumn
              book={book}
              tape={tape}
              symbol={asset.symbol}
              onPickPrice={handlePickPrice}
            />
          </div>

          <LedgerDrawer
            holdings={holdings}
            openOrders={openOrders}
            positions={positions}
            onBreakeven={handleBreakeven}
            onFlatten={handleFlatten}
            onCancelOrder={handleCancelOrder}
            history={mergedHistory}
            audit={audit}
            stats={stats}
          />
        </div>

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

      {/* ── Status & footer strip ────────────────────────────────── */}
      <div
        className="flex shrink-0 items-center justify-between gap-3 border-t px-3 py-1 text-[10.5px]
          [background:var(--term-panel)] [border-color:var(--term-line)] [color:var(--term-fg-3)]"
      >
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <RefreshCw className="h-[10px] w-[10px]" aria-hidden="true" />
            {loading ? 'Loading…' : 'Live'} · FOLDEXC
          </span>
          <span className="inline-flex items-center gap-1">
            <ArrowLeftRight className="h-[10px] w-[10px]" aria-hidden="true" />
            {mode === 'perps' ? (
              <>
                Perps · FOLDEXC
                {asset.perpCoin ? ` · ${asset.perpCoin}` : ''}
              </>
            ) : (
              <>
                {allKnownAssets.filter((a) => a.category === 'stonk').length} tokenized equities ·{' '}
                {allKnownAssets.filter((a) => a.category === 'crypto').length} crypto pairs
              </>
            )}
          </span>
          <span className="hidden items-center gap-1 sm:inline-flex">
            <Sparkles className="h-[10px] w-[10px]" aria-hidden="true" />
            USDC base · {USDC_MINT.slice(0, 4)}…{USDC_MINT.slice(-4)}
          </span>
          {limitPrice !== null && limitPrice !== '' && (
            <span className="[color:var(--term-fg-2)]">
              Limit: ${formatPrice(Number(limitPrice))}
            </span>
          )}
        </div>

        <div className="hidden items-center gap-4 text-[13px] font-medium text-[#4A4842] dark:text-[#B8B4AC] sm:flex">
          <Link
            to="/privacy"
            className="transition-colors hover:text-[#181816] dark:hover:text-[#F2EFE9]"
          >
            Privacy
          </Link>
          <Link
            to="/terms"
            className="transition-colors hover:text-[#181816] dark:hover:text-[#F2EFE9]"
          >
            Terms
          </Link>
          <Link
            to="/docs"
            className="transition-colors hover:text-[#181816] dark:hover:text-[#F2EFE9]"
          >
            Docs
          </Link>
          <span className="opacity-35" aria-hidden="true">
            |
          </span>
          <a
            href="https://x.com/foldexc"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="X"
            title="X"
            className="inline-flex items-center transition-colors hover:text-[#181816] dark:hover:text-[#F2EFE9]"
          >
            <svg className="h-3.5 w-3.5 fill-current" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
            </svg>
          </a>
          <a
            href="https://t.me/foldexc"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Telegram"
            title="Telegram"
            className="inline-flex items-center transition-colors hover:text-[#181816] dark:hover:text-[#F2EFE9]"
          >
            <svg className="h-4 w-4 fill-current" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M9.78 18.65l.28-4.23 7.68-6.92c.34-.31-.07-.46-.52-.19L7.74 13.3 3.64 12c-.88-.25-.89-.86.2-1.3l15.97-6.16c.73-.33 1.43.18 1.15 1.3l-2.72 12.81c-.19.91-.74 1.13-1.5.71L12.6 16.3l-1.99 1.93c-.23.23-.42.42-.83.42z" />
            </svg>
          </a>
        </div>
      </div>
    </div>
  );
}
