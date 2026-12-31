/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        nexora: {
          navy: '#061A35',
          navyLight: '#0C2A52',
          navySoft: '#133768',
          blue: '#1267D6',
          blueHover: '#0F56B3',
          violet: '#7C3AED',
          violetSoft: '#6D28D9',
          surface: '#F4F7FB',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 3px rgba(6, 26, 53, 0.06), 0 1px 2px rgba(6, 26, 53, 0.04)',
        elevated: '0 18px 45px rgba(6, 26, 53, 0.25)',
      },
    },
  },
  plugins: [],
};
