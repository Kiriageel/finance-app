# FinanceApp

Applicazione web / PWA di finanza personale progettata per monitorare in un unico punto patrimonio netto, conti correnti, movimenti e giroconti, portafoglio ETF e collezionismo, con supporto a importazione/esportazione JSON di backup e gestione del codice in locale tramite Git e Visual Studio Code[cite: 1, 2, 3].

---

## Obiettivi del progetto

* Centralizzare la visione del patrimonio netto e delle sue principali macro-componenti (liquidità, portafoglio ETF/finanza, collezionismo)[cite: 2, 3].
* Tracciare operazioni quotidiane, trasferimenti interni/giroconti, spese ricorrenti e obiettivi di risparmio[cite: 1, 2, 3].
* Mantenere uno storico portatile dei dati tramite backup/ripristino in formato JSON (`FinanceBackup.json`)[cite: 1].
* Supportare uno sviluppo e una manutenzione ordinata in ambiente locale con Git Bash e VS Code, con eventuale sincronizzazione verso repository GitHub.

---

## Moduli e aree funzionali

* **Dashboard:** vista d'insieme su patrimonio netto, ripartizione tra liquidità, collezioni e finanza (ETF), ricerca rapida e elenco delle ultime transazioni[cite: 2, 4].
* **I Miei Conti:** gestione dei conti e dei relativi saldi/movimenti (es. conti bancari, liquidità, giroconti tra conti)[cite: 2, 4].
* **Statistiche:** analisi e lettura aggregata dei flussi e dell'andamento economico[cite: 2].
* **Portafoglio & Obiettivi:** articolato in tre sezioni principali[cite: 3]:
  * **ETF & Finanza:** monitoraggio del capitale investito, valore corrente di mercato, profitto/perdita, prezzo medio di carico (PMC), quotazioni salvate/live e aggiornamento quotazioni (es. Yahoo Finance)[cite: 3].
  * **Collezionismo:** tracciamento del valore degli oggetti/asset fisici e del relativo storico valori[cite: 1, 3].
  * **Obiettivi:** definizione e monitoraggio degli obiettivi finanziari[cite: 1, 3].
* **Impostazioni & Backup:** gestione configurazioni, account e importazione/esportazione dei dati in JSON[cite: 1, 2].

---

## Modello dati e entità principali

La struttura dati dell'applicazione ruota attorno alle seguenti entità principali (riflesse anche nel backup JSON e nello schema relazionale):

* **Utente e autenticazione:** identità dell'utente associata ai record personali (`user_id`)[cite: 1].
* **Conti e transazioni:** `conti`, `transazioni`, `categorie`, `spese_ricorrenti`[cite: 1].
* **Investimenti finanziari (ETF):** `investimenti_finanziari`, `categorie_investimento`, `movimenti_etf` (con informazioni su importo investito, prezzo eseguito, quantità, PMC e quotazioni)[cite: 1, 3].
* **Collezionismo e asset fisici:** `investimenti_fisici`, `storico_valori_fisici`[cite: 1].
* **Pianificazione:** `obiettivi`[cite: 1].

---

## Scelte progettuali e note tecniche

* **Coerenza del calcolo ETF:** il profitto del portafoglio ETF dipende dal confronto tra capitale investito (PMC / movimenti) e valore corrente (quotazione `Live` vs quotazione salvata/`Quote`); eventuali differenze di allineamento tra dispositivi possono emergere quando le quotazioni o la cache non sono aggiornate allo stesso istante[cite: 3].
* **Portabilità dei dati:** l'uso di un formato di backup JSON strutturato (`FinanceBackup.json`) consente di mantenere una copia leggibile e ripristinabile dell'intero stato applicativo indipendentemente dall'ambiente di esecuzione[cite: 1].
* **Workflow locale:** il progetto è predisposto per essere lavorato in locale all'interno di una cartella dedicata (es. `C:\Progetti`), con terminale Git Bash integrato in VS Code e controllo versione tramite Git.

---

## Struttura della cartella locale (indicativa)

```text
FinanceApp/
├── README.md          # Documentazione progettuale
├── src/               # Codice sorgente dell'interfaccia e logica applicativa
├── public/            # Asset statici e configurazione PWA
└── package.json       # Dipendenze e script del progetto