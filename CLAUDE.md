# FinanceApp — guida per Claude

PWA di finanza personale in italiano. React 18 + Vite 5 + Tailwind 3, backend Supabase (Postgres + RLS),
deploy su Vercel (funzione serverless `api/quote.js` = proxy Yahoo Finance). Utente singolo, uso
principale da iPhone (PWA) + PC. Priorità assolute: **fluidità, velocità, stabilità**.
Testi UI, commenti e messaggi di commit **in italiano**.

## Comandi
- `npm run dev` — sviluppo (le funzioni `/api` non girano: yahoo.js ripiega su allorigins)
- `npm run verifica` — **da eseguire dopo ogni modifica**: ESLint (zero errori e zero avvisi) + `npm test` (test dei moduli, senza browser) + build + controllo dei chunk iniziali
- Gli stessi controlli girano su GitHub Actions (`.github/workflows/verifica.yml`) a ogni push: un branch con la ✗ rossa non va unito.
- `npm run anteprima:foto` — dopo modifiche grafiche: fotografa ogni scheda con dati finti (iPhone/iPad/PC) in `anteprima-foto/` e segnala errori di console; a mano: `npm run dev` → `/anteprima.html?tab=home` (solo sviluppo: Supabase finto e localStorage in memoria, i dati veri non vengono mai toccati). Guarda le foto prima di dire che un cambio grafico è a posto.
- Nuova logica pura → aggiungi un test in `.claude/skills/finance-app/scripts/` e registralo in `tutti-i-test.mjs`.

## Mappa
| File | Ruolo |
|---|---|
| `src/App.jsx` | Shell: stato globale, caricamento dati, `onPatch`/`applicaPatch`, coda offline, automazioni ricorrenti, navigazione |
| `src/components/DashboardTab.jsx` | Home: stato e azioni (modifica/eliminazione/duplica); le parti sono in `dashboard/` (CartaPatrimonio, AncoraSpendibile, BudgetHome, ScadenzeHome, CreditiHome, ObiettiviHome, RicercaFiltri, ListaMovimenti, GraficiHome, EditTransazioneModal, `comune.js`) |
| `src/components/AggiungiTransazioneModal.jsx` | Nuova operazione: normale/split/valuta estera, giroconto, versamento obiettivo |
| `src/components/ContiTab.jsx` | Conti: stato e selettore; viste in `conti/` (VistaSaldi con PrevisioneSaldo e ResaLiquidita, VistaScadenze, VistaMutuo, VistaCointestato) |
| `src/components/StatisticheTab.jsx` | Analisi: stato, filtri e calcoli condivisi; viste in `statistiche/` (VistaCategorie, VistaFlusso, VistaPatrimonio, VistaBudget, Vista503020, VistaAbbonamenti, VistaRiepilogo, ModalImpostaBudget) |
| `src/components/InvestimentiTab.jsx` | Collezionismo, ETF (+ `GraficoStoricoETF.jsx` lazy), obiettivi; modali in `investimenti/` (ModaliCollezione, ModaliETF, ModaliObiettivi) |
| `src/components/ImpostazioniTab.jsx` | Elenco impostazioni e stato; sezioni in `impostazioni/` (Righe, Sezione* per backup/sync/PIN/riconciliazione/notifiche/Gemini/valore del tempo, GestioneCategorie, GestioneAutomazioni) |
| `src/utils/operazioni.js` | **Unico punto di scrittura di denaro** (RPC atomiche + fallback + coda offline) |
| `src/utils/impostazioni.js` | Preferenze sincronizzate tra dispositivi |
| `src/utils/cacheLocale.js` | Copia dati in IndexedDB (avvio istantaneo / offline) |
| `src/utils/valute.js` | Tassi di cambio live, `convertiInEUR` (gestisce anche pence `GBp`) |
| `src/components/RigaTransazione.jsx` | Riga movimento (memo): swipe destra = duplica, sinistra = elimina, tocco = modifica; pulsanti solo con mouse |
| `src/utils/aspetto.js` | Icona/colore di categoria (dedotti dal nome) e colore dei conti: usali ovunque si mostrino categorie/conti |
| `src/utils/date.js` | `avanzaScadenza`, `importoMensile`, `meseCorrenteYM` |
| `src/utils/etf.js` | `riepilogoETF`, `ultimoPrezzoEseguito`; vendita con tasse al 26% sul PMC: `simulaVendita`, `quotePerNetto`, `confrontaVenditaPerNetto` (usate nel dettaglio ETF, sezione Vendita); `resaAnnua` (XIRR lordo: null sotto un anno di storia o senza prezzo live), usata anche da Proiezioni e simulatore con tetto al 7% |
| `supabase_schema.sql` + `supabase/migrations/*.sql` | Schema; le migrazioni vanno eseguite a mano nel SQL Editor di Supabase |
| `public/sw.js` | Service worker (shell + `/assets` in cache; Supabase e `/api` mai in cache). Cambi a icone/shell → alza `VERSIONE` |
| `src/utils/aiAdvisor.js` | Gemini: `chiamaGeminiJSON(prompt)` (riusala per ogni nuova funzione AI), checkup, `valutaRebalancingAI` |
| `src/utils/reportMensile.js` + `ReportMensileModal.jsx` (lazy) | Report mensile: numeri in locale (`calcolaReportMensile`, puro) + commento Gemini su richiesta |
| `src/utils/notifiche.js` + `api/notifiche.js` | Web Push: iscrizione per dispositivo (tabella `push_iscrizioni`); cron Vercel giornaliero 17:00 UTC; logica pura in `api/_pianifica.js`. La domenica `riepilogoSettimana` (spese degli ultimi 7 giorni come in Home, scadenze dei prossimi 7; colonna `riepilogo_settimanale`, migrazione `20261231_riepilogo_settimanale.sql`: il server legge dei movimenti solo le colonne dei totali, mai le note); "Invia una prova" manda il riepilogo vero. Env Vercel: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET` |
| `src/utils/settimana.js` + `SettimanaModal.jsx` (lazy) | "La tua settimana" (Analisi → Riepilogo, o tocco sulla notifica: `/?settimana=1`): `calcolaSettimana` e `scadenzeVicine` (usata anche dalla Home). Commento Gemini su richiesta in `commentoSettimana.js` (media delle 4 settimane prima, budget del mese, scadenze) |
| `src/utils/automazioni.js` | `movimentiScadenza` (movimenti di una scadenza: usata dal ciclo automatico di App e da "Fatto oggi" nello scadenzario, che anticipa la scadenza a oggi e passa alla successiva con lo stesso compare-and-swap), `eseguitaNelMese`, `anticipabile` |
| `src/utils/interessi.js` + `impostazioni/SezioneInteressi.jsx` | Interessi sui conti remunerati (Altro → Interessi sui conti): saldo di ogni giorno ricostruito dai movimenti × tasso BCE sui depositi (API pubblica della BCE, storico delle variazioni) o fisso, giorni/360, ritenuta 26% facoltativa. App accredita i mesi conclusi il primo del mese successivo (`accreditaInteressi`): id fisso per conto e mese (mai due volte tra dispositivi) + `ultimoMese` in `_interessi` (non ricrea un accredito eliminato). Senza tasso non scrive nulla e riprova. Conti cointestati esclusi. `stimaInteressiMese`: stima dell'intero mese in corso (saldo di oggi + automazioni ancora previste), mostrata sulla carta del conto (`conti/StimaInteressi.jsx`) e nella sezione |
| `src/utils/previsione.js` + `conti/PrevisioneSaldo.jsx` | Previsione del saldo a 30/60 giorni, giorno per giorno: automazioni, stipendio (importo e giorno mediani della categoria, o la busta paga già arrivata), interessi, bollette, scadenze irregolari, versamenti del partner (`versamentiPartner`, voce a parte: possono superare le spese) e spese quotidiane (mediana di 3 blocchi da 30 giorni, senza automazioni/bollette/spese eccezionali). Quello che non si può stimare non compare |
| `src/utils/acquisto.js` + `conti/AcquistoModal.jsx` (lazy) | "Me lo posso permettere?" dalla Previsione saldo: prova una spesa sulla serie giornaliera (fino a 6 mesi, due mesi osservati dopo la spesa) contro il cuscinetto (`_cuscinetto`); non scrive nulla. `leggiEuro` legge gli importi scritti a mano ("1.200" = milleduecento) |
| `src/utils/costoAuto.js` + `statistiche/CostoAutoModal.jsx` (lazy) | Costo mensile dell'auto da Analisi → Riepilogo: acquisto riconosciuto dai movimenti (conta come perdita di valore, 15% l'anno se manca il valore), assicurazione e bollo su 12 mesi, km facoltativi. Config sincronizzata `_auto` con solo le scelte dell'utente (scheda dell'auto) + `stima` |
| `src/utils/valoreAuto.js` | Valore dell'auto stimato da Gemini su richiesta (oggi, tra 1/3/5 anni): prompt con prezzo pagato come riferimento, `validaStimaAuto` scarta i numeri non credibili. Il valore scritto a mano vince; con la stima la perdita è la media dall'acquisto a un anno da oggi |
| `src/utils/scadenzeAuto.js` | Assicurazione, bollo, revisione e tagliando (nel pannello dell'auto): piani di `_scadenze_irregolari` con id fisso `auto-<tipo>` e `ogniMesi` (pagata l'ultima rata nasce la successiva, id `<rata>+`). Data proposta dall'ultimo pagamento registrato |
| `src/utils/obiettivi.js` | Obiettivi con una data (`_obiettivi_date`, per id): quanto serve al mese, ritmo (automazioni collegate o versamenti degli ultimi 90 giorni), mese di arrivo. Mostrato sulla scheda in Portafoglio e, in breve, in Home |
| `src/utils/speseInsolite.js` + `dashboard/SpeseInsoliteModal.jsx` (lazy) | Riga in Home solo quando serve: possibili doppi addebiti (stessa voce, conto e importo entro un giorno, non abituali) e importi molto sopra la mediana della voce, ultimi 14 giorni (`SOGLIE_INSOLITE`). "È giusta" salva l'id in `_insolite_viste` |
| `src/utils/abbonamenti.js` + `statistiche/VistaAbbonamenti.jsx` | Costo annuo delle spese fisse, rincari sugli ultimi 13 mesi e addebiti mensili non registrati nelle automazioni (criteri stretti in `abbonamentiNascosti`); quelli scartati dall'utente in `_abbonamenti_ignorati` |
| `src/utils/reportAnnuale.js` + `ReportAnnualeModal.jsx` (lazy) | Riepilogo dell'anno (Analisi → Riepilogo): l'anno in corso si confronta con lo stesso periodo dell'anno prima, confronto null se lo storico non lo copre; patrimonio dalle fotografie. Commento Gemini su richiesta in `commentoReport.js` (prompt annuale, `normalizzaCommento` comune al mensile), riquadro condiviso `CommentoGemini.jsx` |
| `src/utils/resaLiquidita.js` + `conti/ResaLiquidita.jsx` | Interessi ricevuti nell'anno per conto e guadagno possibile sui soldi oltre il cuscinetto (`_cuscinetto`, altrimenti un mese di spese). Solo se c'è un conto remunerato; cointestati esclusi |
| `src/utils/scadenzeIrregolari.js` + `ScadenzeIrregolariCard.jsx` | Piani di scadenze con date e importi a mano (condominio, bollette; importo anche "da definire"): niente addebito automatico, l'utente registra il pagamento (`registraOAccoda`, nota `Scadenza: <piano>`). Salvati nella preferenza sincronizzata `_scadenze_irregolari`; compaiono nello Scadenzario (viola), negli avvisi a 7 giorni (Home e notifica push: `/api/notifiche` legge solo questa voce di `impostazioni_utente`, permesso in `20261230_notifiche_scadenze.sql`) e nella liquidità libera della Dashboard |
| `src/utils/bollette.js` + `BolletteEmailCard.jsx` + `api/bollette.js` + `api/_bollette.js` | Bollette dalle email: lo script Google Apps Script dell'utente (testo generato da `scriptApps`) invia le email a `/api/bollette` (codice segreto → solo impronta SHA-256 in `token_bollette`); `_bollette.js` (puro, testato) estrae importo/scadenza/domiciliazione e SCARTA se il formato non torna. App all'avvio registra le domiciliate scadute con `pagaBolletta` (RPC `paga_bolletta`, atomica, mai due volte). Config `_bollette` (conto, categorie). Migrazione `20261210_bollette_email.sql`. Analisi: `analisiBollette` (per mese di emissione; confronti solo stagionali: stesso mese anno prima e 12 vs 12 mesi, null se manca storico) usata da report mensile, checkup AI (`testoBollette`) e `BolletteStatisticheCard` |
| `src/utils/bustaPaga.js` + `BustePagaCard.jsx` + `api/stipendi.js` + `api/_stipendi.js` | Busta paga dalle email: `leggiBustaPaga` (pura, autosufficiente) gira DENTRO lo script Apps Script (copiata con toString in `scriptApps`): legge il PDF convertito da Drive, controlla netto = competenze − trattenute e invia solo mese/netto/data valuta/tredicesima. Stesso codice delle bollette (`token_bollette`). Tabella `buste_paga` (migrazione `20261220_buste_paga_email.sql`): la Dashboard la propone e l'utente conferma (`registraBustaPaga`, RPC `registra_busta_paga`, mai due volte) o la segna "già inserita a mano" (`ignorata`). Conto/categoria in `_bollette.stipendio` (predefiniti: "Conto Personale", categoria "Stipendio") |
| `src/utils/fondoPensione.js` + `FondoPensioneSezione.jsx` | Fondo pensione (Portafoglio → Pensione, FUORI dal patrimonio netto): fotografia ufficiale copiata a mano dall'area riservata + versamenti mensili dal cedolino (tabella `fondo_versamenti`, migrazione `20261220_fondo_pensione.sql`, scritta da `/api/stipendi`). Contributi aderente/azienda stimati dalle aliquote; deducibilità (5.300 € dal 2026). Config sincronizzata `_fondo_pensione` (anche nascita/iscrizione: dati personali mai nel codice). Prelievi: `prelieviFondo.js` (`REGOLE` con data di verifica, aliquota 15%→9%, anticipi 23%, proiezione, scenari) + `PrelieviFondoCard.jsx`. Estratto conto annuale (PDF COVIP): `estrattoFondo.js` (puro: `leggiEstrattoConto` scarta se il riepilogo non torna; `applicaEstratto` salva solo numeri in `_fondo_pensione.estratti` + fotografia al 31/12; rendimenti del comparto, coefficiente di rendita, valore quota), PDF letto nel browser da `pdfTesto.js` (pdf.js caricato SOLO con `import()` dinamico) |
| `src/utils/indipendenza.js` + `IndipendenzaCard.jsx` | Analisi → Patrimonio: anno in cui patrimonio (liquidità + ETF) ≥ spese / prelievo 4%, in euro di oggi; PAC = risparmio (categorie delle automazioni ETF), mutuo dalla categoria o dalla rata in configurazione, scenari e cursori; parere Gemini facoltativo (`costruisciPromptIndipendenza` + `validaValutazioneIndipendenza`, salvato in `_ai_indipendenza` con impronta). Movimenti straordinari (spese oltre un mese tipico, entrate occasionali) esclusi in automatico; la scelta "Escludi"/"È normale" per id è in `_straordinari` |
| `src/utils/cruscotto.js` | Calcoli della Home, puri e testati (`test-cruscotto.mjs`): `stimaSpendibile` ("Ancora spendibile", soglie in `SOGLIE`), `speseFisseRimanenti`, `mesiCuscinetto`, `spesaSettimanale`, `riepilogoMese`, `spesaPerGiorno` (righello), `andamentoPatrimonio`. Fotografia del patrimonio a fine mese (`aggiornaFotografie`, scattata da App nei primi 7 giorni con dati freschi e prezzi ETF completi) nella preferenza `_storico_patrimonio`: il grafico della Home usa i valori reali e ricostruisce a ritroso solo dove mancano |
| `src/utils/budget.js` | `avvisiBudget`: soglie 80%/100% superate dai movimenti appena aggiunti (chiamata in `onPatch`). Riporto facoltativo per categoria (`_budget_riporto`: `dal` + limiti per mese, tetto `TETTO_RIPORTO`): il limite di un mese si legge SEMPRE da `limitiMese` (Home, Analisi, avvisi, report), mai direttamente da `_budget_categorie` |
| `src/utils/propostaBudget.js` + `PropostaBudgetModal.jsx` | "Proponi budget" (Analisi → Budget): `storicoCategorie` (ultimi 6 mesi completi, mediana, spese fisse, stesso mese anno prima), `propostaDaStorico` (locale, senza rete), `costruisciPromptBudget` + `validaPropostaAI` (Gemini facoltativo: solo id noti, mai sotto le fisse, totale entro entrate − 20%). Niente salvato senza "Applica" |
| `src/utils/backup.js` | Backup JSON completo (versione 2: con id), `salvaBackup` (condivisione → Drive/File), promemoria mensile (`finance_app_ultimo_backup`, sincronizzata). Ripristino: `preparaRipristino` (pura, id/nomi → righe) + `ripristinaBackup` (RPC `ripristina_backup`, tutto o niente; ripiego dal client). Contiene anche le preferenze sincronizzate (`impostazioni`, MAI la chiave Gemini: `PREFERENZE_ESCLUSE`), ripristinate dopo i dati. Prima del ripristino copia dei dati in IndexedDB (`salvaCopiaRipristino`) per tornare indietro. Ogni campo nuovo di una tabella va aggiunto a backup, `preparaRipristino` e alla funzione SQL: lo verifica `test-ripristino.mjs` |
| `src/utils/categorizer.js` | `creaSuggeritore(transazioni, categorie)`: categoria suggerita dalla nota imparando dallo storico (poi regole fisse). Usato dal pannello "+" e dall'import CSV |
| `src/utils/registroErrori.js` + `DiagnosticaCard.jsx` | Errori imprevisti (ErrorBoundary, eccezioni, `console.error`) → tabella `errori_app`, coda locale se offline; letti in Impostazioni → Diagnostica |
| `src/components/Pannello.jsx` | Contenitore unico dei modali: velo, posizione, blocco dello scorrimento della pagina |
| `src/components/ManigliaFoglio.jsx` | Primo figlio di ogni pannello modale: su mobile trascinandola verso il basso il pannello si chiude |
| `src/utils/cointestato.js` + `ContoCointestatoSezione.jsx` + `DivisioneMutuoCard.jsx` + `VersamentoCapitaleDivisione.jsx` | Conti cointestati (quota %, partner), divisione del mutuo con quote diverse e simulazione di un versamento di capitale di uno dei due (`simulaVersamentoCapitale`: riduce la quota di chi versa di capitale + interessi risparmiati). App passa a Statistiche/Report/budget `transazioniAnalisi`/`ricorrentiAnalisi`/`contiAnalisi` (importi alla tua quota); lista movimenti e saldi restano reali |
| `src/utils/mutuo.js` + `Detrazione730Banner.jsx` + `MutuoVsPacCard.jsx` | Interessi per anno solare e rimborso 730 stimato (19%, tetto 4.000 € diviso per quota di intestazione `mutuo_config.quotaDetrazione`); confronto "continuo il PAC" vs "PAC sul mutuo" a pari esborso fino all'ultima rata, con rendimento di pareggio |
| `src/utils/collezione.js` + `RivalutaSerieModal.jsx` | Collezione: link di ricerca prezzo già compilati (Cardmarket per gioco riconosciuto, eBay solo venduti, Google), "Rivaluta in serie" un oggetto alla volta dal più vecchio; "Invariato" registra comunque una valutazione nello storico. Nessuna API a pagamento. `serieValoreCollezione` + `GraficoCollezione.jsx` (lazy): valore a fine mese vs speso |
| `public/icon.svg` | Sorgente unica dell'icona: i PNG si rigenerano con lo script della skill (sezione icone) |

Le etichette di viaggi ed eventi sono già i `#tag` nella nota, filtrabili dalla Home: non creare un secondo sistema.

Le schede restano "guscio": stato (che sopravvive al cambio di vista) e azioni; ogni vista o sezione è un componente con le sole prop che usa e con i calcoli che servono solo a lei. Una nuova sezione grande va in un file a parte nella cartella della scheda, non dentro la scheda.

## Regole del dominio (non ovvie)
- `conti.saldo_iniziale` è in realtà il **saldo attuale**: ogni movimento lo modifica.
- **Giroconto** = due transazioni con `categoria_id = null` (stessa data, importi opposti, conti diversi).
  **Versamento obiettivo** = una transazione senza categoria con nota `Versamento: <nome obiettivo>`
  (l'eliminazione dalla Dashboard usa quella nota per stornare l'obiettivo). Le transazioni senza
  categoria sono escluse dalle statistiche di spesa.
  **Entrate sul conto cointestato**: giroconto (senza categoria) = versamento dell'utente; ogni altra entrata
  (con categoria, o dal pulsante con nota `Versamento di <nome>`) = versamento del/della partner (`isEntrataPartner`),
  esclusa dalle statistiche dell'utente.
- **Conto cointestato**: patrimonio, liquidità, statistiche, budget e report contano solo la quota
  dell'utente (`utils/cointestato.js`); i calcoli usano le viste `*Analisi` di App, mai `transazioni` grezze.
- Importi: negativi = uscite, positivi = entrate. Sempre in **EUR** nel DB (valuta estera → nota `[12.00 USD] …`).
- Prezzi ETF in `prezziLive` sono **già convertiti in EUR**; `valuteLive` contiene la valuta originale (solo per badge).
- Vendita ETF: lotto con `quantita_comprata` e `importo_investito` negativi; il capitale si riduce al **costo (PMC)**, non al ricavo.
- Frequenze ricorrenti: `Mensile | Trimestrale | Semestrale | Annuale`. Mai `setMonth` diretto: usa `avanzaScadenza`.
  Per confronti mensili usa `importoMensile(spesa)`.
- Supabase restituisce max 1000 righe: per le transazioni usa `fetchTutteTransazioni()` (App.jsx, paginato).
- Smart Rebalancing: parte dal **PAC reale per ETF** (automazioni con `etf_collegato_id`, via `importoMensile`);
  Gemini compila i pesi target della board (con "Ripristina i miei") e propone la nuova divisione mensile.
- Righe annidate (`movimenti_etf`, `storico_valori_fisici`) arrivano **non ordinate**.

## Regole tecniche obbligatorie
1. **Scritture di denaro** (transazioni, saldi, obiettivi, lotti ETF) solo tramite `utils/operazioni.js`:
   `registraMovimenti`, `registraOAccoda` (nuove operazioni utente, supporta offline), `eliminaMovimenti`,
   `modificaTransazione`, `processaScadenza`. Mai `update({ saldo_iniziale: saldoInMemoria + x })`.
   Le funzioni ritornano una patch: passala a `onPatch(patch)` (prop da App) invece di ricaricare tutto.
2. **Preferenze sincronizzabili** (elenco `CHIAVI_SINCRONIZZATE`): scrivere con `salvaImpostazione(chiave, valore)`,
   mai `localStorage.setItem`. Non sincronizzare dati del dispositivo (PIN, biometria, blocco automatico, ultimo conto).
   La chiave Gemini invece È sincronizzata (scelta dell'utente; la riga è protetta da RLS).
3. **Recharts** (~430 KB) solo in componenti caricati con `React.lazy`. Tutti i tab tranne la Dashboard sono lazy
   (precaricati in `requestIdleCallback` da App): non importarli in modo statico. Verifica dopo la build che
   `dist/index.html` precarichi solo `vendor-react`, `vendor-supabase`, `vendor-icons`.
4. Nuove funzioni SQL: in un **nuovo** file `supabase/migrations/AAAAMMGG_descrizione.sql`, idempotente
   (`create or replace`, `if not exists`), `security invoker`, `grant … to authenticated`. Il client deve
   continuare a funzionare se la migrazione non è ancora stata eseguita (fallback come in `operazioni.js`).
5. Modali: sempre dentro `<Pannello onSfondo={onClose}>` (`components/Pannello.jsx`: velo `bg-black/75`, portale in `document.body`,
   pagina sotto bloccata), con il pannello come unico figlio (`rounded-t-3xl md:rounded-3xl p-6 max-h-[92vh] overflow-y-auto overscroll-contain
   animate-in slide-in-from-bottom`) e `<ManigliaFoglio onClose={…} />` come primo figlio del pannello; chiusura con Esc. Mai un `fixed inset-0`
   scritto a mano, mai `backdrop-blur` sul velo, mai pannelli che entrano in trasparenza. Animazioni in `src/index.css` (il plugin
   tailwindcss-animate NON è installato). Selettori sopra a un modale: `sopra` (`z-[60]`). Toast `z-[70]`, app in secondo piano `z-[90]`, PIN `z-[100]`.
   Mai `transform` né `filter` sul wrapper dei tab o dell'app (romperebbero i `position: fixed`).
6. Ogni `useMemo`/`useCallback` deve avere dipendenze complete: un bug storico era un filtro non reattivo.
7. **Fine riga**: il repository usa CRLF nei file sorgente (`git ls-files --eol`). Dopo modifiche con
   `sed`/script controlla che il diff non mostri file interi cambiati.
8. Lavora su un branch, mai direttamente su `main` (Vercel pubblica `main` in produzione).

## Preferenze dell'utente
- **Costo zero**: nessun servizio a pagamento o con fatturazione attiva, neanche pochi centesimi. Se una funzione non ha un piano gratuito sufficiente, dillo subito e proponi solo alternative gratuite.
- **Fluidità prima dell'estetica**: animazioni brevi come quelle esistenti, nessun effetto decorativo in più.
- **Poche cose a schermo**: una funzione nuova entra come riga o pulsante che apre un pannello lazy, non come altra card; dettagli e note vanno in `<details>` chiusi; se si aggiunge, si toglie qualcosa.
- **Dettagli di stile**: importi solo con `formatCurrency`/`formatEuroIntero` (punto delle migliaia, € mai a capo), decimali con la virgola, solo iniziale maiuscola nelle etichette, niente emoji né punti esclamativi nell'interfaccia, testo mai sotto 11px, pulsante principale sempre indaco (`bg-blue-600`).
- **Stile attuale confermato** (neutri quasi grigi + lavanda, colore con significato): interfacce colorate e "piene", non piatte. Solo ritocchi dentro questo stile; niente redesign se non lo chiede l'utente.
- **Flusso**: branch → push → l'utente prova l'anteprima Vercel da iPhone → merge su `main` solo con un ok esplicito per quel branch → cancella il branch unito, in locale e sul remoto. Chiudi ogni consegna con il link di anteprima e le azioni manuali (SQL su Supabase, variabili su Vercel).

## Sessioni dal telefono (Claude Code cloud)
- Ogni sessione parte da un clone pulito: ciò che non è nel repository (memoria e skill del PC, `.env`) non c'è. Regole e preferenze durature vanno scritte qui, non solo nella memoria locale.
- `.claude/settings.json` → `.claude/cloud/prepara.mjs` installa skill esterne e dipendenze a inizio sessione (sul PC non fa nulla).
- Skill esterne: `apple-design`, `frontend-design`, `unslop`, `web-design-guidelines`, `find-skills`, scaricate in `.claude/skills/` da `installa-skill.mjs` a versione bloccata (`skill-esterne.json`). Se ne manca una: `node .claude/cloud/installa-skill.mjs .claude/skills`. Per aggiungerne o aggiornarne una: `genera-elenco.mjs` (dal PC) + `.gitignore`. Non vanno mai committate: il repository è pubblico e contengono testi di terzi.
- Il repository è **pubblico**: mai dati personali, importi reali o chiavi nel codice, nei test e nei commit.
- `gh pr` non funziona nel cloud (GraphQL bloccato): usa gli strumenti GitHub integrati o `gh api`. I branch remoti non si possono cancellare da lì: ricordalo all'utente.

## Chiavi localStorage
`finance_app_pin_hash`, `_autolock`, `_biometric_id`, `_last_conto`, `_hint_swipe` (locali) ·
`_mutuo_config`, `_monthly_salary`, `_monthly_hours`, `_hourly_rate`, `_budget_categorie`, `_etf_targets`, `_gemini_api_key`, `_colori_conti`, `_ultimo_backup`, `_conti_cointestati`, `_divisione_mutuo`, `_scadenze_irregolari`, `_bollette`, `_fondo_pensione`, `_straordinari`, `_storico_patrimonio`, `_interessi`, `_abbonamenti_ignorati`, `_cuscinetto`, `_auto`, `_obiettivi_date`, `_insolite_viste`, `_budget_riporto` (sincronizzate) ·
`_coda_offline` (operazioni da inviare), `_errori_in_coda` (errori da inviare), `_impostazioni_meta`, `_tassi_live`, `_ai_checkup`, `_ai_rebalancing`, `_ai_indipendenza`, `_report_mensili`, `_report_annuali`, `_commento_settimana`, `_report_visto`, `nascondiDati`.
