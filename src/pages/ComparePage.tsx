import { Fragment, type ReactNode, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowDown,
  ArrowRight,
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  Minus,
  Moon,
  Sun,
  Terminal,
} from 'lucide-react';
import {
  COMPARISONS,
  FOLDEXC_CARD_STATS,
  comparisonToMarkdown,
  type CompareCategory,
} from '../data/comparisons';
import { DOCS_URL } from '../components/StandalonePageShell';
import { FoldexcMascot } from '../components/FoldexcMascot';
import { ProviderLogo } from '../components/ProviderLogo';
import { useTheme } from '../hooks/useTheme';

const CATEGORIES: Array<'All' | CompareCategory> = [
  'All',
  'DEX & Aggregators',
  'Analytics & Screeners',
  'Perps & Trading Terminals',
];

function CompareShell({
  competitorName,
  children,
}: {
  competitorName?: string;
  children: ReactNode;
}) {
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="min-h-screen bg-[#F3EFE6] text-[#161513] dark:bg-[#161513] dark:text-[#F2EFE9]">
      <header className="sticky top-0 z-40 border-b border-[#161513]/[0.08] bg-[#F3EFE6]/95 backdrop-blur-sm dark:border-[#F2EFE9]/[0.08] dark:bg-[#161513]/95">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-[13px]">
            <Link to="/" className="flex shrink-0 items-center gap-2 hover:opacity-85">
              <FoldexcMascot size={22} />
              <span className="font-mono text-[13.5px] font-bold tracking-tight text-[#161513] dark:text-[#F2EFE9]">
                FOLDEXC
              </span>
            </Link>
            <span className="text-[#8E897E] dark:text-[#6E6A61]">/</span>
            <Link
              to="/compare"
              className={`shrink-0 font-medium transition-colors ${
                competitorName
                  ? 'text-[#5C5951] hover:text-[#161513] dark:text-[#A39E93] dark:hover:text-[#F2EFE9]'
                  : 'font-semibold text-[#1B4D2E] dark:text-[#4ADE80]'
              }`}
            >
              Compare
            </Link>
            {competitorName && (
              <>
                <span className="hidden text-[#8E897E] sm:inline dark:text-[#6E6A61]">/</span>
                <span className="hidden truncate font-semibold text-[#1B4D2E] sm:inline dark:text-[#4ADE80]">
                  vs {competitorName}
                </span>
              </>
            )}
          </nav>

          <div className="flex shrink-0 items-center gap-3 sm:gap-5">
            {competitorName && (
              <div className="hidden items-center gap-4 text-[13px] font-medium text-[#5C5951] md:flex dark:text-[#A39E93]">
                <a href="#side-by-side" className="hover:text-[#161513] dark:hover:text-[#F2EFE9]">
                  Side by side
                </a>
                <a href="#trade-offs" className="hover:text-[#161513] dark:hover:text-[#F2EFE9]">
                  Trade-offs
                </a>
                <a href="#faq" className="hover:text-[#161513] dark:hover:text-[#F2EFE9]">
                  FAQ
                </a>
              </div>
            )}
            <a
              href={DOCS_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden text-[13px] font-medium text-[#5C5951] hover:text-[#161513] sm:inline dark:text-[#A39E93] dark:hover:text-[#F2EFE9]"
            >
              Docs ↗
            </a>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#161513]/[0.12] text-[#5C5951] hover:text-[#161513] dark:border-[#F2EFE9]/[0.12] dark:text-[#A39E93] dark:hover:text-[#F2EFE9]"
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

      <main className="mx-auto max-w-6xl px-4 py-10 text-[#161513] sm:px-6 dark:text-[#F2EFE9]">
        {children}
      </main>
    </div>
  );
}

export default function ComparePage() {
  const { slug } = useParams<{ slug?: string }>();
  const [categoryFilter, setCategoryFilter] = useState<'All' | CompareCategory>('All');
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [copiedMd, setCopiedMd] = useState(false);

  const profile = slug ? COMPARISONS.find((p) => p.slug === slug) : undefined;

  useEffect(() => {
    document.title = profile
      ? `FOLDEXC vs ${profile.competitor} · FOLDEXC`
      : categoryFilter !== 'All'
        ? `${categoryFilter} · Compare · FOLDEXC`
        : 'Compare Solana Tools · FOLDEXC';
  }, [profile, categoryFilter]);

  useEffect(() => {
    setOpenFaq(0);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [profile]);

  /* ═══════════════════════════════════════════════════════════════
     INDEX PAGE: /compare
     ═══════════════════════════════════════════════════════════════ */
  if (!profile) {
    const visible =
      categoryFilter === 'All'
        ? COMPARISONS
        : COMPARISONS.filter((c) => c.category === categoryFilter);

    return (
      <CompareShell>
        <div className="mb-10">
          <div className="text-[11px] font-semibold uppercase tracking-widest text-[#1B4D2E] dark:text-[#4ADE80]">
            FOLDEXC / Compare
          </div>
          <h1 className="font-editorial mt-2 text-3xl font-normal tracking-tight text-[#161513] sm:text-5xl dark:text-[#F2EFE9]">
            How FOLDEXC compares across the Solana stack.
          </h1>
          <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-[#4A4741] dark:text-[#B6B0A4]">
            Objective, architecture-first comparisons against major Solana DEX aggregators,
            analytics platforms, perps venues, and trading terminals.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-2">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`rounded-full border px-3.5 py-1.5 text-[12.5px] font-medium transition-colors ${
                  categoryFilter === cat
                    ? 'border-[#1B4D2E] bg-[#E2E6DC] font-semibold text-[#1B4D2E] dark:border-[#4ADE80]/60 dark:bg-[#1D2620] dark:text-[#86EFAC]'
                    : 'border-[#161513]/[0.12] bg-transparent text-[#4A4741] hover:border-[#161513]/40 hover:text-[#161513] dark:border-[#F2EFE9]/[0.12] dark:text-[#B6B0A4] dark:hover:text-[#F2EFE9]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {visible.map((item) => (
            <Link
              key={item.slug}
              to={`/compare/${item.slug}`}
              className="group flex flex-col justify-between rounded-2xl border border-[#161513]/[0.1] bg-[#FAF8F3]/60 p-6 transition-colors hover:border-[#1B4D2E] dark:border-[#F2EFE9]/[0.1] dark:bg-[#1E1D1A]/60 dark:hover:border-[#4ADE80]"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 rounded-full border border-[#161513]/[0.1] bg-[#F3EFE6] px-2.5 py-1 text-[11.5px] font-semibold text-[#161513] dark:border-[#F2EFE9]/[0.1] dark:bg-[#161513] dark:text-[#F2EFE9]">
                    <FoldexcMascot size={14} />
                    <span className="text-[#7D786F] dark:text-[#A39E93]">vs</span>
                    <ProviderLogo provider={item.competitor} serviceUrl={`https://${item.domain}`} size={16} />
                    <span>{item.competitor}</span>
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-[#6E6A61] transition-transform group-hover:translate-x-1 dark:text-[#A39E93]" />
                </div>
                <div className="mt-3 text-[11px] font-medium text-[#1B4D2E] dark:text-[#4ADE80]">
                  {item.category}
                </div>
                <h2 className="font-editorial mt-1 text-xl font-normal leading-snug text-[#161513] dark:text-[#F2EFE9]">
                  FOLDEXC vs {item.competitor}
                </h2>
                <p className="mt-2 line-clamp-3 text-[14px] leading-relaxed text-[#4A4741] dark:text-[#B6B0A4]">
                  {item.shortAnswer}
                </p>
              </div>
              <div className="mt-5 border-t border-[#161513]/[0.08] pt-3 text-[12.5px] font-semibold text-[#1B4D2E] dark:border-[#F2EFE9]/[0.08] dark:text-[#4ADE80]">
                Read full comparison →
              </div>
            </Link>
          ))}
        </div>
      </CompareShell>
    );
  }

  /* ═══════════════════════════════════════════════════════════════
     DETAIL PAGE: /compare/:slug (9-Block Editorial Layout)
     ═══════════════════════════════════════════════════════════════ */
  const mcpCmd = 'npx foldexc-mcp --gateway https://x402.foldexc.xyz/mcp';
  const otherComparisons = COMPARISONS.filter((c) => c.slug !== profile.slug).concat(
    COMPARISONS.filter((c) => c.slug === profile.slug),
  );

  const handleCopyCmd = () => {
    void navigator.clipboard?.writeText(mcpCmd);
    setCopiedCmd(true);
    window.setTimeout(() => setCopiedCmd(false), 1800);
  };

  const handleCopyMarkdown = () => {
    void navigator.clipboard?.writeText(comparisonToMarkdown(profile));
    setCopiedMd(true);
    window.setTimeout(() => setCopiedMd(false), 1800);
  };

  const handleOpenMarkdown = () => {
    const md = comparisonToMarkdown(profile);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <CompareShell competitorName={profile.competitor}>
      {/* ── Hero VS Cards ── */}
      <section className="pt-2">
        <div className="inline-flex items-center gap-2 rounded-full border border-[#161513]/[0.1] bg-[#FAF8F3]/60 px-3 py-1 text-[11.5px] font-medium text-[#4A4741] dark:border-[#F2EFE9]/[0.1] dark:bg-[#1E1D1A]/60 dark:text-[#B6B0A4]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#1B4D2E] dark:bg-[#4ADE80]" />
          Facts last checked 2 December 2026
        </div>

        <h1 className="font-editorial mt-4 text-4xl font-normal tracking-tight text-[#161513] sm:text-5xl dark:text-[#F2EFE9]">
          FOLDEXC vs {profile.competitor}
        </h1>
        <p className="mt-3 max-w-3xl text-[15.5px] leading-relaxed text-[#4A4741] dark:text-[#B6B0A4]">
          {profile.tagline}
        </p>

        {/* Dual VS Cards */}
        <div className="relative mt-8 grid grid-cols-1 items-stretch gap-4 md:grid-cols-2 md:gap-8">
          {/* Left Card: FOLDEXC */}
          <div className="rounded-2xl border-2 border-[#1B4D2E] bg-[#FAF8F3]/70 p-6 dark:border-[#4ADE80] dark:bg-[#1E1D1A]/70">
            <div className="flex items-center gap-2.5 border-b border-[#161513]/[0.08] pb-4 dark:border-[#F2EFE9]/[0.08]">
              <FoldexcMascot size={24} />
              <div>
                <div className="text-[14px] font-bold text-[#161513] dark:text-[#F2EFE9]">FOLDEXC</div>
                <div className="font-mono text-[11px] text-[#6E6A61] dark:text-[#A39E93]">
                  x402.foldexc.xyz
                </div>
              </div>
              <span className="ml-auto rounded-full bg-[#1B4D2E]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#1B4D2E] dark:bg-[#4ADE80]/15 dark:text-[#4ADE80]">
                Solana-Native
              </span>
            </div>
            <dl className="mt-4 space-y-3 text-[13px]">
              {FOLDEXC_CARD_STATS.map((s) => (
                <div key={s.label} className="flex items-baseline justify-between gap-3">
                  <dt className="shrink-0 text-[#6E6A61] dark:text-[#A39E93]">{s.label}</dt>
                  <dd className="text-right font-medium tabular-nums text-[#1B4D2E] dark:text-[#4ADE80]">
                    {s.value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          {/* Center VS Badge */}
          <div className="pointer-events-none absolute left-1/2 top-1/2 z-10 hidden h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-[#161513]/[0.12] bg-[#F3EFE6] font-mono text-[11px] font-bold text-[#161513] shadow-sm md:flex dark:border-[#F2EFE9]/[0.12] dark:bg-[#161513] dark:text-[#F2EFE9]">
            VS
          </div>

          {/* Right Card: Competitor */}
          <div className="rounded-2xl border border-[#161513]/[0.1] bg-[#FAF8F3]/70 p-6 dark:border-[#F2EFE9]/[0.1] dark:bg-[#1E1D1A]/70">
            <div className="flex items-center gap-2.5 border-b border-[#161513]/[0.08] pb-4 dark:border-[#F2EFE9]/[0.08]">
              <ProviderLogo
                provider={profile.competitor}
                serviceUrl={`https://${profile.domain}`}
                size={26}
              />
              <div>
                <div className="text-[14px] font-bold text-[#161513] dark:text-[#F2EFE9]">
                  {profile.competitor}
                </div>
                <div className="font-mono text-[11px] text-[#6E6A61] dark:text-[#A39E93]">
                  {profile.domain}
                </div>
              </div>
            </div>
            <dl className="mt-4 space-y-3 text-[13px]">
              {profile.competitorStats.map((s) => (
                <div key={s.label} className="flex items-baseline justify-between gap-3">
                  <dt className="shrink-0 text-[#6E6A61] dark:text-[#A39E93]">{s.label}</dt>
                  <dd className="text-right font-medium tabular-nums text-[#161513] dark:text-[#F2EFE9]">
                    {s.value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </div>

        {/* CTAs + Horizontal TOC */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <a
              href="#side-by-side"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#161513]/[0.12] bg-transparent px-4 py-2 text-[12.5px] font-semibold text-[#161513] hover:border-[#161513] dark:border-[#F2EFE9]/[0.12] dark:text-[#F2EFE9] dark:hover:border-[#F2EFE9]"
            >
              <span>See the side by side</span>
              <ArrowDown className="h-3.5 w-3.5" />
            </a>
            <Link
              to="/trade"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#1B4D2E] px-5 py-2 text-[12.5px] font-semibold text-[#F3EFE6] hover:opacity-90 dark:bg-[#4ADE80] dark:text-[#161513]"
            >
              <span>Open App</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <nav
            aria-label="Page sections"
            className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-[#6E6A61] dark:text-[#A39E93]"
          >
            <a href="#short-answer" className="hover:text-[#161513] dark:hover:text-[#F2EFE9]">Short answer</a>
            <span>·</span>
            <a href="#which-one-fits" className="hover:text-[#161513] dark:hover:text-[#F2EFE9]">Which one fits</a>
            <span>·</span>
            <a href="#side-by-side" className="hover:text-[#161513] dark:hover:text-[#F2EFE9]">Side by side</a>
            <span>·</span>
            <a href="#trade-offs" className="hover:text-[#161513] dark:hover:text-[#F2EFE9]">Trade-offs</a>
            <span>·</span>
            <a href="#using-both" className="hover:text-[#161513] dark:hover:text-[#F2EFE9]">Using both</a>
            <span>·</span>
            <a href="#faq" className="hover:text-[#161513] dark:hover:text-[#F2EFE9]">FAQ</a>
            <span>·</span>
            <a href="#sources" className="hover:text-[#161513] dark:hover:text-[#F2EFE9]">Sources</a>
          </nav>
        </div>
      </section>

      {/* ── The Short Answer ── */}
      <section
        id="short-answer"
        className="mt-12 border-t border-[#161513]/[0.08] pt-10 dark:border-[#F2EFE9]/[0.08]"
      >
        <div className="text-[11px] font-semibold uppercase tracking-widest text-[#1B4D2E] dark:text-[#4ADE80]">
          The Short Answer
        </div>
        <p className="mt-3 max-w-4xl text-[15.5px] leading-relaxed text-[#4A4741] dark:text-[#B6B0A4]">
          {profile.shortAnswer}
        </p>
      </section>

      {/* ── Which One Fits (2 columns) ── */}
      <section
        id="which-one-fits"
        className="mt-12 grid grid-cols-1 gap-8 border-t border-[#161513]/[0.08] pt-10 md:grid-cols-2 dark:border-[#F2EFE9]/[0.08]"
      >
        <div className="rounded-2xl border border-[#161513]/[0.1] bg-[#FAF8F3]/50 p-6 dark:border-[#F2EFE9]/[0.1] dark:bg-[#1E1D1A]/50">
          <h2 className="font-editorial text-2xl font-normal text-[#161513] dark:text-[#F2EFE9]">
            Choose {profile.competitor} if
          </h2>
          <ul className="mt-4 space-y-3 text-[14.5px] leading-relaxed text-[#4A4741] dark:text-[#B6B0A4]">
            {profile.chooseCompetitorIf.map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <Minus className="mt-1.5 h-3.5 w-3.5 shrink-0 text-[#7D786F]" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-2xl border border-[#1B4D2E]/35 bg-[#FAF8F3]/50 p-6 dark:border-[#4ADE80]/35 dark:bg-[#1E1D1A]/50">
          <h2 className="font-editorial text-2xl font-normal text-[#161513] dark:text-[#F2EFE9]">
            Choose FOLDEXC if
          </h2>
          <ul className="mt-4 space-y-3 text-[14.5px] leading-relaxed text-[#161513] dark:text-[#F2EFE9]">
            {profile.chooseFoldexcIf.map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <Check className="mt-1.5 h-3.5 w-3.5 shrink-0 text-[#1B4D2E] dark:text-[#4ADE80]" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ── Side by side (Flat Editorial Table directly on Warm Paper) ── */}
      <section
        id="side-by-side"
        className="mt-14 border-t border-[#161513]/[0.08] pt-10 dark:border-[#F2EFE9]/[0.08]"
      >
        <h2 className="font-editorial text-3xl font-normal text-[#161513] dark:text-[#F2EFE9]">
          Side by side
        </h2>
        <div className="mt-6 overflow-x-auto">
          <table className="w-full min-w-[700px] table-fixed border-collapse text-left">
            <thead>
              <tr className="border-b border-[#161513]/[0.12] text-[12px] font-semibold uppercase tracking-wider text-[#6E6A61] dark:border-[#F2EFE9]/[0.12] dark:text-[#A39E93]">
                <th className="w-[24%] py-3.5 pr-6 font-semibold">Capability</th>
                <th className="w-[38%] py-3.5 pr-6 font-semibold text-[#1B4D2E] dark:text-[#4ADE80]">
                  FOLDEXC
                </th>
                <th className="w-[38%] py-3.5 font-semibold">{profile.competitor}</th>
              </tr>
            </thead>
            <tbody>
              {profile.sideBySideGroups.map((group) => (
                <Fragment key={group.title}>
                  <tr className="border-b border-[#161513]/[0.08] dark:border-[#F2EFE9]/[0.08]">
                    <td
                      colSpan={3}
                      className="pt-8 pb-2.5 text-[11px] font-semibold uppercase tracking-widest text-[#1B4D2E] dark:text-[#4ADE80]"
                    >
                      {group.title}
                    </td>
                  </tr>
                  {group.rows.map((r) => (
                    <tr
                      key={r.feature}
                      className="border-b border-[#161513]/[0.08] align-top dark:border-[#F2EFE9]/[0.08]"
                    >
                      <td className="py-5 pr-6 text-[14.5px] font-medium leading-relaxed text-[#161513] dark:text-[#F2EFE9]">
                        {r.feature}
                      </td>
                      <td className="py-5 pr-6 text-[14.5px] leading-relaxed text-[#161513] dark:text-[#F2EFE9]">
                        {r.foldexc}
                      </td>
                      <td className="py-5 text-[14.5px] leading-relaxed text-[#4A4741] dark:text-[#B6B0A4]">
                        {r.competitor}
                      </td>
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* ── Centered 0% additional fee. Editorial Block ── */}
      <section className="my-14 border-y border-[#161513]/[0.08] py-14 text-center dark:border-[#F2EFE9]/[0.08]">
        <h2 className="font-editorial text-3xl font-normal tracking-tight text-[#161513] sm:text-4xl dark:text-[#F2EFE9]">
          0% additional fee.
        </h2>
        <div className="mt-5 inline-flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 rounded-2xl bg-[#161513] px-6 py-3.5 font-mono text-[13.5px] tabular-nums text-[#F3EFE6] dark:border dark:border-[#F2EFE9]/[0.14] dark:bg-[#1E1D1A]">
          <span>$ provider rate</span>
          <span className="font-semibold text-[#4ADE80]">+ $0.000 markup</span>
          <span>= your price</span>
        </div>
        <p className="mt-4 font-mono text-[12px] text-[#5C5951] dark:text-[#A39E93]">
          &rsaquo; direct upstream Solana &amp; data provider rates · settled per call in SPL USDC
        </p>
      </section>

      {/* ── The Trade-off (01–05) & Using Together ── */}
      <section id="trade-offs" className="pt-2">
        <h2 className="font-editorial text-3xl font-normal text-[#161513] dark:text-[#F2EFE9]">
          The trade-off
        </h2>
        <div className="mt-6 divide-y divide-[#161513]/[0.08] border-y border-[#161513]/[0.08] dark:divide-[#F2EFE9]/[0.08] dark:border-[#F2EFE9]/[0.08]">
          {profile.tradeOffs.map((t) => (
            <div key={t.num} className="grid grid-cols-1 gap-5 py-6 md:grid-cols-12">
              <div className="md:col-span-4">
                <span className="font-mono text-[11px] font-semibold tabular-nums text-[#1B4D2E] dark:text-[#4ADE80]">
                  {t.num}
                </span>
                <h3 className="mt-1 text-[15.5px] font-semibold text-[#161513] dark:text-[#F2EFE9]">
                  {t.title}
                </h3>
              </div>
              <div className="md:col-span-4">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6E6A61] dark:text-[#A39E93]">
                  Where {profile.competitor} does best
                </div>
                <p className="mt-1.5 text-[14.5px] leading-relaxed text-[#4A4741] dark:text-[#B6B0A4]">
                  {t.competitorBest}
                </p>
              </div>
              <div className="md:col-span-4">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#1B4D2E] dark:text-[#4ADE80]">
                  Where FOLDEXC is the better choice
                </div>
                <p className="mt-1.5 text-[14.5px] leading-relaxed text-[#161513] dark:text-[#F2EFE9]">
                  {t.foldexcBest}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section
        id="using-both"
        className="mt-12 rounded-2xl border border-[#161513]/[0.1] bg-[#FAF8F3]/60 p-6 sm:p-8 dark:border-[#F2EFE9]/[0.1] dark:bg-[#1E1D1A]/60"
      >
        <div className="text-[11px] font-semibold uppercase tracking-widest text-[#1B4D2E] dark:text-[#4ADE80]">
          Not either-or
        </div>
        <h2 className="font-editorial mt-1.5 text-2xl font-normal text-[#161513] sm:text-3xl dark:text-[#F2EFE9]">
          Using {profile.competitor} and FOLDEXC together
        </h2>
        <p className="mt-2.5 max-w-3xl text-[14.5px] leading-relaxed text-[#4A4741] dark:text-[#B6B0A4]">
          {profile.usingTogether.summary}
        </p>

        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
          {profile.usingTogether.steps.map((st) => (
            <div
              key={st.title}
              className="rounded-xl border border-[#161513]/[0.08] bg-[#F3EFE6] p-4 dark:border-[#F2EFE9]/[0.08] dark:bg-[#161513]"
            >
              <div className="text-[13.5px] font-semibold text-[#161513] dark:text-[#F2EFE9]">
                {st.title}
              </div>
              <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#4A4741] dark:text-[#B6B0A4]">
                {st.detail}
              </p>
            </div>
          ))}
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#2A2926] bg-[#161513] px-4 py-3 text-[#F3EFE6]">
          <div className="flex items-center gap-2.5 font-mono text-[12px]">
            <Terminal className="h-4 w-4 text-[#4ADE80]" />
            <code>{mcpCmd}</code>
          </div>
          <button
            type="button"
            onClick={handleCopyCmd}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#2E2C27] bg-[#1E1D1A] px-3 py-1 font-mono text-[11.5px] text-[#F3EFE6] hover:border-[#4ADE80]"
          >
            {copiedCmd ? <Check className="h-3.5 w-3.5 text-[#4ADE80]" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copiedCmd ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </section>

      {/* ── FAQ, Sources & Copy Markdown ── */}
      <section
        id="faq"
        className="mt-12 border-t border-[#161513]/[0.08] pt-10 dark:border-[#F2EFE9]/[0.08]"
      >
        <h2 className="font-editorial text-3xl font-normal text-[#161513] dark:text-[#F2EFE9]">
          FAQ
        </h2>
        <div className="mt-5 space-y-2.5">
          {profile.faqs.map((faq, idx) => {
            const open = openFaq === idx;
            return (
              <div
                key={faq.q}
                className="rounded-xl border border-[#161513]/[0.1] bg-[#FAF8F3]/50 dark:border-[#F2EFE9]/[0.1] dark:bg-[#1E1D1A]/50"
              >
                <button
                  type="button"
                  onClick={() => setOpenFaq(open ? null : idx)}
                  aria-expanded={open}
                  className="flex w-full items-center justify-between px-5 py-3.5 text-left text-[14.5px] font-semibold text-[#161513] dark:text-[#F2EFE9]"
                >
                  <span>{faq.q}</span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
                  />
                </button>
                {open && (
                  <div className="border-t border-[#161513]/[0.08] px-5 py-3.5 text-[14px] leading-relaxed text-[#4A4741] dark:border-[#F2EFE9]/[0.08] dark:text-[#B6B0A4]">
                    {faq.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section
        id="sources"
        className="mt-10 border-t border-[#161513]/[0.08] pt-8 dark:border-[#F2EFE9]/[0.08]"
      >
        <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6E6A61] dark:text-[#A39E93]">
          Sources
        </div>
        <div className="mt-2.5 flex flex-wrap gap-3">
          {profile.sources.map((src) => (
            <a
              key={src.url}
              href={src.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#161513]/[0.1] bg-[#FAF8F3]/60 px-3 py-1.5 text-[12.5px] font-medium text-[#161513] hover:border-[#1B4D2E] dark:border-[#F2EFE9]/[0.1] dark:bg-[#1E1D1A]/60 dark:text-[#F2EFE9] dark:hover:border-[#4ADE80]"
            >
              <span>{src.label}</span>
              <ExternalLink className="h-3 w-3 opacity-70" />
            </a>
          ))}
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#161513]/[0.1] bg-[#FAF8F3]/60 px-5 py-4 dark:border-[#F2EFE9]/[0.1] dark:bg-[#1E1D1A]/60">
          <div className="text-[13.5px] font-medium text-[#161513] dark:text-[#F2EFE9]">
            This page as markdown, for your agent or notes
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyMarkdown}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#161513]/[0.12] bg-[#F3EFE6] px-3.5 py-1.5 text-[12px] font-semibold text-[#161513] hover:border-[#1B4D2E] dark:border-[#F2EFE9]/[0.12] dark:bg-[#161513] dark:text-[#F2EFE9] dark:hover:border-[#4ADE80]"
            >
              {copiedMd ? <Check className="h-3.5 w-3.5 text-[#1B4D2E] dark:text-[#4ADE80]" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedMd ? 'Copied' : 'Copy markdown'}</span>
            </button>
            <button
              type="button"
              onClick={handleOpenMarkdown}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#161513] px-3.5 py-1.5 text-[12px] font-semibold text-[#F3EFE6] hover:opacity-90 dark:bg-[#F2EFE9] dark:text-[#161513]"
            >
              <span>Open markdown ↗</span>
            </button>
          </div>
        </div>
      </section>

      {/* ── Other comparisons Grid ── */}
      <section className="mt-12 border-t border-[#161513]/[0.08] pt-10 dark:border-[#F2EFE9]/[0.08]">
        <div className="flex items-center justify-between gap-4">
          <h2 className="font-editorial text-2xl font-normal text-[#161513] dark:text-[#F2EFE9]">
            Other comparisons
          </h2>
          <Link
            to="/compare"
            className="text-[12.5px] font-semibold text-[#1B4D2E] hover:underline dark:text-[#4ADE80]"
          >
            All comparisons →
          </Link>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {otherComparisons.map((item) => (
            <Link
              key={item.slug}
              to={`/compare/${item.slug}`}
              className={`flex items-center justify-between gap-3 rounded-xl border p-4 transition-colors ${
                item.slug === profile.slug
                  ? 'border-[#1B4D2E] bg-[#1B4D2E]/5 dark:border-[#4ADE80]/60 dark:bg-[#4ADE80]/5'
                  : 'border-[#161513]/[0.1] bg-[#FAF8F3]/60 hover:border-[#1B4D2E] dark:border-[#F2EFE9]/[0.1] dark:bg-[#1E1D1A]/60 dark:hover:border-[#4ADE80]'
              }`}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <ProviderLogo
                  provider={item.competitor}
                  serviceUrl={`https://${item.domain}`}
                  size={22}
                />
                <div className="min-w-0">
                  <div className="truncate text-[13px] font-semibold text-[#161513] dark:text-[#F2EFE9]">
                    FOLDEXC vs {item.competitor}
                  </div>
                  <div className="truncate text-[11.5px] text-[#6E6A61] dark:text-[#A39E93]">
                    {item.category}
                  </div>
                </div>
              </div>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#6E6A61] dark:text-[#A39E93]" />
            </Link>
          ))}
        </div>
      </section>
    </CompareShell>
  );
}
