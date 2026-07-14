/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        light: {
          50: '#f0f7ff',
          100: '#e0efff',
          200: '#c7e2ff',
          300: '#a4cfff',
          400: '#7ab4ff',
          500: '#5a9aff',
          600: '#3b82f6',
          700: '#2563eb',
          800: '#1d4ed8',
          900: '#1e40af',
        },
        primary: {
          DEFAULT: '#3b82f6',
          light: '#60a5fa',
          dark: '#2563eb',
          glow: 'rgba(59,130,246,0.15)',
        },
        violet: {
          DEFAULT: '#8b5cf6',
          light: '#a78bfa',
          dark: '#7c3aed',
        },
        online: '#22c55e',
        muted: '#64748b',
        border: 'rgba(255,255,255,0.5)',
        glass: {
          DEFAULT: 'rgba(255,255,255,0.55)',
          light: 'rgba(255,255,255,0.72)',
          heavy: 'rgba(255,255,255,0.85)',
          border: 'rgba(255,255,255,0.5)',
          shadow: 'rgba(31,38,135,0.15)',
        },
      },
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'SF Pro Display', 'Segoe UI', 'sans-serif'],
      },
      borderRadius: {
        '2xl': '16px',
        '3xl': '20px',
      },
      boxShadow: {
        'glass': '0 8px 32px rgba(31,38,135,0.12)',
        'glass-sm': '0 4px 16px rgba(31,38,135,0.08)',
        'glass-lg': '0 12px 48px rgba(31,38,135,0.15)',
        'glow': '0 0 20px rgba(59,130,246,0.15)',
        'glow-lg': '0 0 40px rgba(59,130,246,0.2)',
        'deep': '0 2px 8px rgba(31,38,135,0.1)',
      },
      backdropBlur: {
        'xs': '2px',
        '30': '30px',
      },
      animation: {
        'fade-in': 'fadeIn 0.3s ease-out',
        'slide-up': 'slideUp 0.3s ease-out',
        'slide-in': 'slideIn 0.25s ease-out',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        slideUp: {
          '0%': { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        slideIn: {
          '0%': { opacity: '0', transform: 'translateX(-8px)' },
          '100%': { opacity: '1', transform: 'translateX(0)' },
        },
      },
    },
  },
  plugins: [],
}
