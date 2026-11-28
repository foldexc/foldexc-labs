/**
 * Deterministic gradient avatars — replaces emoji as structural visuals.
 *
 * Each address/username maps to a stable hue pair so the same creator always
 * gets the same avatar across sessions and devices.
 */

import { shortAddr } from '../services/config';

export interface AvatarProps {
  /** Any stable string: username, address, or slug */
  seed: string;
  label: string;
  size?: number;
  className?: string;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/** Curated hue pairs that stay legible on both dark and light surfaces. */
const PAIRS: Array<[string, string]> = [
  ['#14b37a', '#0a9063'],
  ['#9945ff', '#5b21b6'],
  ['#e09b1f', '#b45309'],
  ['#41c98d', '#047857'],
  ['#4aa8ff', '#1d4ed8'],
  ['#e05fa8', '#9d174d'],
  ['#2fd2c5', '#0f766e'],
  ['#f2715f', '#b91c1c'],
];

export function Avatar({ seed, label, size = 64, className = '' }: AvatarProps) {
  const [from, to] = PAIRS[hash(seed) % PAIRS.length];
  const initials = label
    .replace(/^@/, '')
    .split(/[\s_.-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <span
      role="img"
      aria-label={`Avatar for ${label}`}
      className={`inline-flex select-none items-center justify-center rounded-2xl font-bold text-white ${className}`}
      style={{
        width: size,
        height: size,
        fontSize: size * 0.36,
        backgroundImage: `linear-gradient(135deg, ${from} 0%, ${to} 100%)`,
        boxShadow: `0 8px 24px -10px ${from}80`,
      }}
    >
      {initials || shortAddr(seed, 1).toUpperCase()}
    </span>
  );
}

/**
 * Icon glyph for a GamePay item tier — vector-only, no emoji glyphs.
 */
export function ItemGlyph({ tier, size = 40 }: { tier: string; size?: number }) {
  const map: Record<string, { bg: string; fg: string; path: string }> = {
    common: {
      bg: 'rgba(148,163,184,.14)',
      fg: '#cbd5e1',
      path: 'M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6',
    },
    rare: {
      bg: 'rgba(74,168,255,.14)',
      fg: '#7cc0ff',
      path: 'M12 2 4 7v10l8 5 8-5V7zM4 7l8 5 8-5M12 12v10',
    },
    epic: {
      bg: 'rgba(153,69,255,.16)',
      fg: '#c9a6ff',
      path: 'M13 2 4 14h7l-1 8 9-12h-7z',
    },
    legendary: {
      bg: 'rgba(245,181,68,.16)',
      fg: '#f7c96b',
      path: 'm12 2 2.9 6.3 6.9.8-5.1 4.7 1.4 6.8L12 17.3 5.9 20.6l1.4-6.8L2.2 9.1l6.9-.8z',
    },
  };
  const cfg = map[tier] ?? map.common;
  return (
    <span
      aria-hidden="true"
      className="inline-flex items-center justify-center rounded-xl"
      style={{ width: size, height: size, background: cfg.bg }}
    >
      <svg
        width={size * 0.55}
        height={size * 0.55}
        viewBox="0 0 24 24"
        fill="none"
        stroke={cfg.fg}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={cfg.path} />
      </svg>
    </span>
  );
}
