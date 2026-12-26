/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        surface: {
          page: 'var(--bg-page)',
          nav: 'var(--bg-nav)',
          card: 'var(--bg-card)',
          secondary: 'var(--bg-secondary)',
          inset: 'var(--bg-inset)',
          elevated: 'var(--bg-elevated)',
          border: 'var(--border-default)',
          borderSubtle: 'var(--border-subtle)',
          borderStrong: 'var(--border-strong)',
        },
        content: {
          primary: 'var(--text-primary)',
          secondary: 'var(--text-secondary)',
          muted: 'var(--text-muted)',
          disabled: 'var(--text-disabled)',
        },
        accent: {
          DEFAULT: 'var(--accent-primary)',
          hover: 'var(--accent-hover)',
          indigo: 'var(--accent-indigo)',
          subtle: 'var(--accent-subtle)',
          border: 'var(--accent-border)',
        },
        semantic: {
          positive: 'var(--success)',
          info: 'var(--info)',
          warning: 'var(--warning)',
          neutral: 'var(--info)',
          negative: 'var(--danger)',
          teal: 'var(--teal)',
          violet: 'var(--violet)',
          muted: 'var(--text-muted)',
        },
        brand: {
          50: '#EEF4FF',
          100: '#DAE6FF',
          400: '#7CA3F7',
          500: '#5B8DEF',
          600: '#4C7EE6',
          700: '#3B6AD1',
        },
      },
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'Helvetica Neue', 'Arial', 'sans-serif'],
        mono: ['JetBrains Mono', 'SFMono-Regular', 'Consolas', 'Liberation Mono', 'Menlo', 'monospace'],
      },
      boxShadow: {
        card: 'var(--shadow-card)',
        elevated: 'var(--shadow-elevated)',
        modal: 'var(--shadow-modal)',
        glowBlue: '0 0 0 1px rgba(91, 141, 239, 0.25), 0 8px 28px -8px rgba(91, 141, 239, 0.25)',
      },
      borderRadius: {
        card: '12px',
        control: '8px',
        badge: '5px',
      },
    },
  },
  plugins: [],
};
