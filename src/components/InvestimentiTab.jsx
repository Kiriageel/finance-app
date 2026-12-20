import React, { useState, useMemo, lazy, Suspense } from 'react';
import {
  Sparkles, Plus, TrendingUp, Trash2, RefreshCw, ChevronRight, Target, X,
  Pencil, DollarSign, ArrowDownRight, ArrowUpRight, CheckCircle, Tag, AlertCircle, Scale, Percent, FileCheck
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import { formatCurrency, formatDateIT, getCollectibleIcon } from '../utils/format';
import { assertOk, parseDecimal } from '../utils/db';
import { registraMovimenti } from '../utils/operazioni';
import { importoMensile } from '../utils/date';
import { riepilogoETF, simulaVendita, quotePerNetto, confrontaVenditaPerNetto } from '../utils/etf';
import { salvaImpostazione } from '../utils/impostazioni';
import { valutaRebalancingAI, getUltimaValutazioneRebalancing, improntaRebalancing } from '../utils/aiAdvisor';
import ManigliaFoglio from './ManigliaFoglio';
import RivalutaSerieModal from './RivalutaSerieModal';
import { linkPrezzo, ordinePerRivalutazione, ultimaValutazione } from '../utils/collezione';
import Importo from './Importo';
import { COLORI_OBIETTIVI } from '../utils/aspetto';
import FondoPensioneSezione from './FondoPensioneSezione';

// Grafico storico: carica Recharts solo quando si apre il dettaglio di un ETF
const GraficoStoricoETF = lazy(() => import('./GraficoStoricoETF'));
const GraficoCollezione = lazy(() => import('./GraficoCollezione'));

const GIORNI_PROMEMORIA_VALUTAZIONE = 180;
// Colori dei badge dei ticker ETF (a rotazione, come nei mockup)
const COLORI_TICKER = ['#4FC7AC', '#6AA2FF', '#F5D565', '#F59BB1', '#ABA9FF', '#FFB06B'];

// Timestamp dell'ultima valutazione nota (storico, altrimenti data di acquisto/creazione)
export default function InvestimentiTab({
  conti = [], invFisici = [], invFinanziari = [], obiettivi = [], categorieInv = [], speseRicorrenti = [],
  prezziLive = {}, valuteLive = {}, nascondiDati, onRefresh, onPatch, onRefreshPrices, notify
}) {
  const [subTab, setSubTab] = useState(0); // 0 = Collezionismo, 1 = ETF, 2 = Obiettivi, 3 = Pensione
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
  const rendimentoPercFisici = totaleSpesoFisici > 0 ? (profittoFisici / totaleSpesoFisici) * 100 : 0;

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

  let totaleInvestitoETF = 0;
  let valoreAttualeETF = 0;
  for (const r of riepiloghiETF.values()) {
    totaleInvestitoETF += r.investito;
    valoreAttualeETF += r.valore;
  }

  const profittoETF = valoreAttualeETF - totaleInvestitoETF;
  const rendimentoPercETF = totaleInvestitoETF > 0 ? (profittoETF / totaleInvestitoETF) * 100 : 0;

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
      <div className="flex items-center justify-between gap-3">
        <h2 className="titolo-grande truncate">{subTab === 2 ? 'I miei obiettivi' : subTab === 3 ? 'Previdenza' : 'Portafoglio'}</h2>
        <div className="flex items-center gap-2 shrink-0">
          {subTab === 1 && (
            <button
              onClick={() => setShowSimFIRE(true)}
              title="Simulatore FIRE"
              aria-label="Simulatore FIRE"
              className="px-3 py-2 rounded-full bg-zinc-900 border border-white/5 text-zinc-100 text-xs font-bold flex items-center gap-1.5 hover:bg-zinc-800 transition whitespace-nowrap"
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
      <div className="grid grid-cols-4 bg-zinc-900 border border-white/5 p-1 rounded-full text-xs font-bold">
        {[['Collezionismo', 'Collezione'], ['ETF & Finanza', 'ETF'], ['Obiettivi', 'Obiettivi'], ['Pensione', 'Pensione']].map(([lbl, breve], idx) => (
          <button
            key={lbl}
            onClick={() => setSubTab(idx)}
            className={`py-2.5 rounded-full transition ${subTab === idx ? 'bg-lavanda text-inchiostro' : 'text-zinc-400'}`}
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
            className="cursor-pointer bg-zinc-900 hover:bg-zinc-900/80 border border-zinc-800 rounded-3xl p-6 transition"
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
                className="px-3.5 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-xl flex items-center gap-1.5 shadow-lg shadow-blue-600/20 transition whitespace-nowrap"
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
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 font-bold">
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
                              {nascondiDati ? '****' : `${crescita >= 0 ? '+' : ''}${crescita.toFixed(1)}%`}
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
            className="cursor-pointer relative overflow-hidden bg-zinc-900 hover:bg-zinc-900/80 border border-white/5 rounded-[28px] p-6 transition"
          >
            <span className="pointer-events-none absolute -right-10 -top-10 w-36 h-36 rounded-full bg-teal-500/10" aria-hidden="true" />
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

            {/* SIMULATORE FISCALE POST-CAPITAL GAIN (26%) */}
            {stimaFiscaleETF.hasProfitto && (
              <div className="mt-3 pt-2.5 border-t border-zinc-800/80 flex items-center justify-between text-xs">
                <span className="text-zinc-400 flex items-center gap-1 text-[11px]" title="Imposta stimata al 26% sulle plusvalenze in caso di vendita">
                  <Percent className="w-3.5 h-3.5 text-blue-400" />
                  Netto se vendi tutto (dopo le tasse):
                </span>
                <div className="text-right">
                  <span className="font-bold text-emerald-300">
                    {formatCurrency(stimaFiscaleETF.nettoLiquidabile, nascondiDati)}
                  </span>
                  <span className="text-[10px] text-zinc-500 block">
                    (Imposta: -{formatCurrency(stimaFiscaleETF.imposta, nascondiDati)})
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
            <div className="bg-zinc-900 border border-white/5 rounded-3xl divide-y divide-white/5 overflow-hidden">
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
            <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-5 space-y-4 shadow-xl">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 border-b border-zinc-800 pb-3">
                <div className="min-w-0">
                  <h4 className="font-bold text-sm text-white flex items-center gap-2">
                    <Scale className="w-4 h-4 text-emerald-400 shrink-0" />
                    Smart Rebalancing del PAC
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
                      <p className="text-[10px] text-zinc-400 mt-0.5">
                        Peso oggi <strong className="text-zinc-200">{item.pesoAttuale.toFixed(1)}%</strong> · PAC attuale <strong className="text-zinc-200">{formatCurrency(item.pacAttuale)}</strong>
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
                          <span className={`block text-[10px] font-semibold ${delta > 0 ? 'text-emerald-500' : 'text-amber-400'}`}>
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
                      className="w-full py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition bg-gradient-to-r from-violet-600/90 to-blue-600/90 text-white hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.99]"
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
                          <span className="text-[10px] text-zinc-500 shrink-0">{new Date(v.data).toLocaleDateString('it-IT')}</span>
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
                                      <p className="text-[10px] text-zinc-500">oggi: {formatCurrency(attuale)}</p>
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
                        <p className="text-[10px] text-zinc-500 leading-snug">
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
                <div key={ob.id} className="relative overflow-hidden rounded-3xl p-5 space-y-3 text-inchiostro" style={{ backgroundColor: colore }}>
                  <span className="pointer-events-none absolute -right-6 -top-6 w-24 h-24 rounded-full bg-white/25" aria-hidden="true" />
                  <div className="relative flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Target className="w-5 h-5 shrink-0" />
                      <span className="font-extrabold truncate">{ob.nome}</span>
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
                        + 50€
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
                      className="h-full rounded-full bg-inchiostro transition-all"
                      style={{ width: `${perc}%` }}
                    />
                  </div>
                  <div className="relative flex justify-between gap-2 text-xs font-semibold">
                    <span>{formatCurrency(ob.importo_attuale, nascondiDati)} messi da parte</span>
                    <span className="font-extrabold">Su {formatCurrency(ob.importo_target, nascondiDati)} ({perc.toFixed(0)}%)</span>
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
          onSaved={() => { setShowAddETF(false); onRefresh(); notify('ETF aggiunto!'); }}
          notify={notify}
        />
      )}
      {selectedETF && (
        <DettaglioETFModal
          etf={invFinanziari.find(e => e.id === selectedETF.id) || selectedETF}
          conti={conti}
          valutaLive={valuteLive[selectedETF.simbolo] || 'EUR'}
          prezzoLive={riepiloghiETF.get(selectedETF.id)?.prezzo || 0}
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
          onSaved={() => { setShowAddObiettivo(false); onRefresh(); notify('Obiettivo creato!'); }}
          notify={notify}
        />
      )}
      {editObiettivo && (
        <EditObiettivoModal
          ob={editObiettivo}
          onClose={() => setEditObiettivo(null)}
          onSaved={() => { setEditObiettivo(null); onRefresh(); notify('Obiettivo modificato!'); }}
          notify={notify}
        />
      )}
    </div>
  );
}

function AddFisicoModal({ categorieInv, onClose, onSaved, notify }) {
  const [nome, setNome] = useState('');
  const [categoria, setCategoria] = useState(categorieInv[0]?.nome || 'Carte Pokémon');
  const [prezzo, setPrezzo] = useState('');
  const [valore, setValore] = useState('');
  const [data, setData] = useState(() => new Date().toISOString().split('T')[0]);
  const [saving, setSaving] = useState(false);

  async function salva(e) {
    e.preventDefault();
    const p = parseDecimal(prezzo, 0);
    const v = parseDecimal(valore, 0);
    const dataISO = new Date(data).toISOString();
    setSaving(true);

    try {
      const inserted = assertOk(
        await supabase
          .from('investimenti_fisici')
          .insert({ nome, categoria, prezzo_acquisto: p, valore_stimato: v, data_acquisto: dataISO })
          .select()
          .single()
      );
      if (inserted) {
        assertOk(await supabase.from('storico_valori_fisici').insert({
          investimento_id: inserted.id, data: dataISO, valore: v
        }));
      }
      onSaved();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-end md:items-center justify-center p-0 md:p-4">
      <form onSubmit={salva} className="bg-zinc-900 border border-zinc-800 rounded-t-3xl md:rounded-3xl p-6 w-full max-w-md space-y-4 max-h-[92vh] overflow-y-auto overscroll-contain pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] md:pb-6 animate-in slide-in-from-bottom">
        <ManigliaFoglio onClose={onClose} />
        <div className="flex justify-between items-center">
          <h3 className="font-bold text-lg">Nuovo asset fisico</h3>
          <button type="button" onClick={onClose} className="p-2.5 -m-2 rounded-xl hover:bg-zinc-800 text-zinc-400" aria-label="Chiudi"><X className="w-5 h-5" /></button>
        </div>
        <input required placeholder="Nome (es. Charizard 151 ITA)" value={nome} onChange={e => setNome(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm" />
        <div>
          <label className="text-xs text-zinc-400">Categoria</label>
          <input list="cat-inv-list" required value={categoria} onChange={e => setCategoria(e.target.value)} placeholder="Es. Carte Pokémon, orologi..." className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm mt-1" />
          <datalist id="cat-inv-list">
            {categorieInv.map(c => <option key={c.id} value={c.nome} />)}
          </datalist>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <input required inputMode="decimal" placeholder="Prezzo acquisto (€)" value={prezzo} onChange={e => setPrezzo(e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm" />
          <input required inputMode="decimal" placeholder="Valore attuale (€)" value={valore} onChange={e => setValore(e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm" />
        </div>
        <input type="date" value={data} onChange={e => setData(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm" />
        <button type="submit" disabled={saving} className="w-full py-3 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold rounded-xl">
          {saving ? 'Salvataggio...' : 'Salva in Collezione'}
        </button>
      </form>
    </div>
  );
}

function EditFisicoModal({ asset, conti = [], categorieInv, nascondiDati, onClose, onSaved, notify }) {
  const [nome, setNome] = useState(asset.nome);
  const [categoria, setCategoria] = useState(asset.categoria);
  const [valore, setValore] = useState(String(asset.valore_stimato));
  const [saving, setSaving] = useState(false);

  // Modalità Vendita
  const [showVendiForm, setShowVendiForm] = useState(false);
  const [prezzoVendita, setPrezzoVendita] = useState(String(asset.valore_stimato || asset.prezzo_acquisto || ''));
  const [contoAccredito, setContoAccredito] = useState(conti[0]?.id || '');
  const [dataVendita, setDataVendita] = useState(() => new Date().toISOString().split('T')[0]);

  async function salva(e) {
    e.preventDefault();
    const nuovoVal = parseDecimal(valore, asset.valore_stimato);
    setSaving(true);
    try {
      assertOk(await supabase.from('investimenti_fisici').update({ nome, categoria, valore_stimato: nuovoVal }).eq('id', asset.id));
      if (nuovoVal !== Number(asset.valore_stimato)) {
        assertOk(await supabase.from('storico_valori_fisici').insert({
          investimento_id: asset.id, data: new Date().toISOString(), valore: nuovoVal
        }));
      }
      notify('Valore aggiornato nello storico!');
      onSaved();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleConfermaVendita(e) {
    e.preventDefault();
    const ricavo = parseDecimal(prezzoVendita, 0);
    if (ricavo <= 0) return notify('Inserisci un prezzo di vendita valido', 'error');

    setSaving(true);
    try {
      // 1. Marca asset come venduto
      assertOk(await supabase.from('investimenti_fisici').update({
        is_venduto: true,
        valore_stimato: 0
      }).eq('id', asset.id));

      // 2. Registra storico valore
      assertOk(await supabase.from('storico_valori_fisici').insert({
        investimento_id: asset.id,
        data: new Date(dataVendita).toISOString(),
        valore: ricavo
      }));

      // 3. Se selezionato conto, accredita il ricavo
      if (contoAccredito && conti.some(x => x.id === contoAccredito)) {
        await registraMovimenti({
          transazioni: [{
            conto_id: contoAccredito,
            importo: ricavo,
            data: new Date(dataVendita).toISOString(),
            nota: `Vendita collezione: ${asset.nome}`
          }]
        });
      }

      notify('Oggetto segnato come venduto e ricavo accreditato!');
      onSaved();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  async function ripristinaInCollezione() {
    if (!confirm('Ripristinare questo oggetto nella collezione attiva?')) return;
    setSaving(true);
    try {
      assertOk(await supabase.from('investimenti_fisici').update({
        is_venduto: false,
        valore_stimato: asset.prezzo_acquisto
      }).eq('id', asset.id));
      notify('Oggetto ripristinato in collezione!');
      onSaved();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  const storico = (asset.storico_valori_fisici || []).slice().sort((a, b) => new Date(b.data) - new Date(a.data));

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-end md:items-center justify-center p-0 md:p-4">
      <div className="bg-zinc-900 border border-zinc-800 rounded-t-3xl md:rounded-3xl p-6 w-full max-w-md space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto overscroll-contain pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] md:pb-6 animate-in slide-in-from-bottom">
        <ManigliaFoglio onClose={onClose} />
        <div className="flex justify-between items-center">
          <div className="flex items-center gap-2">
            <h3 className="font-bold text-lg">Dettaglio asset</h3>
            {asset.is_venduto && (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 font-bold">
                Venduto
              </span>
            )}
          </div>
          <button type="button" onClick={onClose} className="p-2.5 -m-2 rounded-xl hover:bg-zinc-800 text-zinc-400" aria-label="Chiudi"><X className="w-5 h-5" /></button>
        </div>

        {/* Form Vendita Rapida */}
        {showVendiForm ? (
          <form onSubmit={handleConfermaVendita} className="space-y-4 bg-zinc-950 border border-zinc-800 p-4 rounded-2xl">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                <Tag className="w-4 h-4" /> Registra Vendita Oggetto
              </span>
              <button type="button" onClick={() => setShowVendiForm(false)} className="text-xs text-zinc-500 hover:text-zinc-300">
                Annulla
              </button>
            </div>

            <div>
              <label className="text-xs text-zinc-400 block mb-1">Prezzo effettivo di vendita (€)</label>
              <input required inputMode="decimal" value={prezzoVendita} onChange={e => setPrezzoVendita(e.target.value)} className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm font-bold" />
            </div>

            <div>
              <label className="text-xs text-zinc-400 block mb-1">Accredita ricavo su conto</label>
              <select value={contoAccredito} onChange={e => setContoAccredito(e.target.value)} className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-xs">
                <option value="">Nessun accredito automatico</option>
                {conti.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
            </div>

            <div>
              <label className="text-xs text-zinc-400 block mb-1">Data vendita</label>
              <input type="date" value={dataVendita} onChange={e => setDataVendita(e.target.value)} className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-xs" />
            </div>

            <button type="submit" disabled={saving} className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-xs transition">
              {saving ? 'Registrazione...' : 'Conferma Vendita'}
            </button>
          </form>
        ) : (
          <form onSubmit={salva} className="space-y-4">
            <div>
              <label className="text-xs text-zinc-400 block mb-1">Nome</label>
              <input required value={nome} onChange={e => setNome(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm" />
            </div>

            <div>
              <label className="text-xs text-zinc-400 block mb-1">Categoria</label>
              <input list="cat-edit-list" required value={categoria} onChange={e => setCategoria(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm" />
              <datalist id="cat-edit-list">
                {categorieInv.map(c => <option key={c.id} value={c.nome} />)}
              </datalist>
            </div>

            {!asset.is_venduto && (
              <div>
                <label className="text-xs text-zinc-400 block mb-1">Valore attuale stimato (€)</label>
                <input required inputMode="decimal" value={valore} onChange={e => setValore(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-lg font-bold" />
                <p className="text-[11px] text-zinc-500 mt-1">Aggiornando il valore verrà salvato un punto nello storico.</p>
                {(() => {
                  const link = linkPrezzo({ nome, categoria });
                  if (!link) return null;
                  return (
                    <p className="text-[11px] text-zinc-400 mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
                      <span>Cerca prezzo:</span>
                      <a href={link.cardmarket || link.google} target="_blank" rel="noopener noreferrer" className="text-blue-400 underline">{link.cardmarket ? 'Cardmarket' : 'Google'}</a>
                      <a href={link.ebay} target="_blank" rel="noopener noreferrer" className="text-blue-400 underline">eBay venduti</a>
                    </p>
                  );
                })()}
              </div>
            )}

            <div className="flex gap-2">
              {!asset.is_venduto ? (
                <>
                  <button type="submit" disabled={saving} className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-xl text-xs transition">
                    Salva modifiche
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowVendiForm(true)}
                    className="px-3.5 py-2.5 bg-emerald-600/20 text-emerald-400 hover:bg-emerald-600/30 font-semibold rounded-xl text-xs flex items-center gap-1 transition"
                  >
                    <Tag className="w-3.5 h-3.5" /> Vendi
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={ripristinaInCollezione}
                  className="w-full py-2.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-semibold rounded-xl text-xs transition"
                >
                  Ripristina in collezione
                </button>
              )}
            </div>
          </form>
        )}

        {/* Storico Valutazioni */}
        {storico.length > 0 && (
          <div className="border-t border-zinc-800 pt-3">
            <p className="text-xs font-semibold text-zinc-400 mb-2">Storico valutazioni</p>
            <div className="space-y-1.5 max-h-32 overflow-y-auto text-xs">
              {storico.map(s => (
                <div key={s.id} className="flex justify-between text-zinc-300">
                  <span>{formatDateIT(s.data)}</span>
                  <span className="font-semibold">{formatCurrency(s.valore, nascondiDati)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function ProiezioneFisiciModal({ valoreAttuale, spesoAttuale, cagrReale, nascondiDati, onClose }) {
  const calcola = (anni) => {
    const r = cagrReale / 100.0;
    const tot = valoreAttuale * Math.pow(1 + r, anni);
    return { tot, guadagno: tot - spesoAttuale };
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-end md:items-center justify-center p-0 md:p-4">
      <div className="bg-zinc-900 border border-zinc-800 rounded-t-3xl md:rounded-3xl p-6 w-full max-w-md space-y-4 max-h-[92vh] overflow-y-auto overscroll-contain pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] md:pb-6 animate-in slide-in-from-bottom">
        <ManigliaFoglio onClose={onClose} />
        <div className="flex justify-between items-center">
          <h3 className="font-bold text-xl">Apprezzamento collezione</h3>
          <button onClick={onClose} className="p-2.5 -m-2 rounded-xl hover:bg-zinc-800 text-zinc-400" aria-label="Chiudi"><X className="w-5 h-5" /></button>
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
                  <span>Guadagno stimato (esentasse)</span>
                  <span className="font-bold text-emerald-400">{nascondiDati ? '' : '+'}{formatCurrency(d.guadagno, nascondiDati)}</span>
                </div>
                <div className="flex justify-between text-sm font-bold pt-1">
                  <span>Valore collezione</span>
                  <span>{formatCurrency(d.tot, nascondiDati)}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function AddETFModal({ onClose, onSaved, notify }) {
  const [simbolo, setSimbolo] = useState('');
  const [nome, setNome] = useState('');
  const [importo, setImporto] = useState('');
  const [prezzo, setPrezzo] = useState('');
  const [data, setData] = useState(() => new Date().toISOString().split('T')[0]);
  const [saving, setSaving] = useState(false);

  async function salva(e) {
    e.preventDefault();
    const imp = parseDecimal(importo, 0);
    const prz = parseDecimal(prezzo, 0);
    if (imp <= 0 || prz <= 0) return notify('Inserisci importo e prezzo validi', 'error');
    setSaving(true);

    try {
      const etf = assertOk(
        await supabase
          .from('investimenti_finanziari')
          .insert({ simbolo: simbolo.trim().toUpperCase(), nome: nome.trim() })
          .select()
          .single()
      );
      if (etf) {
        assertOk(await supabase.from('movimenti_etf').insert({
          etf_id: etf.id,
          data: new Date(data).toISOString(),
          importo_investito: imp,
          prezzo_eseguito: prz,
          quantita_comprata: imp / prz
        }));
      }
      onSaved();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-end md:items-center justify-center p-0 md:p-4">
      <form onSubmit={salva} className="bg-zinc-900 border border-zinc-800 rounded-t-3xl md:rounded-3xl p-6 w-full max-w-md space-y-4 max-h-[92vh] overflow-y-auto overscroll-contain pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] md:pb-6 animate-in slide-in-from-bottom">
        <ManigliaFoglio onClose={onClose} />
        <div className="flex justify-between items-center">
          <h3 className="font-bold text-lg">Nuovo ETF</h3>
          <button type="button" onClick={onClose} className="p-2.5 -m-2 rounded-xl hover:bg-zinc-800 text-zinc-400" aria-label="Chiudi"><X className="w-5 h-5" /></button>
        </div>
        <input required placeholder="Simbolo Yahoo (es. VWCE.MI)" value={simbolo} onChange={e => setSimbolo(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm uppercase" />
        <input required placeholder="Nome (es. Vanguard All-World)" value={nome} onChange={e => setNome(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm" />
        <div className="grid grid-cols-2 gap-3">
          <input required inputMode="decimal" placeholder="Importo primo lotto (€)" value={importo} onChange={e => setImporto(e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm" />
          <input required inputMode="decimal" placeholder="Prezzo quota (€)" value={prezzo} onChange={e => setPrezzo(e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm" />
        </div>
        <input type="date" value={data} onChange={e => setData(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm" />
        <button type="submit" disabled={saving} className="w-full py-3 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold rounded-xl">
          {saving ? 'Salvataggio...' : 'Salva ETF'}
        </button>
      </form>
    </div>
  );
}

function DettaglioETFModal({ etf, conti = [], valutaLive = 'EUR', prezzoLive = 0, altriETF = [], nascondiDati, onClose, onRefresh, notify }) {
  const [modalita, setModalita] = useState('acquisto'); // 'acquisto' | 'vendita'

  // Input Acquisto
  const [importo, setImporto] = useState('');
  const [prezzo, setPrezzo] = useState('');
  const [data, setData] = useState(() => new Date().toISOString().split('T')[0]);

  // Input Vendita
  const [quoteVendita, setQuoteVendita] = useState('');
  const [prezzoVendita, setPrezzoVendita] = useState(() => (prezzoLive > 0 ? String(Math.round(prezzoLive * 10000) / 10000) : ''));
  const [contoAccredito, setContoAccredito] = useState(conti[0]?.id || '');
  const [nettoDesiderato, setNettoDesiderato] = useState('');
  // Regime amministrato: il broker trattiene il 26% sulla plusvalenza e accredita il netto
  const [tasseTrattenute, setTasseTrattenute] = useState(true);

  const movs = (etf.movimenti_etf || []).slice().sort((a, b) => new Date(b.data) - new Date(a.data));
  const quoteTotali = movs.reduce((s, m) => s + Number(m.quantita_comprata || 0), 0);
  const spesoTotale = movs.reduce((s, m) => s + Number(m.importo_investito || 0), 0);
  const pmcAttuale = quoteTotali > 0 ? spesoTotale / quoteTotali : 0;
  const prezzoSim = parseDecimal(prezzoVendita, 0);
  const posizione = { quote: quoteTotali, pmc: pmcAttuale, prezzo: prezzoSim };
  const simVendita = simulaVendita(posizione, parseDecimal(quoteVendita, 0));
  const nettoRichiesto = parseDecimal(nettoDesiderato, 0);
  const quoteBastano = quotePerNetto(posizione, nettoRichiesto).sufficiente;
  const confrontoETF = nettoRichiesto > 0 && altriETF.length > 0
    ? confrontaVenditaPerNetto([{ id: etf.id, simbolo: etf.simbolo, ...posizione }, ...altriETF], nettoRichiesto)
    : [];

  function impostaNetto(valore) {
    setNettoDesiderato(valore);
    const n = parseDecimal(valore, 0);
    if (!(n > 0) || !(prezzoSim > 0)) return;
    const { quote } = quotePerNetto(posizione, n);
    if (quote > 0) setQuoteVendita(String(quote));
  }

  async function aggiungiLotto(e) {
    e.preventDefault();
    const imp = parseDecimal(importo, 0);
    const prz = parseDecimal(prezzo, 0);
    if (imp <= 0 || prz <= 0) return notify('Importo e prezzo devono essere maggiori di zero', 'error');
    try {
      assertOk(await supabase.from('movimenti_etf').insert({
        etf_id: etf.id,
        data: new Date(data).toISOString(),
        importo_investito: imp,
        prezzo_eseguito: prz,
        quantita_comprata: imp / prz
      }));
      setImporto('');
      setPrezzo('');
      notify('Lotto PAC registrato!');
      onRefresh();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function disinvesti(e) {
    e.preventDefault();
    const qVendute = parseDecimal(quoteVendita, 0);
    const prz = parseDecimal(prezzoVendita, 0);
    if (qVendute <= 0 || qVendute > quoteTotali) {
      return notify(`Quote non valide (disponibili: ${quoteTotali.toFixed(4)})`, 'error');
    }
    if (prz <= 0) return notify('Inserisci un prezzo di vendita valido', 'error');

    const ricavo = qVendute * prz;
    // Il capitale versato si riduce del COSTO delle quote vendute (al PMC), non del ricavo:
    // altrimenti dopo una vendita in guadagno PMC e plusvalenza latente risultano falsati.
    const pmc = quoteTotali > 0 ? spesoTotale / quoteTotali : prz;
    const costoQuoteVendute = Math.round(qVendute * pmc * 100) / 100;

    try {
      // Lotto di vendita + accredito sul conto in un'unica operazione atomica
      const accredita = contoAccredito && conti.some(x => x.id === contoAccredito);
      const sim = simulaVendita({ quote: quoteTotali, pmc, prezzo: prz }, qVendute);
      const trattieni = tasseTrattenute && sim.tasse > 0;
      await registraMovimenti({
        transazioni: accredita ? [{
          conto_id: contoAccredito,
          importo: trattieni ? sim.netto : Math.round(ricavo * 100) / 100,
          data: new Date(data).toISOString(),
          nota: `Disinvestimento ETF ${etf.simbolo} (${qVendute.toFixed(4)} quote)${trattieni ? ` · tasse stimate ${sim.tasse.toFixed(2)} €` : ''}`
        }] : [],
        movimentiEtf: [{
          etf_id: etf.id,
          data: new Date(data).toISOString(),
          importo_investito: -costoQuoteVendute,
          prezzo_eseguito: prz,
          quantita_comprata: -qVendute
        }]
      });

      setQuoteVendita('');
      setNettoDesiderato('');
      notify('Vendita ETF registrata!');
      onRefresh();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-end md:items-center justify-center p-0 md:p-4">
      <div className="bg-zinc-900 border border-zinc-800 rounded-t-3xl md:rounded-3xl p-6 w-full max-w-lg space-y-5 max-h-[92vh] overflow-y-auto overscroll-contain pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] md:pb-6 animate-in slide-in-from-bottom">
        <ManigliaFoglio onClose={onClose} />
        <div className="flex justify-between items-center">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-bold text-xl">{etf.simbolo}</h3>
              {valutaLive !== 'EUR' && (
                <span
                  className="text-xs px-2 py-0.5 rounded bg-amber-500/20 text-amber-400 font-bold"
                  title="Quotato in valuta estera: prezzi e valori sono convertiti in € al cambio live"
                >
                  {valutaLive} → €
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-400">{etf.nome}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={async () => {
                if (!confirm(`Eliminare l'intero ETF ${etf.simbolo}?`)) return;
                try {
                  assertOk(await supabase.from('investimenti_finanziari').delete().eq('id', etf.id));
                  onClose();
                  onRefresh();
                } catch (err) {
                  notify(err.message, 'error');
                }
              }}
              className="p-2 rounded-lg bg-red-500/15 text-red-400 text-xs"
              title="Elimina ETF"
            >
              <Trash2 className="w-4 h-4" />
            </button>
            <button onClick={onClose} className="p-2 rounded-lg bg-zinc-800 text-zinc-400"><X className="w-5 h-5" /></button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 bg-zinc-950 border border-zinc-800 rounded-2xl p-4 text-sm">
          <div>
            <p className="text-zinc-400 text-xs">Quote nette accumulate</p>
            <p className="font-bold text-lg">{nascondiDati ? '****' : quoteTotali.toFixed(4)}</p>
          </div>
          <div className="text-right">
            <p className="text-zinc-400 text-xs">Capitale versato netto</p>
            <p className="font-bold text-lg">{formatCurrency(spesoTotale, nascondiDati)}</p>
          </div>
        </div>

        <Suspense fallback={<div className="h-64 rounded-2xl bg-zinc-950/60 border border-zinc-800 animate-pulse" />}>
          <GraficoStoricoETF
            simbolo={etf.simbolo}
            movimenti={etf.movimenti_etf || []}
            pmc={quoteTotali > 0 ? spesoTotale / quoteTotali : 0}
            nascondiDati={nascondiDati}
          />
        </Suspense>

        {/* Toggle Operazione: Acquisto vs Vendita */}
        <div className="grid grid-cols-2 bg-zinc-950 border border-zinc-800 p-1 rounded-xl text-xs font-semibold">
          <button
            type="button"
            onClick={() => setModalita('acquisto')}
            className={`py-2 rounded-lg transition ${modalita === 'acquisto' ? 'bg-blue-600 text-white shadow' : 'text-zinc-400'}`}
          >
            + Acquisto (Lotto PAC)
          </button>
          <button
            type="button"
            onClick={() => setModalita('vendita')}
            className={`py-2 rounded-lg transition ${modalita === 'vendita' ? 'bg-red-600 text-white shadow' : 'text-zinc-400'}`}
          >
            - Vendita (Disinvesti)
          </button>
        </div>

        {modalita === 'acquisto' ? (
          <form onSubmit={aggiungiLotto} className="space-y-3 bg-zinc-950/60 border border-zinc-800 rounded-2xl p-4">
            <p className="text-xs font-bold text-zinc-300">Aggiungi nuovo lotto PAC</p>
            <div className="grid grid-cols-3 gap-2">
              <input required inputMode="decimal" placeholder="Importo €" value={importo} onChange={e => setImporto(e.target.value)} className="bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-xs" />
              <input required inputMode="decimal" placeholder="Prezzo €" value={prezzo} onChange={e => setPrezzo(e.target.value)} className="bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-xs" />
              <input type="date" value={data} onChange={e => setData(e.target.value)} className="bg-zinc-900 border border-zinc-800 rounded-xl px-2 py-2 text-xs" />
            </div>
            <button type="submit" className="w-full py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold">+ Registra lotto</button>
          </form>
        ) : (
          <form onSubmit={disinvesti} className="space-y-3 bg-zinc-950/60 border border-zinc-800 rounded-2xl p-4">
            <p className="text-xs font-bold text-red-400">Registra disinvestimento / vendita</p>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] text-zinc-400 block mb-0.5">Quote da Vendere (Max: {quoteTotali.toFixed(4)})</label>
                <input
                  required
                  inputMode="decimal"
                  placeholder="0.0000"
                  value={quoteVendita}
                  onChange={e => setQuoteVendita(e.target.value)}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="text-[10px] text-zinc-400 block mb-0.5">Prezzo eseguito (€)</label>
                <input
                  required
                  inputMode="decimal"
                  placeholder="Prezzo per quota"
                  value={prezzoVendita}
                  onChange={e => setPrezzoVendita(e.target.value)}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] text-zinc-400 block mb-0.5">Accredita ricavo su conto</label>
                <select value={contoAccredito} onChange={e => setContoAccredito(e.target.value)} className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-2.5 py-2 text-xs">
                  <option value="">Nessun accredito conto</option>
                  {conti.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
              </div>
              <div>
                <label className="text-[10px] text-zinc-400 block mb-0.5">Data esecuzione</label>
                <input type="date" value={data} onChange={e => setData(e.target.value)} className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-2 py-2 text-xs" />
              </div>
            </div>

            <div>
              <label className="text-[10px] text-zinc-400 block mb-0.5">Oppure: voglio incassare netti (€)</label>
              <input
                inputMode="decimal"
                placeholder="Calcola le quote da vendere"
                value={nettoDesiderato}
                onChange={e => impostaNetto(e.target.value)}
                className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-xs"
              />
              {nettoRichiesto > 0 && prezzoSim > 0 && !quoteBastano && (
                <p className="text-[10px] text-amber-400 mt-1">
                  Le quote di {etf.simbolo} non bastano: vendendole tutte incassi {formatCurrency(simulaVendita(posizione, quoteTotali).netto, nascondiDati)} netti.
                </p>
              )}
            </div>

            {simVendita.quote > 0 && prezzoSim > 0 && (
              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3 text-xs space-y-1">
                <div className="flex justify-between"><span className="text-zinc-400">Ricavo lordo</span><span>{formatCurrency(simVendita.lordo, nascondiDati)}</span></div>
                <div className="flex justify-between"><span className="text-zinc-400">Costo al PMC ({formatCurrency(pmcAttuale, nascondiDati)})</span><span>{formatCurrency(simVendita.costo, nascondiDati)}</span></div>
                <div className="flex justify-between">
                  <span className="text-zinc-400">{simVendita.plusvalenza >= 0 ? 'Plusvalenza' : 'Minusvalenza'}</span>
                  <span className={simVendita.plusvalenza >= 0 ? 'text-emerald-400' : 'text-red-400'}>{formatCurrency(simVendita.plusvalenza, nascondiDati)}</span>
                </div>
                <div className="flex justify-between"><span className="text-zinc-400">Tasse stimate (26%)</span><span className="text-red-400">{formatCurrency(-simVendita.tasse, nascondiDati)}</span></div>
                <div className="flex justify-between pt-1 border-t border-zinc-800 font-bold"><span>Netto stimato</span><span className="text-white">{formatCurrency(simVendita.netto, nascondiDati)}</span></div>
                {simVendita.plusvalenza < 0 && (
                  <p className="text-[10px] text-zinc-500 pt-1">
                    Niente tasse. La minusvalenza di un ETF non si compensa con i guadagni di altri ETF, solo con plusvalenze su azioni, ETC o certificati entro 4 anni.
                  </p>
                )}
              </div>
            )}

            {confrontoETF.length > 1 && (
              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3 text-xs space-y-1.5">
                <p className="text-zinc-300 font-semibold">Per incassare {formatCurrency(nettoRichiesto, nascondiDati)} netti vendendo da…</p>
                {confrontoETF.map((r, i) => (
                  <div key={r.id} className="flex justify-between gap-2">
                    <span className={r.id === etf.id ? 'text-white font-semibold' : 'text-zinc-400'}>
                      {i === 0 && r.sufficiente ? '★ ' : ''}{r.simbolo}{r.sufficiente ? '' : ' (quote insufficienti)'}
                    </span>
                    <span className={r.tasse > 0 ? 'text-red-400' : 'text-emerald-400'}>tasse {formatCurrency(r.tasse, nascondiDati)}</span>
                  </div>
                ))}
                <p className="text-[10px] text-zinc-500">★ = meno tasse. Vendere da un ETF cambia i pesi del portafoglio: controlla il ribilanciamento.</p>
              </div>
            )}

            <label className="flex items-start gap-2 text-[11px] text-zinc-400">
              <input type="checkbox" checked={tasseTrattenute} onChange={e => setTasseTrattenute(e.target.checked)} className="mt-0.5" />
              <span>
                Il broker trattiene le tasse (regime amministrato): sul conto accredito il netto stimato. Se l'ETF contiene titoli di Stato le tasse reali sono un po' più basse: fa fede il fissato bollato.
              </span>
            </label>

            <button type="submit" className="w-full py-2 bg-red-600 hover:bg-red-500 text-white rounded-xl text-xs font-bold transition">
              - Registra Vendita
            </button>
          </form>
        )}

        <div className="space-y-2">
          <p className="text-xs font-bold text-zinc-400">Storico Lotti & Vendite ({movs.length})</p>
          <div className="divide-y divide-zinc-800 bg-zinc-950 border border-zinc-800 rounded-2xl max-h-48 overflow-y-auto">
            {movs.map(lotto => {
              const isVendita = Number(lotto.quantita_comprata) < 0;
              return (
                <div key={lotto.id} className="p-3 flex justify-between items-center text-xs">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <p className="font-semibold">{formatDateIT(lotto.data)}</p>
                      <span className={`text-[10px] px-1.5 py-0.2 rounded font-bold ${
                        isVendita ? 'bg-red-500/20 text-red-400' : 'bg-emerald-500/20 text-emerald-400'
                      }`}>
                        {isVendita ? 'Vendita' : 'Acquisto'}
                      </span>
                    </div>
                    <p className="text-zinc-400">Prezzo: {formatCurrency(lotto.prezzo_eseguito, nascondiDati)}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <p className={`font-bold ${isVendita ? 'text-red-400' : 'text-emerald-400'}`}>
                        {nascondiDati ? '****' : `${isVendita ? '' : '+'}${Number(lotto.quantita_comprata).toFixed(4)}`}
                      </p>
                      <p className="text-zinc-400">
                        {formatCurrency(
                          isVendita
                            ? Math.abs(Number(lotto.quantita_comprata) * Number(lotto.prezzo_eseguito))
                            : Math.abs(Number(lotto.importo_investito)),
                          nascondiDati
                        )}
                      </p>
                    </div>
                    <button
                      aria-label="Elimina movimento"
                      onClick={async () => {
                        if (!confirm(`Eliminare il movimento del ${formatDateIT(lotto.data)}?`)) return;
                        try {
                          assertOk(await supabase.from('movimenti_etf').delete().eq('id', lotto.id));
                          onRefresh();
                        } catch (err) {
                          notify(err.message, 'error');
                        }
                      }}
                      className="text-zinc-500 hover:text-red-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

function ProiezioneETFModal({ capitaleAttuale, pacAttuale, cagrReale, nascondiDati, onClose }) {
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
    <div className="fixed inset-0 z-50 bg-black/75 flex items-end md:items-center justify-center p-0 md:p-4">
      <div className="bg-zinc-900 border border-zinc-800 rounded-t-3xl md:rounded-3xl p-6 w-full max-w-md space-y-4 max-h-[92vh] overflow-y-auto overscroll-contain pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] md:pb-6 animate-in slide-in-from-bottom">
        <ManigliaFoglio onClose={onClose} />
        <div className="flex justify-between items-center">
          <h3 className="font-bold text-xl">Il tuo futuro (ETF)</h3>
          <button onClick={onClose} className="p-2.5 -m-2 rounded-xl hover:bg-zinc-800 text-zinc-400" aria-label="Chiudi"><X className="w-5 h-5" /></button>
        </div>
        <p className="text-xs text-zinc-400">
          Versando <strong className="text-white">{nascondiDati ? '****' : pacAttuale.toFixed(0)} € / mese</strong> con il tuo storico del <strong className="text-white">{cagrReale.toFixed(1)}%</strong> annuo (al netto del 26% di tasse):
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
                  <span>Capitale versato</span>
                  <span>{formatCurrency(d.versato, nascondiDati)}</span>
                </div>
                <div className="flex justify-between text-zinc-400">
                  <span>Guadagno netto (dopo tasse 26%)</span>
                  <span className="font-bold text-emerald-400">{nascondiDati ? '' : '+'}{formatCurrency(d.guadagno, nascondiDati)}</span>
                </div>
                <div className="flex justify-between text-sm font-bold pt-1 text-white">
                  <span>Totale in tasca</span>
                  <span>{formatCurrency(d.netto, nascondiDati)}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function SimulatoreFIREModal({ capitaleAttuale, pacAttuale, rendimentoIniziale, nascondiDati, onClose }) {
  const [pac, setPac] = useState(String(Math.round(pacAttuale)));
  const [anni, setAnni] = useState(20);
  const [rendimento, setRendimento] = useState(Number(rendimentoIniziale.toFixed(1)));

  const r = rendimento / 100.0;
  const n = 12.0;
  const pmt = parseDecimal(pac, 0);
  const fvCap = capitaleAttuale * Math.pow(1 + r / n, n * anni);
  const fvPac = r === 0 ? pmt * n * anni : pmt * (Math.pow(1 + r / n, n * anni) - 1) / (r / n);
  const lordo = fvCap + fvPac;
  const versato = capitaleAttuale + pmt * n * anni;
  const tasse = Math.max(0, lordo - versato) * 0.26;
  const netto = lordo - tasse;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-end md:items-center justify-center p-0 md:p-4">
      <div className="bg-zinc-900 border border-zinc-800 rounded-t-3xl md:rounded-3xl p-6 w-full max-w-md space-y-5 max-h-[92vh] overflow-y-auto overscroll-contain pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] md:pb-6 animate-in slide-in-from-bottom">
        <ManigliaFoglio onClose={onClose} />
        <div className="flex justify-between items-center">
          <h3 className="font-bold text-xl">Simulatore libero 🔮</h3>
          <button onClick={onClose} className="p-2.5 -m-2 rounded-xl hover:bg-zinc-800 text-zinc-400" aria-label="Chiudi"><X className="w-5 h-5" /></button>
        </div>

        <div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-5 text-center space-y-3">
          <p className="text-xs text-zinc-400">Capitale netto stimato</p>
          <p className="cifra text-4xl font-bold text-emerald-400">{formatCurrency(netto, nascondiDati)}</p>
          <div className="border-t border-zinc-800 pt-3 flex justify-between text-xs">
            <div className="text-left">
              <p className="text-zinc-500">Soldi versati</p>
              <p className="font-bold">{formatCurrency(versato, nascondiDati)}</p>
            </div>
            <div className="text-right">
              <p className="text-zinc-500">Tasse (26%)</p>
              <p className="font-bold text-red-400">{nascondiDati ? '' : '-'}{formatCurrency(tasse, nascondiDati)}</p>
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
              <span>Orizzonte temporale</span>
              <span className="font-bold text-purple-400">{anni} Anni</span>
            </div>
            <input type="range" min={5} max={40} step={1} value={anni} onChange={e => setAnni(Number(e.target.value))} className="w-full accent-purple-500" />
          </div>

          <div>
            <div className="flex justify-between text-sm mb-1">
              <span>Rendimento annuo atteso</span>
              <span className="font-bold text-blue-400">{rendimento.toFixed(1)} %</span>
            </div>
            <input type="range" min={1} max={15} step={0.1} value={rendimento} onChange={e => setRendimento(Number(e.target.value))} className="w-full accent-blue-500" />
          </div>
        </div>
      </div>
    </div>
  );
}

function AddObiettivoModal({ onClose, onSaved, notify }) {
  const [nome, setNome] = useState('');
  const [target, setTarget] = useState('');
  const [saving, setSaving] = useState(false);

  async function salva(e) {
    e.preventDefault();
    const t = parseDecimal(target, 0);
    if (!nome.trim() || t <= 0) return notify('Inserisci nome e target validi', 'error');
    setSaving(true);
    try {
      assertOk(await supabase.from('obiettivi').insert({ nome: nome.trim(), importo_target: t, importo_attuale: 0 }));
      onSaved();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-end md:items-center justify-center p-0 md:p-4">
      <form onSubmit={salva} className="bg-zinc-900 border border-zinc-800 rounded-t-3xl md:rounded-3xl p-6 w-full max-w-sm space-y-4 max-h-[92vh] overflow-y-auto overscroll-contain pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] md:pb-6 animate-in slide-in-from-bottom">
        <ManigliaFoglio onClose={onClose} />
        <div className="flex justify-between items-center">
          <h3 className="font-bold text-lg">Nuovo obiettivo</h3>
          <button type="button" onClick={onClose} className="p-2.5 -m-2 rounded-xl hover:bg-zinc-800 text-zinc-400" aria-label="Chiudi"><X className="w-5 h-5" /></button>
        </div>
        <input required placeholder="Nome (es. Fondo emergenza, viaggio)" value={nome} onChange={e => setNome(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm" />
        <input required inputMode="decimal" placeholder="Importo target (€)" value={target} onChange={e => setTarget(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm" />
        <button type="submit" disabled={saving} className="w-full py-3 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold rounded-xl">
          {saving ? 'Creazione...' : 'Crea Obiettivo'}
        </button>
      </form>
    </div>
  );
}


function EditObiettivoModal({ ob, onClose, onSaved, notify }) {
  const [nome, setNome] = useState(ob.nome);
  const [target, setTarget] = useState(String(ob.importo_target));
  const [attuale, setAttuale] = useState(String(ob.importo_attuale ?? 0));
  const [saving, setSaving] = useState(false);

  async function salva(e) {
    e.preventDefault();
    const t = parseDecimal(target, 0);
    if (!nome.trim() || t <= 0) return notify('Inserisci nome e target validi', 'error');
    setSaving(true);
    try {
      // (la tabella obiettivi non ha una colonna data_scadenza: inviarla faceva fallire l'update)
      assertOk(await supabase.from('obiettivi').update({
        nome: nome.trim(),
        importo_target: t,
        importo_attuale: Math.max(0, parseDecimal(attuale, Number(ob.importo_attuale) || 0))
      }).eq('id', ob.id));
      onSaved();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-end md:items-center justify-center p-0 md:p-4">
      <form onSubmit={salva} className="bg-zinc-900 border border-zinc-800 rounded-t-3xl md:rounded-3xl p-6 w-full max-w-sm space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto overscroll-contain pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] md:pb-6 animate-in slide-in-from-bottom">
        <ManigliaFoglio onClose={onClose} />
        <div className="flex justify-between items-center border-b border-zinc-800 pb-3">
          <h3 className="font-bold text-lg">Modifica obiettivo</h3>
          <button type="button" onClick={onClose} className="p-2.5 -m-2 rounded-xl hover:bg-zinc-800 text-zinc-400" aria-label="Chiudi"><X className="w-5 h-5" /></button>
        </div>

        <div>
          <label className="text-xs text-zinc-400 block mb-1">Nome obiettivo</label>
          <input required value={nome} onChange={e => setNome(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm" />
        </div>

        <div>
          <label className="text-xs text-zinc-400 block mb-1">Importo target (€)</label>
          <input required inputMode="decimal" value={target} onChange={e => setTarget(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm font-bold" />
        </div>

        <div>
          <label className="text-xs text-zinc-400 block mb-1">Importo già accantonato (€)</label>
          <input inputMode="decimal" value={attuale} onChange={e => setAttuale(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm" />
        </div>

        <div className="flex gap-2 pt-2">
          <button type="button" onClick={onClose} className="flex-1 py-2.5 rounded-xl border border-zinc-800 text-zinc-300 font-semibold text-xs">
            Annulla
          </button>
          <button type="submit" disabled={saving} className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold rounded-xl text-xs shadow-lg shadow-blue-600/25">
            {saving ? 'Salvataggio...' : 'Salva Modifiche'}
          </button>
        </div>
      </form>
    </div>
  );
}
