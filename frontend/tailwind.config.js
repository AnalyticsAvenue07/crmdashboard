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
          page: '#0B0E14',
          card: '#12151D',
          inset: '#1A1E29',
          elevated: '#202533',
          border: '#242938',
          borderSubtle: '#1C212E',
        },
        content: {
          primary: '#E8EAED',
          secondary: '#8A8F9C',
          disabled: '#565B68',
        },
        accent: {
          DEFAULT: '#5B8DEF',
          hover: '#4C7FE5',
          subtle: 'rgba(91, 141, 239, 0.08)',
          border: 'rgba(91, 141, 239, 0.30)',
        },
        semantic: {
          positive: '#3DD68C',
          neutral: '#5B8DEF',
          negative: '#F0655B',
          muted: '#8A8F9C',
        },
        brand: {
          50: '#f0f9ff',
          100: '#e0f2fe',
          500: '#5B8DEF',
          600: '#4C7FE5',
          700: '#3A6ED4',
        },
      },
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
        mono: ['JetBrains Mono', 'IBM Plex Mono', 'monospace'],
      },
    },
  },
  plugins: [],
}
