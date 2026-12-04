import { useState } from 'react';
import { ChannelLogo } from './ChannelLogo';
import { EQN_CHANNEL_ALL, EQN_CHANNEL_RAIL } from '../data/eqnChannels';

const TOKENS_XYZ_CANDIDATES = [
  'https://tokens.xyz/apple-touch-icon.png',
  'https://tokens.xyz/favicon.ico',
  'https://www.google.com/s2/favicons?domain=tokens.xyz&sz=64',
];

function TokensXyzLogo({ size = 16 }: { size?: number }) {
  const [idx, setIdx] = useState(0);
  const src = TOKENS_XYZ_CANDIDATES[idx];
  if (!src) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className="shrink-0 rounded-[4px]"
      >
        <rect x="1" y="1" width="22" height="22" rx="5" fill="#161513" />
        <path d="M6.5 8h11M12 8v9" stroke="#4ADE80" strokeWidth="2.4" strokeLinecap="round" />
        <circle cx="17" cy="16" r="2" fill="#F3EFE6" />
      </svg>
    );
  }
  return (
    <img
      src={src}
      alt="Tokens.xyz"
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className="shrink-0 rounded-[4px] object-contain"
      onError={() => setIdx((i) => i + 1)}
    />
  );
}

/**
 * The channels rail.
 *
 * A 1:1 clone of the reference newswire's own left rail, measured off
 * the live page:
 *
 *   - a 220px column, sticky to the top of the viewport
 *   - the header reads `Channels` on the left and `Today` on the
 *     right
 *   - the channels are grouped into four bands, each with a small
 *     uppercase heading
 *   - every channel is a 34px row with a 16px round logo, a 14px
 *     label and a right-aligned count
 *   - the active channel is a filled steel-blue pill with white text
 *   - `All news` is pinned at the foot, below a hairline divider,
 *     because it is a view of everything rather than one more
 *     channel beside the others
 *
 * The counts come from `/api/news/channels`, which asks upstream once
 * per channel and caches the answer for a minute. A channel that
 * published nothing today shows the day it last published instead.
 */
export function ChannelRail({
  active,
  counts,
  lastActive,
  total,
  onSelect,
}: {
  /** The active channel key — `''` means the unfiltered feed. */
  active: string;
  /** Per-channel item counts published today, keyed by channel. */
  counts: Record<string, number>;
  /** The most recent story per channel, as epoch milliseconds. */
  lastActive?: Record<string, number>;
  /** The sum of every channel's count. */
  total?: number;
  /** Called with the new channel key. */
  onSelect: (key: string) => void;
}) {
  /**
   * The count shown next to a channel.
   *
   * The unfiltered feed's count is the sum of every channel's count,
   * which is what the reference page shows on its "all" row.
   */
  const all = total ?? Object.values(counts).reduce((sum, n) => sum + n, 0);

  return (
    <nav className="news-rail-col hidden lg:block" aria-label="News channels">
      <div className="news-rail-sticky">
        <header className="flex items-baseline gap-2">
          <h2 className="text-[15px] font-semibold leading-[1.3] tracking-[-0.01em] text-[var(--text-primary)]">
            Channels
          </h2>
          <span className="ml-auto text-[12px] text-[var(--text-quaternary)]">Today</span>
        </header>

        <div className="mt-3 flex flex-col gap-3.5">
          {EQN_CHANNEL_RAIL.map((group, groupIndex) => (
            <section key={group.title} className="news-channel-group" data-group={groupIndex}>
              <h3 className="px-1 text-[11px] font-semibold uppercase tracking-[0.07em] text-[var(--text-quaternary)]">
                {group.title}
              </h3>

              <ul className="mt-1.5 flex flex-col gap-[3px]">
                {group.entries.map((entry) => {
                  const isActive = entry.key === active;
                  const count = counts[entry.key] ?? 0;
                  const badge = count > 0 ? String(count) : lastBadge(lastActive?.[entry.key]);
                  return (
                    <li key={entry.key || 'all'}>
                      <button
                        type="button"
                        onClick={() => onSelect(entry.key)}
                        aria-pressed={isActive}
                        className="news-channel-btn"
                        data-active={isActive}
                        data-accent={groupIndex === 0 ? 'true' : 'false'}
                        title={entry.label}
                      >
                        <ChannelLogo
                          path={entry.logo}
                          channel={entry.key}
                          size={16}
                          className="rounded-[4px]"
                        />

                        <span className="min-w-0 flex-1 truncate text-left">{entry.label}</span>

                        {badge && (
                          <span className="news-channel-badge shrink-0 tabular-nums">{badge}</span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>

        {/* ── Tokens.xyz Registry Feed + "all news" row ────────── */}
        <div className="news-rail-divider" role="presentation" />

        <button
          type="button"
          onClick={() => onSelect('tokens_xyz')}
          aria-pressed={active === 'tokens_xyz'}
          className="news-channel-btn mb-1"
          data-active={active === 'tokens_xyz'}
          data-accent="true"
          title="@tokens Registry (Tokens.xyz)"
        >
          <TokensXyzLogo size={16} />
          <span className="min-w-0 flex-1 truncate text-left">@tokens Registry</span>
        </button>

        <button
          type="button"
          onClick={() => onSelect(EQN_CHANNEL_ALL.key)}
          aria-pressed={active === EQN_CHANNEL_ALL.key}
          className="news-channel-btn"
          data-active={active === EQN_CHANNEL_ALL.key}
          data-pinned="true"
          title={EQN_CHANNEL_ALL.label}
        >
          <ChannelLogo channel="all" size={16} className="rounded-[4px]" />

          <span className="min-w-0 flex-1 truncate text-left">{EQN_CHANNEL_ALL.label}</span>

          {all > 0 && <span className="news-channel-badge shrink-0 tabular-nums">{all}</span>}
        </button>
      </div>
    </nav>
  );
}

/**
 * The badge for a channel that published nothing today.
 *
 * The reference page shows the day a channel last spoke, so a quiet
 * channel still tells the reader when it was last active rather than
 * showing a bare `0`.
 */
function lastBadge(at?: number): string {
  if (!at) return '';
  const day = new Date(at);
  const today = new Date();
  day.setHours(0, 0, 0, 0);
  today.setHours(0, 0, 0, 0);
  const days = Math.round((today.getTime() - day.getTime()) / 86_400_000);

  if (days <= 0) return '';
  return day.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
