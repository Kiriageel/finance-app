// Anteprima delle schede con dati finti, senza login: http://localhost:5173/anteprima.html?tab=home
// Solo per lo sviluppo (controllo visivo dopo modifiche grafiche); fotografie automatiche con
// `npm run anteprima:foto`. Parametri: tab=home|conti|analisi|portafoglio|altro, nascosto=1 (importi
// mascherati), foto=1 (senza barra di navigazione), w=390 (larghezza massima del contenuto).
import './ambiente.js'; // per primo: localStorage in memoria e Supabase finto
import React, { Suspense, lazy, useState } from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource-variable/plus-jakarta-sans/wght.css';
import '../index.css';
import { creaDatiAnteprima, preferenzeAnteprima } from './dati.js';
import { riepilogoETF } from '../utils/etf';
import ErrorBoundary from '../components/ErrorBoundary';
import DashboardTab from '../components/DashboardTab';

const ContiTab = lazy(() => import('../components/ContiTab'));
const StatisticheTab = lazy(() => import('../components/StatisticheTab'));
const ReportMensileModal = lazy(() => import('../components/ReportMensileModal'));
const SettimanaModal = lazy(() => import('../components/SettimanaModal'));
const InvestimentiTab = lazy(() => import('../components/InvestimentiTab'));
const ImpostazioniTab = lazy(() => import('../components/ImpostazioniTab'));

const parametri = new URLSearchParams(location.search);
const dati = creaDatiAnteprima();
const saldoConti = dati.conti.reduce((s, c) => s + Number(c.saldo_iniziale || 0), 0);
const valoreETF = dati.invFinanziari.reduce((s, e) => s + riepilogoETF(e, dati.prezziLive).valore, 0);
const valoreFisici = dati.invFisici.filter(i => !i.is_venduto).reduce((s, i) => s + Number(i.valore_stimato || 0), 0);
const patrimonioNetto = saldoConti + valoreETF + valoreFisici;
for (const [k, v] of Object.entries(preferenzeAnteprima(dati, patrimonioNetto))) localStorage.setItem(k, v);

const SCHEDE = [
  ['home', 'Home'], ['conti', 'Conti'], ['analisi', 'Analisi'], ['portafoglio', 'Portafoglio'], ['altro', 'Impostazioni']
];
const nessuna = () => {};
const notify = (msg, tipo) => console.log(`[anteprima] ${tipo || 'info'}: ${msg}`);

function Anteprima() {
  const [tab, setTab] = useState(SCHEDE.some(([k]) => k === parametri.get('tab')) ? parametri.get('tab') : 'home');
  const [nascondiDati, setNascondiDati] = useState(parametri.get('nascosto') === '1');
  const [meseReport, setMeseReport] = useState(null);
  const [settimana, setSettimana] = useState(false);
  const foto = parametri.get('foto') === '1';
  const larghezza = Number(parametri.get('w')) || null;
  const vista = parametri.get('vista') || undefined; // sotto-vista: analisi → budget, conti → mutuo, portafoglio → 1 (ETF)…
  const comuni = { conti: dati.conti, categorie: dati.categorie, transazioni: dati.transazioni, obiettivi: dati.obiettivi, speseRicorrenti: dati.speseRicorrenti, nascondiDati, notify, onRefresh: nessuna, onPatch: nessuna };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100" style={larghezza ? { maxWidth: larghezza, margin: '0 auto' } : undefined}>
      {!foto && (
        <nav className="sticky top-0 z-40 flex gap-1 overflow-x-auto bg-zinc-900 border-b border-white/[0.08] px-3 py-2 text-sm">
          {SCHEDE.map(([k, nome]) => (
            <button key={k} onClick={() => { setTab(k); history.replaceState(null, '', `?tab=${k}`); }}
              className={`h-8 px-3 rounded-lg ${tab === k ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400'}`}>{nome}</button>
          ))}
          <span className="ml-auto self-center text-xs text-zinc-500 whitespace-nowrap">Anteprima · dati finti</span>
        </nav>
      )}
      <div className={`${tab === 'home' ? 'max-w-6xl' : 'max-w-4xl'} mx-auto p-4 md:p-8`}>
        <ErrorBoundary onReset={nessuna}>
          <Suspense fallback={<div className="h-64 rounded-2xl bg-zinc-900 animate-pulse" />}>
            {tab === 'home' && (
              <DashboardTab {...comuni} bollette={dati.bollette} bustePaga={dati.bustePaga} onRicaricaBustePaga={nessuna}
                transazioniAnalisi={dati.transazioni} ricorrentiAnalisi={dati.speseRicorrenti}
                saldoConti={saldoConti} valoreFisici={valoreFisici} valoreETF={valoreETF} patrimonioNetto={patrimonioNetto}
                setNascondiDati={setNascondiDati} isOnline loading={false} primoCaricamento={false} datiDaCache={false}
                onOpenSettings={() => setTab('altro')} onNuovaOperazione={nessuna} onApriStatistiche={() => setTab('analisi')}
                onApriReport={setMeseReport} onBackup={nessuna} />
            )}
            {tab === 'conti' && (
              <ContiTab {...comuni} vistaIniziale={vista} cointestati={{}} onCambiaCointestati={nessuna} onAnticipa={nessuna}
                bollette={dati.bollette} statoBollette="attiva" onRicaricaBollette={nessuna} isOnline />
            )}
            {tab === 'analisi' && (
              <StatisticheTab vistaIniziale={vista} transazioni={dati.transazioni} conti={dati.conti} categorie={dati.categorie} speseRicorrenti={dati.speseRicorrenti}
                obiettivi={dati.obiettivi} patrimonioNetto={patrimonioNetto} valoreFisici={valoreFisici} valoreETF={valoreETF}
                bollette={dati.bollette} nascondiDati={nascondiDati} notify={notify} onApriReport={setMeseReport} onApriSettimana={() => setSettimana(true)} />
            )}
            {tab === 'portafoglio' && (
              <InvestimentiTab {...comuni} vistaIniziale={vista === undefined ? undefined : Number(vista)} invFisici={dati.invFisici} invFinanziari={dati.invFinanziari} categorieInv={dati.categorieInv}
                prezziLive={dati.prezziLive} valuteLive={dati.valuteLive} onRefreshPrices={nessuna} />
            )}
            {tab === 'altro' && (
              <ImpostazioniTab {...comuni} vistaIniziale={vista} categorieInv={dati.categorieInv} invFisici={dati.invFisici} invFinanziari={dati.invFinanziari}
                userEmail="anteprima@esempio.it" onLockNow={nessuna} />
            )}
            {settimana && (
              <SettimanaModal transazioni={dati.transazioni} categorie={dati.categorie} speseRicorrenti={dati.speseRicorrenti}
                bollette={dati.bollette} nascondiDati={nascondiDati} notify={notify} onClose={() => setSettimana(false)} />
            )}
            {meseReport && (
              <ReportMensileModal meseIniziale={meseReport} transazioni={dati.transazioni} categorie={dati.categorie}
                bollette={dati.bollette} nascondiDati={nascondiDati} notify={notify} onClose={() => setMeseReport(null)} />
            )}
          </Suspense>
        </ErrorBoundary>
      </div>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(<Anteprima />);
