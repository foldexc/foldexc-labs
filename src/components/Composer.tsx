import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import {
  ArrowUp,
  CornerDownLeft,
  FileText,
  Image as ImageIcon,
  Plus,
  Square,
  StickyNote,
  X,
  Zap,
} from 'lucide-react';
import { SLASH_COMMANDS, TASK_COMMANDS, routePrompt } from '../services/aiRouter';
import { formatPriceRange, TOTAL_PROVIDERS } from '../data/payshCatalog';
import type { ChatAttachment } from '../services/claudeApi';

export interface ComposerProps {
  /** Current text. */
  value: string;
  onChange: (v: string) => void;
  /** Send the message with optional attachments. */
  onSubmit: (attachments?: ChatAttachment[]) => void;
  /** True while a turn is running — the send button becomes a stop button. */
  busy?: boolean;
  /** Stop the running turn. */
  onStop?: () => void;
  /** Explicit provider pin (kept for backwards compatibility). */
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
  template?: string;
}

function makeAttachmentId(): string {
  return `att-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * The AI Chat Composer.
 *
 * Features a Retro OS `+` attachment menu (Upload Image or Video,
 * Upload File CSV/JSON/TXT/PDF/MD, Add Text Note), removable preview
 * chips above the textarea, unclipped padding, a smart Auto-Route
 * pill, and a high-contrast Send (↑) / Stop (■) button.
 */
export function Composer({
  value,
  onChange,
  onSubmit,
  busy = false,
  onStop,
  placeholder = 'Ask anything about Solana, Hyperliquid, news, or drop a chart...',
  children,
  hideHint = false,
}: ComposerProps) {
  const [slashOpen, setSlashOpen] = useState(false);
  const [slashQuery, setSlashQuery] = useState('');
  const [slashIndex, setSlashIndex] = useState(0);

  const [plusOpen, setPlusOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const slashMenuRef = useRef<HTMLDivElement>(null);
  const plusMenuRef = useRef<HTMLDivElement>(null);
  const mediaInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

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

  useEffect(() => {
    if (!slashOpen) return;
    const onPointer = (e: PointerEvent) => {
      if (!slashMenuRef.current?.contains(e.target as Node)) setSlashOpen(false);
    };
    window.addEventListener('pointerdown', onPointer);
    return () => window.removeEventListener('pointerdown', onPointer);
  }, [slashOpen]);

  useEffect(() => {
    if (!plusOpen) return;
    const onPointer = (e: PointerEvent) => {
      if (!plusMenuRef.current?.contains(e.target as Node)) setPlusOpen(false);
    };
    window.addEventListener('pointerdown', onPointer);
    return () => window.removeEventListener('pointerdown', onPointer);
  }, [plusOpen]);

  /* ── Attachment handlers ─────────────────────────────────────── */
  async function handleMediaFiles(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    setPlusOpen(false);
    for (const file of files) {
      if (file.type.startsWith('image/')) {
        const dataUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result ?? ''));
          reader.onerror = () => resolve('');
          reader.readAsDataURL(file);
        });
        if (dataUrl) {
          setAttachments((prev) => [
            ...prev,
            {
              id: makeAttachmentId(),
              kind: 'image',
              name: file.name,
              mimeType: file.type,
              data: dataUrl,
              size: file.size,
            },
          ]);
        }
      } else {
        setAttachments((prev) => [
          ...prev,
          {
            id: makeAttachmentId(),
            kind: 'video',
            name: file.name,
            mimeType: file.type || 'video/mp4',
            data: `Video file (${Math.round(file.size / 1024)} KB)`,
            size: file.size,
          },
        ]);
      }
    }
  }

  async function handleTextFiles(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    setPlusOpen(false);
    for (const file of files) {
      let text = '';
      try {
        text = (await file.text()).slice(0, 50_000);
      } catch {
        text = `[Binary file: ${file.name}, ${file.size} bytes]`;
      }
      setAttachments((prev) => [
        ...prev,
        {
          id: makeAttachmentId(),
          kind: 'file',
          name: file.name,
          mimeType: file.type || 'text/plain',
          data: text,
          size: file.size,
        },
      ]);
    }
  }

  function handleAttachNote() {
    const clean = noteText.trim();
    if (!clean) return;
    setAttachments((prev) => [
      ...prev,
      {
        id: makeAttachmentId(),
        kind: 'note',
        name: `Note (${clean.length} chars)`,
        mimeType: 'text/plain',
        data: clean.slice(0, 50_000),
        size: clean.length,
      },
    ]);
    setNoteText('');
    setNoteOpen(false);
  }

  function removeAttachment(id: string) {
    setAttachments((prev) => prev.filter((a) => a.id !== id));
  }

  /* ── Submit & Keyboard ───────────────────────────────────────── */
  const hasContent = Boolean(value.trim() || attachments.length > 0);

  function triggerSubmit() {
    if (busy || !hasContent) return;
    const outgoing = attachments.length > 0 ? attachments : undefined;
    setAttachments([]);
    setNoteOpen(false);
    setPlusOpen(false);
    onSubmit(outgoing);
  }

  function applySlash(command: string, template?: string) {
    const rest = value.includes(' ') ? value.slice(value.indexOf(' ') + 1) : '';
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
      triggerSubmit();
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

  // Auto-grow textarea up to 200px without clipping placeholder.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(44, Math.min(el.scrollHeight, 200))}px`;
  }, [value]);

  return (
    <div className="relative">
      {/* Hidden file inputs */}
      <input
        ref={mediaInputRef}
        type="file"
        accept="image/*,video/*"
        multiple
        onChange={(e) => void handleMediaFiles(e)}
        className="hidden"
        aria-hidden="true"
      />
      <input
        ref={fileInputRef}
        type="file"
        accept=".csv,.json,.txt,.pdf,.md,text/*"
        multiple
        onChange={(e) => void handleTextFiles(e)}
        className="hidden"
        aria-hidden="true"
      />

      {/* ── Slash-command menu ─────────────────────────────────── */}
      {slashOpen && slashItems.length > 0 && (
        <div
          ref={slashMenuRef}
          role="listbox"
          aria-label="Quick API picker"
          className="absolute bottom-full left-0 z-40 mb-2 max-h-80 w-full overflow-y-auto rounded-[6px] border-[1.5px] border-[var(--ink-border)] bg-[var(--surface-card)] shadow-[var(--sh-2)] sm:max-w-md"
        >
          <div className="border-b border-[var(--surface-line)] px-3 py-2">
            <span className="text-[12px] font-semibold text-[var(--text-tertiary)]">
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
                  className={`flex w-full items-center gap-3 rounded-[4px] px-2.5 py-2 text-left transition ${
                    i === slashIndex ? 'bg-[var(--surface-sunken)]' : ''
                  }`}
                >
                  <code className="shrink-0 rounded bg-[var(--surface-sunken)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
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

        {/* Attached preview chips */}
        {attachments.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--surface-line)] px-3.5 pb-2 pt-2.5">
            {attachments.map((att) => (
              <span
                key={att.id}
                className="inline-flex max-w-[220px] items-center gap-1.5 rounded-[4px] border border-[var(--ink-border)] bg-[var(--surface-sunken)] px-2 py-1 text-[11.5px] font-medium text-[var(--text-primary)]"
              >
                {att.kind === 'image' ? (
                  <img
                    src={att.data}
                    alt=""
                    className="h-4 w-4 shrink-0 rounded-[2px] border border-[var(--surface-line-strong)] object-cover"
                  />
                ) : att.kind === 'note' ? (
                  <StickyNote className="h-3.5 w-3.5 shrink-0 text-[var(--accent-blue)]" aria-hidden="true" />
                ) : (
                  <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--text-tertiary)]" aria-hidden="true" />
                )}
                <span className="truncate font-mono text-[11px]">{att.name}</span>
                <button
                  type="button"
                  onClick={() => removeAttachment(att.id)}
                  aria-label={`Remove ${att.name}`}
                  className="ml-0.5 rounded p-0.5 text-[var(--text-tertiary)] transition hover:bg-[var(--surface-card)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </span>
            ))}
          </div>
        )}

        {/* Inline Add Text Note drawer */}
        {noteOpen && (
          <div className="border-b border-[var(--surface-line)] bg-[var(--surface-sunken)] px-3.5 py-2.5">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                <StickyNote className="h-3.5 w-3.5 text-[var(--accent-blue)]" aria-hidden="true" />
                Add Text Note
              </span>
              <button
                type="button"
                onClick={() => setNoteOpen(false)}
                className="text-[11px] text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
              >
                Cancel
              </button>
            </div>
            <textarea
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              rows={3}
              placeholder="Paste wallet addresses, trade logs, or research notes..."
              className="w-full resize-y rounded-[4px] border-[1.5px] border-[var(--ink-border)] bg-[var(--surface-card)] px-2.5 py-2 font-mono text-[12px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-quaternary)]"
            />
            <div className="mt-1.5 flex justify-end">
              <button
                type="button"
                onClick={handleAttachNote}
                disabled={!noteText.trim()}
                className="rounded-[4px] border-[1.5px] border-[var(--ink-border)] bg-[#141414] px-2.5 py-1 text-[11.5px] font-semibold text-[#F4F3EE] shadow-[1px_1px_0px_var(--ink-border)] transition disabled:opacity-40 dark:bg-[#ECEAE2] dark:text-[#111110]"
              >
                Attach Note
              </button>
            </div>
          </div>
        )}

        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => onChangeValue(e.target.value)}
          onKeyDown={onKeyDown}
          rows={1}
          placeholder={placeholder}
          aria-label="Ask a question or type a /api command"
          className="block min-h-[44px] max-h-[200px] w-full resize-none bg-transparent px-4 py-2.5 text-[15px] leading-normal text-[var(--text-primary)] outline-none placeholder:text-[var(--text-quaternary)]"
        />

        {/* ── Toolbar ───────────────────────────────────────────── */}
        <div className="flex items-center gap-2 px-3 pb-2.5 pt-0.5">
          {/* + Attachment menu */}
          <div className="relative" ref={plusMenuRef}>
            <button
              type="button"
              onClick={() => setPlusOpen((v) => !v)}
              aria-expanded={plusOpen}
              aria-haspopup="menu"
              aria-label="Attach image, file, or note"
              title="Attach image, file, or note"
              className="flex h-8 w-8 items-center justify-center rounded-[4px] border-[1.5px] border-[var(--ink-border)] bg-[var(--surface-sunken)] text-[var(--text-primary)] transition hover:bg-[var(--surface-card)]"
            >
              <Plus className={`h-4 w-4 transition-transform ${plusOpen ? 'rotate-45' : ''}`} aria-hidden="true" />
            </button>

            {plusOpen && (
              <div
                role="menu"
                aria-label="Attachment options"
                className="os-card absolute bottom-full left-0 z-40 mb-2 w-64 rounded-[6px] border-[1.5px] border-[var(--ink-border)] bg-[var(--surface-card)] p-1 shadow-[var(--sh-2)]"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => mediaInputRef.current?.click()}
                  className="flex w-full items-center gap-2.5 rounded-[4px] px-2.5 py-2 text-left text-[12.5px] font-medium text-[var(--text-primary)] transition hover:bg-[var(--surface-sunken)]"
                >
                  <ImageIcon className="h-4 w-4 shrink-0 text-[var(--accent-blue)]" aria-hidden="true" />
                  <span>Upload Image or Video</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex w-full items-center gap-2.5 rounded-[4px] px-2.5 py-2 text-left text-[12.5px] font-medium text-[var(--text-primary)] transition hover:bg-[var(--surface-sunken)]"
                >
                  <FileText className="h-4 w-4 shrink-0 text-[var(--accent-emerald)]" aria-hidden="true" />
                  <span>Upload File (CSV, JSON, TXT, PDF, MD)</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setPlusOpen(false);
                    setNoteOpen(true);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-[4px] px-2.5 py-2 text-left text-[12.5px] font-medium text-[var(--text-primary)] transition hover:bg-[var(--surface-sunken)]"
                >
                  <StickyNote className="h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
                  <span>Add Text Note</span>
                </button>
              </div>
            )}
          </div>

          {/* Smart Auto-Route pill (non-dropdown) */}
          <span
            className="inline-flex items-center gap-1 rounded-[4px] border border-[var(--ink-border)] bg-[var(--surface-sunken)] px-2 py-1 text-[11.5px] font-medium text-[var(--text-secondary)]"
            title={`Queries are automatically routed across ${TOTAL_PROVIDERS} intelligence & market data providers`}
          >
            <Zap className="h-3 w-3 text-[var(--accent-emerald)]" aria-hidden="true" />
            Auto-Route
          </span>

          {/* Right side: Send (↑) / Stop (■) button */}
          <div className="ml-auto flex items-center gap-2">
            {busy ? (
              <button
                type="button"
                onClick={onStop}
                className="flex h-8 w-8 items-center justify-center rounded-[4px] border-[1.5px] border-[var(--ink-border)] bg-[#141414] text-[#F4F3EE] shadow-[2px_2px_0px_var(--ink-border)] transition hover:opacity-90 dark:bg-[#ECEAE2] dark:text-[#111110]"
                aria-label="Stop generating"
                title="Stop generating"
              >
                <Square className="h-3 w-3 fill-current" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                onClick={triggerSubmit}
                disabled={!hasContent}
                className={`flex h-8 w-8 items-center justify-center rounded-[4px] border-[1.5px] border-[var(--ink-border)] transition ${
                  hasContent
                    ? 'bg-[#141414] text-[#F4F3EE] shadow-[2px_2px_0px_var(--ink-border)] hover:opacity-90 dark:bg-[#ECEAE2] dark:text-[#111110]'
                    : 'bg-[var(--surface-sunken)] text-[var(--text-tertiary)]'
                }`}
                aria-label="Send message"
                title="Send (Enter)"
              >
                <ArrowUp className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>

      {!hideHint && (
        <p className="mt-2 flex flex-wrap items-center justify-center gap-1.5 text-center text-[11px] text-[var(--text-quaternary)]">
          <CornerDownLeft className="h-3 w-3" aria-hidden="true" />
          Enter to send · Shift+Enter for new line · + to attach image, file, or note
        </p>
      )}
    </div>
  );
}
