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

interface ChatSessionContextValue {
  messages: ChatMessage[];
  /** True while a turn is running. */
  busy: boolean;
  /** Send a prompt (and optional attachments) and run a paid turn. */
  send: (prompt: string, attachments?: ChatAttachment[]) => Promise<void>;
  /** Abort the running turn. */
  stop: () => void;
  /** Clear the transcript. */
  reset: () => void;
  /** Id of the assistant message currently streaming, if any. */
  streamingId: string | null;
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

export function ChatSessionProvider({ children }: { children: ReactNode }) {
  const { address, connectDemo } = useFoldexcWallet();
  const { refresh: refreshBalance } = useBalance();

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [busy, setBusy] = useState(false);
  const [streamingId, setStreamingId] = useState<string | null>(null);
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
      const estimate = routePrompt(prompt);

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
    [address, busy, connectDemo, refreshBalance],
  );

  const stop = useCallback(() => abortRef.current?.abort(), []);

  /* ── Replay a prompt that waited for the wallet ──────────────── */
  useEffect(() => {
    if (!address || !pendingRef.current || busy) return;
    const pending = pendingRef.current;
    pendingRef.current = null;
    void send(pending.prompt, pending.attachments);
  }, [address, busy, send]);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    pendingRef.current = null;
    setMessages([]);
    setStreamingId(null);
  }, []);

  const value = useMemo<ChatSessionContextValue>(
    () => ({ messages, busy, send, stop, reset, streamingId }),
    [messages, busy, send, stop, reset, streamingId],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
