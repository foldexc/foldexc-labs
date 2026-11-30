import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { fetchBalance, topUpBalance, type Balance } from '../services/workspaceApi';
import { useFoldexcWallet } from './WalletProvider';

interface BalanceContextValue {
  /** Current USDC balance. */
  balance: Balance | null;
  /** True while the balance is being fetched. */
  loading: boolean;
  /** Error message from the last balance request. */
  error: string | null;
  /** Demo top-up of USDC. */
  topUp: (amount?: number) => Promise<void>;
  /** Re-fetch the balance. */
  refresh: () => Promise<void>;
  /**
   * Replace the balance with a fresh snapshot.
   *
   * A swap moves the balances on the gateway, so the swap's own
   * response is the freshest snapshot — it is pushed in here rather
   * than triggering another round trip.
   */
  setBalance: (next: Balance) => void;
}

const Ctx = createContext<BalanceContextValue | null>(null);

export function useBalance(): BalanceContextValue {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useBalance must be used inside <BalanceProvider>');
  return ctx;
}

export function BalanceProvider({ children }: { children: ReactNode }) {
  const { address, state } = useFoldexcWallet();
  const [balance, setBalance] = useState<Balance | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!address) {
      setBalance(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setBalance(await fetchBalance(address));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load balance');
    } finally {
      setLoading(false);
    }
  }, [address]);

  // Reload whenever the connected wallet changes.
  useEffect(() => {
    void refresh();
  }, [refresh, state]);

  const topUp = useCallback(
    async (amount = 50) => {
      if (!address) return;
      setLoading(true);
      setError(null);
      try {
        setBalance(await topUpBalance(address, amount));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Top-up failed');
      } finally {
        setLoading(false);
      }
    },
    [address],
  );

  const value = useMemo<BalanceContextValue>(
    () => ({ balance, loading, error, topUp, refresh, setBalance }),
    [balance, loading, error, topUp, refresh],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
