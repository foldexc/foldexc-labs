import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Boxes,
  Coins,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { useMarketData } from '../context/MarketDataProvider';
import { useWorkspace } from '../context/WorkspaceProvider';
import { formatPrice, formatUsdCompact } from '../services/eqnNews';
import { fetchTerminalAssets, type TokenStats } from '../services/tradingTerminal';
import {
  fetchDexBoard,
  searchDexTokens,
  type DexToken,
} from '../services/dexscreener';
import { ALL_ASSETS, type AssetCategory } from '../data/terminalAssets';
import { PAYSH_CATEGORIES, PAYSH_PROVIDERS } from '../data/payshCatalog';
import { SMONEY_PROVIDERS } from '../data/smoneyProviders';
import { CoinLogo } from '../components/terminal/TerminalPrimitives';
import { DexTokenTable, type DexSortKey } from '../components/DexTokenTable';
import { ChannelLogo } from '../components/ChannelLogo';
import { EQN_CHANNELS } from '../data/eqnChannels';

/**
 * Explore.
 *
 * The discovery surface of the app: what can be traded, what can be
 * read and what can be called. Four lenses over the same product —
 *
 *   Tokens   — every live DEX pool, straight from DexScreener
 *   Assets   — the pairs Smoney's own terminal can route
 *   Channels — the eqn.news feeds the newswire is built from
 *   APIs     — the metered providers the AI can call
 *
 * It replaces the navigation that used to live in the left rail, so
 * the shell gives every workspace the full width of the screen.
 */

type Lens = 'tokens' | 'assets' | 'channels' | 'apis';

const LENSES: Array<{ id: Lens; label: string; icon: typeof Search }> = [
  { id: 'tokens', label: 'Tokens', icon: Coins },
  { id: 'assets', label: 'Assets', icon: TrendingUp },
  { id: 'channels', label: 'Channels', icon: Boxes },
  { id: 'apis', label: 'APIs', icon: Sparkles },
];

export default function ExploreWorkspace() {
  const [lens, setLens] = useState<Lens>('tokens');
  const [query, setQuery] = useState('');
  const [stats, setStats] = useState<Record<string, TokenStats>>({});
  const { sendToTrade, openTokenModal, sendToChat } = useWorkspace();
  const { bySymbol } = useMarketData();

  /* ── Live DEX board ───────────────────────────────────────── */
  const [dexTokens, setDexTokens] = useState<DexToken[]>([]);
  const [dexLoading, setDexLoading] = useState(true);
  const [dexError, setDexError] = useState<string | null>(null);
  const [dexSortKey, setDexSortKey] = useState<DexSortKey>('volume');
  const [dexSortDir, setDexSortDir] = useState<'asc' | 'desc'>('desc');

  /** Load the DEX board from the gateway. */
  const loadDex = useMemo(
    () => () => {
      setDexLoading(true);
      setDexError(null);
      void fetchDexBoard('solana')
        .then((list) => {
          setDexTokens(list);
          setDexLoading(false);
        })
        .catch((err: unknown) => {
          setDexError(
            err instanceof Error ? err.message : 'Could not load the DEX board',
          );
          setDexLoading(false);
        });
    },
    [],
  );

  useEffect(() => {
    loadDex();
  }, [loadDex]);

  useEffect(() => {
    let alive = true;
    void fetchTerminalAssets().then((list) => {
      if (!alive) return;
      const map: Record<string, TokenStats> = {};
      for (const s of list) map[s.symbol] = s;
      setStats(map);
    });
    return () => {
      alive = false;
    };
  }, []);

  const clean = query.trim().toLowerCase();

  /* ── Tokens (DexScreener) ─────────────────────────────────── */
  /**
   * The board, filtered by the search box.
   *
   * A ticker, a name or a mint address all match — a trader pastes
   * a contract address just as often as they type a ticker.
   */
  const visibleDex = useMemo(() => {
    if (clean.length === 0) return dexTokens;
    return dexTokens.filter(
      (t) =>
        t.symbol.toLowerCase().includes(clean) ||
        t.name.toLowerCase().includes(clean) ||
        t.address.toLowerCase().includes(clean),
    );
  }, [dexTokens, clean]);

  /** Flip the sort direction when the same column is clicked twice. */
  const onDexSort = (key: DexSortKey) => {
    if (key === dexSortKey) {
      setDexSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setDexSortKey(key);
      setDexSortDir(key === 'symbol' ? 'asc' : 'desc');
    }
  };

  /* ── Assets ─────────────────────────────────────────────────── */
  const assets = useMemo(() => {
    let list = ALL_ASSETS;
    if (clean.length > 0) {
      list = list.filter(
        (a) =>
          a.symbol.toLowerCase().includes(clean) ||
          a.name.toLowerCase().includes(clean) ||
          (a.underlying ?? '').toLowerCase().includes(clean),
      );
    }
    return list;
  }, [clean]);

  /* ── Channels ───────────────────────────────────────────────── */
  const channels = useMemo(() => {
    if (clean.length === 0) return EQN_CHANNELS;
    return EQN_CHANNELS.filter(
      (c) =>
        c.label.toLowerCase().includes(clean) ||
        c.key.toLowerCase().includes(clean) ||
        (c.description ?? '').toLowerCase().includes(clean),
    );
  }, [clean]);

  /* ── APIs ───────────────────────────────────────────────────── */
  const apis = useMemo(() => {
    let list = [...PAYSH_PROVIDERS, ...SMONEY_PROVIDERS];
    if (clean.length > 0) {
      list = list.filter(
        (p) =>
          p.title.toLowerCase().includes(clean) ||
          p.fqn.toLowerCase().includes(clean) ||
          p.categoryLabel.toLowerCase().includes(clean),
      );
    }
    return list.slice(0, 60);
  }, [clean]);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* ── Page header ─────────────────────────────────────────── */}
      <header className="shrink-0 border-b border-[var(--surface-line)] px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0">
            <h1 className="font-display text-[19px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              Explore
            </h1>
            <p className="mt-0.5 text-[12.5px] text-[var(--text-tertiary)]">
              {ALL_ASSETS.length} tradable pairs · {EQN_CHANNELS.length} news channels ·{' '}
              {PAYSH_PROVIDERS.length + SMONEY_PROVIDERS.length} metered APIs
            </p>
          </div>

          {/* The lens switcher — the only filter row on this page. */}
          <div className="ml-auto flex items-center gap-1 rounded-lg border border-[var(--surface-line)] bg-[var(--surface-card)] p-0.5">
            {LENSES.map((l) => {
              const on = lens === l.id;
              return (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => setLens(l.id)}
                  aria-pressed={on}
                  className={`flex h-[28px] items-center gap-1.5 rounded-md px-2.5 text-[12.5px]
                    font-medium transition-colors ${
                      on
                        ? 'bg-[var(--eq-accent)] text-[var(--surface-card)]'
                        : 'text-[var(--text-tertiary)] hover:bg-[var(--surface-sunken)] hover:text-[var(--text-secondary)]'
                    }`}
                >
                  <l.icon className="h-[13px] w-[13px] shrink-0" aria-hidden="true" />
                  {l.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* The single search field. */}
        <div className="relative mt-3 max-w-md">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-[14px] w-[14px] -translate-y-1/2 text-[var(--text-quaternary)]"
            aria-hidden="true"
          />
          <input
            className="input !h-[34px] !pl-8 text-[13px]"
            placeholder={
              lens === 'tokens'
                ? 'Search token, ticker or mint…'
                : lens === 'assets'
                  ? 'SOL, NVDA, Apple…'
                  : lens === 'channels'
                    ? 'Binance, TradFi…'
                    : 'weather, price, email…'
            }
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search"
          />
        </div>
      </header>

      {/* ── Body ─────────────────────────────────────────────────── */}
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        {lens === 'tokens' && (
          <section aria-label="Live DEX tokens">
            <div className="mb-2.5 flex flex-wrap items-center gap-2">
              <span className="text-[11.5px] text-[var(--text-quaternary)]">
                Live Solana DEX pools from DexScreener · click a header to sort
              </span>
              <button
                type="button"
                onClick={loadDex}
                className="btn-ghost ml-auto !px-2.5 !py-1 !text-[11.5px]"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                Refresh
              </button>
            </div>
            <DexTokenTable
              tokens={visibleDex}
              loading={dexLoading}
              error={dexError}
              onRetry={loadDex}
              sortKey={dexSortKey}
              sortDir={dexSortDir}
              onSort={onDexSort}
              onOpen={(t) => sendToTrade(t.symbol)}
            />
          </section>
        )}

        {lens === 'assets' && (
          <section aria-label="Tradable assets">
            <div className="grid grid-cols-[minmax(0,1fr)_110px_88px] gap-2 border-b border-[var(--surface-line)] pb-1.5">
              <span className="text-[10.5px] font-semibold uppercase tracking-[0.07em] text-[var(--text-quaternary)]">
                Asset
              </span>
              <span className="text-right text-[10.5px] font-semibold uppercase tracking-[0.07em] text-[var(--text-quaternary)]">
                Price
              </span>
              <span className="text-right text-[10.5px] font-semibold uppercase tracking-[0.07em] text-[var(--text-quaternary)]">
                24h
              </span>
            </div>
            <ul>
              {assets.map((a) => {
                const stat = stats[a.symbol];
                const eqnCoin = bySymbol.get(a.symbol);
                const price = stat?.price ?? eqnCoin?.price ?? a.fallbackPrice;
                const change = stat?.change24h ?? eqnCoin?.change24h ?? 0;
                const up = change >= 0;
                return (
                  <li key={a.mint} className="border-b border-[var(--surface-line)]">
                    <div className="flex items-center gap-3 py-2">
                      <button
                        type="button"
                        onClick={() => openTokenModal(a.symbol)}
                        className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                      >
                        <CoinLogo src={stat?.logoUri ?? a.logoUri} symbol={a.symbol} size={26} />
                        <span className="min-w-0">
                          <span className="flex items-center gap-1.5">
                            <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                              {a.symbol}
                            </span>
                            {a.category === 'stonk' && (
                              <span className="rounded border border-[var(--surface-line)] px-1 font-mono text-[8.5px] font-bold uppercase leading-[13px] text-[var(--text-quaternary)]">
                                Eq
                              </span>
                            )}
                          </span>
                          <span className="block truncate text-[11.5px] text-[var(--text-quaternary)]">
                            {a.underlying ?? a.name}
                          </span>
                        </span>
                      </button>

                      <span className="w-[110px] shrink-0 text-right font-mono text-[12.5px] tabular-nums text-[var(--text-primary)]">
                        ${formatPrice(price)}
                      </span>

                      <span
                        className={`w-[88px] shrink-0 text-right font-mono text-[12.5px] font-medium tabular-nums ${
                          up ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {up ? '+' : ''}
                        {change.toFixed(2)}%
                      </span>

                      <button
                        type="button"
                        onClick={() => sendToTrade(a.symbol)}
                        className="btn-ghost shrink-0 !h-[28px] !px-2.5 !text-[12px]"
                      >
                        Trade
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
            {assets.length === 0 && (
              <p className="py-10 text-center text-[13px] text-[var(--text-quaternary)]">
                No asset matches “{query}”.
              </p>
            )}
          </section>
        )}

        {lens === 'channels' && (
          <section aria-label="News channels">
            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {channels.map((c) => (
                <li key={c.key}>
                  <a
                    href={`/news?ch=${c.key}`}
                    className="card-interactive flex items-start gap-2.5 p-3"
                  >
                    <ChannelLogo path={c.logo} size={22} className="rounded-[4px]" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-semibold text-[var(--text-primary)]">
                        {c.label}
                      </span>
                      <span className="mt-0.5 block text-[11.5px] leading-snug text-[var(--text-quaternary)]">
                        {c.description}
                      </span>
                    </span>
                    <ArrowUpRight
                      className="h-3.5 w-3.5 shrink-0 text-[var(--text-quaternary)]"
                      aria-hidden="true"
                    />
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}

        {lens === 'apis' && (
          <section aria-label="Metered APIs">
            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {apis.map((p) => (
                <li key={p.fqn}>
                  <button
                    type="button"
                    onClick={() =>
                      sendToChat(
                        `Use the ${p.title} API (${p.fqn}) to answer this: `,
                      )
                    }
                    className="card-interactive flex w-full flex-col gap-1 p-3 text-left"
                  >
                    <span className="flex items-center gap-2">
                      <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-[var(--text-primary)]">
                        {p.title}
                      </span>
                      <span className="shrink-0 rounded border border-[var(--surface-line)] px-1.5 font-mono text-[9.5px] font-bold uppercase leading-[15px] text-[var(--text-quaternary)]">
                        {p.categoryLabel}
                      </span>
                    </span>
                    <span className="line-clamp-2 text-[11.5px] leading-snug text-[var(--text-tertiary)]">
                      {p.useCase}
                    </span>
                    <span className="mt-1 flex items-center gap-3 font-mono text-[10.5px] text-[var(--text-quaternary)]">
                      <span>{p.endpointCount} endpoints</span>
                      <span>·</span>
                      <span>
                        {p.maxPriceUsd > 0
                          ? `$${p.minPriceUsd}–$${p.maxPriceUsd}`
                          : 'Free tier'}
                      </span>
                      {p.freeTier && (
                        <span className="inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400">
                          <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                          free
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {apis.length === 0 && (
              <p className="py-10 text-center text-[13px] text-[var(--text-quaternary)]">
                No API matches “{query}”.
              </p>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
