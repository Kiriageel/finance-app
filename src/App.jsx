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
import { riepilogoETF } from './utils/etf';
import AuthScreen from './components/AuthScreen';
import PinLockScreen from './components/PinLockScreen';
import ErrorBoundary from './components/ErrorBoundary';
import DashboardTab from './components/DashboardTab';
import AggiungiTransazioneModal from './components/AggiungiTransazioneModal';
import ContiTab from './components/ContiTab';
import InvestimentiTab from './components/InvestimentiTab';

// I tab che usano Recharts (~560 KB) vengono caricati solo quando servono:
// l'avvio dell'app e la Dashboard restano leggeri.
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
const ImpostazioniTab = lazy(importImpostazioni);

const TABS = [
  { id: 'dashboard', label: 'Dashboard', short: 'Home', icon: Home },
  { id: 'conti', label: 'I Miei Conti', short: 'Conti', icon: Landmark },
  { id: 'statistiche', label: 'Statistiche', short: 'Analisi', icon: PieIcon },
  { id: 'investimenti', label: 'Portafoglio & Obiettivi', short: 'Portafoglio', icon: Briefcase },
  { id: 'impostazioni', label: 'Impostazioni & Backup', short: 'Altro', icon: Settings },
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
  const [nascondiDati, setNascondiDati] = useState(() => localStorage.getItem('nascondiDati') === 'true');

  const [conti, setConti] = useState([]);
  const [categorie, setCategorie] = useState([]);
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

  const automazioniRunningRef = useRef(false);
  const loadedUserIdRef = useRef(null);
  const toastTimerRef = useRef(null);
  const invFinanziariRef = useRef([]);
  const prezziFetchRef = useRef({ at: 0, key: '' });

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
    const nuoviPrezzi = {};
    const nuoveValute = {};
    for (const [simbolo, res] of risultati) {
      if (res && res.price > 0) {
        nuoviPrezzi[simbolo] = res.price;
        if (res.currency) nuoveValute[simbolo] = res.currency;
      }
    }
    setPrezziLive(prev => ({ ...prev, ...nuoviPrezzi }));
    setValuteLive(prev => ({ ...prev, ...nuoveValute }));
  }, []);

  const caricaTutto = useCallback(async (eseguiAutomazioni = false) => {
    setLoadingData(true);
    try {
      const [
        resConti, resCat, txData, resCatInv, resFisici, resETF, resOb, resSpese
      ] = await Promise.all([
        supabase.from('conti').select('*').order('created_at'),
        supabase.from('categorie').select('*').order('nome'),
        fetchTutteTransazioni(),
        supabase.from('categorie_investimento').select('*').order('nome'),
        supabase.from('investimenti_fisici').select('*, storico_valori_fisici(*)').order('created_at', { ascending: false }),
        supabase.from('investimenti_finanziari').select('*, movimenti_etf(*)').order('created_at'),
        supabase.from('obiettivi').select('*').order('created_at'),
        supabase.from('spese_ricorrenti').select('*').order('created_at')
      ]);

      const contiData = assertOk(resConti) || [];
      const etfData = assertOk(resETF) || [];
      const obData = assertOk(resOb) || [];
      const speseData = assertOk(resSpese) || [];

      setConti(contiData);
      setCategorie(assertOk(resCat) || []);
      setTransazioni(txData);
      setCategorieInv(assertOk(resCatInv) || []);
      setInvFisici(assertOk(resFisici) || []);
      setInvFinanziari(etfData);
      invFinanziariRef.current = etfData;
      setObiettivi(obData);
      setSpeseRicorrenti(speseData);

      aggiornaPrezziETF(etfData);

      if (eseguiAutomazioni && speseData.length > 0 && !automazioniRunningRef.current) {
        await processaSpeseRicorrenti(speseData, contiData, etfData, obData);
      }
    } catch (err) {
      console.error(err);
      notify(err.message || 'Errore nel caricamento dati', 'error');
    } finally {
      setLoadingData(false);
      setPrimoCaricamento(false);
    }
    // processaSpeseRicorrenti è stabile (useCallback senza dipendenze)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aggiornaPrezziETF, notify]);

  const processaSpeseRicorrenti = useCallback(async (speseList, contiList, etfList, obList) => {
    if (automazioniRunningRef.current) return;
    automazioniRunningRef.current = true;

    const oggi = new Date();
    let haAggiornato = false;
    let etfFallito = null;

    // Copie locali dei saldi: niente mutazioni degli oggetti di stato React
    const saldi = new Map(contiList.map(c => [c.id, Number(c.saldo_iniziale || 0)]));
    const accumuli = new Map(obList.map(o => [o.id, Number(o.importo_attuale || 0)]));

    async function aggiornaSaldo(contoId, delta) {
      if (!saldi.has(contoId)) return;
      const nuovo = saldi.get(contoId) + delta;
      saldi.set(contoId, nuovo);
      assertOk(await supabase.from('conti').update({ saldo_iniziale: nuovo }).eq('id', contoId));
    }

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
            prezzoEtf = quotazione?.price ?? null;
            if (!(prezzoEtf > 0)) {
              etfFallito = etfTarget.simbolo;
              break;
            }
          }

          // "Prenota" la scadenza in modo atomico: se un altro dispositivo l'ha già
          // processata (data diversa da quella letta) l'update non tocca righe e ci fermiamo.
          // Così due dispositivi aperti insieme non generano addebiti doppi.
          const claimed = assertOk(
            await supabase
              .from('spese_ricorrenti')
              .update({ data_prossima_scadenza: prossima.toISOString() })
              .eq('id', spesa.id)
              .eq('data_prossima_scadenza', scadenzaRaw)
              .select('id')
          );
          if (!claimed || claimed.length === 0) break;

          const scadenzaISO = scadenza.toISOString();

          if (spesa.conto_destinazione_id && spesa.conto_id) {
            assertOk(await supabase.from('transazioni').insert([
              { importo: -importoAssoluto, data: scadenzaISO, nota: `Giroconto auto: ${spesa.nome}`, conto_id: spesa.conto_id, categoria_id: null },
              { importo: importoAssoluto, data: scadenzaISO, nota: `Giroconto auto: ${spesa.nome}`, conto_id: spesa.conto_destinazione_id, categoria_id: null }
            ]));
            await aggiornaSaldo(spesa.conto_id, -importoAssoluto);
            await aggiornaSaldo(spesa.conto_destinazione_id, importoAssoluto);
          } else {
            const ob = spesa.obiettivo_collegato_id ? obList.find(o => o.id === spesa.obiettivo_collegato_id) : null;
            // Nota "Versamento: <obiettivo>" così l'eliminazione dalla Dashboard ripristina anche l'obiettivo
            const nota = ob && !spesa.categoria_id ? `Versamento: ${ob.nome}` : `Addebito automatico: ${spesa.nome}`;

            assertOk(await supabase.from('transazioni').insert({
              importo: -importoAssoluto,
              data: scadenzaISO,
              nota,
              conto_id: spesa.conto_id,
              categoria_id: spesa.categoria_id
            }));
            await aggiornaSaldo(spesa.conto_id, -importoAssoluto);

            if (etfTarget) {
              assertOk(await supabase.from('movimenti_etf').insert({
                etf_id: etfTarget.id,
                data: scadenzaISO,
                importo_investito: importoAssoluto,
                prezzo_eseguito: prezzoEtf,
                quantita_comprata: importoAssoluto / prezzoEtf
              }));
            }

            if (ob) {
              const nuovo = (accumuli.get(ob.id) || 0) + importoAssoluto;
              accumuli.set(ob.id, nuovo);
              assertOk(await supabase.from('obiettivi').update({ importo_attuale: nuovo }).eq('id', ob.id));
            }
          }

          haAggiornato = true;
          scadenza = prossima;
          scadenzaRaw = prossima.toISOString();
        }
      }

      if (etfFallito) {
        notify(`Quotazione non disponibile per ${etfFallito}: PAC rimandato al prossimo accesso.`, 'error');
      } else if (haAggiornato) {
        notify('Automazioni scadute registrate con successo!');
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

  useEffect(() => {
    const uid = session?.user?.id;
    if (!uid) return;
    if (loadedUserIdRef.current === uid) return;
    loadedUserIdRef.current = uid;
    caricaTutto(true);
  }, [session?.user?.id, caricaTutto]);

  // Precarica in background i tab pesanti quando il browser è libero: il cambio tab resta istantaneo
  useEffect(() => {
    if (primoCaricamento) return;
    const ric = window.requestIdleCallback || ((cb) => setTimeout(cb, 1500));
    const handle = ric(() => {
      // Precaricamento "best effort": se fallisce (es. offline) ci riproverà il lazy al click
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

  const saldoConti = useMemo(() => conti.reduce((acc, c) => acc + Number(c.saldo_iniziale || 0), 0), [conti]);
  const valoreFisici = useMemo(() => invFisici.filter(i => !i.is_venduto).reduce((acc, i) => acc + Number(i.valore_stimato || 0), 0), [invFisici]);
  const valoreETF = useMemo(
    () => invFinanziari.reduce((tot, etf) => tot + riepilogoETF(etf, prezziLive).valore, 0),
    [invFinanziari, prezziLive]
  );

  const patrimonioNetto = saldoConti + valoreFisici + valoreETF;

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
        className={`min-h-screen bg-zinc-950 text-zinc-100 flex flex-col md:flex-row transition-[filter,opacity] duration-150 ${isAppHidden ? 'blur-xl opacity-20' : ''}`}
      >

        {/* BANNER OFFLINE NON INVASIVO */}
        {!isOnline && (
          <div className="fixed top-[calc(env(safe-area-inset-top,0px)+0.75rem)] left-1/2 -translate-x-1/2 z-50 px-3.5 py-1.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 text-xs font-semibold flex items-center gap-1.5 backdrop-blur shadow-lg animate-in fade-in">
            <WifiOff className="w-3.5 h-3.5" /> Modalità Offline
          </div>
        )}

        {/* PULL TO REFRESH MOBILE */}
        <PullToRefreshIndicator onRefresh={pullRefresh} isRefreshing={loadingData} />

        {/* SIDEBAR DESKTOP */}
        <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-zinc-900/80 border-r border-zinc-800 p-4">
          <div className="flex items-center gap-3 px-2 py-3 mb-6">
            <img src="/icon-192.png" alt="Logo" className="w-10 h-10 rounded-xl shadow" />
            <div className="min-w-0">
              <h1 className="font-bold text-lg leading-tight">FinanceApp</h1>
              <p className="text-xs text-zinc-400 truncate max-w-[150px]">{session.user.email}</p>
            </div>
          </div>

          <nav className="space-y-1 flex-1">
            {TABS.map(item => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition ${
                    active ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/20' : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  {item.label}
                </button>
              );
            })}
          </nav>

          <button
            onClick={() => setShowAddTx(true)}
            className="w-full py-3 bg-blue-600 hover:bg-blue-500 text-white rounded-xl font-semibold flex items-center justify-center gap-2 shadow-lg shadow-blue-600/25 transition mb-3 active:scale-[0.98]"
          >
            <Plus className="w-5 h-5" /> Nuova Operazione
          </button>

          <button
            onClick={() => supabase.auth.signOut()}
            className="w-full py-2 text-xs text-zinc-400 hover:text-red-400 flex items-center justify-center gap-2 transition"
          >
            <LogOut className="w-4 h-4" /> Esci dall'account
          </button>
        </aside>

        {/* CONTENUTO PRINCIPALE */}
        <main className="flex-1 md:pl-64 pb-[calc(env(safe-area-inset-bottom,0px)+7.5rem)] md:pb-10">
          <div className="max-w-4xl mx-auto p-4 md:p-8">
            <ErrorBoundary onReset={refresh}>
              <Suspense fallback={<TabFallback />}>
                <div key={activeTab} className="animate-in fade-in">
                  {activeTab === 'dashboard' && (
                    <DashboardTab
                      conti={conti}
                      categorie={categorie}
                      transazioni={transazioni}
                      obiettivi={obiettivi}
                      speseRicorrenti={speseRicorrenti}
                      saldoConti={saldoConti}
                      valoreFisici={valoreFisici}
                      valoreETF={valoreETF}
                      patrimonioNetto={patrimonioNetto}
                      nascondiDati={nascondiDati}
                      setNascondiDati={setNascondiDati}
                      onRefresh={refresh}
                      loading={loadingData}
                      primoCaricamento={primoCaricamento}
                      notify={notify}
                      onOpenSettings={() => setActiveTab('impostazioni')}
                    />
                  )}

                  {activeTab === 'conti' && (
                    <ContiTab conti={conti} speseRicorrenti={speseRicorrenti} nascondiDati={nascondiDati} onRefresh={refresh} notify={notify} />
                  )}

                  {activeTab === 'statistiche' && (
                    <StatisticheTab transazioni={transazioni} conti={conti} categorie={categorie} speseRicorrenti={speseRicorrenti} patrimonioNetto={patrimonioNetto} valoreFisici={valoreFisici} valoreETF={valoreETF} nascondiDati={nascondiDati} notify={notify} />
                  )}

                  {activeTab === 'investimenti' && (
                    <InvestimentiTab
                      conti={conti}
                      invFisici={invFisici}
                      invFinanziari={invFinanziari}
                      obiettivi={obiettivi}
                      categorieInv={categorieInv}
                      speseRicorrenti={speseRicorrenti}
                      prezziLive={prezziLive}
                      valuteLive={valuteLive}
                      nascondiDati={nascondiDati}
                      onRefresh={refresh}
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
          onClick={() => setShowAddTx(true)}
          className="md:hidden fixed bottom-[calc(env(safe-area-inset-bottom,0px)+4.75rem)] left-1/2 -translate-x-1/2 z-40 w-14 h-14 bg-blue-600 hover:bg-blue-500 text-white rounded-full flex items-center justify-center shadow-xl shadow-blue-600/40 active:scale-95 transition"
          aria-label="Nuova Transazione"
        >
          <Plus className="w-7 h-7" />
        </button>

        {/* BOTTOM TAB BAR MOBILE */}
        <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-zinc-900/95 backdrop-blur border-t border-zinc-800 grid grid-cols-5 items-center py-2 px-1 pb-[calc(env(safe-area-inset-bottom,0px)+0.5rem)]">
          {TABS.map(item => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-center gap-0.5 py-1 rounded-lg text-[11px] font-medium transition active:scale-95 ${
                  active ? 'text-blue-500' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <span className={`absolute -top-2 h-0.5 w-6 rounded-full bg-blue-500 transition-opacity ${active ? 'opacity-100' : 'opacity-0'}`} />
                <Icon className="w-5 h-5" />
                <span className="truncate max-w-full px-0.5">{item.short}</span>
              </button>
            );
          })}
        </nav>

        {showAddTx && (
          <AggiungiTransazioneModal
            conti={conti}
            categorie={categorie}
            obiettivi={obiettivi}
            transazioni={transazioni}
            onClose={() => setShowAddTx(false)}
            onSaved={() => {
              setShowAddTx(false);
              refresh();
              notify('Operazione salvata!');
            }}
            notify={notify}
          />
        )}
      </div>

      {toast && (
        <div
          key={toast.id}
          role="status"
          className={`fixed top-[calc(env(safe-area-inset-top,0px)+1rem)] left-4 right-4 md:left-auto md:right-4 md:max-w-sm z-[70] px-4 py-3 rounded-xl shadow-xl flex items-center gap-2 text-sm font-medium animate-in slide-in-from-top ${
            toast.type === 'error' ? 'bg-red-600 text-white' : 'bg-emerald-600 text-white'
          }`}
        >
          {toast.type === 'error' ? <AlertCircle className="w-4 h-4 shrink-0" /> : <Check className="w-4 h-4 shrink-0" />}
          <span className="min-w-0">{toast.msg}</span>
        </div>
      )}

      {/* Il blocco PIN è un overlay: l'app resta montata sotto, così un'operazione
          in corso di inserimento non va persa quando si cambia app e si torna. */}
      {isLocked && (
        <PinLockScreen
          onUnlock={() => setIsLocked(false)}
          onSignOut={() => supabase.auth.signOut()}
        />
      )}
    </>
  );
}
