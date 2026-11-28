import { useEffect, useRef, useState } from 'react';
import {
  CandlestickChart,
  Columns2,
  Compass,
  MessageSquare,
  Moon,
  Newspaper,
  Plus,
  Search,
  Sun,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useWorkspace, WORKSPACES, type WorkspaceId } from '../context/WorkspaceProvider';
import { useChatSession } from '../context/ChatSessionProvider';
import { useTheme } from '../hooks/useTheme';
import { SmoneyMark } from './SmoneyMark';
import { WalletPopover } from './WalletPopover';
import { SearchDialog } from './SearchDialog';

/**
 * The unified top navigation bar.
 *
 * One horizontal header carries everything the app shell needs:
 *
 *   left   — the brand and the five workspace links
 *   centre — the global command bar (also the `/` shortcut target)
 *   right  — new chat, split view, theme and the wallet
 *
 * The old left rail is gone. Every workspace now owns the full width of
 * the screen, which is what a dense trading surface needs — a 248px
 * column of navigation is a lot of horizontal real estate to spend on
 * five links.
 */

/** The five top-level surfaces, in reading order. */
const NAV: Array<{
  id: WorkspaceId;
  label: string;
  path: string;
  icon: LucideIcon;
}> = [
  { id: 'chat', label: 'AI Chat', path: '/', icon: MessageSquare },
  { id: 'news', label: 'News', path: '/news', icon: Newspaper },
  { id: 'markets', label: 'Markets', path: '/markets', icon: TrendingUp },
  { id: 'explore', label: 'Explore', path: '/explore', icon: Compass },
  { id: 'trade', label: 'Trade', path: '/trade', icon: CandlestickChart },
];

/** The height of the header, in pixels. */
const HEADER_H = 54;

export function TopNav() {
  const { split, toggleSplit, setWorkspace } = useWorkspace();
  const { reset: resetChat } = useChatSession();
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchOpen, setSearchOpen] = useState(false);
  const searchRef = useRef<HTMLButtonElement>(null);

  const isDark = theme === 'dark';

  /** The workspace the URL points at. */
  const active = useMemoActive(location.pathname);

  /**
   * The `/` shortcut opens the command bar from anywhere.
   *
   * The key is ignored while the user is typing, so a slash in a text
   * field still types a slash.
   */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = document.activeElement;
      const tag = el?.tagName ?? '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (el as HTMLElement | null)?.isContentEditable) {
        return;
      }
      e.preventDefault();
      setSearchOpen(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <header
      className="z-40 flex shrink-0 items-center gap-3 border-b border-[var(--surface-line)]
        bg-[var(--surface-canvas)] px-3 backdrop-blur-xl backdrop-saturate-150"
      style={{ height: HEADER_H }}
    >
      {/* ── Left: brand + workspace links ─────────────────────── */}
      <a
        href="/"
        className="flex shrink-0 items-center gap-2 rounded-md pr-1"
        aria-label="Smoney home"
      >
        <SmoneyMark size={22} className="text-[var(--text-primary)]" />
        <span className="font-display text-[15px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
          Smoney
        </span>
      </a>

      {/* A hairline rule between the brand and the links. */}
      <span
        className="hidden h-5 w-px shrink-0 bg-[var(--surface-line)] md:block"
        aria-hidden="true"
      />

      <nav className="min-w-0 shrink-0" aria-label="Workspaces">
        <ul className="flex items-center gap-0.5">
          {NAV.map((item) => {
            const on = active === item.id;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => {
                    setWorkspace(item.id);
                    if (location.pathname !== item.path) navigate(item.path);
                  }}
                  aria-current={on ? 'page' : undefined}
                  className={`relative flex h-[30px] items-center gap-1.5 rounded-md px-2.5 text-[13px]
                    font-medium transition-colors ${
                      on
                        ? 'bg-[var(--surface-sunken)] text-[var(--text-primary)]'
                        : 'text-[var(--text-tertiary)] hover:bg-[var(--surface-sunken)] hover:text-[var(--text-secondary)]'
                    }`}
                >
                  <item.icon className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
                  <span className="hidden lg:inline">{item.label}</span>
                  {/* The active underline — a crisp 2px rule under the
                      label, matching the terminal's category tabs. */}
                  {on && (
                    <span
                      className="pointer-events-none absolute inset-x-2 -bottom-[9px] h-[2px]
                        rounded-full bg-[var(--text-primary)]"
                      aria-hidden="true"
                    />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* ── Centre: the global command bar ────────────────────── */}
      <div className="mx-auto min-w-0 flex-1 max-w-[520px]">
        <button
          ref={searchRef}
          type="button"
          onClick={() => setSearchOpen(true)}
          className="group flex h-[32px] w-full items-center gap-2 rounded-lg border
            border-[var(--surface-line)] bg-[var(--surface-card)] px-2.5 text-left
            transition-colors hover:border-[var(--surface-line-strong)]"
          aria-label="Search assets, news, or paste a mint address"
        >
          <Search
            className="h-[14px] w-[14px] shrink-0 text-[var(--text-quaternary)]"
            aria-hidden="true"
          />
          <span
            className="min-w-0 flex-1 truncate text-[12.5px] text-[var(--text-quaternary)]"
          >
            Search assets, news, or paste mint address…
          </span>
          <kbd
            className="hidden shrink-0 rounded border border-[var(--surface-line)] px-1.5
              py-[1px] font-mono text-[10px] leading-[14px] text-[var(--text-quaternary)]
              sm:inline-block"
          >
            /
          </kbd>
        </button>
      </div>

      {/* ── Right: actions ────────────────────────────────────── */}
      <div className="flex shrink-0 items-center gap-1.5">
        {/* New chat — a solid accent button, so its label is always
            light-on-dark in light mode and dark-on-light in dark mode.
            Never dark text on a dark fill. */}
        <button
          type="button"
          onClick={() => {
            resetChat();
            setWorkspace('chat');
            if (location.pathname !== '/') navigate('/');
          }}
          className="btn-primary !h-[32px] !px-2.5 !text-[12.5px]"
          title="Start a new AI chat"
        >
          <Plus className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">New Chat</span>
        </button>

        {/* Split view */}
        <button
          type="button"
          onClick={toggleSplit}
          aria-pressed={split}
          className={`btn-icon ${split ? '!bg-[var(--eq-accent)] !text-[var(--surface-card)]' : ''}`}
          aria-label={split ? 'Turn off split view' : 'Split the screen'}
          title={split ? 'Turn off split view' : 'Split view'}
        >
          <Columns2 className="h-4 w-4" aria-hidden="true" />
        </button>

        {/* Theme */}
        <button
          type="button"
          onClick={toggleTheme}
          className="btn-icon"
          aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
          title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
        >
          {isDark ? (
            <Sun className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Moon className="h-4 w-4" aria-hidden="true" />
          )}
        </button>

        {/* Wallet — the primary account button, far right. */}
        <WalletPopover />
      </div>

      <SearchDialog open={searchOpen} onClose={() => setSearchOpen(false)} />
    </header>
  );
}

/* ────────────────────────────────────────────────────────────────────
   Helpers
   ──────────────────────────────────────────────────────────────────── */

/**
 * The active workspace, derived from the URL.
 *
 * The route is the source of truth — the nav is a link bar, not a
 * state machine, so a deep link always lands on the right tab.
 */
function useMemoActive(pathname: string): WorkspaceId {
  if (pathname.startsWith('/news')) return 'news';
  if (pathname.startsWith('/markets')) return 'markets';
  if (pathname.startsWith('/explore')) return 'explore';
  if (pathname.startsWith('/trade')) return 'trade';
  return 'chat';
}
