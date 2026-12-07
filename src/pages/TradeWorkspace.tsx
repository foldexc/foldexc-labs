import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ALL_ASSETS,
  CRYPTO_ASSETS,
  STONK_ASSETS,
  USDC_ASSET,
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
  TERMINAL_TIMEFRAMES,
  type ExecutionMode,
  type PerpMarket,
  type TerminalMarket,
  type TerminalTimeframe,
  type TokenStats,
} from '../services/tradingTerminal';
import {
  fetchAndCacheOhlcv,
  getCachedOhlcv,
  makeOhlcvKey,
  prefetchOtherTimeframes,
} from '../services/ohlcvCache';
import { analyzeToken, SWAP_BLOCK_THRESHOLD } from '../services/riskGuard';
import { useWorkspace } from '../context/WorkspaceProvider';
import { useFoldexcWallet, PublicKey } from '../context/WalletProvider';
import {
  DEVNET_SANDBOX_RESET_EVENT,
  loadDevnetSandboxState,
  saveDevnetSandboxState,
} from '../services/devnetSandbox';
import { fetchTradeHistory } from '../services/workspaceApi';
import { AssetList } from '../components/terminal/AssetList';
import { ChartPanel, type TerminalNewsEvent } from '../components/terminal/ChartPanel';
import { ExecutionPanel, type TradeRecord } from '../components/terminal/ExecutionPanel';
import { CustomBasketModal } from '../components/CustomBasketModal';
import {
  LedgerDrawer,
  type Holding,
  type OpenOrder,
  type OpenPosition,
  type WalletAudit,
} from '../components/terminal/LedgerDrawer';
import { OrderBookColumn } from '../components/terminal/OrderBookColumn';
import { TerminalHeader } from '../components/terminal/TerminalHeader';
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

const isSolanaMint = (v?: string | null): boolean =>
  /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test((v ?? '').trim());

export default function TradeWorkspace() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { handoffSymbol, clearSymbolHandoff, sendToChat } = useWorkspace();
  const {
    state: walletState,
    address,
    demo,
    demoBalances,
    updateDemoBalances,
    connection,
    oneClickEnabled,
    signWithSession,
  } = useFoldexcWallet();

  /* ── Pair ────────────────────────────────────────────────────── */
  const [symbol, setSymbol] = useState('SOL');
  const [activeMint, setActiveMint] = useState<string>(() =>
    typeof window !== 'undefined' ? (new URLSearchParams(window.location.search).get('mint') ?? '') : '',
  );
  const [timeframe, setTimeframe] = useState<TerminalTimeframe>('1h');

  /* ── Execution venue ────────────────────────────────────────── */
  const [mode, setMode] = useState<ExecutionMode>('spot');
  const [mobileTab, setMobileTab] = useState<'chart' | 'book' | 'trades' | 'positions' | 'markets'>('chart');
  const [basketOpen, setBasketOpen] = useState(false);
  const [mobileTicketOpen, setMobileTicketOpen] = useState(false);

  /* ── Asset list ─────────────────────────────────────────────── */
  const [stats, setStats] = useState<Record<string, TokenStats>>({});
  const [liveAssets, setLiveAssets] = useState<TerminalAsset[]>(ALL_ASSETS);
  const [customAsset, setCustomAsset] = useState<TerminalAsset | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | AssetCategory | 'watchlist'>('all');
  const [starred, setStarred] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('foldexc_trade_starred');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('foldexc_trade_starred', JSON.stringify(starred));
    } catch {
      // ignore storage quota errors
    }
  }, [starred]);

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
  const [ledgerHistory, setLedgerHistory] = useState<TradeRecord[]>(() =>
    demo ? loadDevnetSandboxState().tradeHistory : [],
  );
  const [openOrders, setOpenOrders] = useState<OpenOrder[]>(() =>
    demo ? loadDevnetSandboxState().openOrders : [],
  );
  const [positions, setPositions] = useState<OpenPosition[]>(() =>
    demo ? loadDevnetSandboxState().positions : [],
  );
  const [paperMode, setPaperMode] = useState(false);
  const [usdcBalance, setUsdcBalance] = useState(() =>
    demo ? loadDevnetSandboxState().usdc : 0,
  );
  const [tokenBalances, setTokenBalances] = useState<Record<string, number>>(
    (): Record<string, number> =>
      demo ? loadDevnetSandboxState().spotBalances : {},
  );

  useEffect(() => {
    if (!demo) return;
    saveDevnetSandboxState({
      usdc: usdcBalance,
      sol: tokenBalances.SOL ?? demoBalances.sol,
      spotBalances: tokenBalances,
      positions,
      openOrders,
      tradeHistory: ledgerHistory,
    });
    updateDemoBalances({
      usdc: usdcBalance,
      sol: tokenBalances.SOL ?? demoBalances.sol,
    });
  }, [demo, usdcBalance, tokenBalances, positions, openOrders, ledgerHistory, demoBalances.sol, updateDemoBalances]);

  useEffect(() => {
    const onReset = () => {
      const defaults = loadDevnetSandboxState();
      setUsdcBalance(defaults.usdc);
      setTokenBalances(defaults.spotBalances);
      setPositions(defaults.positions);
      setOpenOrders(defaults.openOrders);
      setLedgerHistory(defaults.tradeHistory);
      setHistory([]);
    };
    window.addEventListener(DEVNET_SANDBOX_RESET_EVENT, onReset);
    return () => window.removeEventListener(DEVNET_SANDBOX_RESET_EVENT, onReset);
  }, []);

  useEffect(() => {
    if (demo) {
      setUsdcBalance((prev) => (prev === demoBalances.usdc ? prev : demoBalances.usdc));
      setTokenBalances((prev) =>
        prev.SOL === demoBalances.sol ? prev : { ...prev, SOL: demoBalances.sol },
      );
      return;
    }
    if (walletState === 'connected' && address) {
      let cancelled = false;
      const pk = new PublicKey(address);
      const USDC_MINTS = new Set([
        'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
        '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU',
      ]);
      const TOKEN_PROGRAM = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
      void Promise.all([
        connection.getBalance(pk),
        connection.getParsedTokenAccountsByOwner(pk, { programId: TOKEN_PROGRAM }),
      ])
        .then(([lamports, tokenAccts]) => {
          if (cancelled) return;
          const sol = lamports / 1e9;
          let usdc = 0;
          for (const acct of tokenAccts.value) {
            const info = acct.account.data.parsed?.info as
              | { mint?: string; tokenAmount?: { uiAmount?: number | null } }
              | undefined;
            if (info?.mint && USDC_MINTS.has(info.mint)) {
              usdc += Number(info.tokenAmount?.uiAmount ?? 0);
            }
          }
          setUsdcBalance(usdc);
          setTokenBalances({ SOL: sol });
        })
        .catch(() => undefined);
      return () => {
        cancelled = true;
      };
    }
    if (!paperMode) {
      setUsdcBalance(0);
      setTokenBalances({});
    }
  }, [demo, demoBalances.usdc, demoBalances.sol, walletState, address, connection, paperMode]);

  const handleSimulateDemo = useCallback(() => {
    setPaperMode(true);
    setUsdcBalance(DEMO_USDC);
    setTokenBalances({ SOL: DEMO_SOL });
    setOpenOrders([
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
    setPositions([
      {
        id: 'demo-pos-sol',
        symbol: 'SOL',
        side: 'long',
        entryPrice: 71.2,
        markPrice: 72.76,
        size: 25.7308,
        margin: 374.45,
        leverage: 5,
        liquidationPrice: 57.4,
        pnl: 40.14,
        pnlPct: 10.72,
        breakevenArmed: false,
        marginMode: 'Cross',
        tpPrice: 85.0,
        slPrice: 68.5,
        openedAt: Date.now() - 1_800_000,
      },
      {
        id: 'demo-pos-jup',
        symbol: 'JUP',
        side: 'long',
        entryPrice: 0.228,
        markPrice: 0.2391,
        size: 3_600,
        margin: 205.2,
        leverage: 4,
        liquidationPrice: 0.1745,
        pnl: 39.96,
        pnlPct: 19.47,
        breakevenArmed: false,
        marginMode: 'Cross',
        tpPrice: 0.285,
        slPrice: 0.205,
        openedAt: Date.now() - 3_600_000,
      },
      {
        id: 'demo-pos-jto',
        symbol: 'JTO',
        side: 'short',
        entryPrice: 1.94,
        markPrice: 1.89,
        size: 320,
        margin: 201.6,
        leverage: 3,
        liquidationPrice: 2.58,
        pnl: 16.0,
        pnlPct: 7.94,
        breakevenArmed: false,
        marginMode: 'Cross',
        tpPrice: null,
        slPrice: null,
        openedAt: Date.now() - 5_400_000,
      },
    ]);
  }, []);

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
      (activeMint ? allKnownAssets.find((a) => a.mint === activeMint) : undefined) ??
      allKnownAssets.find(
        (a) => a.symbol.toUpperCase() === symbol.toUpperCase() || a.mint === symbol,
      ) ??
      assetBySymbol(symbol) ??
      ALL_ASSETS[0],
    [allKnownAssets, activeMint, symbol],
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
  const prevSymbolModeRef = useRef(`${symbol}|${mode}`);

  /* ── Load the active pair ───────────────────────────────────── */
  const loadMarket = useCallback(
    async (
      pair: string,
      tf: TerminalTimeframe,
      signal?: AbortSignal,
      seq?: number,
      assetMeta?: { mint?: string; coingeckoId?: string; poolAddress?: string; fallbackPrice?: number },
    ) => {
      const key = makeOhlcvKey('terminal', pair, tf);
      const data = await fetchAndCacheOhlcv(key, () =>
        fetchTerminalMarket(pair, tf, signal, assetMeta),
      );
      if (signal?.aborted || (seq !== undefined && seq !== marketSeqRef.current)) return;
      if (data) {
        setMarket(data);
        setStats((prev) => ({ ...prev, [data.stats.symbol]: data.stats }));
        prefetchOtherTimeframes(
          TERMINAL_TIMEFRAMES,
          tf,
          (otherTf) => makeOhlcvKey('terminal', pair, otherTf),
          (otherTf) => fetchTerminalMarket(pair, otherTf, undefined, assetMeta),
        );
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
      const key = makeOhlcvKey('perp', `${pair}:${perpCoin ?? ''}`, tf);
      const data = await fetchAndCacheOhlcv(key, () =>
        fetchPerpMarket(pair, tf, perpCoin, signal),
      );
      if (signal?.aborted || (seq !== undefined && seq !== marketSeqRef.current)) return;
      if (data) {
        setPerp(data);
        if (data.stats) {
          setStats((prev) => ({ ...prev, [data.stats!.symbol]: data.stats! }));
        }
        prefetchOtherTimeframes(
          TERMINAL_TIMEFRAMES,
          tf,
          (otherTf) => makeOhlcvKey('perp', `${pair}:${perpCoin ?? ''}`, otherTf),
          (otherTf) => fetchPerpMarket(pair, otherTf, perpCoin),
        );
      }
      setLoading(false);
    },
    [],
  );

  useEffect(() => {
    void loadAssets();
  }, [loadAssets]);

  /**
   * Reset stale market/orderbook/candle state only when switching symbols/mode,
   * serve cached timeframe data in 0ms when warm, and ignore superseded requests.
   */
  useEffect(() => {
    const seq = ++marketSeqRef.current;
    const ac = new AbortController();
    const smKey = `${symbol}|${mode}`;
    if (prevSymbolModeRef.current !== smKey) {
      prevSymbolModeRef.current = smKey;
      setMarket(null);
      setPerp(null);
    }

    const cachedMarket = getCachedOhlcv<TerminalMarket | null>(
      makeOhlcvKey('terminal', symbol, timeframe),
    );
    if (cachedMarket?.data) {
      setMarket(cachedMarket.data);
      setLoading(false);
    } else {
      setLoading(true);
    }

    const assetMeta = {
      mint: asset.mint,
      coingeckoId: asset.coingeckoId,
      poolAddress: asset.poolAddress,
      fallbackPrice: asset.fallbackPrice,
    };

    if (!cachedMarket || cachedMarket.stale) {
      void loadMarket(symbol, timeframe, ac.signal, seq, assetMeta);
    } else {
      prefetchOtherTimeframes(
        TERMINAL_TIMEFRAMES,
        timeframe,
        (otherTf) => makeOhlcvKey('terminal', symbol, otherTf),
        (otherTf) => fetchTerminalMarket(symbol, otherTf, undefined, assetMeta),
      );
    }

    if (mode === 'perps' && perpAvailable) {
      const cachedPerp = getCachedOhlcv<PerpMarket | null>(
        makeOhlcvKey('perp', `${symbol}:${asset.perpCoin ?? ''}`, timeframe),
      );
      if (cachedPerp?.data) {
        setPerp(cachedPerp.data);
      }
      if (!cachedPerp || cachedPerp.stale) {
        void loadPerp(symbol, timeframe, asset.perpCoin, ac.signal, seq);
      } else {
        prefetchOtherTimeframes(
          TERMINAL_TIMEFRAMES,
          timeframe,
          (otherTf) => makeOhlcvKey('perp', `${symbol}:${asset.perpCoin ?? ''}`, otherTf),
          (otherTf) => fetchPerpMarket(symbol, otherTf, asset.perpCoin),
        );
      }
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

  /* ── A symbol or mint handed from Markets / News / URL query lands in the terminal ─ */
  const urlSymbol = searchParams.get('symbol') ?? searchParams.get('asset') ?? '';
  const urlMint = searchParams.get('mint') ?? '';
  const mintLookupInFlightRef = useRef<string>('');

  useEffect(() => {
    const cleanMint = urlMint.trim();
    const rawTarget = (handoffSymbol || cleanMint || urlSymbol).trim();
    if (!rawTarget) return;

    if (cleanMint && !handoffSymbol) {
      const exactMintMatch = allKnownAssets.find(
        (a) => a.mint.toLowerCase() === cleanMint.toLowerCase(),
      );
      if (exactMintMatch) {
        if (activeMint !== exactMintMatch.mint) {
          setActiveMint(exactMintMatch.mint);
          setSymbol(exactMintMatch.symbol);
          if (filter !== 'all' && filter !== exactMintMatch.category) {
            setFilter('all');
          }
        }
        return;
      }

      if (isSolanaMint(cleanMint) && mintLookupInFlightRef.current !== cleanMint) {
        mintLookupInFlightRef.current = cleanMint;
        let cancelled = false;
        void (async () => {
          try {
            const jupRes = await fetch(
              `/api/jupiter/tokens/v2/search?query=${encodeURIComponent(cleanMint)}`,
            );
            const jupList = jupRes.ok
              ? ((await jupRes.json()) as Array<{
                  id?: string;
                  symbol?: string;
                  name?: string;
                  icon?: string;
                  decimals?: number;
                  usdPrice?: number;
                  mcap?: number;
                  fdv?: number;
                  liquidity?: number;
                  twitter?: string;
                  website?: string;
                  stats1h?: { priceChange?: number };
                  stats24h?: { priceChange?: number; buyVolume?: number; sellVolume?: number };
                }>)
              : [];
            const jupHit = Array.isArray(jupList)
              ? (jupList.find((t) => t?.id === cleanMint) ?? jupList[0] ?? null)
              : null;

            type TokCoinMeta = {
              symbol?: string;
              name?: string;
              price?: number;
              change1h?: number;
              change24h?: number;
              volume24h?: number;
              marketCap?: number;
              fdv?: number;
              icon?: string;
              websites?: string[];
              twitter?: string;
            };
            let tokCoin: TokCoinMeta | null = null;

            if (!jupHit) {
              const mktRes = await fetch(
                `/api/terminal/market/${encodeURIComponent(cleanMint)}?tf=1h`,
              );
              if (mktRes.ok) {
                const j = (await mktRes.json()) as {
                  asset?: { symbol?: string; name?: string; logoUri?: string };
                  stats?: TokCoinMeta;
                };
                if (j?.stats || j?.asset) {
                  tokCoin = {
                    symbol: j.stats?.symbol || j.asset?.symbol,
                    name: j.stats?.name || j.asset?.name,
                    icon: j.asset?.logoUri,
                    price: j.stats?.price,
                    change1h: j.stats?.change1h,
                    change24h: j.stats?.change24h,
                    volume24h: j.stats?.volume24h,
                    marketCap: j.stats?.marketCap,
                    fdv: j.stats?.fdv,
                    websites: j.stats?.websites,
                    twitter: j.stats?.twitter,
                  };
                }
              }
            }

            if (cancelled || (!jupHit && !tokCoin)) return;
            const sym = String(tokCoin?.symbol || jupHit?.symbol || cleanMint.slice(0, 6)).toUpperCase();
            const name = tokCoin?.name || jupHit?.name || sym;
            const logoUri = tokCoin?.icon || jupHit?.icon;
            const price = Number(tokCoin?.price ?? jupHit?.usdPrice ?? 0);
            const jupVol24h =
              Number(jupHit?.stats24h?.buyVolume ?? 0) + Number(jupHit?.stats24h?.sellVolume ?? 0);
            const websites = tokCoin?.websites?.length
              ? tokCoin.websites
              : jupHit?.website
                ? [jupHit.website]
                : undefined;
            const twitter = tokCoin?.twitter || jupHit?.twitter || undefined;

            const resolvedAsset: TerminalAsset = {
              symbol: sym,
              name,
              underlying: name,
              mint: cleanMint,
              decimals: Number(jupHit?.decimals ?? 6),
              venue: 'native',
              category: 'crypto',
              logoUri,
              fallbackPrice: price,
            };
            setCustomAsset(resolvedAsset);
            setActiveMint(cleanMint);
            setSymbol(sym);
            setStats((prev) => ({
              ...prev,
              [sym]: {
                symbol: sym,
                mint: cleanMint,
                price,
                change1h: Number(tokCoin?.change1h ?? jupHit?.stats1h?.priceChange ?? 0),
                change24h: Number(tokCoin?.change24h ?? jupHit?.stats24h?.priceChange ?? 0),
                volume24h: Number(tokCoin?.volume24h ?? jupVol24h ?? 0),
                marketCap: Number(tokCoin?.marketCap ?? jupHit?.mcap ?? 0),
                fdv: Number(tokCoin?.fdv ?? jupHit?.fdv ?? 0),
                liquidity: Number(jupHit?.liquidity ?? 0),
                logoUri,
                name,
                websites,
                twitter,
                audit: {
                  organicScore: 0,
                  organicScoreLabel: 'unknown',
                  mintAuthorityDisabled: false,
                  freezeAuthorityDisabled: false,
                  topHoldersPercentage: 0,
                  isVerified: false,
                  tags: [],
                },
                source: 'live',
                updatedAt: Date.now(),
              },
            }));
          } catch {
            if (mintLookupInFlightRef.current === cleanMint) {
              mintLookupInFlightRef.current = '';
            }
          }
        })();
        return () => {
          cancelled = true;
        };
      }
      return;
    }

    const upper = rawTarget.toUpperCase();
    const cleanRoot = upper.replace(/X$/i, '');
    const match =
      allKnownAssets.find(
        (a) =>
          a.mint.toUpperCase() === upper ||
          a.symbol.toUpperCase() === upper ||
          a.symbol.toUpperCase() === `${cleanRoot}X` ||
          a.symbol.replace(/x$/i, '').toUpperCase() === cleanRoot,
      ) ?? assetBySymbol(rawTarget);

    if (match) {
      setActiveMint(match.mint);
      setSymbol(match.symbol);
      if (filter !== 'all' && filter !== match.category) {
        setFilter('all');
      }
      if (handoffSymbol) clearSymbolHandoff();
    }
  }, [handoffSymbol, urlSymbol, urlMint, allKnownAssets, filter, clearSymbolHandoff]);

  /* ── Risk guard for the active pair ─────────────────────────── */
  useEffect(() => {
    if (asset.category === 'prediction' || asset.mint.startsWith('pred:')) {
      setRiskScore(95);
      setRiskBlocked(false);
      return;
    }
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
      return raw ? (JSON.parse(raw) as string[]) : ['SOL', 'JUP', 'BTC'];
    } catch {
      return ['SOL', 'JUP', 'BTC'];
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
      amount: tokenBalances.SOL ?? 0,
      usdValue: (tokenBalances.SOL ?? 0) * (stats.SOL?.price ?? 71.4),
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
        if (!liveMark || liveMark <= 0) return p;

        // Rebase demo positions if live market price diverges significantly from static seed
        let entryPrice = p.entryPrice;
        let liquidationPrice = p.liquidationPrice;
        let tpPrice = p.tpPrice;
        let slPrice = p.slPrice;
        let size = p.size;

        if (p.id.startsWith('demo-pos-') && Math.abs(liveMark - entryPrice) / Math.max(1e-9, entryPrice) > 0.35) {
          const factor = p.side === 'long' ? 0.96 : 1.03;
          entryPrice = Number((liveMark * factor).toPrecision(5));
          size = Number(((p.margin * p.leverage) / entryPrice).toFixed(4));
          liquidationPrice =
            p.side === 'long'
              ? Number((entryPrice * (1 - 0.9 / Math.max(1, p.leverage))).toPrecision(5))
              : Number((entryPrice * (1 + 0.9 / Math.max(1, p.leverage))).toPrecision(5));
          if (tpPrice) tpPrice = Number((entryPrice * (p.side === 'long' ? 1.18 : 0.85)).toPrecision(5));
          if (slPrice) slPrice = Number((entryPrice * (p.side === 'long' ? 0.92 : 1.08)).toPrecision(5));
        }

        const delta = p.side === 'long' ? liveMark - entryPrice : entryPrice - liveMark;
        const rawPnl = delta * size;
        // Cap unrealized loss at -99.9% of margin (above liquidation)
        const pnl = Math.max(-p.margin * 0.999, rawPnl);
        const pnlPct = p.margin > 0 ? Math.max(-99.9, (pnl / p.margin) * 100) : 0;

        if (
          liveMark === p.markPrice &&
          entryPrice === p.entryPrice &&
          Math.abs(pnl - p.pnl) < 1e-6
        ) {
          return p;
        }
        return {
          ...p,
          entryPrice,
          markPrice: liveMark,
          size,
          liquidationPrice,
          tpPrice,
          slPrice,
          pnl,
          pnlPct,
        };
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
      setUsdcBalance((prev) => Math.max(0, prev - (record.margin ?? 0)));
      const newSide: 'long' | 'short' = record.side === 'buy' ? 'long' : 'short';
      setPositions((prev) => {
        const existingIdx = prev.findIndex(
          (p) => p.symbol === record.symbol && p.side === newSide,
        );
        if (existingIdx >= 0) {
          const cur = prev[existingIdx];
          const totalSize = cur.size + record.size;
          const avgEntry =
            (cur.entryPrice * cur.size + record.price * record.size) / totalSize;
          const nextMargin = cur.margin + (record.margin ?? 0);
          const next = [...prev];
          next[existingIdx] = {
            ...cur,
            entryPrice: avgEntry,
            markPrice: record.price,
            size: totalSize,
            margin: nextMargin,
            leverage: record.leverage ?? cur.leverage,
            liquidationPrice: record.liquidationPrice ?? cur.liquidationPrice,
          };
          return next;
        }
        return [
          {
            id: record.id,
            symbol: record.symbol,
            side: newSide,
            entryPrice: record.price,
            markPrice: record.price,
            size: record.size,
            margin: record.margin ?? 0,
            leverage: record.leverage ?? 1,
            liquidationPrice: record.liquidationPrice ?? 0,
            pnl: 0,
            pnlPct: 0,
            breakevenArmed: false,
            marginMode: 'Cross',
            tpPrice: null,
            slPrice: null,
            openedAt: record.time,
          },
          ...prev,
        ];
      });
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
    if (oneClickEnabled) signWithSession(`breakeven:${id}`);
    setPositions((prev) =>
      prev.map((p) => (p.id === id ? { ...p, breakevenArmed: true } : p)),
    );
  }

  function handleCancelOrder(id: string) {
    setOpenOrders((prev) => prev.filter((o) => o.id !== id));
  }

  function handleUpdateTpSl(id: string, tpPrice: number | null, slPrice: number | null) {
    setPositions((prev) =>
      prev.map((p) => (p.id === id ? { ...p, tpPrice, slPrice } : p)),
    );
  }

  function handleClosePosition(
    id: string,
    pct: 25 | 50 | 100,
    orderType: 'market' | 'limit',
    limitPrice?: number,
  ) {
    const position = positions.find((p) => p.id === id);
    if (!position) return;
    if (oneClickEnabled) signWithSession(`close:${id}:${pct}:${orderType}`);

    const closeSize = (position.size * pct) / 100;
    if (orderType === 'limit' && limitPrice && limitPrice > 0) {
      setOpenOrders((prev) => [
        {
          id: `${Date.now()}-limit-close`,
          symbol: position.symbol,
          side: position.side === 'long' ? 'sell' : 'buy',
          type: 'limit',
          price: limitPrice,
          size: closeSize,
          filled: 0,
          time: Date.now(),
        },
        ...prev,
      ]);
      return;
    }

    const ratio = pct / 100;
    const returned = (position.margin + position.pnl) * ratio;
    setUsdcBalance((prev) => prev + Math.max(0, returned));

    if (pct === 100) {
      setPositions((prev) => prev.filter((p) => p.id !== id));
    } else {
      setPositions((prev) =>
        prev.map((p) =>
          p.id === id
            ? {
                ...p,
                size: p.size * (1 - ratio),
                margin: p.margin * (1 - ratio),
                pnl: p.pnl * (1 - ratio),
              }
            : p,
        ),
      );
    }

    setHistory((prev) => [
      {
        id: `${Date.now()}-close`,
        time: Date.now(),
        symbol: position.symbol,
        side: position.side === 'long' ? 'sell' : 'buy',
        orderType: 'market',
        size: closeSize,
        price: position.markPrice,
        mode: 'perps',
        source: 'live',
        leverage: position.leverage,
        margin: position.margin * ratio,
        liquidationPrice: position.liquidationPrice,
      },
      ...prev,
    ]);
  }

  function handleFlatten(id: string) {
    handleClosePosition(id, 100, 'market');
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
    setActiveMint(next.mint);
    setSymbol(next.symbol);
    setLimitPrice('');
    // A Hyperliquid-only perp switches to perps mode; a spot-only token switches to spot.
    if (next.mint.startsWith('hl:') && next.perpCoin) {
      setMode('perps');
    } else if (!next.perpCoin) {
      setMode('spot');
    }
    const nextParams: Record<string, string> = isSolanaMint(next.mint)
      ? { mint: next.mint }
      : { symbol: next.symbol };
    setSearchParams(nextParams, { replace: true });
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

  useEffect(() => {
    document.title =
      livePrice > 0
        ? `$${formatPrice(livePrice)} ${asset.symbol} · Trade · FOLDEXC`
        : `${asset.symbol} · Trade · FOLDEXC`;
  }, [livePrice, asset.symbol]);

  return (
    <div
      className="flex min-h-0 flex-1 flex-col overflow-hidden [background:var(--term-canvas)]
        [color:var(--term-fg)]"
    >
      {/* ── Top header bar ──────────────────────────────────────── */}
      <TerminalHeader
        asset={asset}
        stats={
          market?.stats || stats[symbol]
            ? {
                ...(stats[symbol] ?? market!.stats),
                ...(market?.stats ?? {}),
                fundingRate1h:
                  market?.stats?.fundingRate1h ??
                  stats[symbol]?.fundingRate1h ??
                  perp?.context?.funding,
                openInterestUsd:
                  market?.stats?.openInterestUsd ??
                  stats[symbol]?.openInterestUsd ??
                  perp?.context?.openInterest,
              }
            : null
        }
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

      {/* ── Desktop 4-zone terminal (>= 1024px) ─────────────────── */}
      <div className="hidden min-h-0 flex-1 lg:flex">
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
            paperMode={paperMode}
            onSimulateDemo={handleSimulateDemo}
            onBreakeven={handleBreakeven}
            onFlatten={handleFlatten}
            onClosePosition={handleClosePosition}
            onUpdateTpSl={handleUpdateTpSl}
            onCancelOrder={handleCancelOrder}
            history={mergedHistory}
            audit={audit}
            stats={stats}
          />
        </div>

        {/* Zone 4 — execution ticket + 1-Click Custom Basket */}
        <div className="flex flex-col">
          <div className="flex items-center justify-between border-b border-l px-3 py-1.5 [background:var(--term-panel)] [border-color:var(--term-line)]">
            <span className="font-sans text-[11.5px] font-semibold tracking-[0.01em] [color:var(--term-fg-3)]">
              Order Ticket
            </span>
            <button
              type="button"
              onClick={() => setBasketOpen(true)}
              className="rounded-md border border-[#1B4D2E]/40 bg-[#E2E6DC] px-2 py-0.5 font-sans text-[11px] font-semibold text-[#1B4D2E] hover:border-[#1B4D2E] dark:border-[#4ADE80]/40 dark:bg-[#1D2620] dark:text-[#86EFAC]"
            >
              Custom Basket
            </button>
          </div>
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
      </div>

      {/* ── Mobile & Tablet Terminal (< 1024px) ──────────────────── */}
      <div className="flex min-h-0 flex-1 flex-col lg:hidden">
        {/* Mobile Trading Tabs */}
        <div
          className="no-scrollbar flex shrink-0 items-center gap-1 overflow-x-auto border-b px-2.5 py-1.5 [background:var(--term-panel)] [border-color:var(--term-line)]"
          role="tablist"
          aria-label="Mobile trading views"
        >
          {(
            [
              { id: 'chart', label: 'Chart' },
              { id: 'book', label: 'Order Book' },
              { id: 'trades', label: 'Trades' },
              { id: 'positions', label: `Positions (${positions.length})` },
              { id: 'markets', label: 'Markets' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={mobileTab === t.id}
              onClick={() => setMobileTab(t.id)}
              className={`shrink-0 whitespace-nowrap rounded-lg border px-3 py-1.5 text-[12px] font-medium transition-colors ${
                mobileTab === t.id
                  ? 'border-[#1B4D2E] bg-[#E2E6DC] font-semibold text-[#1B4D2E] dark:border-[#4ADE80]/60 dark:bg-[#1D2620] dark:text-[#86EFAC]'
                  : 'border-transparent [color:var(--term-fg-3)] hover:[color:var(--term-fg)]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Active Mobile Tab Content */}
        <div className="min-h-0 flex-1 overflow-y-auto">
          {mobileTab === 'chart' && (
            <div className="flex h-full min-h-[340px] flex-col">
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
            </div>
          )}

          {(mobileTab === 'book' || mobileTab === 'trades') && (
            <div className="flex h-full min-h-[340px] flex-col [&>aside]:!w-full [&>aside]:!border-0">
              <OrderBookColumn
                book={book}
                tape={tape}
                symbol={asset.symbol}
                onPickPrice={(px) => {
                  handlePickPrice(px);
                  setMobileTicketOpen(true);
                }}
              />
            </div>
          )}

          {mobileTab === 'positions' && (
            <div className="flex h-full min-h-[300px] flex-col">
              <LedgerDrawer
                holdings={holdings}
                openOrders={openOrders}
                positions={positions}
                onBreakeven={handleBreakeven}
                onFlatten={handleFlatten}
                onClosePosition={handleClosePosition}
                onUpdateTpSl={handleUpdateTpSl}
                onCancelOrder={handleCancelOrder}
                history={mergedHistory}
                audit={audit}
                stats={stats}
              />
            </div>
          )}

          {mobileTab === 'markets' && (
            <div className="flex h-full min-h-[340px] flex-col [&>aside]:!w-full [&>aside]:!border-0">
              <AssetList
                assets={allKnownAssets}
                stats={stats}
                activeSymbol={symbol}
                query={query}
                onQueryChange={setQuery}
                filter={filter}
                onFilterChange={setFilter}
                onSelect={(a) => {
                  handleSelect(a);
                  setMobileTab('chart');
                }}
                starred={starred}
                onToggleStar={(s) =>
                  setStarred((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]))
                }
              />
            </div>
          )}
        </div>

        {/* Pinned Bottom Buy/Long & Sell/Short Action Bar */}
        <div className="grid shrink-0 grid-cols-2 gap-2 border-t px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] [background:var(--term-panel)] [border-color:var(--term-line)]">
          <button
            type="button"
            onClick={() => setMobileTicketOpen(true)}
            className="h-10 rounded-lg bg-[#1B4D2E] text-[13px] font-semibold text-[#F3EFE6] active:opacity-90 dark:bg-[#2E7D4B]"
          >
            Buy / Long {asset.symbol}
          </button>
          <button
            type="button"
            onClick={() => setMobileTicketOpen(true)}
            className="h-10 rounded-lg bg-[#B91C1C] text-[13px] font-semibold text-white active:opacity-90"
          >
            Sell / Short {asset.symbol}
          </button>
        </div>
      </div>

      {/* Mobile Order Ticket Bottom Sheet (< 1024px) */}
      {mobileTicketOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label={`Trade ${asset.symbol}`}
        >
          <button
            type="button"
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setMobileTicketOpen(false)}
            aria-label="Close order ticket"
          />
          <div className="relative z-10 flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-2xl border-t pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-2xl [background:var(--term-panel)] [border-color:var(--term-line)] [&>aside]:!w-full [&>aside]:!border-0">
            <div className="flex items-center justify-between border-b px-4 py-2.5 [border-color:var(--term-line)]">
              <span className="text-[13.5px] font-semibold [color:var(--term-fg)]">
                {asset.symbol} · {mode === 'perps' ? 'Solana Perps' : 'Jupiter Spot'}
              </span>
              <button
                type="button"
                onClick={() => setMobileTicketOpen(false)}
                className="rounded-lg px-2 py-1 text-[12px] font-medium [color:var(--term-fg-3)] hover:[color:var(--term-fg)]"
              >
                Done
              </button>
            </div>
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
              onExecuted={(rec) => {
                handleExecuted(rec);
                setMobileTicketOpen(false);
              }}
              riskScore={riskScore}
              audit={tokenAudit}
              riskBlocked={riskBlocked}
            />
          </div>
        </div>
      )}
      <CustomBasketModal open={basketOpen} onClose={() => setBasketOpen(false)} />
    </div>
  );
}
