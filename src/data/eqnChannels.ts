/**
 * eqn.news channel catalog.
 *
 * Equation News publishes 16 public channels. The gateway uses this
 * table to (a) decide which channels to poll for the default flash
 * feed and (b) give every headline a human label and a `kind` the UI
 * can style. The upstream keys are identical to the ones used by
 * `https://eqn.news/api/v1/news?ch=…` and
 * `https://api.eqn.news/public/v1/news?channel=…`.
 *
 * Shared by the Express gateway and the React client so the channel
 * strip in the News workspace always matches what the proxy fetches.
 */

/** Grouping mirrors eqn.news' own channel navigation. */
export type EqnChannelGroup = 'main' | 'list' | 'mkt' | 'feed';

export interface EqnChannel {
  /** Upstream channel key. */
  key: string;
  /** Short label for the channel strip. */
  label: string;
  /** Short description shown in the tooltip. */
  description: string;
  /** Group the channel belongs to (eqn.news grouping). */
  group: EqnChannelGroup;
  /**
   * Coarse content type derived from the channel. eqn.news' public
   * API does not expose its own `kind` field, so the proxy derives
   * one from the channel key.
   */
  kind: string;
  /**
   * True for channels that fire on every price tick. They are opt-in
   * only — mixing them into the default feed buries real headlines.
   */
  noisy?: boolean;
  /**
   * eqn.news' own channel mark, e.g. `src/binance.webp`. Served as
   * WebP from eqn's shared image folder and proxied by the gateway.
   */
  logo?: string;
}

export const EQN_CHANNELS: EqnChannel[] = [
  { key: 'main', label: 'FOLDEXC Wire', description: 'Main headlines from the FOLDEXC news desk', group: 'main', kind: 'news', logo: 'ch/main.webp' },
  { key: 'tradfi', label: 'Solana Ecosystem', description: 'Solana protocol & ecosystem updates', group: 'main', kind: 'macro', logo: 'ch/tradfi.webp' },
  { key: 'binance', label: 'Binance', description: 'Binance exchange announcements', group: 'list', kind: 'listing', logo: 'src/binance.webp' },
  { key: 'tier2', label: 'Tier-2', description: 'Tier-2 exchanges — new listings', group: 'list', kind: 'listing', logo: 'src/okx.webp' },
  { key: 'tier3', label: 'Tier-3', description: 'Tier-3 exchanges', group: 'list', kind: 'listing', logo: 'src/gate.webp' },
  { key: 'korea', label: 'Korea', description: 'Korean exchanges', group: 'list', kind: 'listing', logo: 'src/upbit.webp' },
  { key: 'alpha', label: 'Alpha', description: 'Binance Alpha', group: 'list', kind: 'listing', logo: 'src/binance.webp' },
  { key: 'hl', label: 'Solana Perps', description: 'Solana Perps (Drift / Jupiter / Hyperliquid)', group: 'list', kind: 'news', logo: 'src/hyperliquid.webp' },
  { key: 'major', label: 'Big Moves', description: 'Large price moves', group: 'mkt', kind: 'major' },
  { key: 'tfmoves', label: 'Solana Whale & Perps Moves', description: 'Large Solana whale & perps moves', group: 'mkt', kind: 'major' },
  { key: 'oi', label: 'OI', description: 'Open interest changes', group: 'mkt', kind: 'oi', noisy: true },
  { key: 'pricechange', label: 'Price', description: 'Price ticks — very noisy', group: 'mkt', kind: 'price', noisy: true },
  { key: 'cz', label: 'CZ & Yi He', description: 'CZ & Yi He', group: 'feed', kind: 'tweet', logo: 'src/cz.webp' },
  { key: 'elon', label: 'Elon Musk', description: 'Elon Musk posts', group: 'feed', kind: 'tweet', logo: 'src/elon.webp' },
  { key: 'sol_founder', label: 'Solana / Toly', description: 'Anatoly Yakovenko (@toly) & Solana updates', group: 'feed', kind: 'tweet' },
  { key: 'earn', label: 'Earn', description: 'Earn reminders', group: 'feed', kind: 'earn' },
];

/**
 * Channels polled for the default flash feed.
 *
 * `elon`, `oi` and `pricechange` are deliberately excluded: the first
 * is a stream of retweets and the other two fire on every tick, so
 * together they pushed every real headline off the first screen.
 */
export const EQN_DEFAULT_CHANNELS: string[] = [
  'main',
  'tradfi',
  'binance',
  'major',
  'korea',
  'tier2',
  'alpha',
  'cz',
  'earn',
  'tfmoves',
];

/**
 * The channel rail, in eqn.news' own grouping.
 *
 * eqn's left rail groups its sixteen channels into four bands, and the
 * grouping is not cosmetic — it tells the reader what kind of signal
 * a channel carries before they click it. The bands are:
 *
 *   main  — the general news desk
 *   list  — listings and exchange announcements
 *   mkt   — market-move monitors (price, big moves, open interest)
 *   feed  — social posts and earn alerts
 *
 * The labels are FOLDEXC's English names for eqn's Chinese ones, and
 * the `logo` is eqn's own mark for the channel so the rail is
 * visually identical to the reference page.
 */
export interface EqnChannelRailEntry {
  /** Upstream channel key, or `''` for the "everything" filter. */
  key: string;
  /** The English label shown in the rail. */
  label: string;
  /** eqn's own mark for the channel. */
  logo?: string;
}

export interface EqnChannelRailGroup {
  /** The band's heading. */
  title: string;
  /** The channels in the band. */
  entries: EqnChannelRailEntry[];
}

export const EQN_CHANNEL_RAIL: EqnChannelRailGroup[] = [
  {
    title: 'Main channel',
    entries: [
      { key: 'main', label: 'FOLDEXC Wire', logo: 'ch/main.webp' },
      { key: 'tradfi', label: 'Solana Ecosystem', logo: 'ch/tradfi.webp' },
    ],
  },
  {
    title: 'Monitors · listings',
    entries: [
      { key: 'binance', label: 'Binance Monitor', logo: 'src/binance.webp' },
      { key: 'tier2', label: 'Tier-2 Exchanges', logo: 'src/okx.webp' },
      { key: 'tier3', label: 'Tier-3 Exchanges', logo: 'src/gate.webp' },
      { key: 'korea', label: 'Korean Exchanges', logo: 'src/upbit.webp' },
      { key: 'alpha', label: 'Binance Alpha', logo: 'src/binance.webp' },
      { key: 'hl', label: 'Solana Perps', logo: 'src/hyperliquid.webp' },
    ],
  },
  {
    title: 'Monitors · market moves',
    entries: [
      { key: 'pricechange', label: 'Price Moves' },
      { key: 'major', label: 'Crypto Big Moves' },
      { key: 'tfmoves', label: 'Solana Whale & Perps Moves' },
      { key: 'oi', label: 'OI & Price Moves' },
    ],
  },
  {
    title: 'Monitors · posts & earn',
    entries: [
      { key: 'cz', label: 'CZ & Yi He Watch', logo: 'src/cz.webp' },
      { key: 'elon', label: 'Elon Musk Tweets', logo: 'src/elon.webp' },
      { key: 'earn', label: 'Earn Alerts' },
    ],
  },
];

/**
 * The pinned row at the foot of the rail.
 *
 * "All news" is the unfiltered feed. It is not a group member — it
 * is pinned below a hairline divider, because it is a *view* of
 * everything rather than one more channel beside the others.
 */
export const EQN_CHANNEL_ALL: EqnChannelRailEntry = { key: '', label: 'All news' };

/** Look up a channel by upstream key. */
export function eqnChannel(key: string): EqnChannel | undefined {
  return EQN_CHANNELS.find((c) => c.key === key);
}

/**
 * eqn's own mark for the *source* of a story.
 *
 * A story's `source` is the exchange or outlet that published it —
 * "Bithumb", "OKX Announcements", "Binance EN". eqn.news shows that
 * exchange's logo in the tag column, and the channel label lives in
 * the body. Mapping the source to a mark keeps the two in sync with
 * the reference site.
 */
const SOURCE_LOGOS: Array<[RegExp, string]> = [
  // The CZ and Musk entries come first: their slugs also contain
  // "binance" and "musk" would otherwise be swallowed by the
  // exchange matches below.
  [/cz/i, 'src/cz.webp'],
  [/elon|musk/i, 'src/elon.webp'],
  [/binance/i, 'src/binance.webp'],
  [/okx/i, 'src/okx.webp'],
  [/bitget/i, 'src/bitget.webp'],
  [/bybit/i, 'src/bybit.webp'],
  [/gate/i, 'src/gate.webp'],
  [/lighter/i, 'src/lighter.webp'],
  [/upbit/i, 'src/upbit.webp'],
  [/bithumb/i, 'src/bithumb.webp'],
  [/hyperliquid/i, 'src/hyperliquid.webp'],
];

/**
 * The eqn mark for a story source, or `undefined` when unknown.
 *
 * The lookup is by the source's *slug* when one is available — the
 * slug is the stable key (`binance_en`, `upbit_listing`,
 * `cz_binance_tweet`) — and falls back to a text match on the display
 * name for the public API, which only carries the name.
 */
export function eqnSourceLogo(source: string | undefined): string | undefined {
  if (!source) return undefined;
  for (const [re, path] of SOURCE_LOGOS) if (re.test(source)) return path;
  return undefined;
}

/**
 * FOLDEXC's own English name for an upstream source.
 *
 * A few upstream sources publish in Chinese — the price-move
 * monitors are the worst offenders — and a Chinese label in an
 * otherwise English product is a visible seam. The label is mapped
 * here by the source's stable slug, which is the only part of the
 * upstream payload that does not change with the language.
 */
const SOURCE_LABELS: Record<string, string> = {
  price_major_move: 'Big price move',
  price_major_move_us: 'US stock big move',
  price_monitor: 'Price monitor',
  price_oi_move: 'Price & OI move',
  phoenix_important: 'PhoenixNews',
  tree_news: 'Tree News',
  aggrnews: 'AggrNews',
  tradfin: 'Solana Ecosystem',
  upbit_listing: 'Upbit listing',
  upbit_monitor: 'Upbit',
  bithumb_listing: 'Bithumb listing',
  hyperliquid_hip3_listing: 'Solana Perps',
  binance_alpha: 'Binance Alpha',
  binance_wallet_pre_tge: 'Binance Wallet Pre-TGE',
  binance_en: 'Binance',
  gate_io_announcements: 'Gate.io',
  okx_announcements: 'OKX',
  bybit_announcements: 'Bybit',
  bitget_announcements: 'Bitget',
  lighter_announcements: 'Lighter',
  cz_binance_tweet: 'CZ & Yi He',
  cz_binance_reply: 'CZ & Yi He',
  cz_binance_quote: 'CZ & Yi He',
  cz_binance_retweet: 'CZ & Yi He',
  cz_binance_x_follow_new: 'CZ & Yi He',
  heyibinance_tweet: 'Yi He',
  heyibinance_reply: 'Yi He',
  heyibinance_quote: 'Yi He',
  heyibinance_retweet: 'Yi He',
  elonmusk_tweet: 'Elon Musk',
  elonmusk_reply: 'Elon Musk',
  elonmusk_quote: 'Elon Musk',
  elonmusk_retweet: 'Elon Musk',
};

/**
 * The label to show for a story's source.
 *
 * The upstream slug is the key, because the display name changes with
 * the language but the slug does not. When the slug is unknown the
 * upstream name is used as-is — it is already English for almost
 * every source.
 */
export function eqnSourceLabel(slug: string | undefined, fallback: string): string {
  const mapped = slug ? (SOURCE_LABELS[slug] ?? fallback) : fallback;
  if (/hyperliquid\s*(?:xyz|hip-3|tradfi|equit)/i.test(mapped) || /trade\.xyz/i.test(mapped)) {
    return 'FOLDEXC TradFi';
  }
  if (/hyperliquid|entropy\.io|entropyio/i.test(mapped)) {
    return 'Solana Perps';
  }
  return mapped;
}

/** Every channel key, in catalog order. */
export const EQN_ALL_CHANNELS: string[] = EQN_CHANNELS.map((c) => c.key);

/**
 * The channels surfaced as quick filters in the left rail.
 *
 * These are the five a user reaches for most: the general feed, the
 * exchange-listing channel, whale activity, macro/TradFi and the
 * Hyperliquid perp feed. The remaining channels stay one click away in
 * the News workspace's own channel strip.
 */
export const EQN_QUICK_CHANNELS: EqnChannel[] = [
  EQN_CHANNELS.find((c) => c.key === 'main')!,
  EQN_CHANNELS.find((c) => c.key === 'binance')!,
  EQN_CHANNELS.find((c) => c.key === 'major')!,
  EQN_CHANNELS.find((c) => c.key === 'tradfi')!,
  EQN_CHANNELS.find((c) => c.key === 'hl')!,
];
