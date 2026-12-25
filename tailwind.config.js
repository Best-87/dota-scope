/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        display: ['Cinzel', 'Georgia', 'serif'],
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },
      colors: {
        'dota-bg': '#0a0908',
        'dota-card': '#161310',
        'dota-border': 'rgba(214,173,85,0.28)',
        'dota-accent': '#d6ad55',
        'radiant': '#92A525',
        'dire': '#C23C2A',
        'win': '#22c55e',
        'loss': '#ef4444',
        'gold': '#d6ad55',
      },
    },
  },
  plugins: [],
}
