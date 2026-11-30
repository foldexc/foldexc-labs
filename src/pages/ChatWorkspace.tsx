import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, Compass, FileText, Flame, Newspaper, ShieldCheck, StickyNote, Trash2 } from 'lucide-react';
import { Composer } from '../components/Composer';
import { RouteBadge } from '../components/RouteBadge';
import { FoldexcMascot } from '../components/FoldexcMascot';
import { ChatMarkdown } from '../components/ChatMarkdown';
import { CoinLogo } from '../components/CoinLogo';
import { useWorkspace } from '../context/WorkspaceProvider';
import { useMarketData } from '../context/MarketDataProvider';
import { useFoldexcWallet } from '../context/WalletProvider';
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
  const navigate = useNavigate();
  const { bySymbol } = useMarketData();
  const { handoffPrompt, clearHandoff, pushRecent, recentPrompts, clearRecents, sendToChat } =
    useWorkspace();
  const { address, state, connectDemo } = useFoldexcWallet();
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
    return 'Market intelligence, on demand.';
  }, [state]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* ── Transcript ─────────────────────────────────────────── */}
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
        {empty ? (
          /* ── Empty state ──────────────────────────────────────── */
          <div className="mx-auto flex min-h-full max-w-3xl flex-col items-center justify-center px-4 py-10">
            <div className="flex h-14 w-14 items-center justify-center rounded-[6px] border-[1.5px] border-[var(--ink-border)] bg-[var(--surface-card)] shadow-[2px_2px_0px_#181818] dark:shadow-[2px_2px_0px_#000000]">
              <FoldexcMascot size={36} />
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
                onSubmit={(atts) => {
                  const prompt = input.trim();
                  if (!prompt && (!atts || atts.length === 0)) return;
                  setInput('');
                  if (prompt) pushRecent(prompt);
                  void send(prompt, atts);
                }}
                busy={busy}
                onStop={stop}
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
                    <div className="chat-bubble-user space-y-2">
                      {m.attachments && m.attachments.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {m.attachments.map((att) =>
                            att.kind === 'image' ? (
                              <img
                                key={att.id}
                                src={att.data}
                                alt={att.name}
                                className="max-h-28 rounded-[4px] border border-white/25 object-cover"
                              />
                            ) : (
                              <span
                                key={att.id}
                                className="inline-flex items-center gap-1 rounded-[4px] border border-white/25 bg-black/20 px-2 py-0.5 font-mono text-[11px]"
                              >
                                {att.kind === 'note' ? (
                                  <StickyNote className="h-3 w-3 shrink-0" aria-hidden="true" />
                                ) : (
                                  <FileText className="h-3 w-3 shrink-0" aria-hidden="true" />
                                )}
                                <span className="max-w-[160px] truncate">{att.name}</span>
                              </span>
                            ),
                          )}
                        </div>
                      )}
                      {m.text && <div>{m.text}</div>}
                    </div>
                  </li>
                ) : (
                  <li key={m.id} className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[4px] border-[1.5px] border-[var(--ink-border)] bg-[var(--surface-card)] shadow-[1px_1px_0px_#181818] dark:shadow-[1px_1px_0px_#000000]">
                      <FoldexcMascot size={20} />
                    </span>

                    <div className="min-w-0 flex-1 space-y-2.5">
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

                      {m.text && <ChatMarkdown text={m.text} />}

                      {!m.busy && m.relatedNews && m.relatedNews.length > 0 && (
                        <div className="os-card mt-3 overflow-hidden">
                          <div className="os-header">
                            <span className="flex items-center gap-1.5 os-kicker">
                              <Newspaper className="h-3.5 w-3.5 text-[var(--text-primary)]" aria-hidden="true" />
                              Related Newswire
                            </span>
                            <button
                              type="button"
                              onClick={() => navigate('/news')}
                              className="font-mono text-[10.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline"
                            >
                              All news →
                            </button>
                          </div>
                          <ul className="divide-y divide-[var(--border-subtle)]">
                            {m.relatedNews.map((n) => (
                              <li key={n.no}>
                                <button
                                  type="button"
                                  onClick={() => navigate(`/news?story=${encodeURIComponent(n.no)}`)}
                                  className="flex w-full items-start justify-between gap-3 px-3.5 py-2.5 text-left transition hover:bg-[var(--bg-subtle)]"
                                >
                                  <div className="min-w-0 flex-1 space-y-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="rounded-[3px] border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-1.5 py-[1px] font-mono text-[9.5px] font-semibold uppercase text-[var(--text-primary)]">
                                        {n.channel}
                                      </span>
                                      {n.time > 0 && (
                                        <span className="font-mono text-[10.5px] tabular-nums text-[var(--text-muted)]">
                                          {new Date(n.time).toLocaleTimeString('en-GB', {
                                            hour: '2-digit',
                                            minute: '2-digit',
                                            hour12: false,
                                          })}
                                        </span>
                                      )}
                                      {n.coins.slice(0, 3).map((sym) => (
                                        <span
                                          key={sym}
                                          className="inline-flex items-center gap-1 rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1 py-[1px] font-mono text-[10px] font-semibold text-[var(--text-primary)]"
                                        >
                                          <CoinLogo
                                            hash={bySymbol.get(sym.toUpperCase())?.icon}
                                            symbol={sym}
                                            size={12}
                                          />
                                          {sym}
                                        </span>
                                      ))}
                                    </div>
                                    <p className="line-clamp-2 text-[12.5px] font-medium leading-[1.35] text-[var(--text-primary)]">
                                      {n.title}
                                    </p>
                                  </div>
                                  <ArrowUpRight
                                    className="mt-1 h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]"
                                    aria-hidden="true"
                                  />
                                </button>
                              </li>
                            ))}
                          </ul>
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
                    </div>
                  </li>
                ),
              )}
            </ul>
          </div>
        )}
      </div>

      {/* ── Composer (conversation view) ─────────────────────────── */}
      {!empty && (
        <div className="sticky bottom-0 z-20 border-t-[1.5px] border-[var(--ink-border)] bg-[var(--surface-canvas)] px-4 py-3">
          <div className="mx-auto max-w-3xl">
            <Composer
              value={input}
              onChange={setInput}
              onSubmit={(atts) => {
                const prompt = input.trim();
                if (!prompt && (!atts || atts.length === 0)) return;
                setInput('');
                if (prompt) pushRecent(prompt);
                void send(prompt, atts);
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
