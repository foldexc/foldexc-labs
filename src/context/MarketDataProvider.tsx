import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  fetchMarkets,
  nativeCrypto,
  type MarketCoin,
  type MarketSnapshot,
} from '../services/eqnNews';

/**
 * Shared market snapshot.
 *
 * The watchlist in the left rail, the ticker tape under the top bar and
 * the live-pulse column on the right all want the same coin prices.
 * Polling eqn.news three times for one screen is wasteful and makes the
 * numbers disagree for a few seconds, so one provider owns the fetch
 * and everybody reads from it.
 */

interface MarketDataContextValue {
  /** The full snapshot, or null before the first load. */
  snapshot: MarketSnapshot | null;
  /** Coins indexed by symbol for O(1) lookup. */
  bySymbol: Map<string, MarketCoin>;
  /** Top-cap native crypto, used by the heatmap and movers. */
  native: MarketCoin[];
  /** True while the first load is in flight. */
  loading: boolean;
  /** Error message from the last fetch. */
  error: string | null;
  /** Re-fetch now. */
  refresh: () => Promise<void>;
}

const Ctx = createContext<MarketDataContextValue | null>(null);

export function useMarketData(): MarketDataContextValue {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useMarketData must be used inside <MarketDataProvider>');
  return ctx;
}

/** Poll interval for the shared snapshot (3s live cadence). */
const REFRESH_MS = 3_000;

export function MarketDataProvider({ children }: { children: ReactNode }) {
  const [snapshot, setSnapshot] = useState<MarketSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const snap = await fetchMarkets();
      setSnapshot(snap);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load market data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const t = window.setInterval(() => void refresh(), REFRESH_MS);
    return () => window.clearInterval(t);
  }, [refresh]);

  const bySymbol = useMemo(() => {
    const map = new Map<string, MarketCoin>();
    for (const c of snapshot?.coins ?? []) map.set(c.symbol.toUpperCase(), c);
    return map;
  }, [snapshot]);

  const native = useMemo(() => nativeCrypto(snapshot?.coins ?? []), [snapshot]);

  const value = useMemo<MarketDataContextValue>(
    () => ({ snapshot, bySymbol, native, loading, error, refresh }),
    [snapshot, bySymbol, native, loading, error, refresh],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
