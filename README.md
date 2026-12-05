# FinanceApp

Applicazione web / PWA di finanza personale (React + Vite + Tailwind CSS + Supabase + Vercel) per monitorare patrimonio netto, conti correnti, movimenti e giroconti, portafoglio ETF, collezionismo, obiettivi di risparmio e automazioni ricorrenti.

---

## Funzionalità principali

* **Dashboard:** patrimonio netto con ripartizione tra liquidità, collezionismo e finanza (ETF), modalità privacy (`nascondiDati`), ricerca rapida, modifica ed eliminazione transazioni (inclusa gestione completa dei giroconti).
* **I Miei Conti:** creazione, modifica ed eliminazione dei conti correnti e relativi saldi.
* **Statistiche:** analisi entrate/uscite per periodo (Mese / Anno / Tutto) e per conto con grafici a torta e proiezione annuale per categoria.
* **Portafoglio & Obiettivi:**
  * **Collezionismo:** tracciamento asset fisici con storico valutazioni, CAGR e proiezioni.
  * **ETF & Finanza:** quote, PMC, quotazioni live tramite Yahoo Finance (`/api/quote`), proiezioni al netto della tassazione italiana (26%) e simulatore FIRE.
  * **Obiettivi:** monitoraggio progressivo degli obiettivi di risparmio.
* **Impostazioni, Automazioni & Backup:**
  * Gestione categorie entrate/uscite, categorie collezionismo e spese ricorrenti/PAC/giroconti automatici.
  * Esportazione e ripristino completo in JSON (`FinanceBackup.json`, compatibile anche con il formato dell'app iOS Swift).

---

## Stack tecnico e struttura

```text
finance-app/
├── api/
│   └── quote.js                   # Vercel Serverless Function (proxy Yahoo Finance)
├── public/                        # Icone, manifest.json e service worker PWA
├── src/
│   ├── components/                # Moduli UI (Auth, Dashboard, Conti, Statistiche, Investimenti, Impostazioni)
│   ├── utils/                     # Helper formattazione, Yahoo Finance, validazione query DB
│   ├── App.jsx                    # Shell applicativa, stato globale e motore automazioni
│   ├── main.jsx                   # Entrypoint React
│   └── supabaseClient.js          # Client Supabase (supporta VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY)
├── supabase_schema.sql            # Schema PostgreSQL + Row Level Security (RLS) per Supabase
├── vercel.json                    # Rewrite SPA + /api/*
└── package.json                   # Dipendenze e script Vite
```

---

## Setup locale e Deploy su Vercel

1. **Database Supabase:** crea un progetto su Supabase ed esegui `supabase_schema.sql` nel SQL Editor, poi in ordine gli script in `supabase/migrations/` (operazioni atomiche sui saldi e impostazioni sincronizzate). Senza migrazioni l'app funziona comunque in modalità compatibile.
2. **Configurazione chiavi:** imposta `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` (oppure aggiorna i fallback in `src/supabaseClient.js`).
3. **Sviluppo locale:**
   ```bash
   npm install
   npm run dev
   ```
4. **Deploy:** collega il repository a Vercel (`npm run build`, output `dist`).
