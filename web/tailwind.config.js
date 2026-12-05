/** @type {import('tailwindcss').Config} */
// Determination — chip-lab dark theme.
// Same design language as Mandate (fonts, cards, pills, kickers, dot grid),
// different color scheme: deep blue-black wafer, cyan/lime accent, neon edges.
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: '#0a0f14',
        surface: '#0f1720',
        raised: '#131d28',
        edge: '#223140',
        ink: '#e8f1f8',
        muted: '#8ba3b7',
        accent: '#22d3ee',
        'accent-bright': '#67e8f9',
        blue: { DEFAULT: '#3b82f6', 500: '#3b82f6' },
        lime: { DEFAULT: '#a3e635', 400: '#bef264' },
        amber: { DEFAULT: '#fbbf24', 400: '#fcd34d' },
        danger: '#f87171',
        ok: '#34d399',
        white: '#ffffff',
        // inverted for legacy light-on-dark utility classes
        slate: { 100: '#e8f1f8', 200: '#c3d3e0', 300: '#8ba3b7', 400: '#647d92', 500: '#46596b', 600: '#2c3d4d', 700: '#1a2733', 800: '#131d28', 900: '#0a0f14' },
        indigo: { 200: '#0e7490', 300: '#06b6d4', 400: '#22d3ee', 500: '#22d3ee', 600: '#3b82f6' },
        violet: { 300: '#06b6d4', 500: '#22d3ee' },
        purple: { 500: '#38bdf8' },
        fuchsia: { 300: '#0e7490', 500: '#22d3ee' },
      },
      fontFamily: {
        sans: ['"DM Sans"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['"Bricolage Grotesque"', '"DM Sans"', 'ui-sans-serif', 'sans-serif'],
        mono: ['"DM Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      borderRadius: { xl2: '14px' },
      boxShadow: {
        glow: '0 10px 28px -12px rgba(34, 211, 238, 0.45)',
        'glow-lime': '0 10px 26px -14px rgba(163, 230, 53, 0.4)',
        'glow-danger': '0 10px 26px -14px rgba(248, 113, 113, 0.4)',
        card: '0 1px 0 0 rgba(232,241,248,0.02), 0 12px 30px -18px rgba(0,0,0,0.7)',
        raised: '0 1px 0 0 rgba(232,241,248,0.02), 0 6px 16px -10px rgba(0,0,0,0.6)',
      },
      backgroundImage: {
        'grid-dots': 'radial-gradient(rgba(232,241,248,0.055) 1px, transparent 1px)',
        'btn-primary': 'linear-gradient(135deg, #22d3ee 0%, #3b82f6 100%)',
        'text-aurora': 'linear-gradient(100deg, #22d3ee 0%, #a3e635 100%)',
        'wafer-sheen':
          'radial-gradient(1200px 500px at 20% -10%, rgba(34,211,238,0.08), transparent 60%), radial-gradient(900px 420px at 85% 0%, rgba(163,230,53,0.05), transparent 55%)',
      },
      keyframes: {
        fadeUp: { '0%': { opacity: '0', transform: 'translateY(8px)' }, '100%': { opacity: '1', transform: 'translateY(0)' } },
        // kebab-case on purpose: the key IS the class suffix, so `pulseSoft`
        // would only ever be reachable as `animate-pulseSoft`, and every call
        // site writes `animate-pulse-soft` — the live dot never pulsed.
        'pulse-soft': { '0%, 100%': { opacity: '1' }, '50%': { opacity: '0.55' } },
      },
      animation: {
        fadeUp: 'fadeUp 0.35s ease-out both',
        'pulse-soft': 'pulse-soft 2s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
