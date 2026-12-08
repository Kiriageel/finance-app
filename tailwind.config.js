/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Grigio dei testi secondari un po' più chiaro dello zinc-500 standard (#71717a):
        // su fondo zinc-900/950 passa il contrasto minimo di leggibilità (4.5:1) anche a 10-11 px.
        zinc: { 500: '#8b8b94' }
      }
    },
  },
  plugins: [],
}
