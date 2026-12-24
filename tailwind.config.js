/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      // Plus Jakarta Sans incluso nell'app (@fontsource-variable, nessun server esterno): funziona offline
      fontFamily: {
        sans: ['"Plus Jakarta Sans Variable"', '"Plus Jakarta Sans"', '-apple-system', 'system-ui', '"Segoe UI"', 'sans-serif'],
      },
      colors: {
        // Palette "notte + lavanda" (redesign 2026-12). Le classi restano le stesse (zinc, blue, …):
        // cambiano solo i valori, così tutta l'app cambia aspetto senza toccare la logica dei componenti.
        // Neutri quasi grigi, appena freddi: il colore lo portano categorie, conti, grafici e la lavanda.
        //   zinc-950 = fondo, zinc-900 = card, zinc-800 = superfici rialzate / campi,
        //   zinc-400 = testo secondario, zinc-500 = testo attenuato (5,6:1 su card, 5,1:1 su zinc-800).
        zinc: {
          100: '#EEF0F5', 200: '#E1E4EC', 300: '#C8CCD8', 400: '#A3A9B8', 500: '#8A91A5',
          600: '#4A4F6A', 700: '#2C2F42', 800: '#1C1E2C', 900: '#13141F', 950: '#0B0C14'
        },
        // Accento: il 600 è il riempimento dei pulsanti (indaco, testo bianco 5,4:1),
        // il 400 è la lavanda per testi e icone (8,5:1 su card).
        blue: { 300: '#C9C8FF', 400: '#ABA9FF', 500: '#7B78FF', 600: '#5B57E0', 700: '#4A46C8' },
        emerald: { 300: '#8FEBC2', 400: '#45DE9C', 500: '#45DE9C', 600: '#178553' },
        green: { 400: '#45DE9C', 500: '#45DE9C' },
        red: { 300: '#FFADA4', 400: '#FF7A6B', 500: '#FF6B5B', 600: '#C93A30' },
        amber: { 300: '#FFD999', 400: '#FFC15E', 500: '#F5A524', 600: '#B86E00' },
        orange: { 400: '#FFB06B', 500: '#FF9640' },
        yellow: { 400: '#F5D565' },
        violet: { 400: '#D08CF7', 500: '#BF5AF2' },
        purple: { 400: '#D08CF7', 500: '#BF5AF2' },
        indigo: { 400: '#ABA9FF', 500: '#7B78FF' },
        pink: { 400: '#F59BB1', 500: '#F07A97' },
        teal: { 400: '#6FD9C0', 500: '#4FC7AC' },
        // Colori nominati del redesign, per gli elementi nuovi
        lavanda: '#ABA9FF',
        inchiostro: '#17153D',
      },
      // Pesi più leggeri: la gerarchia viene da dimensione e colore, non dal grassetto.
      // Le classi esistenti (font-bold, font-extrabold…) restano e cambiano valore ovunque.
      fontWeight: {
        semibold: '500',
        bold: '600',
        extrabold: '600',
        black: '600',
      },
    },
  },
  plugins: [],
}
