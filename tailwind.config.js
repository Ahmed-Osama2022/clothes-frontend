/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{vue,js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: {
          50: '#faf5ff',
          100: '#f3e8ff',
          200: '#e9d5ff',
          300: '#d8b4fe',
          400: '#c084fc',
          500: '#a855f7',
          600: '#9333ea',
          700: '#7e22ce',
          800: '#6b21a8',
          900: '#581c87',
        },
        // ======= INK (type + surfaces) =======
        // Refined graphite instead of flat grey: every step carries a very light
        // violet-blue undertone (hue ~245) so it harmonises with the purple
        // `primary` scale instead of looking muddy next to it.
        // Contrast (on white): 900 = 17.5:1, 700 = 12:1, 500 = 6.6:1, 400 = 4.7:1
        // (AA for text). 50–300 are tints/borders/disabled only.
        ink: {
          50: '#f7f7f9',
          100: '#ececf0',
          200: '#d6d6dd',
          300: '#aaaab5',
          400: '#73737e',
          500: '#5c5c67',
          600: '#47474f',
          700: '#36363d',
          800: '#25252b',
          900: '#191920',
          950: '#101014',
        },
        snow: {
          50: '#ffffff',
          100: '#f8f9fa',
          200: '#e9eaed',
        },
      },
      animation: {
        float: 'float 6s ease-in-out infinite',
        'float-delayed': 'float 6s ease-in-out 3s infinite',
        shimmer: 'shimmer 1.6s linear infinite',
      },
      keyframes: {
        float: {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-14px)' },
        },
        shimmer: {
          '0%': { 'background-position': '200% 0' },
          '100%': { 'background-position': '-200% 0' },
        },
      },
    },
  },
  plugins: [],
}