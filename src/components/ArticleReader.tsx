import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Loader2,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  formatTokenPrice,
  timeAgo,
  type NewsStory,
  type RelatedToken,
} from '../services/eqnNews';
import { CoinLogo } from './CoinLogo';
import { ChannelLogo } from './ChannelLogo';
import { NewsContextCard } from './NewsContextCard';
import { eqnChannel, eqnSourceLogo } from '../data/eqnChannels';

/**
 * The in-app article reader.
 *
 * FOLDEXC is a self-contained intelligence desk: a story is read here,
 * never on the site it came from. The reader is therefore a drawer
 * rather than a link — there is no "read the rest on the original site"
 * affordance anywhere, by design.
 *
 * It carries three things a bare headline cannot:
 *
 *   1. The full body — the AI digest points and the longer paragraphs
 *      eqn publishes for each story.
 *   2. Related assets with live market data, each one click from its
 *      chart or its swap ticket.
 *   3. An AI action bar that turns the story into a market-impact
 *      analysis through the pay.sh gateway.
 */

/** Colour tone per content kind — a small colour-coded chip. */
const KIND_TONE: Record<string, string> = {
  news: 'bg-[var(--surface-sunken)] text-[var(--text-secondary)]',
  macro: 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300',
  listing: 'bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300',
  major: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
  tweet: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
  earn: 'bg-teal-100 text-teal-700 dark:bg-teal-950 dark:text-teal-300',
  oi: 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300',
  price: 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300',
};

export interface ArticleReaderProps {
  /** The story being read, or null when the drawer is closed. */
  story: NewsStory | null;
  /** Called when the reader is dismissed. */
  onClose: () => void;
  /** Open the token detail modal for a symbol. */
  onOpenToken: (symbol: string) => void;
  /** Jump to the trade workspace for a symbol. */
  onTrade: (symbol: string) => void;
  /** Send a prompt to the AI chat workspace. */
  onAsk: (prompt: string) => void;
}

export function ArticleReader({
  story,
  onClose,
  onOpenToken,
  onTrade,
  onAsk,
}: ArticleReaderProps) {
  const [mounted, setMounted] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!story) return;
    setMounted(true);

    // Escape closes the reader.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);

    // Lock the page behind the drawer.
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [story, onClose]);

  if (!story || !mounted) return null;

  const tone = KIND_TONE[story.kind] ?? KIND_TONE.news;
  const tokens = story.relatedTokens ?? [];
  const body = [
    ...(story.points ?? []),
    ...(story.paragraphs ?? []),
  ].filter(Boolean);

  /** The analysis prompt, in the same English shape the feed uses. */
  const analysisPrompt =
    `Analyze the market impact of this headline: "${story.title}". ` +
    `Use on-chain and market data to identify affected tokens and price catalysts.` +
    (tokens.length ? ` Affected tokens: ${tokens.map((t) => t.symbol).join(', ')}.` : '');

  return (
    <div
      className="fixed inset-0 z-[110] flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Article reader"
    >
      {/* Backdrop with blur */}
      <button
        type="button"
        className="absolute inset-0 cursor-default bg-black/40 backdrop-blur-sm"
        onClick={onClose}
        aria-label="Close the article reader"
        tabIndex={-1}
      />

      {/* ── Drawer ──────────────────────────────────────────────── */}
      <div
        ref={panelRef}
        className="relative z-10 flex h-full w-full max-w-[580px] flex-col overflow-hidden border-l-[1.5px] border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-[var(--shadow-hard)] animate-slide-in-right"
      >
        {/* ── Header ────────────────────────────────────────────── */}
        <div className="flex items-start gap-3 border-b border-[var(--surface-line)] px-5 py-4">
          <ChannelLogo
            path={eqnSourceLogo(story.source) ?? eqnChannel(story.channel)?.logo}
            size={22}
            className="rounded-[5px]"
          />

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded-md px-1.5 py-0.5 text-[11px] font-medium ${tone}`}
                title={story.channelLabel}
              >
                {story.channelLabel}
              </span>
              <span className="font-mono text-[11.5px] tabular-nums text-[var(--text-quaternary)]">
                {new Date(story.time).toLocaleString('en-GB', {
                  day: '2-digit',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
              <span className="text-[11.5px] text-[var(--text-quaternary)]">
                {timeAgo(story.time)} ago
              </span>
            </div>
            <p className="mt-0.5 text-[12px] text-[var(--text-tertiary)]">{story.source}</p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="btn-icon !h-8 !w-8 shrink-0"
            aria-label="Close the article reader"
            title="Close"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* ── Scrollable body ──────────────────────────────────── */}
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <h1 className="font-display text-[20px] font-semibold leading-snug text-[var(--text-primary)]">
            {story.title}
          </h1>

          {story.summary && (
            <p className="mt-3 text-[14px] leading-6 text-[var(--text-secondary)]">
              {story.summary}
            </p>
          )}

          {/* The nested reply / quote the post carries. */}
          {story.context && (
            <div className="mt-3">
              <NewsContextCard context={story.context} />
            </div>
          )}

          {/* Full body — the AI digest points and the long paragraphs. */}
          {body.length > 0 && (
            <div className="mt-4 space-y-2.5">
              {body.map((paragraph, i) => (
                <p
                  key={i}
                  className="flex gap-2.5 text-[13.5px] leading-[1.7] text-[var(--text-tertiary)]"
                >
                  <span
                    className="mt-[9px] h-[4px] w-[4px] shrink-0 rounded-full bg-[var(--text-quaternary)]"
                    aria-hidden="true"
                  />
                  <span className="min-w-0">{paragraph}</span>
                </p>
              ))}
            </div>
          )}

          {/* ── Related assets ──────────────────────────────────── */}
          {tokens.length > 0 && (
            <section className="mt-6" aria-label="Related assets">
              <h2 className="font-display text-[14px] font-semibold text-[var(--text-primary)]">
                Related assets &amp; live market data
              </h2>

              <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                {tokens.map((token) => (
                  <AssetCard
                    key={token.symbol}
                    token={token}
                    onOpenChart={() => {
                      // Close the reader first so the token modal is the
                      // only thing on screen — two stacked drawers
                      // fight each other for the backdrop.
                      onClose();
                      onOpenToken(token.symbol);
                    }}
                    onTrade={() => {
                      onClose();
                      onTrade(token.symbol);
                    }}
                  />
                ))}
              </div>
            </section>
          )}
        </div>

        {/* ── AI action bar ─────────────────────────────────────── */}
        <div className="border-t border-[var(--surface-line)] bg-[var(--surface-raised)] px-5 py-4">
          <button
            type="button"
            onClick={() => {
              onAsk(analysisPrompt);
              onClose();
            }}
            className="btn-primary flex w-full items-center justify-center gap-2 !py-2.5 !text-[13px]"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            Analyze Market Impact with AI
          </button>

          {/* Quick follow-up prompts. */}
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {followUpPrompts(story, tokens).map((prompt) => (
              <button
                key={prompt.label}
                type="button"
                onClick={() => {
                  onAsk(prompt.prompt);
                  onClose();
                }}
                className="btn-ghost !px-2 !py-[5px] !text-[11.5px]"
              >
                {prompt.label}
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ────────────────────────────────────────────────────────────────────
   Asset card
   ──────────────────────────────────────────────────────────────────── */

function AssetCard({
  token,
  onOpenChart,
  onTrade,
}: {
  token: RelatedToken;
  onOpenChart: () => void;
  onTrade: () => void;
}) {
  const up = token.change24h >= 0;
  const priced = token.price > 0;
  const isStonk = token.assetType === 'stonk';

  return (
    <div
      className={`rounded-lg border bg-[var(--surface-card)] p-3 ${
        isStonk
          ? 'border-[var(--surface-line-strong)]'
          : 'border-[var(--surface-line)]'
      }`}
    >
      <div className="flex items-center gap-2">
        {isStonk ? (
          <>
            <span
              className="inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-sm border border-[var(--surface-line-strong)] bg-[var(--surface-sunken)] font-mono text-[10px] font-bold uppercase leading-none text-[var(--text-secondary)]"
              aria-hidden="true"
            >
              {token.symbol.slice(0, 2)}
            </span>
            {/* A stonk is labelled as an equity — it must never be
                mistaken for a crypto token. */}
            <span className="ticker-badge">Stock</span>
          </>
        ) : (
          <CoinLogo hash={token.icon} symbol={token.symbol} size={22} />
        )}

        <div className="min-w-0 flex-1">
          <div className="truncate font-mono text-[13px] font-semibold text-[var(--text-primary)]">
            {token.symbol}
          </div>
          <div className="truncate text-[11.5px] text-[var(--text-quaternary)]">
            {token.name}
          </div>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        {priced ? (
          <>
            <span className="font-mono text-[15px] font-semibold tabular-nums text-[var(--text-primary)]">
              {formatTokenPrice(token.price)}
            </span>
            <span
              className={`font-mono text-[12px] font-semibold tabular-nums ${
                up ? 'text-[var(--up)]' : 'text-[var(--down)]'
              }`}
            >
              {up ? '▲' : '▼'}
              {Math.abs(token.change24h).toFixed(2)}%
            </span>
            <span className="text-[10.5px] uppercase tracking-[0.06em] text-[var(--text-quaternary)]">
              {token.priceFromHeadline ? 'From headline' : '24h'}
            </span>
          </>
        ) : (
          <span className="text-[11.5px] text-[var(--text-quaternary)]">
            {isStonk
              ? 'Equity — no crypto price available'
              : 'Price unavailable'}
          </span>
        )}
      </div>

      <div className="mt-2.5 grid grid-cols-2 gap-1.5">
        <button type="button" onClick={onOpenChart} className="btn-ghost !py-1.5 !text-[12px]">
          <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
          Open Chart
        </button>
        <button type="button" onClick={onTrade} className="btn-ghost !py-1.5 !text-[12px]">
          <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
          Quick Trade
        </button>
      </div>
    </div>
  );
}

/* ────────────────────────────────────────────────────────────────────
   Follow-up prompts
   ──────────────────────────────────────────────────────────────────── */

/**
 * The quick prompts offered under the main AI action.
 *
 * They are built from the story itself, so they always ask about the
 * asset the reader is actually looking at.
 */
function followUpPrompts(
  story: NewsStory,
  tokens: RelatedToken[],
): Array<{ label: string; prompt: string }> {
  const symbol = tokens[0]?.symbol;

  const prompts: Array<{ label: string; prompt: string }> = [
    {
      label: 'Summarize this story',
      prompt: `Summarize this crypto market story in three bullet points and state the trader takeaway: "${story.title}".`,
    },
  ];

  if (symbol) {
    prompts.push({
      label: `${symbol} price drivers`,
      prompt: `What is driving the ${symbol} price right now? Use on-chain flows and market data to identify the catalysts and the risks.`,
    });
    prompts.push({
      label: `Whale flows in ${symbol}`,
      prompt: `Summarize the whale flows and holder distribution for ${symbol} over the last 24 hours using Arkham and Nansen, and flag any unusual concentration.`,
    });
  } else {
    prompts.push({
      label: 'Market-wide impact',
      prompt: `Assess the market-wide impact of this story on crypto prices using on-chain and market data: "${story.title}".`,
    });
  }

  return prompts;
}

/* ────────────────────────────────────────────────────────────────────
   Loading placeholder
   ──────────────────────────────────────────────────────────────────── */

/** Kept exported so the feed can show a skeleton while it loads. */
export function ArticleReaderSkeleton() {
  return (
    <div className="flex items-center justify-center gap-2 p-8 text-sm text-[var(--text-tertiary)]">
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
      Loading the article…
    </div>
  );
}
