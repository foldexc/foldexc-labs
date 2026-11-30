import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Connection, PublicKey, Transaction } from '@solana/web3.js';
import {
  ConnectionProvider,
  WalletProvider,
  useWallet,
} from '@solana/wallet-adapter-react';
import { WalletModalProvider } from '@solana/wallet-adapter-react-ui';
import { WalletAdapterNetwork } from '@solana/wallet-adapter-base';
import { SolflareWalletAdapter } from '@solana/wallet-adapter-wallets';
import '@solana/wallet-adapter-react-ui/styles.css';
import { CONFIG, DEMO_WALLET } from '../services/config';

export type WalletState = 'demo' | 'connected' | 'disconnected';

interface FoldexcWalletContextValue {
  state: WalletState;
  address: string | null;
  demo: boolean;
  demoBalances: { usdc: number; sol: number };
  connectDemo: () => void;
  disconnectDemo: () => void;
  signAndSend: (tx: Transaction) => Promise<string>;
  connection: Connection;
}
const Ctx = createContext<FoldexcWalletContextValue | null>(null);

export function useFoldexcWallet(): FoldexcWalletContextValue {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useFoldexcWallet must be used inside <WalletProvider>');
  return ctx;
}

function WalletBridge({ children }: { children: React.ReactNode }) {
  const { publicKey, signTransaction, sendTransaction, connected, disconnect } = useWallet();
  const [demo, setDemo] = useState<boolean>(() => {
    const forced = localStorage.getItem('foldexc-demo');
    if (forced === 'true') return true;
    if (forced === 'false') return false;
    return CONFIG.demoMode;
  });

  useEffect(() => {
    localStorage.setItem('foldexc-demo', String(demo));
  }, [demo]);

  // If the user connects an external Phantom/Solflare wallet, switch out of demo mode automatically.
  useEffect(() => {
    if (connected && publicKey && demo) {
      setDemo(false);
    }
  }, [connected, publicKey, demo]);

  const signAndSend = useCallback(
    async (tx: Transaction) => {
      if (demo) {
        const sig = 'demo-' + Math.random().toString(36).slice(2, 10);
        return sig;
      }
      if (!signTransaction) throw new Error('The wallet is not ready to sign transactions.');
      const signed = await signTransaction(tx);
      const conn = new Connection(CONFIG.rpcUrl, 'confirmed');
      return conn.sendRawTransaction(signed.serialize(), { skipPreflight: true });
    },
    [demo, signTransaction],
  );

  const value = useMemo<FoldexcWalletContextValue>(() => {
    const isConnected = connected && !!publicKey;
    const address = demo ? DEMO_WALLET.address : isConnected ? publicKey!.toBase58() : null;
    return {
      state: demo ? 'demo' : isConnected ? 'connected' : 'disconnected',
      address,
      demo,
      demoBalances: { usdc: DEMO_WALLET.usdc, sol: DEMO_WALLET.sol },
      connectDemo: () => setDemo(true),
      disconnectDemo: () => {
        setDemo(false);
        try {
          disconnect();
        } catch {
          /* ignore */
        }
      },
      signAndSend,
      connection: new Connection(CONFIG.rpcUrl, 'confirmed'),
    };
  }, [connected, publicKey, demo, signAndSend, disconnect]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function FoldexcWalletProvider({ children }: { children: React.ReactNode }) {
  const network = CONFIG.network === 'mainnet-beta' ? WalletAdapterNetwork.Mainnet : WalletAdapterNetwork.Devnet;

  const wallets = useMemo(
    () => [
      // Phantom is deliberately absent: `@solana/wallet-adapter-react`
      // auto-registers every Wallet Standard wallet, and Phantom is
      // already reachable that way. Listing it again here made the
      // wallet modal show two identical "Phantom" entries and logged a
      // duplicate-registration warning.
      new SolflareWalletAdapter({ network }),
    ],
    [network],
  );

  return (
    <ConnectionProvider endpoint={CONFIG.rpcUrl}>
      <WalletProvider wallets={wallets} autoConnect>
        <WalletModalProvider>
          <WalletBridge>{children}</WalletBridge>
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}

export { PublicKey };
