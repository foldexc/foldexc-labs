import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Maximize2 } from 'lucide-react';
import {
  type MarketCoin,
  type MarketSnapshot,
  fearGreedTone,
  formatUsdCompact,
} from '../services/eqnNews';
import { useWorkspace } from '../context/WorkspaceProvider';
import { useMarketData } from '../context/MarketDataProvider';
import { CoinLogo } from '../components/CoinLogo';
import { MarketCapMatrix, SCALE_STOPS, useElementWidth, type TreemapItem } from '../components/MarketCapMatrix';
import { TokenDetailModal } from '../components/TokenDetailModal';
import { MarketHistoryModal, type MarketHistoryTab } from '../components/MarketHistoryModal';
import { formatPrice } from '../services/tradingTerminal';
import { fetchTokenDetail, getCachedTokenDetail } from '../services/tokenDetail';

/**
 * The markets page.
 *
 * A 1:1 structural clone of eqn.news' own market screen. Every
 * dimension on this page was measured off the live page over CDP, not
 * guessed:
 *
 *   - the page wraps in `20px 24px 48px` and caps at 1440px
 *   - row one is a grid of three cards at `476 / 476 / 400` with a
 *     20px gutter, each card padded `16px 18px` with a 12px radius
 *   - row two is a `972 / 400` split, so the heatmap and the
 *     liquidation table sit side by side and the moves feed takes the
 *     narrow right column
 *   - row three is one full-width card whose table is split into
 *     gainers on the left and losers on the right with a 32px gutter
 *   - row four is the full coin list
 *
 * The copy is English throughout, because FOLDEXC is an English
 * product and a bilingual market screen is worse than either.
 */

/* ── Local types ────────────────────────────────────────────── */

/** The window every percentage on this page is measured over. */
type MarketWindow = '1h' | '24h' | '7d';

/** The liquidation window the leaderboard is filtered by. */
type LiqWindow = '1h' | '4h' | '24h';

/** How many coins the heatmap draws. */
type HeatmapSize = 50 | 100 | 200;

/** How the heatmap is coloured. */
type HeatmapTint = 'cap' | 'even';

/** How many coins the movers table covers. */
type MoverScope = 100 | 500 | 1000;

/** Category filter for the All coins table. */
type CoinCategory = 'all' | 'native' | 'spot' | 'perps' | 'stable' | 'tokenized_stocks' | 'wrapped';

/** Sortable column key for the All coins table. */
type CoinSortKey =
  | 'rank'
  | 'price'
  | 'change1h'
  | 'change24h'
  | 'change7d'
  | 'marketCap'
  | 'volume24h'
  | 'circulating'
  | 'news';

interface CoinNewsStat {
  count: number;
  latestAt: number;
}

const COIN_CATEGORIES: Array<{ id: CoinCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'native', label: 'Native' },
  { id: 'spot', label: 'Binance spot' },
  { id: 'perps', label: 'Binance perps' },
  { id: 'stable', label: 'Stablecoins' },
  { id: 'tokenized_stocks', label: 'Tokenized Stocks' },
  { id: 'wrapped', label: 'Tokenized / wrapped' },
];

const COINS_PAGE_SIZE = 50;

/** One point of the Fear & Greed history strip. */
interface FngPoint {
  value: number;
  at: number;
}

/** One point of the market-cap history. */
interface CapPoint {
  t: number;
  v: number;
}

/** One row of the market-moves feed. */
interface MoveItem {
  id: string;
  /** `HH:MM:SS`. */
  clock: string;
  /** Epoch ms for live +Xs offset. */
  at: number;
  /** The kind of move — `Price`, `OI`, or `Crypto Big Moves`. */
  kind: 'Price' | 'OI' | 'Crypto Big Moves';
  symbol: string;
  /** The percent move, signed. */
  change: number;
  /** The one-line summary. */
  headline: string;
  /** The pair or venue the move happened on. */
  pair?: string;
  icon?: string;
}

/* ── Constants ──────────────────────────────────────────────── */

const WINDOWS: Array<{ id: MarketWindow; label: string }> = [
  { id: '1h', label: '1h' },
  { id: '24h', label: '24h' },
  { id: '7d', label: '7d' },
];

const LIQ_WINDOWS: Array<{ id: LiqWindow; label: string }> = [
  { id: '1h', label: '1h' },
  { id: '4h', label: '4h' },
  { id: '24h', label: '24h' },
];

const HEATMAP_SIZES: HeatmapSize[] = [50, 100, 200];

const MOVER_SCOPES: MoverScope[] = [100, 500, 1000];

/**
 * The floor for a coin to qualify as a mover.
 *
 * eqn.news applies the same $1M rule. Without it, coins with a few
 * hundred dollars of volume top the gainers list and make the panel
 * useless.
 */
const MIN_MOVER_VOLUME = 1_000_000;

/**
 * The exchange colours.
 *
 * eqn's own palette for the seven-day liquidation split, in the order
 * the venues appear.
 */
const EXCHANGE_COLORS = [
  'var(--mkt-ex-0)',
  'var(--mkt-ex-1)',
  'var(--mkt-ex-2)',
  'var(--mkt-ex-3)',
  'var(--mkt-ex-4)',
  'var(--mkt-ex-5)',
];

/**
 * The Fear & Greed band colours.
 *
 * eqn's gauge is five bands from red through amber to green, and the
 * needle sits on the band the score falls in.
 */
const FNG_BANDS = [
  'var(--mkt-fng-0)',
  'color-mix(in srgb, var(--mkt-fng-0) 65%, var(--mkt-fng-2))',
  'var(--mkt-fng-2)',
  'color-mix(in srgb, var(--mkt-fng-4) 65%, var(--mkt-fng-2))',
  'var(--mkt-fng-4)',
];

/* ── Formatting helpers ─────────────────────────────────────── */

/** A dollar amount in the compact form eqn uses. */
function usd(value: number): string {
  const abs = Math.abs(value);
  if (!Number.isFinite(value)) return '—';
  if (abs >= 1e12) return `$${(value / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `$${(value / 1e9).toFixed(1)}B`;
  if (abs >= 1e6) return `$${(value / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `$${(value / 1e3).toFixed(1)}K`;
  return `$${value.toFixed(0)}`;
}

/** A price in the form eqn's tables use. */
function px(value: number): string {
  const abs = Math.abs(value);
  if (!Number.isFinite(value) || value === 0) return '—';
  if (abs >= 1000) return `$${value.toLocaleString('en-US', { maximumFractionDigits: 1 })}`;
  if (abs >= 1) return `$${value.toFixed(2)}`;
  if (abs >= 0.01) return `$${value.toFixed(4)}`;
  return `$${value.toPrecision(3)}`;
}

/** A signed percent, with the typographic minus eqn uses. */
function pct(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return '—';
  const sign = value < 0 ? '−' : '+';
  return `${sign}${Math.abs(value).toFixed(digits)}%`;
}

/** The arrow that matches a move's sign. */
function arrow(value: number): string {
  if (value > 0) return '▲';
  if (value < 0) return '▼';
  return '—';
}

/** The `MMM D` form eqn dates its readings with. */
function shortDate(epochMs: number): string {
  const d = new Date(epochMs);
  return `${d.toLocaleString('en-US', { month: 'short' })} ${d.getDate()}`;
}

/** Compact supply formatter (`20.12M`, `1.45B`, `842.1K`). */
function supplyCompact(value: number): string {
  const abs = Math.abs(value);
  if (!Number.isFinite(value) || value === 0) return '—';
  if (abs >= 1e12) return `${(value / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${(value / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${(value / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${(value / 1e3).toFixed(1)}K`;
  return value.toFixed(0);
}

/** Crisp 12px Binance diamond badge for Binance-listed tokens. */
function BinanceBadge() {
  return (
    <svg
      viewBox="0 0 16 16"
      width={12}
      height={12}
      className="shrink-0"
      aria-label="Listed on Binance"
    >
      <title>Listed on Binance</title>
      <path
        fill="#F0B90B"
        d="M8 1.5 10.6 4.1 6.1 8.6 3.5 6 8 1.5Zm4.5 4.5L14.5 8l-2 2-2-2 2-2Zm-9 0 2 2-2 2-2-2 2-2Zm4.5 8.5L5.4 11.9l4.5-4.5 2.6 2.6L8 14.5Zm0-4.7L6.2 8 8 6.2 9.8 8 8 9.8Z"
      />
    </svg>
  );
}

/** `M/D` — the compact date form. */
function compactDate(epochMs: number): string {
  const d = new Date(epochMs);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

/** `HH:MM:SS` from an epoch timestamp. */
function clockOf(epochMs: number): string {
  const d = new Date(epochMs);
  return [d.getHours(), d.getMinutes(), d.getSeconds()]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
}

/** `HH:MM` from an epoch timestamp. */
function hhmm(epochMs: number): string {
  const d = new Date(epochMs);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/* ── Small building blocks ──────────────────────────────────── */

/**
 * A segmented control.
 *
 * eqn's segmented control is a 2px-padded track with a raised active
 * pill inside it. The active pill is white in light mode and a lighter
 * slate in dark mode, so it reads as a physical switch.
 */
function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  className = '',
}: {
  options: Array<{ id: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div
      className={`no-scrollbar inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-lg p-0.5 ${className}`}
      style={{ background: 'var(--mkt-seg-bg)' }}
      role="tablist"
    >
      {options.map((o) => {
        const active = o.id === value;
        return (
          <button
            key={String(o.id)}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.id)}
            className="shrink-0 whitespace-nowrap rounded-md px-[9px] py-[5px] text-[12.5px] leading-5 transition-colors"
            style={{
              background: active ? 'var(--mkt-seg-active)' : 'transparent',
              color: active ? 'var(--text-primary)' : 'var(--text-tertiary)',
              fontWeight: active ? 600 : 500,
              boxShadow: active ? 'var(--sh-1)' : 'none',
            }}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * A checkbox with a tick.
 *
 * eqn draws a small rounded square with a check inside it, and the
 * label sits to the right of it.
 */
function Check({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex items-center gap-2 rounded-md px-1 py-1 text-[13px] transition-colors hover:bg-[var(--surface-sunken)]"
      style={{ color: checked ? 'var(--text-primary)' : 'var(--text-secondary)' }}
    >
      <span
        className="grid h-[15px] w-[15px] place-items-center rounded-[4px] text-[10px] leading-none"
        style={{
          background: checked ? 'var(--accent-blue)' : 'transparent',
          border: checked ? '1px solid var(--accent-blue)' : '1px solid var(--surface-line-strong)',
          color: 'var(--surface-card)',
        }}
      >
        {checked ? '✓' : ''}
      </span>
      <span style={{ fontWeight: checked ? 500 : 400 }}>{label}</span>
    </button>
  );
}

/**
 * A card.
 *
 * eqn's card is a 12px-radius surface with a hairline border and a
 * very soft shadow. Nothing heavier — a dense data screen does not
 * want floating panels.
 */
function Card({
  children,
  className = '',
  style,
  onClick,
  ariaLabel,
}: {
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  onClick?: () => void;
  ariaLabel?: string;
}) {
  return (
    <section
      onClick={onClick}
      aria-label={ariaLabel}
      className={`rounded-[6px] border-[1.5px] ${
        onClick
          ? 'cursor-pointer transition hover:-translate-y-0.5 hover:shadow-[3px_3px_0px_#181818] dark:hover:shadow-[3px_3px_0px_#000000]'
          : ''
      } ${className}`}
      style={{
        background: 'var(--mkt-card-bg)',
        borderColor: 'var(--ink-border)',
        boxShadow: 'var(--sh-1)',
        ...style,
      }}
    >
      {children}
    </section>
  );
}

/**
 * The header of an overview card.
 *
 * The title is 14.5px semibold, and on the right there is the
 * `History ›` link eqn puts there.
 */
function CardHeader({
  title,
  right,
}: {
  title: string;
  right?: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-2.5">
      <h2
        className="text-[14.5px] font-semibold leading-[1.3] tracking-[-0.01em]"
        style={{ color: 'var(--text-primary)' }}
      >
        {title}
      </h2>
      {right && <span className="ml-auto flex items-center gap-2">{right}</span>}
    </div>
  );
}

/**
 * The header of a block card.
 *
 * The block cards — the heatmap, the liquidation table, the movers and
 * the coin list — carry a bigger 17px title, a 12.5px meta line and a
 * row of controls that wraps under the title on narrow screens.
 */
function BlockHeader({
  title,
  meta,
  tools,
}: {
  title: string;
  meta?: string;
  tools?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 py-2">
      <h2
        className="text-[17px] font-semibold leading-[1.3] tracking-[-0.01em]"
        style={{ color: 'var(--text-primary)' }}
      >
        {title}
      </h2>
      {meta && (
        <span className="text-[12.5px]" style={{ color: 'var(--text-quaternary)' }}>
          {meta}
        </span>
      )}
      {tools && (
        <div className="ml-auto flex flex-wrap items-center gap-x-3.5 gap-y-1.5">
          {tools}
        </div>
      )}
    </div>
  );
}

/**
 * A key/value pair in an overview card.
 *
 * eqn lays these out in a two- or three-column grid with a 14px
 * gutter, and the label sits above the value.
 */
function Kv({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="pt-1.5">
      <dt className="text-[12px] leading-[1.6]" style={{ color: 'var(--text-tertiary)' }}>
        {label}
      </dt>
      <dd
        className="mt-0.5 flex items-center gap-2 text-[14px] font-semibold leading-[1.3]"
        style={{ color: 'var(--text-primary)' }}
      >
        {children}
      </dd>
    </div>
  );
}

/**
 * The inline bar that sits next to a percent in a table.
 *
 * eqn's bar is 52×6 with the fill growing from the left for a gainer
 * and from the right for a loser, so the two directions read as
 * opposites.
 */
function MiniBar({ value, max }: { value: number; max: number }) {
  const ratio = max > 0 ? Math.min(1, Math.abs(value) / max) : 0;
  const up = value >= 0;
  return (
    <span
      className="relative inline-block h-1.5 w-[52px] overflow-hidden rounded-full align-middle"
      style={{ background: 'var(--surface-sunken)' }}
    >
      <i
        className="absolute top-0 h-full"
        style={{
          width: `${Math.max(2, ratio * 100)}%`,
          left: up ? 0 : undefined,
          right: up ? undefined : 0,
          background: up ? 'var(--up)' : 'var(--down)',
          borderRadius: 999,
        }}
      />
    </span>
  );
}

/**
 * The sparkline in the coin list.
 *
 * eqn's sparkline is an 84×26 view box drawn from the coin's own
 * seven-day series, which the gateway already normalises to 0–1.
 */
function Sparkline({
  spark,
  change,
}: {
  spark?: number[];
  change: number;
}) {
  const points = spark ?? [];
  if (points.length < 2) {
    return (
      <span className="text-[12px]" style={{ color: 'var(--text-quaternary)' }}>
        —
      </span>
    );
  }
  const w = 84;
  const h = 26;
  const max = Math.max(...points);
  const min = Math.min(...points);
  const span = max - min || 1;
  const up = change >= 0;
  const step = w / (points.length - 1);
  const d = points
    .map((p, i) => {
      const x = i * step;
      const y = h - 2 - ((p - min) / span) * (h - 4);
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join('');
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      width={w}
      height={h}
      className="block overflow-visible"
      aria-hidden="true"
    >
      <path
        d={d}
        fill="none"
        stroke={up ? 'var(--up)' : 'var(--down)'}
        strokeWidth="1.4"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

/* ── The page ───────────────────────────────────────────────── */

export default function MarketsWorkspace() {
  const navigate = useNavigate();
  const { openTokenModal, closeTokenModal, tokenModalSymbol, tokenModalSeed } = useWorkspace();
  const { snapshot, native, bySymbol, loading, refresh } = useMarketData();

  const [coinCategory, setCoinCategory] = useState<CoinCategory>('all');
  const [cgStocks, setCgStocks] = useState<MarketCoin[]>([]);
  const [cgHeatmapCoins, setCgHeatmapCoins] = useState<MarketCoin[]>([]);
  const [liveEnabled, setLiveEnabled] = useState(true);
  const [liveTicks, setLiveTicks] = useState<Record<string, number>>({});

  useEffect(() => {
    const loadHeatmap = () => {
      fetch('/api/coingecko/heatmap')
        .then((r) => (r.ok ? r.json() : null))
        .then(
          (
            j: {
              coins?: Array<{
                id: string;
                symbol: string;
                name: string;
                rank: number;
                price: number;
                marketCap: number;
                volume24h: number;
                change1h: number;
                change24h: number;
                change7d: number;
                low7d: number;
                high7d: number;
                circulating: number;
                maxSupply: number;
                icon: string;
              }>;
            } | null,
          ) => {
            if (!Array.isArray(j?.coins) || j.coins.length === 0) return;
            setCgHeatmapCoins(
              j.coins.map((c) => ({
                id: c.id,
                symbol: c.symbol,
                name: c.name,
                rank: c.rank,
                price: c.price,
                marketCap: c.marketCap,
                volume24h: c.volume24h,
                change1h: c.change1h,
                change24h: c.change24h,
                change7d: c.change7d,
                low7d: c.low7d,
                high7d: c.high7d,
                circulating: c.circulating,
                maxSupply: c.maxSupply,
                spark: [],
                icon: c.icon,
                pair: `${c.symbol}/USD`,
                onBinance: false,
                group: 0,
                assetType: 'crypto',
                instrument: '',
                underlying: c.symbol,
              })),
            );
          },
        )
        .catch(() => undefined);
    };
    loadHeatmap();
    const t = window.setInterval(loadHeatmap, 30_000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    fetch('/api/coingecko/stocks')
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          j: {
            stocks?: Array<{
              id: string;
              symbol: string;
              baseTicker?: string;
              name: string;
              priceUsd: number;
              change1h: number;
              change24h: number;
              change7d: number;
              volume24h: number;
              marketCap: number;
              image: string;
            }>;
          } | null,
        ) => {
          if (!Array.isArray(j?.stocks)) return;
          setCgStocks(
            j.stocks
              .filter((s) => s.priceUsd > 0)
              .map((s, idx) => ({
                id: s.id,
                symbol: s.symbol,
                name: s.name,
                rank: idx + 1,
                price: s.priceUsd,
                change1h: s.change1h,
                change24h: s.change24h,
                change7d: s.change7d,
                marketCap: s.marketCap,
                volume24h: s.volume24h,
                low7d: s.priceUsd * 0.95,
                high7d: s.priceUsd * 1.05,
                circulating: 0,
                maxSupply: 0,
                spark: [],
                icon: s.image,
                pair: `${s.symbol}/USDC`,
                onBinance: false,
                group: 3,
                assetType: 'stonk',
                instrument: 'equity',
                underlying: s.baseTicker ?? s.symbol.replace(/x$/i, ''),
              })),
          );
        },
      )
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (tokenModalSymbol) {
      const coin = bySymbol.get(tokenModalSymbol.toUpperCase());
      const px = coin?.price ?? 0;
      document.title =
        px > 0
          ? `${tokenModalSymbol.toUpperCase()} ($${formatPrice(px)}) · Markets · FOLDEXC`
          : `${tokenModalSymbol.toUpperCase()} · Markets · FOLDEXC`;
      return;
    }
    if (coinCategory !== 'all') {
      const label = COIN_CATEGORIES.find((c) => c.id === coinCategory)?.label ?? coinCategory;
      document.title = `${label} · Markets · FOLDEXC`;
      return;
    }
    document.title = 'Markets · FOLDEXC';
  }, [tokenModalSymbol, bySymbol, coinCategory]);

  /* ── Controls ─────────────────────────────────────────────── */

  const [timeWindow, setTimeWindow] = useState<MarketWindow>('24h');
  const [excludeStables, setExcludeStables] = useState(false);
  const [liqWindow, setLiqWindow] = useState<LiqWindow>('24h');
  const [heatmapSize, setHeatmapSize] = useState<HeatmapSize>(100);
  const [heatmapTint, setHeatmapTint] = useState<HeatmapTint>('even');
  const [moverScope, setMoverScope] = useState<MoverScope>(1000);
  const [moversExpanded, setMoversExpanded] = useState(false);
  const [volumeFilter, setVolumeFilter] = useState(true);
  const [binanceOnly, setBinanceOnly] = useState(false);
  const [coinSort, setCoinSort] = useState<{ key: CoinSortKey; dir: 'asc' | 'desc' }>({
    key: 'rank',
    dir: 'asc',
  });
  const [coinPage, setCoinPage] = useState(1);
  const [newsBySymbol, setNewsBySymbol] = useState<Record<string, CoinNewsStat>>({});
  const [capMode, setCapMode] = useState<'share' | 'value'>('value');
  const [historyTab, setHistoryTab] = useState<MarketHistoryTab | null>(() => {
    if (typeof window === 'undefined') return null;
    const h = window.location.hash;
    if (h === '#h=mc') return 'marketCap';
    if (h === '#h=fng') return 'fearGreed';
    if (h === '#h=liq') return 'liquidations';
    return null;
  });

  const openHistory = (tab: MarketHistoryTab) => {
    setHistoryTab(tab);
    const code = tab === 'marketCap' ? 'mc' : tab === 'fearGreed' ? 'fng' : 'liq';
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#h=${code}`);
  };

  const closeHistory = () => {
    setHistoryTab(null);
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
  };
  const [query, setQuery] = useState('');

  /* ── The coin list, filtered by the page controls ─────────── */

  const coins = useMemo(() => {
    let list = native;
    if (excludeStables) {
      list = list.filter(
        (c) =>
          c.group !== 1 &&
          !/^(USD|EUR|DAI|USDT|USDC|USDE|TUSD)/i.test(c.symbol) &&
          !/stable/i.test(c.symbol),
      );
    }
    if (binanceOnly) list = list.filter((c) => c.onBinance);
    return list;
  }, [native, excludeStables, binanceOnly]);

  /** The percent of a coin over the chosen window. */
  const changeOf = useCallback(
    (c: MarketCoin): number => {
      if (timeWindow === '1h') return c.change1h;
      if (timeWindow === '7d') return c.change7d;
      return c.change24h;
    },
    [timeWindow],
  );

  const [matrixRef, matrixWidth] = useElementWidth<HTMLDivElement>();

  /* ── The heatmap items (live CoinGecko Analyst + 1s SSE ticks) ── */
  const baseHeatmapCoins = cgHeatmapCoins.length > 0 ? cgHeatmapCoins : coins;
  const { heatmapSourceCoins, liveMarketCapDelta } = useMemo(() => {
    let delta = 0;
    const merged = baseHeatmapCoins.map((c) => {
      const livePx = liveTicks[c.symbol.toUpperCase()];
      if (!livePx || livePx <= 0 || c.price <= 0 || livePx === c.price) return c;
      const ratio = livePx / c.price;
      // Reject anomalous (>2.5x / <0.4x or >500% move) ticks from derivative/ticker mismatches so BTC stays #1.
      if (!Number.isFinite(ratio) || ratio > 2.5 || ratio < 0.4) return c;
      const pctDelta = (ratio - 1) * 100;
      if (Math.abs(pctDelta) > 500) return c;
      const nextCap = c.marketCap > 0 ? c.marketCap * ratio : c.marketCap;
      if (c.marketCap > 0) delta += nextCap - c.marketCap;
      return {
        ...c,
        price: livePx,
        marketCap: nextCap,
        change24h: c.change24h + pctDelta,
        change1h: c.change1h + pctDelta,
      };
    });
    return { heatmapSourceCoins: merged, liveMarketCapDelta: delta };
  }, [baseHeatmapCoins, liveTicks]);

  const liveSnapshot = useMemo(() => {
    if (!snapshot) return null;
    if (liveMarketCapDelta === 0) return snapshot;
    const baseCap = snapshot.global.totalMarketCap || 1;
    const nextCap = Math.max(0, baseCap + liveMarketCapDelta);
    const capDeltaPct = (liveMarketCapDelta / baseCap) * 100;
    return {
      ...snapshot,
      global: {
        ...snapshot.global,
        totalMarketCap: nextCap,
        marketCapChange24h: snapshot.global.marketCapChange24h + capDeltaPct,
      },
    };
  }, [snapshot, liveMarketCapDelta]);

  const treemapItems = useMemo<TreemapItem[]>(
    () =>
      heatmapSourceCoins.slice(0, heatmapSize).map((c) => ({
        id: c.id,
        value: Math.max(1, c.marketCap),
        change: changeOf(c),
        symbol: c.symbol,
        name: c.name,
        price: c.price,
        icon: c.icon,
        marketCap: c.marketCap,
      })),
    [heatmapSourceCoins, heatmapSize, changeOf],
  );

  /* ── The live market-moves feed (/api/markets/flow, 4s poll) ─ */

  const [moves, setMoves] = useState<MoveItem[]>([]);

  useEffect(() => {
    let cancelled = false;
    const pullFlow = async () => {
      try {
        const res = await fetch('/api/markets/flow', { cache: 'no-store' });
        if (!res.ok) return;
        const json = (await res.json()) as {
          rows?: Array<{
            id: string;
            tag: string;
            symbol?: string;
            icon?: string;
            change?: number;
            title: string;
            clock: string;
            at?: number;
          }>;
        };
        if (cancelled || !Array.isArray(json.rows)) return;
        setMoves(
          json.rows.map((r) => ({
            id: String(r.id),
            clock: r.clock,
            at: Number(r.at ?? Date.now()),
            kind:
              r.tag === 'OI'
                ? 'OI'
                : r.tag === 'Crypto Big Moves'
                  ? 'Crypto Big Moves'
                  : 'Price',
            symbol: r.symbol ?? 'BTC',
            change: Number(r.change ?? 0),
            headline: r.title,
            icon: r.icon,
          })),
        );
      } catch {
        /* keep last good flow rows */
      }
    };
    void pullFlow();
    const id = window.setInterval(() => void pullFlow(), 4_000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, []);

  /* ── The Fear & Greed history ─────────────────────────────── */

  const fngHistory = useMemo<FngPoint[]>(() => {
    const hist = snapshot?.fearGreed?.history ?? [];
    return hist.slice(-30);
  }, [snapshot]);

  /* ── The liquidation history ──────────────────────────────── */

  const liqHistory = useMemo(() => (snapshot?.liquidations?.history ?? []).slice(-30), [snapshot]);

  /* ── The movers ───────────────────────────────────────────── */

  const movers = useMemo(() => {
    const scoped = coins.slice(0, moverScope);
    const eligible = volumeFilter
      ? scoped.filter((c) => c.volume24h >= MIN_MOVER_VOLUME)
      : scoped;
    const sorted = eligible.slice().sort((a, b) => changeOf(b) - changeOf(a));
    const gainers = sorted.filter((c) => changeOf(c) > 0).slice(0, 20);
    const losers = sorted.filter((c) => changeOf(c) < 0).slice(-20).reverse();
    return { gainers, losers, up: sorted.filter((c) => changeOf(c) > 0).length, down: sorted.filter((c) => changeOf(c) < 0).length, considered: eligible.length };
  }, [coins, moverScope, volumeFilter, changeOf]);

  /* ── Live news counts per symbol for the All coins table ──── */

  useEffect(() => {
    let cancelled = false;
    const pullNewsStats = async () => {
      try {
        const res = await fetch('/api/news?limit=200', { cache: 'no-store' });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          items?: Array<{
            time?: number;
            coins?: Array<string | { symbol?: string }>;
            tokens?: Array<{ symbol?: string }>;
          }>;
          stories?: Array<{
            time?: number;
            coins?: Array<string | { symbol?: string }>;
            tokens?: Array<{ symbol?: string }>;
          }>;
        };
        const map: Record<string, CoinNewsStat> = {};
        for (const s of data.items ?? data.stories ?? []) {
          const ts = Number(s.time ?? 0);
          const syms = new Set<string>();
          for (const c of s.coins ?? []) {
            if (typeof c === 'string' && c) syms.add(c.toUpperCase());
            else if (c && typeof c === 'object' && c.symbol) syms.add(c.symbol.toUpperCase());
          }
          for (const t of s.tokens ?? []) {
            if (t?.symbol) syms.add(t.symbol.toUpperCase());
          }
          for (const sym of syms) {
            const prev = map[sym];
            if (!prev) {
              map[sym] = { count: 1, latestAt: ts };
            } else {
              prev.count += 1;
              if (ts > prev.latestAt) prev.latestAt = ts;
            }
          }
        }
        if (!cancelled) setNewsBySymbol(map);
      } catch {
        /* ignore transient news errors */
      }
    };
    void pullNewsStats();
    const id = window.setInterval(() => void pullNewsStats(), 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, []);

  /* ── The searchable, filterable, sortable coin list ───────── */

  const toggleSort = useCallback((key: CoinSortKey) => {
    setCoinSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: key === 'rank' ? 'asc' : 'desc' },
    );
    setCoinPage(1);
  }, []);

  const allCoins = useMemo(() => {
    let list = snapshot?.coins ?? [];
    if (excludeStables) {
      list = list.filter(
        (c) =>
          c.group !== 1 &&
          !/^(USD|EUR|DAI|USDT|USDC|USDE|TUSD)/i.test(c.symbol) &&
          !/stable/i.test(c.symbol),
      );
    }
    if (binanceOnly) list = list.filter((c) => c.onBinance);
    if (coinCategory === 'native') {
      list = list.filter((c) => c.group === 0 && c.assetType !== 'stonk');
    } else if (coinCategory === 'spot') {
      list = list.filter((c) => ((c.binanceMask ?? (c.onBinance ? 1 : 0)) & 1) === 1);
    } else if (coinCategory === 'perps') {
      list = list.filter((c) => ((c.binanceMask ?? 0) & 2) === 2);
    } else if (coinCategory === 'stable') {
      list = list.filter(
        (c) =>
          c.group === 1 ||
          /^(USDT|USDC|USDE|FDUSD|TUSD|DAI|PYUSD|USDS|BUIDL|USD1)$/i.test(c.symbol),
      );
    } else if (coinCategory === 'tokenized_stocks') {
      if (cgStocks.length > 0) {
        list = cgStocks;
      } else {
        list = list.filter((c) => c.assetType === 'stonk');
      }
    } else if (coinCategory === 'wrapped') {
      list = list.filter(
        (c) =>
          c.group === 2 ||
          c.group === 3 ||
          c.assetType === 'stonk' ||
          /^(WBTC|WETH|STETH|WSTETH|CBETH|RETH|SOLX|NVDAX|BETH|WEETH)$/i.test(c.symbol),
      );
    }

    const q = query.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (c) => c.symbol.toLowerCase().includes(q) || c.name.toLowerCase().includes(q),
      );
    }

    const dir = coinSort.dir === 'asc' ? 1 : -1;
    return list.slice().sort((a, b) => {
      switch (coinSort.key) {
        case 'price':
          return (a.price - b.price) * dir;
        case 'change1h':
          return (a.change1h - b.change1h) * dir;
        case 'change24h':
          return (a.change24h - b.change24h) * dir;
        case 'change7d':
          return (a.change7d - b.change7d) * dir;
        case 'marketCap':
          return (a.marketCap - b.marketCap) * dir;
        case 'volume24h':
          return (a.volume24h - b.volume24h) * dir;
        case 'circulating':
          return (a.circulating - b.circulating) * dir;
        case 'news': {
          const na = newsBySymbol[a.symbol.toUpperCase()]?.count ?? 0;
          const nb = newsBySymbol[b.symbol.toUpperCase()]?.count ?? 0;
          return (na - nb) * dir;
        }
        case 'rank':
        default: {
          const ra = a.rank > 0 ? a.rank : 999999;
          const rb = b.rank > 0 ? b.rank : 999999;
          return (ra - rb) * dir;
        }
      }
    });
  }, [snapshot?.coins, excludeStables, binanceOnly, coinCategory, query, coinSort, newsBySymbol]);

  const totalPages = Math.max(1, Math.ceil(allCoins.length / COINS_PAGE_SIZE));
  const safePage = Math.min(coinPage, totalPages);
  const pagedCoins = useMemo(
    () => allCoins.slice((safePage - 1) * COINS_PAGE_SIZE, safePage * COINS_PAGE_SIZE),
    [allCoins, safePage],
  );

  /* ── The clock & 1-second live SSE stream ─────────────────── */

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!liveEnabled) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [liveEnabled]);

  useEffect(() => {
    if (!liveEnabled || typeof EventSource === 'undefined') return;
    const es = new EventSource('/api/markets/stream');
    const applyFlowRows = (
      rows?: Array<{
        id: string;
        tag: string;
        symbol?: string;
        icon?: string;
        change?: number;
        title: string;
        clock: string;
        at?: number;
      }>,
    ) => {
      if (!Array.isArray(rows) || rows.length === 0) return;
      setMoves(
        rows.map((r) => ({
          id: String(r.id),
          clock: r.clock,
          at: Number(r.at ?? Date.now()),
          kind:
            r.tag === 'OI'
              ? 'OI'
              : r.tag === 'Crypto Big Moves'
                ? 'Crypto Big Moves'
                : 'Price',
          symbol: r.symbol ?? 'BTC',
          change: Number(r.change ?? 0),
          headline: r.title,
          icon: r.icon,
        })),
      );
    };

    const handleStreamPayload = (raw: string) => {
      try {
        const data = JSON.parse(raw) as {
          updatedAt?: number;
          ticks?: Record<string, number>;
          flow?: { rows?: Parameters<typeof applyFlowRows>[0] };
        };
        if (data.ticks && Object.keys(data.ticks).length > 0) {
          setLiveTicks((prev) => ({ ...prev, ...data.ticks }));
        }
        if (data.flow?.rows) applyFlowRows(data.flow.rows);
        if (data.updatedAt) setNow(data.updatedAt);
      } catch {
        // ignore malformed SSE frame
      }
    };

    const onSnapshot = (e: MessageEvent) => handleStreamPayload(e.data);
    const onTick = (e: MessageEvent) => handleStreamPayload(e.data);

    es.addEventListener('snapshot', onSnapshot as EventListener);
    es.addEventListener('tick', onTick as EventListener);

    const liqTimer = window.setInterval(() => {
      void refresh();
    }, 3_000);

    return () => {
      es.close();
      window.clearInterval(liqTimer);
    };
  }, [liveEnabled, refresh]);

  const updatedAt = snapshot?.updatedAt ?? now;

  if (!snapshot) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center">
        <div className="text-[13px]" style={{ color: 'var(--text-quaternary)' }}>
          {loading ? 'Loading markets…' : 'Market data unavailable.'}
        </div>
      </div>
    );
  }

  return (
    /*
     * The page owns its scroll container.
     *
     * The app shell is a fixed-height frame (`h-screen overflow-hidden`)
     * and `<main>` is `overflow-hidden`, so a page that does not make
     * its own scroll container simply cannot be scrolled — the wheel
     * event has nowhere to go. The News, Explore and Chat surfaces
     * each provide one; Markets must too.
     *
     * `min-h-0` lets this flex child shrink below its content height
     * so `flex-1` resolves against the *viewport* rather than the
     * content, and `overflow-y-auto` turns the leftover into the
     * scroll range.
     */
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-[1440px] px-6 pt-5">
        {/* ── The page header strip ───────────────────────────── */}
        <header className="flex flex-wrap items-center gap-x-6 gap-y-3 pb-4">
          <div className="flex min-w-0 items-center gap-3">
            <h1
              className="text-[24px] font-semibold leading-none tracking-[-0.02em]"
              style={{ color: 'var(--text-primary)' }}
            >
              Markets
            </h1>
            <span className="truncate text-[12.5px]" style={{ color: 'var(--text-quaternary)' }}>
              All crypto · by market cap · top 1,000 · updated {clockOf(now)}
            </span>
          </div>

          <div className="ml-auto flex flex-wrap items-center gap-x-3.5 gap-y-2">
            <Segmented options={WINDOWS} value={timeWindow} onChange={setTimeWindow} />
            <Check
              checked={excludeStables}
              onChange={setExcludeStables}
              label="Exclude stables etc."
            />
            <button
              type="button"
              onClick={() => setLiveEnabled((v) => !v)}
              aria-pressed={liveEnabled}
              title={liveEnabled ? 'Pause 1s live stream' : 'Resume 1s live stream'}
              className="flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-semibold transition-opacity hover:opacity-85"
              style={{
                background: liveEnabled
                  ? 'color-mix(in srgb, var(--up) 12%, var(--surface-card))'
                  : 'var(--surface-sunken)',
                color: liveEnabled ? 'var(--up)' : 'var(--text-tertiary)',
              }}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${liveEnabled ? 'animate-pulse' : ''}`}
                style={{ background: liveEnabled ? 'var(--up)' : 'var(--text-quaternary)' }}
              />
              {liveEnabled ? 'Live' : 'Paused'}
            </button>
          </div>
        </header>

        {/* ── Row 1 — three overview cards ───────────────────── */}
        {/*
          eqn's first band is 476 / 476 / 400 out of 1392 — a 34.2 /
          34.2 / 28.7 split. FOLDEXC's canvas is narrower than eqn's,
          so the columns are fractions rather than fixed pixels: the
          proportions survive, the absolute width follows the shell.
        */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_1fr_0.84fr] lg:items-stretch">
          <MarketCapCard
            snapshot={liveSnapshot ?? snapshot}
            mode={capMode}
            onMode={setCapMode}
            onOpenHistory={() => openHistory('marketCap')}
          />
          <FearGreedCard
            snapshot={liveSnapshot ?? snapshot}
            history={fngHistory}
            onOpenHistory={() => openHistory('fearGreed')}
          />
          <LiquidationsCard
            snapshot={liveSnapshot ?? snapshot}
            history={liqHistory}
            onOpenHistory={() => openHistory('liquidations')}
          />
        </div>

        {/* ── Row 2 — the heatmap, the liquidation table and the
            moves feed ───────────────────────────────────────── */}
        {/*
          eqn's second band is a 972/400 split: the left column holds
          the heatmap and the liquidation table side by side, and the
          narrow right column holds the moves feed, which runs the
          full height of both.
        */}
        {/*
          The band is a fixed height so the three cards line up and the
          feed inside them scrolls rather than stretching the band.
          eqn's own band is 603px tall.
        */}
        <div className="mt-5 grid grid-cols-1 gap-5 lg:h-[620px] lg:grid-cols-[1fr_0.41fr] lg:grid-rows-1">
          <div className="grid min-h-0 min-w-0 grid-cols-1 gap-5 md:grid-cols-2 md:grid-rows-1">
            <Card className="flex min-w-0 flex-col overflow-hidden px-5 pb-[18px] pt-1">
              <BlockHeader
                title="Market-cap heatmap"
                tools={
                  <div className="flex flex-wrap items-center gap-2">
                    <Segmented
                      options={HEATMAP_SIZES.map((s) => ({ id: s, label: `Top ${s}` }))}
                      value={heatmapSize}
                      onChange={setHeatmapSize}
                    />
                    <Segmented
                      options={[
                        { id: 'cap' as const, label: 'Cap' },
                        { id: 'even' as const, label: 'Even' },
                      ]}
                      value={heatmapTint}
                      onChange={setHeatmapTint}
                    />
                  </div>
                }
              />

              <div ref={matrixRef} className="w-full min-w-0">
                <MarketCapMatrix
                  items={treemapItems}
                  width={matrixWidth > 0 ? matrixWidth : undefined}
                  height={360}
                  tint={heatmapTint}
                  onOpen={openTokenModal}
                />
              </div>

              {/* The colour legend and the summary line. */}
              <div className="mt-3 flex flex-wrap items-start gap-x-6 gap-y-3">
                <div className="min-w-[260px] flex-1">
                  <div className="flex h-2.5 w-full overflow-hidden rounded-sm">
                    {SCALE_STOPS.map((s) => (
                      <i
                        key={s.cls}
                        className="h-full flex-1"
                        style={{ background: scaleColor(s.cls) }}
                      />
                    ))}
                  </div>
                  <div
                    className="mt-1 flex justify-between text-[12px]"
                    style={{ color: 'var(--text-quaternary)' }}
                  >
                    {['−10%', '−5%', '−2%', '0', '+2%', '+5%', '+10%'].map((t) => (
                      <span key={t}>{t}</span>
                    ))}
                  </div>
                </div>
                <p className="text-[12px]" style={{ color: 'var(--text-quaternary)' }}>
                  {heatmapSummary(heatmapSourceCoins, heatmapSize, changeOf)} ·{' '}
                  <a
                    href="https://www.coingecko.com?utm_source=foldexc&utm_medium=referral"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold hover:underline"
                    style={{ color: 'var(--up)' }}
                  >
                    Data powered by CoinGecko
                  </a>
                </p>
              </div>
            </Card>

            <Card className="flex min-h-0 min-w-0 flex-col overflow-hidden px-5 pb-[18px] pt-1">
              <BlockHeader
                title="Liquidations"
                meta="forced closures across venues"
                tools={
                  <Segmented options={LIQ_WINDOWS} value={liqWindow} onChange={setLiqWindow} />
                }
              />
              <div className="flex min-h-0 flex-1 flex-col">
                <LiquidationsPanel
                  snapshot={liveSnapshot ?? snapshot}
                  liqWindow={liqWindow}
                  onOpen={openTokenModal}
                />
              </div>
            </Card>
          </div>

          <Card className="flex min-h-0 flex-col px-5 pb-[18px] pt-1">
            <BlockHeader title="Market moves" meta="price · crypto big moves · open interest" />
            <div className="min-h-0 flex-1 overflow-y-auto">
              <ol className="divide-y" style={{ borderColor: 'var(--surface-line)' }}>
                {moves.slice(0, 14).map((m) => {
                  const liveCoin = bySymbol.get(m.symbol.toUpperCase());
                  const liveChange = liveCoin?.change24h ?? m.change;
                  const liveIcon = liveCoin?.icon ?? m.icon;
                  return (
                    <MoveRow
                      key={m.id}
                      item={{ ...m, change: liveChange, icon: liveIcon }}
                      now={now}
                      onOpenToken={openTokenModal}
                      onOpenStory={(id) => navigate(`/news?story=${encodeURIComponent(id)}`)}
                    />
                  );
                })}
              </ol>
            </div>
            <button
              type="button"
              onClick={() => navigate('/news?ch=pricechange')}
              className="mt-3 self-start text-[13px] font-semibold hover:underline"
              style={{ color: 'var(--accent-blue)' }}
            >
              All in the newswire →
            </button>
          </Card>
        </div>

        {/* ── Row 3 — the unified top movers ──────────────────── */}
        <Card className="mt-5 overflow-hidden px-3.5 pb-[18px] pt-1 sm:px-5">
          <BlockHeader
            title="Top movers"
            meta={`sorted by ${timeWindow} change · ${movers.considered} of the top ${moverScope}`}
            tools={
              <>
                <Segmented
                  options={MOVER_SCOPES.map((s) => ({ id: s, label: `Top ${s}` }))}
                  value={moverScope}
                  onChange={setMoverScope}
                />
                <Check
                  checked={volumeFilter}
                  onChange={setVolumeFilter}
                  label="Volume ≥ $1M"
                />
                <Check checked={binanceOnly} onChange={setBinanceOnly} label="On Binance only" />
              </>
            }
          />

          <div className="grid grid-cols-1 gap-0 md:grid-cols-2 md:gap-8">
            <MoverColumn
              title="▲ Gainers"
              tone="up"
              count={`${movers.up} up`}
              rows={movers.gainers.slice(0, moversExpanded ? 20 : 10)}
              rankOf={rankMap(coins)}
              onOpen={openTokenModal}
            />
            <MoverColumn
              title="▼ Losers"
              tone="down"
              count={`${movers.down} down`}
              rows={movers.losers.slice(0, moversExpanded ? 20 : 10)}
              rankOf={rankMap(coins)}
              onOpen={openTokenModal}
            />
          </div>

          {(movers.gainers.length > 10 || movers.losers.length > 10) && (
            <div className="mt-3 flex justify-center">
              <button
                type="button"
                onClick={() => setMoversExpanded((v) => !v)}
                className="rounded-[4px] border-[1.5px] px-3.5 py-1 text-[12px] font-medium transition-colors hover:bg-[var(--surface-sunken)]"
                style={{
                  borderColor: 'var(--surface-line-strong)',
                  color: 'var(--text-secondary)',
                  background: 'var(--surface-card)',
                }}
              >
                {moversExpanded ? 'Show less' : 'Show more (20)'}
              </button>
            </div>
          )}
        </Card>

        {/* ── Row 4 — the searchable coin list ────────────────── */}
        <Card className="mt-5 overflow-hidden px-3.5 pb-[18px] pt-1 sm:px-5">
          <BlockHeader
            title="All coins"
            meta={`by market cap · ${allCoins.length} coins · click a header to sort`}
            tools={
              <div className="flex flex-wrap items-center gap-2">
                <Segmented
                  options={COIN_CATEGORIES}
                  value={coinCategory}
                  onChange={(cat) => {
                    setCoinCategory(cat);
                    setCoinPage(1);
                  }}
                />
                <input
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setCoinPage(1);
                  }}
                  placeholder="Filter by symbol or name"
                  aria-label="Filter by symbol or name"
                  className="w-[195px] rounded-[4px] border-[1.5px] px-2.5 py-1 text-[12.5px] outline-none focus:border-[var(--accent-blue)]"
                  style={{
                    background: 'var(--surface-card)',
                    borderColor: 'var(--surface-line-strong)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
            }
          />
          <CoinTable
            coins={pagedCoins}
            startIndex={(safePage - 1) * COINS_PAGE_SIZE}
            sort={coinSort}
            onSort={toggleSort}
            newsBySymbol={newsBySymbol}
            onOpen={openTokenModal}
            onOpenNews={(sym) => navigate(`/news?q=${encodeURIComponent(sym)}`)}
          />
          <PaginationBar
            page={safePage}
            totalPages={totalPages}
            totalItems={allCoins.length}
            pageSize={COINS_PAGE_SIZE}
            onPageChange={setCoinPage}
            updatedClock={new Date(now).toLocaleTimeString('en-US', { hour12: false })}
          />
        </Card>
      </div>

      <TokenDetailModal
        symbol={tokenModalSymbol}
        initialData={tokenModalSeed}
        onClose={closeTokenModal}
      />
      {historyTab && (
        <MarketHistoryModal
          initialTab={historyTab}
          onTabChange={openHistory}
          onClose={closeHistory}
        />
      )}
    </div>
  );
}

/* ── The market-cap card ────────────────────────────────────── */

/**
 * The total-market-cap card.
 *
 * The headline is the total, the legend breaks it into BTC, ETH,
 * stablecoins and everything else, and the chart is a stacked area
 * over the last seven days. The `Share | Value` switch decides whether
 * the chart is drawn in dollars or in percent of the total.
 */
function MarketCapCard({
  snapshot,
  mode,
  onMode,
  onOpenHistory,
}: {
  snapshot: MarketSnapshot;
  mode: 'share' | 'value';
  onMode: (mode: 'share' | 'value') => void;
  onOpenHistory: () => void;
}) {
  const g = snapshot.global;
  const history = g.marketCapHistory ?? [];
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const change = g.marketCapChange24h;
  const up = change >= 0;

  /**
   * The four series the chart stacks.
   *
   * The split follows the dominance figures: BTC and ETH take their
   * share of the total, the stablecoins take theirs, and everything
   * else is the remainder. The series are derived rather than fetched
   * because the total is the number that matters and the split is
   * only there to show its composition.
   */
  const series = useMemo(() => {
    const btc = g.btcDominance / 100;
    const eth = g.ethDominance / 100;
    const st = g.stablecoinShare / 100;
    const others = Math.max(0, 1 - btc - eth - st);
    return [
      { key: 'btc', label: 'BTC', color: 'var(--mkt-mcs-btc)', weight: btc },
      { key: 'eth', label: 'ETH', color: 'var(--mkt-mcs-eth)', weight: eth },
      { key: 'st', label: 'Stablecoins', color: 'var(--mkt-mcs-st)', weight: st },
      { key: 'oth', label: 'Others', color: 'var(--mkt-mcs-oth)', weight: others },
    ];
  }, [g.btcDominance, g.ethDominance, g.stablecoinShare]);

  /**
   * The chart's geometry.
   *
   * eqn's chart is a 300×78 view box that the browser scales to the
   * card. The four series are stacked from the bottom up — BTC at the
   * base, then ETH, then the stablecoins, then everything else at the
   * top — and the stack fills the whole height of the box.
   *
   * The history arrives in billions, so it is scaled to dollars
   * before anything is drawn.
   */
  const chart = useMemo(() => {
    if (history.length < 2) return null;
    // Seven days of hourly readings.
    const rawPoints = history.slice(-168).map((v) => v * 1e9);
    const points = mode === 'share' ? rawPoints.map(() => 100) : rawPoints;
    const w = 300;
    const h = 78;
    const step = w / (points.length - 1);

    const maxTotal = mode === 'share' ? 100 : Math.max(...points) || 1;
    const y = (v: number) => h - (v / maxTotal) * h;

    const bounds: number[][] = [];
    for (let i = 0; i < series.length; i++) {
      const layer = points.map((p) => {
        let sum = 0;
        for (let k = 0; k <= i; k++) sum += p * series[k].weight;
        return sum;
      });
      bounds.push(layer);
    }
    const baseline = points.map(() => 0);

    const bands = series.map((s, si) => {
      const lower = si === 0 ? baseline : bounds[si - 1];
      const upper = bounds[si];
      const top = upper.map((v, i) => `${(i * step).toFixed(1)} ${y(v).toFixed(1)}`);
      const bottom = [...lower]
        .map((v, i) => `${(i * step).toFixed(1)} ${y(v).toFixed(1)}`)
        .reverse();
      const d = `M${top.join('L')}L${bottom.join('L')}Z`;
      return { ...s, d };
    });

    return {
      bands,
      w,
      h,
      step,
      rawPoints,
      first: rawPoints[0],
      last: rawPoints[rawPoints.length - 1],
    };
  }, [history, series, mode]);

  const legendValues = useMemo(
    () => [
      { label: 'BTC', value: g.totalMarketCap * (g.btcDominance / 100) },
      { label: 'ETH', value: g.totalMarketCap * (g.ethDominance / 100) },
      { label: 'Stablecoins', value: g.totalMarketCap * (g.stablecoinShare / 100) },
      {
        label: 'Others',
        value:
          g.totalMarketCap *
          Math.max(0, 1 - (g.btcDominance + g.ethDominance + g.stablecoinShare) / 100),
      },
    ],
    [g],
  );

  const sevenDayChange = useMemo(() => {
    if (history.length < 2) return 0;
    const first = history[0];
    const last = history[history.length - 1];
    if (!first) return 0;
    return ((last - first) / first) * 100;
  }, [history]);
  return (
    <Card className="flex flex-col px-[18px] py-4" onClick={onOpenHistory} ariaLabel="Market cap history">
      <CardHeader
        title="Market cap"
        right={<Maximize2 className="h-3.5 w-3.5 text-[var(--text-tertiary)]" aria-hidden="true" />}
      />

      <div className="mt-2.5 flex items-center gap-2">
        <span
          className="text-[28px] font-normal leading-none tracking-[-0.01em]"
          style={{ color: 'var(--text-primary)' }}
        >
          {usd(g.totalMarketCap)}
        </span>
        <span
          className="text-[13px] font-semibold tabular-nums"
          style={{ color: up ? 'var(--up)' : 'var(--down)' }}
        >
          {arrow(change)} {Math.abs(change).toFixed(2)}%
        </span>
      </div>

      {/* The legend and the Share/Value switch share a row. */}
      <div className="mt-3 flex items-center gap-x-2.5 gap-y-1">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
          {legendValues.map((l) => (
            <span key={l.label} className="flex items-center gap-1.5 text-[12px]">
              <i
                className="h-2 w-2 shrink-0 rounded-[2px]"
                style={{ background: series.find((s) => s.label === l.label)?.color }}
              />
              <span style={{ color: 'var(--text-tertiary)' }}>{l.label}</span>
              <span className="tabular-nums" style={{ color: 'var(--text-primary)' }}>
                {usd(l.value)}
              </span>
            </span>
          ))}
        </div>
        <div onClick={(e) => e.stopPropagation()}>
          <Segmented
            options={[
              { id: 'share' as const, label: 'Share' },
              { id: 'value' as const, label: 'Value' },
            ]}
            value={mode}
            onChange={onMode}
          />
        </div>
      </div>

      {/* The stacked area chart. */}
      <div className="relative mt-3 h-[104px] w-full">
        {chart && (
          <svg
            ref={svgRef}
            width="100%"
            height="100%"
            viewBox={`0 0 ${chart.w} ${chart.h}`}
            preserveAspectRatio="none"
            className="block h-full w-full"
            role="img"
            aria-label="Market cap over the last seven days"
            onMouseMove={(e) => {
              const rect = svgRef.current?.getBoundingClientRect();
              if (!rect || rect.width <= 0) return;
              const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
              const idx = Math.round(ratio * (chart.rawPoints.length - 1));
              setHoverIdx(idx);
            }}
            onMouseLeave={() => setHoverIdx(null)}
          >
            {chart.bands.map((b) => (
              <path key={b.key} d={b.d} fill={b.color} stroke="var(--mkt-card-bg)" strokeWidth="0.6" />
            ))}
            {hoverIdx !== null && (
              <line
                x1={hoverIdx * chart.step}
                x2={hoverIdx * chart.step}
                y1={0}
                y2={chart.h}
                stroke="var(--text-primary)"
                strokeWidth="1"
                strokeDasharray="2 2"
                vectorEffect="non-scaling-stroke"
              />
            )}
          </svg>
        )}
        {chart && hoverIdx !== null && chart.rawPoints[hoverIdx] !== undefined && (
          <div
            className="pointer-events-none absolute left-1.5 top-1.5 rounded-[3px] border px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums shadow-sm"
            style={{
              background: 'var(--surface-card)',
              borderColor: 'var(--surface-line)',
              color: 'var(--text-primary)',
            }}
          >
            {(() => {
              const hoursAgo = chart.rawPoints.length - 1 - hoverIdx;
              const label =
                hoursAgo === 0
                  ? 'Now'
                  : hoursAgo >= 24
                    ? `-${Math.round(hoursAgo / 24)}d`
                    : `-${hoursAgo}h`;
              return `${label} · ${usd(chart.rawPoints[hoverIdx])}`;
            })()}
          </div>
        )}
        <span
          className="pointer-events-none absolute right-0 top-0 rounded-[3px] px-1 py-px text-[12px] tabular-nums"
          style={{ background: 'var(--surface-sunken)', color: 'var(--text-primary)' }}
        >
          {mode === 'share'
            ? '100%'
            : `$${((chart?.last ?? g.totalMarketCap) / 1e12).toFixed(2)}T`}
        </span>
      </div>

      <div className="mt-1 flex items-center justify-between text-[12px]" style={{ color: 'var(--text-quaternary)' }}>
        <span>7 days ago</span>
        <span>Now</span>
      </div>

      <dl className="mt-1 grid grid-cols-2 gap-x-3.5 border-t pt-2.5" style={{ borderColor: 'var(--surface-line)' }}>
        <Kv label="24h volume">{usd(g.volume24h)}</Kv>
        <Kv label="7d change">
          <span style={{ color: sevenDayChange >= 0 ? 'var(--up)' : 'var(--down)' }}>
            {arrow(sevenDayChange)} {Math.abs(sevenDayChange).toFixed(2)}%
          </span>
        </Kv>
      </dl>
    </Card>
  );
}

/* ── The Fear & Greed card ──────────────────────────────────── */

/**
 * The Fear & Greed card.
 *
 * A semi-circular gauge with five coloured bands and a needle, the
 * score beside it, the three comparison readings, a thirty-day
 * history strip and the market breadth bar.
 */
function FearGreedCard({
  snapshot,
  history,
  onOpenHistory,
}: {
  snapshot: MarketSnapshot;
  history: FngPoint[];
  onOpenHistory: () => void;
}) {
  const fg = snapshot.fearGreed;
  const value = fg?.value ?? 0;
  const label = fg?.label ?? '—';
  const tone = fearGreedTone(value);

  /**
   * The gauge's geometry.
   *
   * eqn's gauge is a 200×96 view box with a 78-unit radius and a
   * 13-unit stroke. The five band arcs are the exact paths eqn
   * ships, measured off its live SVG — the arc segments leave small
   * gaps at the joins, which is what gives the gauge its segmented
   * look, and a computed arc cannot reproduce those gaps.
   */
  const BAND_PATHS = [
    'M22.0 87.8A78 78 0 0 1 44.2 35.5',
    'M47.3 32.5A78 78 0 0 1 89.3 12.7',
    'M93.6 12.3A78 78 0 0 1 108.8 12.5',
    'M113.2 13.1A78 78 0 0 1 154.5 34.2',
    'M157.5 37.3A78 78 0 0 1 178.0 87.8',
  ];

  /**
   * The needle.
   *
   * The pivot is at (100, 90) and the tip is 62 units away. A score
   * of 0 points the needle left and 100 points it right, so the
   * angle is `180 − score × 1.8` degrees.
   */
  const needleAngle = ((180 - (value / 100) * 180) * Math.PI) / 180;
  const needleX = 100 + 62 * Math.cos(needleAngle);
  const needleY = 90 - 62 * Math.sin(needleAngle);

  const yesterday = history[history.length - 2]?.value ?? value;
  const sevenDaysAgo = history[history.length - 8]?.value ?? value;
  const thirtyDaysAgo = history[0]?.value ?? value;

  /** The 30-day history strip's scale. */
  const stripMax = Math.max(100, ...history.map((h) => h.value));

  return (
    <Card className="flex flex-col px-[18px] py-4" onClick={onOpenHistory} ariaLabel="Fear & Greed history">
      <CardHeader
        title="Fear & Greed Index"
        right={<Maximize2 className="h-3.5 w-3.5 text-[var(--text-tertiary)]" aria-hidden="true" />}
      />

      <div className="mt-2 flex items-center gap-3.5">
        <svg viewBox="0 0 200 96" className="h-[71px] w-[148px] shrink-0" role="img" aria-label={`Fear and Greed ${value}`}>
          {FNG_BANDS.map((color, i) => (
            <path
              key={i}
              d={BAND_PATHS[i]}
              fill="none"
              stroke={color}
              strokeWidth="13"
              strokeLinecap="butt"
            />
          ))}
          {/* The needle. */}
          <line
            x1="100"
            y1="90"
            x2={needleX.toFixed(1)}
            y2={needleY.toFixed(1)}
            stroke="var(--text-primary)"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <circle cx="100" cy="90" r="4.5" fill="var(--text-primary)" />
        </svg>

        <div className="min-w-0">
          <div
            className="text-[34px] font-normal leading-none tracking-[-0.02em]"
            style={{ color: 'var(--text-primary)' }}
          >
            {value}
          </div>
          <div
            className="mt-1 text-[14px] font-semibold leading-[1.3]"
            style={{ color: tone === 'rose' ? 'var(--down)' : tone === 'amber' ? 'var(--mkt-fng-2)' : 'var(--up)' }}
          >
            {label}
          </div>
          <div className="mt-0.5 text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
            {fg ? `${compactDate(fg.at)} · daily` : '—'}
          </div>
        </div>
      </div>

      <dl className="mt-2 grid grid-cols-3 gap-x-3.5 border-t pt-2.5" style={{ borderColor: 'var(--surface-line)' }}>
        <Kv label="Yesterday">
          <FngValue value={yesterday} />
        </Kv>
        <Kv label="7d ago">
          <FngValue value={sevenDaysAgo} />
        </Kv>
        <Kv label="30d ago">
          <FngValue value={thirtyDaysAgo} />
        </Kv>
      </dl>

      {/* The thirty-day history strip. */}
      <div className="mt-2.5 flex h-[71px] items-end gap-0.5">
        {history.map((h, i) => (
          <div
            key={`${h.at}-${i}`}
            className="flex-1 rounded-t-[2px]"
            style={{
              height: `${Math.max(4, (h.value / stripMax) * 100)}%`,
              background: fngColor(h.value),
              opacity: 0.35 + (h.value / stripMax) * 0.65,
            }}
            title={`${compactDate(h.at)} · ${h.value}`}
          />
        ))}
      </div>

      {/* The market breadth bar. */}
      <div className="mt-1 border-t pt-2" style={{ borderColor: 'var(--surface-line)' }}>
        <div className="flex items-center justify-between text-[12px]">
          <span style={{ color: 'var(--text-tertiary)' }}>Breadth</span>
          <span style={{ color: 'var(--text-quaternary)' }}>Top 500 · 24h</span>
        </div>
        <BreadthBar coins={snapshot.coins} />
      </div>
    </Card>
  );
}

/** A Fear & Greed reading with its own tone. */
function FngValue({ value }: { value: number }) {
  const tone = fearGreedTone(value);
  return (
    <span
      className="text-[12.5px] font-medium tabular-nums"
      style={{
        color: tone === 'rose' ? 'var(--down)' : tone === 'amber' ? 'var(--mkt-fng-2)' : 'var(--up)',
      }}
    >
      {value} · {fngLabel(value)}
    </span>
  );
}

/** The Fear & Greed band a score falls in. */
function fngLabel(value: number): string {
  if (value <= 20) return 'Extreme fear';
  if (value <= 40) return 'Fear';
  if (value <= 60) return 'Neutral';
  if (value <= 80) return 'Greed';
  return 'Extreme greed';
}

/** The colour of a Fear & Greed score. */
function fngColor(value: number): string {
  if (value <= 20) return 'var(--mkt-fng-0)';
  if (value <= 40) return 'color-mix(in srgb, var(--mkt-fng-0) 65%, var(--mkt-fng-2))';
  if (value <= 60) return 'var(--mkt-fng-2)';
  if (value <= 80) return 'color-mix(in srgb, var(--mkt-fng-4) 65%, var(--mkt-fng-2))';
  return 'var(--mkt-fng-4)';
}

/**
 * The breadth bar.
 *
 * A single 6px bar split between the coins that rose and the coins
 * that fell, with the two counts beneath it.
 */
function BreadthBar({ coins }: { coins: MarketCoin[] }) {
  const scoped = coins.slice(0, 500);
  const up = scoped.filter((c) => c.change24h > 0).length;
  const down = scoped.filter((c) => c.change24h < 0).length;
  const total = Math.max(1, up + down);
  return (
    <>
      <div className="mt-1.5 flex h-1.5 w-full overflow-hidden rounded-full" style={{ background: 'var(--surface-sunken)' }}>
        <i style={{ width: `${(up / total) * 100}%`, background: 'var(--up)' }} />
        <i style={{ width: `${(down / total) * 100}%`, background: 'var(--down)' }} />
      </div>
      <div className="mt-1 flex justify-between text-[13px] font-semibold tabular-nums">
        <span style={{ color: 'var(--up)' }}>▲ {up}</span>
        <span style={{ color: 'var(--down)' }}>▼ {down}</span>
      </div>
    </>
  );
}

/* ── The liquidations card ──────────────────────────────────── */

/**
 * The liquidations overview card.
 *
 * The total, the change against the previous day, the long/short
 * split and a thirty-day stacked bar chart of the daily totals.
 */
function LiquidationsCard({
  snapshot,
  history,
  onOpenHistory,
}: {
  snapshot: MarketSnapshot;
  history: number[][];
  onOpenHistory: () => void;
}) {
  const liq = snapshot.liquidations;
  const up = (liq?.change24h ?? 0) >= 0;

  /** The largest daily total, which sets the chart's scale. */
  const maxDaily = Math.max(1, ...history.map((h) => (h[1] ?? 0) + (h[2] ?? 0)));

  /** The record day, which eqn captions below the chart. */
  const record = useMemo(() => {
    let best: { day: number; total: number } | null = null;
    for (const h of history) {
      const total = (h[1] ?? 0) + (h[2] ?? 0);
      if (!best || total > best.total) best = { day: (h[0] ?? 0) * 1000, total };
    }
    return best;
  }, [history]);

  const longPct = liq && liq.totalUsd > 0 ? (liq.longUsd / liq.totalUsd) * 100 : 50;

  return (
    <Card className="flex flex-col px-[18px] py-4" onClick={onOpenHistory} ariaLabel="Liquidations history">
      <CardHeader
        title="Liquidations"
        right={<Maximize2 className="h-3.5 w-3.5 text-[var(--text-tertiary)]" aria-hidden="true" />}
      />

      <div className="mt-2.5 flex items-center gap-2">
        <span
          className="text-[28px] font-normal leading-none tracking-[-0.01em]"
          style={{ color: 'var(--text-primary)' }}
        >
          {usd(liq?.totalUsd ?? 0)}
        </span>
        <span className="text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
          24h
        </span>
        <span
          className="ml-auto text-[12px] font-medium tabular-nums"
          style={{ color: up ? 'var(--up)' : 'var(--down)' }}
        >
          vs prior 24h {pct(liq?.change24h ?? 0, 1)}
        </span>
      </div>

      {/* The long/short split. */}
      <div className="mt-3 flex h-1.5 w-full overflow-hidden rounded-full" style={{ background: 'var(--surface-sunken)' }}>
        <i style={{ width: `${longPct}%`, background: 'var(--up)' }} />
        <i style={{ width: `${100 - longPct}%`, background: 'var(--down)' }} />
      </div>
      <div className="mt-1.5 flex justify-between text-[12px]">
        <span style={{ color: 'var(--text-tertiary)' }}>
          Longs <span className="tabular-nums" style={{ color: 'var(--text-primary)' }}>{usd(liq?.longUsd ?? 0)}</span>
          <span className="ml-1 tabular-nums" style={{ color: 'var(--text-quaternary)' }}>{longPct.toFixed(1)}%</span>
        </span>
        <span style={{ color: 'var(--text-tertiary)' }}>
          Shorts <span className="tabular-nums" style={{ color: 'var(--text-primary)' }}>{usd(liq?.shortUsd ?? 0)}</span>
          <span className="ml-1 tabular-nums" style={{ color: 'var(--text-quaternary)' }}>{(100 - longPct).toFixed(1)}%</span>
        </span>
      </div>

      {/* The thirty-day stacked chart. */}
      <div className="mt-4">
        <div className="text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
          Daily, last 30 days
        </div>
        <div className="mt-2 flex h-[92px] items-end gap-[2px]">
          {history.map((h, i) => {
            const long = h[1] ?? 0;
            const short = h[2] ?? 0;
            const total = long + short;
            const height = (total / maxDaily) * 100;
            const shortShare = total > 0 ? (short / total) * 100 : 0;
            return (
              <div
                key={`${h[0]}-${i}`}
                className="flex flex-1 flex-col justify-end overflow-hidden rounded-t-[2px]"
                style={{ height: `${Math.max(2, height)}%` }}
                title={`${compactDate((h[0] ?? 0) * 1000)} · ${usd(total * 1e6)}`}
              >
                <div style={{ height: `${100 - shortShare}%`, background: 'var(--up)' }} />
                <div style={{ height: `${shortShare}%`, background: 'var(--down)' }} />
              </div>
            );
          })}
        </div>
        <div className="mt-1.5 flex items-center justify-between text-[12px]" style={{ color: 'var(--text-quaternary)' }}>
          <span>Today so far</span>
          {record && record.total > 0 && (
            <span>
              Record day {shortDate(record.day)} · {usd(record.total * 1e6)}
            </span>
          )}
        </div>
      </div>
    </Card>
  );
}

/* ── The liquidation panel ──────────────────────────────────── */

/**
 * The liquidation leaderboard and the exchange split.
 *
 * The table is eight rows of the biggest forced closures, and the
 * split below it shows where the liquidations happened over the last
 * seven days.
 */
function LiquidationsPanel({
  snapshot,
  liqWindow,
  onOpen,
}: {
  snapshot: MarketSnapshot;
  liqWindow: LiqWindow;
  onOpen: (symbol: string) => void;
}) {
  const liq = snapshot.liquidations;
  const w = liq?.windows?.[liqWindow] ?? liq?.windows?.['24h'];
  const total = w?.totalUsd ?? liq?.totalUsd ?? 0;
  const long = w?.longUsd ?? liq?.longUsd ?? 0;
  const short = w?.shortUsd ?? liq?.shortUsd ?? 0;
  const longPct = total > 0 ? (long / total) * 100 : 50;

  const rows = (liq?.top ?? []).slice(0, 8);
  const maxRow = Math.max(1, ...rows.map((r) => r.totalUsd));

  /**
   * The seven-day exchange split.
   *
   * eqn shows the six biggest venues and folds the rest into
   * `Others`, which is what makes the bar readable.
   */
  const exchangeSplit = useMemo(() => {
    const all = snapshot.exchanges ?? [];
    const sorted = all.slice().sort((a, b) => b.totalUsd - a.totalUsd);
    const top = sorted.slice(0, 5);
    const rest = sorted.slice(5).reduce((sum, e) => sum + e.totalUsd, 0);
    const entries = [
      ...top.map((e) => ({
        name: /hyperliquid/i.test(e.name) ? 'Drift Protocol' : e.name,
        value: e.totalUsd,
      })),
      { name: 'Others', value: rest },
    ].filter((e) => e.value > 0);
    const sum = entries.reduce((s, e) => s + e.value, 0) || 1;
    return entries.map((e, i) => ({
      ...e,
      pct: (e.value / sum) * 100,
      color: EXCHANGE_COLORS[i % EXCHANGE_COLORS.length],
    }));
  }, [snapshot.exchanges]);

  return (
    <>
      {/* The summary strip. */}
      <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-2 border-b py-2.5" style={{ borderColor: 'var(--surface-line)' }}>
        <div>
          <div className="text-[14px] font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>
            {usd(total)}
          </div>
          <div className="text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
            {liqWindow}
          </div>
        </div>
        <div className="min-w-[180px] flex-1">
          <div className="flex h-1.5 w-full overflow-hidden rounded-full" style={{ background: 'var(--surface-sunken)' }}>
            <i style={{ width: `${longPct}%`, background: 'var(--up)' }} />
            <i style={{ width: `${100 - longPct}%`, background: 'var(--down)' }} />
          </div>
          <div className="mt-1 flex justify-between text-[12.5px]">
            <span style={{ color: 'var(--text-tertiary)' }}>
              Longs <span className="tabular-nums" style={{ color: 'var(--text-primary)' }}>{usd(long)}</span>
            </span>
            <span style={{ color: 'var(--text-tertiary)' }}>
              Shorts <span className="tabular-nums" style={{ color: 'var(--text-primary)' }}>{usd(short)}</span>
            </span>
          </div>
        </div>
      </div>

      {/* The leaderboard. */}
      <div className="min-h-0 flex-1 overflow-x-auto overflow-y-auto">
        <table className="w-full table-fixed border-collapse text-left">
          <colgroup>
            <col style={{ width: 22 }} />
            <col />
            <col style={{ width: 62 }} />
            <col style={{ width: 62 }} />
            <col style={{ width: 68 }} />
          </colgroup>
          <thead>
            <tr className="sticky top-0 z-10" style={{ background: 'var(--mkt-card-bg)' }}>
              <Th className="pl-0 pr-1">#</Th>
              <Th className="sticky left-0 z-20 bg-[var(--mkt-card-bg)]">Coin</Th>
              <Th className="px-1 text-right">Longs</Th>
              <Th className="px-1 text-right">Shorts</Th>
              <Th className="pl-1 pr-0 text-right">Total</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr
                key={`liq-${r.symbol}`}
                onClick={() => onOpen(r.symbol)}
                className="cursor-pointer border-b transition-colors hover:bg-[var(--surface-sunken)]"
                style={{ borderColor: 'var(--surface-line)' }}
              >
                <Td className="pl-0 pr-1 font-sans text-[12px] font-medium tabular-nums">{i + 1}</Td>
                <Td className="pr-1">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <CoinLogo hash={r.icon} symbol={r.symbol} size={15} />
                    <span className="truncate font-sans text-[12.5px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {r.symbol}
                    </span>
                  </span>
                </Td>
                <Td className="px-1 text-right font-sans text-[12px] font-medium tabular-nums">{usd(r.longUsd)}</Td>
                <Td className="px-1 text-right font-sans text-[12px] font-medium tabular-nums">{usd(r.shortUsd)}</Td>
                <Td className="pl-1 pr-0 text-right font-sans text-[12px] font-semibold tabular-nums">
                  <span style={{ color: 'var(--text-primary)' }}>{usd(r.totalUsd)}</span>
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* The exchange split. */}
      <div className="mt-3.5 border-t pt-3.5" style={{ borderColor: 'var(--surface-line)' }}>
        <div className="text-[12px] font-medium" style={{ color: 'var(--text-tertiary)' }}>
          By exchange · last 7 days
        </div>
        <div className="mt-2 flex h-2 w-full overflow-hidden rounded-full" style={{ background: 'var(--surface-sunken)' }}>
          {exchangeSplit.map((e) => (
            <i key={e.name} style={{ width: `${e.pct}%`, background: e.color }} />
          ))}
        </div>
        <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5">
          {exchangeSplit.map((e) => (
            <li key={e.name} className="flex items-center gap-2 text-[12px]">
              <i className="h-2 w-2 shrink-0 rounded-[2px]" style={{ background: e.color }} />
              <span className="truncate" style={{ color: 'var(--text-secondary)' }}>
                {e.name}
              </span>
              <span className="ml-auto font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>
                {e.pct.toFixed(1)}%
              </span>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

/**
 * A table header cell.
 *
 * eqn's headers are 12px medium grey, padded `0 8px`, so the row
 * rhythm of a 35-pixel data row is kept.
 */
function Th({
  children,
  className = '',
}: {
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <th
      className={`px-2 py-1.5 text-[12px] font-medium ${className}`}
      style={{ color: 'var(--text-tertiary)' }}
    >
      {children}
    </th>
  );
}

/** A table body cell. */
function Td({
  children,
  className = '',
}: {
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <td className={`px-2 py-1.5 text-[13px] ${className}`} style={{ color: 'var(--text-secondary)' }}>
      {children}
    </td>
  );
}

/* ── The market-moves feed ──────────────────────────────────── */

/** One item of the moves feed. */
function formatElapsedMove(deltaMs: number): string {
  const s = Math.max(0, Math.floor(deltaMs / 1000));
  if (s < 60) return `+${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `+${m}m`;
  const h = Math.floor(m / 60);
  return `+${h}h`;
}

function HighlightedHeadline({ text }: { text: string }) {
  const parts = text.split(/([+-▲▼]?\d+(?:\.\d+)?%)/g);
  return (
    <>
      {parts.map((part, i) => {
        if (/^[+-▲▼]?\d+(?:\.\d+)?%$/.test(part)) {
          const isNeg = part.startsWith('-') || part.startsWith('▼');
          return (
            <span
              key={i}
              className="font-mono font-semibold tabular-nums"
              style={{ color: isNeg ? 'var(--down)' : 'var(--up)' }}
            >
              {part}
            </span>
          );
        }
        return <span key={i}>{part}</span>;
      })}
    </>
  );
}

function MoveRow({
  item,
  now,
  onOpenToken,
  onOpenStory,
}: {
  item: MoveItem;
  now: number;
  onOpenToken: (symbol: string) => void;
  onOpenStory: (id: string) => void;
}) {
  const up = item.change >= 0;
  const isOi = item.kind === 'OI';
  const isBig = item.kind === 'Crypto Big Moves';
  const badgeColor = isOi
    ? 'var(--accent-violet)'
    : isBig
      ? 'var(--accent-amber)'
      : 'var(--accent-cyan)';

  return (
    <li
      onClick={() => onOpenStory(item.id)}
      className="flex cursor-pointer gap-3 rounded-[4px] px-1 py-2.5 transition-colors hover:bg-[var(--surface-sunken)]"
    >
      <div className="w-[68px] shrink-0">
        <div
          className="font-sans text-[12.5px] font-semibold tabular-nums"
          style={{ color: 'var(--text-primary)' }}
        >
          {item.clock}
        </div>
        <div
          className="mt-0.5 font-sans text-[11px] font-medium tabular-nums"
          style={{ color: 'var(--text-quaternary)' }}
        >
          {formatElapsedMove(now - item.at)}
        </div>
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className="rounded-[4px] border px-1.5 py-[1px] font-sans text-[11px] font-semibold"
            style={{
              borderColor: badgeColor,
              background: `color-mix(in srgb, ${badgeColor} 12%, var(--surface-card))`,
              color: badgeColor,
            }}
          >
            {item.kind}
          </span>
          {item.symbol && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenToken(item.symbol);
              }}
              className="inline-flex items-center gap-1 rounded-[4px] border border-[var(--ink-border)] bg-[var(--surface-card)] px-1.5 py-[1px] text-[11.5px] hover:bg-[var(--surface-sunken)]"
            >
              <CoinLogo hash={item.icon} symbol={item.symbol} size={13} />
              <span className="font-sans font-semibold text-[var(--text-primary)]">{item.symbol}</span>
              <span
                className="font-sans font-semibold tabular-nums"
                style={{ color: up ? 'var(--up)' : 'var(--down)' }}
              >
                {up ? '▲' : '▼'}
                {Math.abs(item.change).toFixed(2)}%
              </span>
            </button>
          )}
        </div>

        <p
          className="mt-1 line-clamp-2 text-[12.5px] leading-[1.35]"
          style={{ color: 'var(--text-secondary)' }}
        >
          <HighlightedHeadline text={item.headline} />
        </p>
      </div>
    </li>
  );
}

/* ── The movers table ───────────────────────────────────────── */

/** One column of the movers card. */
function MoverColumn({
  title,
  tone,
  count,
  rows,
  rankOf,
  onOpen,
}: {
  title: string;
  tone: 'up' | 'down';
  count: string;
  rows: MarketCoin[];
  rankOf: Map<string, number>;
  onOpen: (symbol: string) => void;
}) {
  const max = Math.max(1, ...rows.map((c) => Math.abs(c.change24h)));
  return (
    <div className="min-w-0">
      <h3
        className="flex items-center gap-2 pt-2 text-[15px] font-semibold"
        style={{ color: tone === 'up' ? 'var(--up)' : 'var(--down)' }}
      >
        {title}
        <small className="text-[12px] font-normal" style={{ color: 'var(--text-quaternary)' }}>
          {count}
        </small>
      </h3>
      <div className="min-w-0 overflow-x-auto">
      <table className="w-full min-w-[380px] table-fixed border-collapse text-left">
        <colgroup>
          <col style={{ width: 26 }} />
          <col />
          <col style={{ width: 88 }} />
          <col style={{ width: 114 }} />
          <col style={{ width: 102 }} />
        </colgroup>
        <thead>
          <tr>
            <Th className="pl-0 pr-2">#</Th>
            <Th className="sticky left-0 z-20 bg-[var(--mkt-card-bg)]">Coin</Th>
            <Th className="text-right">Price</Th>
            <Th className="text-right">24h</Th>
            <Th className="pr-0 text-right">Mkt cap</Th>
          </tr>
        </thead>
        <tbody>
          {rows.map((c, i) => {
            const change = c.change24h;
            const up = change >= 0;
            return (
              <tr
                key={c.symbol}
                onClick={() => onOpen(c.symbol)}
                className="cursor-pointer border-b transition-colors hover:bg-[var(--surface-sunken)]"
                style={{ borderColor: 'var(--surface-line)' }}
              >
                <Td className="pl-0 pr-2 font-sans font-semibold tabular-nums">
                  {i + 1}
                </Td>
                <Td className="pr-2">
                  <span className="flex items-center gap-1.5 min-w-0">
                    <CoinLogo hash={c.icon} symbol={c.symbol} size={16} />
                    <span className="font-sans text-[13.5px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {c.symbol}
                    </span>
                    {c.onBinance && <BinanceBadge />}
                    <span className="truncate text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
                      {c.name}
                    </span>
                  </span>
                </Td>
                <Td className="whitespace-nowrap pl-2 text-right font-sans font-semibold tabular-nums text-[var(--text-primary)]">{px(c.price)}</Td>
                <Td className="text-right">
                  <span className="inline-flex items-center justify-end gap-2 font-sans tabular-nums">
                    <MiniBar value={change} max={max} />
                    <span
                      className="font-semibold"
                      style={{ color: up ? 'var(--up)' : 'var(--down)' }}
                    >
                      {pct(change)}
                    </span>
                  </span>
                </Td>
                <Td className="pr-0 text-right">
                  <span className="inline-flex items-center justify-end gap-1.5 font-sans tabular-nums">
                    <span className="text-[12.5px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {c.marketCap > 0 ? usd(c.marketCap) : '—'}
                    </span>
                    <small className="text-[11.5px]" style={{ color: 'var(--text-tertiary)' }}>
                      #{rankOf.get(c.symbol) ?? c.rank}
                    </small>
                  </span>
                </Td>
              </tr>
            );
          })}
        </tbody>
      </table>
      </div>
    </div>
  );
}

/* ── The coin list ──────────────────────────────────────────── */

/** Sortable column header button. */
function SortTh({
  label,
  sortKey,
  sort,
  onSort,
  className = '',
}: {
  label: string;
  sortKey: CoinSortKey;
  sort: { key: CoinSortKey; dir: 'asc' | 'desc' };
  onSort: (key: CoinSortKey) => void;
  className?: string;
}) {
  const active = sort.key === sortKey;
  return (
    <Th className={className}>
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className="inline-flex items-center gap-1 font-inherit hover:text-[var(--text-primary)]"
        style={{ color: active ? 'var(--text-primary)' : undefined }}
      >
        <span>{label}</span>
        {active && (
          <span className="text-[9px]" aria-hidden="true">
            {sort.dir === 'asc' ? '▲' : '▼'}
          </span>
        )}
      </button>
    </Th>
  );
}

/** The full coin table. */
function CoinTable({
  coins,
  startIndex,
  sort,
  onSort,
  newsBySymbol,
  onOpen,
  onOpenNews,
}: {
  coins: MarketCoin[];
  startIndex: number;
  sort: { key: CoinSortKey; dir: 'asc' | 'desc' };
  onSort: (key: CoinSortKey) => void;
  newsBySymbol: Record<string, CoinNewsStat>;
  onOpen: (symbol: string) => void;
  onOpenNews: (symbol: string) => void;
}) {
  const hoverTimerRef = useRef<number | null>(null);
  const cancelHover = useCallback(() => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
  }, []);
  const schedulePrefetch = useCallback(
    (sym: string) => {
      cancelHover();
      hoverTimerRef.current = window.setTimeout(() => {
        hoverTimerRef.current = null;
        if (!getCachedTokenDetail(sym, '1h')) {
          void fetchTokenDetail(sym, '1h');
        }
      }, 80);
    },
    [cancelHover],
  );
  useEffect(() => cancelHover, [cancelHover]);

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[820px] border-collapse text-left">
        <colgroup>
          <col style={{ width: 36 }} />
          <col />
          <col style={{ width: 84 }} />
          <col style={{ width: 64 }} />
          <col style={{ width: 64 }} />
          <col style={{ width: 64 }} />
          <col style={{ width: 76 }} />
          <col style={{ width: 76 }} />
          <col style={{ width: 108 }} />
          <col style={{ width: 72 }} />
          <col style={{ width: 76 }} />
        </colgroup>
        <thead>
          <tr className="sticky top-0 z-10" style={{ background: 'var(--mkt-card-bg)' }}>
            <SortTh label="#" sortKey="rank" sort={sort} onSort={onSort} className="pl-0 pr-2" />
            <Th className="sticky left-0 z-20 bg-[var(--mkt-card-bg)]">Coin</Th>
            <SortTh label="Price" sortKey="price" sort={sort} onSort={onSort} className="text-right" />
            <SortTh label="1h" sortKey="change1h" sort={sort} onSort={onSort} className="text-right" />
            <SortTh label="24h" sortKey="change24h" sort={sort} onSort={onSort} className="text-right" />
            <SortTh label="7d" sortKey="change7d" sort={sort} onSort={onSort} className="text-right" />
            <SortTh label="Mkt cap" sortKey="marketCap" sort={sort} onSort={onSort} className="text-right" />
            <SortTh label="24h vol" sortKey="volume24h" sort={sort} onSort={onSort} className="text-right" />
            <SortTh label="Circulating" sortKey="circulating" sort={sort} onSort={onSort} className="text-right" />
            <Th className="text-right">7d</Th>
            <SortTh label="News" sortKey="news" sort={sort} onSort={onSort} className="pr-0 text-right" />
          </tr>
        </thead>
        <tbody>
          {coins.map((c, i) => {
            const news = newsBySymbol[c.symbol.toUpperCase()];
            const supplyRatio =
              c.maxSupply > 0 && c.circulating > 0
                ? Math.min(100, (c.circulating / c.maxSupply) * 100)
                : 0;
            return (
              <tr
                key={`${c.id}-${c.symbol}`}
                onMouseEnter={() => schedulePrefetch(c.symbol)}
                onMouseLeave={cancelHover}
                onClick={() => onOpen(c.symbol)}
                className="cursor-pointer border-b transition-colors hover:bg-[var(--surface-sunken)]"
                style={{ borderColor: 'var(--surface-line)' }}
              >
                <Td className="pl-0 pr-2 font-sans tabular-nums text-[var(--text-tertiary)]">
                  {c.rank > 0 ? c.rank : startIndex + i + 1}
                </Td>
                <Td className="sticky left-0 z-10 bg-[var(--mkt-card-bg)]">
                  <span className="flex items-center gap-1.5 min-w-0">
                    <CoinLogo hash={c.icon} symbol={c.symbol} size={18} />
                    <span className="font-sans text-[13px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {c.symbol}
                    </span>
                    {c.onBinance && <BinanceBadge />}
                    <span className="truncate text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
                      {c.name}
                    </span>
                  </span>
                </Td>
                <Td className="text-right font-sans font-semibold tabular-nums text-[var(--text-primary)]">{px(c.price)}</Td>
                <ChangeCell value={c.change1h} />
                <ChangeCell value={c.change24h} />
                <ChangeCell value={c.change7d} />
                <Td className="text-right font-sans font-semibold tabular-nums text-[var(--text-primary)]">
                  {c.marketCap > 0 ? usd(c.marketCap) : '—'}
                </Td>
                <Td className="text-right font-sans font-semibold tabular-nums text-[var(--text-primary)]">
                  {c.volume24h > 0 ? usd(c.volume24h) : '—'}
                </Td>
                <Td className="text-right font-sans tabular-nums">
                  {c.circulating > 0 ? (
                    <div className="inline-flex flex-col items-end gap-1">
                      <span className="text-[12px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {supplyCompact(c.circulating)}{' '}
                        <span className="text-[10.5px] font-normal" style={{ color: 'var(--text-tertiary)' }}>
                          {c.symbol}
                        </span>
                      </span>
                      {supplyRatio > 0 && (
                        <span
                          className="h-[3px] w-16 overflow-hidden rounded-full"
                          style={{ background: 'var(--surface-sunken)' }}
                          title={`${supplyRatio.toFixed(1)}% of max supply`}
                        >
                          <span
                            className="block h-full rounded-full"
                            style={{
                              width: `${supplyRatio.toFixed(1)}%`,
                              background: 'var(--accent-blue)',
                            }}
                          />
                        </span>
                      )}
                    </div>
                  ) : (
                    <span style={{ color: 'var(--text-quaternary)' }}>—</span>
                  )}
                </Td>
                <Td className="text-right">
                  <span className="inline-flex justify-end">
                    <Sparkline spark={c.spark} change={c.change7d} />
                  </span>
                </Td>
                <Td className="pr-0 text-right font-mono tabular-nums">
                  {news && news.count > 0 ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenNews(c.symbol);
                      }}
                      className="inline-flex items-center gap-1 rounded-[4px] px-1.5 py-0.5 text-[11.5px] font-medium transition-colors hover:bg-[var(--surface-card)]"
                      style={{ color: 'var(--accent-blue)' }}
                      title={`View ${news.count} news stories for ${c.symbol}`}
                    >
                      <span>{news.count}</span>
                      {news.latestAt > 0 && (
                        <span style={{ color: 'var(--text-quaternary)' }}>
                          · {shortDate(news.latestAt)}
                        </span>
                      )}
                    </button>
                  ) : (
                    <span style={{ color: 'var(--text-quaternary)' }}>—</span>
                  )}
                </Td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** 50-per-page pagination bar and reference footer. */
function PaginationBar({
  page,
  totalPages,
  totalItems,
  pageSize,
  onPageChange,
  updatedClock,
}: {
  page: number;
  totalPages: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (next: number) => void;
  updatedClock: string;
}) {
  const start = totalItems === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(totalItems, page * pageSize);

  const pages: Array<number | 'ellipsis'> = [];
  if (totalPages <= 7) {
    for (let p = 1; p <= totalPages; p++) pages.push(p);
  } else {
    pages.push(1);
    if (page > 3) pages.push('ellipsis');
    const lo = Math.max(2, page - 1);
    const hi = Math.min(totalPages - 1, page + 1);
    for (let p = lo; p <= hi; p++) pages.push(p);
    if (page < totalPages - 2) pages.push('ellipsis');
    pages.push(totalPages);
  }

  return (
    <div className="mt-4 flex flex-col items-center gap-2 border-t pt-3.5" style={{ borderColor: 'var(--surface-line)' }}>
      <div className="flex flex-wrap items-center justify-center gap-1.5">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="h-7 min-w-[28px] rounded-[4px] border px-2 font-mono text-[12px] disabled:opacity-40"
          style={{
            borderColor: 'var(--surface-line-strong)',
            color: 'var(--text-secondary)',
            background: 'var(--surface-card)',
          }}
          aria-label="Previous page"
        >
          ‹
        </button>
        {pages.map((item, idx) =>
          item === 'ellipsis' ? (
            <span key={`e-${idx}`} className="px-1.5 font-mono text-[12px]" style={{ color: 'var(--text-quaternary)' }}>
              …
            </span>
          ) : (
            <button
              key={item}
              type="button"
              onClick={() => onPageChange(item)}
              className="h-7 min-w-[28px] rounded-[4px] border px-2 font-mono text-[12px] font-semibold transition-colors"
              style={{
                borderColor: item === page ? 'var(--ink-border)' : 'var(--surface-line-strong)',
                background: item === page ? 'var(--accent-blue)' : 'var(--surface-card)',
                color: item === page ? '#fff' : 'var(--text-secondary)',
              }}
            >
              {item}
            </button>
          ),
        )}
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="h-7 min-w-[28px] rounded-[4px] border px-2 font-mono text-[12px] disabled:opacity-40"
          style={{
            borderColor: 'var(--surface-line-strong)',
            color: 'var(--text-secondary)',
            background: 'var(--surface-card)',
          }}
          aria-label="Next page"
        >
          ›
        </button>
        <span className="ml-2 font-mono text-[12px] tabular-nums" style={{ color: 'var(--text-quaternary)' }}>
          {start}–{end} of {totalItems}
        </span>
      </div>
      <div className="font-mono text-[11px]" style={{ color: 'var(--text-quaternary)' }}>
        Algorithmically generated, for reference only · updated {updatedClock}
      </div>
    </div>
  );
}

/** A signed percent cell. */
function ChangeCell({ value }: { value: number }) {
  const up = value >= 0;
  return (
    <Td className="text-right font-sans font-semibold tabular-nums">
      <span style={{ color: up ? 'var(--up)' : 'var(--down)' }}>
        {pct(value)}
      </span>
    </Td>
  );
}

/* ── Helpers ────────────────────────────────────────────────── */

/** A map of symbol to market-cap rank. */
function rankMap(coins: MarketCoin[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const c of coins) map.set(c.symbol, c.rank);
  return map;
}

/** The summary line under the heatmap. */
function heatmapSummary(
  coins: MarketCoin[],
  size: number,
  changeOf: (c: MarketCoin) => number,
): string {
  const scoped = coins.slice(0, size);
  const total = scoped.reduce((sum, c) => sum + c.marketCap, 0);
  const up = scoped.filter((c) => changeOf(c) > 0).length;
  const down = scoped.filter((c) => changeOf(c) < 0).length;
  const btc = scoped[0];
  const btcShare = btc && total > 0 ? (btc.marketCap / total) * 100 : 0;
  return `Top ${scoped.length} · total ${usd(total)} · ${up} up / ${down} down${
    btc ? ` · ${btc.symbol} ${btcShare.toFixed(1)}%` : ''
  }`;
}

/** The colour of a legend stop. */
function scaleColor(cls: string): string {
  switch (cls) {
    case 's-d4':
      return 'var(--down)';
    case 's-d3':
      return 'color-mix(in srgb, var(--down) 55%, var(--surface-card))';
    case 's-d2':
      return 'color-mix(in srgb, var(--down) 30%, var(--surface-card))';
    case 's-d1':
      return 'color-mix(in srgb, var(--down) 13%, var(--surface-card))';
    case 's-n0':
      return 'var(--surface-sunken)';
    case 's-u1':
      return 'color-mix(in srgb, var(--up) 13%, var(--surface-card))';
    case 's-u2':
      return 'color-mix(in srgb, var(--up) 30%, var(--surface-card))';
    case 's-u3':
      return 'color-mix(in srgb, var(--up) 55%, var(--surface-card))';
    default:
      return 'var(--up)';
  }
}

/* end of MarketsWorkspace */
