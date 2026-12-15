import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
    './src/hooks/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-sans)', 'Plus Jakarta Sans', 'sans-serif'],
        heading: ['var(--font-sans)', 'Plus Jakarta Sans', 'sans-serif'],
        display: ['var(--font-display)', 'Newsreader', 'Georgia', 'serif'],
        mono: ['var(--font-mono)', 'JetBrains Mono', 'monospace'],
      },
      colors: {
        canvas: 'var(--color-canvas)',
        sidebar: 'var(--color-sidebar)',
        surface: 'var(--color-surface)',
        'surface-subtle': 'var(--color-surface-subtle)',
        panel: 'var(--color-surface-subtle)',
        'border-default': 'var(--color-border)',
        'border-strong': 'var(--color-border-strong)',
        'border-subtle': 'var(--color-border-subtle)',
        'text-main': 'var(--color-text)',
        'text-muted': 'var(--color-text-muted)',
        primary: {
          DEFAULT: 'var(--color-primary)',
          hover: 'var(--color-primary-hover)',
          soft: 'var(--color-primary-soft)',
        },
        coral: '#D9381E',
        mint: '#1F6E43',
        amber: '#B45309',
        ink: '#141413',
        ivory: '#FBF9F5',
        stone: '#F3F0E8',
        slate: '#57534E',
        success: 'var(--color-success)',
        warning: 'var(--color-warning)',
        danger: 'var(--color-danger)',
        info: 'var(--color-info)',
      },
      borderRadius: {
        sm: 'var(--radius-sm)',
        md: 'var(--radius-md)',
        lg: 'var(--radius-lg)',
        card: '16px',
      },
      boxShadow: {
        editorial: '0 2px 8px rgba(23, 22, 20, 0.04)',
        'editorial-hover': '0 6px 16px rgba(23, 22, 20, 0.07)',
      },
    },
  },
  plugins: [],
};

export default config;
