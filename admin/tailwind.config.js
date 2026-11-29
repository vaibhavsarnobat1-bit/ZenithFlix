/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        background: '#07070b',
        surface: '#0f0f15',
        surfaceHigh: '#161622',
        surfaceLift: '#1e1e2d',
        primary: '#3b82f6',
        primaryHover: '#2563eb',
        secondary: '#64748b',
        textMain: '#ffffff',
        textSub: '#94a3b8',
        textMuted: '#64748b',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
