import React, { useState, useMemo, useEffect } from 'react';
import { Calendar, TrendingUp, X, BarChart3, PieChart as PieIcon, Target, AlertTriangle, CheckCircle2, Pencil, Trash2, ArrowUpRight, ArrowDownRight, Plus, Printer, Compass, Sparkles, LineChart as LineIcon, Coins, HeartPulse, Award, FileText, ChevronRight } from 'lucide-react';
import {
  PieChart, Pie, Cell, ResponsiveContainer, Tooltip as RechartsTooltip,
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Legend, AreaChart, Area
} from 'recharts';
import { formatCurrency } from '../utils/format';
import { parseDecimal } from '../utils/db';
import { importoMensile, meseCorrenteYM } from '../utils/date';
import { generaCheckupFinanziarioAI, getUltimoCheckupAI } from '../utils/aiAdvisor';
import { Bot } from 'lucide-react';
import { salvaImpostazione } from '../utils/impostazioni';
import { meseDaRiportare, nomeMese } from '../utils/reportMensile';
import ManigliaFoglio from './ManigliaFoglio';
import PropostaBudgetModal from './PropostaBudgetModal';
import BadgeCategoria from './BadgeCategoria';
import { coloreCategoria } from '../utils/aspetto';
import { rataMutuoPersonale } from '../utils/cointestato';
import NotaQuotaCointestato from './NotaQuotaCointestato';
import BolletteStatisticheCard from './BolletteStatisticheCard';
import IndipendenzaCard from './IndipendenzaCard';

// Costanti fuori dal componente: stabili tra i render (dipendenze dei useMemo complete)

// Colore del punteggio di salute secondo la fascia (prima era sempre verde, anche con un voto basso)
function toniPunteggio(score) {
  const n = Number(score) || 0;
  if (n >= 70) return { testo: 'text-emerald-400', badge: 'bg-emerald-500/15 text-emerald-300' };
  if (n >= 55) return { testo: 'text-amber-400', badge: 'bg-amber-500/15 text-amber-300' };
  return { testo: 'text-red-400', badge: 'bg-red-500/15 text-red-300' };
}

export default function StatisticheTab({ transazioni, conti, categorie, speseRicorrenti = [], patrimonioNetto = 0, valoreFisici = 0, valoreETF = 0, bollette = [], obiettivi = [], nascondiDati, notify, onApriReport }) {
  // Vista principale: 'categorie' | 'cashflow' | 'budget'
  const [sezioneAttiva, setSezioneAttiva] = useState('categorie');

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
      if (notify) notify('Checkup AI completato con successo!');
    } catch (err) {
      console.error(err);
      if (notify) notify(err.message || 'Errore durante il checkup AI', 'error');
    } finally {
      setLoadingAI(false);
    }
  }

  // Filtri vista Cash Flow
  const [mesiCashFlow, setMesiCashFlow] = useState(6); // 6 o 12 mesi
  const [meseSelezionatoCashFlow, setMeseSelezionatoCashFlow] = useState(null);

  // Gestione Budget (salvati per utente in localStorage)
  const [budgetMap, setBudgetMap] = useState(() => {
    try {
      const saved = localStorage.getItem('finance_app_budget_categorie');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });
  const [modalBudgetCat, setModalBudgetCat] = useState(null); // { id, nome, budgetAttuale }
  const [showProposta, setShowProposta] = useState(false); // pannello "Proponi budget"

  useEffect(() => {
    // Un budget vuoto mai salvato non va scritto: sovrascriverebbe quello sincronizzato da un altro dispositivo
    if (Object.keys(budgetMap).length === 0 && localStorage.getItem('finance_app_budget_categorie') === null) return;
    salvaImpostazione('finance_app_budget_categorie', JSON.stringify(budgetMap));
  }, [budgetMap]);

  const mappaCat = useMemo(() => Object.fromEntries(categorie.map(c => [c.id, c])), [categorie]);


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
    }
    const giorni = (oggi - primaTx) / (1000 * 60 * 60 * 24);
    return Math.max(1.0, giorni / 30.44);
  }, [transazioni, periodoFiltro]);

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

  // Dati per Grafico Cash Flow Mensile (ultimi N mesi)
  const datiCashFlow = useMemo(() => {
    const oggi = new Date();
    const lista = [];

    for (let i = mesiCashFlow - 1; i >= 0; i--) {
      const d = new Date(oggi.getFullYear(), oggi.getMonth() - i, 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('it-IT', { month: 'short' }).replace('.', '');
      const labelCompleta = d.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });

      let entrate = 0;
      let uscite = 0;

      transazioni.forEach(tx => {
        if (!tx.data || !tx.data.startsWith(ym)) return;
        if (!tx.categoria_id) return; // Esclude giroconti

        const imp = Number(tx.importo) || 0;
        if (imp > 0) entrate += imp;
        else if (imp < 0) uscite += Math.abs(imp);
      });

      const risparmio = entrate - uscite;
      const savingRate = entrate > 0 ? (risparmio / entrate) * 100 : null;

      lista.push({
        ym,
        label: label.toUpperCase(),
        labelCompleta,
        entrate,
        uscite,
        risparmio,
        savingRate
      });
    }

    return lista;
  }, [transazioni, mesiCashFlow]);

  // Dati per Budget Mensili
  const datiBudget = useMemo(() => {
    const oggi = new Date();
    const ymCorrente = `${oggi.getFullYear()}-${String(oggi.getMonth() + 1).padStart(2, '0')}`;

    // Calcola spesa corrente per ciascuna categoria di uscita
    const spesaPerCat = {};
    transazioni.forEach(t => {
      if (!t.data || !t.data.startsWith(ymCorrente)) return;
      if (!t.categoria_id) return;
      const imp = Number(t.importo) || 0;
      if (imp < 0) {
        spesaPerCat[t.categoria_id] = (spesaPerCat[t.categoria_id] || 0) + Math.abs(imp);
      }
    });

    const categorieUscita = categorie.filter(c => !c.is_entrata);

    return categorieUscita.map(cat => {
      const budget = Number(budgetMap[cat.id]) || 0;
      const spesa = spesaPerCat[cat.id] || 0;
      const perc = budget > 0 ? (spesa / budget) * 100 : 0;
      const residuo = budget > 0 ? budget - spesa : 0;

      return {
        id: cat.id,
        nome: cat.nome,
        budget,
        spesa,
        perc,
        residuo,
        hasBudget: budget > 0,
        isSuperato: budget > 0 && spesa > budget,
        isInAllerta: budget > 0 && spesa >= budget * 0.8 && spesa <= budget
      };
    }).sort((a, b) => {
      // Prima quelle con budget (ordinate per perc decrescente), poi quelle senza
      if (a.hasBudget && !b.hasBudget) return -1;
      if (!a.hasBudget && b.hasBudget) return 1;
      if (a.hasBudget && b.hasBudget) return b.perc - a.perc;
      return b.spesa - a.spesa;
    });
  }, [categorie, transazioni, budgetMap]);

  // Analisi knowledge base e stima reddito ordinario mensile (escludendo entrate straordinarie es. vendita auto)
  const dati503020 = useMemo(() => {
    const oggi = new Date();
    const meseCorrenteYM = `${oggi.getFullYear()}-${String(oggi.getMonth() + 1).padStart(2, '0')}`;
    const bisogniRegex = /alimentar|spesa|supermercat|bollett|utenz|casa|affitt|mutuo|trasport|carburant|auto|salut|farmac|medic|assicurazion|tass/i;

    const stipendioConfigurato = parseFloat(localStorage.getItem('finance_app_monthly_salary')) || 2180;
    const SOGLIA_ENTRATA_STRAORDINARIA = Math.max(3500, stipendioConfigurato * 1.6);
    const PAROLE_STRAORDINARIE = ['vendita auto', 'eredit', 'tfr', 'liquidazione', 'rimborso 730'];

    // 1. Analisi knowledge base: raggruppa le entrate ordinarie storiche mese per mese
    const entrateOrdinarieMesiPassati = {};
    let entrateOrdinarieCorrenti = 0;
    let entrateStraordinarieCorrenti = 0;
    let bisogniTot = 0;
    let desideriTot = 0;

    transazioni.forEach(t => {
      if (!t.data || !t.categoria_id) return;
      const imp = Number(t.importo || 0);
      const isMeseCorrente = t.data.startsWith(meseCorrenteYM);
      const ym = t.data.substring(0, 7);
      const notaLower = (t.nota || '').toLowerCase();

      if (imp > 0) {
        // Riconoscimento ed esclusione entrate straordinarie una tantum (es. vendita auto da 15.000€)
        const isUnaTantum = imp >= SOGLIA_ENTRATA_STRAORDINARIA || PAROLE_STRAORDINARIE.some(p => notaLower.includes(p));

        if (isMeseCorrente) {
          if (isUnaTantum) entrateStraordinarieCorrenti += imp;
          else entrateOrdinarieCorrenti += imp;
        } else if (!isUnaTantum) {
          entrateOrdinarieMesiPassati[ym] = (entrateOrdinarieMesiPassati[ym] || 0) + imp;
        }
      } else if (isMeseCorrente) {
        const cat = categorie.find(c => c.id === t.categoria_id);
        const catNome = (cat?.nome || '').toLowerCase();
        if (bisogniRegex.test(catNome)) {
          bisogniTot += Math.abs(imp);
        } else {
          desideriTot += Math.abs(imp);
        }
      }
    });

    // Calcolo media storica entrate ordinarie passate
    const listaEntratePassate = Object.values(entrateOrdinarieMesiPassati);
    const mediaEntratePassate = listaEntratePassate.length > 0
      ? listaEntratePassate.reduce((a, b) => a + b, 0) / listaEntratePassate.length
      : 0;

    // Se nel mese corrente lo stipendio ordinario è già entrato, usa quello;
    // altrimenti usa la media storica della knowledge base (o stipendio configurato se la storia è breve)
    const stipendioGiaAccreditato = entrateOrdinarieCorrenti >= (stipendioConfigurato * 0.75);
    const redditoOrdinarioRiferimento = stipendioGiaAccreditato
      ? entrateOrdinarieCorrenti
      : (mediaEntratePassate >= 1000 ? mediaEntratePassate : stipendioConfigurato);

    const spesaTotale = bisogniTot + desideriTot;
    const risparmioTot = Math.max(0, redditoOrdinarioRiferimento - spesaTotale);
    const base = redditoOrdinarioRiferimento;

    const percBisogni = (bisogniTot / base) * 100;
    const percDesideri = (desideriTot / base) * 100;
    const percRisparmio = (risparmioTot / base) * 100;

    return {
      entrateTot: redditoOrdinarioRiferimento,
      entrateOrdinarieCorrenti,
      entrateStraordinarieCorrenti,
      mediaEntratePassate,
      stipendioGiaAccreditato,
      bisogniTot,
      desideriTot,
      risparmioTot,
      percBisogni,
      percDesideri,
      percRisparmio,
      targetBisogni: base * 0.5,
      targetDesideri: base * 0.3,
      targetRisparmio: base * 0.2,
      meseNome: oggi.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' })
    };
  }, [transazioni, categorie]);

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
      checks.push({ label: 'Sostenibilità Mutuo (DTI)', status: 'Ottimo', desc: `Rata al ${dti.toFixed(0)}% del reddito netto (${formatCurrency(mutuoRata)} / ${formatCurrency(redditoNetto)})`, ok: true });
    } else if (dti <= 40) {
      score += 15;
      checks.push({ label: 'Sostenibilità Mutuo (DTI)', status: 'Sostenibile', desc: `Rata al ${dti.toFixed(0)}% del reddito (sotto controllo)`, ok: true });
    } else {
      score += 5;
      checks.push({ label: 'Sostenibilità Mutuo (DTI)', status: 'Elevato', desc: `Rata al ${dti.toFixed(0)}% del reddito`, ok: false });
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
      checks.push({ label: 'Fondo di Emergenza', status: 'Eccellente', desc: `Copertura per ${mesiCuscinetto.toFixed(1)} mesi (${formatCurrency(saldoLiquidoTotale)} su ~${formatCurrency(spesaMensileStimata)}/mese)`, ok: true });
    } else if (mesiCuscinetto >= 3) {
      score += 15;
      checks.push({ label: 'Fondo di Emergenza', status: 'Buono', desc: `Copertura per ${mesiCuscinetto.toFixed(1)} mesi di spese`, ok: true });
    } else {
      score += 8;
      checks.push({ label: 'Fondo di Emergenza', status: 'Da rafforzare', desc: `Copertura per ${mesiCuscinetto.toFixed(1)} mesi`, ok: false });
    }

    // 3. Tasso di Risparmio Strutturale: Quota PAC ETF mensile (425 €) + Risparmio medio
    // Versare 425€ su 2.180€ garantisce un saving rate strutturale minimo del 19.5%
    const pacMensile = (speseRicorrenti || [])
      .filter(s => s.etf_collegato_id)
      .reduce((tot, s) => tot + importoMensile(s), 0) || 425;
    const savingRateStrutturale = Math.round(((pacMensile + 100) / redditoNetto) * 100);
    if (savingRateStrutturale >= 20) {
      score += 25;
      checks.push({ label: 'Tasso di Risparmio', status: 'Superiore al Target', desc: `Accantoni oltre il ${savingRateStrutturale}% del reddito (${formatCurrency(pacMensile)}/mese in PAC ETF)`, ok: true });
    } else {
      score += 15;
      checks.push({ label: 'Tasso di Risparmio', status: 'Soddisfacente', desc: `Accantoni circa il ${savingRateStrutturale}% del reddito`, ok: true });
    }

    // 4. Diversificazione Patrimonio: Quota Investita (ETF + Collezione) vs Liquidità Conti
    const totPat = Math.max(1, patrimonioNetto);
    const quotaInvestita = ((Number(valoreFisici || 0) + Number(valoreETF || 0)) / totPat) * 100;
    if (quotaInvestita >= 20 && quotaInvestita <= 75) {
      score += 25;
      checks.push({ label: 'Diversificazione Patrimonio', status: 'Bilanciato', desc: `${quotaInvestita.toFixed(0)}% allocato in investimenti e collezioni (ottimo equilibrio)`, ok: true });
    } else if (quotaInvestita > 75) {
      score += 18;
      checks.push({ label: 'Diversificazione Patrimonio', status: 'Molto Esposto', desc: `${quotaInvestita.toFixed(0)}% investito (alta esposizione)`, ok: true });
    } else {
      score += 12;
      checks.push({ label: 'Diversificazione Patrimonio', status: 'Alta Liquidità', desc: `${quotaInvestita.toFixed(0)}% investito, molta liquidità ferma`, ok: false });
    }

    const giudizio = score >= 85 ? 'Eccellente (A+)' : score >= 70 ? 'Molto Solido (A)' : score >= 55 ? 'Buono (B)' : 'Migliorabile (C)';
    return { score, giudizio, checks };
  }, [conti, transazioni, speseRicorrenti, patrimonioNetto, valoreFisici, valoreETF]);
  const punteggio = aiCheckup ? aiCheckup.score : healthScore.score;

  // Ricostruzione storica andamento patrimonio netto (ultimi 6 mesi)
  const timelinePatrimonio = useMemo(() => {
    const oggi = new Date();
    const mesiLabels = ['Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu', 'Lug', 'Ago', 'Set', 'Ott', 'Nov', 'Dic'];
    const mesiRichiesti = 6;
    const listaMesi = [];

    for (let i = mesiRichiesti - 1; i >= 0; i--) {
      const d = new Date(oggi.getFullYear(), oggi.getMonth() - i, 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = `${mesiLabels[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`;
      listaMesi.push({ ym, label });
    }

    const flussiPerMese = {};
    transazioni.forEach(t => {
      if (!t.data || !t.categoria_id) return;
      const ym = t.data.substring(0, 7);
      const imp = Number(t.importo || 0);
      flussiPerMese[ym] = (flussiPerMese[ym] || 0) + imp;
    });

    const saldoContiAttuale = conti.reduce((s, c) => s + Number(c.saldo_iniziale || 0), 0);
    const assetTotali = Number(valoreFisici || 0) + Number(valoreETF || 0);

    let runningLiquidita = saldoContiAttuale;
    const timelineReverse = [];

    for (let i = listaMesi.length - 1; i >= 0; i--) {
      const item = listaMesi[i];
      const totalePat = Math.max(0, runningLiquidita + assetTotali);
      timelineReverse.push({
        mese: item.label,
        patrimonio: Math.round(totalePat),
        liquidita: Math.round(runningLiquidita),
        asset: Math.round(assetTotali)
      });
      const flussoMese = flussiPerMese[item.ym] || 0;
      runningLiquidita -= flussoMese;
    }

    return timelineReverse.reverse();
  }, [transazioni, conti, valoreFisici, valoreETF]);

  const budgetTotali = useMemo(() => {
    let budgetTot = 0;
    let spesaTot = 0;
    datiBudget.forEach(b => {
      if (b.hasBudget) {
        budgetTot += b.budget;
        spesaTot += b.spesa;
      }
    });
    return {
      budgetTot,
      spesaTot,
      residuoTot: budgetTot - spesaTot,
      percTot: budgetTot > 0 ? (spesaTot / budgetTot) * 100 : 0
    };
  }, [datiBudget]);

  function salvaBudget(catId, nuovoBudget) {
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
      <div className="flex gap-2 overflow-x-auto scrollbar-none -mx-4 px-4 md:mx-0 md:px-0 text-xs sm:text-sm font-bold">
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
        <div className="space-y-6">
          <div className="space-y-3">
            <div className="grid grid-cols-2 bg-zinc-900 border border-white/[0.08] p-[3px] rounded-[11px] text-sm font-medium">
              <button
                onClick={() => setTipoStatistica(0)}
                className={`py-2 rounded-lg transition-colors ${tipoStatistica === 0 ? 'bg-zinc-800 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.07)]' : 'text-zinc-400 hover:text-zinc-200'}`}
              >
                Uscite
              </button>
              <button
                onClick={() => setTipoStatistica(1)}
                className={`py-2 rounded-lg transition-colors ${tipoStatistica === 1 ? 'bg-zinc-800 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.07)]' : 'text-zinc-400 hover:text-zinc-200'}`}
              >
                Entrate
              </button>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <div className="grid grid-cols-3 bg-zinc-900 border border-white/[0.08] p-[3px] rounded-[11px] text-xs font-medium flex-1">
                {['Mese', 'Anno', 'Tutto'].map((lbl, idx) => (
                  <button
                    key={lbl}
                    onClick={() => setPeriodoFiltro(idx)}
                    className={`py-2 rounded-lg transition-colors ${periodoFiltro === idx ? 'bg-zinc-800 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.07)]' : 'text-zinc-400 hover:text-zinc-200'}`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              <select
                value={contoFiltro}
                onChange={e => setContoFiltro(e.target.value)}
                className="bg-zinc-900 border border-white/[0.08] rounded-full px-4 py-2 text-sm focus:outline-none focus:border-blue-500"
              >
                <option value="">Tutti i conti</option>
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
              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 shadow-xl">
                <div className="h-64 relative">
                  {/* Totale al centro della ciambella */}
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none" aria-hidden="true">
                    <span className="text-xs text-zinc-400">{tipoStatistica === 0 ? 'Uscite' : 'Entrate'}</span>
                    <span className="cifra text-2xl font-bold text-white">{formatCurrency(totaleFiltro, nascondiDati)}</span>
                  </div>
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={datiPerGrafico}
                        dataKey="value"
                        nameKey="name"
                        innerRadius="62%"
                        outerRadius="88%"
                        paddingAngle={0}
                        stroke="#13141F"
                        strokeWidth={2}
                        isAnimationActive={false}
                      >
                        {datiPerGrafico.map((entry, index) => (
                          <Cell key={index} fill={entry.color} />
                        ))}
                      </Pie>
                      <RechartsTooltip
                        formatter={(v) => formatCurrency(v, nascondiDati)}
                        contentStyle={{ backgroundColor: '#13141F', borderColor: '#1C1E2C', borderRadius: '12px' }}
                        itemStyle={{ color: '#EEF0F5' }}
                        labelStyle={{ color: '#A3A9B8' }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <p className="text-center text-xs text-zinc-500 mt-2">Tocca una categoria qui sotto per il dettaglio</p>
              </div>

              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl divide-y divide-zinc-800 shadow-lg">
                {datiPerGrafico.map(item => {
                  const perc = (item.value / totaleFiltro) * 100;
                  return (
                    <button
                      key={item.id}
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
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <BadgeCategoria categoria={item.categoria} />
                        <div className="min-w-0 flex-1">
                          <span className="block font-semibold text-sm truncate">{item.name}</span>
                          {/* Quota sul totale: barra sottile nel colore della categoria */}
                          <span className="block h-1 mt-1.5 rounded-full bg-zinc-800 overflow-hidden" aria-hidden="true">
                            <span className="block h-full rounded-full" style={{ width: `${Math.max(2, perc)}%`, backgroundColor: item.color }} />
                          </span>
                        </div>
                      </div>
                      <div className="text-right shrink-0 pl-3">
                        <p className="font-bold text-sm whitespace-nowrap">{formatCurrency(item.value, nascondiDati)}</p>
                        <p className="text-xs text-zinc-400">{perc.toFixed(1)}%</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* VISTA 2: GRAFICO CASH FLOW MENSILE */}
      {/* ========================================================================= */}
      {sezioneAttiva === 'cashflow' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-zinc-400">Trend entrate vs uscite</span>
            <div className="flex bg-zinc-900 border border-zinc-800 p-1 rounded-xl text-xs font-semibold">
              <button
                onClick={() => setMesiCashFlow(6)}
                className={`px-3 py-1.5 rounded-lg transition ${mesiCashFlow === 6 ? 'bg-zinc-800 text-white' : 'text-zinc-400'}`}
              >
                6 Mesi
              </button>
              <button
                onClick={() => setMesiCashFlow(12)}
                className={`px-3 py-1.5 rounded-lg transition ${mesiCashFlow === 12 ? 'bg-zinc-800 text-white' : 'text-zinc-400'}`}
              >
                12 Mesi
              </button>
            </div>
          </div>

          {/* GRAFICO A BARRE */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 shadow-xl">
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={datiCashFlow} margin={{ top: 10, right: 10, left: -12, bottom: 0 }} barGap={2} barCategoryGap="22%">
                  <CartesianGrid strokeDasharray="3 3" stroke="#1C1E2C" vertical={false} />
                  <XAxis dataKey="label" stroke="#8A91A5" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis stroke="#8A91A5" fontSize={11} tickLine={false} axisLine={false} tickFormatter={(v) => (nascondiDati ? '•••' : v >= 1000 ? `${(v / 1000).toFixed(1).replace('.0', '')}k` : `${v}`)} />
                  <RechartsTooltip
                    formatter={(v, name) => [formatCurrency(v, nascondiDati), name === 'entrate' ? 'Entrate' : 'Uscite']}
                    labelFormatter={(lbl, items) => {
                      const ymObj = datiCashFlow.find(d => d.label === lbl);
                      return ymObj?.labelCompleta || lbl;
                    }}
                    contentStyle={{ backgroundColor: '#13141F', borderColor: '#1C1E2C', borderRadius: '12px', fontSize: '12px' }}
                    itemStyle={{ color: '#EEF0F5' }}
                    labelStyle={{ color: '#A3A9B8' }}
                    cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                  />
                  <Legend
                    iconType="circle"
                    iconSize={8}
                    formatter={(value) => (value === 'entrate' ? 'Entrate' : 'Uscite')}
                    wrapperStyle={{ paddingTop: '10px' }}
                  />
                  <Bar dataKey="entrate" fill="#45DE9C" radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} />
                  <Bar dataKey="uscite" fill="#FF7A6B" radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* CRONOLOGIA MENSILE CASH FLOW */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl divide-y divide-zinc-800 shadow-lg overflow-hidden">
            <div className="p-4 bg-zinc-950/40 text-xs font-semibold text-zinc-400">
              Dettaglio mensile cash flow
            </div>
            {datiCashFlow.slice().reverse().map(m => {
              const hasData = m.entrate > 0 || m.uscite > 0;
              return (
                <div key={m.ym} className="p-4 flex items-center justify-between gap-3 hover:bg-zinc-800/40 transition">
                  <div>
                    <p className="font-bold text-sm capitalize">{m.labelCompleta}</p>
                    <div className="flex items-center gap-3 text-xs text-zinc-400 mt-1">
                      <span className="flex items-center gap-1 text-emerald-400 font-medium">
                        <ArrowUpRight className="w-3.5 h-3.5" /> +{formatCurrency(m.entrate, nascondiDati)}
                      </span>
                      <span className="flex items-center gap-1 text-red-400 font-medium">
                        <ArrowDownRight className="w-3.5 h-3.5" /> -{formatCurrency(m.uscite, nascondiDati)}
                      </span>
                    </div>
                  </div>

                  <div className="text-right">
                    <p className={`font-bold text-sm ${m.risparmio >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                      {m.risparmio >= 0 ? '+' : ''}{formatCurrency(m.risparmio, nascondiDati)}
                    </p>
                    {hasData && m.savingRate !== null && (
                      <span className={`inline-block text-[11px] font-semibold mt-0.5 px-2 py-0.5 rounded-full ${
                        m.savingRate >= 20 ? 'bg-emerald-500/15 text-emerald-400' : m.savingRate >= 0 ? 'bg-blue-500/15 text-blue-400' : 'bg-red-500/15 text-red-400'
                      }`}>
                        {m.savingRate >= 0 ? '+' : ''}{m.savingRate.toFixed(1)}% Saving
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* VISTA: EVOLUZIONE PATRIMONIO NETTO (AREA CHART) */}
      {/* ========================================================================= */}
      {sezioneAttiva === 'patrimonio' && (
        <div className="space-y-6 animate-in fade-in duration-200">
          <IndipendenzaCard transazioni={transazioni} categorie={categorie} speseRicorrenti={speseRicorrenti} patrimonio={patrimonioNetto - valoreFisici} nascondiDati={nascondiDati} />
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-4 shadow-xl">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <LineIcon className="w-5 h-5 text-blue-400" />
                  Evoluzione patrimonio netto
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Andamento storico cumulativo di liquidità e investimenti negli ultimi 6 mesi
                </p>
              </div>
              <div className="text-left sm:text-right">
                <p className="text-xs text-zinc-400">Patrimonio attuale</p>
                <p className="cifra text-2xl font-bold text-white">{formatCurrency(patrimonioNetto, nascondiDati)}</p>
              </div>
            </div>

            {/* GRAFICO AD AREA AD ALTE PRESTAZIONI */}
            <div className="h-64 sm:h-72 w-full pt-4">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={timelinePatrimonio} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="colorPatrimonio" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#7B78FF" stopOpacity={0.28}/>
                      <stop offset="95%" stopColor="#7B78FF" stopOpacity={0.0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1C1E2C" vertical={false} />
                  <XAxis dataKey="mese" stroke="#8A91A5" fontSize={12} tickLine={false} />
                  <YAxis
                    stroke="#8A91A5"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v) => nascondiDati ? '****' : `${(v / 1000).toFixed(0)}k€`}
                  />
                  <RechartsTooltip
                    content={({ active, payload }) => {
                      if (active && payload && payload.length) {
                        const d = payload[0].payload;
                        return (
                          <div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-3 shadow-2xl text-xs space-y-1">
                            <p className="font-bold text-white text-sm mb-1">{d.mese}</p>
                            <p className="text-blue-400 font-semibold">
                              Patrimonio: {formatCurrency(d.patrimonio, nascondiDati)}
                            </p>
                            <div className="pt-1 border-t border-zinc-800 text-[11px] text-zinc-400 space-y-0.5">
                              <p>Liquidità: {formatCurrency(d.liquidita, nascondiDati)}</p>
                              <p>Asset & ETF: {formatCurrency(d.asset, nascondiDati)}</p>
                            </div>
                          </div>
                        );
                      }
                      return null;
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="patrimonio"
                    stroke="#7B78FF"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#colorPatrimonio)"
                    activeDot={{ r: 5, fill: '#7B78FF', stroke: '#13141F', strokeWidth: 2 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            {/* ASSET ALLOCATION MULTI-SEGMENT BAR & 3-WAY BREAKDOWN */}
            {(() => {
              const totLiquidita = conti.reduce((s, c) => s + Number(c.saldo_iniziale || 0), 0);
              const totETF = Number(valoreETF || 0);
              const totFisici = Number(valoreFisici || 0);
              const totPat = Math.max(1, totLiquidita + totETF + totFisici);

              const percLiq = Math.max(0, ((totLiquidita / totPat) * 100));
              const percETF = Math.max(0, ((totETF / totPat) * 100));
              const percFisici = Math.max(0, ((totFisici / totPat) * 100));

              return (
                <div className="space-y-3 pt-3 border-t border-zinc-800/80">
                  <div className="flex justify-between items-center text-xs">
                    <span className="font-bold text-white text-[11px]">
                      Asset allocation del portafoglio
                    </span>
                    <span className="text-zinc-500 text-[11px]">Diversificazione capitale</span>
                  </div>

                  {/* BARRA MULTI-SEGMENTO */}
                  <div className="h-3 w-full bg-zinc-950 rounded-full overflow-hidden flex border border-zinc-800">
                    <div style={{ width: `${percLiq}%` }} className="bg-blue-500 h-full transition duration-500" title={`Liquidità: ${percLiq.toFixed(1)}%`} />
                    <div style={{ width: `${percETF}%` }} className="bg-emerald-500 h-full transition duration-500" title={`ETF: ${percETF.toFixed(1)}%`} />
                    <div style={{ width: `${percFisici}%` }} className="bg-purple-500 h-full transition duration-500" title={`Collezione: ${percFisici.toFixed(1)}%`} />
                  </div>

                  {/* 3 CARD COMPARATIVE */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                    <div className="p-3 bg-zinc-950 rounded-2xl border border-zinc-800/80">
                      <div className="flex items-center justify-between text-zinc-400 text-[11px] mb-1">
                        <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-blue-500"></span> Liquidità conti</span>
                        <span className="font-bold text-blue-400">{percLiq.toFixed(1)}%</span>
                      </div>
                      <p className="text-sm font-bold text-white">{formatCurrency(totLiquidita, nascondiDati)}</p>
                    </div>

                    <div className="p-3 bg-zinc-950 rounded-2xl border border-zinc-800/80">
                      <div className="flex items-center justify-between text-zinc-400 text-[11px] mb-1">
                        <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-emerald-500"></span> Finanza (ETF)</span>
                        <span className="font-bold text-emerald-400">{percETF.toFixed(1)}%</span>
                      </div>
                      <p className="text-sm font-bold text-white">{formatCurrency(totETF, nascondiDati)}</p>
                    </div>

                    <div className="p-3 bg-zinc-950 rounded-2xl border border-zinc-800/80">
                      <div className="flex items-center justify-between text-zinc-400 text-[11px] mb-1">
                        <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-purple-500"></span> Collezionismo</span>
                        <span className="font-bold text-purple-400">{percFisici.toFixed(1)}%</span>
                      </div>
                      <p className="text-sm font-bold text-white">{formatCurrency(totFisici, nascondiDati)}</p>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* VISTA 3: BUDGET MENSILI PER CATEGORIA */}
      {/* ========================================================================= */}
      {sezioneAttiva === 'budget' && (
        <div className="space-y-6">
          {/* PROPONI BUDGET: dallo storico, con ritocco facoltativo di Gemini */}
          <button
            type="button"
            onClick={() => setShowProposta(true)}
            className="w-full p-4 rounded-2xl bg-zinc-900 border border-white/[0.08] hover:bg-zinc-800/70 transition flex items-center gap-3 text-left"
          >
            <span className="w-10 h-10 rounded-2xl bg-lavanda text-inchiostro flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </span>
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-bold">Proponi budget</span>
              <span className="block text-xs text-zinc-400">Calcolati dalle tue spese degli ultimi mesi, affinabili con Gemini</span>
            </span>
            <ChevronRight className="w-5 h-5 text-zinc-500 shrink-0" />
          </button>

          {/* CARD TOTALE BUDGET */}
          {budgetTotali.budgetTot > 0 && (
            <div className="bg-gradient-to-br from-zinc-900 to-zinc-900/70 border border-zinc-800 rounded-2xl p-6 shadow-xl space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-zinc-400 flex items-center gap-1.5">
                  <Target className="w-4 h-4 text-blue-400" />
                  Budget globale mensile
                </span>
                <span className={`text-xs px-2.5 py-0.5 rounded-full font-bold ${
                  budgetTotali.percTot > 100
                    ? 'bg-red-500/20 text-red-400'
                    : budgetTotali.percTot >= 80
                    ? 'bg-amber-500/20 text-amber-400'
                    : 'bg-emerald-500/20 text-emerald-400'
                }`}>
                  {budgetTotali.percTot.toFixed(0)}% Utilizzato
                </span>
              </div>

              <div className="flex justify-between items-baseline my-1">
                <p className="text-3xl font-extrabold text-white">
                  {formatCurrency(budgetTotali.spesaTot, nascondiDati)}
                </p>
                <p className="text-sm text-zinc-400">
                  su {formatCurrency(budgetTotali.budgetTot, nascondiDati)}
                </p>
              </div>

              <div className="w-full bg-zinc-800 h-2.5 rounded-full overflow-hidden">
                <div
                  className={`h-full transition duration-300 ${
                    budgetTotali.percTot > 100
                      ? 'bg-red-500'
                      : budgetTotali.percTot >= 80
                      ? 'bg-amber-500'
                      : 'bg-emerald-500'
                  }`}
                  style={{ width: `${Math.min(100, budgetTotali.percTot)}%` }}
                />
              </div>

              <p className="text-xs text-zinc-400 flex justify-between">
                <span>Residuo disponibile:</span>
                <strong className={budgetTotali.residuoTot >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                  {formatCurrency(budgetTotali.residuoTot, nascondiDati)}
                </strong>
              </p>
            </div>
          )}

          {/* LISTA BUDGET CATEGORIE */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl divide-y divide-zinc-800 shadow-lg overflow-hidden">
            <div className="p-4 bg-zinc-950/40 flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-400">
                Budget categorie di spesa
              </span>
              <span className="text-xs text-zinc-500">Mese corrente</span>
            </div>

            {datiBudget.map(cat => {
              return (
                <div key={cat.id} className="p-4 space-y-2 hover:bg-zinc-800/40 transition">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <BadgeCategoria categoria={mappaCat[cat.id]} dimensione="piccolo" />
                      <span className="font-semibold text-sm truncate">{cat.nome}</span>
                      {cat.isSuperato && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-red-500/20 text-red-400 font-bold flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3" /> Superato
                        </span>
                      )}
                      {cat.isInAllerta && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-400 font-bold flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3" /> In esaurimento
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setModalBudgetCat({ id: cat.id, nome: cat.nome, budgetAttuale: cat.budget })}
                        className="p-1.5 text-zinc-400 hover:text-blue-400 rounded-lg hover:bg-zinc-800 transition text-xs flex items-center gap-1"
                        title="Imposta budget"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">{cat.hasBudget ? 'Modifica' : 'Imposta'}</span>
                      </button>
                    </div>
                  </div>

                  {cat.hasBudget ? (
                    <>
                      <div className="flex justify-between items-baseline text-xs">
                        <span className="text-zinc-400">
                          Speso: <strong className="text-zinc-200">{formatCurrency(cat.spesa, nascondiDati)}</strong>
                        </span>
                        <span className="text-zinc-400">
                          Budget: <strong className="text-zinc-200">{formatCurrency(cat.budget, nascondiDati)}</strong> ({cat.perc.toFixed(0)}%)
                        </span>
                      </div>
                      <div className="w-full bg-zinc-800 h-2 rounded-full overflow-hidden">
                        <div
                          className={`h-full transition duration-300 ${
                            cat.isSuperato ? 'bg-red-500' : cat.isInAllerta ? 'bg-amber-500' : 'bg-emerald-500'
                          }`}
                          style={{ width: `${Math.min(100, cat.perc)}%` }}
                        />
                      </div>
                      <div className="flex justify-between text-[11px] text-zinc-500">
                        <span>Residuo: {formatCurrency(cat.residuo, nascondiDati)}</span>
                      </div>
                    </>
                  ) : (
                    <div className="flex justify-between items-center text-xs text-zinc-500">
                      <span>Spesa attuale: {formatCurrency(cat.spesa, nascondiDati)}</span>
                      <span className="text-[11px] italic">Nessun limite impostato</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* VISTA 4: REGOLA FINANZIARIA 50 / 30 / 20 */}
      {/* ========================================================================= */}
      {sezioneAttiva === '503020' && (
        <div className="space-y-5 animate-in fade-in duration-200">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <Compass className="w-5 h-5 text-blue-400" />
                  Ripartizione mensile 50 / 30 / 20
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5 capitalize">Mese di {dati503020.meseNome}</p>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap justify-end">
                <span className="text-xs px-2.5 py-1 rounded-full bg-blue-500/15 text-blue-300 font-bold">
                  Reddito Ordinario: {formatCurrency(dati503020.entrateTot, nascondiDati)}
                </span>
                {dati503020.entrateStraordinarieCorrenti > 0 && (
                  <span className="text-xs px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 font-bold">
                    +{formatCurrency(dati503020.entrateStraordinarieCorrenti, nascondiDati)} straordinarie
                  </span>
                )}
              </div>
            </div>

            {/* BARRA MULTI-SEGMENTO VISIVA */}
            <div className="space-y-1.5">
              <div className="h-4 w-full bg-zinc-950 rounded-full overflow-hidden flex border border-zinc-800">
                <div
                  style={{ width: `${Math.min(dati503020.percBisogni, 100)}%` }}
                  className="bg-blue-500 h-full transition duration-500"
                  title={`Bisogni: ${dati503020.percBisogni.toFixed(1)}%`}
                />
                <div
                  style={{ width: `${Math.min(dati503020.percDesideri, 100)}%` }}
                  className="bg-amber-500 h-full transition duration-500"
                  title={`Desideri: ${dati503020.percDesideri.toFixed(1)}%`}
                />
                <div
                  style={{ width: `${Math.min(dati503020.percRisparmio, 100)}%` }}
                  className="bg-emerald-500 h-full transition duration-500"
                  title={`Risparmio: ${dati503020.percRisparmio.toFixed(1)}%`}
                />
              </div>
              <div className="flex justify-between text-[11px] text-zinc-400 font-medium pt-0.5">
                <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-blue-500"></span> Bisogni ({dati503020.percBisogni.toFixed(0)}%)</span>
                <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-amber-500"></span> Desideri ({dati503020.percDesideri.toFixed(0)}%)</span>
                <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span> Risparmio ({dati503020.percRisparmio.toFixed(0)}%)</span>
              </div>
            </div>

            {/* 3 CARD DETTAGLIATE BISOGNI, DESIDERI, RISPARMIO */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2">
              {/* BISOGNI 50% */}
              <div className="bg-zinc-950/80 border border-zinc-800/80 rounded-2xl p-4 space-y-2">
                <div className="flex justify-between items-start">
                  <div>
                    <p className="text-xs text-blue-400 font-bold">50% Bisogni</p>
                    <p className="text-[11px] text-zinc-500">Spesa, casa, utenze, auto</p>
                  </div>
                  <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                    dati503020.percBisogni <= 50 ? 'bg-emerald-500/15 text-emerald-400' : 'bg-red-500/15 text-red-400'
                  }`}>
                    {dati503020.percBisogni <= 50 ? 'In target' : 'Sopra 50%'}
                  </span>
                </div>
                <p className="text-xl font-bold text-white">{formatCurrency(dati503020.bisogniTot, nascondiDati)}</p>
                <div className="text-[11px] text-zinc-400 pt-1 border-t border-zinc-800/60 flex justify-between">
                  <span>Target ideale:</span>
                  <span className="font-semibold text-zinc-200">{formatCurrency(dati503020.targetBisogni, nascondiDati)}</span>
                </div>
              </div>

              {/* DESIDERI 30% */}
              <div className="bg-zinc-950/80 border border-zinc-800/80 rounded-2xl p-4 space-y-2">
                <div className="flex justify-between items-start">
                  <div>
                    <p className="text-xs text-amber-400 font-bold">30% Desideri</p>
                    <p className="text-[11px] text-zinc-500">Ristoranti, svago, shopping</p>
                  </div>
                  <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                    dati503020.percDesideri <= 30 ? 'bg-emerald-500/15 text-emerald-400' : 'bg-amber-500/15 text-amber-400'
                  }`}>
                    {dati503020.percDesideri <= 30 ? 'In target' : 'Sopra 30%'}
                  </span>
                </div>
                <p className="text-xl font-bold text-white">{formatCurrency(dati503020.desideriTot, nascondiDati)}</p>
                <div className="text-[11px] text-zinc-400 pt-1 border-t border-zinc-800/60 flex justify-between">
                  <span>Target ideale:</span>
                  <span className="font-semibold text-zinc-200">{formatCurrency(dati503020.targetDesideri, nascondiDati)}</span>
                </div>
              </div>

              {/* RISPARMIO 20% */}
              <div className="bg-zinc-950/80 border border-zinc-800/80 rounded-2xl p-4 space-y-2">
                <div className="flex justify-between items-start">
                  <div>
                    <p className="text-xs text-emerald-400 font-bold">20% Risparmio</p>
                    <p className="text-[11px] text-zinc-500">Investimenti, PAC & fondo</p>
                  </div>
                  <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                    dati503020.percRisparmio >= 20 ? 'bg-emerald-500/15 text-emerald-400' : 'bg-zinc-800 text-zinc-400'
                  }`}>
                    {dati503020.percRisparmio >= 20 ? 'Eccellente' : 'Migliorabile'}
                  </span>
                </div>
                <p className="text-xl font-bold text-emerald-400">{formatCurrency(dati503020.risparmioTot, nascondiDati)}</p>
                <div className="text-[11px] text-zinc-400 pt-1 border-t border-zinc-800/60 flex justify-between">
                  <span>Target ideale:</span>
                  <span className="font-semibold text-zinc-200">{formatCurrency(dati503020.targetRisparmio, nascondiDati)}</span>
                </div>
              </div>
            </div>

            {/* INSIGHT SUGGERIMENTO FINANZIARIO */}
            <div className="p-3.5 rounded-2xl bg-blue-500/10 border border-blue-500/20 text-xs text-blue-300 flex items-center gap-2.5">
              <Sparkles className="w-5 h-5 shrink-0 text-blue-400" />
              <span>
                {dati503020.percRisparmio >= 20
                  ? `Ottimo lavoro! Stai destinando il ${dati503020.percRisparmio.toFixed(0)}% del tuo reddito al risparmio e agli investimenti, superando la soglia aurea del 20%.`
                  : `Suggerimento: riducendo le uscite voluttuarie nei desideri puoi avvicinare il tuo tasso di risparmio all'obiettivo ottimale del 20%.`}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* VISTA: RIEPILOGO (indice di salute con checkup AI, report mensile, bollette) */}
      {/* ========================================================================= */}
      {sezioneAttiva === 'riepilogo' && (
        <div className="space-y-6">
        {/* REPORT MENSILE */}
        {onApriReport && (
          <button
            type="button"
            onClick={() => onApriReport(meseDaRiportare())}
            className="w-full p-4 rounded-2xl bg-zinc-900 border border-zinc-800 hover:border-violet-500/40 transition flex items-center justify-between gap-3 text-left shadow-lg"
          >
            <span className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-xl bg-violet-500/15 text-violet-300 flex items-center justify-center shrink-0">
                <FileText className="w-5 h-5" />
              </span>
              <span>
                <span className="block text-sm font-bold text-white">Report mensile</span>
                <span className="block text-xs text-zinc-400 first-letter:uppercase">{nomeMese(meseDaRiportare())} e mesi precedenti</span>
              </span>
            </span>
            <ChevronRight className="w-5 h-5 text-zinc-500" />
          </button>
        )}

        <BolletteStatisticheCard bollette={bollette} nascondiDati={nascondiDati} />

        {/* CARD FINANCIAL HEALTH SCORE (POWERED BY GEMINI AI WEALTH ADVISOR) */}
        <div className="bg-gradient-to-br from-zinc-900 via-zinc-900 to-zinc-950 border border-zinc-800 rounded-2xl p-5 md:p-6 space-y-4 shadow-xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-blue-500/15 border border-blue-500/30 text-blue-400 flex items-center justify-center shrink-0">
                <Sparkles className="w-6 h-6 text-blue-400" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-white">Indice di salute finanziaria</h3>
                  <span className={`text-[11px] px-2.5 py-0.5 rounded-full font-bold whitespace-nowrap ${toniPunteggio(punteggio).badge}`}>
                    {aiCheckup ? aiCheckup.giudizio : healthScore.giudizio}
                  </span>
                  {aiCheckup && (
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-300 font-bold hidden sm:inline">
                      Gemini AI
                    </span>
                  )}
                </div>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {aiCheckup
                    ? `Analisi AI della Knowledge Base aggiornata al ${new Date(aiCheckup.dataCheckup).toLocaleDateString('it-IT')}`
                    : 'Valutazione basata sui parametri contrattuali e flussi reali'}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
              <div>
                <span className={`cifra text-4xl font-bold ${toniPunteggio(punteggio).testo}`}>{punteggio}</span>
                <span className="text-zinc-500 font-bold text-sm"> / 100</span>
              </div>
              <button
                type="button"
                disabled={loadingAI}
                onClick={eseguiCheckupAI}
                className="py-2 px-3 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition active:scale-95"
              >
                <Sparkles className={`w-3.5 h-3.5 ${loadingAI ? 'animate-spin' : ''}`} />
                {loadingAI ? 'Analisi...' : 'Checkup AI'}
              </button>
            </div>
          </div>

          {/* NARRATIVA DELL'AI PRIVATE BANKER (Se presente) */}
          {aiCheckup?.sintesi && (
            <div className="p-3.5 rounded-2xl bg-zinc-950/80 border border-zinc-800/80 text-xs text-zinc-300 space-y-1">
              <span className="text-[11px] font-bold text-blue-400 block">
                Consulenza dell'Analista AI
              </span>
              <p className="leading-relaxed text-zinc-200">{aiCheckup.sintesi}</p>
            </div>
          )}

          {/* 4 PILASTRI DI CONTROLLO INTERATTIVI (Clicca per leggere l'analisi completa) */}
          <div className="space-y-1.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 text-xs">
              {(aiCheckup?.pilastri || healthScore.checks).map((c, idx) => (
                <button
                  type="button"
                  key={idx}
                  onClick={() => setPilastroDettaglio(c)}
                  title="Leggi l'analisi completa"
                  className="w-full text-left p-3.5 bg-zinc-950 hover:bg-zinc-900 border border-zinc-800/80 hover:border-blue-500/50 rounded-2xl flex items-start gap-3 cursor-pointer transition active:scale-[0.99] group shadow-sm"
                >
                  <span className={`w-2.5 h-2.5 rounded-full mt-1 shrink-0 ${c.ok ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <p className="font-bold text-zinc-200 group-hover:text-blue-300 transition text-xs">{c.label}</p>
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                        c.ok ? 'bg-emerald-500/15 text-emerald-400' : 'bg-amber-500/15 text-amber-400'
                      }`}>
                        {c.status}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-400 leading-relaxed line-clamp-2">
                      {c.dettaglio || c.desc}
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 mt-0.5 text-zinc-600 group-hover:text-blue-400 shrink-0 transition" />
                </button>
              ))}
            </div>
          </div>

          {/* 3 CONSIGLI PRATICI PERSONALIZZATI DALL'AI */}
          {aiCheckup?.consigliPratici?.length > 0 && (
            <div className="p-4 rounded-2xl bg-blue-500/5 border border-blue-500/20 space-y-2 text-xs">
              <span className="text-[11px] font-bold text-blue-400 block">
                Consigli strategici personalizzati:
              </span>
              <ul className="space-y-1.5 text-zinc-300">
                {aiCheckup.consigliPratici.map((consiglio, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="text-blue-400 font-bold">•</span>
                    <span>{consiglio}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        </div>
      )}

      {/* MODALE DETTAGLIO CATEGORIA (TORTA) */}
      {dettaglioCat && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end md:items-center justify-center p-0 md:p-4">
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
              <p className="text-xs text-zinc-400 mt-1">Rappresenta il {dettaglioCat.perc.toFixed(1)}% del totale</p>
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
                  <p className="text-xs text-zinc-400">{periodoFiltro === 1 ? 'Totale Annualizzato' : 'Run-Rate Annuo'}</p>
                  <p className="text-lg font-bold">{formatCurrency(dettaglioCat.proiezioneAnnua, nascondiDati)} / anno</p>
                </div>
                <TrendingUp className="w-6 h-6 text-purple-400" />
              </div>
            </div>
            <p className="text-xs text-zinc-500 text-center">
              {periodoFiltro === 0
                ? 'Stai visualizzando il filtro mensile riferito solo al mese corrente.'
                : `Calcolo basato su un periodo analizzato di ${dettaglioCat.mesiAnalizzati.toFixed(1)} mesi.`}
            </p>
          </div>
        </div>
      )}

      {/* MODALE POP-UP TESTO COMPLETO PILASTRO AI */}
      {pilastroDettaglio && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end md:items-center justify-center p-0 md:p-4 animate-in fade-in duration-150">
          <div className="bg-zinc-900 border border-zinc-800 rounded-t-3xl md:rounded-3xl p-6 w-full max-w-md space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto overscroll-contain pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] md:pb-6 animate-in slide-in-from-bottom">
            <ManigliaFoglio onClose={() => setPilastroDettaglio(null)} />
            <div className="flex items-start justify-between gap-2 border-b border-zinc-800 pb-3">
              <div className="flex items-center gap-2.5">
                <span className={`w-3.5 h-3.5 rounded-full shrink-0 ${pilastroDettaglio.ok ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                <div>
                  <h3 className="font-bold text-base text-white">{pilastroDettaglio.label}</h3>
                  <span className={`inline-block text-[10px] font-extrabold px-2 py-0.5 rounded-full mt-0.5 ${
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
                Analisi Completa dell'Analista:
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
        </div>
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
          onSave={(val) => salvaBudget(modalBudgetCat.id, val)}
          nascondiDati={nascondiDati}
        />
      )}
    </div>
  );
}

function ModalImpostaBudget({ categoria, onClose, onSave, nascondiDati }) {
  const [valore, setValore] = useState(categoria.budgetAttuale > 0 ? String(categoria.budgetAttuale) : '');

  function handleSubmit(e) {
    e.preventDefault();
    const num = Math.abs(parseDecimal(valore, 0));
    onSave(num);
  }

  function handleRimuovi() {
    onSave(0);
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end md:items-center justify-center p-0 md:p-4">
      <div className="bg-zinc-900 border border-zinc-800 w-full max-w-sm rounded-t-3xl md:rounded-3xl p-6 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto overscroll-contain pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] md:pb-6 animate-in slide-in-from-bottom">
        <ManigliaFoglio onClose={onClose} />
        <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
          <h3 className="font-bold text-base flex items-center gap-2">
            <Target className="w-4 h-4 text-blue-500" />
            Budget Mensile: {categoria.nome}
          </h3>
          <button onClick={onClose} className="p-2.5 -m-2 rounded-xl hover:bg-zinc-800 text-zinc-400" aria-label="Chiudi">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="text-xs text-zinc-400 block mb-1">Limite massimo mensile (€)</label>
            <input
              type="text"
              inputMode="decimal"
              value={valore}
              onChange={e => setValore(e.target.value)}
              placeholder="Es. 150"
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-3 text-lg font-bold focus:outline-none focus:border-blue-500"
              autoFocus
            />
            <p className="text-[11px] text-zinc-500 mt-1">
              Inserisci 0 o lascia vuoto per rimuovere il budget su questa categoria.
            </p>
          </div>

          <div className="flex gap-2 pt-2">
            {categoria.budgetAttuale > 0 && (
              <button
                type="button"
                onClick={handleRimuovi}
                className="px-3 py-2.5 rounded-xl border border-red-500/30 text-red-400 hover:bg-red-500/10 font-semibold text-xs transition"
              >
                Rimuovi
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl border border-zinc-800 text-zinc-300 hover:bg-zinc-800 font-semibold text-xs transition"
            >
              Annulla
            </button>
            <button
              type="submit"
              className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl font-semibold text-xs transition"
            >
              Salva budget
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
