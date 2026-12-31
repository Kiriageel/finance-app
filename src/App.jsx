import React, { useState, useEffect, useMemo, useRef, useCallback, lazy, Suspense } from 'react';
import { supabase } from './supabaseClient';
import {
  Home, Landmark, PieChart as PieIcon, Briefcase, Settings, Plus,
  RefreshCw, LogOut, Check, AlertCircle, WifiOff
} from 'lucide-react';
import PullToRefreshIndicator from './components/PullToRefreshIndicator';
import { fetchYahooPrice } from './utils/yahoo';
import { assertOk } from './utils/db';
import { avanzaScadenza } from './utils/date';
import { movimentiScadenza, anticipabile } from './utils/automazioni';
import { processaScadenza, svuotaCoda, leggiCoda, patchCoda, pagaBolletta, registraMovimenti } from './utils/operazioni';
import { CHIAVE_INTERESSI, leggiConfigInteressi, contiConInteressiDovuti, accreditaInteressi, scaricaTassiBCE } from './utils/interessi';
import { leggiConfigBollette, bolletteDaAddebitare, movimentoBolletta } from './utils/bollette';
import { riepilogoETF } from './utils/etf';
import { salvaSnapshot, leggiSnapshot, cancellaSnapshot } from './utils/cacheLocale';
import { assegnaColoriCategorie } from './utils/aspetto';
import { sincronizzaImpostazioni, salvaImpostazione, getStatoSincronizzazione } from './utils/impostazioni';
import { aggiornaFotografie, leggiFotografie, CHIAVE_FOTOGRAFIE } from './utils/cruscotto';
import { aggiornaTassi, convertiInEUR } from './utils/valute';
import AuthScreen from './components/AuthScreen';
import PinLockScreen from './components/PinLockScreen';
import ErrorBoundary from './components/ErrorBoundary';
import DashboardTab from './components/DashboardTab';
import AggiungiTransazioneModal from './components/AggiungiTransazioneModal';
import { avvisiBudget } from './utils/budget';
import { leggiCointestati, saldoPersonale, transazioniPersonali, ricorrentiPersonali } from './utils/cointestato';
import { salvaBackup } from './utils/backup';

// Tutti i tab tranne la Dashboard vengono caricati solo quando servono (e precaricati
// in background appena il browser è libero): l'avvio dell'app resta leggero.
// Dopo un nuovo deploy i chunk con l'hash vecchio non esistono più: se il caricamento fallisce
// ricarichiamo la pagina UNA volta per prendere la versione aggiornata.
const conRicaricaSeObsoleto = (loader) => () =>
  loader()
    .then(mod => { sessionStorage.removeItem('finance_app_chunk_reload'); return mod; })
    .catch(err => {
      if (navigator.onLine && !sessionStorage.getItem('finance_app_chunk_reload')) {
        sessionStorage.setItem('finance_app_chunk_reload', '1');
        window.location.reload();
        return new Promise(() => {});
      }
      throw err;
    });
const importStatistiche = conRicaricaSeObsoleto(() => import('./components/StatisticheTab'));
const importImpostazioni = conRicaricaSeObsoleto(() => import('./components/ImpostazioniTab'));
const StatisticheTab = lazy(importStatistiche);
const ReportMensileModal = lazy(conRicaricaSeObsoleto(() => import('./components/ReportMensileModal')));
const SettimanaModal = lazy(conRicaricaSeObsoleto(() => import('./components/SettimanaModal')));
const ImpostazioniTab = lazy(importImpostazioni);
const ContiTab = lazy(conRicaricaSeObsoleto(() => import('./components/ContiTab')));
const InvestimentiTab = lazy(conRicaricaSeObsoleto(() => import('./components/InvestimentiTab')));

const TABS = [
  { id: 'dashboard', label: 'Dashboard', short: 'Home', icon: Home },
  { id: 'conti', label: 'Conti', short: 'Conti', icon: Landmark },
  { id: 'statistiche', label: 'Analisi', short: 'Analisi', icon: PieIcon },
  { id: 'investimenti', label: 'Portafoglio e obiettivi', short: 'Portafoglio', icon: Briefcase },
  { id: 'impostazioni', label: 'Impostazioni e backup', short: 'Altro', icon: Settings },
];

const PREZZI_TTL_MS = 60 * 1000;
const PAGE_SIZE = 1000;

// Supabase restituisce al massimo 1000 righe per richiesta: oltre questa soglia
// le transazioni più vecchie sparivano da saldi, statistiche ed export di backup.
async function fetchTutteTransazioni() {
  let tutte = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const rows = assertOk(
      await supabase
        .from('transazioni')
        .select('*')
        .order('data', { ascending: false })
        .order('created_at', { ascending: false })
        .order('id')
        .range(from, from + PAGE_SIZE - 1)
    ) || [];
    tutte = tutte.concat(rows);
    if (rows.length < PAGE_SIZE) break;
  }
  return tutte;
}

// Ordinamento identico alla query: data desc, created_at desc
function ordinaTransazioni(lista) {
  return lista.sort((a, b) => {
    const d = new Date(b.data) - new Date(a.data);
    if (d !== 0) return d;
    return new Date(b.created_at || 0) - new Date(a.created_at || 0);
  });
}

// Caricatori per tabella: dopo un salvataggio si rileggono SOLO le tabelle toccate
const CARICATORI = {
  conti: () => supabase.from('conti').select('*').order('created_at'),
  categorie: () => supabase.from('categorie').select('*').order('nome'),
  categorie_investimento: () => supabase.from('categorie_investimento').select('*').order('nome'),
  investimenti_fisici: () => supabase.from('investimenti_fisici').select('*, storico_valori_fisici(*)').order('created_at', { ascending: false }),
  investimenti_finanziari: () => supabase.from('investimenti_finanziari').select('*, movimenti_etf(*)').order('created_at'),
  obiettivi: () => supabase.from('obiettivi').select('*').order('created_at'),
  spese_ricorrenti: () => supabase.from('spese_ricorrenti').select('*').order('created_at')
};

function TabFallback() {
  return (
    <div className="space-y-4 animate-pulse">
      <div className="h-8 w-48 rounded-xl bg-zinc-900" />
      <div className="h-40 rounded-3xl bg-zinc-900" />
      <div className="h-64 rounded-3xl bg-zinc-900" />
    </div>
  );
}

export default function App() {
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [isLocked, setIsLocked] = useState(() => Boolean(localStorage.getItem('finance_app_pin_hash')));
  const [isAppHidden, setIsAppHidden] = useState(false);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));

  const [activeTab, setActiveTab] = useState(() => {
    const tabParam = new URLSearchParams(window.location.search).get('tab');
    return TABS.some(t => t.id === tabParam) ? tabParam : 'dashboard';
  });
  const [showAddTx, setShowAddTx] = useState(
    () => new URLSearchParams(window.location.search).get('action') === 'nuova_spesa'
  );
  // Tipo con cui si apre il pannello "+" (0 normale, 1 giroconto, 2 obiettivo): le azioni rapide della Dashboard lo scelgono
  const [tipoNuovaOp, setTipoNuovaOp] = useState(0);
  const apriNuovaOperazione = useCallback((tipo = 0) => { setTipoNuovaOp(tipo); setShowAddTx(true); }, []);
  const [nascondiDati, setNascondiDati] = useState(() => localStorage.getItem('nascondiDati') === 'true');
  // Report mensile aperto: 'YYYY-MM' (anche da notifica: /?report=2026-11) oppure null
  const [reportAperto, setReportAperto] = useState(() => {
    const r = new URLSearchParams(window.location.search).get('report');
    return /^\d{4}-\d{2}$/.test(r || '') ? r : null;
  });
  // "La tua settimana": da Analisi → Riepilogo o dalla notifica della domenica (/?settimana=1)
  const [settimanaAperta, setSettimanaAperta] = useState(() => new URLSearchParams(window.location.search).get('settimana') === '1');
  const chiudiSettimana = useCallback(() => setSettimanaAperta(false), []);

  const [conti, setConti] = useState([]);
  const [categorie, setCategorie] = useState([]);
  // Colori delle categorie (famiglia per tema, tonalità distinte): calcolati prima di disegnare i figli
  useMemo(() => assegnaColoriCategorie(categorie), [categorie]);
  const [transazioni, setTransazioni] = useState([]);
  const [categorieInv, setCategorieInv] = useState([]);
  const [invFisici, setInvFisici] = useState([]);
  const [invFinanziari, setInvFinanziari] = useState([]);
  const [obiettivi, setObiettivi] = useState([]);
  const [speseRicorrenti, setSpeseRicorrenti] = useState([]);
  const [prezziLive, setPrezziLive] = useState({});
  const [valuteLive, setValuteLive] = useState({});
  const [loadingData, setLoadingData] = useState(false);
  const [primoCaricamento, setPrimoCaricamento] = useState(true);

  const [toast, setToast] = useState(null);
  const [operazioniInCoda, setOperazioniInCoda] = useState(() => leggiCoda().length);
  const [datiDaCache, setDatiDaCache] = useState(false);
  // Incrementato quando le impostazioni arrivano da un altro dispositivo: rimonta i tab
  const [versioneImpostazioni, setVersioneImpostazioni] = useState(0);
  // Conti cointestati { contoId: { quota, partner } }: patrimonio e statistiche contano solo la tua quota
  const [cointestati, setCointestati] = useState(leggiCointestati);

  const automazioniRunningRef = useRef(false);
  // Bollette lette dalle email (tabella opzionale: se la migrazione manca l'app continua come prima)
  const [bollette, setBollette] = useState([]);
  const [statoBollette, setStatoBollette] = useState('sconosciuto'); // 'attiva' | 'mancante' | 'errore'
  const bolletteRunningRef = useRef(false);
  const interessiRef = useRef({ inCorso: false, riprovaDopo: 0 });
  // Buste paga lette dalle email in attesa di conferma (tabella opzionale: senza migrazione resta vuota)
  const [bustePaga, setBustePaga] = useState([]);
  const caricaTuttoRef = useRef(null);
  const loadedUserIdRef = useRef(null);
  const toastTimerRef = useRef(null);
  const invFinanziariRef = useRef([]);
  const prezziFetchRef = useRef({ at: 0, key: '' });
  const datiServerRef = useRef(false);      // true dopo il primo caricamento riuscito dal server
  const syncTimerRef = useRef(null);
  const tabelleDaSincronizzareRef = useRef(new Set());
  const ultimaSyncImpostazioniRef = useRef(0);

  useEffect(() => {
    function onOnline() { setIsOnline(true); }
    function onOffline() { setIsOnline(false); }
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    function handleVisibility() {
      if (document.visibilityState === 'hidden') {
        setIsAppHidden(true);
        const auto = localStorage.getItem('finance_app_autolock') !== 'false';
        const hasPin = Boolean(localStorage.getItem('finance_app_pin_hash'));
        if (hasPin && auto) setIsLocked(true);
      } else {
        setIsAppHidden(false);
      }
    }
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  useEffect(() => {
    localStorage.setItem('nascondiDati', nascondiDati);
  }, [nascondiDati]);

  // Al cambio tab si riparte dall'alto (evita di "atterrare" a metà pagina)
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [activeTab]);

  const notify = useCallback((msg, type = 'success') => {
    clearTimeout(toastTimerRef.current);
    setToast({ msg, type, id: Date.now() });
    toastTimerRef.current = setTimeout(() => setToast(null), type === 'error' ? 5000 : 3000);
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setAuthLoading(false);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (!nextSession) loadedUserIdRef.current = null;
    });
    return () => subscription.unsubscribe();
  }, []);

  const aggiornaPrezziETF = useCallback(async (listaETF, { force = false } = {}) => {
    const lista = listaETF || invFinanziariRef.current;
    const simboli = [...new Set(lista.map(e => e.simbolo).filter(Boolean))];
    if (simboli.length === 0) return;

    // Evita di interrogare Yahoo ad ogni salvataggio: i prezzi restano validi per 60s
    const key = simboli.slice().sort().join('|');
    const { at, key: lastKey } = prezziFetchRef.current;
    if (!force && key === lastKey && Date.now() - at < PREZZI_TTL_MS) return;
    prezziFetchRef.current = { at: Date.now(), key };

    const risultati = await Promise.all(simboli.map(async s => [s, await fetchYahooPrice(s)]));
    // I prezzi vengono SEMPRE convertiti in EUR: capitale versato e PMC sono in euro,
    // un ETF quotato in USD (o in pence a Londra) altrimenti falserebbe valore e rendimento.
    await aggiornaTassi(risultati.map(([, r]) => r?.currency).filter(Boolean));
    const nuoviPrezzi = {};
    const nuoveValute = {};
    for (const [simbolo, res] of risultati) {
      if (res && res.price > 0) {
        const inEur = convertiInEUR(res.price, res.currency);
        if (!(inEur > 0)) continue; // valuta sconosciuta: meglio l'ultimo prezzo eseguito che un valore errato
        nuoviPrezzi[simbolo] = inEur;
        if (res.currency) nuoveValute[simbolo] = res.currency;
      }
    }
    setPrezziLive(prev => ({ ...prev, ...nuoviPrezzi }));
    setValuteLive(prev => ({ ...prev, ...nuoveValute }));
  }, []);

  // Applica allo stato locale la "patch" prodotta da utils/operazioni (UI istantanea, senza ricaricare)
  const applicaPatch = useCallback((patch) => {
    if (!patch) return;
    const { transazioniAggiunte = [], transazioniRimosse = [], transazioniModificate = [], deltaConti = {}, deltaObiettivi = {} } = patch;

    if (transazioniAggiunte.length || transazioniRimosse.length || transazioniModificate.length) {
      setTransazioni(prev => {
        const rimosse = new Set([...transazioniRimosse, ...transazioniAggiunte.map(t => t.id)]);
        const modificate = new Map(transazioniModificate.map(t => [t.id, t]));
        const adesso = new Date().toISOString();
        const base = prev
          .filter(t => !rimosse.has(t.id))
          .map(t => (modificate.has(t.id) ? { ...t, ...modificate.get(t.id) } : t));
        return ordinaTransazioni([...base, ...transazioniAggiunte.map(t => ({ created_at: adesso, ...t }))]);
      });
    }
    if (Object.keys(deltaConti).length) {
      setConti(prev => prev.map(c => (deltaConti[c.id]
        ? { ...c, saldo_iniziale: Math.round((Number(c.saldo_iniziale || 0) + deltaConti[c.id]) * 100) / 100 }
        : c)));
    }
    if (Object.keys(deltaObiettivi).length) {
      setObiettivi(prev => prev.map(o => (deltaObiettivi[o.id]
        ? { ...o, importo_attuale: Math.max(0, Number(o.importo_attuale || 0) + deltaObiettivi[o.id]) }
        : o)));
    }
  }, []);

  // Rilegge dal server solo le tabelle indicate (in background, senza spinner)
  const ricaricaTabelle = useCallback(async (tabelle) => {
    const elenco = [...new Set(tabelle)].filter(t => t === 'transazioni' || CARICATORI[t]);
    if (elenco.length === 0 || !navigator.onLine) return;
    try {
      const risultati = await Promise.all(elenco.map(async t => [t, t === 'transazioni' ? await fetchTutteTransazioni() : assertOk(await CARICATORI[t]()) || []]));
      for (const [t, righe] of risultati) {
        if (t === 'conti') setConti(righe);
        else if (t === 'categorie') setCategorie(righe);
        else if (t === 'categorie_investimento') setCategorieInv(righe);
        else if (t === 'investimenti_fisici') setInvFisici(righe);
        else if (t === 'obiettivi') setObiettivi(righe);
        else if (t === 'spese_ricorrenti') setSpeseRicorrenti(righe);
        else if (t === 'investimenti_finanziari') { setInvFinanziari(righe); invFinanziariRef.current = righe; }
        else if (t === 'transazioni') {
          // Le operazioni ancora in coda offline restano visibili sopra ai dati del server
          const inCoda = patchCoda().flatMap(p => p.transazioniAggiunte);
          setTransazioni(inCoda.length ? ordinaTransazioni([...righe, ...inCoda]) : righe);
        }
      }
    } catch (err) {
      console.warn('[sync] riallineamento non riuscito', err);
    }
  }, []);

  /**
   * Da chiamare dopo un salvataggio: applica subito la patch e riallinea in background
   * le tabelle coinvolte (raggruppando salvataggi ravvicinati in una sola richiesta).
   */
  // Ultimi dati letti da onPatch (ref: onPatch resta stabile e non fa rirenderizzare i figli memo)
  const datiPerAvvisiRef = useRef({ transazioni: [], categorie: [], cointestati: {} });
  datiPerAvvisiRef.current = { transazioni, categorie, cointestati };
  const avvisoBudgetTimerRef = useRef(null);

  const onPatch = useCallback((patch) => {
    if (!patch) return;
    // Avviso budget in tempo reale: soglie 80% / 100% superate dai movimenti appena aggiunti
    if (patch.transazioniAggiunte?.length) {
      // Budget sulla tua parte: i movimenti del conto cointestato pesano per la tua quota
      const { transazioni: tutte, categorie: cats, cointestati: coint } = datiPerAvvisiRef.current;
      const avvisi = avvisiBudget({
        transazioni: transazioniPersonali(tutte, coint),
        categorie: cats,
        aggiunte: transazioniPersonali(patch.transazioniAggiunte, coint)
      });
      if (avvisi.length) {
        const a = avvisi.sort((x, y) => y.percentuale - x.percentuale)[0];
        const testo = a.soglia >= 100
          ? `Budget ${a.nome} superato: ${a.percentuale}% del limite mensile.`
          : `Budget ${a.nome}: ${a.percentuale}% del limite, restano ${Math.max(0, a.limite - a.speso).toLocaleString('it-IT', { style: 'currency', currency: 'EUR' })} questo mese.`;
        // Dopo la conferma "Operazione salvata", per non sovrascriverla subito
        clearTimeout(avvisoBudgetTimerRef.current);
        avvisoBudgetTimerRef.current = setTimeout(() => {
          navigator.vibrate?.([12, 60, 12]);
          notify(testo + (avvisi.length > 1 ? ` (e altre ${avvisi.length - 1})` : ''), 'error');
        }, 1200);
      }
    }
    applicaPatch(patch);
    (patch.tabelle || []).forEach(t => {
      // Con le funzioni RPC le transazioni restituite sono già quelle del server: non serve rileggerle
      if (t !== 'transazioni' || patch.ricaricaTransazioni) tabelleDaSincronizzareRef.current.add(t);
    });
    clearTimeout(syncTimerRef.current);
    syncTimerRef.current = setTimeout(() => {
      const tabelle = [...tabelleDaSincronizzareRef.current];
      tabelleDaSincronizzareRef.current.clear();
      ricaricaTabelle(tabelle);
    }, 800);
  }, [applicaPatch, ricaricaTabelle, notify]);

  // Invia le operazioni inserite offline. Ritorna true se ne ha inviate.
  const inviaCoda = useCallback(async () => {
    if (leggiCoda().length === 0 || !navigator.onLine) {
      setOperazioniInCoda(leggiCoda().length);
      return false;
    }
    const { inviate, scartate, rimaste } = await svuotaCoda();
    setOperazioniInCoda(rimaste);
    if (scartate.length) {
      notify(`${scartate.length} operazion${scartate.length === 1 ? 'e offline non valida è stata scartata' : 'i offline non valide sono state scartate'}: ${scartate[0].errore}`, 'error');
    } else if (inviate) {
      notify(`${inviate} operazion${inviate === 1 ? 'e salvata' : 'i salvate'} offline sincronizzat${inviate === 1 ? 'a' : 'e'}`);
    }
    return inviate > 0 || scartate.length > 0;
  }, [notify]);

  // Buste paga arrivate dalle email e non ancora confermate (le registra l'utente dalla Dashboard)
  const caricaBustePaga = useCallback(async () => {
    const res = await supabase.from('buste_paga').select('*').is('registrata_il', null).eq('ignorata', false).order('mese');
    if (res.error) {
      const mancante = ['42P01', 'PGRST205'].includes(res.error.code) || /does not exist|could not find the table/i.test(res.error.message || '');
      if (!mancante) console.warn('[buste paga]', res.error.message);
      setBustePaga([]);
      return;
    }
    setBustePaga(res.data || []);
  }, []);

  // Carica le bollette e, all'avvio, registra quelle domiciliate arrivate a scadenza
  // (paga_bolletta: prenotazione + movimento in un'unica transazione, niente doppioni tra dispositivi).
  const caricaBollette = useCallback(async (contiList, addebita = false) => {
    const res = await supabase.from('bollette').select('*').order('scadenza', { ascending: false }).limit(500);
    if (res.error) {
      const mancante = ['42P01', 'PGRST205'].includes(res.error.code) || /does not exist|could not find the table/i.test(res.error.message || '');
      setStatoBollette(mancante ? 'mancante' : 'errore');
      if (!mancante) console.warn('[bollette]', res.error.message);
      return;
    }
    const lista = res.data || [];
    setBollette(lista);
    setStatoBollette('attiva');
    if (!addebita || bolletteRunningRef.current || !navigator.onLine) return;
    const config = leggiConfigBollette();
    const daFare = bolletteDaAddebitare(lista);
    if (!daFare.length || !config.conto_id) return;

    bolletteRunningRef.current = true;
    let registrate = 0;
    let totale = 0;
    try {
      for (const b of daFare) {
        const tx = movimentoBolletta(b, config, contiList);
        if (!tx) break;
        const { eseguita } = await pagaBolletta(b.id, [tx]);
        if (eseguita) { registrate++; totale += Number(b.importo); }
      }
    } catch (err) {
      console.error(err);
      notify(err.message || 'Errore nella registrazione delle bollette', 'error');
    } finally {
      bolletteRunningRef.current = false;
    }
    if (registrate) {
      notify(`${registrate === 1 ? 'Bolletta domiciliata registrata' : `${registrate} bollette domiciliate registrate`}: ${totale.toFixed(2).replace('.', ',')} €`);
      await caricaTuttoRef.current?.(false);
    }
  }, [notify]);

  const caricaTutto = useCallback(async (eseguiAutomazioni = false) => {
    setLoadingData(true);
    try {
      // Prima le operazioni salvate offline, così i dati riletti le includono già
      await inviaCoda();

      const [
        resConti, resCat, txData, resCatInv, resFisici, resETF, resOb, resSpese
      ] = await Promise.all([
        CARICATORI.conti(),
        CARICATORI.categorie(),
        fetchTutteTransazioni(),
        CARICATORI.categorie_investimento(),
        CARICATORI.investimenti_fisici(),
        CARICATORI.investimenti_finanziari(),
        CARICATORI.obiettivi(),
        CARICATORI.spese_ricorrenti()
      ]);

      const contiData = assertOk(resConti) || [];
      const etfData = assertOk(resETF) || [];
      const obData = assertOk(resOb) || [];
      const speseData = assertOk(resSpese) || [];
      const inCoda = patchCoda();

      setConti(contiData);
      setCategorie(assertOk(resCat) || []);
      setTransazioni(inCoda.length ? ordinaTransazioni([...txData, ...inCoda.flatMap(p => p.transazioniAggiunte)]) : txData);
      setCategorieInv(assertOk(resCatInv) || []);
      setInvFisici(assertOk(resFisici) || []);
      setInvFinanziari(etfData);
      invFinanziariRef.current = etfData;
      setObiettivi(obData);
      setSpeseRicorrenti(speseData);
      inCoda.forEach(p => applicaPatch({ deltaConti: p.deltaConti, deltaObiettivi: p.deltaObiettivi }));
      datiServerRef.current = true;
      setDatiDaCache(false);

      aggiornaPrezziETF(etfData);
      caricaBollette(contiData, eseguiAutomazioni).catch(err => console.warn('[bollette]', err));
      caricaBustePaga().catch(err => console.warn('[buste paga]', err));

      if (eseguiAutomazioni && speseData.length > 0 && !automazioniRunningRef.current) {
        await processaSpeseRicorrenti(speseData, contiData, etfData, obData);
      }
    } catch (err) {
      console.error(err);
      if (!navigator.onLine && datiServerRef.current === false) {
        notify('Sei offline: vengono mostrati gli ultimi dati salvati sul dispositivo.', 'error');
      } else {
        notify(err.message || 'Errore nel caricamento dati', 'error');
      }
    } finally {
      setLoadingData(false);
      setPrimoCaricamento(false);
    }
    // processaSpeseRicorrenti è stabile (useCallback senza dipendenze)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aggiornaPrezziETF, notify, inviaCoda, applicaPatch, caricaBollette, caricaBustePaga]);
  useEffect(() => { caricaTuttoRef.current = caricaTutto; }, [caricaTutto]);
  const ricaricaBollette = useCallback(() => caricaBollette(conti, false), [caricaBollette, conti]);

  const processaSpeseRicorrenti = useCallback(async (speseList, contiList, etfList, obList) => {
    if (automazioniRunningRef.current) return;
    automazioniRunningRef.current = true;

    const oggi = new Date();
    let haAggiornato = false;
    let etfFallito = null;

    try {
      for (const spesa of speseList) {
        let scadenzaRaw = spesa.data_prossima_scadenza;
        let scadenza = new Date(scadenzaRaw);
        const importoAssoluto = Math.abs(Number(spesa.importo));
        if (!(importoAssoluto > 0)) continue;

        while (scadenza <= oggi) {
          const prossima = avanzaScadenza(scadenza, spesa.frequenza);
          if (!prossima) break;

          // PAC: verifica la quotazione PRIMA di addebitare, per non scalare soldi senza comprare quote
          const etfTarget = spesa.etf_collegato_id ? etfList.find(e => e.id === spesa.etf_collegato_id) : null;
          let prezzoEtf = null;
          if (etfTarget) {
            const quotazione = await fetchYahooPrice(etfTarget.simbolo);
            // Prezzo in EUR: l'importo del PAC è in euro (ETF in USD/GBp convertiti al cambio live)
            if (quotazione?.price > 0) await aggiornaTassi([quotazione.currency]);
            prezzoEtf = quotazione?.price > 0 ? convertiInEUR(quotazione.price, quotazione.currency) : null;
            if (!(prezzoEtf > 0)) {
              etfFallito = etfTarget.simbolo;
              break;
            }
          }

          // Prenotazione della scadenza + scrittura dei movimenti in UN'UNICA transazione DB
          // (compare-and-swap: se un altro dispositivo l'ha già processata non scrive nulla).
          const mov = movimentiScadenza(spesa, {
            dataISO: scadenza.toISOString(),
            obiettivi: obList,
            etf: etfTarget,
            prezzoEtf
          });

          const eseguita = await processaScadenza({
            spesaId: spesa.id,
            scadenzaAttesa: scadenzaRaw,
            prossima: prossima.toISOString(),
            ...mov
          });
          if (!eseguita) break;

          haAggiornato = true;
          scadenza = prossima;
          scadenzaRaw = prossima.toISOString();
        }
      }

      if (etfFallito) {
        notify(`Quotazione non disponibile per ${etfFallito}: PAC rimandato al prossimo accesso.`, 'error');
      } else if (haAggiornato) {
        notify('Automazioni scadute registrate');
      }
    } catch (err) {
      console.error(err);
      notify(err.message || 'Errore nelle automazioni ricorrenti', 'error');
    } finally {
      automazioniRunningRef.current = false;
    }

    if (haAggiornato) await caricaTutto(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notify]);

  // Esegue OGGI la prossima scadenza di un'automazione e la sposta al periodo successivo
  // (es. giroconto del 28 fatto prima). Stesso compare-and-swap dell'esecuzione automatica:
  // se nel frattempo un altro dispositivo l'ha già processata non registra nulla.
  const anticipaAutomazione = useCallback(async (spesa) => {
    if (automazioniRunningRef.current) {
      notify('Automazioni in corso: riprova tra qualche secondo.', 'error');
      return false;
    }
    if (!navigator.onLine) {
      notify('Serve la connessione per anticipare un\'automazione.', 'error');
      return false;
    }
    if (!anticipabile(spesa)) {
      notify('Questa scadenza è già passata: viene registrata in automatico.', 'error');
      return false;
    }
    const prossima = avanzaScadenza(new Date(spesa.data_prossima_scadenza), spesa.frequenza);
    if (!prossima) return false;

    automazioniRunningRef.current = true;
    try {
      const etfTarget = spesa.etf_collegato_id ? invFinanziari.find(e => e.id === spesa.etf_collegato_id) : null;
      let prezzoEtf = null;
      if (etfTarget) {
        const quotazione = await fetchYahooPrice(etfTarget.simbolo);
        if (quotazione?.price > 0) await aggiornaTassi([quotazione.currency]);
        prezzoEtf = quotazione?.price > 0 ? convertiInEUR(quotazione.price, quotazione.currency) : null;
        if (!(prezzoEtf > 0)) {
          notify(`Quotazione non disponibile per ${etfTarget.simbolo}: riprova più tardi.`, 'error');
          return false;
        }
      }
      const mov = movimentiScadenza(spesa, {
        dataISO: new Date().toISOString(),
        obiettivi,
        etf: etfTarget,
        prezzoEtf,
        anticipata: true
      });
      if (!mov) return false;
      const eseguita = await processaScadenza({
        spesaId: spesa.id,
        scadenzaAttesa: spesa.data_prossima_scadenza,
        prossima: prossima.toISOString(),
        ...mov
      });
      if (!eseguita) {
        notify('Scadenza già registrata da un altro dispositivo: dati aggiornati.', 'error');
      } else {
        notify(`"${spesa.nome}" registrato oggi: prossima scadenza ${prossima.toLocaleDateString('it-IT')}.`);
      }
      return eseguita;
    } catch (err) {
      console.error(err);
      notify(err.message || 'Errore nell\'anticipo dell\'automazione', 'error');
      return false;
    } finally {
      automazioniRunningRef.current = false;
      await caricaTutto(false);
    }
  }, [invFinanziari, obiettivi, notify, caricaTutto]);

  useEffect(() => {
    const uid = session?.user?.id;
    if (!uid) return;
    if (loadedUserIdRef.current === uid) return;
    loadedUserIdRef.current = uid;
    datiServerRef.current = false;

    // 1) Mostra subito l'ultima copia salvata sul dispositivo (avvio istantaneo / uso offline)
    leggiSnapshot(uid).then(rec => {
      if (!rec || datiServerRef.current || loadedUserIdRef.current !== uid) return;
      const d = rec.dati;
      const inCoda = patchCoda();
      setConti(d.conti || []);
      setCategorie(d.categorie || []);
      setTransazioni(ordinaTransazioni([...(d.transazioni || []), ...inCoda.flatMap(p => p.transazioniAggiunte)]));
      setCategorieInv(d.categorieInv || []);
      setInvFisici(d.invFisici || []);
      setInvFinanziari(d.invFinanziari || []);
      invFinanziariRef.current = d.invFinanziari || [];
      setObiettivi(d.obiettivi || []);
      setSpeseRicorrenti(d.speseRicorrenti || []);
      setPrezziLive(d.prezziLive || {});
      setValuteLive(d.valuteLive || {});
      inCoda.forEach(p => applicaPatch({ deltaConti: p.deltaConti, deltaObiettivi: p.deltaObiettivi }));
      setDatiDaCache(true);
      setPrimoCaricamento(false);
    });

    // 2) Impostazioni dal cloud (budget, mutuo, stipendio, pesi ETF) e poi 3) dati freschi dal server
    ultimaSyncImpostazioniRef.current = Date.now();
    sincronizzaImpostazioni()
      .catch(err => console.warn('[impostazioni] sync non riuscita', err));
    caricaTutto(true);
  }, [session?.user?.id, caricaTutto, applicaPatch]);

  // Salva una copia locale dei dati (debounce) dopo ogni caricamento/modifica confermata dal server
  useEffect(() => {
    const uid = session?.user?.id;
    if (!uid || !datiServerRef.current) return;
    const t = setTimeout(() => {
      salvaSnapshot(uid, {
        conti, categorie, categorieInv, invFisici, invFinanziari, obiettivi, speseRicorrenti, prezziLive, valuteLive,
        transazioni: transazioni.filter(tx => !tx._inAttesa)
      });
    }, 1500);
    return () => clearTimeout(t);
  }, [session?.user?.id, conti, categorie, transazioni, categorieInv, invFisici, invFinanziari, obiettivi, speseRicorrenti, prezziLive, valuteLive]);

  // Tornata la connessione: invia le operazioni offline e riallinea
  useEffect(() => {
    if (!isOnline || !session?.user?.id) return;
    inviaCoda().then(inviate => { if (inviate) ricaricaTabelle(['transazioni', 'conti', 'obiettivi', 'investimenti_finanziari']); });
  }, [isOnline, session?.user?.id, inviaCoda, ricaricaTabelle]);

  // Tocco su una notifica mentre l'app è già aperta: il service worker indica dove andare
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return undefined;
    const onMessaggio = (e) => {
      if (e.data?.tipo !== 'apri-url') return;
      const p = new URL(e.data.url, window.location.origin).searchParams;
      const report = p.get('report');
      const tab = p.get('tab');
      if (report && /^\d{4}-\d{2}$/.test(report)) setReportAperto(report);
      else if (p.get('settimana') === '1') setSettimanaAperta(true);
      else if (tab && TABS.some(t => t.id === tab)) setActiveTab(tab);
    };
    navigator.serviceWorker.addEventListener('message', onMessaggio);
    return () => navigator.serviceWorker.removeEventListener('message', onMessaggio);
  }, []);

  // Impostazioni arrivate da un altro dispositivo (da qualunque sincronizzazione): rimonta i tab
  useEffect(() => {
    const onAggiornate = () => {
      setCointestati(leggiCointestati());
      setVersioneImpostazioni(v => v + 1);
    };
    window.addEventListener('finance-impostazioni-aggiornate', onAggiornate);
    return () => window.removeEventListener('finance-impostazioni-aggiornate', onAggiornate);
  }, []);

  // Rientrando nell'app (es. dopo aver usato l'altro dispositivo) riallinea le impostazioni, max 1 volta al minuto
  useEffect(() => {
    if (isAppHidden || !session?.user?.id || !navigator.onLine) return;
    if (Date.now() - ultimaSyncImpostazioniRef.current < 60 * 1000) return;
    ultimaSyncImpostazioniRef.current = Date.now();
    sincronizzaImpostazioni()
      .catch(() => {});
  }, [isAppHidden, session?.user?.id]);

  const esci = useCallback(async () => {
    const n = leggiCoda().length;
    if (n > 0 && !window.confirm(`Ci sono ${n} operazioni salvate offline non ancora sincronizzate: uscendo andranno perse. Uscire comunque?`)) return;
    localStorage.removeItem('finance_app_coda_offline');
    setOperazioniInCoda(0);
    await cancellaSnapshot();
    await supabase.auth.signOut();
  }, []);

  // Precarica in background i tab pesanti quando il browser è libero: il cambio tab resta istantaneo
  useEffect(() => {
    if (primoCaricamento) return;
    const ric = window.requestIdleCallback || ((cb) => setTimeout(cb, 1500));
    const handle = ric(() => {
      // Precaricamento "best effort": se fallisce (es. offline) ci riproverà il lazy al click
      import('./components/ContiTab').catch(() => {});
      import('./components/InvestimentiTab').catch(() => {});
      import('./components/StatisticheTab').catch(() => {});
      import('./components/ImpostazioniTab').catch(() => {});
    });
    return () => (window.cancelIdleCallback || clearTimeout)(handle);
  }, [primoCaricamento]);

  const refresh = useCallback(() => caricaTutto(false), [caricaTutto]);
  const refreshPrezzi = useCallback(() => aggiornaPrezziETF(null, { force: true }), [aggiornaPrezziETF]);
  const pullRefresh = useCallback(
    () => Promise.all([caricaTutto(false), aggiornaPrezziETF(null, { force: true })]),
    [caricaTutto, aggiornaPrezziETF]
  );

  const saldoConti = useMemo(() => saldoPersonale(conti, cointestati), [conti, cointestati]);
  // Viste "solo la tua parte" per statistiche, budget e report (la lista movimenti usa i dati reali)
  const transazioniAnalisi = useMemo(() => transazioniPersonali(transazioni, cointestati), [transazioni, cointestati]);
  const ricorrentiAnalisi = useMemo(() => ricorrentiPersonali(speseRicorrenti, cointestati), [speseRicorrenti, cointestati]);
  const contiAnalisi = useMemo(
    () => (Object.keys(cointestati).length ? conti.map(c => (cointestati[c.id] ? { ...c, saldo_iniziale: saldoPersonale([c], cointestati) } : c)) : conti),
    [conti, cointestati]
  );
  const valoreFisici = useMemo(() => invFisici.filter(i => !i.is_venduto).reduce((acc, i) => acc + Number(i.valore_stimato || 0), 0), [invFisici]);
  const valoreETF = useMemo(
    () => invFinanziari.reduce((tot, etf) => tot + riepilogoETF(etf, prezziLive).valore, 0),
    [invFinanziari, prezziLive]
  );

  const patrimonioNetto = saldoConti + valoreFisici + valoreETF;

  // Fotografia del patrimonio a fine mese (grafico della Home con dati reali invece che ricostruiti).
  // Solo con dati freschi dal server, impostazioni già allineate col cloud (per non sovrascrivere le
  // fotografie scattate da un altro dispositivo) e il prezzo aggiornato di ogni ETF.
  const [syncImpostazioniOk, setSyncImpostazioniOk] = useState(() => getStatoSincronizzazione().stato === 'attiva');
  useEffect(() => {
    const aggiorna = e => setSyncImpostazioniOk(e.detail?.stato === 'attiva');
    window.addEventListener('finance-sync-stato', aggiorna);
    return () => window.removeEventListener('finance-sync-stato', aggiorna);
  }, []);
  useEffect(() => {
    if (!syncImpostazioniOk || datiDaCache || primoCaricamento || loadingData) return;
    const prezziCompleti = invFinanziari.every(e => !e.simbolo || prezziLive[e.simbolo] > 0);
    if (!prezziCompleti) return;
    const nuove = aggiornaFotografie({
      fotografie: leggiFotografie(localStorage.getItem(CHIAVE_FOTOGRAFIE)),
      valoreAttuale: patrimonioNetto,
      transazioni: transazioniAnalisi,
      oggi: new Date()
    });
    if (!nuove) return;
    salvaImpostazione(CHIAVE_FOTOGRAFIE, JSON.stringify(nuove));
    window.dispatchEvent(new CustomEvent('finance-impostazioni-aggiornate'));
  }, [syncImpostazioniOk, datiDaCache, primoCaricamento, loadingData, invFinanziari, prezziLive, patrimonioNetto, transazioniAnalisi]);

  // Interessi dei conti remunerati: accredito dei mesi conclusi. Parte solo con dati freschi, impostazioni
  // allineate col cloud e automazioni e bollette già registrate, perché il calcolo usa il saldo di ogni giorno.
  useEffect(() => {
    if (!syncImpostazioniOk || datiDaCache || primoCaricamento || loadingData || !isOnline || operazioniInCoda > 0) return;
    if (statoBollette === 'sconosciuto' || bolletteRunningRef.current || automazioniRunningRef.current) return;
    const stato = interessiRef.current;
    if (stato.inCorso || Date.now() < stato.riprovaDopo) return;
    const config = leggiConfigInteressi();
    const dovuti = contiConInteressiDovuti({ config, conti, cointestati });
    if (!dovuti.length) return;

    stato.inCorso = true;
    (async () => {
      try {
        const tassi = dovuti.some(c => config[c.id].tipo !== 'fisso') ? await scaricaTassiBCE() : [];
        const { accreditati, totale, daRicaricare, problema } = await accreditaInteressi({
          config, conti, cointestati, categorie, transazioni, tassi,
          registra: async tx => {
            const patch = await registraMovimenti({ transazioni: [tx] });
            onPatch(patch);
            return patch;
          },
          segnaFatto: (contoId, ym) => {
            const attuale = leggiConfigInteressi();
            salvaImpostazione(CHIAVE_INTERESSI, JSON.stringify({ ...attuale, [contoId]: { ...attuale[contoId], ultimoMese: ym } }));
          }
        });
        if (accreditati) notify(`Interessi accreditati: ${totale.toFixed(2).replace('.', ',')} €`);
        if (problema) {
          stato.riprovaDopo = Date.now() + 10 * 60 * 1000;
          notify(problema, 'error');
        }
        if (daRicaricare) await caricaTuttoRef.current?.(false);
      } catch (err) {
        // BCE o rete non disponibili: nessun importo inventato, si riprova più tardi
        console.warn('[interessi]', err);
        stato.riprovaDopo = Date.now() + 10 * 60 * 1000;
      } finally {
        stato.inCorso = false;
      }
    })();
  }, [syncImpostazioniOk, datiDaCache, primoCaricamento, loadingData, isOnline, operazioniInCoda, statoBollette, conti, cointestati, categorie, transazioni, onPatch, notify]);

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-950">
        <RefreshCw className="w-8 h-8 text-blue-500 animate-spin" />
      </div>
    );
  }

  if (!session) {
    return <AuthScreen notify={notify} />;
  }

  return (
    <>
      <div
        aria-hidden={isLocked}
        className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col md:flex-row"
      >

        {/* BANNER OFFLINE NON INVASIVO */}
        {(!isOnline || operazioniInCoda > 0) && (
          <div className="fixed top-[calc(env(safe-area-inset-top,0px)+0.75rem)] left-1/2 -translate-x-1/2 z-50 px-3.5 py-1.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 text-xs font-semibold flex items-center gap-1.5 backdrop-blur shadow-lg animate-in fade-in whitespace-nowrap">
            {isOnline ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <WifiOff className="w-3.5 h-3.5" />}
            {isOnline ? 'Sincronizzazione' : 'Offline'}
            {operazioniInCoda > 0 && <span className="text-amber-200/80">· {operazioniInCoda} in attesa</span>}
          </div>
        )}

        {/* Scorrendo, i contenuti non finiscono sotto l'ora e la batteria dell'iPhone */}
        <div className="md:hidden fixed top-0 inset-x-0 z-30 h-[env(safe-area-inset-top,0px)] bg-zinc-950" aria-hidden="true" />

        {/* PULL TO REFRESH MOBILE */}
        <PullToRefreshIndicator onRefresh={pullRefresh} isRefreshing={loadingData} />

        {/* SIDEBAR DESKTOP */}
        <aside className="hidden md:flex md:w-20 lg:w-64 md:flex-col md:fixed md:inset-y-0 bg-[#0F1019] border-r border-white/[0.06] p-3 lg:p-4">
          <div className="flex items-center justify-center lg:justify-start gap-3 lg:px-2 py-3 mb-6">
            <img src="/icon-192.png" alt="Logo" className="w-9 h-9 rounded-[10px] shrink-0" />
            <div className="min-w-0 hidden lg:block">
              <h1 className="font-medium text-base leading-tight">FinanceApp</h1>
              <p className="text-xs text-zinc-500 truncate max-w-[150px]">{session.user.email}</p>
            </div>
          </div>

          <nav className="space-y-0.5 flex-1">
            {TABS.map(item => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  aria-current={active ? 'page' : undefined}
                  title={item.label}
                  className={`group w-full flex items-center justify-center lg:justify-start gap-2.5 px-3 h-11 lg:h-9 rounded-[10px] text-sm transition-colors ${
                    active ? 'bg-zinc-800 text-zinc-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]' : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100'
                  }`}
                >
                  <Icon className={`w-[18px] h-[18px] shrink-0 ${active ? 'text-blue-400' : ''}`} strokeWidth={1.75} />
                  <span className="hidden lg:inline">{item.label}</span>
                </button>
              );
            })}
          </nav>

          <button
            onClick={() => apriNuovaOperazione(0)}
            title="Nuova operazione"
            aria-label="Nuova operazione"
            className="w-full h-11 bg-lavanda hover:bg-blue-300 text-inchiostro rounded-xl font-medium text-sm flex items-center justify-center gap-2 transition-[background-color,transform] mb-3 active:scale-[0.98] shadow-[inset_0_1px_0_rgba(255,255,255,0.3)]"
          >
            <Plus className="w-5 h-5 shrink-0" /> <span className="hidden lg:inline">Nuova operazione</span>
          </button>

          <button
            onClick={esci}
            title="Esci dall'account"
            aria-label="Esci dall'account"
            className="w-full py-2 text-xs text-zinc-400 hover:text-red-400 flex items-center justify-center gap-2 transition"
          >
            <LogOut className="w-4 h-4 shrink-0" /> <span className="hidden lg:inline">Esci dall'account</span>
          </button>
        </aside>

        {/* CONTENUTO PRINCIPALE */}
        <main className="flex-1 md:pl-20 lg:pl-64 pb-[calc(env(safe-area-inset-bottom,0px)+7.5rem)] md:pb-10">
          {/* La Dashboard su PC usa due colonne (redesign): contenitore più largo solo per lei */}
          <div className={`${activeTab === 'dashboard' ? 'max-w-6xl' : 'max-w-4xl'} mx-auto p-4 md:p-8`}>
            <ErrorBoundary onReset={refresh}>
              <Suspense fallback={<TabFallback />}>
                <div key={`${activeTab}-${versioneImpostazioni}`} className="animate-in fade-in">
                  {activeTab === 'dashboard' && (
                    <DashboardTab
                      conti={conti}
                      categorie={categorie}
                      transazioni={transazioni}
                      obiettivi={obiettivi}
                      speseRicorrenti={speseRicorrenti}
                      bollette={bollette}
                      bustePaga={bustePaga}
                      onRicaricaBustePaga={caricaBustePaga}
                      transazioniAnalisi={transazioniAnalisi}
                      ricorrentiAnalisi={ricorrentiAnalisi}
                      saldoConti={saldoConti}
                      valoreFisici={valoreFisici}
                      valoreETF={valoreETF}
                      patrimonioNetto={patrimonioNetto}
                      nascondiDati={nascondiDati}
                      setNascondiDati={setNascondiDati}
                      onRefresh={refresh}
                      onPatch={onPatch}
                      isOnline={isOnline}
                      loading={loadingData}
                      primoCaricamento={primoCaricamento}
                      datiDaCache={datiDaCache}
                      notify={notify}
                      onOpenSettings={() => setActiveTab('impostazioni')}
                      onNuovaOperazione={apriNuovaOperazione}
                      onApriStatistiche={() => setActiveTab('statistiche')}
                      onApriReport={setReportAperto}
                      onBackup={() => salvaBackup({ conti, categorie, transazioni, categorieInv, invFisici, invFinanziari, obiettivi, speseRicorrenti })}
                    />
                  )}

                  {activeTab === 'conti' && (
                    <ContiTab
                      conti={conti}
                      speseRicorrenti={speseRicorrenti}
                      transazioni={transazioni}
                      categorie={categorie}
                      cointestati={cointestati}
                      onCambiaCointestati={setCointestati}
                      nascondiDati={nascondiDati}
                      onRefresh={refresh}
                      onPatch={onPatch}
                      onAnticipa={anticipaAutomazione}
                      bollette={bollette}
                      bustePaga={bustePaga}
                      statoBollette={statoBollette}
                      onRicaricaBollette={ricaricaBollette}
                      isOnline={isOnline}
                      notify={notify}
                    />
                  )}

                  {activeTab === 'statistiche' && (
                    <StatisticheTab transazioni={transazioniAnalisi} conti={contiAnalisi} categorie={categorie} speseRicorrenti={ricorrentiAnalisi} obiettivi={obiettivi} patrimonioNetto={patrimonioNetto} valoreFisici={valoreFisici} valoreETF={valoreETF} bollette={bollette} nascondiDati={nascondiDati} notify={notify} onApriReport={setReportAperto} onApriSettimana={() => setSettimanaAperta(true)} />
                  )}

                  {activeTab === 'investimenti' && (
                    <InvestimentiTab
                      conti={conti}
                      invFisici={invFisici}
                      invFinanziari={invFinanziari}
                      obiettivi={obiettivi}
                      categorieInv={categorieInv}
                      speseRicorrenti={speseRicorrenti}
                      transazioni={transazioni}
                      prezziLive={prezziLive}
                      valuteLive={valuteLive}
                      nascondiDati={nascondiDati}
                      onRefresh={refresh}
                      onPatch={onPatch}
                      onRefreshPrices={refreshPrezzi}
                      notify={notify}
                    />
                  )}

                  {activeTab === 'impostazioni' && (
                    <ImpostazioniTab
                      conti={conti}
                      categorie={categorie}
                      categorieInv={categorieInv}
                      transazioni={transazioni}
                      invFisici={invFisici}
                      invFinanziari={invFinanziari}
                      obiettivi={obiettivi}
                      speseRicorrenti={speseRicorrenti}
                      onRefresh={refresh}
                      onPatch={onPatch}
                      notify={notify}
                      userEmail={session.user.email}
                      onLockNow={() => setIsLocked(true)}
                    />
                  )}
                </div>
              </Suspense>
            </ErrorBoundary>
          </div>
        </main>

        {/* FLOATING ACTION BUTTON MOBILE */}
        <button
          onClick={() => apriNuovaOperazione(0)}
          className="md:hidden fixed bottom-[calc(env(safe-area-inset-bottom,0px)+4.75rem)] left-1/2 -translate-x-1/2 z-40 w-14 h-14 bg-lavanda hover:bg-blue-300 text-inchiostro rounded-full flex items-center justify-center shadow-[0_8px_20px_rgba(0,0,0,0.5)] active:scale-95 transition-[background-color,transform]"
          aria-label="Nuova transazione"
        >
          <Plus className="w-7 h-7" />
        </button>

        {/* BOTTOM TAB BAR MOBILE */}
        <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-zinc-900 border-t border-white/[0.08] grid grid-cols-5 items-center py-2 px-1 pb-[calc(env(safe-area-inset-bottom,0px)+0.5rem)]">
          {TABS.map(item => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-center gap-1 py-1 rounded-lg text-[11px] transition-[color,transform] active:scale-95 ${
                  active ? 'text-zinc-100' : 'text-zinc-500 hover:text-zinc-300'
                }`}
              >
                <Icon className={`w-5 h-5 ${active ? 'text-blue-400' : ''}`} strokeWidth={1.75} />
                <span className="truncate max-w-full px-0.5">{item.short}</span>
              </button>
            );
          })}
        </nav>

        {settimanaAperta && (
          <Suspense fallback={null}>
            <SettimanaModal
              transazioni={transazioniAnalisi}
              categorie={categorie}
              speseRicorrenti={speseRicorrenti}
              bollette={bollette}
              nascondiDati={nascondiDati}
              notify={notify}
              onClose={chiudiSettimana}
            />
          </Suspense>
        )}

        {reportAperto && (
          <Suspense fallback={null}>
            <ReportMensileModal
              meseIniziale={reportAperto}
              transazioni={transazioniAnalisi}
              categorie={categorie}
              bollette={bollette}
              nascondiDati={nascondiDati}
              notify={notify}
              onClose={() => {
                setReportAperto(null);
                // toglie ?report= dall'indirizzo, così un ricaricamento non lo riapre
                if (window.location.search.includes('report=')) window.history.replaceState(null, '', window.location.pathname);
              }}
            />
          </Suspense>
        )}

        {showAddTx && (
          <AggiungiTransazioneModal
            conti={conti}
            categorie={categorie}
            obiettivi={obiettivi}
            transazioni={transazioni}
            tipoIniziale={tipoNuovaOp}
            onClose={() => setShowAddTx(false)}
            onSaved={(patch, inCoda) => {
              setShowAddTx(false);
              onPatch(patch);
              if (inCoda) {
                setOperazioniInCoda(leggiCoda().length);
                notify('Sei offline: operazione salvata sul dispositivo, verrà inviata appena torna la rete.');
              } else {
                notify('Operazione salvata');
              }
            }}
            notify={notify}
          />
        )}
      </div>

      {toast && (
        <div
          key={toast.id}
          role="status"
          className={`vetro fixed top-[calc(env(safe-area-inset-top,0px)+0.75rem)] inset-x-0 mx-auto w-fit max-w-[calc(100vw-2rem)] md:left-auto md:right-4 md:mx-0 md:max-w-sm z-[70] pl-3 pr-4 py-2.5 rounded-[22px] flex items-center gap-2.5 text-[15px] font-semibold text-white animate-in slide-in-from-top ${
            toast.type === 'error' ? '!border-red-500/40' : ''
          }`}
        >
          {toast.type === 'error'
            ? <span className="w-6 h-6 rounded-full bg-red-500 flex items-center justify-center shrink-0"><AlertCircle className="w-4 h-4" /></span>
            : <span className="w-6 h-6 rounded-full bg-emerald-500 flex items-center justify-center shrink-0"><Check className="w-4 h-4" strokeWidth={3} /></span>}
          <span className="min-w-0">{toast.msg}</span>
        </div>
      )}

      {/* App in secondo piano: importi coperti nel selettore delle app. Una copertura e non un filtro sulla pagina,
          che al rientro spostava per un attimo barra, "+" e pannelli aperti */}
      {isAppHidden && <div className="fixed inset-0 z-[90] bg-zinc-950" aria-hidden="true" />}

      {/* Il blocco PIN è un overlay: l'app resta montata sotto, così un'operazione
          in corso di inserimento non va persa quando si cambia app e si torna. */}
      {isLocked && (
        <PinLockScreen
          onUnlock={() => setIsLocked(false)}
          onSignOut={esci}
        />
      )}
    </>
  );
}
