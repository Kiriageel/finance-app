import React, { useState, useEffect, useMemo } from 'react';
import { supabase } from './supabaseClient';
import {
  Home, Landmark, PieChart as PieIcon, Briefcase, Settings, Plus, Eye, EyeOff,
  Trash2, RefreshCw, ArrowLeftRight, Sparkles, TrendingUp, Calendar, Search,
  Download, Upload, LogOut, Watch, Car, Palette, Puzzle, Package, Layers,
  ChevronRight, X, Check, AlertCircle, Target, Repeat
} from 'lucide-react';
import {
  PieChart, Pie, Cell, ResponsiveContainer, Tooltip as RechartsTooltip,
  BarChart, Bar, XAxis, YAxis
} from 'recharts';

// ==========================================
// UTILITY: DATE & FORMATTING
// ==========================================
// Converte timestamp Apple CoreData/Swift (secondi dal 2001-01-01) o stringhe ISO in Date JS
function parseAppleOrISODate(val) {
  if (!val && val !== 0) return new Date().toISOString();
  if (typeof val === 'number') {
    // Swift JSONEncoder di default usa timeIntervalSinceReferenceDate (1 Gen 2001 = 978307200 sec Unix)
    if (val < 2000000000) {
      return new Date((val + 978307200) * 1000).toISOString();
    }
    return new Date(val).toISOString();
  }
  const parsed = new Date(val);
  return isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
}

function formatCurrency(val, hidden = false) {
  if (hidden) return '**** €';
  const num = Number(val) || 0;
  return num.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
}

function formatDateIT(isoStr) {
  if (!isoStr) return '';
  return new Date(isoStr).toLocaleDateString('it-IT', { day: '2-digit', month: 'short', year: 'numeric' });
}

// Icone Intelligenti per Collezionismo (stessa logica Swift)
function getCollectibleIcon(categoria = '') {
  const cat = categoria.toLowerCase();
  if (cat.includes('pokemon') || cat.includes('pokémon') || cat.includes('carte') || cat.includes('tcg') || cat.includes('magic')) {
    return <Layers className="w-6 h-6 text-blue-400" />;
  }
  if (cat.includes('orolog') || cat.includes('rolex')) return <Watch className="w-6 h-6 text-amber-400" />;
  if (cat.includes('auto') || cat.includes('mot')) return <Car className="w-6 h-6 text-red-400" />;
  if (cat.includes('arte') || cat.includes('quadr')) return <Palette className="w-6 h-6 text-purple-400" />;
  if (cat.includes('gioiell') || cat.includes('oro')) return <Sparkles className="w-6 h-6 text-yellow-400" />;
  if (cat.includes('lego') || cat.includes('gioch')) return <Puzzle className="w-6 h-6 text-emerald-400" />;
  return <Package className="w-6 h-6 text-blue-400" />;
}

async function fetchYahooPrice(symbol) {
  if (!symbol) return null;
  try {
    const res = await fetch(`/api/quote?symbol=${encodeURIComponent(symbol)}`);
    if (res.ok) {
      const json = await res.json();
      if (json.price) return Number(json.price);
    }
  } catch (_) {}
  // Fallback pubblico CORS nel caso venga eseguito in locale con npm run dev
  try {
    const fallbackUrl = `https://api.allorigins.win/raw?url=${encodeURIComponent(`https://query1.finance.yahoo.com/v8/finance/chart/${symbol.trim().toUpperCase()}`)}`;
    const res2 = await fetch(fallbackUrl);
    const data = await res2.json();
    return data?.chart?.result?.[0]?.meta?.regularMarketPrice ?? null;
  } catch (_) {
    return null;
  }
}

// ==========================================
// MAIN APP COMPONENT
// ==========================================
export default function App() {
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

  // Stato Navigazione
  const [activeTab, setActiveTab] = useState('dashboard'); // dashboard, conti, statistiche, investimenti, impostazioni
  const [nascondiDati, setNascondiDati] = useState(() => localStorage.getItem('nascondiDati') === 'true');

  // Database State
  const [conti, setConti] = useState([]);
  const [categorie, setCategorie] = useState([]);
  const [transazioni, setTransazioni] = useState([]);
  const [categorieInv, setCategorieInv] = useState([]);
  const [invFisici, setInvFisici] = useState([]);
  const [invFinanziari, setInvFinanziari] = useState([]); // include array .movimenti_etf
  const [obiettivi, setObiettivi] = useState([]);
  const [speseRicorrenti, setSpeseRicorrenti] = useState([]);
  const [prezziLive, setPrezziLive] = useState({});
  const [loadingData, setLoadingData] = useState(false);

  // Modali Globali
  const [showAddTx, setShowAddTx] = useState(false);
  const [toast, setToast] = useState(null);

  const notify = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3200);
  };

  useEffect(() => {
    localStorage.setItem('nascondiDati', nascondiDati);
  }, [nascondiDati]);

  // Auth Listener
  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setAuthLoading(false);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
    });
    return () => subscription.unsubscribe();
  }, []);

  // Caricamento iniziale + Controllo Spese Ricorrenti (come ContentView.swift)
  useEffect(() => {
    if (session?.user) {
      caricaTutto(true);
    }
  }, [session]);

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

      const contiData = resConti.data || [];
      const catData = resCat.data || [];
      const txData = resTx.data || [];
      const catInvData = resCatInv.data || [];
      const fisiciData = resFisici.data || [];
      const etfData = resETF.data || [];
      const obData = resOb.data || [];
      const speseData = resSpese.data || [];

      setConti(contiData);
      setCategorie(catData);
      setTransazioni(txData);
      setCategorieInv(catInvData);
      setInvFisici(fisiciData);
      setInvFinanziari(etfData);
      setObiettivi(obData);
      setSpeseRicorrenti(speseData);

      // Scarica prezzi Live ETF
      aggiornaPrezziETF(etfData);

      // Processa spese ricorrenti scadute (una volta all'avvio)
      if (eseguiAutomazioni && speseData.length > 0) {
        await processaSpeseRicorrenti(speseData, contiData, etfData, obData);
      }
    } catch (err) {
      console.error(err);
      notify('Errore nel caricamento dati', 'error');
    } finally {
      setLoadingData(false);
    }
  }

  async function aggiornaPrezziETF(listaETF = invFinanziari) {
    const nuoviPrezzi = { ...prezziLive };
    await Promise.all(
      listaETF.map(async (etf) => {
        const p = await fetchYahooPrice(etf.simbolo);
        if (p !== null) nuoviPrezzi[etf.simbolo] = p;
      })
    );
    setPrezziLive(nuoviPrezzi);
  }

  // Motore Automatico Spese Ricorrenti (replica fedele di ContentView.swift)
  async function processaSpeseRicorrenti(speseList, contiList, etfList, obList) {
    const oggi = new Date();
    let haAggiornato = false;

    for (const spesa of speseList) {
      let scadenza = new Date(spesa.data_prossima_scadenza);
      if (scadenza > oggi) continue;

      haAggiornato = true;
      const importoAssoluto = Math.abs(Number(spesa.importo));

      while (scadenza <= oggi) {
        const scadenzaISO = scadenza.toISOString();

        if (spesa.conto_destinazione_id && spesa.conto_id) {
          // Giroconto automatico
          await supabase.from('transazioni').insert([
            { importo: -importoAssoluto, data: scadenzaISO, nota: `Giroconto auto: ${spesa.nome}`, conto_id: spesa.conto_id, categoria_id: null },
            { importo: importoAssoluto, data: scadenzaISO, nota: `Giroconto auto: ${spesa.nome}`, conto_id: spesa.conto_destinazione_id, categoria_id: null }
          ]);
          const orig = contiList.find(c => c.id === spesa.conto_id);
          const dest = contiList.find(c => c.id === spesa.conto_destinazione_id);
          if (orig) {
            orig.saldo_iniziale -= importoAssoluto;
            await supabase.from('conti').update({ saldo_iniziale: orig.saldo_iniziale }).eq('id', orig.id);
          }
          if (dest) {
            dest.saldo_iniziale += importoAssoluto;
            await supabase.from('conti').update({ saldo_iniziale: dest.saldo_iniziale }).eq('id', dest.id);
          }
        } else {
          // Spesa normale, PAC o Obiettivo
          await supabase.from('transazioni').insert({
            importo: -importoAssoluto,
            data: scadenzaISO,
            nota: `Addebito automatico: ${spesa.nome}`,
            conto_id: spesa.conto_id,
            categoria_id: spesa.categoria_id
          });
          const conto = contiList.find(c => c.id === spesa.conto_id);
          if (conto) {
            conto.saldo_iniziale -= importoAssoluto;
            await supabase.from('conti').update({ saldo_iniziale: conto.saldo_iniziale }).eq('id', conto.id);
          }

          if (spesa.etf_collegato_id) {
            const etf = etfList.find(e => e.id === spesa.etf_collegato_id);
            if (etf) {
              const prezzo = await fetchYahooPrice(etf.simbolo);
              if (prezzo && prezzo > 0) {
                await supabase.from('movimenti_etf').insert({
                  etf_id: etf.id,
                  data: scadenzaISO,
                  importo_investito: importoAssoluto,
                  prezzo_eseguito: prezzo,
                  quantita_comprata: importoAssoluto / prezzo
                });
              }
            }
          }

          if (spesa.obiettivo_collegato_id) {
            const ob = obList.find(o => o.id === spesa.obiettivo_collegato_id);
            if (ob) {
              ob.importo_attuale += importoAssoluto;
              await supabase.from('obiettivi').update({ importo_attuale: ob.importo_attuale }).eq('id', ob.id);
            }
          }
        }

        // Avanza alla prossima scadenza
        if (spesa.frequenza === 'Mensile') scadenza.setMonth(scadenza.getMonth() + 1);
        else if (spesa.frequenza === 'Trimestrale') scadenza.setMonth(scadenza.getMonth() + 3);
        else if (spesa.frequenza === 'Semestrale') scadenza.setMonth(scadenza.getMonth() + 6);
        else if (spesa.frequenza === 'Annuale') scadenza.setFullYear(scadenza.getFullYear() + 1);
        else break;
      }

      await supabase.from('spese_ricorrenti').update({ data_prossima_scadenza: scadenza.toISOString() }).eq('id', spesa.id);
    }

    if (haAggiornato) {
      notify('Automazioni scadute registrate con successo!');
      await caricaTutto(false);
    }
  }

  // Calcoli globali Patrimonio
  const saldoConti = useMemo(() => conti.reduce((acc, c) => acc + Number(c.saldo_iniziale || 0), 0), [conti]);
  const valoreFisici = useMemo(() => invFisici.reduce((acc, i) => acc + Number(i.valore_stimato || 0), 0), [invFisici]);
  const valoreETF = useMemo(() => {
    return invFinanziari.reduce((tot, etf) => {
      const movs = etf.movimenti_etf || [];
      const quote = movs.reduce((q, m) => q + Number(m.quantita_comprata || 0), 0);
      // Se il prezzo live non è ancora arrivato, usa l'ultimo prezzo eseguito come stima temporanea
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

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col md:flex-row">
      {/* Toast Notification */}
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
      <main className="flex-1 md:pl-64 pb-28 md:pb-10">
        <div className="max-w-4xl mx-auto p-4 md:p-8">
          {activeTab === 'dashboard' && (
            <DashboardTab
              conti={conti}
              categorie={categorie}
              transazioni={transazioni}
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
            <ContiTab conti={conti} nascondiDati={nascondiDati} onRefresh={() => caricaTutto(false)} notify={notify} />
          )}

          {activeTab === 'statistiche' && (
            <StatisticheTab transazioni={transazioni} conti={conti} categorie={categorie} />
          )}

          {activeTab === 'investimenti' && (
            <InvestimentiTab
              invFisici={invFisici}
              invFinanziari={invFinanziari}
              obiettivi={obiettivi}
              categorieInv={categorieInv}
              speseRicorrenti={speseRicorrenti}
              prezziLive={prezziLive}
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
            />
          )}
        </div>
      </main>

      {/* FLOATING ACTION BUTTON MOBILE (Stile ContentView.swift) */}
      <button
        onClick={() => setShowAddTx(true)}
        className="md:hidden fixed bottom-20 left-1/2 -translate-x-1/2 z-40 w-14 h-14 bg-blue-600 hover:bg-blue-500 text-white rounded-full flex items-center justify-center shadow-xl shadow-blue-600/40 active:scale-95 transition"
        aria-label="Nuova Transazione"
      >
        <Plus className="w-7 h-7" />
      </button>

      {/* BOTTOM TAB BAR MOBILE */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-zinc-900/95 backdrop-blur border-t border-zinc-800 flex justify-around items-center py-2 px-1">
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
              className={`flex flex-col items-center gap-0.5 px-3 py-1 rounded-lg text-[11px] font-medium ${
                active ? 'text-blue-500' : 'text-zinc-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* MODALE NUOVA TRANSAZIONE / GIROCONTO / OBIETTIVO */}
      {showAddTx && (
        <AggiungiTransazioneModal
          conti={conti}
          categorie={categorie}
          obiettivi={obiettivi}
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

// ==========================================
// SCHERMATA DI LOGIN / REGISTRAZIONE
// ==========================================
function AuthScreen({ notify }) {
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setErrorMsg('');
    setLoading(true);
    try {
      if (isLogin) {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else {
        const { error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;
        notify('Account creato! Accesso effettuato.');
      }
    } catch (err) {
      setErrorMsg(err.message || 'Errore di autenticazione');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-zinc-950 p-4">
      <div className="w-full max-w-md bg-zinc-900 border border-zinc-800 rounded-3xl p-8 shadow-2xl">
        <div className="flex flex-col items-center text-center mb-6">
          <img src="/icon-192.png" alt="Logo" className="w-20 h-20 rounded-2xl shadow-lg mb-4" />
          <h1 className="text-2xl font-bold">FinanceApp Cloud</h1>
          <p className="text-sm text-zinc-400 mt-1">
            Il tuo patrimonio sincronizzato su iPhone e PC
          </p>
        </div>

        <div className="grid grid-cols-2 bg-zinc-800 p-1 rounded-xl mb-6 text-sm font-medium">
          <button
            type="button"
            onClick={() => setIsLogin(true)}
            className={`py-2 rounded-lg transition ${isLogin ? 'bg-zinc-950 text-white shadow' : 'text-zinc-400'}`}
          >
            Accedi
          </button>
          <button
            type="button"
            onClick={() => setIsLogin(false)}
            className={`py-2 rounded-lg transition ${!isLogin ? 'bg-zinc-950 text-white shadow' : 'text-zinc-400'}`}
          >
            Registrati
          </button>
        </div>

        {errorMsg && (
          <div className="mb-4 p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-red-400 text-xs">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs text-zinc-400 mb-1">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="tuo@email.it"
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <label className="block text-xs text-zinc-400 mb-1">Password (min. 6 caratteri)</label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-blue-500"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold rounded-xl shadow-lg shadow-blue-600/25 transition"
          >
            {loading ? 'Attendere...' : isLogin ? 'Entra nel Portafoglio' : 'Crea il tuo Account'}
          </button>
        </form>
      </div>
    </div>
  );
}

// ==========================================
// 1. DASHBOARD TAB
// ==========================================
function DashboardTab({
  conti, categorie, transazioni, saldoConti, valoreFisici, valoreETF, patrimonioNetto,
  nascondiDati, setNascondiDati, onRefresh, loading, notify, onOpenSettings
}) {
  const [ricerca, setRicerca] = useState('');

  const mappaConti = useMemo(() => Object.fromEntries(conti.map(c => [c.id, c])), [conti]);
  const mappaCat = useMemo(() => Object.fromEntries(categorie.map(c => [c.id, c])), [categorie]);

  const txFiltrate = useMemo(() => {
    if (!ricerca.trim()) return transazioni.slice(0, 15);
    const q = ricerca.toLowerCase();
    return transazioni.filter(t => {
      const catNome = mappaCat[t.categoria_id]?.nome?.toLowerCase() || 'giroconto';
      const contoNome = mappaConti[t.conto_id]?.nome?.toLowerCase() || '';
      const nota = (t.nota || '').toLowerCase();
      const dataStr = formatDateIT(t.data).toLowerCase();
      return catNome.includes(q) || contoNome.includes(q) || nota.includes(q) || dataStr.includes(q);
    }).slice(0, 30);
  }, [transazioni, ricerca, mappaCat, mappaConti]);

  async function eliminaTx(tx) {
    if (!confirm('Eliminare questa transazione e ripristinare il saldo del conto?')) return;
    if (tx.conto_id && mappaConti[tx.conto_id]) {
      const nuovoSaldo = Number(mappaConti[tx.conto_id].saldo_iniziale) - Number(tx.importo);
      await supabase.from('conti').update({ saldo_iniziale: nuovoSaldo }).eq('id', tx.conto_id);
    }
    await supabase.from('transazioni').delete().eq('id', tx.id);
    notify('Transazione eliminata');
    onRefresh();
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold">Dashboard</h2>
        <div className="flex items-center gap-2">
          <button
            onClick={onRefresh}
            className="p-2.5 rounded-xl bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 transition"
            title="Aggiorna dati e prezzi"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-blue-400' : 'text-zinc-300'}`} />
          </button>
          <button
            onClick={onOpenSettings}
            className="p-2.5 rounded-xl bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 transition"
            title="Backup & Impostazioni"
          >
            <Settings className="w-4 h-4 text-zinc-300" />
          </button>
        </div>
      </div>

      {/* CARD PATRIMONIO NETTO */}
      <div className="bg-gradient-to-br from-zinc-900 to-zinc-900/60 border border-zinc-800 rounded-3xl p-6 shadow-xl">
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm font-medium text-zinc-400">Patrimonio Netto</span>
          <button
            onClick={() => setNascondiDati(!nascondiDati)}
            className="p-2 rounded-xl hover:bg-zinc-800 text-blue-400 transition"
          >
            {nascondiDati ? <EyeOff className="w-5 h-5 text-zinc-400" /> : <Eye className="w-5 h-5" />}
          </button>
        </div>
        <div className={`text-4xl md:text-5xl font-extrabold tracking-tight my-2 ${patrimonioNetto < 0 ? 'text-red-400' : 'text-white'}`}>
          {formatCurrency(patrimonioNetto, nascondiDati)}
        </div>
        <div className="border-t border-zinc-800 my-4" />
        <div className="grid grid-cols-3 gap-2 text-xs md:text-sm">
          <div>
            <p className="text-zinc-400">Liquidità</p>
            <p className="font-bold mt-0.5">{formatCurrency(saldoConti, nascondiDati)}</p>
          </div>
          <div className="text-center">
            <p className="text-zinc-400">Collezioni</p>
            <p className="font-bold mt-0.5">{formatCurrency(valoreFisici, nascondiDati)}</p>
          </div>
          <div className="text-right">
            <p className="text-zinc-400">Finanza (ETF)</p>
            <p className="font-bold mt-0.5">{formatCurrency(valoreETF, nascondiDati)}</p>
          </div>
        </div>
      </div>

      {/* BARRA DI RICERCA */}
      <div className="relative">
        <Search className="w-4 h-4 text-zinc-500 absolute left-4 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={ricerca}
          onChange={e => setRicerca(e.target.value)}
          placeholder="Cerca spesa, nota, conto o data..."
          className="w-full bg-zinc-900 border border-zinc-800 rounded-2xl pl-11 pr-4 py-3 text-sm focus:outline-none focus:border-blue-500"
        />
      </div>

      {/* LISTA TRANSAZIONI */}
      <div>
        <h3 className="text-lg font-bold mb-3">
          {ricerca.trim() ? 'Risultati Ricerca' : 'Ultime Transazioni'}
        </h3>

        {txFiltrate.length === 0 ? (
          <div className="text-center py-12 bg-zinc-900/40 border border-zinc-800/60 rounded-2xl text-zinc-500 text-sm">
            {ricerca.trim() ? 'Nessun risultato trovato.' : 'Nessuna transazione registrata.'}
          </div>
        ) : (
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl divide-y divide-zinc-800/70">
            {txFiltrate.map(tx => {
              const cat = mappaCat[tx.categoria_id];
              const conto = mappaConti[tx.conto_id];
              const isGiroconto = !tx.categoria_id;
              const isPositivo = Number(tx.importo) >= 0;

              return (
                <div key={tx.id} className="p-4 flex items-center justify-between gap-3 hover:bg-zinc-800/40 transition">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                      isGiroconto ? 'bg-blue-500/15 text-blue-400' : isPositivo ? 'bg-emerald-500/15 text-emerald-400' : 'bg-red-500/15 text-red-400'
                    }`}>
                      {isGiroconto ? <ArrowLeftRight className="w-5 h-5" /> : <TrendingUp className="w-5 h-5" />}
                    </div>
                    <div className="min-w-0">
                      <p className="font-semibold text-sm truncate">
                        {isGiroconto ? (tx.nota?.startsWith('Versamento:') ? 'Obiettivo' : 'Giroconto') : (cat?.nome || 'Senza Categoria')}
                      </p>
                      <p className="text-xs text-zinc-400 truncate">
                        {formatDateIT(tx.data)} • {conto?.nome || 'Conto'}
                      </p>
                      {tx.nota && <p className="text-xs text-zinc-500 truncate mt-0.5">{tx.nota}</p>}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className={`font-bold text-sm ${
                      isGiroconto ? 'text-zinc-200' : isPositivo ? 'text-emerald-400' : 'text-zinc-100'
                    }`}>
                      {isPositivo && !nascondiDati ? '+' : ''}{formatCurrency(tx.importo, nascondiDati)}
                    </span>
                    <button
                      onClick={() => eliminaTx(tx)}
                      className="p-1.5 text-zinc-500 hover:text-red-400 transition"
                      title="Elimina"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

// ==========================================
// MODALE NUOVA TRANSAZIONE (Normale / Giroconto / A Obiettivo)
// ==========================================
function AggiungiTransazioneModal({ conti, categorie, obiettivi, onClose, onSaved, notify }) {
  const [tipo, setTipo] = useState(0); // 0 = Normale, 1 = Giroconto, 2 = Obiettivo
  const [importo, setImporto] = useState('');
  const [data, setData] = useState(() => new Date().toISOString().split('T')[0]);
  const [nota, setNota] = useState('');
  const [contoId, setContoId] = useState(conti[0]?.id || '');
  const [categoriaId, setCategoriaId] = useState(categorie[0]?.id || '');
  const [contoOrigineId, setContoOrigineId] = useState(conti[0]?.id || '');
  const [contoDestId, setContoDestId] = useState(conti[1]?.id || '');
  const [obiettivoId, setObiettivoId] = useState(obiettivi[0]?.id || '');
  const [saving, setSaving] = useState(false);

  async function handleSave(e) {
    e.preventDefault();
    const val = Math.abs(parseFloat(importo.replace(',', '.')) || 0);
    if (val <= 0) return notify('Inserisci un importo valido', 'error');

    setSaving(true);
    const dataISO = new Date(data).toISOString();

    try {
      if (tipo === 0) {
        const cat = categorie.find(c => c.id === categoriaId);
        const conto = conti.find(c => c.id === contoId);
        if (!cat || !conto) return notify('Seleziona conto e categoria', 'error');
        const impFinale = cat.is_entrata ? val : -val;

        await supabase.from('transazioni').insert({
          importo: impFinale, data: dataISO, nota, conto_id: conto.id, categoria_id: cat.id
        });
        await supabase.from('conti').update({ saldo_iniziale: Number(conto.saldo_iniziale) + impFinale }).eq('id', conto.id);

      } else if (tipo === 1) {
        const orig = conti.find(c => c.id === contoOrigineId);
        const dest = conti.find(c => c.id === contoDestId);
        if (!orig || !dest || orig.id === dest.id) return notify('Seleziona due conti diversi', 'error');

        await supabase.from('transazioni').insert([
          { importo: -val, data: dataISO, nota: nota || `Giroconto verso ${dest.nome}`, conto_id: orig.id, categoria_id: null },
          { importo: val, data: dataISO, nota: nota || `Giroconto da ${orig.nome}`, conto_id: dest.id, categoria_id: null }
        ]);
        await supabase.from('conti').update({ saldo_iniziale: Number(orig.saldo_iniziale) - val }).eq('id', orig.id);
        await supabase.from('conti').update({ saldo_iniziale: Number(dest.saldo_iniziale) + val }).eq('id', dest.id);

      } else {
        const conto = conti.find(c => c.id === contoId);
        const ob = obiettivi.find(o => o.id === obiettivoId);
        if (!conto || !ob) return notify('Seleziona conto e obiettivo', 'error');

        await supabase.from('transazioni').insert({
          importo: -val, data: dataISO, nota: nota || `Versamento: ${ob.nome}`, conto_id: conto.id, categoria_id: null
        });
        await supabase.from('conti').update({ saldo_iniziale: Number(conto.saldo_iniziale) - val }).eq('id', conto.id);
        await supabase.from('obiettivi').update({ importo_attuale: Number(ob.importo_attuale) + val }).eq('id', ob.id);
      }

      onSaved();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end md:items-center justify-center p-0 md:p-4">
      <div className="bg-zinc-900 border border-zinc-800 w-full max-w-lg rounded-t-3xl md:rounded-3xl p-6 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold">
            {tipo === 0 ? 'Nuova Transazione' : tipo === 1 ? 'Nuovo Giroconto' : 'Versamento Obiettivo'}
          </h3>
          <button onClick={onClose} className="p-1.5 rounded-lg bg-zinc-800 text-zinc-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-3 bg-zinc-800 p-1 rounded-xl mb-5 text-xs font-semibold">
          {['Normale', 'Giroconto', 'A Obiettivo'].map((label, idx) => (
            <button
              key={label}
              type="button"
              onClick={() => setTipo(idx)}
              className={`py-2 rounded-lg transition ${tipo === idx ? 'bg-zinc-950 text-white shadow' : 'text-zinc-400'}`}
            >
              {label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs text-zinc-400 mb-1">Importo (€)</label>
            <input
              type="text"
              inputMode="decimal"
              required
              placeholder="0,00"
              value={importo}
              onChange={e => setImporto(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-3 text-2xl font-bold focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Data</label>
              <input
                type="date"
                value={data}
                onChange={e => setData(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Nota</label>
              <input
                type="text"
                placeholder="Descrizione..."
                value={nota}
                onChange={e => setNota(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm"
              />
            </div>
          </div>

          {tipo === 0 && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Conto</label>
                <select value={contoId} onChange={e => setContoId(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm">
                  <option value="">Seleziona...</option>
                  {conti.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Categoria</label>
                <select value={categoriaId} onChange={e => setCategoriaId(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm">
                  <option value="">Seleziona...</option>
                  {categorie.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.is_entrata ? '🟢' : '🔴'} {c.nome}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {tipo === 1 && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Da Conto</label>
                <select value={contoOrigineId} onChange={e => setContoOrigineId(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm">
                  <option value="">Seleziona...</option>
                  {conti.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Verso Conto</label>
                <select value={contoDestId} onChange={e => setContoDestId(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm">
                  <option value="">Seleziona...</option>
                  {conti.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
              </div>
            </div>
          )}

          {tipo === 2 && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Preleva dal Conto</label>
                <select value={contoId} onChange={e => setContoId(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm">
                  <option value="">Seleziona...</option>
                  {conti.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Versa nell'Obiettivo</label>
                <select value={obiettivoId} onChange={e => setObiettivoId(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm">
                  <option value="">Seleziona...</option>
                  {obiettivi.map(o => <option key={o.id} value={o.id}>{o.nome}</option>)}
                </select>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full py-3.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold rounded-xl shadow-lg transition mt-2"
          >
            {saving ? 'Salvataggio...' : 'Salva Operazione'}
          </button>
        </form>
      </div>
    </div>
  );
}

// ==========================================
// 2. CONTI TAB
// ==========================================
function ContiTab({ conti, nascondiDati, onRefresh, notify }) {
  const [nome, setNome] = useState('');
  const [saldo, setSaldo] = useState('');

  async function aggiungiConto(e) {
    e.preventDefault();
    if (!nome.trim()) return;
    const s = parseFloat(saldo.replace(',', '.')) || 0;
    const { error } = await supabase.from('conti').insert({ nome: nome.trim(), saldo_iniziale: s });
    if (error) return notify(error.message, 'error');
    setNome('');
    setSaldo('');
    notify('Conto aggiunto!');
    onRefresh();
  }

  async function eliminaConto(id) {
    if (!confirm('Eliminare questo conto e tutte le sue transazioni collegate?')) return;
    await supabase.from('conti').delete().eq('id', id);
    notify('Conto eliminato');
    onRefresh();
  }

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold">I Miei Conti</h2>

      <form onSubmit={aggiungiConto} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 grid grid-cols-1 md:grid-cols-3 gap-3">
        <input
          type="text"
          placeholder="Nome Conto (es. Intesa, Revolut)"
          value={nome}
          onChange={e => setNome(e.target.value)}
          className="bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm"
        />
        <input
          type="text"
          inputMode="decimal"
          placeholder="Saldo Attuale (€)"
          value={saldo}
          onChange={e => setSaldo(e.target.value)}
          className="bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm"
        />
        <button type="submit" className="bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-xl py-2.5 text-sm">
          + Aggiungi Conto
        </button>
      </form>

      {conti.length === 0 ? (
        <p className="text-center text-zinc-500 py-10 text-sm">Nessun conto presente. Creane uno qui sopra!</p>
      ) : (
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl divide-y divide-zinc-800">
          {conti.map(conto => (
            <div key={conto.id} className="p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-500/15 text-blue-400 flex items-center justify-center">
                  <Landmark className="w-5 h-5" />
                </div>
                <span className="font-semibold">{conto.nome}</span>
              </div>
              <div className="flex items-center gap-4">
                <span className="font-bold text-lg">{formatCurrency(conto.saldo_iniziale, nascondiDati)}</span>
                <button onClick={() => eliminaConto(conto.id)} className="text-zinc-500 hover:text-red-400">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ==========================================
// 3. STATISTICHE TAB (Replica fedele di StatisticheView.swift)
// ==========================================
function StatisticheTab({ transazioni, conti, categorie }) {
  const [tipoStatistica, setTipoStatistica] = useState(0); // 0 = Uscite, 1 = Entrate
  const [periodoFiltro, setPeriodoFiltro] = useState(0); // 0 = Mese, 1 = Anno, 2 = Tutto
  const [contoFiltro, setContoFiltro] = useState('');
  const [dettaglioCat, setDettaglioCat] = useState(null);

  const mappaCat = useMemo(() => Object.fromEntries(categorie.map(c => [c.id, c])), [categorie]);

  const paletteUscite = ['#EF4444', '#3B82F6', '#F97316', '#A855F7', '#EC4899', '#EAB308', '#6366F1', '#8B5CF6'];
  const paletteEntrate = ['#10B981', '#34D399', '#14B8A6', '#06B6D4', '#22C55E', '#84CC16'];

  const mesiDivisore = useMemo(() => {
    if (periodoFiltro === 0) return 1.0;
    const timestamps = transazioni.map(t => new Date(t.data).getTime()).filter(n => !isNaN(n));
    const primaTx = timestamps.length > 0 ? new Date(Math.min(...timestamps)) : new Date();
    const oggi = new Date();

    if (periodoFiltro === 1) {
      const unAnnoFa = new Date();
      unAnnoFa.setFullYear(oggi.getFullYear() - 1);
      const inizioReale = primaTx > unAnnoFa ? primaTx : unAnnoFa;
      const giorni = (oggi - inizioReale) / (1000 * 60 * 60 * 24);
      return Math.max(1.0, giorni / 30.44);
    } else {
      const giorni = (oggi - primaTx) / (1000 * 60 * 60 * 24);
      return Math.max(1.0, giorni / 30.44);
    }
  }, [transazioni, periodoFiltro]);

  const datiPerGrafico = useMemo(() => {
    const riepilogo = {};
    const oggi = new Date();
    const inizioMese = new Date(oggi.getFullYear(), oggi.getMonth(), 1);
    const unAnnoFa = new Date();
    unAnnoFa.setFullYear(oggi.getFullYear() - 1);

    for (const tx of transazioni) {
      if (!tx.categoria_id || !mappaCat[tx.categoria_id]) continue;
      if (contoFiltro && tx.conto_id !== contoFiltro) continue;
      const isUscita = Number(tx.importo) < 0;
      if ((tipoStatistica === 0 && !isUscita) || (tipoStatistica === 1 && isUscita)) continue;

      const d = new Date(tx.data);
      if (periodoFiltro === 0 && d < inizioMese) continue;
      if (periodoFiltro === 1 && d < unAnnoFa) continue;

      const nomeCat = mappaCat[tx.categoria_id].nome;
      riepilogo[nomeCat] = (riepilogo[nomeCat] || 0) + Math.abs(Number(tx.importo));
    }

    const palette = tipoStatistica === 1 ? paletteEntrate : paletteUscite;
    return Object.entries(riepilogo)
      .sort((a, b) => b[1] - a[1])
      .map(([name, value], idx) => ({
        name,
        value,
        color: palette[idx % palette.length]
      }));
  }, [transazioni, mappaCat, contoFiltro, tipoStatistica, periodoFiltro]);

  const totaleFiltro = datiPerGrafico.reduce((s, i) => s + i.value, 0);

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold">Statistiche</h2>

      {/* FILTRI */}
      <div className="space-y-3">
        <div className="grid grid-cols-2 bg-zinc-900 border border-zinc-800 p-1 rounded-xl text-sm font-semibold">
          <button onClick={() => setTipoStatistica(0)} className={`py-2 rounded-lg ${tipoStatistica === 0 ? 'bg-zinc-800 text-white' : 'text-zinc-400'}`}>Uscite</button>
          <button onClick={() => setTipoStatistica(1)} className={`py-2 rounded-lg ${tipoStatistica === 1 ? 'bg-zinc-800 text-white' : 'text-zinc-400'}`}>Entrate</button>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="grid grid-cols-3 bg-zinc-900 border border-zinc-800 p-1 rounded-xl text-xs font-semibold flex-1">
            {['Mese', 'Anno', 'Tutto'].map((lbl, idx) => (
              <button key={lbl} onClick={() => setPeriodoFiltro(idx)} className={`py-2 rounded-lg ${periodoFiltro === idx ? 'bg-zinc-800 text-white' : 'text-zinc-400'}`}>
                {lbl}
              </button>
            ))}
          </div>

          <select
            value={contoFiltro}
            onChange={e => setContoFiltro(e.target.value)}
            className="bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2 text-sm"
          >
            <option value="">Tutti i Conti</option>
            {conti.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        </div>
      </div>

      {datiPerGrafico.length === 0 ? (
        <div className="text-center py-16 text-zinc-500 bg-zinc-900/40 border border-zinc-800 rounded-2xl">
          Nessun dato per questi filtri.
        </div>
      ) : (
        <>
          <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6">
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={datiPerGrafico}
                    dataKey="value"
                    nameKey="name"
                    innerRadius="55%"
                    outerRadius="85%"
                    paddingAngle={2}
                  >
                    {datiPerGrafico.map((entry, index) => (
                      <Cell key={index} fill={entry.color} />
                    ))}
                  </Pie>
                  <RechartsTooltip formatter={(v) => formatCurrency(v)} contentStyle={{ backgroundColor: '#18181b', borderColor: '#27272a', borderRadius: '12px' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="flex items-center justify-between border-t border-zinc-800 pt-4 mt-2">
              <span className="text-zinc-400 font-medium">Totale {tipoStatistica === 0 ? 'Uscite' : 'Entrate'}:</span>
              <span className="text-2xl font-bold">{formatCurrency(totaleFiltro)}</span>
            </div>
          </div>

          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl divide-y divide-zinc-800">
            {datiPerGrafico.map(item => {
              const perc = (item.value / totaleFiltro) * 100;
              return (
                <button
                  key={item.name}
                  onClick={() => {
                    const media = item.value / mesiDivisore;
                    setDettaglioCat({
                      ...item,
                      perc,
                      mediaMensile: media,
                      proiezioneAnnua: media * 12,
                      mesiAnalizzati: mesiDivisore
                    });
                  }}
                  className="w-full p-4 flex items-center justify-between hover:bg-zinc-800/50 transition text-left"
                >
                  <div className="flex items-center gap-3">
                    <span className="w-3.5 h-3.5 rounded-full" style={{ backgroundColor: item.color }} />
                    <span className="font-semibold">{item.name}</span>
                  </div>
                  <div className="text-right">
                    <p className="font-bold">{formatCurrency(item.value)}</p>
                    <p className="text-xs text-zinc-400">{perc.toFixed(1)}%</p>
                  </div>
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* SHEET DETTAGLIO CATEGORIA */}
      {dettaglioCat && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end md:items-center justify-center p-0 md:p-4">
          <div className="bg-zinc-900 border border-zinc-800 w-full max-w-md rounded-t-3xl md:rounded-3xl p-6 space-y-5">
            <div className="flex justify-between items-center">
              <div className="flex items-center gap-2.5">
                <span className="w-4 h-4 rounded-full" style={{ backgroundColor: dettaglioCat.color }} />
                <h3 className="text-xl font-bold">{dettaglioCat.name}</h3>
              </div>
              <button onClick={() => setDettaglioCat(null)} className="p-1.5 rounded-lg bg-zinc-800 text-zinc-400"><X className="w-5 h-5" /></button>
            </div>
            <div className="text-center py-2">
              <p className="text-4xl font-extrabold">{formatCurrency(dettaglioCat.value)}</p>
              <p className="text-xs text-zinc-400 mt-1">Rappresenta il {dettaglioCat.perc.toFixed(1)}% del totale</p>
            </div>
            <div className="space-y-3">
              <div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-4 flex justify-between items-center">
                <div>
                  <p className="text-xs text-zinc-400">Impatto Mensile</p>
                  <p className="text-lg font-bold">{formatCurrency(dettaglioCat.mediaMensile)} / mese</p>
                </div>
                <Calendar className="w-6 h-6 text-blue-400" />
              </div>
              <div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-4 flex justify-between items-center">
                <div>
                  <p className="text-xs text-zinc-400">{periodoFiltro === 1 ? 'Totale Annualizzato' : 'Run-Rate Annuo'}</p>
                  <p className="text-lg font-bold">{formatCurrency(dettaglioCat.proiezioneAnnua)} / anno</p>
                </div>
                <TrendingUp className="w-6 h-6 text-purple-400" />
              </div>
            </div>
            <p className="text-xs text-zinc-500 text-center">
              {periodoFiltro === 0
                ? "Stai visualizzando il filtro mensile riferito solo al mese corrente."
                : `Calcolo basato su un periodo analizzato di ${dettaglioCat.mesiAnalizzati.toFixed(1)} mesi.`}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

// ==========================================
// 4. INVESTIMENTI TAB (Collezionismo, ETF, Obiettivi + CAGR & Simulatore FIRE)
// ==========================================
function InvestimentiTab({
  invFisici, invFinanziari, obiettivi, categorieInv, speseRicorrenti, prezziLive,
  onRefresh, onRefreshPrices, notify
}) {
  const [subTab, setSubTab] = useState(0); // 0 = Collezionismo, 1 = ETF, 2 = Obiettivi

  // Modali
  const [showAddFisico, setShowAddFisico] = useState(false);
  const [editFisico, setEditFisico] = useState(null);
  const [showProjFisici, setShowProjFisici] = useState(false);

  const [showAddETF, setShowAddETF] = useState(false);
  const [selectedETF, setSelectedETF] = useState(null);
  const [showProjETF, setShowProjETF] = useState(false);
  const [showSimFIRE, setShowSimFIRE] = useState(false);

  const [showAddObiettivo, setShowAddObiettivo] = useState(false);

  // Calcoli Fisici + CAGR
  const totaleSpesoFisici = invFisici.reduce((s, i) => s + Number(i.prezzo_acquisto || 0), 0);
  const valoreAttualeFisici = invFisici.reduce((s, i) => s + Number(i.valore_stimato || 0), 0);
  const profittoFisici = valoreAttualeFisici - totaleSpesoFisici;

  const cagrFisici = useMemo(() => {
    if (totaleSpesoFisici <= 0 || invFisici.length === 0) return 5.0;
    const minTs = Math.min(...invFisici.map(i => new Date(i.data_acquisto).getTime()));
    const giorni = (Date.now() - minTs) / (1000 * 60 * 60 * 24);
    const anni = Math.max(0.08, giorni / 365.25);
    const rapporto = valoreAttualeFisici / totaleSpesoFisici;
    if (rapporto <= 0) return 1.0;
    const cagr = (Math.pow(rapporto, 1.0 / anni) - 1) * 100;
    return Math.min(Math.max(cagr, 1.0), 20.0);
  }, [invFisici, totaleSpesoFisici, valoreAttualeFisici]);

  // Calcoli ETF + PAC + CAGR
  const totaleInvestitoETF = invFinanziari.reduce((tot, etf) => {
    return tot + (etf.movimenti_etf || []).reduce((s, m) => s + Number(m.importo_investito || 0), 0);
  }, 0);

  const valoreAttualeETF = invFinanziari.reduce((tot, etf) => {
    const movs = etf.movimenti_etf || [];
    const quote = movs.reduce((s, m) => s + Number(m.quantita_comprata || 0), 0);
    const fallback = movs.length > 0 ? Number(movs[movs.length - 1].prezzo_eseguito || 0) : 0;
    const p = prezziLive[etf.simbolo] ?? fallback;
    return tot + quote * p;
  }, 0);

  const profittoETF = valoreAttualeETF - totaleInvestitoETF;

  const pacMensileAutomatico = useMemo(() => {
    return speseRicorrenti
      .filter(s => s.etf_collegato_id)
      .reduce((tot, s) => {
        const imp = Number(s.importo || 0);
        if (s.frequenza === 'Trimestrale') return tot + imp / 3;
        if (s.frequenza === 'Semestrale') return tot + imp / 6;
        if (s.frequenza === 'Annuale') return tot + imp / 12;
        return tot + imp;
      }, 0);
  }, [speseRicorrenti]);

  const cagrETF = useMemo(() => {
    const tuttiMov = invFinanziari.flatMap(e => e.movimenti_etf || []);
    if (tuttiMov.length === 0 || totaleInvestitoETF <= 0) return 6.0;
    const minTs = Math.min(...tuttiMov.map(m => new Date(m.data).getTime()));
    const giorni = (Date.now() - minTs) / (1000 * 60 * 60 * 24);
    const anni = Math.max(0.08, giorni / 365.25);
    const rapporto = valoreAttualeETF / totaleInvestitoETF;
    if (rapporto <= 0) return 1.0;
    const cagr = (Math.pow(rapporto, 1.0 / anni) - 1) * 100;
    return Math.min(Math.max(cagr, 1.0), 12.0);
  }, [invFinanziari, totaleInvestitoETF, valoreAttualeETF]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold">{subTab === 2 ? 'I Miei Obiettivi' : 'Portafoglio'}</h2>
        <div className="flex items-center gap-2">
          {subTab === 1 && (
            <button
              onClick={() => setShowSimFIRE(true)}
              className="px-3 py-2 rounded-xl bg-purple-500/15 border border-purple-500/30 text-purple-300 text-xs font-bold flex items-center gap-1.5 hover:bg-purple-500/25 transition"
            >
              <Sparkles className="w-4 h-4" /> Simulatore FIRE
            </button>
          )}
          <button
            onClick={() => {
              if (subTab === 0) setShowAddFisico(true);
              else if (subTab === 1) setShowAddETF(true);
              else setShowAddObiettivo(true);
            }}
            className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" /> Aggiungi
          </button>
        </div>
      </div>

      {/* SEGMENTED CONTROL */}
      <div className="grid grid-cols-3 bg-zinc-900 border border-zinc-800 p-1 rounded-xl text-xs font-semibold">
        {['Collezionismo', 'ETF & Finanza', 'Obiettivi'].map((lbl, idx) => (
          <button
            key={lbl}
            onClick={() => setSubTab(idx)}
            className={`py-2.5 rounded-lg transition ${subTab === idx ? 'bg-zinc-800 text-white shadow' : 'text-zinc-400'}`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {/* --- SUBTAB 0: COLLEZIONISMO --- */}
      {subTab === 0 && (
        <div className="space-y-4">
          <div
            onClick={() => setShowProjFisici(true)}
            className="cursor-pointer bg-zinc-900 hover:bg-zinc-900/80 border border-zinc-800 rounded-3xl p-6 transition"
          >
            <div className="flex justify-between items-center mb-2">
              <span className="text-sm text-zinc-400 font-medium">Valore Collezione</span>
              <span className="px-2.5 py-1 rounded-lg bg-purple-500/15 text-purple-300 text-xs font-bold flex items-center gap-1">
                <TrendingUp className="w-3.5 h-3.5" /> Proiezioni
              </span>
            </div>
            <p className="text-3xl font-extrabold">{formatCurrency(valoreAttualeFisici)}</p>
            <div className="flex justify-between items-center mt-3 text-xs">
              <span className="text-zinc-400">Investito: {formatCurrency(totaleSpesoFisici)}</span>
              <span className={`font-bold text-sm ${profittoFisici >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                {profittoFisici >= 0 ? '+' : ''}{formatCurrency(profittoFisici)}
              </span>
            </div>
          </div>

          {invFisici.length === 0 ? (
            <p className="text-center py-12 text-zinc-500 text-sm">Nessun oggetto in collezione.</p>
          ) : (
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl divide-y divide-zinc-800">
              {invFisici.map(item => {
                const crescita = item.prezzo_acquisto > 0
                  ? ((item.valore_stimato - item.prezzo_acquisto) / item.prezzo_acquisto) * 100
                  : 0;
                return (
                  <div
                    key={item.id}
                    onClick={() => setEditFisico(item)}
                    className="p-4 flex items-center justify-between gap-3 hover:bg-zinc-800/50 cursor-pointer transition"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-11 h-11 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-center shrink-0">
                        {getCollectibleIcon(item.categoria)}
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-sm truncate">{item.nome}</p>
                        <span className="inline-block mt-1 px-2 py-0.5 text-[11px] font-medium rounded bg-blue-500/15 text-blue-400">
                          {item.categoria}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        <p className="font-bold text-sm">{formatCurrency(item.valore_stimato)}</p>
                        <p className={`text-xs font-semibold ${crescita >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                          {crescita >= 0 ? '+' : ''}{crescita.toFixed(1)}%
                        </p>
                      </div>
                      <button
                        onClick={async (e) => {
                          e.stopPropagation();
                          if (!confirm(`Eliminare "${item.nome}"?`)) return;
                          await supabase.from('investimenti_fisici').delete().eq('id', item.id);
                          notify('Oggetto rimosso');
                          onRefresh();
                        }}
                        className="p-1.5 text-zinc-500 hover:text-red-400"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* --- SUBTAB 1: ETF & FINANZA --- */}
      {subTab === 1 && (
        <div className="space-y-4">
          <div
            onClick={() => setShowProjETF(true)}
            className="cursor-pointer bg-zinc-900 hover:bg-zinc-900/80 border border-zinc-800 rounded-3xl p-6 transition"
          >
            <div className="flex justify-between items-center mb-2">
              <span className="text-sm text-zinc-400 font-medium">Valore Portafoglio ETF</span>
              <span className="px-2.5 py-1 rounded-lg bg-purple-500/15 text-purple-300 text-xs font-bold flex items-center gap-1">
                <TrendingUp className="w-3.5 h-3.5" /> Proiezioni
              </span>
            </div>
            <p className="text-3xl font-extrabold">{formatCurrency(valoreAttualeETF)}</p>
            <div className="flex justify-between items-center mt-3 text-xs">
              <span className="text-zinc-400">Investito: {formatCurrency(totaleInvestitoETF)}</span>
              <span className={`font-bold text-sm ${profittoETF >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                {profittoETF >= 0 ? '+' : ''}{formatCurrency(profittoETF)}
              </span>
            </div>
          </div>

          <div className="flex justify-end">
            <button onClick={onRefreshPrices} className="text-xs text-blue-400 hover:underline flex items-center gap-1">
              <RefreshCw className="w-3.5 h-3.5" /> Aggiorna quotazioni Yahoo Finance
            </button>
          </div>

          {invFinanziari.length === 0 ? (
            <p className="text-center py-12 text-zinc-500 text-sm">Nessun ETF registrato.</p>
          ) : (
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl divide-y divide-zinc-800">
              {invFinanziari.map(etf => {
                const movs = etf.movimenti_etf || [];
                const quote = movs.reduce((s, m) => s + Number(m.quantita_comprata || 0), 0);
                const speso = movs.reduce((s, m) => s + Number(m.importo_investito || 0), 0);
                const pmc = quote > 0 ? speso / quote : 0;
                const live = prezziLive[etf.simbolo] ?? (movs.length > 0 ? Number(movs[movs.length - 1].prezzo_eseguito) : 0);
                const attuale = quote * live;
                const prof = attuale - speso;

                return (
                  <div
                    key={etf.id}
                    onClick={() => setSelectedETF(etf)}
                    className="p-4 flex items-center justify-between hover:bg-zinc-800/50 cursor-pointer transition"
                  >
                    <div>
                      <p className="font-bold text-base">{etf.simbolo}</p>
                      <p className="text-xs text-zinc-400">{etf.nome}</p>
                      <p className="text-[11px] text-zinc-500 mt-1">
                        Quote: {quote.toFixed(4)} • PMC: {formatCurrency(pmc)}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <p className="font-bold">{formatCurrency(attuale)}</p>
                        <p className={`text-xs font-semibold ${prof >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                          {prof >= 0 ? '+' : ''}{formatCurrency(prof)}
                        </p>
                        <p className="text-[10px] text-blue-400">Live: {formatCurrency(live)}</p>
                      </div>
                      <ChevronRight className="w-4 h-4 text-zinc-500" />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* --- SUBTAB 2: OBIETTIVI --- */}
      {subTab === 2 && (
        <div className="space-y-4">
          {obiettivi.length === 0 ? (
            <p className="text-center py-12 text-zinc-500 text-sm">Nessun obiettivo impostato.</p>
          ) : (
            obiettivi.map(ob => {
              const perc = ob.importo_target > 0 ? Math.min(100, (ob.importo_attuale / ob.importo_target) * 100) : 0;
              return (
                <div key={ob.id} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Target className="w-5 h-5 text-blue-400" />
                      <span className="font-bold">{ob.nome}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={async () => {
                          await supabase.from('obiettivi').update({ importo_attuale: Number(ob.importo_attuale) + 50 }).eq('id', ob.id);
                          onRefresh();
                        }}
                        className="px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-400 text-xs font-bold hover:bg-emerald-500/30"
                      >
                        + 50€
                      </button>
                      <button
                        onClick={async () => {
                          if (!confirm('Eliminare obiettivo?')) return;
                          await supabase.from('obiettivi').delete().eq('id', ob.id);
                          onRefresh();
                        }}
                        className="p-1 text-zinc-500 hover:text-red-400"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <div className="w-full h-2.5 bg-zinc-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all ${perc >= 100 ? 'bg-emerald-500' : 'bg-blue-500'}`}
                      style={{ width: `${perc}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-xs text-zinc-400">
                    <span>{formatCurrency(ob.importo_attuale)} messi da parte</span>
                    <span className="font-bold text-zinc-200">Su {formatCurrency(ob.importo_target)} ({perc.toFixed(0)}%)</span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* MODALI COLLEZIONISMO */}
      {showAddFisico && (
        <AddFisicoModal
          categorieInv={categorieInv}
          onClose={() => setShowAddFisico(false)}
          onSaved={() => { setShowAddFisico(false); onRefresh(); notify('Asset aggiunto alla collezione!'); }}
        />
      )}
      {editFisico && (
        <EditFisicoModal
          asset={editFisico}
          categorieInv={categorieInv}
          onClose={() => setEditFisico(null)}
          onSaved={() => { setEditFisico(null); onRefresh(); notify('Valore aggiornato nello storico!'); }}
        />
      )}
      {showProjFisici && (
        <ProiezioneFisiciModal
          valoreAttuale={valoreAttualeFisici}
          spesoAttuale={totaleSpesoFisici}
          cagrReale={cagrFisici}
          onClose={() => setShowProjFisici(false)}
        />
      )}

      {/* MODALI ETF & SIMULATORE */}
      {showAddETF && (
        <AddETFModal
          onClose={() => setShowAddETF(false)}
          onSaved={() => { setShowAddETF(false); onRefresh(); notify('ETF aggiunto!'); }}
        />
      )}
      {selectedETF && (
        <DettaglioETFModal
          etf={invFinanziari.find(e => e.id === selectedETF.id) || selectedETF}
          onClose={() => setSelectedETF(null)}
          onRefresh={onRefresh}
          notify={notify}
        />
      )}
      {showProjETF && (
        <ProiezioneETFModal
          capitaleAttuale={valoreAttualeETF}
          pacAttuale={pacMensileAutomatico}
          cagrReale={cagrETF}
          onClose={() => setShowProjETF(false)}
        />
      )}
      {showSimFIRE && (
        <SimulatoreFIREModal
          capitaleAttuale={valoreAttualeETF}
          pacAttuale={pacMensileAutomatico}
          rendimentoIniziale={cagrETF}
          onClose={() => setShowSimFIRE(false)}
        />
      )}

      {/* MODALE NUOVO OBIETTIVO */}
      {showAddObiettivo && (
        <AddObiettivoModal
          onClose={() => setShowAddObiettivo(false)}
          onSaved={() => { setShowAddObiettivo(false); onRefresh(); notify('Obiettivo creato!'); }}
        />
      )}
    </div>
  );
}

// --- Sotto-Modali Investimenti ---
function AddFisicoModal({ categorieInv, onClose, onSaved }) {
  const [nome, setNome] = useState('');
  const [categoria, setCategoria] = useState(categorieInv[0]?.nome || 'Carte Pokémon');
  const [prezzo, setPrezzo] = useState('');
  const [valore, setValore] = useState('');
  const [data, setData] = useState(() => new Date().toISOString().split('T')[0]);

  async function salva(e) {
    e.preventDefault();
    const p = parseFloat(prezzo.replace(',', '.')) || 0;
    const v = parseFloat(valore.replace(',', '.')) || 0;
    const dataISO = new Date(data).toISOString();

    const { data: inserted, error } = await supabase
      .from('investimenti_fisici')
      .insert({ nome, categoria, prezzo_acquisto: p, valore_stimato: v, data_acquisto: dataISO })
      .select()
      .single();

    if (!error && inserted) {
      await supabase.from('storico_valori_fisici').insert({
        investimento_id: inserted.id, data: dataISO, valore: v
      });
      onSaved();
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <form onSubmit={salva} className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6 w-full max-w-md space-y-4">
        <div className="flex justify-between items-center">
          <h3 className="font-bold text-lg">Nuovo Asset Fisico</h3>
          <button type="button" onClick={onClose}><X className="w-5 h-5 text-zinc-400" /></button>
        </div>
        <input required placeholder="Nome (es. Charizard 151 ITA)" value={nome} onChange={e => setNome(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm" />
        <div>
          <label className="text-xs text-zinc-400">Categoria</label>
          <input list="cat-inv-list" required value={categoria} onChange={e => setCategoria(e.target.value)} placeholder="Es. Carte Pokémon, Orologi..." className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm mt-1" />
          <datalist id="cat-inv-list">
            {categorieInv.map(c => <option key={c.id} value={c.nome} />)}
          </datalist>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <input required inputMode="decimal" placeholder="Prezzo Acquisto (€)" value={prezzo} onChange={e => setPrezzo(e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm" />
          <input required inputMode="decimal" placeholder="Valore Attuale (€)" value={valore} onChange={e => setValore(e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm" />
        </div>
        <input type="date" value={data} onChange={e => setData(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm" />
        <button type="submit" className="w-full py-3 bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-xl">Salva in Collezione</button>
      </form>
    </div>
  );
}

function EditFisicoModal({ asset, categorieInv, onClose, onSaved }) {
  const [nome, setNome] = useState(asset.nome);
  const [categoria, setCategoria] = useState(asset.categoria);
  const [valore, setValore] = useState(String(asset.valore_stimato));

  async function salva(e) {
    e.preventDefault();
    const nuovoVal = parseFloat(valore.replace(',', '.')) || asset.valore_stimato;
    await supabase.from('investimenti_fisici').update({ nome, categoria, valore_stimato: nuovoVal }).eq('id', asset.id);
    if (nuovoVal !== Number(asset.valore_stimato)) {
      await supabase.from('storico_valori_fisici').insert({
        investimento_id: asset.id, data: new Date().toISOString(), valore: nuovoVal
      });
    }
    onSaved();
  }

  const storico = (asset.storico_valori_fisici || []).slice().sort((a, b) => new Date(b.data) - new Date(a.data));

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <form onSubmit={salva} className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6 w-full max-w-md space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex justify-between items-center">
          <h3 className="font-bold text-lg">Modifica Asset</h3>
          <button type="button" onClick={onClose}><X className="w-5 h-5 text-zinc-400" /></button>
        </div>
        <input required value={nome} onChange={e => setNome(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm" />
        <input list="cat-edit-list" required value={categoria} onChange={e => setCategoria(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm" />
        <datalist id="cat-edit-list">
          {categorieInv.map(c => <option key={c.id} value={c.nome} />)}
        </datalist>
        <div>
          <label className="text-xs text-zinc-400">Valore Stimato Attuale (€)</label>
          <input required inputMode="decimal" value={valore} onChange={e => setValore(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-lg font-bold mt-1" />
          <p className="text-[11px] text-zinc-500 mt-1">Aggiornando il valore verrà salvato un punto nello storico.</p>
        </div>

        {storico.length > 0 && (
          <div className="border-t border-zinc-800 pt-3">
            <p className="text-xs font-semibold text-zinc-400 mb-2">Storico Valutazioni</p>
            <div className="space-y-1.5 max-h-32 overflow-y-auto text-xs">
              {storico.map(s => (
                <div key={s.id} className="flex justify-between text-zinc-300">
                  <span>{formatDateIT(s.data)}</span>
                  <span className="font-semibold">{formatCurrency(s.valore)}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <button type="submit" className="w-full py-3 bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-xl">Salva Modifiche</button>
      </form>
    </div>
  );
}

function ProiezioneFisiciModal({ valoreAttuale, spesoAttuale, cagrReale, onClose }) {
  const calcola = (anni) => {
    const r = cagrReale / 100.0;
    const tot = valoreAttuale * Math.pow(1 + r, anni);
    return { tot, guadagno: tot - spesoAttuale };
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6 w-full max-w-md space-y-4">
        <div className="flex justify-between items-center">
          <h3 className="font-bold text-xl">Apprezzamento Collezione</h3>
          <button onClick={onClose}><X className="w-5 h-5 text-zinc-400" /></button>
        </div>
        <p className="text-xs text-zinc-400">
          Lasciando maturare i tuoi asset fisici all'attuale tasso storico del <strong className="text-white">{cagrReale.toFixed(1)}%</strong> annuo:
        </p>
        <div className="p-3 rounded-xl bg-blue-500/10 border border-blue-500/20 text-xs text-blue-300">
          💡 In Italia le plusvalenze da hobby collezionistico privato sono generalmente <strong>esentasse</strong>: rendimento netto!
        </div>
        <div className="bg-zinc-950 border border-zinc-800 rounded-2xl divide-y divide-zinc-800">
          {[
            { anni: 10, color: 'text-blue-400' },
            { anni: 20, color: 'text-purple-400' },
            { anni: 30, color: 'text-emerald-400' }
          ].map(({ anni, color }) => {
            const d = calcola(anni);
            return (
              <div key={anni} className="p-4 space-y-1">
                <p className={`font-bold text-sm ${color}`}>Tra {anni} Anni</p>
                <div className="flex justify-between text-xs text-zinc-400">
                  <span>Puro Guadagno Est. (Esentasse)</span>
                  <span className="font-bold text-emerald-400">+{formatCurrency(d.guadagno)}</span>
                </div>
                <div className="flex justify-between text-sm font-bold pt-1">
                  <span>Valore Collezione</span>
                  <span>{formatCurrency(d.tot)}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function AddETFModal({ onClose, onSaved }) {
  const [simbolo, setSimbolo] = useState('');
  const [nome, setNome] = useState('');
  const [importo, setImporto] = useState('');
  const [prezzo, setPrezzo] = useState('');
  const [data, setData] = useState(() => new Date().toISOString().split('T')[0]);

  async function salva(e) {
    e.preventDefault();
    const imp = parseFloat(importo.replace(',', '.')) || 0;
    const prz = parseFloat(prezzo.replace(',', '.')) || 0;
    const { data: etf, error } = await supabase
      .from('investimenti_finanziari')
      .insert({ simbolo: simbolo.trim().toUpperCase(), nome: nome.trim() })
      .select()
      .single();

    if (!error && etf) {
      await supabase.from('movimenti_etf').insert({
        etf_id: etf.id,
        data: new Date(data).toISOString(),
        importo_investito: imp,
        prezzo_eseguito: prz,
        quantita_comprata: prz > 0 ? imp / prz : 0
      });
      onSaved();
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <form onSubmit={salva} className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6 w-full max-w-md space-y-4">
        <div className="flex justify-between items-center">
          <h3 className="font-bold text-lg">Nuovo ETF</h3>
          <button type="button" onClick={onClose}><X className="w-5 h-5 text-zinc-400" /></button>
        </div>
        <input required placeholder="Simbolo Yahoo (es. VWCE.MI)" value={simbolo} onChange={e => setSimbolo(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm uppercase" />
        <input required placeholder="Nome (es. Vanguard All-World)" value={nome} onChange={e => setNome(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm" />
        <div className="grid grid-cols-2 gap-3">
          <input required inputMode="decimal" placeholder="Importo Primo Lotto (€)" value={importo} onChange={e => setImporto(e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm" />
          <input required inputMode="decimal" placeholder="Prezzo Quota (€)" value={prezzo} onChange={e => setPrezzo(e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm" />
        </div>
        <input type="date" value={data} onChange={e => setData(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm" />
        <button type="submit" className="w-full py-3 bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-xl">Salva ETF</button>
      </form>
    </div>
  );
}

function DettaglioETFModal({ etf, onClose, onRefresh, notify }) {
  const [importo, setImporto] = useState('');
  const [prezzo, setPrezzo] = useState('');
  const [data, setData] = useState(() => new Date().toISOString().split('T')[0]);

  const movs = (etf.movimenti_etf || []).slice().sort((a, b) => new Date(b.data) - new Date(a.data));
  const quoteTotali = movs.reduce((s, m) => s + Number(m.quantita_comprata || 0), 0);
  const spesoTotale = movs.reduce((s, m) => s + Number(m.importo_investito || 0), 0);

  async function aggiungiLotto(e) {
    e.preventDefault();
    const imp = parseFloat(importo.replace(',', '.')) || 0;
    const prz = parseFloat(prezzo.replace(',', '.')) || 0;
    if (imp <= 0 || prz <= 0) return;
    await supabase.from('movimenti_etf').insert({
      etf_id: etf.id,
      data: new Date(data).toISOString(),
      importo_investito: imp,
      prezzo_eseguito: prz,
      quantita_comprata: imp / prz
    });
    setImporto('');
    setPrezzo('');
    notify('Lotto PAC registrato!');
    onRefresh();
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6 w-full max-w-lg space-y-5 max-h-[90vh] overflow-y-auto">
        <div className="flex justify-between items-center">
          <div>
            <h3 className="font-bold text-xl">{etf.simbolo}</h3>
            <p className="text-xs text-zinc-400">{etf.nome}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={async () => {
                if (!confirm(`Eliminare l'intero ETF ${etf.simbolo}?`)) return;
                await supabase.from('investimenti_finanziari').delete().eq('id', etf.id);
                onClose();
                onRefresh();
              }}
              className="p-2 rounded-lg bg-red-500/15 text-red-400 text-xs"
            >
              <Trash2 className="w-4 h-4" />
            </button>
            <button onClick={onClose} className="p-2 rounded-lg bg-zinc-800 text-zinc-400"><X className="w-5 h-5" /></button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 bg-zinc-950 border border-zinc-800 rounded-2xl p-4 text-sm">
          <div>
            <p className="text-zinc-400 text-xs">Quote Accumulate</p>
            <p className="font-bold text-lg">{quoteTotali.toFixed(4)}</p>
          </div>
          <div className="text-right">
            <p className="text-zinc-400 text-xs">Capitale Versato</p>
            <p className="font-bold text-lg">{formatCurrency(spesoTotale)}</p>
          </div>
        </div>

        <form onSubmit={aggiungiLotto} className="space-y-3 bg-zinc-950/60 border border-zinc-800 rounded-2xl p-4">
          <p className="text-xs font-bold text-zinc-300">Aggiungi Nuovo Lotto PAC</p>
          <div className="grid grid-cols-3 gap-2">
            <input required inputMode="decimal" placeholder="Importo €" value={importo} onChange={e => setImporto(e.target.value)} className="bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-xs" />
            <input required inputMode="decimal" placeholder="Prezzo €" value={prezzo} onChange={e => setPrezzo(e.target.value)} className="bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-xs" />
            <input type="date" value={data} onChange={e => setData(e.target.value)} className="bg-zinc-900 border border-zinc-800 rounded-xl px-2 py-2 text-xs" />
          </div>
          <button type="submit" className="w-full py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold">+ Registra Lotto</button>
        </form>

        <div className="space-y-2">
          <p className="text-xs font-bold text-zinc-400">Storico Lotti ({movs.length})</p>
          <div className="divide-y divide-zinc-800 bg-zinc-950 border border-zinc-800 rounded-2xl">
            {movs.map(lotto => (
              <div key={lotto.id} className="p-3 flex justify-between items-center text-xs">
                <div>
                  <p className="font-semibold">{formatDateIT(lotto.data)}</p>
                  <p className="text-zinc-400">Prezzo: {formatCurrency(lotto.prezzo_eseguito)}</p>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <p className="font-bold text-emerald-400">+{Number(lotto.quantita_comprata).toFixed(4)}</p>
                    <p className="text-zinc-400">{formatCurrency(lotto.importo_investito)}</p>
                  </div>
                  <button
                    onClick={async () => {
                      await supabase.from('movimenti_etf').delete().eq('id', lotto.id);
                      onRefresh();
                    }}
                    className="text-zinc-500 hover:text-red-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function ProiezioneETFModal({ capitaleAttuale, pacAttuale, cagrReale, onClose }) {
  const calcola = (anni) => {
    const r = cagrReale / 100.0;
    const n = 12.0;
    const fvCap = capitaleAttuale * Math.pow(1 + r / n, n * anni);
    const fvPac = r === 0 ? pacAttuale * n * anni : pacAttuale * (Math.pow(1 + r / n, n * anni) - 1) / (r / n);
    const lordo = fvCap + fvPac;
    const versato = capitaleAttuale + pacAttuale * n * anni;
    const tasse = Math.max(0, lordo - versato) * 0.26;
    const netto = lordo - tasse;
    return { versato, guadagno: netto - versato, netto };
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6 w-full max-w-md space-y-4">
        <div className="flex justify-between items-center">
          <h3 className="font-bold text-xl">Il Tuo Futuro (ETF)</h3>
          <button onClick={onClose}><X className="w-5 h-5 text-zinc-400" /></button>
        </div>
        <p className="text-xs text-zinc-400">
          Versando <strong className="text-white">{pacAttuale.toFixed(0)} € / mese</strong> con il tuo storico del <strong className="text-white">{cagrReale.toFixed(1)}%</strong> annuo (al netto del 26% di tasse):
        </p>
        <div className="bg-zinc-950 border border-zinc-800 rounded-2xl divide-y divide-zinc-800">
          {[
            { anni: 10, color: 'text-blue-400' },
            { anni: 20, color: 'text-purple-400' },
            { anni: 30, color: 'text-emerald-400' }
          ].map(({ anni, color }) => {
            const d = calcola(anni);
            return (
              <div key={anni} className="p-4 space-y-1 text-xs">
                <p className={`font-bold text-sm ${color}`}>Tra {anni} Anni</p>
                <div className="flex justify-between text-zinc-400">
                  <span>Capitale Versato</span>
                  <span>{formatCurrency(d.versato)}</span>
                </div>
                <div className="flex justify-between text-zinc-400">
                  <span>Guadagno Netto (dopo tasse 26%)</span>
                  <span className="font-bold text-emerald-400">+{formatCurrency(d.guadagno)}</span>
                </div>
                <div className="flex justify-between text-sm font-bold pt-1 text-white">
                  <span>Totale in Tasca</span>
                  <span>{formatCurrency(d.netto)}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function SimulatoreFIREModal({ capitaleAttuale, pacAttuale, rendimentoIniziale, onClose }) {
  const [pac, setPac] = useState(String(Math.round(pacAttuale)));
  const [anni, setAnni] = useState(20);
  const [rendimento, setRendimento] = useState(Number(rendimentoIniziale.toFixed(1)));

  const r = rendimento / 100.0;
  const n = 12.0;
  const pmt = parseFloat(pac.replace(',', '.')) || 0;
  const fvCap = capitaleAttuale * Math.pow(1 + r / n, n * anni);
  const fvPac = r === 0 ? pmt * n * anni : pmt * (Math.pow(1 + r / n, n * anni) - 1) / (r / n);
  const lordo = fvCap + fvPac;
  const versato = capitaleAttuale + pmt * n * anni;
  const tasse = Math.max(0, lordo - versato) * 0.26;
  const netto = lordo - tasse;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6 w-full max-w-md space-y-5">
        <div className="flex justify-between items-center">
          <h3 className="font-bold text-xl">Simulatore Libero 🔮</h3>
          <button onClick={onClose}><X className="w-5 h-5 text-zinc-400" /></button>
        </div>

        <div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-5 text-center space-y-3">
          <p className="text-xs text-zinc-400">Capitale Netto Stimato</p>
          <p className="text-4xl font-extrabold text-emerald-400">{formatCurrency(netto)}</p>
          <div className="border-t border-zinc-800 pt-3 flex justify-between text-xs">
            <div className="text-left">
              <p className="text-zinc-500">Soldi Versati</p>
              <p className="font-bold">{formatCurrency(versato)}</p>
            </div>
            <div className="text-right">
              <p className="text-zinc-500">Tasse (26%)</p>
              <p className="font-bold text-red-400">-{formatCurrency(tasse)}</p>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-sm">PAC Mensile (€)</span>
            <input
              type="text"
              inputMode="decimal"
              value={pac}
              onChange={e => setPac(e.target.value)}
              className="w-28 bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-right font-bold"
            />
          </div>

          <div>
            <div className="flex justify-between text-sm mb-1">
              <span>Orizzonte Temporale</span>
              <span className="font-bold text-purple-400">{anni} Anni</span>
            </div>
            <input type="range" min={5} max={40} step={1} value={anni} onChange={e => setAnni(Number(e.target.value))} className="w-full accent-purple-500" />
          </div>

          <div>
            <div className="flex justify-between text-sm mb-1">
              <span>Rendimento Annuo Atteso</span>
              <span className="font-bold text-blue-400">{rendimento.toFixed(1)} %</span>
            </div>
            <input type="range" min={1} max={15} step={0.1} value={rendimento} onChange={e => setRendimento(Number(e.target.value))} className="w-full accent-blue-500" />
          </div>
        </div>
      </div>
    </div>
  );
}

function AddObiettivoModal({ onClose, onSaved }) {
  const [nome, setNome] = useState('');
  const [target, setTarget] = useState('');

  async function salva(e) {
    e.preventDefault();
    const t = parseFloat(target.replace(',', '.')) || 0;
    if (!nome.trim() || t <= 0) return;
    await supabase.from('obiettivi').insert({ nome: nome.trim(), importo_target: t, importo_attuale: 0 });
    onSaved();
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <form onSubmit={salva} className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6 w-full max-w-sm space-y-4">
        <div className="flex justify-between items-center">
          <h3 className="font-bold text-lg">Nuovo Obiettivo</h3>
          <button type="button" onClick={onClose}><X className="w-5 h-5 text-zinc-400" /></button>
        </div>
        <input required placeholder="Nome (es. Fondo Emergenza, Viaggio)" value={nome} onChange={e => setNome(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm" />
        <input required inputMode="decimal" placeholder="Importo Target (€)" value={target} onChange={e => setTarget(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm" />
        <button type="submit" className="w-full py-3 bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-xl">Crea Obiettivo</button>
      </form>
    </div>
  );
}

// ==========================================
// 5. IMPOSTAZIONI, AUTOMAZIONI & BACKUP JSON (Compatibile 100% con iOS!)
// ==========================================
function ImpostazioniTab({
  conti, categorie, categorieInv, transazioni, invFisici, invFinanziari, obiettivi, speseRicorrenti,
  onRefresh, notify, userEmail
}) {
  const [sezione, setSezione] = useState('menu'); // menu, categorie, catInv, automazioni
  const [importing, setImporting] = useState(false);

  // Esporta Backup JSON universale
  function esportaBackupJSON() {
    const mappaContiId = Object.fromEntries(conti.map(c => [c.id, c.nome]));
    const mappaCatId = Object.fromEntries(categorie.map(c => [c.id, c.nome]));

    const backup = {
      categorie: categorie.map(c => ({ nome: c.nome, isEntrata: c.is_entrata, icona: c.icona, coloreHex: c.colore_hex })),
      conti: conti.map(c => ({ nome: c.nome, saldoIniziale: c.saldo_iniziale })),
      transazioni: transazioni.map(t => ({
        importo: t.importo,
        data: t.data,
        nota: t.nota || '',
        tags: t.tags || [],
        contoNome: mappaContiId[t.conto_id] || null,
        categoriaNome: mappaCatId[t.categoria_id] || null
      })),
      investimentiFisici: invFisici.map(f => ({
        nome: f.nome,
        categoria: f.categoria,
        prezzoAcquisto: f.prezzo_acquisto,
        dataAcquisto: f.data_acquisto,
        valoreStimato: f.valore_stimato,
        isVenduto: f.is_venduto
      })),
      investimentiFinanziari: invFinanziari.map(e => ({
        simbolo: e.simbolo,
        nome: e.nome,
        movimenti: (e.movimenti_etf || []).map(m => ({
          data: m.data,
          importoInvestito: m.importo_investito,
          prezzoEseguito: m.prezzo_eseguito,
          quantitaComprata: m.quantita_comprata
        }))
      })),
      obiettivi: obiettivi.map(o => ({
        nome: o.nome,
        importoTarget: o.importo_target,
        importoAttuale: o.importo_attuale
      }))
    };

    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `FinanceBackup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    notify('Backup JSON esportato!');
  }

  // Importa direttamente il file FinanceBackup.json generato dall'app iOS Swift!
  async function importaBackupJSON(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!confirm('Importare il file JSON? I dati attuali verranno sostituiti con quelli del backup.')) return;

    setImporting(true);
    try {
      const text = await file.text();
      const backup = JSON.parse(text);

      // Pulizia dati esistenti dell'utente
      await supabase.from('transazioni').delete().neq('id', '00000000-0000-0000-0000-000000000000');
      await supabase.from('spese_ricorrenti').delete().neq('id', '00000000-0000-0000-0000-000000000000');
      await supabase.from('investimenti_fisici').delete().neq('id', '00000000-0000-0000-0000-000000000000');
      await supabase.from('investimenti_finanziari').delete().neq('id', '00000000-0000-0000-0000-000000000000');
      await supabase.from('obiettivi').delete().neq('id', '00000000-0000-0000-0000-000000000000');
      await supabase.from('conti').delete().neq('id', '00000000-0000-0000-0000-000000000000');
      await supabase.from('categorie').delete().neq('id', '00000000-0000-0000-0000-000000000000');

      // 1. Conti
      const mappaConti = {};
      for (const c of backup.conti || []) {
        const { data } = await supabase.from('conti').insert({ nome: c.nome, saldo_iniziale: c.saldoIniziale }).select().single();
        if (data) mappaConti[c.nome] = data.id;
      }

      // 2. Categorie
      const mappaCat = {};
      for (const cat of backup.categorie || []) {
        const { data } = await supabase.from('categorie').insert({
          nome: cat.nome, is_entrata: cat.isEntrata, icona: cat.icona || 'tag', colore_hex: cat.coloreHex || '#3B82F6'
        }).select().single();
        if (data) mappaCat[cat.nome] = data.id;
      }

      // 3. Transazioni (a blocchi per velocità)
      const txPayload = (backup.transazioni || []).map(t => ({
        importo: t.importo,
        data: parseAppleOrISODate(t.data),
        nota: t.nota || '',
        tags: t.tags || [],
        conto_id: t.contoNome ? mappaConti[t.contoNome] || null : null,
        categoria_id: t.categoriaNome ? mappaCat[t.categoriaNome] || null : null
      }));
      if (txPayload.length > 0) {
        await supabase.from('transazioni').insert(txPayload);
      }

      // 4. Investimenti Fisici + Categorie Collezione automatiche
      const catFisicheSet = new Set();
      for (const f of backup.investimentiFisici || []) {
        if (f.categoria) catFisicheSet.add(f.categoria);
        const dataAcq = parseAppleOrISODate(f.dataAcquisto);
        const { data: fIns } = await supabase.from('investimenti_fisici').insert({
          nome: f.nome,
          categoria: f.categoria || 'Collezionismo',
          prezzo_acquisto: f.prezzoAcquisto,
          data_acquisto: dataAcq,
          valore_stimato: f.valoreStimato,
          is_venduto: f.isVenduto || false
        }).select().single();

        if (fIns) {
          await supabase.from('storico_valori_fisici').insert({
            investimento_id: fIns.id, data: dataAcq, valore: f.valoreStimato
          });
        }
      }
      for (const nomeCatInv of catFisicheSet) {
        await supabase.from('categorie_investimento').insert({ nome: nomeCatInv });
      }

      // 5. ETF + Lotti
      for (const etf of backup.investimentiFinanziari || []) {
        const { data: eIns } = await supabase.from('investimenti_finanziari').insert({
          simbolo: etf.simbolo, nome: etf.nome
        }).select().single();
        if (eIns && etf.movimenti?.length) {
          const movPayload = etf.movimenti.map(m => ({
            etf_id: eIns.id,
            data: parseAppleOrISODate(m.data),
            importo_investito: m.importoInvestito,
            prezzo_eseguito: m.prezzoEseguito,
            quantita_comprata: m.quantitaComprata
          }));
          await supabase.from('movimenti_etf').insert(movPayload);
        }
      }

      // 6. Obiettivi
      for (const ob of backup.obiettivi || []) {
        await supabase.from('obiettivi').insert({
          nome: ob.nome, importo_target: ob.importoTarget, importo_attuale: ob.importoAttuale
        });
      }

      notify('Backup ripristinato con successo sul Cloud!');
      onRefresh();
    } catch (err) {
      console.error(err);
      notify('File JSON non valido o errore durante importazione', 'error');
    } finally {
      setImporting(false);
      e.target.value = '';
    }
  }

  if (sezione === 'categorie') {
    return <GestioneCategorieView categorie={categorie} onBack={() => setSezione('menu')} onRefresh={onRefresh} notify={notify} />;
  }
  if (sezione === 'catInv') {
    return <GestioneCatInvView categorieInv={categorieInv} onBack={() => setSezione('menu')} onRefresh={onRefresh} notify={notify} />;
  }
  if (sezione === 'automazioni') {
    return (
      <GestioneAutomazioniView
        spese={speseRicorrenti}
        conti={conti}
        categorie={categorie}
        etfList={invFinanziari}
        obiettivi={obiettivi}
        onBack={() => setSezione('menu')}
        onRefresh={onRefresh}
        notify={notify}
      />
    );
  }

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold">Impostazioni & Backup</h2>

      {/* GESTIONE APP */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl divide-y divide-zinc-800">
        <button onClick={() => setSezione('categorie')} className="w-full p-4 flex items-center justify-between hover:bg-zinc-800/50 transition">
          <span className="font-medium">🏷️ Categorie Entrate / Uscite ({categorie.length})</span>
          <ChevronRight className="w-4 h-4 text-zinc-500" />
        </button>
        <button onClick={() => setSezione('catInv')} className="w-full p-4 flex items-center justify-between hover:bg-zinc-800/50 transition">
          <span className="font-medium">⭐ Categorie Collezionismo ({categorieInv.length})</span>
          <ChevronRight className="w-4 h-4 text-zinc-500" />
        </button>
        <button onClick={() => setSezione('automazioni')} className="w-full p-4 flex items-center justify-between hover:bg-zinc-800/50 transition">
          <span className="font-medium">🔄 Spese Fisse, Abbonamenti & PAC ({speseRicorrenti.length})</span>
          <ChevronRight className="w-4 h-4 text-zinc-500" />
        </button>
      </div>

      {/* BACKUP & MIGRAZIONE DA IOS */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-4">
        <div>
          <h3 className="font-bold">Backup & Migrazione dall'App iOS</h3>
          <p className="text-xs text-zinc-400 mt-1">
            Puoi caricare direttamente il file <code>FinanceBackup.json</code> esportato dalla tua vecchia app SwiftUI per ritrovare subito tutti i conti, storico transazioni, collezione ed ETF!
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            onClick={esportaBackupJSON}
            className="py-3 px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-sm font-semibold flex items-center justify-center gap-2 transition"
          >
            <Download className="w-4 h-4 text-blue-400" /> Esporta Backup JSON
          </button>

          <label className="py-3 px-4 rounded-xl bg-blue-600/20 border border-blue-500/30 hover:bg-blue-600/30 text-blue-300 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition">
            <Upload className="w-4 h-4" />
            {importing ? 'Importazione in corso...' : 'Importa FinanceBackup.json'}
            <input type="file" accept=".json,application/json" onChange={importaBackupJSON} disabled={importing} className="hidden" />
          </label>
        </div>
      </div>

      {/* ACCOUNT */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 flex items-center justify-between">
        <div>
          <p className="text-xs text-zinc-400">Connesso su Supabase Cloud</p>
          <p className="font-semibold text-sm">{userEmail}</p>
        </div>
        <button
          onClick={() => supabase.auth.signOut()}
          className="px-4 py-2 rounded-xl bg-red-500/15 text-red-400 text-xs font-bold hover:bg-red-500/25"
        >
          Disconnetti
        </button>
      </div>
    </div>
  );
}

// --- Sotto-viste Impostazioni ---
function GestioneCategorieView({ categorie, onBack, onRefresh, notify }) {
  const [nome, setNome] = useState('');
  const [isEntrata, setIsEntrata] = useState(false);

  async function aggiungi(e) {
    e.preventDefault();
    if (!nome.trim()) return;
    await supabase.from('categorie').insert({
      nome: nome.trim(),
      is_entrata: isEntrata,
      icona: isEntrata ? 'arrow.down.circle.fill' : 'cart.fill',
      colore_hex: isEntrata ? '#34C759' : '#FF3B30'
    });
    setNome('');
    notify('Categoria creata');
    onRefresh();
  }

  return (
    <div className="space-y-5">
      <button onClick={onBack} className="text-sm text-blue-400 font-semibold">← Torna a Impostazioni</button>
      <h3 className="text-xl font-bold">Categorie Spese & Entrate</h3>

      <form onSubmit={aggiungi} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 flex flex-col sm:flex-row gap-3">
        <input required placeholder="Nome (es. Spesa, Stipendio, Ristoranti)" value={nome} onChange={e => setNome(e.target.value)} className="flex-1 bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm" />
        <select value={isEntrata ? '1' : '0'} onChange={e => setIsEntrata(e.target.value === '1')} className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm">
          <option value="0">🔴 Uscita</option>
          <option value="1">🟢 Entrata</option>
        </select>
        <button type="submit" className="bg-blue-600 text-white font-semibold px-5 py-2.5 rounded-xl text-sm">Salva</button>
      </form>

      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl divide-y divide-zinc-800">
        {categorie.map(cat => (
          <div key={cat.id} className="p-4 flex items-center justify-between">
            <span className="font-semibold">{cat.nome}</span>
            <div className="flex items-center gap-3">
              <span className={`text-xs px-2.5 py-1 rounded-lg font-bold ${cat.is_entrata ? 'bg-emerald-500/15 text-emerald-400' : 'bg-red-500/15 text-red-400'}`}>
                {cat.is_entrata ? 'Entrata' : 'Uscita'}
              </span>
              <button onClick={async () => { await supabase.from('categorie').delete().eq('id', cat.id); onRefresh(); }} className="text-zinc-500 hover:text-red-400">
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function GestioneCatInvView({ categorieInv, onBack, onRefresh, notify }) {
  const [nome, setNome] = useState('');

  async function aggiungi(e) {
    e.preventDefault();
    if (!nome.trim()) return;
    await supabase.from('categorie_investimento').insert({ nome: nome.trim() });
    setNome('');
    notify('Categoria asset salvata');
    onRefresh();
  }

  return (
    <div className="space-y-5">
      <button onClick={onBack} className="text-sm text-blue-400 font-semibold">← Torna a Impostazioni</button>
      <h3 className="text-xl font-bold">Categorie Collezionismo</h3>

      <form onSubmit={aggiungi} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 flex gap-3">
        <input required placeholder="Es. Carte Pokémon, Orologi, Lego..." value={nome} onChange={e => setNome(e.target.value)} className="flex-1 bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm" />
        <button type="submit" className="bg-blue-600 text-white font-semibold px-5 py-2.5 rounded-xl text-sm">Salva</button>
      </form>

      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl divide-y divide-zinc-800">
        {categorieInv.map(cat => (
          <div key={cat.id} className="p-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              {getCollectibleIcon(cat.nome)}
              <span className="font-semibold">{cat.nome}</span>
            </div>
            <button onClick={async () => { await supabase.from('categorie_investimento').delete().eq('id', cat.id); onRefresh(); }} className="text-zinc-500 hover:text-red-400">
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

// Replica completa di SpeseRicorrentiView.swift (con Grafico per Conto + Automazioni PAC/Obiettivi/Giroconti)
function GestioneAutomazioniView({ spese, conti, categorie, etfList, obiettivi, onBack, onRefresh, notify }) {
  const [tipo, setTipo] = useState(0); // 0=Bolletta, 1=Giroconto, 2=PAC ETF, 3=Obiettivo
  const [nome, setNome] = useState('');
  const [importo, setImporto] = useState('');
  const [frequenza, setFrequenza] = useState('Mensile');
  const [scadenza, setScadenza] = useState(() => new Date().toISOString().split('T')[0]);
  const [contoId, setContoId] = useState(conti[0]?.id || '');
  const [contoDestId, setContoDestId] = useState(conti[1]?.id || '');
  const [categoriaId, setCategoriaId] = useState(categorie[0]?.id || '');
  const [etfId, setEtfId] = useState(etfList[0]?.id || '');
  const [obiettivoId, setObiettivoId] = useState(obiettivi[0]?.id || '');

  const mappaConti = Object.fromEntries(conti.map(c => [c.id, c.nome]));

  const impMensile = (s) => {
    const v = Number(s.importo || 0);
    if (s.frequenza === 'Trimestrale') return v / 3;
    if (s.frequenza === 'Semestrale') return v / 6;
    if (s.frequenza === 'Annuale') return v / 12;
    return v;
  };

  const impegniReali = spese.filter(s => !s.conto_destinazione_id);
  const totaleMensile = impegniReali.reduce((acc, s) => acc + impMensile(s), 0);

  const chartData = useMemo(() => {
    const perConto = {};
    for (const s of impegniReali) {
      const cNome = mappaConti[s.conto_id] || 'Altro';
      perConto[cNome] = (perConto[cNome] || 0) + impMensile(s);
    }
    return Object.entries(perConto).map(([conto, totale]) => ({ conto, totale: Number(totale.toFixed(2)) }));
  }, [impegniReali, mappaConti]);

  async function salvaAutomazione(e) {
    e.preventDefault();
    const val = parseFloat(importo.replace(',', '.')) || 0;
    if (!nome.trim() || val <= 0 || !contoId) return;

    await supabase.from('spese_ricorrenti').insert({
      nome: nome.trim(),
      importo: val,
      frequenza,
      data_prossima_scadenza: new Date(scadenza).toISOString(),
      conto_id: contoId,
      categoria_id: tipo === 0 ? categoriaId || null : null,
      conto_destinazione_id: tipo === 1 ? contoDestId || null : null,
      etf_collegato_id: tipo === 2 ? etfId || null : null,
      obiettivo_collegato_id: tipo === 3 ? obiettivoId || null : null
    });

    setNome('');
    setImporto('');
    notify('Automazione salvata!');
    onRefresh();
  }

  return (
    <div className="space-y-6">
      <button onClick={onBack} className="text-sm text-blue-400 font-semibold">← Torna a Impostazioni</button>
      <h3 className="text-2xl font-bold">Le tue Automazioni</h3>

      {impegniReali.length > 0 && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6 space-y-4">
          <p className="text-xs text-zinc-400">Impegni Totali (Uscite + PAC + Risparmi)</p>
          <p className="text-3xl font-extrabold">{formatCurrency(totaleMensile)} / mese</p>
          <div className="h-36">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} layout="vertical">
                <XAxis type="number" hide />
                <YAxis type="category" dataKey="conto" width={100} stroke="#a1a1aa" fontSize={12} />
                <RechartsTooltip formatter={(v) => formatCurrency(v)} contentStyle={{ backgroundColor: '#18181b', borderColor: '#27272a', borderRadius: '10px' }} />
                <Bar dataKey="totale" fill="#3B82F6" radius={[0, 8, 8, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* FORM NUOVA AUTOMAZIONE */}
      <form onSubmit={salvaAutomazione} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-4">
        <p className="font-bold text-sm">Aggiungi Nuova Automazione</p>
        <div className="grid grid-cols-4 gap-1 bg-zinc-950 p-1 rounded-xl text-xs font-semibold">
          {['Bolletta', 'Giroconto', 'PAC ETF', 'Obiettivo'].map((l, idx) => (
            <button type="button" key={l} onClick={() => setTipo(idx)} className={`py-2 rounded-lg ${tipo === idx ? 'bg-zinc-800 text-white' : 'text-zinc-400'}`}>{l}</button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input required placeholder="Nome (es. Netflix, PAC VWCE)" value={nome} onChange={e => setNome(e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm" />
          <input required inputMode="decimal" placeholder="Importo (€)" value={importo} onChange={e => setImporto(e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm" />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <select value={frequenza} onChange={e => setFrequenza(e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm">
            {['Mensile', 'Trimestrale', 'Semestrale', 'Annuale'].map(f => <option key={f} value={f}>{f}</option>)}
          </select>
          <input type="date" value={scadenza} onChange={e => setScadenza(e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm" />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs text-zinc-400">Da Conto</label>
            <select value={contoId} onChange={e => setContoId(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm mt-1">
              {conti.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </div>

          {tipo === 0 && (
            <div>
              <label className="text-xs text-zinc-400">Categoria</label>
              <select value={categoriaId} onChange={e => setCategoriaId(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm mt-1">
                {categorie.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
            </div>
          )}
          {tipo === 1 && (
            <div>
              <label className="text-xs text-zinc-400">Verso Conto</label>
              <select value={contoDestId} onChange={e => setContoDestId(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm mt-1">
                {conti.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
            </div>
          )}
          {tipo === 2 && (
            <div>
              <label className="text-xs text-zinc-400">Compra ETF</label>
              <select value={etfId} onChange={e => setEtfId(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm mt-1">
                {etfList.map(e => <option key={e.id} value={e.id}>{e.simbolo}</option>)}
              </select>
            </div>
          )}
          {tipo === 3 && (
            <div>
              <label className="text-xs text-zinc-400">Versa in Obiettivo</label>
              <select value={obiettivoId} onChange={e => setObiettivoId(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm mt-1">
                {obiettivi.map(o => <option key={o.id} value={o.id}>{o.nome}</option>)}
              </select>
            </div>
          )}
        </div>

        <button type="submit" className="w-full py-3 bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-xl text-sm">
          + Salva Automazione
        </button>
      </form>

      {/* LISTA AUTOMAZIONI ATTIVE */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl divide-y divide-zinc-800">
        {spese.map(s => (
          <div key={s.id} className="p-4 flex items-center justify-between">
            <div>
              <p className="font-semibold text-sm">{s.nome}</p>
              <p className="text-xs text-blue-400">
                {s.conto_destinazione_id ? '🔄 Giroconto Automatico' : s.etf_collegato_id ? '📈 Investimento PAC' : s.obiettivo_collegato_id ? '🎯 Risparmio Obiettivo' : '💳 Spesa Fissa'}
                {' • '}Prossima: {formatDateIT(s.data_prossima_scadenza)}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <div className="text-right">
                <p className="font-bold text-sm">{formatCurrency(s.importo)}</p>
                <p className="text-[11px] text-zinc-400">{s.frequenza}</p>
              </div>
              <button onClick={async () => { await supabase.from('spese_ricorrenti').delete().eq('id', s.id); onRefresh(); }} className="text-zinc-500 hover:text-red-400">
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
