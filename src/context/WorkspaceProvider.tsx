import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { TokenSeedData } from '../services/tokenDetail';
import { getAppUrl, isAppSubdomain, isLocalOrPreviewHost } from '../utils/domains';

/**
 * Workspace state — the four surfaces of the FOLDEXC trading station.
 *
 * The switcher lives at the top of the shell so switching context never
 * requires a page navigation. Each workspace also has its own route, so
 * the active one is linkable and the browser back button works.
 *
 * `split` lets two workspaces sit side by side — the common case is AI
 * Chat next to Markets while a position is being sized.
 */
export type WorkspaceId = 'chat' | 'news' | 'markets' | 'explore' | 'trade' | 'predictions';

export const WORKSPACES: Array<{
  id: WorkspaceId;
  label: string;
  description: string;
  /** Route the workspace lives on. */
  path: string;
}> = [
  {
    id: 'chat',
    label: 'AI Chat',
    description: 'Ask anything — metered APIs, paid per call in USDC',
    path: '/app',
  },
  {
    id: 'news',
    label: 'News',
    description: 'Live Solana & global crypto market newswire',
    path: '/news',
  },
  {
    id: 'markets',
    label: 'Markets',
    description: 'Global market cap, Fear & Greed, liquidations, movers',
    path: '/markets',
  },
  {
    id: 'explore',
    label: 'Explore',
    description: 'Browse assets, tokenized equities and the API catalog',
    path: '/explore',
  },
  {
    id: 'trade',
    label: 'Trade & Wallet',
    description: 'Solana Perps (Drift & Jupiter), Safe Swap & wallet screening',
    path: '/trade',
  },
  {
    id: 'predictions',
    label: 'Predictions',
    description: 'Solana-native prediction markets (Drift BET, Jupiter Predict, Triad)',
    path: '/predictions',
  },
];

/** Map a pathname to its workspace id. */
export function workspaceFromPath(pathname: string): WorkspaceId | null {
  if (pathname === '/news' || pathname.startsWith('/news/')) return 'news';
  if (pathname === '/markets' || pathname.startsWith('/markets/')) return 'markets';
  if (pathname === '/explore' || pathname.startsWith('/explore/')) return 'explore';
  if (pathname === '/trade' || pathname.startsWith('/trade/')) return 'trade';
  if (pathname === '/predictions' || pathname.startsWith('/predictions/')) return 'predictions';
  if (pathname === '/app' || pathname.startsWith('/app/') || pathname.startsWith('/chat')) return 'chat';
  if (pathname === '/' && isAppSubdomain()) return 'chat';
  return null;
}

interface WorkspaceContextValue {
  workspace: WorkspaceId;
  setWorkspace: (id: WorkspaceId) => void;
  /** The workspace shown in the right pane when split view is active. */
  splitWorkspace: WorkspaceId;
  setSplitWorkspace: (id: WorkspaceId) => void;
  /** True when two workspaces share the screen. */
  split: boolean;
  toggleSplit: () => void;
  /**
   * A prompt handed over from another workspace (e.g. "Ask AI" on a news
   * item). The chat workspace consumes and clears it.
   */
  handoffPrompt: string | null;
  sendToChat: (prompt: string) => void;
  clearHandoff: () => void;
  /** Chat history shared between the sidebar and the chat canvas. */
  recentPrompts: string[];
  pushRecent: (prompt: string) => void;
  clearRecents: () => void;
  /**
   * A pending trade pair handed from a market or news row, e.g. "SOL".
   * The Trade workspace consumes and clears it.
   */
  handoffSymbol: string | null;
  sendToTrade: (symbol: string, mint?: string) => void;
  clearSymbolHandoff: () => void;
  /**
   * The token whose detail modal is open, or `null` when it is closed.
   * Every coin click in the app — ticker tape, watchlist, news pills,
   * heatmap, movers, liquidations — opens this one modal.
   */
  tokenModalSymbol: string | null;
  tokenModalSeed: TokenSeedData | null;
  openTokenModal: (symbol: string, initialData?: TokenSeedData) => void;
  closeTokenModal: () => void;
  /**
   * A symbol the news feed should be filtered by. Set when the user
   * presses "Filter the newswire by {SYMBOL}" in the token modal.
   */
  newsFilterSymbol: string | null;
  setNewsFilterSymbol: (symbol: string | null) => void;
  /**
   * Switch to the News workspace and filter the feed by a symbol.
   */
  filterNewsBySymbol: (symbol: string) => void;
}

const Ctx = createContext<WorkspaceContextValue | null>(null);

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useWorkspace must be used inside <WorkspaceProvider>');
  return ctx;
}

const RECENTS_KEY = 'foldexc-recents';

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [handoffPrompt, setHandoffPrompt] = useState<string | null>(null);
  const [handoffSymbol, setHandoffSymbol] = useState<string | null>(null);
  const [tokenModalSymbol, setTokenModalSymbol] = useState<string | null>(null);
  const [tokenModalSeed, setTokenModalSeed] = useState<TokenSeedData | null>(null);
  const [newsFilterSymbol, setNewsFilterSymbol] = useState<string | null>(null);
  const [split, setSplit] = useState(false);
  const [splitWorkspace, setSplitWorkspace] = useState<WorkspaceId>('markets');
  const [recentPrompts, setRecentPrompts] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(RECENTS_KEY);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    localStorage.setItem(RECENTS_KEY, JSON.stringify(recentPrompts));
  }, [recentPrompts]);

  /** The workspace the URL currently points at. */
  const workspace = useMemo(
    () => workspaceFromPath(location.pathname) ?? 'chat',
    [location.pathname],
  );

  const setWorkspace = useCallback(
    (id: WorkspaceId) => {
      const target = WORKSPACES.find((w) => w.id === id);
      if (!target) return;
      if (workspaceFromPath(location.pathname) !== id) {
        navigate(target.path);
      }
    },
    [location.pathname, navigate],
  );

  const sendToChat = useCallback(
    (prompt: string) => {
      const trimmed = prompt.trim();
      if (!isLocalOrPreviewHost() && !isAppSubdomain() && typeof window !== 'undefined') {
        const target = trimmed
          ? `${getAppUrl('/chat')}?q=${encodeURIComponent(trimmed)}`
          : getAppUrl('/chat');
        window.location.assign(target);
        return;
      }
      setHandoffPrompt(prompt);
      navigate('/chat');
    },
    [navigate],
  );

  const clearHandoff = useCallback(() => setHandoffPrompt(null), []);

  const sendToTrade = useCallback(
    (symbol: string, mint?: string) => {
      const clean = symbol.trim().toUpperCase();
      if (!clean) return;
      setHandoffSymbol(clean);
      const qs = new URLSearchParams({ symbol: clean });
      if (mint && !mint.startsWith('pred:') && !mint.startsWith('hl:')) {
        qs.set('mint', mint);
      }
      navigate(`/trade?${qs.toString()}`);
    },
    [navigate],
  );

  const clearSymbolHandoff = useCallback(() => setHandoffSymbol(null), []);

  const openTokenModal = useCallback((symbol: string, initialData?: TokenSeedData) => {
    const trimmed = symbol.trim();
    if (!trimmed) return;
    const isMint = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(trimmed);
    setTokenModalSymbol(isMint ? trimmed : trimmed.toUpperCase());
    setTokenModalSeed(initialData ?? null);
  }, []);

  const closeTokenModal = useCallback(() => {
    setTokenModalSymbol(null);
    setTokenModalSeed(null);
  }, []);

  /**
   * Filter the newswire by a token.
   *
   * The filter lives in the provider rather than in the News page
   * because the modal — which lives outside the News page — is what
   * triggers it.
   */
  const filterNewsBySymbol = useCallback(
    (symbol: string) => {
      const clean = symbol.trim().toUpperCase();
      setNewsFilterSymbol(clean || null);
      if (workspaceFromPath(location.pathname) !== 'news') {
        navigate('/news');
      }
    },
    [location.pathname, navigate],
  );

  const pushRecent = useCallback((prompt: string) => {
    const trimmed = prompt.trim();
    if (!trimmed) return;
    setRecentPrompts((prev) => [trimmed, ...prev.filter((p) => p !== trimmed)].slice(0, 12));
  }, []);

  const clearRecents = useCallback(() => setRecentPrompts([]), []);

  /**
   * Toggling split on while the current workspace is already the split
   * pane would show the same page twice, so the pane moves to a
   * different workspace.
   */
  const toggleSplit = useCallback(() => {
    setSplit((on) => {
      if (on) return false;
      setSplitWorkspace((cur) => (cur === workspace ? 'markets' : cur));
      return true;
    });
  }, [workspace]);

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      workspace,
      setWorkspace,
      splitWorkspace,
      setSplitWorkspace,
      split,
      toggleSplit,
      handoffPrompt,
      sendToChat,
      clearHandoff,
      recentPrompts,
      pushRecent,
      clearRecents,
      handoffSymbol,
      sendToTrade,
      clearSymbolHandoff,
      tokenModalSymbol,
      tokenModalSeed,
      openTokenModal,
      closeTokenModal,
      newsFilterSymbol,
      setNewsFilterSymbol,
      filterNewsBySymbol,
    }),
    [
      workspace,
      setWorkspace,
      splitWorkspace,
      split,
      toggleSplit,
      handoffPrompt,
      sendToChat,
      clearHandoff,
      recentPrompts,
      pushRecent,
      clearRecents,
      handoffSymbol,
      sendToTrade,
      clearSymbolHandoff,
      tokenModalSymbol,
      tokenModalSeed,
      openTokenModal,
      closeTokenModal,
      newsFilterSymbol,
      filterNewsBySymbol,
    ],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
