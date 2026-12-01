import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useFoldexcWallet } from './WalletProvider';
import { useBalance } from './BalanceProvider';
import { runChatTurn, type TurnStatus } from '../services/chatEngine';
import type { ChatAttachment, ClaudeSource, RelatedNewsItem } from '../services/claudeApi';
import { routePrompt } from '../services/aiRouter';
import type { Receipt } from '../services/workspaceApi';

/**
 * Shared AI chat session.
 *
 * The AI answer used to live inside the Chat workspace, which meant the
 * floating command bar could not show a reply — the bar could only
 * navigate away to `/`. Pulling the transcript out into a provider lets
 * the command bar run a turn and open a drawer *next to the page you
 * are on*, while the Chat workspace reads the very same transcript.
 *
 * One session, two surfaces.
 */

/** A single message in the transcript. */
export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  attachments?: ChatAttachment[];
  /** Payment card data (assistant messages only). */
  providerTitle?: string;
  providerSlug?: string;
  status?: TurnStatus | null;
  receipt?: Receipt;
  estimatedUsdc?: number;
  error?: string | null;
  busy?: boolean;
  /** True when the payload came from the live provider gateway. */
  live?: boolean;
  /** True when the 402 challenge came from a live metered gateway. */
  challengeLive?: boolean;
  /** True when the call was served by the pay.sh reference gateway. */
  reference?: boolean;
  /**
   * Which model wrote the answer, when a model did.
   *
   * `anthropic` means the operator's own key paid for it; `x402` means
   * the reader's wallet did.
   */
  claude?: {
    model: string;
    source: ClaudeSource;
  };
  /** Top matching live headlines returned alongside the answer. */
  relatedNews?: RelatedNewsItem[];
}

/** A persisted chat conversation shown in the left sidebar. */
export interface ChatSession {
  id: string;
  title: string;
  pinned?: boolean;
  updatedAt: number;
  messages: ChatMessage[];
}

interface ChatSessionContextValue {
  messages: ChatMessage[];
  /** True while a turn is running. */
  busy: boolean;
  /** Send a prompt (and optional attachments) and run a paid turn. */
  send: (prompt: string, attachments?: ChatAttachment[]) => Promise<void>;
  /** Abort the running turn. */
  stop: () => void;
  /** Clear the transcript (alias for starting a new session). */
  reset: () => void;
  /** Id of the assistant message currently streaming, if any. */
  streamingId: string | null;
  /** Pinned provider slug (from Auto-Route matrix), or undefined for smart auto-routing. */
  preferredProvider?: string;
  setPreferredProvider: (slug: string | undefined) => void;
  /** Pinned category key (from Auto-Route 6-column matrix), or undefined for smart auto-routing. */
  routeCategory?: string;
  setRouteCategory: (cat: string | undefined) => void;
  /** Persisted conversation sessions for the left sidebar. */
  sessions: ChatSession[];
  activeSessionId: string | null;
  createSession: () => void;
  selectSession: (id: string) => void;
  togglePinSession: (id: string) => void;
  renameSession: (id: string, title: string) => void;
  deleteSession: (id: string) => void;
}

const Ctx = createContext<ChatSessionContextValue | null>(null);

export function useChatSession(): ChatSessionContextValue {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useChatSession must be used inside <ChatSessionProvider>');
  return ctx;
}

/**
 * Unique message id.
 *
 * A module-level counter is not safe here: Vite's HMR re-executes this
 * module while keeping the component's hook state alive, which would
 * restart the counter and make new messages collide with old ones.
 */
function nextId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return `m${crypto.randomUUID().slice(0, 8)}`;
  }
  return `m${Math.random().toString(36).slice(2, 10)}`;
}

const SESSIONS_STORAGE_KEY = 'foldexc.chat.sessions.v1';
const ACTIVE_SESSION_KEY = 'foldexc.chat.active.v1';

function nextSessionId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return `s${crypto.randomUUID().slice(0, 8)}`;
  }
  return `s${Math.random().toString(36).slice(2, 10)}`;
}

function loadStoredSessions(): ChatSession[] {
  try {
    const raw = localStorage.getItem(SESSIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ChatSession[];
    return Array.isArray(parsed)
      ? parsed.filter((s) => s && typeof s.id === 'string' && Array.isArray(s.messages))
      : [];
  } catch {
    return [];
  }
}

function deriveSessionTitle(msgs: ChatMessage[]): string {
  const firstUser = msgs.find((m) => m.role === 'user' && m.text.trim().length > 0);
  if (!firstUser) return 'New chat';
  const clean = firstUser.text.trim().replace(/\s+/g, ' ');
  return clean.length > 48 ? `${clean.slice(0, 48)}…` : clean;
}

export function ChatSessionProvider({ children }: { children: ReactNode }) {
  const { address, connectDemo } = useFoldexcWallet();
  const { refresh: refreshBalance } = useBalance();

  const [sessions, setSessions] = useState<ChatSession[]>(loadStoredSessions);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(() => {
    try {
      const savedId = localStorage.getItem(ACTIVE_SESSION_KEY);
      const loaded = loadStoredSessions();
      if (savedId && loaded.some((s) => s.id === savedId)) return savedId;
    } catch {
      /* ignore */
    }
    return null;
  });
  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    try {
      const savedId = localStorage.getItem(ACTIVE_SESSION_KEY);
      const loaded = loadStoredSessions();
      const found = savedId ? loaded.find((s) => s.id === savedId) : undefined;
      if (found) return found.messages.map((m) => ({ ...m, busy: false }));
    } catch {
      /* ignore */
    }
    return [];
  });
  const [busy, setBusy] = useState(false);
  const [streamingId, setStreamingId] = useState<string | null>(null);
  const [preferredProvider, setPreferredProvider] = useState<string | undefined>(undefined);
  const [routeCategory, setRouteCategory] = useState<string | undefined>(undefined);
  const abortRef = useRef<AbortController | null>(null);
  /**
   * A prompt that arrived before the wallet was connected.
   *
   * The command bar is reachable from every page, so the very first
   * question a user asks often lands before they have connected a
   * wallet. Dropping it would look like the app ignored them, so it
   * is parked here and replayed the moment an address shows up.
   */
  const pendingRef = useRef<{ prompt: string; attachments?: ChatAttachment[] } | null>(null);

  const send = useCallback(
    async (rawPrompt: string, attachments?: ChatAttachment[]) => {
      const cleanPrompt = rawPrompt.trim();
      const hasAttachments = Boolean(attachments && attachments.length > 0);
      if ((!cleanPrompt && !hasAttachments) || busy) return;
      const prompt = cleanPrompt || 'Analyze the attached content.';

      if (!address) {
        // Connect the demo wallet and replay this prompt once the
        // address arrives — see the effect below.
        pendingRef.current = { prompt, attachments };
        connectDemo();
        return;
      }

      const userMsg: ChatMessage = {
        id: nextId(),
        role: 'user',
        text: cleanPrompt,
        attachments: hasAttachments ? attachments : undefined,
      };
      const assistantId = nextId();
      const estimate = routePrompt(prompt, preferredProvider, routeCategory);

      setMessages((prev) => [
        ...prev,
        userMsg,
        {
          id: assistantId,
          role: 'assistant',
          text: '',
          providerTitle: estimate.provider.title,
          providerSlug: estimate.provider.slug,
          status: null,
          estimatedUsdc: estimate.estimatedUsdc,
          busy: true,
        },
      ]);
      setBusy(true);
      setStreamingId(assistantId);

      const controller = new AbortController();
      abortRef.current = controller;

      const patch = (update: Partial<ChatMessage>) =>
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? { ...m, ...update } : m)),
        );

      try {
        const history = messages
          .filter((m) => !m.busy && m.text.trim().length > 0)
          .slice(-12)
          .map((m) => ({
            role: m.role,
            content: m.text.trim(),
          }));

        const result = await runChatTurn({
          prompt,
          address,
          preferredProvider,
          routeCategory,
          attachments,
          messages: history,
          signal: controller.signal,
          onStatus: (status) => patch({ status }),
          onDelta: (chunk) =>
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId ? { ...m, text: m.text + chunk } : m,
              ),
            ),
        });

        patch({
          text: result.answer,
          status: { phase: 'done', label: 'Settled', at: result.elapsedMs },
          receipt: result.receipt,
          live: result.live,
          challengeLive: result.challengeLive,
          reference: result.reference,
          claude: result.claude,
          relatedNews: result.relatedNews,
          busy: false,
        });
        void refreshBalance();
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') {
          patch({ busy: false, status: { phase: 'error', label: 'Stopped', at: 0 } });
        } else {
          patch({
            busy: false,
            error: err instanceof Error ? err.message : 'Something went wrong',
            status: { phase: 'error', label: 'Failed', at: 0 },
          });
        }
      } finally {
        setBusy(false);
        setStreamingId(null);
        abortRef.current = null;
      }
    },
    [address, busy, connectDemo, messages, preferredProvider, refreshBalance, routeCategory],
  );

  const stop = useCallback(() => abortRef.current?.abort(), []);

  /* ── Replay a prompt that waited for the wallet ──────────────── */
  useEffect(() => {
    if (!address || !pendingRef.current || busy) return;
    const pending = pendingRef.current;
    pendingRef.current = null;
    void send(pending.prompt, pending.attachments);
  }, [address, busy, send]);

  /* ── Sync active transcript into persisted sessions ─────────── */
  useEffect(() => {
    if (messages.length === 0) return;
    if (!activeSessionId) {
      const newId = nextSessionId();
      const created: ChatSession = {
        id: newId,
        title: deriveSessionTitle(messages),
        pinned: false,
        updatedAt: Date.now(),
        messages,
      };
      setActiveSessionId(newId);
      setSessions((prev) => [created, ...prev.filter((s) => s.id !== newId)]);
      return;
    }
    setSessions((prev) => {
      const exists = prev.some((s) => s.id === activeSessionId);
      if (!exists) {
        return [
          {
            id: activeSessionId,
            title: deriveSessionTitle(messages),
            pinned: false,
            updatedAt: Date.now(),
            messages,
          },
          ...prev,
        ];
      }
      return prev.map((s) =>
        s.id === activeSessionId
          ? {
              ...s,
              title: s.title === 'New chat' ? deriveSessionTitle(messages) : s.title,
              updatedAt: Date.now(),
              messages,
            }
          : s,
      );
    });
  }, [messages, activeSessionId]);

  useEffect(() => {
    try {
      const slim = sessions.slice(0, 40).map((s) => ({
        ...s,
        messages: s.messages.map((m) => ({
          ...m,
          busy: false,
          attachments: m.attachments?.map((a) =>
            a.kind === 'image' ? { ...a, data: '' } : a,
          ),
        })),
      }));
      localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(slim));
    } catch {
      /* storage full or unavailable */
    }
  }, [sessions]);

  useEffect(() => {
    try {
      if (activeSessionId) {
        localStorage.setItem(ACTIVE_SESSION_KEY, activeSessionId);
      } else {
        localStorage.removeItem(ACTIVE_SESSION_KEY);
      }
    } catch {
      /* ignore */
    }
  }, [activeSessionId]);

  const createSession = useCallback(() => {
    abortRef.current?.abort();
    pendingRef.current = null;
    setBusy(false);
    setStreamingId(null);
    setActiveSessionId(null);
    setMessages([]);
  }, []);

  const selectSession = useCallback(
    (id: string) => {
      const target = sessions.find((s) => s.id === id);
      if (!target) return;
      abortRef.current?.abort();
      pendingRef.current = null;
      setBusy(false);
      setStreamingId(null);
      setActiveSessionId(id);
      setMessages(target.messages.map((m) => ({ ...m, busy: false })));
    },
    [sessions],
  );

  const togglePinSession = useCallback((id: string) => {
    setSessions((prev) =>
      prev.map((s) => (s.id === id ? { ...s, pinned: !s.pinned } : s)),
    );
  }, []);

  const renameSession = useCallback((id: string, title: string) => {
    const clean = title.trim();
    if (!clean) return;
    setSessions((prev) =>
      prev.map((s) => (s.id === id ? { ...s, title: clean } : s)),
    );
  }, []);

  const deleteSession = useCallback(
    (id: string) => {
      setSessions((prev) => prev.filter((s) => s.id !== id));
      if (activeSessionId === id) {
        abortRef.current?.abort();
        pendingRef.current = null;
        setBusy(false);
        setStreamingId(null);
        setActiveSessionId(null);
        setMessages([]);
      }
    },
    [activeSessionId],
  );

  const reset = useCallback(() => {
    createSession();
  }, [createSession]);

  const value = useMemo<ChatSessionContextValue>(
    () => ({
      messages,
      busy,
      send,
      stop,
      reset,
      streamingId,
      preferredProvider,
      setPreferredProvider,
      routeCategory,
      setRouteCategory,
      sessions,
      activeSessionId,
      createSession,
      selectSession,
      togglePinSession,
      renameSession,
      deleteSession,
    }),
    [
      messages,
      busy,
      send,
      stop,
      reset,
      streamingId,
      preferredProvider,
      routeCategory,
      sessions,
      activeSessionId,
      createSession,
      selectSession,
      togglePinSession,
      renameSession,
      deleteSession,
    ],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
