import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Compass, Flame, Newspaper, ShieldCheck, Sparkles, Trash2 } from 'lucide-react';
import { Composer } from '../components/Composer';
import { RouteBadge } from '../components/RouteBadge';
import { useWorkspace } from '../context/WorkspaceProvider';
import { useSmoneyWallet } from '../context/WalletProvider';
import { useChatSession } from '../context/ChatSessionProvider';
import { TOTAL_PROVIDERS } from '../data/payshCatalog';

/**
 * The AI Chat workspace.
 *
 * The transcript and the payment flow live in `ChatSessionProvider`, so
 * the floating command bar and this page share one conversation. This
 * component is only the *full* surface: the big composer, the slash
 * menu and the complete transcript.
 */

/**
 * The four onboarding tasks.
 *
 * An empty chat box is a bad first impression: a new user has no idea
 * what the product is for. Four coloured, icon-bearing tiles give them
 * a way in — one click runs a real paid API call, so the value is
 * obvious before any setup.
 */
const TASK_TILES = [
  {
    id: 'hyperliquid',
    icon: Flame,
    title: 'Hyperliquid Perps & Liquidations',
    body: 'Live BTC, ETH, SOL & HYPE funding rates and top liquidations',
    prompt: 'Analyze Hyperliquid BTC/ETH/SOL/HYPE funding & top liquidations',
    provider: 'hyperliquid/funding-liq',
    cost: '$0.015',
    accent: 'from-emerald-500/12 to-emerald-500/0 text-emerald-600 dark:text-emerald-400',
    ring: 'group-hover:border-emerald-500/40',
  },
  {
    id: 'safety',
    icon: ShieldCheck,
    title: 'Jupiter Pre-Trade Safety',
    body: 'Mint authority, LP lock & organic score for SOL and NVDAx',
    prompt: 'Scan SOL & NVDAx pre-trade safety via Jupiter Audit',
    provider: 'jupiter/audit',
    cost: '$0.011',
    accent: 'from-blue-500/12 to-blue-500/0 text-blue-600 dark:text-blue-400',
    ring: 'group-hover:border-blue-500/40',
  },
  {
    id: 'news',
    icon: Newspaper,
    title: 'Breaking Binance & TradFi News',
    body: 'Latest market-moving headlines and affected tickers',
    prompt: 'Summarize breaking Binance & TradFi headlines',
    provider: 'eqn/news',
    cost: '$0.010',
    accent: 'from-violet-500/12 to-violet-500/0 text-violet-600 dark:text-violet-400',
    ring: 'group-hover:border-violet-500/40',
  },
  {
    id: 'explore',
    icon: Compass,
    title: 'Solana App & DEX Inflows',
    body: 'Top Solana DEX pools, volume leaders and active pay.sh APIs',
    prompt: 'Show top Solana app inflows on Explore',
    provider: 'dexscreener/solana',
    cost: '$0.008',
    accent: 'from-amber-500/12 to-amber-500/0 text-amber-600 dark:text-amber-400',
    ring: 'group-hover:border-amber-500/40',
  },
] as const;

export default function ChatWorkspace() {
  const { handoffPrompt, clearHandoff, pushRecent, recentPrompts, clearRecents, sendToChat } =
    useWorkspace();
  const { address, state, connectDemo } = useSmoneyWallet();
  const { messages, busy, send, stop, reset } = useChatSession();
  const [input, setInput] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);

  /* ── Incoming prompt from another workspace ──────────────────── */
  useEffect(() => {
    if (handoffPrompt === null) return;
    if (handoffPrompt.trim()) {
      // The handoff is a complete request, so it runs on arrival —
      // "Ask AI" on a news row should not need a second click.
      pushRecent(handoffPrompt);
      void send(handoffPrompt);
    } else {
      // Empty string = "New chat" — clear the transcript.
      reset();
    }
    clearHandoff();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handoffPrompt, clearHandoff]);

  /* ── Keep the transcript pinned to the bottom ─────────────────── */
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messages]);

  const empty = messages.length === 0;

  const greeting = useMemo(() => {
    if (state === 'disconnected') {
      return 'Connect a wallet to start answering, billed per call.';
    }
    return 'Ask anything. Pay per call in USDC.';
  }, [state]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* ── Transcript ─────────────────────────────────────────── */}
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
        {empty ? (
          /* ── Empty state ──────────────────────────────────────── */
          <div className="mx-auto flex min-h-full max-w-3xl flex-col items-center justify-center px-4 py-10">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-[var(--accent-blue)] to-[var(--accent-emerald)] shadow-sm">
              <Sparkles className="h-5 w-5 text-white" aria-hidden="true" />
            </div>

            <h1 className="mt-6 text-center font-display text-[28px] font-semibold leading-tight text-[var(--text-primary)]">
              {greeting}
            </h1>
            <p className="mt-3 max-w-lg text-center text-sm leading-relaxed text-[var(--text-secondary)]">
              {TOTAL_PROVIDERS} metered APIs from independent providers — one clear
              price, paid per call in USDC on Solana. No API key, no subscription.
            </p>

            {/* Task tiles — the four ways in */}
            <ul className="mt-8 grid w-full gap-3 sm:grid-cols-2">
              {TASK_TILES.map((t) => {
                const Icon = t.icon;
                return (
                  <li key={t.id}>
                    <button
                      onClick={() => {
                        pushRecent(t.prompt);
                        void send(t.prompt);
                      }}
                      className={`card-interactive group flex h-full w-full items-start gap-3 p-3.5 text-left ${t.ring}`}
                    >
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br ${t.accent}`}
                      >
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13px] font-semibold text-[var(--text-primary)]">
                          {t.title}
                        </span>
                        <span className="mt-0.5 block text-xs leading-relaxed text-[var(--text-tertiary)]">
                          {t.body}
                        </span>
                        <span className="mt-1.5 flex items-center gap-1.5">
                          <span className="font-mono text-[10px] text-[var(--text-quaternary)]">
                            {t.cost}
                          </span>
                          <ArrowUpRight
                            className="h-3 w-3 text-[var(--text-quaternary)] transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[var(--text-secondary)]"
                            aria-hidden="true"
                          />
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>

            {/* Recents — the history that used to live in the left rail */}
            {recentPrompts.length > 0 && (
              <div className="mt-8 w-full">
                <div className="mb-2 flex items-center justify-between px-1">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[var(--text-quaternary)]">
                    Recents
                  </span>
                  <button
                    type="button"
                    onClick={clearRecents}
                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11.5px] font-medium text-[var(--text-tertiary)] transition hover:bg-[var(--surface-sunken)] hover:text-[var(--text-primary)]"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                    Clear
                  </button>
                </div>
                <ul className="grid gap-1.5 sm:grid-cols-2">
                  {recentPrompts.slice(0, 6).map((p, i) => (
                    <li key={`${p}-${i}`}>
                      <button
                        type="button"
                        onClick={() => sendToChat(p)}
                        className="w-full truncate rounded-lg border border-[var(--surface-line)] bg-[var(--surface-card)] px-3 py-2 text-left text-[12.5px] text-[var(--text-secondary)] transition hover:border-[var(--surface-line-strong)] hover:text-[var(--text-primary)]"
                        title={p}
                      >
                        {p}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Composer sits in the middle of the empty canvas */}
            <div className="mt-8 w-full">
              <Composer
                value={input}
                onChange={setInput}
                onSubmit={() => {
                  const prompt = input.trim();
                  if (!prompt) return;
                  setInput('');
                  pushRecent(prompt);
                  void send(prompt);
                }}
                busy={busy}
                onStop={stop}
                placeholder="Or ask any question..."
              />
            </div>
          </div>
        ) : (
          /* ── Conversation ─────────────────────────────────────── */
          <div className="mx-auto w-full max-w-3xl px-4 py-8">
            <ul className="space-y-8">
              {messages.map((m) =>
                m.role === 'user' ? (
                  <li key={m.id} className="flex justify-end">
                    {/* User bubble — high-contrast slate fill with crisp
                        white text in both themes. Never dark text on a
                        dark background. */}
                    <div className="chat-bubble-user shadow-sm">{m.text}</div>
                  </li>
                ) : (
                  <li key={m.id} className="space-y-3">
                    <RouteBadge
                      providerTitle={m.providerTitle ?? 'Routing...'}
                      providerSlug={m.providerSlug ?? ''}
                      status={m.status ?? null}
                      receipt={m.receipt}
                      busy={m.busy}
                      error={m.error}
                      estimatedUsdc={m.estimatedUsdc}
                      live={m.live ?? true}
                      challengeLive={m.challengeLive ?? true}
                      reference={m.reference ?? false}
                      claude={m.claude}
                    />

                    {m.text && (
                      <div className="prose-chat whitespace-pre-wrap text-[15px] leading-relaxed text-[var(--text-secondary)]">
                        {m.text}
                      </div>
                    )}

                    {m.busy && !m.text && (
                      <div className="flex items-center gap-2 text-sm text-[var(--text-tertiary)]">
                        <span className="flex gap-1" aria-hidden="true">
                          <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--accent-blue)] [animation-delay:-0.2s]" />
                          <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--accent-blue)] [animation-delay:-0.1s]" />
                          <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--accent-blue)]" />
                        </span>
                        {m.status?.label ?? 'Working...'}
                      </div>
                    )}
                  </li>
                ),
              )}
            </ul>
          </div>
        )}
      </div>

      {/* ── Composer (conversation view) ─────────────────────────── */}
      {!empty && (
        <div className="sticky bottom-0 z-20 border-t border-[var(--surface-line)] bg-[var(--surface-canvas)]/90 px-4 py-3 backdrop-blur-xl">
          <div className="mx-auto max-w-3xl">
            <Composer
              value={input}
              onChange={setInput}
              onSubmit={() => {
                const prompt = input.trim();
                if (!prompt) return;
                setInput('');
                pushRecent(prompt);
                void send(prompt);
              }}
              busy={busy}
              onStop={stop}
              hideHint
            />
          </div>
        </div>
      )}
    </div>
  );
}
