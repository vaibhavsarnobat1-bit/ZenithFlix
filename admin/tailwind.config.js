/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        background: '#07070b',
        surface: '#0d0d14',
        surfaceHigh: '#14141d',
        surfaceLift: '#1b1b26',
        primary: '#ff2e55',
        secondary: '#7c5cff',
        textMain: '#f4f5f7',
        textSub: '#b6bac9',
        textMuted: '#8b8fa3',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
