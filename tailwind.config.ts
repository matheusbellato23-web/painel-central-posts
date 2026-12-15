import type { Config } from 'tailwindcss'

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: '#0038a8',
          dark: '#00287a',
          light: '#eff6ff',
          foreground: '#ffffff',
        },
        accent: {
          DEFAULT: '#c8102e',
          dark: '#9b0b23',
          light: '#fef2f2',
        },
        'blue-royal': {
          DEFAULT: '#0038a8',
          dark: '#00287a',
          light: '#eff6ff',
        },
        ink: '#0f172a',
        paper: '#f6f7f9',
        'editorial-black': '#0f172a',
        border: '#e2e6ec',
        foreground: '#0f172a',
        'muted-foreground': '#64748b',
      },
      fontFamily: {
        sans: ['var(--font-archivo)', 'system-ui', 'sans-serif'],
        display: ['var(--font-archivo)', 'system-ui', 'sans-serif'],
        serif: ['var(--font-source-serif)', 'Georgia', 'serif'],
        archivo: ['var(--font-archivo)', 'system-ui', 'sans-serif'],
        'source-serif': ['var(--font-source-serif)', 'Georgia', 'serif'],
      },
    },
  },
  plugins: [],
}

export default config
