import { useState } from 'react';
import {
  Activity,
  AtSign,
  BadgeDollarSign,
  Coins,
  Globe,
  Landmark,
  Layers,
  LineChart,
  MessageSquare,
  Newspaper,
  Radio,
  Rocket,
  Sparkles,
  TrendingUp,
  Waves,
  type LucideIcon,
} from 'lucide-react';

/**
 * A channel or source mark.
 *
 * Every channel in the rail needs a mark, and a blank grey disc is
 * never acceptable — it reads as a broken image. So the mark comes
 * from one of three places, in order of preference:
 *
 *   1. the upstream WebP mark, proxied through the gateway
 *   2. a colour-tinted vector icon from the catalogue below
 *   3. the vector icon for the channel key
 *
 * The vector catalogue is keyed by *channel key*, not by upstream
 * filename, so a channel always has an icon even when its upstream
 * mark is missing.
 */
export function ChannelLogo({
  path,
  size = 16,
  className = '',
  channel,
}: {
  /** The upstream mark, e.g. `src/binance.webp`. */
  path?: string;
  /** Rendered box size in pixels. */
  size?: number;
  className?: string;
  /**
   * The channel key, e.g. `cz`.
   *
   * Used to pick the vector fallback when the upstream mark cannot
   * be loaded.
   */
  channel?: string;
}) {
  const [failed, setFailed] = useState(false);

  // The vector fallback for this channel, whether or not the upstream
  // mark loaded.
  const fallback = channelIcon(channel) ?? channelIconFromPath(path) ?? FALLBACK_ICON;

  if (!path || failed) {
    return <ChannelIconMark spec={fallback} size={size} className={className} />;
  }

  return (
    <img
      src={`/api/eqn/logo/${path}`}
      alt=""
      className={`shrink-0 rounded object-contain ${className}`}
      style={{ width: size, height: size }}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}

/**
 * One channel's vector icon and its tint.
 *
 * The tint is what keeps the rail from reading as a wall of grey
 * circles: each channel family gets its own hue, so a glance tells
 * you what kind of signal a row carries.
 */
interface ChannelIconSpec {
  /** The Lucide icon to draw. */
  icon: LucideIcon;
  /** The tint colour, as a CSS colour. */
  tint: string;
}

/**
 * The vector catalogue, keyed by channel key.
 *
 * Every one of the sixteen channels has an entry, so no row in the
 * rail can ever fall back to a blank disc.
 */
const CHANNEL_ICONS: Record<string, ChannelIconSpec> = {
  /* ── Main channel ───────────────────────────────────────── */
  main: { icon: Newspaper, tint: '#406282' },
  tradfi: { icon: Landmark, tint: '#7c3aed' },

  /* ── Monitors · listings ────────────────────────────────── */
  binance: { icon: BadgeDollarSign, tint: '#e08a00' },
  tier2: { icon: Layers, tint: '#0e9aa7' },
  tier3: { icon: Layers, tint: '#0e7490' },
  korea: { icon: Globe, tint: '#db2777' },
  alpha: { icon: Rocket, tint: '#a34a07' },
  hl: { icon: Waves, tint: '#9945ff' },

  /* ── Monitors · market moves ────────────────────────────── */
  pricechange: { icon: LineChart, tint: '#0f766e' },
  major: { icon: TrendingUp, tint: '#cf222e' },
  tfmoves: { icon: TrendingUp, tint: '#b45309' },
  oi: { icon: Activity, tint: '#4338ca' },

  /* ── Monitors · posts & earn ────────────────────────────── */
  cz: { icon: AtSign, tint: '#e08a00' },
  elon: { icon: MessageSquare, tint: '#64748b' },
  sol_founder: { icon: Sparkles, tint: '#9945ff' },
  earn: { icon: Coins, tint: '#059669' },

  /* ── The pinned "everything" row ────────────────────────── */
  all: { icon: Radio, tint: '#406282' },
};

/** The icon used when a channel has no catalogue entry at all. */
const FALLBACK_ICON: ChannelIconSpec = { icon: Sparkles, tint: '#64748b' };

/** The vector icon for a channel key. */
export function channelIcon(channel?: string): ChannelIconSpec | undefined {
  if (!channel) return undefined;
  return CHANNEL_ICONS[channel];
}

/**
 * The vector icon for an upstream mark path.
 *
 * The upstream marks are named after the source they belong to, so
 * the path can be mapped onto the catalogue even when the channel
 * key is not known.
 */
function channelIconFromPath(path?: string): ChannelIconSpec | undefined {
  if (!path) return undefined;

  const name = path.split('/').pop()?.replace(/\.webp$/i, '').toLowerCase() ?? '';

  if (name.includes('binance')) return CHANNEL_ICONS.binance;
  if (name.includes('okx')) return CHANNEL_ICONS.tier2;
  if (name.includes('gate')) return CHANNEL_ICONS.tier3;
  if (name.includes('upbit') || name.includes('bithumb')) return CHANNEL_ICONS.korea;
  if (name.includes('hyperliquid')) return CHANNEL_ICONS.hl;
  if (name.includes('cz')) return CHANNEL_ICONS.cz;
  if (name.includes('elon')) return CHANNEL_ICONS.elon;
  if (name.includes('tradfi')) return CHANNEL_ICONS.tradfi;
  if (name.includes('main')) return CHANNEL_ICONS.main;

  return undefined;
}

/**
 * A vector channel mark.
 *
 * The icon is drawn in a tinted rounded square, the way the
 * reference page draws its channel glyphs — a coloured chip rather
 * than a bare grey disc.
 */
function ChannelIconMark({
  spec,
  size,
  className,
}: {
  spec: ChannelIconSpec;
  size: number;
  className: string;
}) {
  const Icon = spec.icon;
  const tint = spec.tint;
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-[4px] ${className}`}
      style={{
        width: size,
        height: size,
        background: `color-mix(in srgb, ${tint} 14%, transparent)`,
        color: tint,
      }}
      aria-hidden="true"
    >
      <Icon size={Math.round(size * 0.66)} strokeWidth={1.75} />
    </span>
  );
}
