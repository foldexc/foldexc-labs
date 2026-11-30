/**
 * FOLDEXC design system — a financial terminal, not a consumer app.
 *
 * The system is deliberately blunt:
 *
 *   - **Two typefaces.** Geist for the UI and the body copy, Geist
 *     Mono for every number. A price, a percentage and a timestamp
 *     all set in the mono face with tabular figures, so columns of
 *     data line up down the page.
 *   - **Sharp geometry.** 4–10px radii, never a soft pill. A pill
 *     reads as a consumer chat app; a crisp radius reads as an
 *     instrument.
 *   - **High contrast.** Near-black slate (#0F172A) for a primary
 *     action in light mode, near-white (#F8FAFC) in dark. Body copy
 *     on #374151 / #D1D5DB, never a muted grey that fails contrast.
 *   - **Hairline structure.** 1px borders carry the layout; shadows
 *     only lift a surface off the canvas.
 *   - **Meaningful accents.** Emerald for gains and live state,
 *     crimson for losses, and nothing else competing for attention.
 */

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        /* Neutral ramp — eqn's cool greys. */
        gray: {
          0: '#ffffff',
          25: '#fafbfd',
          50: '#f4f6fa',
          75: '#f8f9fb',
          100: '#eef1f6',
          150: '#e4e8ef',
          200: '#d3dae4',
          250: '#c6cede',
          300: '#b8c1cf',
          350: '#a2abbb',
          400: '#8b95a7',
          450: '#78839a',
          500: '#667085',
          550: '#59637a',
          600: '#4d5668',
          650: '#414a5b',
          700: '#353c4b',
          750: '#2c3340',
          800: '#222833',
          850: '#18202d',
          900: '#121722',
          950: '#0b0e14',
          975: '#080b10',
          1000: '#000000',
        },
        /* Dark-mode "ink" surfaces. */
        ink: {
          950: '#0b0e14',
          900: '#121722',
          850: '#18202d',
          800: '#232c3b',
          700: '#313c4e',
          600: '#3f4c61',
          500: '#59647a',
          400: '#7c879b',
          300: '#a3adc0',
        },
        /* Semantic surfaces — use these instead of ink-* in components.
           NB: named `surface-*` rather than `card`, because a `card` color
           would collide with the `card` box-shadow utility and hijack its
           shadow colour. */
        surface: {
          canvas: 'var(--surface-canvas)',
          card: 'var(--surface-card)',
          raised: 'var(--surface-raised)',
          sunken: 'var(--surface-sunken)',
          line: 'var(--surface-line)',
        },
        /* Emerald — Solana green. Live state, settled payments, gains. */
        brand: {
          50: '#ecfdf5',
          100: '#d1fae5',
          200: '#a7f3d0',
          300: '#6ee7b7',
          400: '#34d399',
          500: '#10b981',
          600: '#059669',
          700: '#047857',
          800: '#065f46',
          900: '#064e3b',
        },
        /* Blue — eqn's steel blue #406282, the primary action colour. */
        tech: {
          50: '#eff6ff',
          100: '#dbeafe',
          200: '#bfdbfe',
          300: '#93c5fd',
          400: '#60a5fa',
          500: '#3b82f6',
          600: '#406282',
          700: '#35506b',
          800: '#2a4055',
          900: '#1e2f3f',
        },
        solana: {
          DEFAULT: '#9945ff',
          300: '#d9b3ff',
          400: '#ac4bff',
          500: '#9945ff',
          600: '#8200da',
          700: '#6e11b0',
        },
        violet: {
          300: '#c4b5fd',
          400: '#a78bfa',
          500: '#8b5cf6',
          600: '#7c3aed',
          700: '#6d28d9',
        },
        accent: {
          400: '#f5b544',
          500: '#e09b1f',
        },
        gold: {
          200: '#fde9b0',
          300: '#fbd87a',
          400: '#f5b544',
          500: '#e09b1f',
          600: '#b87a12',
          700: '#8d5d0d',
        },
        sky: {
          100: '#e0f2fe',
          300: '#7dd3fc',
          400: '#38bdf8',
          500: '#0ea5e9',
          600: '#0284c7',
          700: '#0369a1',
        },
        rose: {
          300: '#fda4af',
          400: '#fb7185',
          500: '#f43f5e',
          600: '#e11d48',
          700: '#be123c',
        },
        teal: {
          300: '#5eead4',
          400: '#2dd4bf',
          500: '#14b8a6',
          600: '#0d9488',
          700: '#0f766e',
        },
      },
      fontFamily: {
        /* Two faces, one job each.
           Geist carries the UI and the body copy. Geist Mono carries
           every number — prices, percentages, timestamps, tickers —
           because a terminal that mixes a proportional digit into a
           column of figures is a terminal nobody can read. */
        sans: ['Geist', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'system-ui', 'sans-serif'],
        display: ['Geist', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'system-ui', 'sans-serif'],
        mono: [
          'Geist Mono',
          'ui-monospace',
          'SFMono-Regular',
          'Menlo',
          'Consolas',
          'monospace',
        ],
        text: ['Geist', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'system-ui', 'sans-serif'],
        serif: ['Geist', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'system-ui', 'sans-serif'],
      },
      fontSize: {
        '2xs': ['0.6875rem', { lineHeight: '1rem' }],
      },
      letterSpacing: {
        tightest: '-0.04em',
        tighter: '-0.03em',
        tight3: '-0.015em',
        tight2: '-0.01em',
        wide2: '0.12em',
        widest: '0.16em',
      },
      borderRadius: {
        /* Sharp financial-terminal geometry: 4–10px, never a soft
           oversized pill. A pill reads as a consumer app; a crisp
           radius reads as an instrument. */
        DEFAULT: '6px',
        lg: '8px',
        md: '6px',
        sm: '4px',
        xs: '4px',
        xl: '10px',
        '2xl': '10px',
        chip: '6px',
      },
      boxShadow: {
        /* eqn's soft shadow stack. */
        card: '0 1px 2px rgba(16, 24, 40, 0.05)',
        raised: '0 1px 2px rgba(16, 24, 40, 0.05), 0 6px 16px -4px rgba(16, 24, 40, 0.08)',
        pop: '0 2px 6px rgba(16, 24, 40, 0.06), 0 16px 40px -8px rgba(16, 24, 40, 0.18)',
        ring: '0 0 0 1px rgba(16, 24, 40, 0.06)',
        'inner-top': 'inset 0 1px 0 0 rgba(255, 255, 255, 0.04)',
        /* The floating AI command bar. */
        composer:
          '0 1px 2px rgba(16, 24, 40, 0.05), 0 6px 16px -4px rgba(16, 24, 40, 0.08)',
      },
      backgroundImage: {
        'grid-faint':
          'linear-gradient(to right, rgb(0 0 0 / 0.045) 1px, transparent 1px), linear-gradient(to bottom, rgb(0 0 0 / 0.045) 1px, transparent 1px)',
      },
      keyframes: {
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(6px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
        'pulse-ring': {
          '0%': { transform: 'scale(.9)', opacity: '.7' },
          '70%': { transform: 'scale(1.25)', opacity: '0' },
          '100%': { transform: 'scale(1.25)', opacity: '0' },
        },
        'fade-in': {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        'slide-up': {
          '0%': { opacity: '0', transform: 'translateY(12px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'slide-in-right': {
          '0%': { transform: 'translateX(16px)', opacity: '0' },
          '100%': { transform: 'translateX(0)', opacity: '1' },
        },
        'caret-blink': {
          '0%, 45%': { opacity: '1' },
          '55%, 100%': { opacity: '0' },
        },
        /* Streaming text cursor. */
        'stream-fade': {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
      },
      animation: {
        'fade-up': 'fade-up .35s cubic-bezier(.22,1,.36,1) both',
        shimmer: 'shimmer 2.4s linear infinite',
        'pulse-ring': 'pulse-ring 2s cubic-bezier(.3,0,.7,1) infinite',
        'fade-in': 'fade-in .2s ease-out both',
        'slide-up': 'slide-up .28s cubic-bezier(.22,1,.36,1) both',
        'slide-in-right': 'slide-in-right .22s cubic-bezier(.22,1,.36,1) both',
        'caret-blink': 'caret-blink 1s steps(1) infinite',
        'stream-fade': 'stream-fade .3s ease-out both',
      },
    },
  },
  plugins: [],
};
