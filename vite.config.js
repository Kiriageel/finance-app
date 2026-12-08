import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Suddivisione per pacchetto: React/Supabase/icone in chunk stabili (cache lunga tra un deploy e l'altro),
// Recharts + d3 in un chunk separato caricato SOLO quando si apre un tab con grafici.
function manualChunks(id) {
  if (!id.includes('node_modules')) return undefined;
  if (/[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/.test(id)) return 'vendor-react';
  if (/[\\/]node_modules[\\/]@supabase[\\/]/.test(id)) return 'vendor-supabase';
  if (/[\\/]node_modules[\\/]lucide-react[\\/]/.test(id)) return 'vendor-icons';
  if (/[\\/]node_modules[\\/](recharts|d3-[^\\/]+|victory-vendor|recharts-scale|react-smooth|decimal\.js-light|internmap|lodash|eventemitter3|fast-equals|tiny-invariant)[\\/]/.test(id)) {
    return 'vendor-charts';
  }
  return undefined;
}

export default defineConfig({
  plugins: [react()],
  // Versione mostrata nel registro errori: commit di Vercel (o "locale" in sviluppo)
  define: {
    __VERSIONE_APP__: JSON.stringify((process.env.VERCEL_GIT_COMMIT_SHA || 'locale').slice(0, 7)),
    // Dominio di produzione (pubblico): lo script delle bollette deve chiamare questo, non l'indirizzo
    // del singolo deploy, che Vercel protegge con il login (errore 401 "Protected deployment")
    __URL_PRODUZIONE__: JSON.stringify(process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : '')
  },
  build: {
    rollupOptions: {
      output: { manualChunks }
    }
  }
})
