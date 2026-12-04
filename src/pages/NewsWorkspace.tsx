import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronDown, Loader2, Search, Sparkles, Volume2, VolumeX, X, Zap } from 'lucide-react';
import {
  fetchChannelCounts,
  fetchNews,
  fetchNewsStory,
  type MarketCoin,
  type NewsFeed,
  type NewsStory,
  type RelatedToken,
} from '../services/eqnNews';
import { EQN_CHANNEL_RAIL, eqnChannel, eqnSourceLogo } from '../data/eqnChannels';
import { assetBySymbol } from '../data/terminalAssets';
import { registerFeedEquities } from '../services/feedEquities';
import { ChannelLogo } from '../components/ChannelLogo';
import { ArticleReader } from '../components/ArticleReader';
import { AssetInfoModal } from '../components/AssetInfoModal';
import { ChannelRail } from '../components/ChannelRail';
import { NewsAssetPill } from '../components/NewsAssetPill';
import { NewsContextCard } from '../components/NewsContextCard';
import { NewsMarketRail } from '../components/NewsMarketRail';
import { NewsStoryView } from '../components/NewsStoryView';
import { useWorkspace } from '../context/WorkspaceProvider';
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
 * FOLDEXC is an English product, so every label here is English — the
 * reference page is Chinese and its structure, not its copy, is what
 * is being cloned.
 *
 * There are no outbound links. A headline opens the in-app article
 * reader, an asset pill opens the token detail modal, and the two
 * action buttons hand the story to the AI chat or the trade ticket.
 */

/** Reject non-English headlines (Turkish, CJK, Cyrillic, Arabic, etc.) so 24/7 Newswire stays 100% English. */
function isEnglishHeadline(text: string): boolean {
  if (!text) return false;
  if (/[\u0400-\u04FF\u0600-\u06FF\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/.test(text)) return false;
  if (/[ğĞşŞıİçÇöÖüÜ]/.test(text)) return false;
  if (/\b(zorlarken|yükseliş|düşüş|piyasa|kripto|para|dünyası|için|olarak|göre|hakkında|yatırımcı|ile|veya|ancak|çünkü|haberleri|fiyatı|rekor)\b/i.test(text)) {
    return false;
  }
  return true;
}

const HEADLINE_ENTITY_MAP: Array<[RegExp, { symbol: string; name: string; assetType: 'crypto' | 'stonk' }]> = [
  [/\bbitcoin\b|\$btc\b|\bbtc\b/i, { symbol: 'BTC', name: 'Bitcoin', assetType: 'crypto' }],
  [/\bethereum\b|\$eth\b|\beth\b/i, { symbol: 'ETH', name: 'Ethereum', assetType: 'crypto' }],
  [/\bsolana\b|\$sol\b|\bsol\b/i, { symbol: 'SOL', name: 'Solana', assetType: 'crypto' }],
  [/\bhyperliquid\b|\$hype\b|\bhype\b/i, { symbol: 'HYPE', name: 'Hyperliquid', assetType: 'crypto' }],
  [/\bjupiter\b|\$jup\b|\bjup\b/i, { symbol: 'JUP', name: 'Jupiter', assetType: 'crypto' }],
  [/\bmaverick\b|\$mav\b/i, { symbol: 'MAV', name: 'Maverick Protocol', assetType: 'crypto' }],
  [/\bpyth\b|\$pyth\b/i, { symbol: 'PYTH', name: 'Pyth Network', assetType: 'crypto' }],
  [/\bbonk\b|\$bonk\b/i, { symbol: 'BONK', name: 'Bonk', assetType: 'crypto' }],
  [/\bdrift\b|\$drift\b/i, { symbol: 'DRIFT', name: 'Drift', assetType: 'crypto' }],
  [/\bdogecoin\b|\$doge\b/i, { symbol: 'DOGE', name: 'Dogecoin', assetType: 'crypto' }],
  [/\bripple\b|\bxrp\b|\$xrp\b/i, { symbol: 'XRP', name: 'XRP', assetType: 'crypto' }],
  [/\bcardano\b|\$ada\b/i, { symbol: 'ADA', name: 'Cardano', assetType: 'crypto' }],
  [/\bavalanche\b|\$avax\b/i, { symbol: 'AVAX', name: 'Avalanche', assetType: 'crypto' }],
  [/\bsui\b|\$sui\b/i, { symbol: 'SUI', name: 'Sui', assetType: 'crypto' }],
  [/\bchainlink\b|\$link\b/i, { symbol: 'LINK', name: 'Chainlink', assetType: 'crypto' }],
  [/\bamazon\b|\$amzn\b|\bamzn\b/i, { symbol: 'AMZN', name: 'Amazon', assetType: 'stonk' }],
  [/\bmeta\b|\$meta\b/i, { symbol: 'META', name: 'Meta Platforms', assetType: 'stonk' }],
  [/\btesla\b|\$tsla\b|\btsla\b/i, { symbol: 'TSLA', name: 'Tesla', assetType: 'stonk' }],
  [/\bnvidia\b|\$nvda\b|\bnvda\b/i, { symbol: 'NVDA', name: 'NVIDIA', assetType: 'stonk' }],
  [/\bapple\b|\$aapl\b|\baapl\b/i, { symbol: 'AAPL', name: 'Apple', assetType: 'stonk' }],
  [/\bmicrosoft\b|\$msft\b|\bmsft\b/i, { symbol: 'MSFT', name: 'Microsoft', assetType: 'stonk' }],
  [/\bgoogle\b|\balphabet\b|\$googl\b/i, { symbol: 'GOOGL', name: 'Alphabet', assetType: 'stonk' }],
  [/\bcoinbase\b|\$coin\b/i, { symbol: 'COIN', name: 'Coinbase', assetType: 'stonk' }],
  [/\bmicrostrategy\b|\bstrategy\b|\$mstr\b/i, { symbol: 'MSTR', name: 'Strategy', assetType: 'stonk' }],
];

/** The live-feed poll interval (4s live cadence). */
const POLL_MS = 4_000;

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
  const [soundOn, setSoundOn] = useState(false);
  /** Active channel filter — empty means "the default set". */
  const [channel, setChannel] = useState('');
  const [mobileChannelsOpen, setMobileChannelsOpen] = useState(false);
  /** The per-channel counts for the left rail. */
  const [counts, setCounts] = useState<Record<string, number>>({});
  /** The most recent story per channel, for the date badges. */
  const [lastActive, setLastActive] = useState<Record<string, number>>({});
  /** The sum of every channel's count. */
  const [channelTotal, setChannelTotal] = useState(0);
  /** The story open in the in-app article reader. */
  const [reading, setReading] = useState<NewsStory | null>(null);
  const [inspectAsset, setInspectAsset] = useState<string | null>(null);

  useEffect(() => {
    const modalSym = (inspectAsset || '').trim().toUpperCase();
    if (modalSym) {
      document.title = `${modalSym} · News · FOLDEXC`;
      return;
    }
    if (channel) {
      const ch = eqnChannel(channel);
      document.title = `${ch?.label ?? channel} · News · FOLDEXC`;
    } else {
      document.title = '24/7 Newswire · FOLDEXC';
    }
  }, [channel, inspectAsset]);
  const [searchParams, setSearchParams] = useSearchParams();
  const storyParam = searchParams.get('story');
  const [activeStory, setActiveStory] = useState<NewsStory | null>(null);
  /** 1-second ticking clock for Live HH:MM:SS and Xs ago counter. */
  const [now, setNow] = useState(() => Date.now());
  const seenIdsRef = useRef<Set<string>>(new Set());
  const [flashIds, setFlashIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(id);
  }, []);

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

  // Load full single-article view whenever `?story=` changes in the URL.
  useEffect(() => {
    if (!storyParam) {
      setActiveStory(null);
      return;
    }
    const fromFeed = (feed?.items ?? []).find((s) => String(s.id) === storyParam);
    if (fromFeed) setActiveStory(fromFeed);

    let cancelled = false;
    void fetchNewsStory(storyParam).then((full) => {
      if (!cancelled && full) setActiveStory(full);
    });
    return () => {
      cancelled = true;
    };
  }, [storyParam, feed?.items]);

  // The left rail's Quick Channels link into a specific channel with
  // `?ch=key`. Read it once on mount so the deep link lands on the
  // right filter instead of the default feed.
  useEffect(() => {
    const ch = searchParams.get('ch');
    if (ch && ch.trim()) setChannel(ch.trim());
    const qParam = searchParams.get('q');
    if (qParam && qParam.trim()) setQuery(qParam.trim());
  }, [searchParams]);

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
      if (channel === 'tokens_xyz') {
        const res = await fetch('/api/tokens-xyz/news');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as {
          items?: Array<{
            title: string;
            url: string;
            image?: string;
            publishedAt: number;
            source: string;
            summary?: string;
          }>;
        };
        const mapped: NewsStory[] = (json.items ?? []).map((item, idx) => ({
          id: `txz-${idx}-${item.publishedAt}`,
          time: item.publishedAt || Date.now() - idx * 60_000,
          channels: ['tokens_xyz'],
          channel: 'tokens_xyz',
          channelLabel: '@tokens',
          kind: 'tweet',
          source: item.source || '@tokens',
          sourceIcon: item.image,
          title: item.title,
          titleZh: '',
          summary: item.summary ?? '',
          points: [],
          paragraphs: item.summary ? [item.summary] : [],
          coins: [],
          relatedTokens: [],
          url: item.url,
          sourceUrl: item.url,
        }));
        setFeed({
          source: 'tokens.xyz',
          channels: ['tokens_xyz'],
          total: mapped.length,
          nextCursor: null,
          items: mapped,
        });
        return;
      }

      const channels = channel ? [channel] : undefined;
      const next = await fetchNews({ limit: 60, channels });
      const sorted = [...(next.items ?? [])].sort((a, b) => b.time - a.time);

      if (seenIdsRef.current.size > 0) {
        const arrived = sorted
          .filter((item) => !seenIdsRef.current.has(String(item.id)))
          .map((item) => String(item.id));
        if (arrived.length > 0) {
          setFlashIds((prev) => new Set([...prev, ...arrived]));
          window.setTimeout(() => {
            setFlashIds((prev) => {
              const copy = new Set(prev);
              for (const id of arrived) copy.delete(id);
              return copy;
            });
          }, 2_400);
        }
      }
      for (const item of sorted) seenIdsRef.current.add(String(item.id));

      setFeed({ ...next, items: sorted });
      registerFeedEquities({ ...next, items: sorted });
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
      if (!isEnglishHeadline(item.title)) return false;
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
     */
    <div className="min-h-0 flex-1 overflow-y-auto">
      {storyParam && activeStory ? (
        <NewsStoryView
          story={activeStory}
          coinBySymbol={bySymbol}
          onBack={() => {
            const next = new URLSearchParams(searchParams);
            next.delete('story');
            setSearchParams(next);
          }}
          onSelectStory={(s) => {
            setActiveStory(s);
            const next = new URLSearchParams(searchParams);
            next.set('story', String(s.id));
            setSearchParams(next);
          }}
          onSelectChannel={(ch) => {
            setChannel(ch);
            const next = new URLSearchParams(searchParams);
            next.delete('story');
            if (ch) next.set('ch', ch);
            setSearchParams(next);
          }}
          onOpenToken={openTokenModal}
          onFilterSymbol={(sym) => {
            setNewsFilterSymbol(sym);
            const next = new URLSearchParams(searchParams);
            next.delete('story');
            setSearchParams(next);
          }}
          onAsk={sendToChat}
          onTrade={sendToTrade}
        />
      ) : (
      <div className="mx-auto grid w-full max-w-[1440px] grid-cols-1 gap-4 px-3 py-3 sm:gap-5 sm:px-6 sm:py-5 lg:grid-cols-[240px_minmax(0,1fr)_280px]">
        {/* ── Left · the channels rail (Desktop >= 1024px) ── */}
        <ChannelRail
          active={channel}
          counts={counts}
          lastActive={lastActive}
          total={channelTotal}
          onSelect={setChannel}
        />

        {/* ── Centre · the newswire ─────────────────────────── */}
        <section className="news-feed min-w-0" aria-label="24/7 newswire">
          {/* Mobile/Tablet (< 1024px) horizontal quick channel bar */}
          <div className="mb-3 flex items-center gap-2 lg:hidden">
            <button
              type="button"
              onClick={() => setMobileChannelsOpen(true)}
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#DCD6C8] bg-[#EBE6DA] px-3 py-1.5 text-[12px] font-semibold text-[#141413] dark:border-[#2A2926] dark:bg-[#1E1D1A] dark:text-[#F2EFE9]"
            >
              <span>Channels</span>
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto">
              {[
                { key: '', label: 'All news' },
                { key: 'main', label: 'FOLDEXC Wire' },
                { key: 'tradfi', label: 'Solana Ecosystem' },
                { key: 'hl', label: 'Solana Perps' },
                { key: 'tfmoves', label: 'Solana Whale & Perps Moves' },
              ].map((pill) => {
                const activePill = channel === pill.key;
                return (
                  <button
                    key={pill.key || 'all'}
                    type="button"
                    onClick={() => setChannel(pill.key)}
                    className={`shrink-0 whitespace-nowrap rounded-full border px-3 py-1 text-[12px] font-medium transition-colors ${
                      activePill
                        ? 'border-[#1B4D2E] bg-[#E2E6DC] font-semibold text-[#1B4D2E] dark:border-[#4ADE80]/60 dark:bg-[#1D2620] dark:text-[#86EFAC]'
                        : 'border-[#DCD6C8] bg-[#EBE6DA] text-[#5C5951] dark:border-[#2A2926] dark:bg-[#1E1D1A] dark:text-[#A39E93]'
                    }`}
                  >
                    {pill.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="news-feed-card overflow-hidden px-3.5 pb-3 pt-3 sm:px-5 sm:pt-3.5">
            {/* The unified feed header inside the card. */}
            <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-[var(--border-subtle)] pb-3">
              <h1 className="font-editorial text-[20px] font-bold leading-none tracking-[-0.015em] text-[var(--text-primary)]">
                24/7 Newswire
              </h1>

              {/* The filter field. */}
              <div className="relative ml-auto">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-[13px] w-[13px] -translate-y-1/2 text-[var(--text-quaternary)]"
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

              {latest && (
                <span className="hidden items-center gap-1 text-[11.5px] text-[var(--text-tertiary)] sm:inline-flex">
                  <span>Latest</span>
                  <span className="font-mono tabular-nums text-[var(--text-primary)]">
                    {clockOf(latest)}
                  </span>
                  <span className="font-mono text-[11px] text-[var(--text-quaternary)]">
                    ({new Date(latest).toLocaleDateString('en-CA')})
                  </span>
                </span>
              )}

              {/* The live pill with 1s ticking clock. */}
              <span className="news-live-pill font-mono tabular-nums">
                <span className="live-dot" aria-hidden="true" />
                Live · {clockOf(now)}
              </span>

              <button
                type="button"
                onClick={() => setSoundOn((v) => !v)}
                className="flex h-7 w-7 items-center justify-center rounded-[4px] border border-[var(--surface-line)] text-[var(--text-tertiary)] transition-colors hover:bg-[var(--surface-sunken)] hover:text-[var(--text-primary)]"
                aria-label={soundOn ? 'Mute alert chime' : 'Enable alert chime'}
                title={soundOn ? 'Alert sound on' : 'Alert sound off'}
              >
                {soundOn ? (
                  <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            </header>

            {/* The timeline. */}
            {loading && items.length === 0 ? (
              <div className="flex items-center justify-center gap-2 py-24 text-[13px] text-[var(--text-tertiary)]">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Loading the newswire…
              </div>
            ) : error && items.length === 0 ? (
              <div className="px-5 py-10 text-center">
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
              <div>
                {groups.map((group) => (
                  <section key={group.day} className="news-date-group">
                    {/* The date divider. */}
                    <div className="news-date-head">
                      <span className="news-date-label">{group.label}</span>
                      <span className="news-date-caption">{group.caption}</span>
                      <span className="news-date-count">
                        {group.items.length} {group.items.length === 1 ? 'item' : 'items'}
                      </span>
                    </div>

                    <div className="news-group-rows">
                      {group.items.map((item, i) => (
                        <NewsRow
                          key={item.id}
                          item={item}
                          fresh={i === 0 && group === groups[0]}
                          highlighted={flashIds.has(String(item.id))}
                          onAsk={sendToChat}
                          onTrade={sendToTrade}
                          onOpenToken={(sym) => setInspectAsset(sym)}
                          onOpenArticle={() => openArticle(item)}
                          coinBySymbol={bySymbol}
                        />
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* ── Right · the market rail ───────────────────────── */}
        <NewsMarketRail
          snapshot={snapshot}
          coins={marketCoins}
          onOpenToken={openTokenModal}
          onOpenMarkets={() => setWorkspace('markets')}
        />
      </div>
      )}

      {/* ── Mobile Channels Bottom Sheet (< 1024px) ───────────── */}
      {mobileChannelsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Select news channel"
        >
          <button
            type="button"
            className="fixed inset-0 bg-black/45 backdrop-blur-xs"
            onClick={() => setMobileChannelsOpen(false)}
            aria-label="Close channels"
          />
          <div className="relative z-10 max-h-[80dvh] w-full overflow-y-auto rounded-t-2xl border-t border-[#DCD6C8] bg-[#F3EFE6] p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl dark:border-[#2A2926] dark:bg-[#161513]">
            <div className="mb-3 flex items-center justify-between border-b border-[#DCD6C8] pb-2.5 dark:border-[#2A2926]">
              <span className="font-semibold text-[#141413] dark:text-[#F2EFE9]">News Channels</span>
              <button
                type="button"
                onClick={() => setMobileChannelsOpen(false)}
                className="rounded-lg p-1 text-[#6E6A61] hover:text-[#141413] dark:text-[#A39E93] dark:hover:text-[#F2EFE9]"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                setChannel('');
                setMobileChannelsOpen(false);
              }}
              className={`mb-3 flex w-full items-center justify-between rounded-xl border px-3 py-2 text-[13px] font-medium ${
                channel === ''
                  ? 'border-[#1B4D2E] bg-[#E2E6DC] font-semibold text-[#1B4D2E] dark:border-[#4ADE80]/60 dark:bg-[#1D2620] dark:text-[#86EFAC]'
                  : 'border-[#DCD6C8] bg-[#EBE6DA] text-[#141413] dark:border-[#2A2926] dark:bg-[#1E1D1A] dark:text-[#F2EFE9]'
              }`}
            >
              <span>All news</span>
              <span className="font-mono text-[11px] opacity-80">{channelTotal}</span>
            </button>
            <div className="space-y-4">
              {EQN_CHANNEL_RAIL.map((grp) => (
                <div key={grp.title}>
                  <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#6E6A61] dark:text-[#A39E93]">
                    {grp.title}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {grp.entries.map((entry) => {
                      const activeItem = channel === entry.key;
                      return (
                        <button
                          key={entry.key}
                          type="button"
                          onClick={() => {
                            setChannel(entry.key);
                            setMobileChannelsOpen(false);
                          }}
                          className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left text-[12px] font-medium ${
                            activeItem
                              ? 'border-[#1B4D2E] bg-[#1B4D2E]/10 text-[#1B4D2E] dark:border-[#4ADE80] dark:bg-[#4ADE80]/15 dark:text-[#4ADE80]'
                              : 'border-[#DCD6C8] bg-[#EBE6DA] text-[#141413] dark:border-[#2A2926] dark:bg-[#1E1D1A] dark:text-[#F2EFE9]'
                          }`}
                        >
                          <span className="truncate">{entry.label}</span>
                          {counts[entry.key] > 0 && (
                            <span className="font-mono text-[10.5px] opacity-70">
                              {counts[entry.key]}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ── In-app article reader ─────────────────────────────── */}
      <ArticleReader
        story={reading}
        onClose={() => setReading(null)}
        onOpenToken={(sym) => setInspectAsset(sym)}
        onTrade={sendToTrade}
        onAsk={sendToChat}
      />

      {inspectAsset && (
        <AssetInfoModal
          assetId={inspectAsset}
          symbol={inspectAsset}
          onClose={() => setInspectAsset(null)}
        />
      )}
    </div>
  );
}

/* ────────────────────────────────────────────────────────────────────
   One newswire row
   ──────────────────────────────────────────────────────────────────── */

function NewsRow({
  item,
  fresh,
  highlighted,
  onAsk,
  onTrade,
  onOpenToken,
  onOpenArticle,
  coinBySymbol,
}: {
  item: NewsStory;
  /** True for the very first row of the feed. */
  fresh: boolean;
  /** True briefly when a newly polled headline arrives. */
  highlighted: boolean;
  onAsk: (prompt: string) => void;
  onTrade: (symbol: string) => void;
  onOpenToken: (symbol: string) => void;
  /** Opens the in-app article reader for this story. */
  onOpenArticle: () => void;
  coinBySymbol: Map<string, MarketCoin>;
}) {
  // Only enable the Trade button for assets supported on FOLDEXC Solana Terminal.
  const tradeSymbol = useMemo(() => {
    const candidates = [
      ...(item.coins ?? []),
      ...(item.relatedTokens ?? []).map((t) => t.symbol),
    ];
    for (const raw of candidates) {
      const clean = raw.trim().toUpperCase().replace(/-?PERP$/i, '').replace(/(USDT|USDC)$/i, '');
      const hit = assetBySymbol(clean) ?? assetBySymbol(`${clean}x`);
      if (hit) return hit.symbol;
    }
    return undefined;
  }, [item.coins, item.relatedTokens]);

  /**
   * The asset pills under a story.
   *
   * `relatedTokens` is the priced list the gateway resolved — it
   * already carries a live price and 24h move. When it is empty the
   * story's own `coins[]` tags are used instead, and the live market
   * snapshot fills in the price.
   */
  const pills = useMemo<RelatedToken[]>(() => {
    const bySym = new Map<string, RelatedToken>();

    const upsert = (token: RelatedToken) => {
      const sym = token.symbol.toUpperCase();
      const live = coinBySymbol.get(sym);
      const merged: RelatedToken =
        live && !token.priceFromHeadline
          ? {
              ...token,
              symbol: sym,
              price: live.price > 0 ? live.price : token.price,
              change24h: Number.isFinite(live.change24h) ? live.change24h : token.change24h,
              icon: token.icon || live.icon || '',
            }
          : { ...token, symbol: sym };
      if (!bySym.has(sym)) bySym.set(sym, merged);
    };

    for (const t of item.relatedTokens ?? []) {
      upsert(t);
    }

    for (const symbol of item.coins ?? []) {
      const sym = symbol.toUpperCase();
      const coin = coinBySymbol.get(sym);
      if (coin) {
        upsert({
          symbol: sym,
          name: coin.name ?? sym,
          assetType: coin.assetType ?? 'crypto',
          price: coin.price ?? 0,
          change24h: coin.change24h ?? 0,
          icon: coin.icon ?? '',
          rank: coin.rank ?? 0,
          priceFromHeadline: false,
        });
      }
    }

    const haystack = `${item.title} ${item.summary ?? ''}`;
    // 1. Named entities / major tickers
    for (const [pattern, spec] of HEADLINE_ENTITY_MAP) {
      if (pattern.test(haystack) && !bySym.has(spec.symbol)) {
        const coin = coinBySymbol.get(spec.symbol) ?? coinBySymbol.get(`${spec.symbol}x`);
        upsert({
          symbol: spec.symbol,
          name: coin?.name ?? spec.name,
          assetType: spec.assetType,
          price: coin?.price ?? 0,
          change24h: coin?.change24h ?? 0,
          icon: coin?.icon ?? '',
          rank: coin?.rank ?? 0,
          priceFromHeadline: false,
        });
      }
    }

    // 2. Explicit $TICKER tags in headline
    const dollarMatches = haystack.match(/\$([A-Z]{2,10})\b/g) ?? [];
    for (const raw of dollarMatches) {
      const sym = raw.slice(1).toUpperCase();
      if (!bySym.has(sym)) {
        const coin = coinBySymbol.get(sym);
        upsert({
          symbol: sym,
          name: coin?.name ?? sym,
          assetType: coin?.assetType ?? 'crypto',
          price: coin?.price ?? 0,
          change24h: coin?.change24h ?? 0,
          icon: coin?.icon ?? '',
          rank: coin?.rank ?? 0,
          priceFromHeadline: false,
        });
      }
    }

    return [...bySym.values()].slice(0, 6);
  }, [item.relatedTokens, item.coins, item.title, item.summary, coinBySymbol]);

  const logo =
    item.sourceIcon ?? eqnSourceLogo(item.source) ?? eqnChannel(item.channel)?.logo;

  return (
    <article
      className={`news-row group transition-colors duration-500 ${
        highlighted ? 'rounded-[4px] bg-[var(--accent-emerald-soft)]' : ''
      }`}
    >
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
        <ChannelLogo path={logo} channel={item.channel} size={20} className="rounded-[4px]" />
      </div>

      {/* ── The gap ──────────────────────────────────────────── */}
      <div className="news-row-gap" aria-hidden="true" />

      {/* ── The body ─────────────────────────────────────────── */}
      <div
        className="news-row-body min-w-0 overflow-hidden"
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
        <div className="flex items-start justify-between gap-2">
          <h2 className="news-row-title min-w-0 flex-1">{item.title}</h2>

          <div className="news-row-actions opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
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
          <div className="mt-2 flex max-w-full flex-wrap gap-1.5 overflow-hidden">
            {pills.map((token) => (
              <NewsAssetPill
                key={token.symbol}
                token={token}
                onClick={() => onOpenToken(token.symbol)}
              />
            ))}
          </div>
        )}
      </div>
    </article>
  );
}

/* ────────────────────────────────────────────────────────────────────
   Helpers
   ──────────────────────────────────────────────────────────────────── */

/** Relative age label from an elapsed millisecond delta (`4s ago`, `2m ago`). */
function formatAgo(deltaMs: number): string {
  const sec = Math.max(0, Math.floor(deltaMs / 1000));
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  return `${hr}h ago`;
}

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
  const sorted = [...items].sort((a, b) => b.time - a.time);
  const groups: DateGroup[] = [];
  const today = startOfDay(Date.now());

  for (const item of sorted) {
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
              : new Date(day).toLocaleDateString('en-US', { weekday: 'short' }),
        items: [],
      };
      groups.push(group);
    }
    group.items.push(item);
  }

  return groups.sort((a, b) => b.day - a.day);
}

/** Midnight of the day an epoch timestamp falls in. */
function startOfDay(epochMs: number): number {
  const d = new Date(epochMs);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}
