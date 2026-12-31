import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Calendar, TrendingUp, X, BarChart3, PieChart as PieIcon, Target, Printer, Compass,
  LineChart as LineIcon, HeartPulse, Repeat
} from 'lucide-react';
import { formatCurrency } from '../utils/format';
import { importoMensile, meseCorrenteYM } from '../utils/date';
import { generaCheckupFinanziarioAI, getUltimoCheckupAI } from '../utils/aiAdvisor';
import { salvaImpostazione } from '../utils/impostazioni';
import ManigliaFoglio from './ManigliaFoglio';
import PropostaBudgetModal from './PropostaBudgetModal';
import BadgeCategoria from './BadgeCategoria';
import { coloreCategoria } from '../utils/aspetto';
import { allineaRiporto, CHIAVE_RIPORTO, conRiporto, leggiRiporto } from '../utils/budget';
import { rataMutuoPersonale } from '../utils/cointestato';
import NotaQuotaCointestato from './NotaQuotaCointestato';
import { ModalImpostaBudget } from './statistiche/ModalImpostaBudget';
import { VistaCategorie } from './statistiche/VistaCategorie';
import { VistaFlusso } from './statistiche/VistaFlusso';
import { VistaPatrimonio } from './statistiche/VistaPatrimonio';
import { VistaBudget } from './statistiche/VistaBudget';
import { Vista503020 } from './statistiche/Vista503020';
import { VistaRiepilogo } from './statistiche/VistaRiepilogo';
import { VistaAbbonamenti } from './statistiche/VistaAbbonamenti';
import Pannello from './Pannello';

// Costanti fuori dal componente: stabili tra i render (dipendenze dei useMemo complete)

export default function StatisticheTab({ transazioni, conti, categorie, speseRicorrenti = [], patrimonioNetto = 0, valoreFisici = 0, valoreETF = 0, bollette = [], obiettivi = [], nascondiDati, notify, onApriReport, onApriSettimana, vistaIniziale = 'categorie' }) {
  // Vista principale: 'categorie' | 'cashflow' | 'patrimonio' | 'budget' | '503020' | 'abbonamenti' | 'riepilogo'
  // (vistaIniziale serve all'anteprima per fotografare ogni vista; App non la passa)
  const [sezioneAttiva, setSezioneAttiva] = useState(vistaIniziale);
  // La linguetta attiva resta sempre in vista: le ultime sono fuori schermo su iPhone
  const barraViste = useRef(null);
  useEffect(() => {
    const barra = barraViste.current;
    const attiva = barra?.querySelector('[aria-pressed="true"]');
    if (!attiva) return;
    const b = barra.getBoundingClientRect();
    const a = attiva.getBoundingClientRect();
    barra.scrollLeft += a.left - b.left - (b.width - a.width) / 2;
  }, [sezioneAttiva]);

  // Filtri vista Categorie
  const [tipoStatistica, setTipoStatistica] = useState(0); // 0 = Uscite, 1 = Entrate
  const [periodoFiltro, setPeriodoFiltro] = useState(0); // 0 = Mese, 1 = Anno, 2 = Tutto
  const [contoFiltro, setContoFiltro] = useState('');
  const [dettaglioCat, setDettaglioCat] = useState(null);
  const [aiCheckup, setAiCheckup] = useState(() => getUltimoCheckupAI());
  const [loadingAI, setLoadingAI] = useState(false);
  const [pilastroDettaglio, setPilastroDettaglio] = useState(null);

  async function eseguiCheckupAI() {
    setLoadingAI(true);
    try {
      const stipendioConfigurato = parseFloat(localStorage.getItem('finance_app_monthly_salary')) || 2180;
      let mutuoCfg = {};
      try {
        mutuoCfg = JSON.parse(localStorage.getItem('finance_app_mutuo_config') || '{}');
      } catch {}

      const res = await generaCheckupFinanziarioAI({
        transazioni,
        conti,
        categorie,
        speseRicorrenti,
        patrimonioNetto,
        valoreFisici,
        valoreETF,
        stipendioNetto: stipendioConfigurato,
        mutuoConfig: mutuoCfg,
        bollette
      });

      setAiCheckup(res);
      if (notify) notify('Checkup AI completato');
    } catch (err) {
      console.error(err);
      if (notify) notify(err.message || 'Errore durante il checkup AI', 'error');
    } finally {
      setLoadingAI(false);
    }
  }

  // Filtri vista Cash Flow
  const [mesiCashFlow, setMesiCashFlow] = useState(6); // 6 o 12 mesi

  // Gestione Budget (salvati per utente in localStorage)
  const [budgetMap, setBudgetMap] = useState(() => {
    try {
      const saved = localStorage.getItem('finance_app_budget_categorie');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });
  const [riporto, setRiporto] = useState(() => leggiRiporto());
  const [modalBudgetCat, setModalBudgetCat] = useState(null); // { id, nome, budgetAttuale }
  const [showProposta, setShowProposta] = useState(false); // pannello "Proponi budget"

  useEffect(() => {
    // Un budget vuoto mai salvato non va scritto: sovrascriverebbe quello sincronizzato da un altro dispositivo
    if (Object.keys(budgetMap).length === 0 && localStorage.getItem('finance_app_budget_categorie') === null) return;
    salvaImpostazione('finance_app_budget_categorie', JSON.stringify(budgetMap));
    // Il limite può cambiare anche da "Proponi budget": il riporto ne tiene conto da questo mese
    setRiporto(prev => allineaRiporto(prev, budgetMap, meseCorrenteYM()));
  }, [budgetMap]);

  useEffect(() => {
    if (Object.keys(riporto).length === 0 && localStorage.getItem(CHIAVE_RIPORTO) === null) return;
    salvaImpostazione(CHIAVE_RIPORTO, JSON.stringify(riporto));
  }, [riporto]);

  const mappaCat = useMemo(() => Object.fromEntries(categorie.map(c => [c.id, c])), [categorie]);

  // Dati per grafico a torta Categorie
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

      // Per id (non per nome): due categorie omonime restano distinte
      riepilogo[tx.categoria_id] = (riepilogo[tx.categoria_id] || 0) + Math.abs(Number(tx.importo));
    }

    // Stesso colore e icona della categoria in tutta l'app (griglia di scelta, movimenti, report)
    return Object.entries(riepilogo)
      .sort((a, b) => b[1] - a[1])
      .map(([id, value]) => {
        const categoria = mappaCat[id];
        return { id, name: categoria.nome, categoria, value, color: coloreCategoria(categoria) };
      });
  }, [transazioni, mappaCat, contoFiltro, tipoStatistica, periodoFiltro]);

  const totaleFiltro = datiPerGrafico.reduce((s, i) => s + i.value, 0);

  // Indice di Salute Finanziaria (Health Score 0-100) trasparente, oggettivo e senza fragilità euristiche
  const healthScore = useMemo(() => {
    let score = 0;
    const checks = [];

    const stipendioConfigurato = parseFloat(localStorage.getItem('finance_app_monthly_salary')) || 2180;
    const redditoNetto = stipendioConfigurato > 0 ? stipendioConfigurato : 2180;
    // Rata letta dal calcolatore mutuo (tab Conti), così resta allineata se cambia
    let mutuoRata = 567.50;
    try {
      const cfg = JSON.parse(localStorage.getItem('finance_app_mutuo_config') || '{}');
      const r = parseFloat(String(cfg.rataAttuale ?? '').replace(',', '.'));
      if (r > 0) mutuoRata = r;
    } catch {}
    // Mutuo diviso con il/la partner: conta la tua parte della rata
    mutuoRata = rataMutuoPersonale() ?? mutuoRata;
    const saldoLiquidoTotale = conti.reduce((s, c) => s + Number(c.saldo_iniziale || 0), 0);

    // 1. Sostenibilità Debito (Debt-to-Income): Rata mutuo / Reddito netto contrattuale (2.180 €)
    const dti = (mutuoRata / redditoNetto) * 100;
    if (dti <= 30) {
      score += 25;
      checks.push({ label: 'Sostenibilità del mutuo', status: 'Ottimo', desc: `Rata al ${dti.toFixed(0)}% del reddito netto (${formatCurrency(mutuoRata)} / ${formatCurrency(redditoNetto)})`, ok: true });
    } else if (dti <= 40) {
      score += 15;
      checks.push({ label: 'Sostenibilità del mutuo', status: 'Sostenibile', desc: `Rata al ${dti.toFixed(0)}% del reddito (sotto controllo)`, ok: true });
    } else {
      score += 5;
      checks.push({ label: 'Sostenibilità del mutuo', status: 'Elevato', desc: `Rata al ${dti.toFixed(0)}% del reddito`, ok: false });
    }

    // 2. Fondo di Emergenza: Liquidità bancaria / Spesa mensile ordinaria stimata (~1.600 €)
    // Formula certa: costi fissi contrattuali (1.153 €) + spese ordinarie (~450 €) = 1.600 €
    // Stima dai dati reali: media delle uscite degli ultimi 3 mesi completi (fallback 1.600 €)
    const oggiHS = new Date();
    const ultimi3 = [1, 2, 3].map(k => meseCorrenteYM(new Date(oggiHS.getFullYear(), oggiHS.getMonth() - k, 1)));
    const uscitePerMese = Object.fromEntries(ultimi3.map(ym => [ym, 0]));
    for (const t of transazioni) {
      if (!t.categoria_id || !t.data) continue;
      const ym = t.data.substring(0, 7);
      const imp = Number(t.importo || 0);
      if (imp < 0 && ym in uscitePerMese) uscitePerMese[ym] += -imp;
    }
    const mesiConDati = Object.values(uscitePerMese).filter(v => v > 0);
    const spesaMensileStimata = mesiConDati.length > 0
      ? mesiConDati.reduce((a, b) => a + b, 0) / mesiConDati.length
      : 1600;
    const mesiCuscinetto = Math.max(1, saldoLiquidoTotale / spesaMensileStimata);
    if (mesiCuscinetto >= 6) {
      score += 25;
      checks.push({ label: 'Fondo di emergenza', status: 'Eccellente', desc: `Copertura per ${mesiCuscinetto.toFixed(1).replace('.', ',')} mesi (${formatCurrency(saldoLiquidoTotale)} su ~${formatCurrency(spesaMensileStimata)}/mese)`, ok: true });
    } else if (mesiCuscinetto >= 3) {
      score += 15;
      checks.push({ label: 'Fondo di emergenza', status: 'Buono', desc: `Copertura per ${mesiCuscinetto.toFixed(1).replace('.', ',')} mesi di spese`, ok: true });
    } else {
      score += 8;
      checks.push({ label: 'Fondo di emergenza', status: 'Da rafforzare', desc: `Copertura per ${mesiCuscinetto.toFixed(1).replace('.', ',')} mesi`, ok: false });
    }

    // 3. Tasso di Risparmio Strutturale: Quota PAC ETF mensile (425 €) + Risparmio medio
    // Versare 425€ su 2.180€ garantisce un saving rate strutturale minimo del 19.5%
    const pacMensile = (speseRicorrenti || [])
      .filter(s => s.etf_collegato_id)
      .reduce((tot, s) => tot + importoMensile(s), 0) || 425;
    const savingRateStrutturale = Math.round(((pacMensile + 100) / redditoNetto) * 100);
    if (savingRateStrutturale >= 20) {
      score += 25;
      checks.push({ label: 'Tasso di risparmio', status: 'Superiore al Target', desc: `Accantoni oltre il ${savingRateStrutturale}% del reddito (${formatCurrency(pacMensile)}/mese in PAC ETF)`, ok: true });
    } else {
      score += 15;
      checks.push({ label: 'Tasso di risparmio', status: 'Soddisfacente', desc: `Accantoni circa il ${savingRateStrutturale}% del reddito`, ok: true });
    }

    // 4. Diversificazione Patrimonio: Quota Investita (ETF + Collezione) vs Liquidità Conti
    const totPat = Math.max(1, patrimonioNetto);
    const quotaInvestita = ((Number(valoreFisici || 0) + Number(valoreETF || 0)) / totPat) * 100;
    if (quotaInvestita >= 20 && quotaInvestita <= 75) {
      score += 25;
      checks.push({ label: 'Diversificazione del patrimonio', status: 'Bilanciato', desc: `${quotaInvestita.toFixed(0)}% allocato in investimenti e collezioni (ottimo equilibrio)`, ok: true });
    } else if (quotaInvestita > 75) {
      score += 18;
      checks.push({ label: 'Diversificazione del patrimonio', status: 'Molto esposto', desc: `${quotaInvestita.toFixed(0)}% investito (alta esposizione)`, ok: true });
    } else {
      score += 12;
      checks.push({ label: 'Diversificazione del patrimonio', status: 'Molta liquidità', desc: `${quotaInvestita.toFixed(0)}% investito, molta liquidità ferma`, ok: false });
    }

    const giudizio = score >= 85 ? 'Eccellente (A+)' : score >= 70 ? 'Molto Solido (A)' : score >= 55 ? 'Buono (B)' : 'Migliorabile (C)';
    return { score, giudizio, checks };
  }, [conti, transazioni, speseRicorrenti, patrimonioNetto, valoreFisici, valoreETF]);
  const punteggio = aiCheckup ? aiCheckup.score : healthScore.score;

  function salvaBudget(catId, nuovoBudget, riporta) {
    setRiporto(prev => conRiporto(prev, catId, riporta, nuovoBudget, meseCorrenteYM()));
    setBudgetMap(prev => {
      const next = { ...prev };
      if (nuovoBudget > 0) {
        next[catId] = nuovoBudget;
      } else {
        delete next[catId];
      }
      return next;
    });
    setModalBudgetCat(null);
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="titolo-grande">Analisi</h2>
        <button
          type="button"
          onClick={() => window.print()}
          className="no-print py-2 px-3.5 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 rounded-xl text-xs font-semibold text-zinc-300 hover:text-white flex items-center gap-1.5 shadow transition"
          title="Stampa o salva report in PDF"
        >
          <Printer className="w-3.5 h-3.5 text-blue-400" />
          <span>Stampa / PDF</span>
        </button>
      </div>

      <NotaQuotaCointestato />

      {/* SELETTORE VISTA PRINCIPALE */}
      {/* Cinque viste sempre su una riga: su iPhone icona sopra l'etichetta, niente pulsante orfano */}
      <div ref={barraViste} className="flex gap-2 overflow-x-auto scrollbar-none -mx-4 px-4 md:mx-0 md:px-0 text-xs sm:text-sm font-bold">
        <button
          onClick={() => setSezioneAttiva('categorie')}
          aria-pressed={sezioneAttiva === 'categorie'}
          className={`shrink-0 px-3.5 h-9 rounded-[10px] flex items-center gap-1.5 border transition-colors ${
            sezioneAttiva === 'categorie' ? 'bg-zinc-800 border-blue-400/40 text-white' : 'bg-zinc-900 border-white/[0.08] text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <PieIcon className="w-4 h-4 shrink-0 hidden sm:block" /> <span className="whitespace-nowrap">Categorie</span>
        </button>
        <button
          onClick={() => setSezioneAttiva('cashflow')}
          aria-pressed={sezioneAttiva === 'cashflow'}
          className={`shrink-0 px-3.5 h-9 rounded-[10px] flex items-center gap-1.5 border transition-colors ${
            sezioneAttiva === 'cashflow' ? 'bg-zinc-800 border-blue-400/40 text-white' : 'bg-zinc-900 border-white/[0.08] text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <BarChart3 className="w-4 h-4 shrink-0 hidden sm:block" /> <span className="whitespace-nowrap">Flusso</span>
        </button>
        <button
          onClick={() => setSezioneAttiva('patrimonio')}
          aria-pressed={sezioneAttiva === 'patrimonio'}
          className={`shrink-0 px-3.5 h-9 rounded-[10px] flex items-center gap-1.5 border transition-colors ${
            sezioneAttiva === 'patrimonio' ? 'bg-zinc-800 border-blue-400/40 text-white' : 'bg-zinc-900 border-white/[0.08] text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <LineIcon className="w-4 h-4 shrink-0 hidden sm:block" /> <span className="whitespace-nowrap">Patrimonio</span>
        </button>
        <button
          onClick={() => setSezioneAttiva('budget')}
          aria-pressed={sezioneAttiva === 'budget'}
          className={`shrink-0 px-3.5 h-9 rounded-[10px] flex items-center gap-1.5 border transition-colors ${
            sezioneAttiva === 'budget' ? 'bg-zinc-800 border-blue-400/40 text-white' : 'bg-zinc-900 border-white/[0.08] text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Target className="w-4 h-4 shrink-0 hidden sm:block" /> <span className="whitespace-nowrap">Budget</span>
        </button>
        <button
          onClick={() => setSezioneAttiva('503020')}
          aria-pressed={sezioneAttiva === '503020'}
          className={`shrink-0 px-3.5 h-9 rounded-[10px] flex items-center gap-1.5 border transition-colors ${
            sezioneAttiva === '503020' ? 'bg-zinc-800 border-blue-400/40 text-white' : 'bg-zinc-900 border-white/[0.08] text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Compass className="w-4 h-4 shrink-0 hidden sm:block" /> <span className="whitespace-nowrap">50/30/20</span>
        </button>
        <button
          onClick={() => setSezioneAttiva('abbonamenti')}
          aria-pressed={sezioneAttiva === 'abbonamenti'}
          className={`shrink-0 px-3.5 h-9 rounded-[10px] flex items-center gap-1.5 border transition-colors ${
            sezioneAttiva === 'abbonamenti' ? 'bg-zinc-800 border-blue-400/40 text-white' : 'bg-zinc-900 border-white/[0.08] text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Repeat className="w-4 h-4 shrink-0 hidden sm:block" /> <span className="whitespace-nowrap">Abbonamenti</span>
        </button>
        <button
          onClick={() => setSezioneAttiva('riepilogo')}
          aria-pressed={sezioneAttiva === 'riepilogo'}
          className={`shrink-0 px-3.5 h-9 rounded-[10px] flex items-center gap-1.5 border transition-colors ${
            sezioneAttiva === 'riepilogo' ? 'bg-zinc-800 border-blue-400/40 text-white' : 'bg-zinc-900 border-white/[0.08] text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <HeartPulse className="w-4 h-4 shrink-0 hidden sm:block" /> <span className="whitespace-nowrap">Riepilogo</span>
        </button>
      </div>

      {/* ========================================================================= */}
      {/* VISTA 1: RIPARTIZIONE CATEGORIE */}
      {/* ========================================================================= */}
      {sezioneAttiva === 'categorie' && (
        <VistaCategorie
          conti={conti}
          contoFiltro={contoFiltro}
          datiPerGrafico={datiPerGrafico}
          nascondiDati={nascondiDati}
          periodoFiltro={periodoFiltro}
          setContoFiltro={setContoFiltro}
          setDettaglioCat={setDettaglioCat}
          setPeriodoFiltro={setPeriodoFiltro}
          setTipoStatistica={setTipoStatistica}
          tipoStatistica={tipoStatistica}
          totaleFiltro={totaleFiltro}
          transazioni={transazioni}
        />
      )}

      {/* ========================================================================= */}
      {/* VISTA 2: GRAFICO CASH FLOW MENSILE */}
      {/* ========================================================================= */}
      {sezioneAttiva === 'cashflow' && (
        <VistaFlusso
          mesiCashFlow={mesiCashFlow}
          nascondiDati={nascondiDati}
          setMesiCashFlow={setMesiCashFlow}
          transazioni={transazioni}
        />
      )}

      {/* ========================================================================= */}
      {/* VISTA: EVOLUZIONE PATRIMONIO NETTO (AREA CHART) */}
      {/* ========================================================================= */}
      {sezioneAttiva === 'patrimonio' && (
        <VistaPatrimonio
          categorie={categorie}
          conti={conti}
          nascondiDati={nascondiDati}
          patrimonioNetto={patrimonioNetto}
          speseRicorrenti={speseRicorrenti}
          transazioni={transazioni}
          valoreETF={valoreETF}
          valoreFisici={valoreFisici}
        />
      )}

      {/* ========================================================================= */}
      {/* VISTA 3: BUDGET MENSILI PER CATEGORIA */}
      {/* ========================================================================= */}
      {sezioneAttiva === 'budget' && (
        <VistaBudget
          budgetMap={budgetMap}
          riporto={riporto}
          categorie={categorie}
          mappaCat={mappaCat}
          nascondiDati={nascondiDati}
          setModalBudgetCat={setModalBudgetCat}
          setShowProposta={setShowProposta}
          transazioni={transazioni}
        />
      )}

      {/* ========================================================================= */}
      {/* VISTA 4: REGOLA FINANZIARIA 50 / 30 / 20 */}
      {/* ========================================================================= */}
      {sezioneAttiva === '503020' && (
        <Vista503020
          categorie={categorie}
          nascondiDati={nascondiDati}
          transazioni={transazioni}
        />
      )}

      {/* ========================================================================= */}
      {/* VISTA: ABBONAMENTI E SPESE FISSE */}
      {/* ========================================================================= */}
      {sezioneAttiva === 'abbonamenti' && (
        <VistaAbbonamenti
          mappaCat={mappaCat}
          nascondiDati={nascondiDati}
          speseRicorrenti={speseRicorrenti}
          transazioni={transazioni}
        />
      )}

      {/* ========================================================================= */}
      {/* VISTA: RIEPILOGO (indice di salute con checkup AI, report mensile, bollette) */}
      {/* ========================================================================= */}
      {sezioneAttiva === 'riepilogo' && (
        <VistaRiepilogo
          aiCheckup={aiCheckup}
          bollette={bollette}
          categorie={categorie}
          eseguiCheckupAI={eseguiCheckupAI}
          healthScore={healthScore}
          loadingAI={loadingAI}
          nascondiDati={nascondiDati}
          notify={notify}
          onApriReport={onApriReport}
          onApriSettimana={onApriSettimana}
          patrimonioNetto={patrimonioNetto}
          punteggio={punteggio}
          setPilastroDettaglio={setPilastroDettaglio}
          transazioni={transazioni}
        />
      )}

      {/* MODALE DETTAGLIO CATEGORIA (TORTA) */}
      {dettaglioCat && (
        <Pannello>
          <div className="bg-zinc-900 border border-zinc-800 w-full max-w-md rounded-t-3xl md:rounded-3xl p-6 space-y-5 max-h-[92vh] overflow-y-auto overscroll-contain pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] md:pb-6 animate-in slide-in-from-bottom">
            <ManigliaFoglio onClose={() => setDettaglioCat(null)} />
            <div className="flex justify-between items-center">
              <div className="flex items-center gap-2.5">
                <BadgeCategoria categoria={dettaglioCat.categoria} />
                <h3 className="text-xl font-bold">{dettaglioCat.name}</h3>
              </div>
              <button onClick={() => setDettaglioCat(null)} className="p-1.5 rounded-lg bg-zinc-800 text-zinc-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="text-center py-2">
              <p className="text-4xl font-extrabold">{formatCurrency(dettaglioCat.value, nascondiDati)}</p>
              <p className="text-xs text-zinc-400 mt-1">Rappresenta il {dettaglioCat.perc.toFixed(1).replace('.', ',')}% del totale</p>
            </div>
            <div className="space-y-3">
              <div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-4 flex justify-between items-center">
                <div>
                  <p className="text-xs text-zinc-400">Impatto mensile</p>
                  <p className="text-lg font-bold">{formatCurrency(dettaglioCat.mediaMensile, nascondiDati)} / mese</p>
                </div>
                <Calendar className="w-6 h-6 text-blue-400" />
              </div>
              <div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-4 flex justify-between items-center">
                <div>
                  <p className="text-xs text-zinc-400">{periodoFiltro === 1 ? 'Totale su un anno' : 'In un anno, a questo ritmo'}</p>
                  <p className="text-lg font-bold">{formatCurrency(dettaglioCat.proiezioneAnnua, nascondiDati)} / anno</p>
                </div>
                <TrendingUp className="w-6 h-6 text-purple-400" />
              </div>
            </div>
            <p className="text-xs text-zinc-500 text-center">
              {periodoFiltro === 0
                ? 'Stai visualizzando il filtro mensile riferito solo al mese corrente.'
                : `Calcolo basato su un periodo analizzato di ${dettaglioCat.mesiAnalizzati.toFixed(1).replace('.', ',')} mesi.`}
            </p>
          </div>
        </Pannello>
      )}

      {/* MODALE POP-UP TESTO COMPLETO PILASTRO AI */}
      {pilastroDettaglio && (
        <Pannello>
          <div className="bg-zinc-900 border border-zinc-800 rounded-t-3xl md:rounded-3xl p-6 w-full max-w-md space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto overscroll-contain pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] md:pb-6 animate-in slide-in-from-bottom">
            <ManigliaFoglio onClose={() => setPilastroDettaglio(null)} />
            <div className="flex items-start justify-between gap-2 border-b border-zinc-800 pb-3">
              <div className="flex items-center gap-2.5">
                <span className={`w-3.5 h-3.5 rounded-full shrink-0 ${pilastroDettaglio.ok ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                <div>
                  <h3 className="font-bold text-base text-white">{pilastroDettaglio.label}</h3>
                  <span className={`inline-block text-[11px] font-extrabold px-2 py-0.5 rounded-full mt-0.5 ${
                    pilastroDettaglio.ok ? 'bg-emerald-500/15 text-emerald-400' : 'bg-amber-500/15 text-amber-400'
                  }`}>
                    {pilastroDettaglio.status}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPilastroDettaglio(null)}
                className="w-8 h-8 rounded-full bg-zinc-800 text-zinc-400 hover:text-white flex items-center justify-center transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 bg-zinc-950 rounded-2xl border border-zinc-800/80 space-y-2">
              <span className="text-[11px] font-bold text-blue-400 block">
                Analisi
              </span>
              <p className="text-sm leading-relaxed text-zinc-200 whitespace-pre-wrap">
                {pilastroDettaglio.dettaglio || pilastroDettaglio.desc}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setPilastroDettaglio(null)}
              className="w-full py-3 bg-zinc-800 hover:bg-zinc-700 text-white font-semibold text-xs rounded-xl transition"
            >
              Chiudi
            </button>
          </div>
        </Pannello>
      )}

      {/* PANNELLO PROPONI BUDGET */}
      {showProposta && (
        <PropostaBudgetModal
          transazioni={transazioni}
          categorie={categorie}
          speseRicorrenti={speseRicorrenti}
          obiettivi={obiettivi}
          budgetAttuale={budgetMap}
          nascondiDati={nascondiDati}
          notify={notify}
          onClose={() => setShowProposta(false)}
          onApplica={(nuovi) => {
            setBudgetMap(prev => ({ ...prev, ...nuovi }));
            setShowProposta(false);
            notify?.(`Budget aggiornati: ${Object.keys(nuovi).length} categorie`, 'success');
          }}
        />
      )}

      {/* MODALE IMPOSTA/MODIFICA BUDGET CATEGORIA */}
      {modalBudgetCat && (
        <ModalImpostaBudget
          categoria={modalBudgetCat}
          onClose={() => setModalBudgetCat(null)}
          onSave={(val, riporta) => salvaBudget(modalBudgetCat.id, val, riporta)}
          nascondiDati={nascondiDati}
        />
      )}
    </div>
  );
}
