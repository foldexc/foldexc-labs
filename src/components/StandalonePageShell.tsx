import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Moon, Sun } from 'lucide-react';
import { FoldexcMascot } from './FoldexcMascot';
import { useTheme } from '../hooks/useTheme';

export const DOCS_URL = import.meta.env.VITE_DOCS_URL || 'https://docs.foldexc.xyz';

export function StandalonePageShell({
  children,
  activeNav,
}: {
  children: ReactNode;
  activeNav?: 'compare' | 'leaderboard' | 'skills' | 'gateway' | 'sdk' | 'perps' | 'routing' | 'oracles';
}) {
  const { theme, toggleTheme } = useTheme();

  const navLinks: Array<{ id: string; label: string; to: string }> = [
    { id: 'gateway', label: 'x402 Gateway', to: '/gateway' },
    { id: 'sdk', label: 'MCP SDK', to: '/sdk' },
    { id: 'skills', label: 'Agent Skills', to: '/skills' },
    { id: 'perps', label: 'Solana Perps', to: '/perps' },
    { id: 'routing', label: 'DEX Routing', to: '/routing' },
    { id: 'oracles', label: 'Pyth Oracles', to: '/oracles' },
    { id: 'leaderboard', label: 'Leaderboard', to: '/leaderboard' },
    { id: 'compare', label: 'Compare', to: '/compare' },
  ];

  return (
    <div className="min-h-screen bg-[#F3EFE6] text-[#141413] dark:bg-[#161513] dark:text-[#F2EFE9]">
      <header className="sticky top-0 z-40 border-b border-[#DDD7C9] bg-[#F3EFE6]/95 backdrop-blur-sm dark:border-[#2A2926] dark:bg-[#161513]/95">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link to="/" className="flex shrink-0 items-center gap-2">
            <FoldexcMascot size={22} />
            <span className="font-mono text-[13.5px] font-bold tracking-tight">FOLDEXC</span>
          </Link>

          <nav className="hidden items-center gap-4 overflow-x-auto text-[12.5px] font-medium lg:flex">
            {navLinks.map((n) => (
              <Link
                key={n.id}
                to={n.to}
                className={`shrink-0 transition-colors ${
                  activeNav === n.id
                    ? 'font-semibold text-[#1B4D2E] dark:text-[#4ADE80]'
                    : 'text-[#5C5951] hover:text-[#141413] dark:text-[#A39E93] dark:hover:text-[#F2EFE9]'
                }`}
              >
                {n.label}
              </Link>
            ))}
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            <a
              href={DOCS_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden text-[12.5px] font-medium text-[#5C5951] hover:text-[#141413] sm:inline dark:text-[#A39E93] dark:hover:text-[#F2EFE9]"
            >
              Docs ↗
            </a>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#DDD7C9] text-[#5C5951] hover:text-[#141413] dark:border-[#2A2926] dark:text-[#A39E93] dark:hover:text-[#F2EFE9]"
            >
              {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>
            <Link
              to="/trade"
              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#1B4D2E] px-3.5 text-[12px] font-semibold text-[#F3EFE6] hover:opacity-90 dark:bg-[#4ADE80] dark:text-[#161513]"
            >
              <span>Open App</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-10 text-[#141413] sm:px-6 dark:text-[#F2EFE9]">{children}</main>
    </div>
  );
}
