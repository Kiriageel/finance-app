import React, { useState, useEffect, useMemo, useRef } from 'react';
import { supabase } from './supabaseClient';
import {
  Home, Landmark, PieChart as PieIcon, Briefcase, Settings, Plus,
  RefreshCw, LogOut, Check, AlertCircle, WifiOff
} from 'lucide-react';
import PullToRefreshIndicator from './components/PullToRefreshIndicator';
import { fetchYahooPrice } from './utils/yahoo';
import { assertOk } from './utils/db';
import AuthScreen from './components/AuthScreen';
import PinLockScreen from './components/PinLockScreen';
import ErrorBoundary from './components/ErrorBoundary';
import DashboardTab from './components/DashboardTab';
import AggiungiTransazioneModal from './components/AggiungiTransazioneModal';
import ContiTab from './components/ContiTab';
import StatisticheTab from './components/StatisticheTab';
import InvestimentiTab from './components/InvestimentiTab';
import ImpostazioniTab from './components/ImpostazioniTab';

export default function App() {
  const [session, setSession] = useState(null);
  const [isLocked, setIsLocked] = useState(() => Boolean(localStorage.getItem('finance_app_pin_hash')));
  const [isAppHidden, setIsAppHidden] = useState(false);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));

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

  // Gestione PWA Shortcuts da icona home (/?action=nuova_spesa o /?tab=investimenti)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get('tab');
    const actionParam = params.get('action');
    if (tabParam && ['dashboard', 'conti', 'statistiche', 'investimenti', 'impostazioni'].includes(tabParam)) {
      setActiveTab(tabParam);
    }
    if (actionParam === 'nuova_spesa') {
      setShowAddTx(true);
    }
  }, []);

  useEffect(() => {
    function handleVisibility() {
      if (document.visibilityState === 'hidden') {
        setIsAppHidden(true);
        const auto = localStorage.getItem('finance_app_autolock') !== 'false';
        const hasPin = Boolean(localStorage.getItem('finance_app_pin_hash'));
        if (hasPin && auto) {
          setIsLocked(true);
        }
      } else {
        setIsAppHidden(false);
      }
    }
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);
  const [authLoading, setAuthLoading] = useState(true);

  const [activeTab, setActiveTab] = useState('dashboard');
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

  const [showAddTx, setShowAddTx] = useState(false);
  const [toast, setToast] = useState(null);

  const automazioniRunningRef = useRef(false);
  const loadedUserIdRef = useRef(null);

  const notify = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  useEffect(() => {
    localStorage.setItem('nascondiDati', nascondiDati);
  }, [nascondiDati]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setAuthLoading(false);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (!nextSession) {
        loadedUserIdRef.current = null;
      }
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    const uid = session?.user?.id;
    if (!uid) return;
    if (loadedUserIdRef.current === uid) return;
    loadedUserIdRef.current = uid;
    caricaTutto(true);
  }, [session?.user?.id]);

  async function caricaTutto(eseguiAutomazioni = false) {
    setLoadingData(true);
    try {
      const [
        resConti, resCat, resTx, resCatInv, resFisici, resETF, resOb, resSpese
      ] = await Promise.all([
        supabase.from('conti').select('*').order('created_at'),
        supabase.from('categorie').select('*').order('nome'),
        supabase.from('transazioni').select('*').order('data', { ascending: false }),
        supabase.from('categorie_investimento').select('*').order('nome'),
        supabase.from('investimenti_fisici').select('*, storico_valori_fisici(*)').order('created_at', { ascending: false }),
        supabase.from('investimenti_finanziari').select('*, movimenti_etf(*)').order('created_at'),
        supabase.from('obiettivi').select('*').order('created_at'),
        supabase.from('spese_ricorrenti').select('*').order('created_at')
      ]);

      const contiData = assertOk(resConti) || [];
      const catData = assertOk(resCat) || [];
      const txData = assertOk(resTx) || [];
      const catInvData = assertOk(resCatInv) || [];
      const fisiciData = assertOk(resFisici) || [];
      const etfData = assertOk(resETF) || [];
      const obData = assertOk(resOb) || [];
      const speseData = assertOk(resSpese) || [];

      setConti(contiData);
      setCategorie(catData);
      setTransazioni(txData);
      setCategorieInv(catInvData);
      setInvFisici(fisiciData);
      setInvFinanziari(etfData);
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
    }
  }

  async function aggiornaPrezziETF(listaETF = invFinanziari) {
    const nuoviPrezzi = { ...prezziLive };
    const nuoveValute = { ...valuteLive };
    await Promise.all(
      listaETF.map(async (etf) => {
        const res = await fetchYahooPrice(etf.simbolo);
        if (res !== null) {
          if (typeof res === 'object') {
            nuoviPrezzi[etf.simbolo] = res.price;
            if (res.currency) nuoveValute[etf.simbolo] = res.currency;
          } else {
            nuoviPrezzi[etf.simbolo] = res;
          }
        }
      })
    );
    setPrezziLive(nuoviPrezzi);
    setValuteLive(nuoveValute);
  }

  async function processaSpeseRicorrenti(speseList, contiList, etfList, obList) {
    if (automazioniRunningRef.current) return;
    automazioniRunningRef.current = true;

    const oggi = new Date();
    let haAggiornato = false;
    let etfFallito = null;

    try {
      for (const spesa of speseList) {
        let scadenza = new Date(spesa.data_prossima_scadenza);
        if (scadenza > oggi) continue;

        const importoAssoluto = Math.abs(Number(spesa.importo));
        let skipSpesa = false;

        while (scadenza <= oggi) {
          const scadenzaISO = scadenza.toISOString();

          if (spesa.conto_destinazione_id && spesa.conto_id) {
            assertOk(await supabase.from('transazioni').insert([
              { importo: -importoAssoluto, data: scadenzaISO, nota: `Giroconto auto: ${spesa.nome}`, conto_id: spesa.conto_id, categoria_id: null },
              { importo: importoAssoluto, data: scadenzaISO, nota: `Giroconto auto: ${spesa.nome}`, conto_id: spesa.conto_destinazione_id, categoria_id: null }
            ]));
            const orig = contiList.find(c => c.id === spesa.conto_id);
            const dest = contiList.find(c => c.id === spesa.conto_destinazione_id);
            if (orig) {
              orig.saldo_iniziale -= importoAssoluto;
              assertOk(await supabase.from('conti').update({ saldo_iniziale: orig.saldo_iniziale }).eq('id', orig.id));
            }
            if (dest) {
              dest.saldo_iniziale += importoAssoluto;
              assertOk(await supabase.from('conti').update({ saldo_iniziale: dest.saldo_iniziale }).eq('id', dest.id));
            }
          } else {
            // Se è un PAC ETF, verifica prima il prezzo Yahoo Finance per evitare addebiti senza acquisto quote
            let etfTarget = null;
            let prezzoEtf = null;
            if (spesa.etf_collegato_id) {
              etfTarget = etfList.find(e => e.id === spesa.etf_collegato_id);
              if (etfTarget) {
                prezzoEtf = await fetchYahooPrice(etfTarget.simbolo);
                if (!prezzoEtf || prezzoEtf <= 0) {
                  etfFallito = etfTarget.simbolo;
                  skipSpesa = true;
                  break;
                }
              }
            }

            assertOk(await supabase.from('transazioni').insert({
              importo: -importoAssoluto,
              data: scadenzaISO,
              nota: `Addebito automatico: ${spesa.nome}`,
              conto_id: spesa.conto_id,
              categoria_id: spesa.categoria_id
            }));
            const conto = contiList.find(c => c.id === spesa.conto_id);
            if (conto) {
              conto.saldo_iniziale -= importoAssoluto;
              assertOk(await supabase.from('conti').update({ saldo_iniziale: conto.saldo_iniziale }).eq('id', conto.id));
            }

            if (etfTarget && prezzoEtf > 0) {
              assertOk(await supabase.from('movimenti_etf').insert({
                etf_id: etfTarget.id,
                data: scadenzaISO,
                importo_investito: importoAssoluto,
                prezzo_eseguito: prezzoEtf,
                quantita_comprata: importoAssoluto / prezzoEtf
              }));
            }

            if (spesa.obiettivo_collegato_id) {
              const ob = obList.find(o => o.id === spesa.obiettivo_collegato_id);
              if (ob) {
                ob.importo_attuale += importoAssoluto;
                assertOk(await supabase.from('obiettivi').update({ importo_attuale: ob.importo_attuale }).eq('id', ob.id));
              }
            }
          }

          haAggiornato = true;
          if (spesa.frequenza === 'Mensile') scadenza.setMonth(scadenza.getMonth() + 1);
          else if (spesa.frequenza === 'Trimestrale') scadenza.setMonth(scadenza.getMonth() + 3);
          else if (spesa.frequenza === 'Semestrale') scadenza.setMonth(scadenza.getMonth() + 6);
          else if (spesa.frequenza === 'Annuale') scadenza.setFullYear(scadenza.getFullYear() + 1);
          else break;
        }

        if (!skipSpesa) {
          assertOk(await supabase.from('spese_ricorrenti').update({
            data_prossima_scadenza: scadenza.toISOString()
          }).eq('id', spesa.id));
        }
      }

      if (etfFallito) {
        notify(`Quotazione non disponibile per ${etfFallito}: PAC rimandato al prossimo accesso.`, 'error');
      } else if (haAggiornato) {
        notify('Automazioni scadute registrate con successo!');
      }

      if (haAggiornato) {
        await caricaTutto(false);
      }
    } catch (err) {
      console.error(err);
      notify(err.message || 'Errore nelle automazioni ricorrenti', 'error');
    } finally {
      automazioniRunningRef.current = false;
    }
  }

  const saldoConti = useMemo(() => conti.reduce((acc, c) => acc + Number(c.saldo_iniziale || 0), 0), [conti]);
  const valoreFisici = useMemo(() => invFisici.filter(i => !i.is_venduto).reduce((acc, i) => acc + Number(i.valore_stimato || 0), 0), [invFisici]);
  const valoreETF = useMemo(() => {
    return invFinanziari.reduce((tot, etf) => {
      const movs = etf.movimenti_etf || [];
      const quote = movs.reduce((q, m) => q + Number(m.quantita_comprata || 0), 0);
      const fallbackPrice = movs.length > 0 ? Number(movs[movs.length - 1].prezzo_eseguito || 0) : 0;
      const p = prezziLive[etf.simbolo] ?? fallbackPrice;
      return tot + quote * p;
    }, 0);
  }, [invFinanziari, prezziLive]);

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

  if (isLocked) {
    return (
      <PinLockScreen
        onUnlock={() => setIsLocked(false)}
        onSignOut={() => supabase.auth.signOut()}
      />
    );
  }

  return (
    <div className={`min-h-screen bg-zinc-950 text-zinc-100 flex flex-col md:flex-row transition-all duration-150 ${isAppHidden ? 'blur-xl opacity-20' : ''}`}>

      {/* BANNER OFFLINE NON INVASIVO */}
      {!isOnline && (
        <div className="fixed top-3 left-1/2 -translate-x-1/2 z-50 px-3.5 py-1.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 text-xs font-semibold flex items-center gap-1.5 backdrop-blur shadow-lg animate-in fade-in duration-200">
          <WifiOff className="w-3.5 h-3.5" /> Modalità Offline
        </div>
      )}

      {/* PULL TO REFRESH MOBILE */}
      <PullToRefreshIndicator
        onRefresh={() => Promise.all([caricaTutto(false), aggiornaPrezziETF()])}
        isRefreshing={loadingData}
      />

      {toast && (
        <div className={`fixed top-4 right-4 z-50 px-4 py-3 rounded-xl shadow-xl flex items-center gap-2 text-sm font-medium transition-all ${
          toast.type === 'error' ? 'bg-red-600 text-white' : 'bg-emerald-600 text-white'
        }`}>
          {toast.type === 'error' ? <AlertCircle className="w-4 h-4" /> : <Check className="w-4 h-4" />}
          {toast.msg}
        </div>
      )}

      {/* SIDEBAR DESKTOP */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-zinc-900/80 border-r border-zinc-800 p-4">
        <div className="flex items-center gap-3 px-2 py-3 mb-6">
          <img src="/icon-192.png" alt="Logo" className="w-10 h-10 rounded-xl shadow" />
          <div>
            <h1 className="font-bold text-lg leading-tight">FinanceApp</h1>
            <p className="text-xs text-zinc-400 truncate max-w-[150px]">{session.user.email}</p>
          </div>
        </div>

        <nav className="space-y-1 flex-1">
          {[
            { id: 'dashboard', label: 'Dashboard', icon: Home },
            { id: 'conti', label: 'I Miei Conti', icon: Landmark },
            { id: 'statistiche', label: 'Statistiche', icon: PieIcon },
            { id: 'investimenti', label: 'Portafoglio & Obiettivi', icon: Briefcase },
            { id: 'impostazioni', label: 'Impostazioni & Backup', icon: Settings },
          ].map(item => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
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
          className="w-full py-3 bg-blue-600 hover:bg-blue-500 text-white rounded-xl font-semibold flex items-center justify-center gap-2 shadow-lg shadow-blue-600/25 transition mb-3"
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
          <ErrorBoundary onReset={() => caricaTutto(false)}>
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
                onRefresh={() => caricaTutto(false)}
                loading={loadingData}
                notify={notify}
                onOpenSettings={() => setActiveTab('impostazioni')}
              />
            )}

          {activeTab === 'conti' && (
            <ContiTab conti={conti} speseRicorrenti={speseRicorrenti} nascondiDati={nascondiDati} onRefresh={() => caricaTutto(false)} notify={notify} />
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
              onRefresh={() => caricaTutto(false)}
              onRefreshPrices={() => aggiornaPrezziETF()}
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
              onRefresh={() => caricaTutto(false)}
              notify={notify}
              userEmail={session.user.email}
              onLockNow={() => setIsLocked(true)}
            />
          )}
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
        {[
          { id: 'dashboard', label: 'Home', icon: Home },
          { id: 'conti', label: 'Conti', icon: Landmark },
          { id: 'statistiche', label: 'Analisi', icon: PieIcon },
          { id: 'investimenti', label: 'Portafoglio', icon: Briefcase },
          { id: 'impostazioni', label: 'Altro', icon: Settings },
        ].map(item => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 py-1 rounded-lg text-[11px] font-medium transition ${
                active ? 'text-blue-500' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="truncate max-w-full px-0.5">{item.label}</span>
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
            caricaTutto(false);
            notify('Operazione salvata!');
          }}
          notify={notify}
        />
      )}
    </div>
  );
}
