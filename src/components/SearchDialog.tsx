import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Boxes, Search as SearchIcon } from 'lucide-react';
import { PAYSH_PROVIDERS, TOTAL_PROVIDERS } from '../data/payshCatalog';
import { SMONEY_PROVIDERS } from '../data/smoneyProviders';
import { useWorkspace } from '../context/WorkspaceProvider';

/**
 * Vietnamese → catalog keyword aliases.
 *
 * The catalog copy is English while the UI is Vietnamese, so a literal
 * search for "whale" would find nothing. These aliases bridge the two.
 */
const KEYWORD_ALIASES: Record<string, string[]> = {
  'whale': ['whale', 'arkham', 'nansen'],
  'money flow': ['transfer', 'flow', 'wallet'],
  price: ['price', 'ohlcv', 'quote'],
  liquidity: ['liquidity', 'volume'],
  risk: ['risk', 'security', 'scam'],
  contract: ['token', 'security', 'audit'],
  lookup: ['search', 'exa', 'lookup'],
  email: ['email', 'agentmail', 'inbox'],
  map: ['map', 'places', 'location'],
  translate: ['translation', 'translate'],
  payment: ['payment', 'pay'],
  mua: ['shopping', 'cart'],
  swap: ['swap', 'exchange', 'quote'],
};

interface SearchDialogProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Command-palette style search.
 *
 * Searches the provider catalog plus the recent prompt list, so
 * the sidebar "Search" entry is a real tool rather than a placeholder.
 */
export function SearchDialog({ open, onClose }: SearchDialogProps) {
  const { recentPrompts, sendToChat } = useWorkspace();
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setIndex(0);
    const t = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(t);
  }, [open]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const providers = [...PAYSH_PROVIDERS, ...SMONEY_PROVIDERS].map((p) => ({
      kind: 'provider' as const,
      title: p.title,
      detail: p.useCase,
      slug: p.slug,
    }));
    const recents = recentPrompts.map((p) => ({
      kind: 'recent' as const,
      title: p,
      detail: 'Recent query',
      slug: p,
    }));

    const all = [...recents, ...providers];
    if (!q) return all.slice(0, 12);

    // Vietnamese queries expand into English catalog terms.
    const terms = [q];
    for (const [vi, en] of Object.entries(KEYWORD_ALIASES)) {
      if (q.includes(vi)) terms.push(...en);
    }

    /**
     * A term matches on a whole-word basis so "flow" does not fire on
     * "workflow" and "pay" does not fire on "payment".
     */
    const matches = (haystack: string, term: string) => {
      if (!term.includes(' ')) {
        const re = new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i');
        if (re.test(haystack)) return true;
        // Slugs use dashes, which \b treats as a separator — good.
        return false;
      }
      return haystack.includes(term);
    };

    return all
      .filter((r) => {
        const title = r.title.toLowerCase();
        const detail = r.detail.toLowerCase();
        const slug = r.slug.toLowerCase();
        return terms.some(
          (t) => matches(title, t) || matches(detail, t) || matches(slug, t),
        );
      })
      .slice(0, 24);
  }, [query, recentPrompts]);

  useEffect(() => {
    setIndex(0);
  }, [query]);

  if (!open) return null;

  function choose(i: number) {
    const r = results[i];
    if (!r) return;
    onClose();
    if (r.kind === 'provider') {
      // Providers are reached through the chat composer, which routes
      // to them automatically — there is no separate catalogue page.
      sendToChat(`/${r.title}`);
    } else {
      sendToChat(r.title);
    }
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setIndex((i) => (i + 1) % Math.max(results.length, 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setIndex((i) => (i - 1 + results.length) % Math.max(results.length, 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(index);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-gray-950/25 px-4 pt-[12vh] backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Search"
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-xl border border-[var(--surface-line)] bg-white shadow-pop dark:bg-ink-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b border-[var(--surface-line)] px-3.5 py-3">
          <SearchIcon className="h-4 w-4 shrink-0 text-gray-400" aria-hidden="true" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder={`Search ${TOTAL_PROVIDERS} APIs or recent queries…`}
            aria-label="Search services"
            className="w-full bg-transparent text-sm text-gray-900 outline-none placeholder:text-gray-400 dark:text-gray-100 dark:placeholder:text-gray-600"
          />
        </div>

        {results.length === 0 ? (
          <p className="px-4 py-6 text-center text-xs text-gray-400 dark:text-gray-600">
            No results for “{query}”.
          </p>
        ) : (
          <ul className="max-h-80 overflow-y-auto p-1.5">
            {results.map((r, i) => (
              <li key={`${r.kind}-${r.slug}-${i}`}>
                <button
                  onMouseEnter={() => setIndex(i)}
                  onClick={() => choose(i)}
                  className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left transition ${
                    i === index ? 'bg-gray-100 dark:bg-ink-850' : ''
                  }`}
                >
                  {r.kind === 'provider' ? (
                    <Boxes className="h-3.5 w-3.5 shrink-0 text-gray-400" aria-hidden="true" />
                  ) : (
                    <SearchIcon className="h-3.5 w-3.5 shrink-0 text-gray-400" aria-hidden="true" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs text-gray-800 dark:text-gray-200">
                      {r.title}
                    </span>
                    <span className="block truncate text-[11px] text-gray-400 dark:text-gray-600">
                      {r.detail}
                    </span>
                  </span>
                  <ArrowRight
                    className="h-3.5 w-3.5 shrink-0 text-gray-300 dark:text-gray-700"
                    aria-hidden="true"
                  />
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="flex items-center gap-3 border-t border-[var(--surface-line)] px-3.5 py-2 text-[11px] text-gray-400 dark:text-gray-600">
          <span>↑↓ to navigate</span>
          <span>Enter to open</span>
          <span>Esc to close</span>
        </div>
      </div>
    </div>
  );
}
