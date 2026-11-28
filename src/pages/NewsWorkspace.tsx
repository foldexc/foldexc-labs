import { useEffect, useMemo, useState } from 'react';
import { Loader2, Search, Sparkles, Zap } from 'lucide-react';
import {
  fetchChannelCounts,
  fetchNews,
  fetchNewsStory,
  type MarketCoin,
  type NewsFeed,
  type NewsStory,
  type RelatedToken,
} from '../services/eqnNews';
import { eqnChannel, eqnSourceLogo } from '../data/eqnChannels';
import { registerFeedEquities } from '../services/feedEquities';
import { ChannelLogo } from '../components/ChannelLogo';
import { ArticleReader } from '../components/ArticleReader';
import { ChannelRail } from '../components/ChannelRail';
import { NewsAssetPill } from '../components/NewsAssetPill';
import { NewsContextCard } from '../components/NewsContextCard';
import { NewsMarketRail } from '../components/NewsMarketRail';import { useWorkspace } from '../context/WorkspaceProvider';
import { useMarketData } from '../context/MarketDataProvider';

/**
 * The news workspace — a 1:1 clone of eqn.news' flash newswire.
 *
 * Every dimension on this page was measured off the live page over
 * CDP rather than guessed:
 *
 *   - the page is a three-column grid at `232px · 1fr · 344px` with a
 *     20px gutter, capped at 1440px
 *   - the left rail is sticky and carries the sixteen channels in four
 *     bands, each with its logo and its live count
 *   - the centre column is the `24/7 Newswire` timeline: a header with
 *     the title, a filter field and a live badge, then date dividers,
 *     then the rows
 *   - a row is a five-column grid at `76px · 24px · 28px · 14px · 1fr`:
 *     the timestamp, the timeline spine, the channel mark, the gap and
 *     the body
 *   - the timestamp is 13px mono with tabular figures, the headline is
 *     16px semibold on a 24px line height, and the asset pills are
 *     26px tall with a 16px round logo
 *
 * Smoney is an English product, so every label here is English — the
 * reference page is Chinese and its structure, not its copy, is what
 * is being cloned.
 *
 * There are no outbound links. A headline opens the in-app article
 * reader, an asset pill opens the token detail modal, and the two
 * action buttons hand the story to the AI chat or the trade ticket.
 */

/** The live-feed poll interval. */
const POLL_MS = 30_000;

/** One date group in the timeline. */
interface DateGroup {
  /** The midnight timestamp of the day — the group's identity. */
  day: number;
  /** `Nov 27` */
  label: string;
  /** `Today` / `Yesterday` / the weekday name. */
  caption: string;
  /** The stories in this group, newest first. */
  items: NewsStory[];
}

export default function NewsWorkspace() {
  const { sendToChat, sendToTrade, openTokenModal, newsFilterSymbol, setNewsFilterSymbol } =
    useWorkspace();
  const { setWorkspace } = useWorkspace();
  const { bySymbol, snapshot, native } = useMarketData();

  const [feed, setFeed] = useState<NewsFeed | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [symbol, setSymbol] = useState('');
  /** The free-text headline filter. */
  const [query, setQuery] = useState('');
  /** Active channel filter — empty means "the default set". */
  const [channel, setChannel] = useState('');
  /** The per-channel counts for the left rail. */
  const [counts, setCounts] = useState<Record<string, number>>({});
  /** The most recent story per channel, for the date badges. */
  const [lastActive, setLastActive] = useState<Record<string, number>>({});
  /** The sum of every channel's count. */
  const [channelTotal, setChannelTotal] = useState(0);
  /** The story open in the in-app article reader. */
  const [reading, setReading] = useState<NewsStory | null>(null);

  /**
   * Open the in-app reader for a story.
   *
   * The feed row carries the digest, but the upstream REST API has the
   * whole article — every paragraph, in every language. The reader
   * opens immediately with what it has and swaps in the full story when
   * the request lands, so the reader never feels like it is waiting.
   */
  function openArticle(story: NewsStory) {
    setReading(story);
    void fetchNewsStory(story.id).then((full) => {
      if (!full) return;
      setReading((current) => (current && current.id === full.id ? full : current));
    });
  }

  // The left rail's Quick Channels link into a specific channel with
  // `?ch=key`. Read it once on mount so the deep link lands on the
  // right filter instead of the default feed.
  useEffect(() => {
    const ch = new URLSearchParams(window.location.search).get('ch');
    if (ch && ch.trim()) setChannel(ch.trim());
  }, []);

  /**
   * The token modal can push a symbol filter onto this page — the
   * "Filter the newswire by {SYMBOL}" button closes the modal and
   * lands here. The local input follows so the two never disagree.
   */
  useEffect(() => {
    setSymbol(newsFilterSymbol ?? '');
  }, [newsFilterSymbol]);

  async function load() {
    setError(null);
    try {
      const channels = channel ? [channel] : undefined;
      const next = await fetchNews({ limit: 60, channels });
      setFeed(next);
      registerFeedEquities(next);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setLoading(true);
    void load();
    // eqn.news publishes on a 1s cadence server-side; a 30s client poll
    // is enough to feel live without hammering upstream.
    const t = window.setInterval(() => void load(), POLL_MS);
    return () => window.clearInterval(t);
  }, [channel]);

  // The rail's counts are fetched once and refreshed on the same poll.
  useEffect(() => {
    let alive = true;
    const pull = () => {
      void fetchChannelCounts()
        .then((c) => {
          if (!alive) return;
          setCounts(c.counts);
          setLastActive(c.lastActive);
          setChannelTotal(c.total);
        })
        .catch(() => {
          /* a failed count must never break the rail */
        });
    };
    pull();
    const t = window.setInterval(pull, 60_000);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
  }, []);

  const items = feed?.items ?? [];

  /**
   * The assets the side panels list.
   *
   * The market rail shows the market-cap heatmap and the movers, and
   * both need the full snapshot including the tokenised equities — a
   * headline about NVIDIA must be able to reach a panel entry.
   */
  const marketCoins = useMemo(() => {
    const all = snapshot?.coins ?? [];
    const crypto = native.length ? native : all.filter((c) => c.group === 0);
    return crypto.filter((c) => c.price > 0);
  }, [snapshot, native]);

  /* ── Filtering ──────────────────────────────────────────────── */

  const visible = useMemo(() => {
    const q = query.trim().toUpperCase();
    const sym = symbol.trim().toUpperCase();

    return items.filter((item) => {
      if (sym) {
        const hit =
          item.coins.some((c) => c.toUpperCase().includes(sym)) ||
          (item.relatedTokens ?? []).some((t) => t.symbol.toUpperCase().includes(sym));
        if (!hit) return false;
      }

      if (q) {
        const hit =
          item.title.toUpperCase().includes(q) ||
          item.summary.toUpperCase().includes(q) ||
          item.source.toUpperCase().includes(q) ||
          item.channelLabel.toUpperCase().includes(q) ||
          (item.relatedTokens ?? []).some((t) => t.symbol.toUpperCase().includes(q));
        if (!hit) return false;
      }

      return true;
    });
  }, [items, query, symbol]);

  /* ── Date grouping ──────────────────────────────────────────── */

  const groups = useMemo(() => groupByDate(visible), [visible]);

  /** The timestamp of the newest story — the "latest" readout. */
  const latest = items[0]?.time ?? null;

  return (
    /*
     * The page owns its scroll container.
     *
     * The app shell is a fixed-height frame (`h-screen overflow-hidden`)
     * and `<main>` is `overflow-hidden`, so a page that does not make
     * its own scroll container simply cannot be scrolled — the wheel
     * event has nowhere to go. `min-h-0` lets this flex child shrink
     * below its content height so `flex-1` resolves against the
     * *viewport* rather than the content, and `overflow-y-auto` turns
     * the leftover into the scroll range.
     *
     * `pb-24` clears the floating AI command bar that sits over the
     * bottom of the centre column.
     */
    <div className="min-h-0 flex-1 overflow-y-auto pb-24">
      {/*
        The three-column grid.

        eqn's own is `232px 776px 344px` with a 20px gutter, and the
        whole thing is capped at 1440px. The centre column is the one
        that flexes; the two rails keep their width so the feed's line
        length never changes.
      */}
      <div className="mx-auto grid w-full max-w-[1440px] grid-cols-1 gap-5 px-6 py-5 xl:grid-cols-[220px_minmax(0,1fr)_290px]">
        {/* ── Left · the channels rail ──────────────────────── */}
        <ChannelRail
          active={channel}
          counts={counts}
          lastActive={lastActive}
          total={channelTotal}
          onSelect={setChannel}
        />

        {/* ── Centre · the newswire ─────────────────────────── */}
        <section className="news-feed min-w-0" aria-label="24/7 newswire">
          {/* The feed header. */}
          <header className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <h1 className="text-[19px] font-semibold leading-[1.3] tracking-[-0.015em] text-[var(--text-primary)]">
              24/7 Newswire
            </h1>

            {latest && (
              <span className="text-[12.5px] text-[var(--text-tertiary)]">
                Latest{' '}
                <span className="font-mono tabular-nums text-[var(--text-primary)]">
                  {clockOf(latest)}
                </span>
              </span>
            )}

            {/* The filter field. */}
            <div className="relative ml-auto">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-[14px] w-[14px] -translate-y-1/2 text-[var(--text-quaternary)]"
                aria-hidden="true"
              />
              <input
                className="news-feed-search"
                placeholder="Filter headlines or ticker..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Filter headlines"
              />
            </div>

            {/* The live pill. */}
            <span className="news-live-pill">
              <span className="live-dot" aria-hidden="true" />
              Live
            </span>
          </header>

          {/* The timeline. */}
          {loading && items.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-24 text-[13px] text-[var(--text-tertiary)]">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Loading the newswire…
            </div>
          ) : error && items.length === 0 ? (
            <div className="news-feed-card mt-4 px-5 py-6 text-center">
              <p className="text-[13px] text-[var(--text-secondary)]">{error}</p>
              <button
                type="button"
                onClick={() => void load()}
                className="btn-ghost mt-3 !py-1.5 text-[12px]"
              >
                Try again
              </button>
            </div>
          ) : groups.length === 0 ? (
            <div className="py-24 text-center">
              <p className="text-[13px] text-[var(--text-tertiary)]">
                No stories match this filter.
              </p>
            </div>
          ) : (
            <div className="news-feed-card mt-4 px-5 pb-3 pt-1">
              {groups.map((group) => (
                <section key={group.day}>
                  {/* The date divider. */}
                  <div className="news-date-head">
                    <span className="news-date-label">{group.label}</span>
                    <span className="news-date-caption">{group.caption}</span>
                    <span className="news-date-count">
                      {group.items.length} {group.items.length === 1 ? 'item' : 'items'}
                    </span>
                  </div>

                  {group.items.map((item, i) => (
                    <NewsRow
                      key={item.id}
                      item={item}
                      fresh={i === 0 && group === groups[0]}
                      onAsk={sendToChat}
                      onTrade={sendToTrade}
                      onOpenToken={openTokenModal}
                      onOpenArticle={() => openArticle(item)}
                      coinBySymbol={bySymbol}
                    />
                  ))}
                </section>
              ))}
            </div>
          )}
        </section>

        {/* ── Right · the market rail ───────────────────────── */}
        <NewsMarketRail
          snapshot={snapshot}
          coins={marketCoins}
          onOpenToken={openTokenModal}
          onOpenMarkets={() => setWorkspace('markets')}
        />
      </div>

      {/* ── In-app article reader ─────────────────────────────── */}
      <ArticleReader
        story={reading}
        onClose={() => setReading(null)}
        onOpenToken={openTokenModal}
        onTrade={sendToTrade}
        onAsk={sendToChat}
      />
    </div>
  );
}

/* ────────────────────────────────────────────────────────────────────
   One newswire row
   ──────────────────────────────────────────────────────────────────── */

function NewsRow({
  item,
  fresh,
  onAsk,
  onTrade,
  onOpenToken,
  onOpenArticle,
  coinBySymbol,
}: {
  item: NewsStory;
  /** True for the very first row of the feed. */
  fresh: boolean;
  onAsk: (prompt: string) => void;
  onTrade: (symbol: string) => void;
  onOpenToken: (symbol: string) => void;
  /** Opens the in-app article reader for this story. */
  onOpenArticle: () => void;
  coinBySymbol: Map<string, MarketCoin>;
}) {
  // The feed carries a coin list; the first entry is the pair the
  // "Trade" button opens.
  const tradeSymbol = item.coins[0] ?? item.relatedTokens?.[0]?.symbol;

  /**
   * The asset pills under a story.
   *
   * `relatedTokens` is the priced list the gateway resolved — it
   * already carries a live price and 24h move. When it is empty the
   * story's own `coins[]` tags are used instead, and the live market
   * snapshot fills in the price.
   */
  const pills = useMemo<RelatedToken[]>(() => {
    const resolved = item.relatedTokens ?? [];
    if (resolved.length > 0) return resolved;

    return item.coins
      .map((symbol) => {
        const sym = symbol.toUpperCase();
        const coin = coinBySymbol.get(sym);
        return {
          symbol: sym,
          name: coin?.name ?? sym,
          assetType: 'crypto' as const,
          price: coin?.price ?? 0,
          change24h: coin?.change24h ?? 0,
          icon: coin?.icon ?? '',
          rank: coin?.rank ?? 0,
          priceFromHeadline: false,
        } satisfies RelatedToken;
      })
      .filter((t) => coinBySymbol.has(t.symbol));
  }, [item.relatedTokens, item.coins, coinBySymbol]);

  const logo =
    item.sourceIcon ?? eqnSourceLogo(item.source) ?? eqnChannel(item.channel)?.logo;

  return (
    <article className="news-row">
      {/* ── The timestamp ────────────────────────────────────── */}
      <div className="news-row-when">
        <time
          className={`font-mono text-[13px] font-semibold tabular-nums tracking-[-0.01em] ${
            fresh ? 'text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'
          }`}
          dateTime={new Date(item.time).toISOString()}
          title={new Date(item.time).toLocaleString('en-GB')}
        >
          {clockOf(item.time)}
        </time>
      </div>

      {/* ── The spine ───────────────────────────────────────── */}
      <div className="news-row-spine" aria-hidden="true">
        <span className="news-row-node" data-fresh={fresh} />
      </div>

      {/* ── The channel mark ─────────────────────────────────── */}
      <div className="news-row-tags">
        <ChannelLogo path={logo} size={18} className="rounded-[4px]" />
      </div>

      {/* ── The gap ──────────────────────────────────────────── */}
      <div className="news-row-gap" aria-hidden="true" />

      {/* ── The body ─────────────────────────────────────────── */}
      {/*
        The whole body is clickable and opens the in-app reader. The
        asset pills and the action buttons stop the click so they keep
        their own behaviour.
      */}
      <div
        className="news-row-body"
        onClick={onOpenArticle}
        role="button"
        tabIndex={0}
        aria-label={`Read the full story: ${item.title}`}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpenArticle();
          }
        }}
      >
        {/* The headline and the two actions share a row: the text
            takes the space it needs and the actions sit at the right
            edge of the column. */}
        <div className="news-row-head">
          <h2 className="news-row-title">{item.title}</h2>

          <div className="news-row-actions">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onAsk(
                  `Analyze the market impact of this headline: "${item.title}". Use on-chain and market data to identify affected tokens and price catalysts.${
                    pills.length ? ` Affected tokens: ${pills.map((p) => p.symbol).join(', ')}.` : ''
                  }`,
                );
              }}
              className="news-row-action"
              title="Ask the AI chat about this headline"
            >
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              Ask AI
            </button>

            {tradeSymbol && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onTrade(tradeSymbol);
                }}
                className="news-row-action"
                title={`Open the trade ticket for ${tradeSymbol}`}
              >
                <Zap className="h-3 w-3" aria-hidden="true" />
                Trade
              </button>
            )}
          </div>
        </div>

        {item.summary && <p className="news-row-summary">{item.summary}</p>}

        {!item.summary && item.points.length > 0 && (
          <p className="news-row-summary">{item.points[0]}</p>
        )}

        {/* ── The nested reply / quote ───────────────────────── */}
        {item.context && <NewsContextCard context={item.context} />}

        {/* ── The asset pills ────────────────────────────────── */}
        {pills.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {pills.map((token) => (
              <NewsAssetPill
                key={token.symbol}
                token={token}
                onClick={() => onOpenToken(token.symbol)}
              />
            ))}
          </div>
        )}

        <div className="mt-1.5 truncate text-[11.5px] text-[var(--text-quaternary)]">
          {item.source}
        </div>
      </div>
    </article>
  );
}

/* ────────────────────────────────────────────────────────────────────
   Helpers
   ──────────────────────────────────────────────────────────────────── */

/** `HH:MM:SS` from an epoch timestamp. */
function clockOf(epochMs: number): string {
  const d = new Date(epochMs);
  return [d.getHours(), d.getMinutes(), d.getSeconds()]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
}

/**
 * Group the stories into date sections.
 *
 * The section header reads `Nov 27 · Today` — the month and day, then
 * the relative name of the day. Older days get their weekday name
 * instead, which is how eqn dates its back-dated groups.
 */
function groupByDate(items: NewsStory[]): DateGroup[] {
  const groups: DateGroup[] = [];
  const today = startOfDay(Date.now());

  for (const item of items) {
    const day = startOfDay(item.time);
    const label = new Date(day).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
    });

    let group = groups.find((g) => g.day === day);
    if (!group) {
      const diffDays = Math.round((today - day) / 86_400_000);
      group = {
        day,
        label,
        caption:
          diffDays === 0
            ? 'Today'
            : diffDays === 1
              ? 'Yesterday'
              : new Date(day).toLocaleDateString('en-US', { weekday: 'long' }),
        items: [],
      };
      groups.push(group);
    }
    group.items.push(item);
  }

  return groups;
}

/** Midnight of the day an epoch timestamp falls in. */
function startOfDay(epochMs: number): number {
  const d = new Date(epochMs);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}
