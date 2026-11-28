import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Bot, CornerDownLeft, Sparkles, X } from 'lucide-react';
import { useChatSession } from '../context/ChatSessionProvider';
import { useWorkspace } from '../context/WorkspaceProvider';
import { routePrompt } from '../services/aiRouter';
import { computeFee } from '../services/fees';
import { RouteBadge } from './RouteBadge';

/**
 * The AI command bar.
 *
 * A single input that floats over every workspace. The user can type a
 * question while reading the news feed or the market board, press
 * Enter, and the answer opens in a drawer *next to* the page instead of
 * navigating away from it.
 *
 * The bar is deliberately small and calm — one line plus a send button
 * — so it never competes with the content underneath. When the user
 * needs more (slash commands, provider routing), the full composer in
 * the AI Chat workspace is one click away.
 */
export function CommandBar() {
  const { send, busy, messages, stop, reset } = useChatSession();
  const { workspace } = useWorkspace();
  const [value, setValue] = useState('');
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // The drawer follows the transcript: it opens when there is an answer
  // to show and closes when the transcript is cleared.
  const lastAnswer = [...messages].reverse().find((m) => m.role === 'assistant');
  const hasAnswer = !!lastAnswer?.text;

  useEffect(() => {
    if (hasAnswer) setOpen(true);
  }, [hasAnswer]);

  // "/" focuses the bar from anywhere on the page.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;
      if (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // The bar hides on the AI Chat workspace — that page has the full
  // composer already, and two inputs on one screen is noise.
  if (workspace === 'chat') return null;

  const estimate = value.trim() ? routePrompt(value) : null;

  async function submit() {
    const prompt = value.trim();
    if (!prompt || busy) return;
    // The input clears immediately for responsiveness, but `send` parks
    // the prompt if no wallet is connected yet and replays it once one
    // is — so the question is never lost.
    setValue('');
    await send(prompt);
  }

  return (
    <>
      {/* ── Response drawer ────────────────────────────────────── */}
      {open && hasAnswer && (
        <div
          className="animate-slide-up absolute inset-x-0 bottom-full z-30 mb-2 max-h-[46vh] overflow-y-auto rounded-xl border border-[var(--surface-line)] bg-[var(--surface-card)] shadow-pop"
          role="region"
          aria-label="AI response"
        >
          <div className="sticky top-0 flex items-center gap-2 border-b border-[var(--surface-line)] bg-[var(--surface-card)] px-3.5 py-2.5">
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[var(--accent-blue-soft)]">
              <Bot className="h-3.5 w-3.5 text-[var(--accent-blue)]" aria-hidden="true" />
            </span>
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              AI Response
            </span>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                reset();
              }}
              className="btn-icon ml-auto !h-7 !w-7"
              aria-label="Close the AI response"
              title="Close"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="space-y-3 px-3.5 py-3">
            {messages
              .filter((m) => m.role === 'assistant')
              .slice(-1)
              .map((m) => (
                <div key={m.id} className="space-y-2">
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
                  />
                  {m.text && (
                    <p className="whitespace-pre-wrap font-text text-[15px] leading-6 text-[var(--text-secondary)]">
                      {m.text}
                    </p>
                  )}
                </div>
              ))}
          </div>
        </div>
      )}

      {/* ── The bar ────────────────────────────────────────────── */}
      <div className="relative">
        <div className="composer flex items-center gap-2 !rounded-full px-3 py-1.5">
          <Sparkles
            className="h-4 w-4 shrink-0 text-[var(--accent-blue)]"
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void submit();
              }
            }}
            placeholder="Ask AI anything — 'Summarize the hot news from the last hour'..."
            aria-label="AI command bar"
            className="min-w-0 flex-1 bg-transparent text-sm text-[var(--text-primary)] outline-none placeholder:text-[var(--text-quaternary)]"
          />

          {estimate && (
            <span className="hidden shrink-0 font-mono text-[10px] text-[var(--text-quaternary)] sm:block">
              ~${computeFee(estimate.estimatedUsdc).totalUsdc.toFixed(3)} USDC
            </span>
          )}

          {busy ? (
            <button
              type="button"
              onClick={stop}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--accent-blue)] text-white transition hover:bg-[var(--accent-blue-hover)]"
              aria-label="Stop generating the answer"
              title="Stop"
            >
              <span className="h-2.5 w-2.5 rounded-sm bg-current" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void submit()}
              disabled={!value.trim()}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--accent-blue)] text-white transition hover:bg-[var(--accent-blue-hover)] disabled:opacity-30"
              aria-label="Send command"
              title="Send (Enter)"
            >
              <ArrowUp className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <p className="mt-1 hidden items-center justify-center gap-1 text-center text-[10px] text-[var(--text-quaternary)] sm:flex">
          <CornerDownLeft className="h-2.5 w-2.5" aria-hidden="true" />
          Enter to send · press "/" to open the command bar · pay per call in USDC
        </p>
      </div>
    </>
  );
}
