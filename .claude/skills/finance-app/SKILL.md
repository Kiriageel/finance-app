---
name: finance-app
description: Best practice e procedure verificate per modificare FinanceApp (React/Vite/Supabase PWA). Usala prima di qualsiasi modifica che tocchi saldi, transazioni, ETF, obiettivi, automazioni ricorrenti, impostazioni, grafici, SQL/migrazioni Supabase, service worker o performance, e per verificare le modifiche (build, controllo chunk, test SQL e test dei moduli utils).
---

# FinanceApp — procedure di lavoro

Le regole di base sono in `CLAUDE.md` (sempre caricato). Questa skill contiene le **ricette passo passo**
e i **banchi di prova** già pronti. Obiettivo costante: fluidità, velocità, stabilità.

## 1. Checklist per ogni modifica
1. Lavora su un branch (`git checkout -b …`), mai su `main`.
2. Leggi solo i file coinvolti (mappa in CLAUDE.md); i componenti sono grandi: usa `grep -n` e leggi a intervalli.
3. Applica le ricette sotto per il tipo di modifica.
4. `npm run verifica` deve passare (lint, tutti i test dei moduli, build, controllo chunk). Gira anche su GitHub Actions a ogni push.
5. Se hai toccato import o componenti grafici → il controllo chunk è già in `npm run verifica` (sezione 4).
6. Nuova logica pura → nuovo test in `scripts/` registrato in `scripts/tutti-i-test.mjs` (sezione 5).
7. Se hai toccato SQL → test SQL (sezione 6) e ricorda all'utente di eseguire la migrazione su Supabase.
8. Controlla i fine riga: `git diff --stat` non deve mostrare file interi riscritti
   (vedi `git ls-files --eol <file>`; i sorgenti in `src/` sono CRLF).
9. Commit in italiano, descrittivo, con il trailer di co-autore richiesto dall'ambiente.

## 2. Ricette

### Registrare un movimento di denaro
```js
import { registraMovimenti, registraOAccoda } from '../utils/operazioni';

// azione dell'utente che deve funzionare anche offline (nuova spesa, duplica…)
const { patch, inCoda } = await registraOAccoda({
  transazioni: [{ importo: -12.5, data: iso, nota, conto_id, categoria_id }],
  obiettivoId,            // opzionale: incrementa l'obiettivo di obiettivoDelta
  obiettivoDelta,
  movimentiEtf: []        // opzionale: lotti {etf_id, data, importo_investito, prezzo_eseguito, quantita_comprata}
});
onPatch(patch);           // UI aggiornata subito, riallineamento in background

// operazioni che richiedono rete (vendite, import): registraMovimenti(...) e poi onPatch o onRefresh
```
- Import massivo senza toccare i saldi: `aggiornaSaldi: false`.
- Eliminazione: `eliminaMovimenti({ transazioni: [tx, gemella?], obiettivoId, obiettivoDelta: -importo })`.
- Modifica: `modificaTransazione(txVecchia, { importo, data, nota, conto_id, categoria_id })`.
- Modifica/eliminazione **non** sono disponibili offline né su transazioni `_inAttesa` (in coda):
  in Dashboard usa `richiedeRete(tx)`.
- Una nuova operazione di denaro con logica diversa → nuova funzione SQL atomica + wrapper in
  `operazioni.js` con fallback client-side (stesso schema di `registraMovimenti`).

### Aggiungere un'impostazione sincronizzata tra dispositivi
1. Aggiungi la chiave a `CHIAVI_SINCRONIZZATE` in `src/utils/impostazioni.js`.
2. Leggi con `localStorage.getItem` (nell'inizializzatore di `useState`), scrivi con `salvaImpostazione(chiave, valore)`.
3. Non salvare valori di default al montaggio: un default mai scelto dall'utente sovrascriverebbe il cloud
   (vedi il budget in `StatisticheTab.jsx`). `salvaImpostazione` ignora già i valori invariati.
4. Aggiorna l'elenco chiavi in CLAUDE.md.

### Aggiungere un grafico
- Componente separato caricato con `lazy(() => import('./MioGrafico'))` dentro `<Suspense>` con uno scheletro
  `animate-pulse` della stessa altezza (niente salti di layout).
- Stile: griglia `#27272a` tratteggiata, assi `#71717a` font 10–12, colore primario `#3B82F6`, entrate
  `emerald`, uscite `red`, tooltip `bg-zinc-950 border-zinc-800 rounded-xl`. Rispetta `nascondiDati`
  (assi e tooltip mascherati). `isAnimationActive={false}` su serie lunghe.

### Aggiungere un tab o un componente pesante
- Tab con grafici → `lazy()` + `conRicaricaSeObsoleto` in App.jsx (ricarica una volta se un chunk
  vecchio non esiste più dopo un deploy) e precaricamento in `requestIdleCallback`.

### Date e ricorrenze
- Avanzare una scadenza: `avanzaScadenza(data, frequenza)` (gestisce 31 → 28/29). Mai `setMonth`.
- Equivalente mensile: `importoMensile(spesa)`. Mese corrente: `meseCorrenteYM()`.
- Le automazioni passano da `processaScadenza` (compare-and-swap: niente doppi addebiti tra dispositivi).

### Valute
- Prezzi esterni: `await aggiornaTassi([valuta])` poi `convertiInEUR(prezzo, valuta)`; se ritorna `null`
  la valuta è sconosciuta: non usare il prezzo grezzo.

### Migrazione SQL
- Nuovo file `supabase/migrations/AAAAMMGG_descrizione.sql`, idempotente, `security invoker`,
  `set search_path = public`, `revoke … from anon` + `grant execute … to authenticated`,
  in fondo `notify pgrst, 'reload schema';`.
- Il client deve funzionare anche prima dell'esecuzione (rileva `PGRST202`/`42883` → fallback).
- Avvisa l'utente: va incollata ed eseguita nel **SQL Editor di Supabase**.

## 3. UI e UX
- Mobile first (iPhone PWA): rispetta `env(safe-area-inset-*)`, target tattili ≥ 40px, `inputMode="decimal"`
  per gli importi, `overscroll-contain` nei fogli scorrevoli.
- Ogni azione distruttiva ha `confirm(...)` con conseguenze esplicite (es. "N transazioni resteranno senza categoria").
- Feedback sempre tramite `notify(msg, 'success' | 'error')`; errori Supabase via `assertOk(res)`.
- Animazioni solo con le classi di `src/index.css` (rispettano `prefers-reduced-motion`).
- Numeri: `formatCurrency(v, nascondiDati)`; il body usa `tabular-nums`.

## 4. Controllo chunk (performance di avvio)
```bash
npm run build && grep -o 'assets/[^"]*' dist/index.html
```
Atteso: solo `index-*.js`, `vendor-react`, `vendor-supabase`, `vendor-icons`, `index-*.css`.
Se compare `vendor-charts`, qualcosa importa Recharts in modo statico dal percorso di avvio.

## 5. Test dei moduli utils (senza browser)
Tutti insieme: `npm test` (`scripts/tutti-i-test.mjs`). Uno solo:
```bash
cd .claude/skills/finance-app/scripts
node --import ./register.mjs test-utils.mjs file:///C:/Progetti/finance-app/src/utils
```
`mock-supabase.mjs` simula `from()/rpc()` in memoria; `register.mjs` fornisce `localStorage` e `navigator.onLine`.
Copre: RPC online, coda offline, errore di rete con re-invio idempotente, operazione scartata, fallback
senza migrazione, conversione valute, sincronizzazione impostazioni. Aggiungi lì i casi nuovi.

Altri banchi di prova (stessa cartella, stesso comando `node --import ./register.mjs …`):
- `test-ai.mjs file:///C:/Progetti/finance-app/src/utils/aiAdvisor.js` — validazione risposte Gemini (fetch simulato)
- `test-notifiche-report.mjs file:///C:/Progetti/finance-app` — pianificazione notifiche (fuso di Roma) e report mensile
- `test-budget-backup.mjs file:///C:/Progetti/finance-app/src/utils` — avvisi budget, serie del risparmio, promemoria backup

### Notifiche push
- Mai inviare dal client: il server (`api/notifiche.js`) usa la service_role e il cron Vercel (`vercel.json` → `crons`).
- Ogni tabella letta/scritta dal server richiede `grant … to service_role` nella migrazione: la service_role salta la RLS
  ma NON i GRANT (in questo progetto le tabelle nuove non li ricevono in automatico → "permission denied for table").
- Nuovo tipo di notifica → aggiungilo in `api/_pianifica.js` (puro, testato) + preferenza in `push_iscrizioni`.
- Il tocco sulla notifica apre `url` (`/?tab=…` o `/?report=YYYY-MM`): App gestisce sia l'avvio sia il messaggio `apri-url` del service worker.
- iOS: solo con app aggiunta alla Home (iOS 16.4+).

## 6. Test SQL su Postgres reale in memoria
```bash
T=<scratchpad>/pgtest && mkdir -p $T && cd $T && npm init -y >/dev/null && npm i @electric-sql/pglite@0.2
cp <repo>/.claude/skills/finance-app/scripts/test-sql.mjs $T/
node test-sql.mjs <repo>/supabase_schema.sql <repo>/supabase/migrations/20261205_operazioni_atomiche.sql
```
Lo script crea ruoli `anon/authenticated` e `auth.uid()` finti, salta `pgcrypto` e `notify pgrst`,
esegue la migrazione due volte (idempotenza) e verifica saldi, obiettivi, lotti, compare-and-swap,
rollback su errore e re-invio idempotente.

Ripristino del backup (`20261209_ripristino_backup.sql`), stessa cartella `$T` con `test-sql-ripristino.mjs` copiato:
`node test-sql-ripristino.mjs <repo>/supabase_schema.sql <repo>/supabase/migrations/20261209_ripristino_backup.sql`
(due utenti, tutto o niente, id già usati da un altro account → 23505, niente esecuzione senza login).

Bollette da email (`20261210_bollette_email.sql`), stessa cartella `$T` con `test-sql-bollette.mjs` copiato:
`node test-sql-bollette.mjs <repo>/supabase_schema.sql <repo>/supabase/migrations/20261205_operazioni_atomiche.sql <repo>/supabase/migrations/20261210_bollette_email.sql`
(server idempotente e senza UPDATE, isolamento utenti, pagamento atomico mai doppio, rollback se il movimento fallisce).

Busta paga da email (`20261220_buste_paga_email.sql`), stessa cartella `$T` con `test-sql-buste-paga.mjs` copiato:
`node test-sql-buste-paga.mjs <repo>/supabase_schema.sql <repo>/supabase/migrations/20261205_operazioni_atomiche.sql <repo>/supabase/migrations/20261210_bollette_email.sql <repo>/supabase/migrations/20261220_buste_paga_email.sql`
(server idempotente senza UPDATE, isolamento utenti, registrazione atomica mai doppia, busta ignorata, rollback). Nei test della busta paga usa SOLO cedolini finti: il repository è pubblico.

Fondo pensione (`20261220_fondo_pensione.sql`), stessa cartella con `test-sql-fondo-pensione.mjs` copiato:
`node test-sql-fondo-pensione.mjs <repo>/supabase_schema.sql <repo>/supabase/migrations/20261220_fondo_pensione.sql`
(server idempotente senza UPDATE, valori controllati, isolamento utenti, il client legge e cancella solo i suoi).

Notifica delle scadenze a 7 giorni (`20261230_notifiche_scadenze.sql`), stessa cartella con `test-sql-notifiche-scadenze.mjs` copiato:
`node test-sql-notifiche-scadenze.mjs <repo>/supabase_schema.sql <repo>/supabase/migrations/20261205_operazioni_atomiche.sql <repo>/supabase/migrations/20261230_notifiche_scadenze.sql`

## 7. Icona dell'app
Sorgente: `public/icon.svg` (512×512, sfondo pieno, simbolo dentro l'80% centrale per le icone "maskable").
```bash
T=<scratchpad>/icone && mkdir -p $T && cd $T && npm init -y >/dev/null && npm i @resvg/resvg-js@2
cp <repo>/.claude/skills/finance-app/scripts/genera-icone.mjs $T/ && node genera-icone.mjs <repo>/public
```
Genera `icon-512/192.png`, `apple-touch-icon.png` (quadrate, senza trasparenza: iOS/Android le arrotondano da soli),
`favicon.png/.svg` (arrotondate). Poi alza `VERSIONE` in `public/sw.js`. Su iPhone l'icona della PWA già installata
si aggiorna solo rimuovendola e riaggiungendola alla schermata Home.

## 8. AI (Gemini)
- Ogni nuova funzione AI usa `chiamaGeminiJSON(prompt)` di `utils/aiAdvisor.js` (fallback tra modelli, retry 429/503,
  chiave nell'header). Chiedi SEMPRE un JSON con struttura esplicita e **valida la risposta** (es. importi che
  sommano al totale, solo ticker noti) prima di mostrarla.
- Salva l'ultima risposta in localStorage con un'impronta degli input, per mostrarla offline e segnalare quando è superata.
- Mostra sempre "non è consulenza finanziaria" e non modificare dati in automatico in base alla risposta.

## 9. Limiti noti (non regressioni)
- Lo storico ETF è convertito al cambio attuale (approssimazione dichiarata nel grafico).
- Le scadenze dopo un "clamp" a fine mese restano sul giorno ridotto (31 → 28 → 28…).
- Il PAC recuperato dopo giorni di assenza usa il prezzo del giorno di recupero.
- Le operazioni offline in coda sono legate al dispositivo: il logout le scarta (con conferma).
