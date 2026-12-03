import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Check, Copy, Sparkles, Zap } from 'lucide-react';
import type { MarketCoin, NewsStory } from '../services/eqnNews';
import { fetchNews } from '../services/eqnNews';
import { eqnChannel, eqnSourceLogo } from '../data/eqnChannels';
import { ChannelLogo } from './ChannelLogo';
import { CoinLogo } from './CoinLogo';
import { Sparkline } from './Sparkline';

/**
 * Full 3-Column Single-Article Reader View (`/news?story={id}`).
 *
 * Renders:
 *  - Breadcrumb bar (`24/7 Newswire / {Channel} / #{id}` + `← Back to Newswire`)
 *  - Left metadata rail (Date, UTC offset badge, local & UTC clocks, Channel, Source, No.)
 *  - Center article body (pills, headline, Orig/EN lines, Monitor data 3-col grid,
 *    Ask FOLDEXC AI / Trade / Copy Link actions, and Assets mentioned cards)
 *  - Right rail (`Latest in channel` with `All →` link)
 */

function parseMonitorTelemetry(title: string): Array<{ label: string; value: string; tone?: 'up' | 'down' }> {
  const cards: Array<{ label: string; value: string; tone?: 'up' | 'down' }> = [];

  const pairMatch = title.match(/\b([A-Z0-9]{2,12}(?:USDT|USDC|USD))\b/);
  if (pairMatch) {
    cards.push({ label: 'Pair', value: pairMatch[1] });
  }

  const winMatch = title.match(/\b(\d+\s*(?:s|sec|seconds?|m|min|minutes?|h|hr|hours?|d))\b/i);
  if (winMatch) {
    cards.push({ label: 'Window', value: winMatch[1].replace(/\s+/g, '') });
  }

  const chgMatch = title.match(/([+-▲▼]?\d+(?:\.\d+)?%)/);
  if (chgMatch) {
    const val = chgMatch[1];
    const isNeg = val.startsWith('-') || val.startsWith('▼');
    cards.push({
      label: /\boi\b/i.test(title) ? 'OI / Price Change' : 'Change',
      value: val,
      tone: isNeg ? 'down' : 'up',
    });
  }

  return cards;
}

function extractSymbols(story: NewsStory): string[] {
  const out = new Set<string>(story.coins.map((c) => c.toUpperCase()));
  for (const t of story.relatedTokens ?? []) {
    if (t.symbol) out.add(t.symbol.toUpperCase());
  }
  const m = story.title.match(/\b([A-Z0-9]{2,10})(?:USDT|USDC)\b/);
  if (m) out.add(m[1]);
  return [...out];
}

function formatPrice(p: number): string {
  if (!Number.isFinite(p) || p <= 0) return '—';
  if (p >= 1000) return `$${p.toLocaleString('en-US', { maximumFractionDigits: 1 })}`;
  if (p >= 1) return `$${p.toFixed(2)}`;
  return `$${p.toFixed(4)}`;
}

export function NewsStoryView({
  story,
  coinBySymbol,
  onBack,
  onSelectStory,
  onSelectChannel,
  onOpenToken,
  onFilterSymbol,
  onAsk,
  onTrade,
}: {
  story: NewsStory;
  coinBySymbol: Map<string, MarketCoin>;
  onBack: () => void;
  onSelectStory: (story: NewsStory) => void;
  onSelectChannel: (channel: string) => void;
  onOpenToken: (symbol: string) => void;
  onFilterSymbol: (symbol: string) => void;
  onAsk: (prompt: string) => void;
  onTrade: (symbol: string) => void;
}) {
  const [copied, setCopied] = useState(false);
  const [channelStories, setChannelStories] = useState<NewsStory[]>([]);

  useEffect(() => {
    let cancelled = false;
    const ch = story.channel || 'main';
    void fetchNews({ limit: 10, channels: [ch] })
      .then((res) => {
        if (!cancelled) setChannelStories(res.items ?? []);
      })
      .catch(() => {
        if (!cancelled) setChannelStories([]);
      });
    return () => {
      cancelled = true;
    };
  }, [story.channel]);

  const channelMeta = eqnChannel(story.channel);
  const channelName = channelMeta?.label ?? story.channelLabel ?? 'FOLDEXC Wire';
  const logo = story.sourceIcon ?? eqnSourceLogo(story.source) ?? channelMeta?.logo;

  const dt = new Date(story.time);
  const offsetMin = -dt.getTimezoneOffset();
  const offsetHrs = Math.round(offsetMin / 60);
  const tzLabel = `UTC${offsetHrs >= 0 ? `+${offsetHrs}` : offsetHrs}`;
  const dateStr = dt.toLocaleDateString('en-CA'); // YYYY-MM-DD
  const weekdayStr = dt.toLocaleDateString('en-US', { weekday: 'short' });
  const localClock = dt.toLocaleTimeString('en-US', { hour12: false });
  const utcStr = `UTC ${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate(),
  ).padStart(2, '0')} ${String(dt.getUTCHours()).padStart(2, '0')}:${String(
    dt.getUTCMinutes(),
  ).padStart(2, '0')}:${String(dt.getUTCSeconds()).padStart(2, '0')}`;

  const telemetry = useMemo(() => parseMonitorTelemetry(story.title), [story.title]);
  const symbols = useMemo(() => extractSymbols(story), [story]);
  const primarySym = symbols[0];

  const handleCopy = () => {
    const url = `${window.location.origin}/news?story=${encodeURIComponent(story.id)}`;
    void navigator.clipboard?.writeText(url);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="mx-auto w-full max-w-[1440px] px-6 py-5">
      {/* ── Breadcrumb Bar ─────────────────────────────────────── */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b-[1.5px] border-[var(--ink-border)] pb-3">
        <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-[var(--text-tertiary)]">
          <button
            type="button"
            onClick={onBack}
            className="font-semibold text-[var(--text-primary)] hover:underline"
          >
            24/7 Newswire
          </button>
          <span>/</span>
          <button
            type="button"
            onClick={() => onSelectChannel(story.channel)}
            className="hover:text-[var(--text-primary)] hover:underline"
          >
            {channelName}
          </button>
          <span>/</span>
          <span className="font-bold text-[var(--text-primary)]">#{story.id}</span>
        </div>

        <button type="button" onClick={onBack} className="btn-ghost !py-1.5 text-xs">
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Newswire
        </button>
      </div>

      {/* ── 3-Column Article Grid ──────────────────────────────── */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[200px_minmax(0,1fr)_300px]">
        {/* Left Metadata Rail */}
        <aside className="card h-fit p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-xs font-bold text-[var(--text-primary)]">
              {dateStr} {weekdayStr}
            </span>
            <span className="rounded-[3px] border border-[var(--ink-border)] bg-[var(--surface-sunken)] px-1.5 py-[1px] font-mono text-[10px] font-semibold text-[var(--text-secondary)]">
              {tzLabel}
            </span>
          </div>

          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-[var(--text-primary)]">
            {localClock}
          </div>
          <div className="mt-0.5 font-mono text-[11px] tabular-nums text-[var(--text-tertiary)]">
            {utcStr}
          </div>

          <dl className="mt-4 space-y-2.5 border-t border-[var(--surface-line)] pt-3 text-xs">
            <div>
              <dt className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-tertiary)]">
                Channel
              </dt>
              <dd className="mt-0.5 font-semibold text-[var(--text-primary)]">{channelName}</dd>
            </div>
            <div>
              <dt className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-tertiary)]">
                Source
              </dt>
              <dd className="mt-0.5 font-semibold text-[var(--text-primary)]">
                {story.source || 'FOLDEXC Wire'}
              </dd>
            </div>
            <div>
              <dt className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-tertiary)]">
                No.
              </dt>
              <dd className="mt-0.5 font-mono font-semibold text-[var(--text-primary)]">
                #{story.id}
              </dd>
            </div>
          </dl>
        </aside>

        {/* Center Article Body */}
        <article className="card p-5">
          <div className="flex flex-wrap items-center gap-2">
            <ChannelLogo path={logo} channel={story.channel} size={20} className="rounded-[4px]" />
            <span className="rounded-[3px] border border-[var(--ink-border)] bg-[var(--surface-sunken)] px-2 py-0.5 font-mono text-[11px] font-bold text-[var(--text-primary)]">
              {channelName}
            </span>
            {story.source && (
              <span className="rounded-[3px] border border-[var(--surface-line)] bg-[var(--surface-card)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--text-secondary)]">
                {story.source}
              </span>
            )}
          </div>

          <h1 className="mt-3 font-display text-[22px] font-bold leading-snug tracking-[-0.015em] text-[var(--text-primary)]">
            {story.title}
          </h1>

          {story.summary && (
            <p className="mt-3 text-[14px] leading-relaxed text-[var(--text-secondary)]">
              {story.summary}
            </p>
          )}

          {story.paragraphs.length > 0 && (
            <div className="mt-3 space-y-2 text-[14px] leading-relaxed text-[var(--text-secondary)]">
              {story.paragraphs.map((p, i) => (
                <p key={i}>{p}</p>
              ))}
            </div>
          )}

          {story.titleZh && story.titleZh !== story.title && (
            <div className="mt-3 space-y-1 rounded-[4px] border border-[var(--surface-line)] bg-[var(--surface-sunken)] p-3 text-xs">
              <div>
                <span className="mr-2 font-mono font-bold text-[var(--text-tertiary)]">Orig.</span>
                <span className="text-[var(--text-secondary)]">{story.titleZh}</span>
              </div>
              <div>
                <span className="mr-2 font-mono font-bold text-[var(--text-tertiary)]">EN</span>
                <span className="text-[var(--text-primary)]">{story.title}</span>
              </div>
            </div>
          )}

          {/* Monitor Data Grid */}
          {telemetry.length > 0 && (
            <div className="mt-4">
              <div className="mb-2 font-mono text-[10.5px] font-bold uppercase tracking-wider text-[var(--text-tertiary)]">
                Monitor data
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {telemetry.map((t) => (
                  <div
                    key={t.label}
                    className="rounded-[4px] border-[1.5px] border-[var(--ink-border)] bg-[var(--surface-sunken)] px-3 py-2"
                  >
                    <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-tertiary)]">
                      {t.label}
                    </div>
                    <div
                      className="mt-1 font-mono text-sm font-bold tabular-nums"
                      style={{
                        color:
                          t.tone === 'up'
                            ? 'var(--up)'
                            : t.tone === 'down'
                              ? 'var(--down)'
                              : 'var(--text-primary)',
                      }}
                    >
                      {t.value}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Action Bar */}
          <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-[var(--surface-line)] pt-4">
            <button
              type="button"
              onClick={() =>
                onAsk(
                  `Analyze the market impact of this alert: "${story.title}".${
                    symbols.length ? ` Affected assets: ${symbols.join(', ')}.` : ''
                  }`,
                )
              }
              className="btn-primary !py-2 text-xs"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Ask FOLDEXC AI
            </button>

            {primarySym && (
              <button
                type="button"
                onClick={() => onTrade(primarySym)}
                className="btn-emerald !py-2 text-xs"
              >
                <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                Trade {primarySym}
              </button>
            )}

            <button type="button" onClick={handleCopy} className="btn-ghost ml-auto !py-2 text-xs">
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[var(--up)]" aria-hidden="true" />
                  Copied!
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  Copy Link
                </>
              )}
            </button>
          </div>

          {/* Assets Mentioned */}
          {symbols.length > 0 && (
            <div className="mt-5 border-t border-[var(--surface-line)] pt-4">
              <div className="mb-2.5 font-mono text-[10.5px] font-bold uppercase tracking-wider text-[var(--text-tertiary)]">
                Assets mentioned
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {symbols.map((sym) => {
                  const coin = coinBySymbol.get(sym);
                  const chg = coin?.change24h ?? 0;
                  const up = chg >= 0;
                  return (
                    <div
                      key={sym}
                      onClick={() => onOpenToken(sym)}
                      className="card-interactive flex cursor-pointer items-center justify-between gap-3 p-3"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <CoinLogo hash={coin?.icon} symbol={sym} size={28} />
                        <div className="min-w-0">
                          <div className="font-mono text-xs font-bold text-[var(--text-primary)]">
                            ${sym}
                          </div>
                          <div className="truncate font-mono text-[10.5px] text-[var(--text-tertiary)]">
                            4H · Binance / HL Perp
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onFilterSymbol(sym);
                            }}
                            className="mt-1 font-mono text-[10.5px] font-semibold text-[var(--accent-blue)] hover:underline"
                          >
                            Filter news [{sym}]
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-col items-end gap-1">
                        {coin?.spark?.length ? (
                          <Sparkline
                            data={coin.spark}
                            width={68}
                            height={22}
                            tone={up ? 'up' : 'down'}
                          />
                        ) : null}
                        <div className="font-mono text-xs font-bold tabular-nums text-[var(--text-primary)]">
                          {formatPrice(coin?.price ?? 0)}
                        </div>
                        <div
                          className="font-mono text-[11px] font-semibold tabular-nums"
                          style={{ color: up ? 'var(--up)' : 'var(--down)' }}
                        >
                          {up ? '▲' : '▼'}
                          {Math.abs(chg).toFixed(2)}%
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </article>

        {/* Right Rail: Latest in channel */}
        <aside className="card h-fit p-4">
          <div className="flex items-center justify-between border-b border-[var(--surface-line)] pb-2.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
              Latest in channel
            </h2>
            <button
              type="button"
              onClick={() => onSelectChannel(story.channel)}
              className="font-mono text-xs font-semibold text-[var(--accent-blue)] hover:underline"
            >
              All →
            </button>
          </div>

          <ul className="divide-y divide-[var(--surface-line)]">
            {channelStories.slice(0, 8).map((item) => {
              const active = item.id === story.id;
              return (
                <li key={item.id} className="py-2.5">
                  <button
                    type="button"
                    onClick={() => onSelectStory(item)}
                    className={`w-full text-left transition ${
                      active ? 'font-bold text-[var(--text-primary)]' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <div className="font-mono text-[10.5px] tabular-nums text-[var(--text-quaternary)]">
                      {new Date(item.time).toLocaleTimeString('en-US', { hour12: false })}
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-xs leading-snug">{item.title}</p>
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>
      </div>
    </div>
  );
}
