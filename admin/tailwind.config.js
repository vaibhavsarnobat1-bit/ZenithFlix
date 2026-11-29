/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        background: '#000000',
        surface: '#0a0a0a',
        surfaceHigh: '#121212',
        surfaceLift: '#1c1c1c',
        primary: '#ffffff',
        secondary: '#a1a1aa',
        textMain: '#ffffff',
        textSub: '#a1a1aa',
        textMuted: '#71717a',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
