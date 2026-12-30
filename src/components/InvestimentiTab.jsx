import React, { useState, useMemo, lazy, Suspense } from 'react';
import {
  Sparkles, Plus, TrendingUp, Trash2, RefreshCw, ChevronRight, Target, Pencil, CheckCircle,
  AlertCircle, Scale, Percent
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import { formatCurrency, formatEuroIntero, getCollectibleIcon } from '../utils/format';
import { assertOk } from '../utils/db';
import { registraMovimenti } from '../utils/operazioni';
import { importoMensile } from '../utils/date';
import { resaAnnua, riepilogoETF } from '../utils/etf';
import { salvaImpostazione } from '../utils/impostazioni';
import { valutaRebalancingAI, getUltimaValutazioneRebalancing, improntaRebalancing } from '../utils/aiAdvisor';
import RivalutaSerieModal from './RivalutaSerieModal';
import { ordinePerRivalutazione, ultimaValutazione } from '../utils/collezione';
import Importo from './Importo';
import { COLORI_OBIETTIVI } from '../utils/aspetto';
import { leggiDateObiettivi, pianoObiettivo, testiObiettivo } from '../utils/obiettivi';
import FondoPensioneSezione from './FondoPensioneSezione';
import { AddFisicoModal, EditFisicoModal, ProiezioneFisiciModal } from './investimenti/ModaliCollezione';
import { AddETFModal, DettaglioETFModal, ProiezioneETFModal, SimulatoreFIREModal } from './investimenti/ModaliETF';
import { AddObiettivoModal, EditObiettivoModal } from './investimenti/ModaliObiettivi';

const GraficoCollezione = lazy(() => import('./GraficoCollezione'));

const GIORNI_PROMEMORIA_VALUTAZIONE = 180;
// Colori dei badge dei ticker ETF (a rotazione, come nei mockup)
const COLORI_TICKER = ['#4FC7AC', '#6AA2FF', '#F5D565', '#F59BB1', '#ABA9FF', '#FFB06B'];

export default function InvestimentiTab({
  conti = [], invFisici = [], invFinanziari = [], obiettivi = [], categorieInv = [], speseRicorrenti = [], transazioni = [],
  prezziLive = {}, valuteLive = {}, nascondiDati, onRefresh, onPatch, onRefreshPrices, notify, vistaIniziale = 0
}) {
  const [subTab, setSubTab] = useState(vistaIniziale); // 0 = Collezionismo, 1 = ETF, 2 = Obiettivi, 3 = Pensione
  const [apriFondo, setApriFondo] = useState(0); // contatore: il "+" apre l'aggiornamento del fondo pensione
  const [valutazioneAI, setValutazioneAI] = useState(getUltimaValutazioneRebalancing);
  const [caricamentoAI, setCaricamentoAI] = useState(false);

  const [showAddFisico, setShowAddFisico] = useState(false);
  const [editFisico, setEditFisico] = useState(null);
  const [serieRivaluta, setSerieRivaluta] = useState(null); // elenco fissato all'apertura
  const [showProjFisici, setShowProjFisici] = useState(false);

  const [showAddETF, setShowAddETF] = useState(false);
  const [selectedETF, setSelectedETF] = useState(null);
  const [showProjETF, setShowProjETF] = useState(false);
  const [showSimFIRE, setShowSimFIRE] = useState(false);

  const [showAddObiettivo, setShowAddObiettivo] = useState(false);
  const [editObiettivo, setEditObiettivo] = useState(null);
  const [dateObiettivi, setDateObiettivi] = useState(() => leggiDateObiettivi());
  const testiObiettivi = useMemo(() => Object.fromEntries((subTab === 2 ? obiettivi : []).map(o => [o.id, testiObiettivo(
    pianoObiettivo({ obiettivo: o, data: dateObiettivi[o.id], transazioni, ricorrenti: speseRicorrenti }),
    dateObiettivi[o.id], v => formatEuroIntero(v, nascondiDati)
  )])), [subTab, obiettivi, dateObiettivi, transazioni, speseRicorrenti, nascondiDati]);
  const [vistaFisiciVenduti, setVistaFisiciVenduti] = useState(false);

  const fisiciAttivi = useMemo(() => invFisici.filter(i => !i.is_venduto), [invFisici]);
  const fisiciVenduti = useMemo(() => invFisici.filter(i => i.is_venduto), [invFisici]);

  // Promemoria: oggetti la cui ultima valutazione è più vecchia di 6 mesi (valore probabilmente non aggiornato)
  const daRivalutare = useMemo(() => {
    const limite = Date.now() - GIORNI_PROMEMORIA_VALUTAZIONE * 86400000;
    return new Set(fisiciAttivi.filter(i => ultimaValutazione(i) < limite).map(i => i.id));
  }, [fisiciAttivi]);

  const totaleSpesoFisici = useMemo(() => {
    return fisiciAttivi.reduce((s, i) => s + Number(i.prezzo_acquisto || 0), 0);
  }, [fisiciAttivi]);

  const valoreAttualeFisici = useMemo(() => {
    return fisiciAttivi.reduce((s, i) => s + Number(i.valore_stimato || 0), 0);
  }, [fisiciAttivi]);

  const profittoFisici = valoreAttualeFisici - totaleSpesoFisici;

  const cagrFisici = useMemo(() => {
    if (totaleSpesoFisici <= 0 || fisiciAttivi.length === 0) return 5.0;
    const minTs = Math.min(...fisiciAttivi.map(i => new Date(i.data_acquisto).getTime()));
    const giorni = (Date.now() - minTs) / (1000 * 60 * 60 * 24);
    const anni = Math.max(0.08, giorni / 365.25);
    const rapporto = valoreAttualeFisici / totaleSpesoFisici;
    if (rapporto <= 0) return 1.0;
    const cagr = (Math.pow(rapporto, 1.0 / anni) - 1) * 100;
    return Math.min(Math.max(cagr, 1.0), 20.0);
  }, [fisiciAttivi, totaleSpesoFisici, valoreAttualeFisici]);

  // Riepilogo per ETF calcolato una sola volta e riusato da totali, lista e rebalancing
  const riepiloghiETF = useMemo(
    () => new Map(invFinanziari.map(etf => [etf.id, riepilogoETF(etf, prezziLive)])),
    [invFinanziari, prezziLive]
  );

  const resaPortafoglio = useMemo(() => resaAnnua(invFinanziari, prezziLive).perc, [invFinanziari, prezziLive]);

  let totaleInvestitoETF = 0;
  let valoreAttualeETF = 0;
  for (const r of riepiloghiETF.values()) {
    totaleInvestitoETF += r.investito;
    valoreAttualeETF += r.valore;
  }

  const profittoETF = valoreAttualeETF - totaleInvestitoETF;

  // Simulatore Fiscale Capital Gain (26% su azionario, 0% collezionismo)
  const stimaFiscaleETF = useMemo(() => {
    if (profittoETF <= 0) {
      return { imposta: 0, nettoLiquidabile: valoreAttualeETF, hasProfitto: false };
    }
    const imposta = Math.round(profittoETF * 0.26 * 100) / 100;
    const nettoLiquidabile = valoreAttualeETF - imposta;
    return { imposta, nettoLiquidabile, hasProfitto: true };
  }, [profittoETF, valoreAttualeETF]);

  // Target weights per Rebalancing ETF (memorizzati in localStorage)
  const [targetWeights, setTargetWeights] = useState(() => {
    try {
      const saved = localStorage.getItem('finance_app_etf_targets');
      if (saved) return JSON.parse(saved);
    } catch {}
    return {};
  });

  // Pesi target in vigore prima dell'ultima compilazione AI (per "Ripristina")
  const [pesiPrecedenti, setPesiPrecedenti] = useState(null);

  function impostaTargets(next) {
    setTargetWeights(next);
    salvaImpostazione('finance_app_etf_targets', JSON.stringify(next));
  }

  async function chiediValutazioneAI() {
    if (!smartRebalancing || caricamentoAI) return;
    if (!navigator.onLine) return notify('Serve la connessione per la valutazione AI.', 'error');
    setCaricamentoAI(true);
    try {
      const v = await valutaRebalancingAI(smartRebalancing);
      setValutazioneAI(v);
      // Gemini compila la board: i suoi pesi target diventano quelli della tabella
      if (v.pesiTarget.length) {
        setPesiPrecedenti({ ...targetWeights });
        impostaTargets({ ...targetWeights, ...Object.fromEntries(v.pesiTarget.map(p => [p.simbolo, p.peso])) });
        notify('Board compilata con la proposta di Gemini.');
      }
    } catch (err) {
      notify(err.message || 'Valutazione AI non riuscita', 'error');
    } finally {
      setCaricamentoAI(false);
    }
  }

  function updateTargetWeight(simbolo, peso) {
    setTargetWeights(prev => {
      const next = { ...prev, [simbolo]: Number(peso) };
      salvaImpostazione('finance_app_etf_targets', JSON.stringify(next));
      return next;
    });
  }

  // Calcolo Smart Rebalancing: parte dal PAC REALE (automazioni collegate a ciascun ETF)
  const smartRebalancing = useMemo(() => {
    if (invFinanziari.length < 2) return null;

    // PAC attuale per ETF (equivalente mensile delle automazioni collegate)
    const pacPerEtf = {};
    for (const sp of speseRicorrenti || []) {
      if (!sp.etf_collegato_id) continue;
      pacPerEtf[sp.etf_collegato_id] = (pacPerEtf[sp.etf_collegato_id] || 0) + Math.abs(importoMensile(sp));
    }
    const pacCollegato = Object.values(pacPerEtf).reduce((t, v) => t + v, 0);
    // Automazioni "PAC" non collegate a un ETF: contano nel totale ma non hanno una ripartizione
    const pacNonCollegato = (speseRicorrenti || [])
      .filter(sp => !sp.etf_collegato_id && /\bpac\b|trade republic/i.test(sp.nome || ''))
      .reduce((t, x) => t + Math.abs(importoMensile(x)), 0);
    const pacReale = pacCollegato + pacNonCollegato;
    const pacStimato = !(pacReale > 0);
    const pacMese = Math.round((pacStimato ? 425 : pacReale) * 100) / 100;

    const targetPersonalizzati = invFinanziari.some(etf => targetWeights[etf.simbolo] !== undefined);

    const datiETF = invFinanziari.map(etf => {
      const r = riepiloghiETF.get(etf.id);
      const valore = r?.valore || 0;
      const pacAttuale = Math.round((pacPerEtf[etf.id] || 0) * 100) / 100;
      // Target non impostati: si parte dalla ripartizione del PAC attuale (o uniforme se non c'è)
      const pesoDefault = pacCollegato > 0
        ? Math.round((pacAttuale / pacCollegato) * 1000) / 10
        : Math.round(1000 / invFinanziari.length) / 10;
      return {
        id: etf.id,
        simbolo: etf.simbolo,
        nome: etf.nome,
        valore,
        pacAttuale,
        pesoTarget: targetWeights[etf.simbolo] ?? pesoDefault,
        pmc: r?.pmc || 0,
        prezzo: r?.prezzo || 0,
        rendimentoPerc: r?.investito > 0 ? (valore / r.investito - 1) * 100 : 0
      };
    });

    const valTot = datiETF.reduce((t, e) => t + e.valore, 0);
    const valFuturo = valTot + pacMese;

    // Divisione proposta dall'algoritmo: colma lo scostamento dai pesi target senza vendere
    let sommaDeficit = 0;
    const conDeficit = datiETF.map(e => {
      const deficit = Math.max(0, valFuturo * (e.pesoTarget / 100) - e.valore);
      sommaDeficit += deficit;
      return { ...e, pesoAttuale: valTot > 0 ? (e.valore / valTot) * 100 : 0, deficit };
    });
    const allocazioni = conDeficit.map(e => ({
      ...e,
      quotaPac: sommaDeficit > 0
        ? Math.round((pacMese * (e.deficit / sommaDeficit)) * 100) / 100
        : Math.round((pacMese * (e.pesoTarget / 100)) * 100) / 100
    }));

    const sommaTarget = Math.round(datiETF.reduce((t, e) => t + Number(e.pesoTarget || 0), 0) * 10) / 10;
    return {
      pacMese,
      pacStimato,
      pacNonCollegato: Math.round(pacNonCollegato * 100) / 100,
      allocazioni,
      sommaTarget,
      targetPersonalizzati,
      targetDaCorreggere: targetPersonalizzati && Math.abs(sommaTarget - 100) > 0.5
    };
  }, [invFinanziari, riepiloghiETF, targetWeights, speseRicorrenti]);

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

  // Resa usata da Proiezioni e simulatore: quella vera, ma mai oltre il 7% (circa la media di lungo periodo dei
  // mercati azionari mondiali): proiettare per 30 anni un anno fortunato darebbe cifre irreali
  const cagrETF = useMemo(() => {
    if (resaPortafoglio !== null) return Math.min(Math.max(resaPortafoglio, 1.0), 7.0);
    const tuttiMov = invFinanziari.flatMap(e => e.movimenti_etf || []);
    if (tuttiMov.length === 0 || totaleInvestitoETF <= 0) return 6.0;
    const minTs = Math.min(...tuttiMov.map(m => new Date(m.data).getTime()));
    const giorni = (Date.now() - minTs) / (1000 * 60 * 60 * 24);
    const anni = Math.max(0.08, giorni / 365.25);
    const rapporto = valoreAttualeETF / totaleInvestitoETF;
    if (rapporto <= 0) return 1.0;
    const cagr = (Math.pow(rapporto, 1.0 / anni) - 1) * 100;
    return Math.min(Math.max(cagr, 1.0), 7.0);
  }, [invFinanziari, totaleInvestitoETF, valoreAttualeETF, resaPortafoglio]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="titolo-grande truncate">{subTab === 2 ? 'I miei obiettivi' : subTab === 3 ? 'Previdenza' : 'Portafoglio'}</h2>
        <div className="flex items-center gap-2 shrink-0">
          {subTab === 1 && (
            <button
              onClick={() => setShowSimFIRE(true)}
              title="Simulatore FIRE"
              aria-label="Simulatore FIRE"
              className="px-3 py-2 rounded-full bg-zinc-900 border border-white/[0.08] text-zinc-100 text-xs font-bold flex items-center gap-1.5 hover:bg-zinc-800 transition whitespace-nowrap"
            >
              <Sparkles className="w-4 h-4" /> <span className="hidden sm:inline">FIRE</span>
            </button>
          )}
          <button
            onClick={() => {
              if (subTab === 0) setShowAddFisico(true);
              else if (subTab === 1) setShowAddETF(true);
              else if (subTab === 3) setApriFondo(n => n + 1);
              else setShowAddObiettivo(true);
            }}
            aria-label="Aggiungi"
            className="px-3 sm:px-4 py-2 rounded-full bg-lavanda hover:bg-blue-300 text-inchiostro text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" /> <span className="hidden sm:inline">Aggiungi</span>
          </button>
        </div>
      </div>

      {/* SEGMENTED CONTROL */}
      <div className="grid grid-cols-4 bg-zinc-900 border border-white/[0.08] p-[3px] rounded-[11px] text-xs font-medium">
        {[['Collezionismo', 'Collezione'], ['ETF & Finanza', 'ETF'], ['Obiettivi', 'Obiettivi'], ['Pensione', 'Pensione']].map(([lbl, breve], idx) => (
          <button
            key={lbl}
            onClick={() => setSubTab(idx)}
            className={`py-2 rounded-lg transition-colors ${subTab === idx ? 'bg-zinc-800 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.07)]' : 'text-zinc-400 hover:text-zinc-200'}`}
          >
            <span className="sm:hidden">{breve}</span>
            <span className="hidden sm:inline">{lbl}</span>
          </button>
        ))}
      </div>

      {/* --- SUBTAB 0: COLLEZIONISMO --- */}
      {subTab === 0 && (
        <div className="space-y-4">
          <div
            onClick={() => setShowProjFisici(true)}
            className="cursor-pointer bg-zinc-900 hover:bg-zinc-900/80 border border-zinc-800 rounded-2xl p-6 transition"
          >
            <div className="flex justify-between items-center mb-2">
              <span className="text-sm text-zinc-400 font-medium">Valore collezione</span>
              <span className="px-2.5 py-1 rounded-lg bg-purple-500/15 text-purple-300 text-xs font-bold flex items-center gap-1">
                <TrendingUp className="w-3.5 h-3.5" /> Proiezioni
              </span>
            </div>
            <p className="cifra text-4xl font-bold">{formatCurrency(valoreAttualeFisici, nascondiDati)}</p>
            <div className="flex justify-between items-center mt-3 text-xs">
              <span className="text-zinc-400">Investito: {formatCurrency(totaleSpesoFisici, nascondiDati)}</span>
              <span className={`font-bold text-sm ${profittoFisici >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                {profittoFisici >= 0 && !nascondiDati ? '+' : ''}{formatCurrency(profittoFisici, nascondiDati)}
              </span>
            </div>
          </div>

          {invFisici.length > 0 && (
            <Suspense fallback={<div className="h-56 rounded-2xl bg-zinc-950/60 border border-zinc-800 animate-pulse" />}>
              <GraficoCollezione items={invFisici} nascondiDati={nascondiDati} />
            </Suspense>
          )}

          {/* Selettore In Collezione vs Venduti */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex bg-zinc-900 border border-zinc-800 p-1 rounded-xl text-xs font-semibold whitespace-nowrap">
              <button
                type="button"
                onClick={() => setVistaFisiciVenduti(false)}
                className={`px-3 py-1.5 rounded-lg transition ${!vistaFisiciVenduti ? 'bg-zinc-800 text-white' : 'text-zinc-400'}`}
              >
                In collezione ({fisiciAttivi.length})
              </button>
              <button
                type="button"
                onClick={() => setVistaFisiciVenduti(true)}
                className={`px-3 py-1.5 rounded-lg transition ${vistaFisiciVenduti ? 'bg-zinc-800 text-white' : 'text-zinc-400'}`}
              >
                Venduti ({fisiciVenduti.length})
              </button>
            </div>
            {!vistaFisiciVenduti && (
              <div className="flex items-center gap-2">
              {fisiciAttivi.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSerieRivaluta(ordinePerRivalutazione(fisiciAttivi))}
                  className="px-3 py-2 bg-zinc-900 border border-zinc-800 hover:text-white text-zinc-300 text-xs font-semibold rounded-xl flex items-center gap-1.5 transition"
                  title="Rivaluta un oggetto alla volta, dal più vecchio"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Rivaluta
                </button>
              )}
              <button
                onClick={() => setShowAddFisico(true)}
                className="px-3.5 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-xl flex items-center gap-1.5 transition whitespace-nowrap"
              >
                <Plus className="w-4 h-4" /> Nuovo oggetto
              </button>
              </div>
            )}
          </div>

          {!vistaFisiciVenduti && daRivalutare.size > 0 && (
            <button
              type="button"
              onClick={() => setSerieRivaluta(ordinePerRivalutazione(fisiciAttivi.filter(i => daRivalutare.has(i.id))))}
              className="w-full text-left p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs flex items-center gap-2.5 hover:bg-amber-500/15 transition"
            >
              <AlertCircle className="w-4 h-4 shrink-0 text-amber-400" />
              <span className="flex-1">
                <strong>{daRivalutare.size} {daRivalutare.size === 1 ? 'oggetto non viene rivalutato' : 'oggetti non vengono rivalutati'}</strong> da più di 6 mesi: il valore della collezione potrebbe non essere aggiornato.
              </span>
              <ChevronRight className="w-4 h-4 shrink-0" />
            </button>
          )}

          {(!vistaFisiciVenduti ? fisiciAttivi : fisiciVenduti).length === 0 ? (
            <p className="text-center py-12 text-zinc-500 text-sm bg-zinc-900/40 border border-zinc-800 rounded-2xl">
              {!vistaFisiciVenduti ? 'Nessun oggetto in collezione.' : 'Nessun oggetto venduto finora.'}
            </p>
          ) : (
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl divide-y divide-zinc-800 shadow-lg">
              {(!vistaFisiciVenduti ? fisiciAttivi : fisiciVenduti).map(item => {
                const crescita = item.prezzo_acquisto > 0
                  ? ((Number(item.valore_stimato || 0) - Number(item.prezzo_acquisto || 0)) / Number(item.prezzo_acquisto)) * 100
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
                        <div className="flex items-center gap-2">
                          <p className="font-semibold text-sm truncate">{item.nome}</p>
                          {item.is_venduto && (
                            <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 font-bold">
                              Venduto
                            </span>
                          )}
                        </div>
                        {/* Il "da rivalutare" sta accanto alla categoria: il nome resta leggibile per intero */}
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          <span className="px-2 py-0.5 text-[11px] font-medium rounded bg-blue-500/15 text-blue-400">
                            {item.categoria}
                          </span>
                          {daRivalutare.has(item.id) && (
                            <span className="text-[11px] px-2 py-0.5 rounded bg-amber-500/15 text-amber-400 font-semibold" title="Ultima valutazione più vecchia di 6 mesi">
                              Da rivalutare
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        {!item.is_venduto ? (
                          <>
                            <p className="font-bold text-sm">{formatCurrency(item.valore_stimato, nascondiDati)}</p>
                            <p className={`text-xs font-semibold ${crescita >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                              {nascondiDati ? '****' : `${crescita >= 0 ? '+' : ''}${crescita.toFixed(1).replace('.', ',')}%`}
                            </p>
                          </>
                        ) : (
                          <>
                            <p className="font-bold text-sm text-zinc-300">Acquistato: {formatCurrency(item.prezzo_acquisto, nascondiDati)}</p>
                            <p className="text-xs text-emerald-400 font-semibold">Incasso registrato</p>
                          </>
                        )}
                      </div>
                      <button
                        onClick={async (e) => {
                          e.stopPropagation();
                          if (!confirm(`Eliminare "${item.nome}"?`)) return;
                          try {
                            assertOk(await supabase.from('investimenti_fisici').delete().eq('id', item.id));
                            notify('Oggetto rimosso');
                            onRefresh();
                          } catch (err) {
                            notify(err.message, 'error');
                          }
                        }}
                        className="p-2 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-zinc-800 transition"
                        title="Elimina oggetto"
                        aria-label="Elimina oggetto"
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
          {/* VALORE DEL PORTAFOGLIO ETF (mockup): cifra grande, guadagno con percentuale, tocco = proiezioni */}
          <div
            onClick={() => setShowProjETF(true)}
            className="cursor-pointer relative overflow-hidden bg-zinc-900 hover:bg-zinc-900/80 border border-white/[0.08] rounded-[28px] p-6 transition"
          >
            <div className="relative flex justify-between items-center mb-2">
              <span className="text-sm text-zinc-400 font-semibold">Valore portafoglio ETF</span>
              <span className="px-2.5 py-1 rounded-full bg-blue-400/15 text-blue-400 text-xs font-bold flex items-center gap-1">
                <TrendingUp className="w-3.5 h-3.5" /> Proiezioni
              </span>
            </div>
            <Importo valore={valoreAttualeETF} nascosto={nascondiDati} className="relative cifra block text-4xl md:text-5xl font-extrabold leading-tight" />
            <div className="relative flex flex-wrap items-center gap-2 mt-3 text-xs">
              <span className={`px-2.5 py-1 rounded-full font-bold ${profittoETF >= 0 ? 'bg-emerald-500/15 text-emerald-400' : 'bg-red-500/15 text-red-400'}`}>
                {profittoETF >= 0 && !nascondiDati ? '+' : ''}{formatCurrency(profittoETF, nascondiDati)}
                {totaleInvestitoETF > 0 && ` · ${profittoETF >= 0 ? '+' : ''}${((profittoETF / totaleInvestitoETF) * 100).toFixed(1).replace('.', ',')}%`}
              </span>
              <span className="text-zinc-400">su {formatCurrency(totaleInvestitoETF, nascondiDati)} investiti</span>
            </div>

            {/* RESA ANNUA: tiene conto di quando è stato fatto ogni versamento */}
            {resaPortafoglio !== null && (
              <div className="mt-3 pt-2.5 border-t border-zinc-800/80 flex items-center justify-between text-xs">
                <span className="text-zinc-400">Resa annua sui tuoi versamenti</span>
                <span className={`font-bold whitespace-nowrap ${resaPortafoglio >= 0 ? 'text-emerald-300' : 'text-red-400'}`}>
                  {resaPortafoglio >= 0 ? '+' : ''}{resaPortafoglio.toFixed(1).replace('.', ',')}%
                </span>
              </div>
            )}

            {/* SIMULATORE FISCALE POST-CAPITAL GAIN (26%) */}
            {stimaFiscaleETF.hasProfitto && (
              <div className="mt-3 pt-2.5 border-t border-zinc-800/80 flex items-center justify-between text-xs">
                <span className="text-zinc-400 flex items-center gap-1 text-[11px]" title="Imposta stimata al 26% sulle plusvalenze in caso di vendita">
                  <Percent className="w-3.5 h-3.5 text-blue-400" />
                  Netto se vendi tutto
                </span>
                <div className="text-right">
                  <span className="font-bold text-emerald-300">
                    {formatCurrency(stimaFiscaleETF.nettoLiquidabile, nascondiDati)}
                  </span>
                  <span className="text-[11px] text-zinc-500 block">
                    (imposta -{formatCurrency(stimaFiscaleETF.imposta, nascondiDati)})
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className="flex justify-end">
            <button onClick={onRefreshPrices} className="text-xs text-blue-400 hover:underline flex items-center gap-1">
              <RefreshCw className="w-3.5 h-3.5" /> Aggiorna quotazioni Yahoo Finance
            </button>
          </div>

          {invFinanziari.length === 0 ? (
            <p className="text-center py-12 text-zinc-500 text-sm">Nessun ETF registrato.</p>
          ) : (
            // Righe con il ticker in un badge colorato (mockup)
            <div className="bg-zinc-900 border border-white/[0.08] rounded-2xl divide-y divide-white/5 overflow-hidden">
              {invFinanziari.map((etf, i) => {
                const { quote, investito: speso, pmc, prezzo: live, valore: attuale } = riepiloghiETF.get(etf.id) || riepilogoETF(etf, prezziLive);
                const prof = attuale - speso;
                const percProf = speso > 0 ? (prof / speso) * 100 : 0;
                const colore = COLORI_TICKER[i % COLORI_TICKER.length];

                return (
                  <button
                    type="button"
                    key={etf.id}
                    onClick={() => setSelectedETF(etf)}
                    className="w-full text-left p-4 flex items-center gap-3 hover:bg-white/5 transition"
                  >
                    <span className="w-11 h-11 rounded-[14px] flex items-center justify-center shrink-0 text-[11px] font-extrabold text-inchiostro" style={{ backgroundColor: colore }}>
                      {String(etf.simbolo || '?').split('.')[0].slice(0, 4).toUpperCase()}
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block font-bold text-sm truncate">{etf.nome || etf.simbolo}</span>
                      <span className="block text-[11px] text-zinc-400 mt-0.5 truncate">
                        {nascondiDati ? '****' : quote.toLocaleString('it-IT', { maximumFractionDigits: 4 })} quote · PMC {formatCurrency(pmc, nascondiDati)} · live {formatCurrency(live, nascondiDati)}
                      </span>
                    </span>
                    <span className="text-right shrink-0">
                      <span className="block font-bold text-sm cifra">{formatCurrency(attuale, nascondiDati)}</span>
                      <span className={`inline-block mt-0.5 text-[11px] font-bold px-2 py-0.5 rounded-full ${prof >= 0 ? 'bg-emerald-500/15 text-emerald-400' : 'bg-red-500/15 text-red-400'}`}>
                        {prof >= 0 ? '+' : ''}{percProf.toFixed(1).replace('.', ',')}%
                      </span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-zinc-500 shrink-0" />
                  </button>
                );
              })}
            </div>
          )}

          {/* CARD SMART REBALANCING PAC */}
          {smartRebalancing && (
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-4 shadow-xl">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 border-b border-zinc-800 pb-3">
                <div className="min-w-0">
                  <h4 className="font-bold text-sm text-white flex items-center gap-2">
                    <Scale className="w-4 h-4 text-emerald-400 shrink-0" />
                    Ribilanciamento del PAC
                  </h4>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    Parte da come dividi oggi il PAC tra gli ETF e propone come dividerlo per raggiungere i pesi target,
                    senza vendere quote. Le automazioni non vengono modificate.
                  </p>
                </div>
                <span
                  className="self-start text-xs px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 font-bold shrink-0 whitespace-nowrap"
                  title={smartRebalancing.pacStimato ? "Nessun PAC automatico collegato a un ETF: importo d'esempio" : 'Somma mensile dei PAC automatici'}
                >
                  PAC{smartRebalancing.pacStimato ? ' (esempio)' : '/mese'}: {formatCurrency(smartRebalancing.pacMese)}
                </span>
              </div>

              {smartRebalancing.targetDaCorreggere && (
                <p className="text-[11px] px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300">
                  I pesi target sommano a {smartRebalancing.sommaTarget}%: correggili in modo che il totale sia 100%.
                </p>
              )}

              {smartRebalancing.pacNonCollegato > 0 && (
                <p className="text-[11px] text-zinc-500">
                  {formatCurrency(smartRebalancing.pacNonCollegato)}/mese di PAC non sono collegati a un ETF: collegali nelle automazioni per vederli ripartiti.
                </p>
              )}
              {pesiPrecedenti && (
                <div className="flex items-center justify-between gap-2 text-[11px] px-3 py-2 rounded-xl bg-violet-500/10 border border-violet-500/25 text-violet-200">
                  <span className="flex items-center gap-1.5"><Sparkles className="w-3.5 h-3.5" /> Pesi target compilati da Gemini</span>
                  <button
                    type="button"
                    onClick={() => { impostaTargets(pesiPrecedenti); setPesiPrecedenti(null); }}
                    className="font-bold text-violet-300 hover:text-white underline-offset-2 hover:underline"
                  >
                    Ripristina i miei
                  </button>
                </div>
              )}

              <div className="space-y-2.5">
                {smartRebalancing.allocazioni.map(item => {
                  // Proposta: quella di Gemini se la valutazione è aggiornata, altrimenti quella dell'algoritmo
                  const aiValida = valutazioneAI && valutazioneAI.impronta === improntaRebalancing(smartRebalancing);
                  const propostaAI = aiValida ? valutazioneAI.versamento.find(v => v.simbolo === item.simbolo) : null;
                  const proposta = propostaAI ? propostaAI.importo : item.quotaPac;
                  const delta = proposta - item.pacAttuale;
                  return (
                  <div key={item.id} className="p-3 bg-zinc-950 border border-zinc-800 rounded-2xl flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-bold text-white truncate">{item.simbolo}</p>
                      <p className="text-[11px] text-zinc-400 mt-0.5">
                        Peso oggi <strong className="text-zinc-200">{item.pesoAttuale.toFixed(1).replace('.', ',')}%</strong> · PAC attuale <strong className="text-zinc-200">{formatCurrency(item.pacAttuale)}</strong>
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        value={item.pesoTarget}
                        onChange={e => updateTargetWeight(item.simbolo, e.target.value)}
                        className="w-14 bg-zinc-900 border border-zinc-700/80 rounded-lg px-2 py-1 text-xs font-bold text-center text-white focus:outline-none"
                        title="Peso target desiderato"
                        aria-label={`Peso target ${item.simbolo}`}
                      />
                      <span className="text-zinc-400 font-semibold">%</span>

                      <div className="text-right pl-2 border-l border-zinc-800 min-w-[74px]">
                        <span className={`text-[11px] block font-bold ${propostaAI ? 'text-violet-400' : 'text-zinc-500'}`}>
                          {propostaAI ? 'Proposta AI' : 'Proposta'}
                        </span>
                        <span className={`text-sm font-black ${propostaAI ? 'text-violet-300' : 'text-emerald-400'}`}>
                          {formatCurrency(proposta)}
                        </span>
                        {Math.abs(delta) >= 1 && (
                          <span className={`block text-[11px] font-semibold ${delta > 0 ? 'text-emerald-500' : 'text-amber-400'}`}>
                            {delta > 0 ? '+' : ''}{formatCurrency(delta)} vs oggi
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  );
                })}
              </div>

              {/* VALUTAZIONE AI (Gemini) */}
              {(() => {
                const haChiave = Boolean((localStorage.getItem('finance_app_gemini_api_key') || '').trim());
                const v = valutazioneAI;
                const superata = v && v.impronta !== improntaRebalancing(smartRebalancing);
                return (
                  <div className="pt-3 border-t border-zinc-800 space-y-3">
                    <button
                      type="button"
                      onClick={chiediValutazioneAI}
                      disabled={!haChiave || caricamentoAI}
                      className="w-full py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition bg-blue-600 text-white hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.99]"
                    >
                      {caricamentoAI ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                      {caricamentoAI ? 'Gemini sta analizzando il portafoglio…' : v ? 'Aggiorna valutazione AI' : 'Chiedi una valutazione a Gemini'}
                    </button>
                    {!haChiave && (
                      <p className="text-[11px] text-zinc-500 text-center">Configura la chiave API Gemini in impostazioni per attivarla.</p>
                    )}

                    {v && (
                      <div className="p-3.5 rounded-2xl bg-violet-500/5 border border-violet-500/25 space-y-3 text-xs animate-in fade-in">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-violet-300 flex items-center gap-1.5">
                            <Sparkles className="w-3.5 h-3.5" /> Valutazione AI{v.giudizio ? `: ${v.giudizio}` : ''}
                          </span>
                          <span className="text-[11px] text-zinc-500 shrink-0">{new Date(v.data).toLocaleDateString('it-IT')}</span>
                        </div>
                        {superata && (
                          <p className="text-[11px] text-amber-300">Pesi o PAC sono cambiati dopo questa valutazione: aggiornala.</p>
                        )}
                        {v.sintesi && <p className="text-zinc-300 leading-relaxed">{v.sintesi}</p>}

                        {v.versamento.length > 0 && (
                          <div className="space-y-1.5">
                            <p className="text-[11px] font-bold text-zinc-500">Nuova divisione mensile del PAC</p>
                            {v.versamento.map(x => {
                              const attuale = smartRebalancing.allocazioni.find(a => a.simbolo === x.simbolo)?.pacAttuale;
                              return (
                                <div key={x.simbolo} className="flex items-start justify-between gap-3 p-2 rounded-xl bg-zinc-950/70 border border-zinc-800">
                                  <div className="min-w-0">
                                    <p className="font-bold text-white">{x.simbolo}</p>
                                    {x.motivo && <p className="text-[11px] text-zinc-400 mt-0.5">{x.motivo}</p>}
                                  </div>
                                  <div className="text-right shrink-0">
                                    <p className="font-black text-violet-300">{formatCurrency(x.importo)}</p>
                                    {attuale !== undefined && (
                                      <p className="text-[11px] text-zinc-500">oggi: {formatCurrency(attuale)}</p>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {v.avvisi.length > 0 && (
                          <ul className="space-y-1">
                            {v.avvisi.map((a, i) => (
                              <li key={i} className="flex gap-1.5 text-amber-300"><AlertCircle className="w-3.5 h-3.5 shrink-0 mt-px" />{a}</li>
                            ))}
                          </ul>
                        )}
                        {v.consigli.length > 0 && (
                          <ul className="space-y-1">
                            {v.consigli.map((c, i) => (
                              <li key={i} className="flex gap-1.5 text-zinc-300"><CheckCircle className="w-3.5 h-3.5 shrink-0 mt-px text-emerald-400" />{c}</li>
                            ))}
                          </ul>
                        )}
                        <p className="text-[11px] text-zinc-500 leading-snug">
                          Analisi generata da {v.modelloUsato || 'Gemini'} a scopo informativo, non è consulenza finanziaria.
                          Le automazioni non vengono modificate: se vuoi seguirla, aggiorna tu gli importi dei PAC.
                        </p>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          )}

        </div>
      )}

      {/* --- SUBTAB 3: FONDO PENSIONE (fuori dal patrimonio netto) --- */}
      {subTab === 3 && <FondoPensioneSezione nascondiDati={nascondiDati} notify={notify} apriModifica={apriFondo} />}

      {/* --- SUBTAB 2: OBIETTIVI --- */}
      {subTab === 2 && (
        <div className="grid gap-3 sm:grid-cols-2">
          {obiettivi.length === 0 ? (
            <p className="sm:col-span-2 text-center py-12 text-zinc-500 text-sm">Nessun obiettivo impostato.</p>
          ) : (
            obiettivi.map((ob, i) => {
              const colore = COLORI_OBIETTIVI[i % COLORI_OBIETTIVI.length];
              const perc = ob.importo_target > 0 ? Math.min(100, (ob.importo_attuale / ob.importo_target) * 100) : 0;
              return (
                <div key={ob.id} className="relative overflow-hidden rounded-2xl p-5 space-y-3 text-inchiostro" style={{ backgroundColor: colore }}>
                  <div className="relative flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Target className="w-5 h-5 shrink-0" />
                      <span className="font-extrabold leading-tight line-clamp-2">{ob.nome}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={async () => {
                          try {
                            // Incremento atomico lato DB (niente sovrascritture tra dispositivi)
                            const patch = await registraMovimenti({ transazioni: [], obiettivoId: ob.id, obiettivoDelta: 50 });
                            if (onPatch) onPatch(patch); else onRefresh();
                          } catch (err) {
                            notify(err.message, 'error');
                          }
                        }}
                        className="px-3 py-1.5 rounded-full bg-inchiostro text-white text-xs font-bold hover:bg-inchiostro/80 whitespace-nowrap"
                      >
                        {'+50\u00a0€'}
                      </button>
                      <button
                        onClick={() => setEditObiettivo(ob)}
                        className="w-8 h-8 flex items-center justify-center rounded-full bg-inchiostro/10 hover:bg-inchiostro/20"
                        aria-label="Modifica obiettivo"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        aria-label="Elimina obiettivo"
                        onClick={async () => {
                          if (!confirm(`Eliminare l'obiettivo "${ob.nome}"?`)) return;
                          try {
                            assertOk(await supabase.from('obiettivi').delete().eq('id', ob.id));
                            onRefresh();
                          } catch (err) {
                            notify(err.message, 'error');
                          }
                        }}
                        className="w-8 h-8 flex items-center justify-center rounded-full bg-inchiostro/10 hover:bg-inchiostro/20"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <div className="relative w-full h-2.5 bg-inchiostro/15 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full bg-inchiostro transition"
                      style={{ width: `${perc}%` }}
                    />
                  </div>
                  <div className="relative flex justify-between gap-2 text-xs font-semibold">
                    <span>{formatCurrency(ob.importo_attuale, nascondiDati)} messi da parte</span>
                    <span className="font-extrabold">Su {formatCurrency(ob.importo_target, nascondiDati)} ({perc.toFixed(0)}%)</span>
                  </div>
                  {testiObiettivi[ob.id]?.length > 0 && (
                    <div className="relative border-t border-inchiostro/15 pt-2.5 text-xs">
                      {testiObiettivi[ob.id].map((t, k) => <p key={t} className={k === 0 ? 'font-extrabold' : 'mt-0.5 font-medium'}>{t}</p>)}
                    </div>
                  )}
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
          onSaved={() => { setShowAddFisico(false); onRefresh(); notify('Asset aggiunto alla collezione'); }}
          notify={notify}
        />
      )}
      {serieRivaluta && (
        <RivalutaSerieModal
          items={serieRivaluta}
          nascondiDati={nascondiDati}
          onClose={cambiato => { setSerieRivaluta(null); if (cambiato) onRefresh(); }}
          notify={notify}
        />
      )}
      {editFisico && (
        <EditFisicoModal
          asset={editFisico}
          conti={conti}
          categorieInv={categorieInv}
          nascondiDati={nascondiDati}
          onClose={() => setEditFisico(null)}
          onSaved={() => { setEditFisico(null); onRefresh(); }}
          notify={notify}
        />
      )}
      {showProjFisici && (
        <ProiezioneFisiciModal
          valoreAttuale={valoreAttualeFisici}
          spesoAttuale={totaleSpesoFisici}
          cagrReale={cagrFisici}
          nascondiDati={nascondiDati}
          onClose={() => setShowProjFisici(false)}
        />
      )}

      {/* MODALI ETF & SIMULATORE */}
      {showAddETF && (
        <AddETFModal
          onClose={() => setShowAddETF(false)}
          onSaved={() => { setShowAddETF(false); onRefresh(); notify('ETF aggiunto'); }}
          notify={notify}
        />
      )}
      {selectedETF && (
        <DettaglioETFModal
          etf={invFinanziari.find(e => e.id === selectedETF.id) || selectedETF}
          conti={conti}
          valutaLive={valuteLive[selectedETF.simbolo] || 'EUR'}
          prezzoLive={riepiloghiETF.get(selectedETF.id)?.prezzo || 0}
          resa={resaAnnua(invFinanziari.filter(e => e.id === selectedETF.id), prezziLive)}
          altriETF={invFinanziari
            .filter(e => e.id !== selectedETF.id)
            .map(e => ({ id: e.id, simbolo: e.simbolo, ...riepiloghiETF.get(e.id) }))}
          nascondiDati={nascondiDati}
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
          nascondiDati={nascondiDati}
          onClose={() => setShowProjETF(false)}
        />
      )}
      {showSimFIRE && (
        <SimulatoreFIREModal
          capitaleAttuale={valoreAttualeETF}
          pacAttuale={pacMensileAutomatico}
          rendimentoIniziale={cagrETF}
          nascondiDati={nascondiDati}
          onClose={() => setShowSimFIRE(false)}
        />
      )}

      {/* MODALE NUOVO OBIETTIVO */}
      {showAddObiettivo && (
        <AddObiettivoModal
          onClose={() => setShowAddObiettivo(false)}
          onSaved={() => { setShowAddObiettivo(false); setDateObiettivi(leggiDateObiettivi()); onRefresh(); notify('Obiettivo creato'); }}
          notify={notify}
        />
      )}
      {editObiettivo && (
        <EditObiettivoModal
          ob={editObiettivo}
          onClose={() => setEditObiettivo(null)}
          onSaved={() => { setEditObiettivo(null); setDateObiettivi(leggiDateObiettivi()); onRefresh(); notify('Obiettivo modificato'); }}
          notify={notify}
        />
      )}
    </div>
  );
}
