import type { ReactNode } from 'react';

interface PageHeaderProps {
  eyebrow?: string;
  eyebrowTone?: 'brand' | 'gold' | 'violet' | 'sky';
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}

const TONES = {
  brand: 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300',
  gold: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300',
  violet: 'border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-900/60 dark:bg-violet-950/40 dark:text-violet-300',
  sky: 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-300',
} as const;

/**
 * Consistent page header across every module route.
 * Provides the eyebrow → title → description hierarchy so pages never
 * start with an orphan heading.
 */
export function PageHeader({
  eyebrow,
  eyebrowTone = 'brand',
  title,
  description,
  actions,
}: PageHeaderProps) {
  return (
    <header className="mb-8 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
      <div className="max-w-2xl">
        {eyebrow && <span className={`chip ${TONES[eyebrowTone]}`}>{eyebrow}</span>}
        <h1 className="mt-3 text-balance font-display text-[28px] font-semibold leading-tight text-gray-950 sm:text-3xl dark:text-gray-50">
          {title}
        </h1>
        {description && (
          <p className="mt-3 text-pretty text-sm leading-relaxed text-gray-600 dark:text-gray-400">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
