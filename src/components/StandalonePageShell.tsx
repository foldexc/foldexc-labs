import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Moon, Sun } from 'lucide-react';
import { FoldexcMascot } from './FoldexcMascot';
import { GlobalFooterBar } from './GlobalFooterBar';
import { useTheme } from '../hooks/useTheme';
import { getAppUrl, getDocsUrl, getMarketingUrl } from '../utils/domains';

export const DOCS_URL = getDocsUrl();

const SECTION_LABELS: Record<string, string> = {
  compare: 'Compare',
  leaderboard: 'Leaderboard',
  skills: 'Agent Skills',
  gateway: 'x402 Gateway',
  sdk: 'MCP SDK',
  perps: 'Solana Perps',
  routing: 'DEX Routing',
  oracles: 'Pyth Oracles',
};

export function StandalonePageShell({
  children,
  activeNav,
}: {
  children: ReactNode;
  activeNav?: 'compare' | 'leaderboard' | 'skills' | 'gateway' | 'sdk' | 'perps' | 'routing' | 'oracles';
}) {
  const { theme, toggleTheme } = useTheme();
  const activeLabel = activeNav ? SECTION_LABELS[activeNav] : undefined;

  return (
    <div className="flex min-h-screen flex-col bg-[#F3EFE6] text-[#161513] dark:bg-[#161513] dark:text-[#F2EFE9]">
      <header className="sticky top-0 z-40 border-b border-[#DCD6C8] bg-[#F3EFE6]/95 backdrop-blur-sm dark:border-[#2A2926] dark:bg-[#161513]/95">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-[13px]">
            <a href={getMarketingUrl()} className="flex shrink-0 items-center gap-2 hover:opacity-85">
              <FoldexcMascot size={22} />
              <span className="font-mono text-[13.5px] font-bold tracking-tight text-[#161513] dark:text-[#F2EFE9]">
                FOLDEXC
              </span>
            </a>
            {activeLabel && (
              <>
                <span className="text-[#8E897E] dark:text-[#6E6A61]">/</span>
                <span className="truncate font-semibold text-[#1B4D2E] dark:text-[#86EFAC]">
                  {activeLabel}
                </span>
              </>
            )}
          </nav>

          <div className="flex shrink-0 items-center gap-3 sm:gap-4">
            <div className="hidden items-center gap-4 text-[13px] font-medium text-[#5C5951] md:flex dark:text-[#A39E93]">
              <Link
                to="/leaderboard"
                className={`transition-colors ${
                  activeNav === 'leaderboard'
                    ? 'font-semibold text-[#1B4D2E] dark:text-[#86EFAC]'
                    : 'hover:text-[#161513] dark:hover:text-[#F2EFE9]'
                }`}
              >
                Leaderboard
              </Link>
              <Link
                to="/compare"
                className={`transition-colors ${
                  activeNav === 'compare'
                    ? 'font-semibold text-[#1B4D2E] dark:text-[#86EFAC]'
                    : 'hover:text-[#161513] dark:hover:text-[#F2EFE9]'
                }`}
              >
                Compare
              </Link>
              <Link
                to="/gateway"
                className={`transition-colors ${
                  activeNav === 'gateway'
                    ? 'font-semibold text-[#1B4D2E] dark:text-[#86EFAC]'
                    : 'hover:text-[#161513] dark:hover:text-[#F2EFE9]'
                }`}
              >
                x402 Gateway
              </Link>
              <a
                href="https://github.com/foldexc/foldexc-labs"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 hover:text-[#161513] dark:hover:text-[#F2EFE9]"
              >
                <svg viewBox="0 0 16 16" width="15" height="15" fill="currentColor" aria-hidden="true">
                  <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z" />
                </svg>
                <span>GitHub</span>
              </a>
              <a
                href={getDocsUrl()}
                className="hover:text-[#161513] dark:hover:text-[#F2EFE9]"
              >
                Docs
              </a>
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#DCD6C8] bg-[#F3EFE6] text-[#5C5951] transition-colors hover:text-[#161513] dark:border-[#2A2926] dark:bg-[#161513] dark:text-[#A39E93] dark:hover:text-[#F2EFE9]"
            >
              {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>

            <a
              href={getAppUrl('/app')}
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#C8C0B0] bg-[#EAE4D7] px-3.5 text-[12.5px] font-semibold text-[#161513] transition-colors hover:bg-[#E1D9C8] dark:border-[#F3EFE6] dark:bg-[#F3EFE6] dark:text-[#161513] dark:hover:bg-[#E5DFD2]"
            >
              <span>Open App</span>
            </a>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 text-[#161513] sm:px-6 dark:text-[#F2EFE9]">
        {children}
      </main>

      <GlobalFooterBar />
    </div>
  );
}
