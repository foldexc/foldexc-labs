import { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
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
import { FoldexcMascot } from './FoldexcMascot';
import { getMarketingUrl } from '../utils/domains';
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
  { id: 'chat', label: 'AI Chat', path: '/app', icon: MessageSquare },
  { id: 'news', label: 'News', path: '/news', icon: Newspaper },
  { id: 'markets', label: 'Markets', path: '/markets', icon: TrendingUp },
  { id: 'explore', label: 'Explore', path: '/explore', icon: Compass },
  { id: 'trade', label: 'Trade', path: '/trade', icon: CandlestickChart },
  { id: 'predictions', label: 'Predictions', path: '/predictions', icon: BarChart3 },
];

/** The height of the header, in pixels (`h-12`). */
const HEADER_H = 48;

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
      className="z-40 flex shrink-0 items-center justify-between gap-1.5 border-b border-[#DDD7C9]
        bg-[#F3EFE6] px-2.5 sm:gap-3 sm:px-4 dark:border-[#2A2926] dark:bg-[#161513]"
      style={{ height: HEADER_H }}
    >
      {/* ── Left: brand + underline workspace links ─────────────── */}
      <a
        href={getMarketingUrl()}
        className="flex shrink-0 items-center gap-2 rounded-md pr-0.5 sm:pr-1"
        aria-label="FOLDEXC home"
      >
        <FoldexcMascot size={22} />
        <span className="hidden font-display text-[15px] font-semibold tracking-[-0.02em] text-[var(--text-primary)] sm:inline">
          FOLDEXC
        </span>
      </a>

      {/* A hairline rule between the brand and the links. */}
      <span
        className="hidden h-4 w-px shrink-0 bg-[var(--border-subtle)] md:block"
        aria-hidden="true"
      />

      <nav className="no-scrollbar min-w-0 flex-1 overflow-x-auto md:flex-initial md:shrink-0" aria-label="Workspaces">
        <ul className="flex items-center gap-0.5 sm:gap-1">
          {NAV.map((item, idx) => {
            const on = active === item.id;
            return (
              <li key={item.id} className="flex items-center">
                {idx > 0 && (
                  <span
                    aria-hidden="true"
                    className="mx-1 hidden select-none text-[11px] text-[var(--text-quaternary)] lg:inline"
                  >
                    ·
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setWorkspace(item.id);
                    if (location.pathname !== item.path) navigate(item.path);
                  }}
                  aria-current={on ? 'page' : undefined}
                  className={`relative flex h-[48px] items-center gap-1.5 border-b-[2.5px] px-2 text-[13px]
                    transition-colors ${
                      on
                        ? 'border-[#1B4D2E] font-semibold text-[var(--text-primary)] dark:border-[#4ADE80]'
                        : 'border-transparent font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                >
                  <item.icon className="h-[14px] w-[14px] shrink-0 lg:hidden" aria-hidden="true" />
                  <span className="hidden lg:inline">{item.label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* ── Centre: the global command bar ────────────────────── */}
      <div className="mx-auto hidden min-w-0 flex-1 max-w-[520px] md:block">
        <button
          ref={searchRef}
          type="button"
          onClick={() => setSearchOpen(true)}
          className="group flex h-[32px] w-full items-center gap-2 rounded-full border
            border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 text-left
            transition-colors duration-150 hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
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
      <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
        {/* Mobile search trigger */}
        <button
          type="button"
          onClick={() => setSearchOpen(true)}
          className="btn-icon md:hidden"
          aria-label="Search assets, news, or paste a mint address"
          title="Search"
        >
          <Search className="h-4 w-4" aria-hidden="true" />
        </button>

        {/* New chat — crisp Warm Paper pill */}
        <button
          type="button"
          onClick={() => {
            resetChat();
            setWorkspace('chat');
            if (location.pathname !== '/app') navigate('/app');
          }}
          className="inline-flex h-[30px] items-center gap-1.5 rounded-full border border-[#C8C0B0] bg-[#EAE4D7] px-2.5 text-[12.5px] font-semibold text-[#161513] transition-colors hover:bg-[#E1D9C8] sm:h-[32px] sm:px-3 dark:border-[#F3EFE6] dark:bg-[#F3EFE6] dark:text-[#161513] dark:hover:bg-[#E5DFD2]"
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
          className={`btn-icon hidden md:inline-flex ${split ? '!bg-[var(--eq-accent)] !text-[var(--surface-card)]' : ''}`}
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
  if (pathname.startsWith('/predictions')) return 'predictions';
  if (pathname.startsWith('/app') || pathname.startsWith('/chat')) return 'chat';
  return 'chat';
}
