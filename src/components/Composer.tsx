import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { Plus, ArrowUp, ChevronDown, CornerDownLeft } from 'lucide-react';
import {
  SLASH_COMMANDS,
  TASK_COMMANDS,
  routePrompt,
  routeableProviders,
} from '../services/aiRouter';
import { formatPriceRange, TOTAL_PROVIDERS } from '../data/payshCatalog';
import { computeFee } from '../services/fees';

export interface ComposerProps {
  /** Current text. */
  value: string;
  onChange: (v: string) => void;
  /** Send the message. */
  onSubmit: () => void;
  /** True while a turn is running — the send button becomes a stop button. */
  busy?: boolean;
  /** Stop the running turn. */
  onStop?: () => void;
  /** Explicit provider pin (undefined = auto-route). */
  providerPin?: string;
  onProviderPinChange?: (slug: string | undefined) => void;
  /** Placeholder text. */
  placeholder?: string;
  /** Extra content rendered above the toolbar (e.g. attachments). */
  children?: ReactNode;
  /** Hide the hint line under the composer. */
  hideHint?: boolean;
}

interface SlashItem {
  command: string;
  provider: string;
  hint: string;
  price: string;
  /** Task commands carry a template that fills the input. */
  template?: string;
}

/**
 * The chat composer.
 *
 * Mirrors Claude.ai: a large rounded input, a slash-command menu that
 * opens when the user types `/`, a left toolbar with an attach button and
 * an Auto-Route dropdown, and a right toolbar that shows the estimated
 * call cost next to a round send button.
 *
 * The slash menu leads with task-oriented commands — "scan a wallet",
 * "trace the whales", "summarise the news" — because the user thinks in
 * tasks, not vendor names. Raw provider commands stay available further
 * down the list for when a specific vendor is wanted.
 */
export function Composer({
  value,
  onChange,
  onSubmit,
  busy = false,
  onStop,
  providerPin,
  onProviderPinChange,
  placeholder = 'Ask any model. Pay per call in USDC.',
  children,
  hideHint = false,
}: ComposerProps) {
  const [slashOpen, setSlashOpen] = useState(false);
  const [slashQuery, setSlashQuery] = useState('');
  const [slashIndex, setSlashIndex] = useState(0);
  const [routeOpen, setRouteOpen] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const slashMenuRef = useRef<HTMLDivElement>(null);
  const routeMenuRef = useRef<HTMLDivElement>(null);

  /* ── Slash-command detection ─────────────────────────────────── */
  const slashItems = useMemo<SlashItem[]>(() => {
    const q = slashQuery.toLowerCase();

    const tasks: SlashItem[] = TASK_COMMANDS.filter(
      (c) =>
        c.name.includes(q) ||
        (c.aliases ?? []).some((a) => a.includes(q)) ||
        c.hint.toLowerCase().includes(q),
    ).map((c) => {
      const provider = routePrompt(`/${c.name}`).provider;
      return {
        command: c.name,
        provider: c.provider,
        hint: c.hint,
        price: formatPriceRange(provider),
        template: c.template,
      };
    });

    const providers: SlashItem[] = SLASH_COMMANDS.filter(
      (c) =>
        c.name.includes(q) ||
        (c.aliases ?? []).some((a) => a.includes(q)) ||
        c.hint.toLowerCase().includes(q),
    ).map((c) => {
      const provider = routePrompt(`/${c.name}`).provider;
      return {
        command: c.name,
        provider: c.provider,
        hint: c.hint,
        price: formatPriceRange(provider),
      };
    });

    return [...tasks, ...providers];
  }, [slashQuery]);

  useEffect(() => {
    setSlashIndex(0);
  }, [slashQuery]);

  // Close the slash menu when clicking outside it.
  useEffect(() => {
    if (!slashOpen) return;
    const onPointer = (e: PointerEvent) => {
      if (!slashMenuRef.current?.contains(e.target as Node)) setSlashOpen(false);
    };
    window.addEventListener('pointerdown', onPointer);
    return () => window.removeEventListener('pointerdown', onPointer);
  }, [slashOpen]);

  // Close the route dropdown when clicking outside it.
  useEffect(() => {
    if (!routeOpen) return;
    const onPointer = (e: PointerEvent) => {
      if (!routeMenuRef.current?.contains(e.target as Node)) setRouteOpen(false);
    };
    window.addEventListener('pointerdown', onPointer);
    return () => window.removeEventListener('pointerdown', onPointer);
  }, [routeOpen]);

  /* ── Auto-route estimate ─────────────────────────────────────── */
  const estimate = useMemo(() => {
    if (!value.trim()) return null;
    return routePrompt(value, providerPin);
  }, [value, providerPin]);

  const routeProviders = useMemo(() => routeableProviders(), []);

  /* ── Behaviour ───────────────────────────────────────────────── */

  function applySlash(command: string, template?: string) {
    const rest = value.includes(' ') ? value.slice(value.indexOf(' ') + 1) : '';
    // Task commands expand into a ready-to-run prompt template.
    const next = template ? `${template}${rest}` : rest ? `/${command} ${rest}` : `/${command}`;
    onChange(next);
    setSlashOpen(false);
    setSlashQuery('');
    textareaRef.current?.focus();
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (slashOpen && slashItems.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSlashIndex((i) => (i + 1) % slashItems.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSlashIndex((i) => (i - 1 + slashItems.length) % slashItems.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        applySlash(slashItems[slashIndex].command, slashItems[slashIndex].template);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setSlashOpen(false);
        return;
      }
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!busy && value.trim()) onSubmit();
      return;
    }

    if (e.key === 'Escape' && slashOpen) {
      e.preventDefault();
      setSlashOpen(false);
    }
  }

  function onChangeValue(v: string) {
    onChange(v);
    if (v.startsWith('/')) {
      const token = (v.split(/\s+/)[0] ?? '').slice(1);
      setSlashQuery(token);
      setSlashOpen(true);
    } else {
      setSlashOpen(false);
      setSlashQuery('');
    }
  }

  // Auto-grow the textarea up to a cap.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [value]);

  const estimateText = estimate
    ? estimate.estimatedUsdc === 0
      ? 'Est. FREE via pay.sh'
      : (() => {
          const f = computeFee(estimate.estimatedUsdc);
          return `Est. $${f.baseUsdc.toFixed(3)} + ${f.feePercent.toFixed(0)}% fee = $${f.totalUsdc.toFixed(3)} USDC`;
        })()
    : 'Est. ~$0.001 USDC via pay.sh';

  return (
    <div className="relative">
      {/* ── Slash-command menu ─────────────────────────────────── */}
      {slashOpen && slashItems.length > 0 && (
        <div
          ref={slashMenuRef}
          role="listbox"
          aria-label="Quick API picker"
          className="absolute bottom-full left-0 z-40 mb-2 max-h-80 w-full overflow-y-auto rounded-xl border border-[var(--surface-line)] bg-[var(--surface-card)] shadow-pop sm:max-w-md"
        >
          <div className="border-b border-[var(--surface-line)] px-3 py-2">
            <span className="text-[12.5px] font-semibold text-[var(--text-tertiary)] text-[var(--text-quaternary)]">
              Quick actions · {TOTAL_PROVIDERS} metered APIs
            </span>
          </div>
          <ul className="p-1">
            {slashItems.map((item, i) => (
              <li key={item.command}>
                <button
                  role="option"
                  aria-selected={i === slashIndex}
                  onMouseEnter={() => setSlashIndex(i)}
                  onClick={() => applySlash(item.command, item.template)}
                  className={`flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition ${
                    i === slashIndex ? 'bg-[var(--surface-sunken)]' : ''
                  }`}
                >
                  <code className="shrink-0 rounded-md bg-[var(--surface-sunken)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
                    /{item.command}
                  </code>
                  <span className="min-w-0 flex-1 truncate text-xs text-[var(--text-tertiary)]">
                    {item.hint}
                  </span>
                  <span className="shrink-0 font-mono text-[10px] text-[var(--text-quaternary)]">
                    {item.price}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* ── Composer shell ─────────────────────────────────────── */}
      <div className="composer">
        {children}

        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => onChangeValue(e.target.value)}
          onKeyDown={onKeyDown}
          rows={1}
          placeholder={placeholder}
          aria-label="Ask a question or type a /api command"
          className="block max-h-[200px] w-full resize-none bg-transparent px-4 pb-2 pt-3.5 text-[15px] leading-relaxed text-[var(--text-primary)] outline-none placeholder:text-[var(--text-quaternary)]"
        />

        {/* ── Toolbar ───────────────────────────────────────────── */}
        <div className="flex items-center gap-1.5 px-2.5 pb-2.5">
          <button
            type="button"
            className="btn-icon !h-8 !w-8"
            aria-label="Attach a file, wallet address or contract"
            title="Attach"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
          </button>

          {/* Auto-Route dropdown */}
          <div className="relative" ref={routeMenuRef}>
            <button
              type="button"
              onClick={() => setRouteOpen((v) => !v)}
              aria-expanded={routeOpen}
              aria-haspopup="listbox"
              className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition hover:bg-[var(--surface-sunken)]"
            >
              <span className="max-w-[9rem] truncate">
                {providerPin
                  ? routeProviders.find((p) => p.slug === providerPin)?.title ?? 'Auto-Route'
                  : 'Auto-Route API'}
              </span>
              <ChevronDown
                className={`h-3 w-3 text-[var(--text-quaternary)] transition ${routeOpen ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>

            {routeOpen && (
              <div
                role="listbox"
                aria-label="Select provider"
                className="absolute bottom-full left-0 z-40 mb-2 max-h-80 w-80 overflow-y-auto rounded-xl border border-[var(--surface-line)] bg-[var(--surface-card)] shadow-pop"
              >
                <button
                  role="option"
                  aria-selected={!providerPin}
                  onClick={() => {
                    onProviderPinChange?.(undefined);
                    setRouteOpen(false);
                  }}
                  className={`flex w-full items-center gap-2 border-b border-[var(--surface-line)] px-3 py-2.5 text-left transition hover:bg-[var(--surface-sunken)] ${
                    !providerPin ? 'bg-[var(--surface-sunken)]' : ''
                  }`}
                >
                  <span className="text-xs font-medium text-[var(--text-primary)]">
                    Auto-Route
                  </span>
                  <span className="ml-auto text-[10px] text-[var(--text-quaternary)]">
                    smart
                  </span>
                </button>
                <ul className="p-1">
                  {routeProviders.map((p) => (
                    <li key={p.slug}>
                      <button
                        role="option"
                        aria-selected={providerPin === p.slug}
                        onClick={() => {
                          onProviderPinChange?.(p.slug);
                          setRouteOpen(false);
                        }}
                        className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left transition hover:bg-[var(--surface-sunken)] ${
                          providerPin === p.slug ? 'bg-[var(--surface-sunken)]' : ''
                        }`}
                      >
                        <span className="min-w-0 flex-1 truncate text-xs text-[var(--text-secondary)]">
                          {p.title}
                        </span>
                        <span className="shrink-0 font-mono text-[10px] text-[var(--text-quaternary)]">
                          {formatPriceRange(p)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Right side: estimate + send */}
          <div className="ml-auto flex items-center gap-2">
            <span className="hidden font-mono text-[11px] text-[var(--text-tertiary)] sm:block">
              {estimateText}
            </span>
            {busy ? (
              <button
                type="button"
                onClick={onStop}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--accent-blue)] text-white transition hover:bg-[var(--accent-blue-hover)]"
                aria-label="Stop generating the answer"
                title="Stop"
              >
                <span className="h-2.5 w-2.5 rounded-sm bg-current" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onSubmit}
                disabled={!value.trim()}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--accent-blue)] text-white transition hover:bg-[var(--accent-blue-hover)] disabled:opacity-30"
                aria-label="Send"
                title="Send (Enter)"
              >
                <ArrowUp className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>

      {!hideHint && (
        <p className="mt-2 flex flex-wrap items-center justify-center gap-1.5 text-center text-[11px] text-[var(--text-quaternary)]">
          <CornerDownLeft className="h-3 w-3" aria-hidden="true" />
          Enter to send · Shift+Enter for a new line · type <code className="font-mono">/</code> to pick an API
        </p>
      )}
    </div>
  );
}
