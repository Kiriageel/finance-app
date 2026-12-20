/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Palette in stile iOS (aspetto scuro). Le classi restano le stesse (zinc, blue, …):
        // cambiano solo i valori, così tutta l'app adotta i colori di sistema senza toccare i componenti.
        //   zinc-950 = systemGroupedBackground (#000), zinc-900 = secondarySystemGroupedBackground,
        //   zinc-800 = tertiary / separatori, zinc-500 = secondaryLabel (≥4.5:1 su #1C1C1E e #2C2C2E).
        zinc: {
          100: '#F2F2F7', 200: '#E5E5EA', 300: '#C7C7CC', 400: '#AEAEB2', 500: '#98989F',
          600: '#636366', 700: '#48484A', 800: '#2C2C2E', 900: '#1C1C1E', 950: '#000000'
        },
        // systemBlue: il 600 è il riempimento dei pulsanti (testo bianco ≥4.5:1),
        // il 400 è il blu per i testi su fondo scuro (≥4.5:1 su #1C1C1E).
        blue: { 300: '#70B4FF', 400: '#409CFF', 500: '#0A84FF', 600: '#0974DF', 700: '#0062CE' },
        emerald: { 300: '#7EE29A', 400: '#30D158', 500: '#30D158', 600: '#248A3D' },
        green: { 400: '#30D158', 500: '#30D158' },
        red: { 300: '#FF9F99', 400: '#FF6961', 500: '#FF453A', 600: '#D70015' },
        amber: { 300: '#FFCC66', 400: '#FFB340', 500: '#FF9F0A', 600: '#C93400' },
        orange: { 400: '#FFB340', 500: '#FF9F0A' },
        yellow: { 400: '#FFD60A' },
        violet: { 400: '#D08CF7', 500: '#BF5AF2' },
        purple: { 400: '#D08CF7', 500: '#BF5AF2' },
        indigo: { 400: '#7D7AFF', 500: '#5E5CE6' },
        pink: { 400: '#FF6482', 500: '#FF375F' },
        teal: { 400: '#5DE6FF', 500: '#40CBE0' }
      }
    },
  },
  plugins: [],
}
