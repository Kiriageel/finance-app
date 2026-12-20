import React, { useState, useMemo, useDeferredValue, useEffect, useCallback, useRef } from 'react';
import {
  RefreshCw, Settings, Eye, EyeOff, Search, ArrowLeftRight, TrendingUp, Trash2, Pencil, X, Copy, ArrowUpRight, ArrowDownRight, Filter, ChevronDown, PiggyBank, RotateCcw, Calendar, Tag, Users, CheckCircle, Shield, Clock, ChevronRight, Hand, Target, FileText, Cloud, Check
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import { formatCurrency, formatDateIT } from '../utils/format';
import { assertOk, parseDecimal } from '../utils/db';
import { importoMensile, meseCorrenteYM } from '../utils/date';
import { registraOAccoda, eliminaMovimenti, modificaTransazione } from '../utils/operazioni';
import { mappaColoriConti, iconaCategoria, coloreCategoria, COLORI_OBIETTIVI } from '../utils/aspetto';
import { isVersamentoPartner } from '../utils/cointestato';
import RigaTransazione from './RigaTransazione';
import Importo from './Importo';
import BustePagaCard from './BustePagaCard';
import { reportDaVedere, nomeMese } from '../utils/reportMensile';
import { backupDelMeseDaFare } from '../utils/backup';
import { leggiPiani, rateDaPagare, totaleDaPagareNelMese } from '../utils/scadenzeIrregolari';
import { bolletteProssime, totaleBolletteNelMese, NOMI_FORNITURA } from '../utils/bollette';
import ManigliaFoglio from './ManigliaFoglio';
import SelettoreCategoria from './SelettoreCategoria';
import { Layers as IconaTutte, ArrowRightLeft as IconaGiroconto } from 'lucide-react';

// Scelte speciali del filtro per categoria
const FILTRI_CATEGORIA = [
  { id: 'tutti', nome: 'Tutte le categorie', icona: IconaTutte, colore: '#A6A6C8' },
  { id: 'giroconto', nome: 'Solo giroconti', icona: IconaGiroconto, colore: '#6AA2FF' }
];

// Colori della composizione del patrimonio (blu/ambra/verde acqua: distinguibili anche con daltonismo)
const COLORI_COMPOSIZIONE = { liquidita: '#6AA2FF', collezioni: '#F5D565', etf: '#4FC7AC' };

// Importo arrotondato all'euro (tessere della composizione: lo spazio su iPhone è poco)
function formatEuroIntero(val, hidden = false) {
  if (hidden) return '**** €';
  return Math.round(Number(val) || 0).toLocaleString('it-IT') + ' €';
}

// Forme della card del patrimonio (cerchio = liquidità, quarto di cerchio = collezioni, mezzaluna = ETF):
// la dimensione di ognuna segue il peso della voce nel patrimonio. Solo decorative (la composizione esatta
// è nelle tessere e nella barra sotto), SVG puro: nessun costo di avvio.
function FormePatrimonio({ liquidita, collezioni, etf }) {
  const v = { l: Math.max(0, liquidita || 0), c: Math.max(0, collezioni || 0), e: Math.max(0, etf || 0) };
  const tot = v.l + v.c + v.e;
  if (tot <= 0) return null;
  const lato = k => Math.round(28 + 70 * Math.sqrt(v[k] / tot));
  const rl = lato('l'), rc = lato('c'), re = lato('e');
  return (
    <svg className="forme-patrimonio" viewBox="0 0 150 130" aria-hidden="true">
      {v.l > 0 && <circle cx={150 - rl * 0.45} cy={rl * 0.42} r={rl / 2} fill={COLORI_COMPOSIZIONE.liquidita} />}
      {v.c > 0 && <path d={`M150 ${130 - rc} A ${rc} ${rc} 0 0 0 ${150 - rc} 130 L150 130 Z`} fill={COLORI_COMPOSIZIONE.collezioni} />}
      {v.e > 0 && <path d={`M${150 - rl * 0.95 - re} 0 a ${re / 2} ${re / 2} 0 0 0 ${re} 0 Z`} fill={COLORI_COMPOSIZIONE.etf} />}
    </svg>
  );
}

const MESI_BREVI = ['Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu', 'Lug', 'Ago', 'Set', 'Ott', 'Nov', 'Dic'];

// Mese precedente "AAAA-MM" (report aperto dalle azioni rapide quando non ce n'è uno nuovo da vedere)
function meseScorsoYM() {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function chiaveGiorno(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Mini-grafico SVG (niente Recharts: resta nel bundle di avvio senza pesare)
function Sparkline({ valori, colore = '#7B78FF' }) {
  if (!valori || valori.length < 2) return null;
  const min = Math.min(...valori);
  const max = Math.max(...valori);
  const span = max - min || 1;
  const punti = valori.map((v, i) => [(i / (valori.length - 1)) * 100, 30 - ((v - min) / span) * 26]);
  const linea = punti.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(2)},${y.toFixed(2)}`).join(' ');
  const [ux, uy] = punti[punti.length - 1];
  return (
    <div className="relative">
    <svg viewBox="0 0 100 32" preserveAspectRatio="none" className="w-full h-12 overflow-visible" aria-hidden="true">
      <defs>
        <linearGradient id="sparkPatrimonio" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={colore} stopOpacity="0.35" />
          <stop offset="100%" stopColor={colore} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${linea} L100,32 L0,32 Z`} fill="url(#sparkPatrimonio)" />
      <path d={linea} fill="none" stroke={colore} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
    {/* Punto finale in HTML: dentro l'SVG deformato (preserveAspectRatio="none") diventava un ovale */}
    <span
      className="absolute w-2 h-2 -ml-1 -mt-1 rounded-full ring-2 ring-zinc-900"
      style={{ left: `${ux}%`, top: `${(uy / 32) * 100}%`, backgroundColor: colore }}
      aria-hidden="true"
    />
    </div>
  );
}

export default function DashboardTab({
  conti, categorie, transazioni, obiettivi, speseRicorrenti = [], bollette = [], transazioniAnalisi, ricorrentiAnalisi, saldoConti, valoreFisici, valoreETF, patrimonioNetto,
  nascondiDati, setNascondiDati, onRefresh, onPatch, isOnline = true, loading, primoCaricamento = false, datiDaCache = false, notify, onOpenSettings, onNuovaOperazione, bustePaga = [], onRicaricaBustePaga,
  onApriStatistiche, onApriReport, onBackup
}) {
  // Promemoria backup mensile (si aggiorna anche se il backup arriva da un altro dispositivo)
  const [backupDaFare, setBackupDaFare] = useState(() => backupDelMeseDaFare());
  const [backupInCorso, setBackupInCorso] = useState(false);
  useEffect(() => {
    const aggiorna = () => setBackupDaFare(backupDelMeseDaFare());
    window.addEventListener('finance-impostazioni-aggiornate', aggiorna);
    return () => window.removeEventListener('finance-impostazioni-aggiornate', aggiorna);
  }, []);
  async function eseguiBackup() {
    setBackupInCorso(true);
    try {
      const esito = await onBackup();
      if (esito !== 'annullato') {
        setBackupDaFare(backupDelMeseDaFare());
        notify('Backup del mese salvato ✓');
      }
    } finally {
      setBackupInCorso(false);
    }
  }
  // Primi giorni del mese: promemoria del report del mese concluso (finché non lo apri)
  const [reportNuovo] = useState(() => reportDaVedere());
  const [ricerca, setRicerca] = useState('');
  const [editTx, setEditTx] = useState(null);

  // Filtri avanzati
  const [showFiltri, setShowFiltri] = useState(false);
  const [filtroConto, setFiltroConto] = useState('tutti');
  const [filtroCategoria, setFiltroCategoria] = useState('tutti');
  const [filtroTipo, setFiltroTipo] = useState('tutti'); // 'tutti' | 'entrate' | 'uscite' | 'giroconti'
  const [filtroMese, setFiltroMese] = useState('tutti'); // 'tutti' | 'YYYY-MM'
  // Filtri rapidi (chip sotto la ricerca)
  const [filtroGiorni, setFiltroGiorni] = useState(0);   // 0 = nessun limite, altrimenti ultimi N giorni
  const [filtroMinimo, setFiltroMinimo] = useState(0);   // importo minimo in valore assoluto
  const [filtroTagAttivo, setFiltroTagAttivo] = useState(null);

  // Estrazione automatica di tutti i #tag presenti nelle note transazioni
  const listaTagDisponibili = useMemo(() => {
    const conteggi = {};
    const tagRegex = /#([\w\u00C0-\u017F]+)/g;
    transazioni.forEach(t => {
      if (!t.nota) return;
      let match;
      while ((match = tagRegex.exec(t.nota)) !== null) {
        const tag = `#${match[1]}`;
        conteggi[tag] = (conteggi[tag] || 0) + 1;
      }
    });
    return Object.entries(conteggi)
      .sort((a, b) => b[1] - a[1])
      .map(([tag, count]) => ({ tag, count }));
  }, [transazioni]);

  // Paginazione
  const [limiteVisibili, setLimiteVisibili] = useState(15);

  // Calcoli di budget e andamento sulla tua parte (conti cointestati alla tua quota): la lista
  // movimenti e le scadenze mostrano invece gli importi reali
  const txAnalisi = transazioniAnalisi || transazioni;
  const ricAnalisi = ricorrentiAnalisi || speseRicorrenti;

  // Calcolo Liquidità Libera (Safe to Spend): esclude le spese ricorrenti rimanenti nel mese corrente
  const speseRimanentiMese = useMemo(() => {
    const oggi = new Date();
    const fineMese = new Date(oggi.getFullYear(), oggi.getMonth() + 1, 0, 23, 59, 59);

    return (ricAnalisi || [])
      .filter(s => {
        const imp = Number(s.importo || 0);
        if (imp <= 0) return false;
        if (!s.data_prossima_scadenza) return false;
        const dt = new Date(s.data_prossima_scadenza);
        return dt >= oggi && dt <= fineMese;
      })
      .reduce((tot, s) => tot + Number(s.importo || 0), 0);
  }, [ricAnalisi]);

  // Scadenze irregolari (condominio, bollette): lette al montaggio del tab, già aggiornate dalla sincronizzazione
  const pianiIrregolari = useMemo(() => leggiPiani(), []);
  const liquiditaLibera = saldoConti - speseRimanentiMese - totaleDaPagareNelMese(pianiIrregolari) - totaleBolletteNelMese(bollette);

  // Modello di Cash Flow Operativo e Budget Giornaliero Sostenibile (esclude outlier come auto da 22.000€)
  const stimaBudgetOperativo = useMemo(() => {
    const oggi = new Date();
    const meseCorrenteYM = `${oggi.getFullYear()}-${String(oggi.getMonth() + 1).padStart(2, '0')}`;
    const fineMese = new Date(oggi.getFullYear(), oggi.getMonth() + 1, 0).getDate();
    const giorniRimanenti = Math.max(1, fineMese - oggi.getDate() + 1);

    // 1. Costi fissi totali (mutuo, bollette, fibra, pac ETF) escludendo giroconti tra propri conti
    const impegniFissi = (ricAnalisi || []).filter(s => !s.conto_destinazione_id);
    // Normalizzati al mese: una spesa annuale da 600€ pesa 50€/mese, non 600€
    const costiFissiMese = impegniFissi.reduce((tot, s) => tot + importoMensile(s), 0);

    // 2. Entrate ordinarie correnti e media storica knowledge base (escludendo entrate straordinarie)
    const stipendioBase = parseFloat(localStorage.getItem('finance_app_monthly_salary')) || 2180;
    const SOGLIA_ENTRATA_EXTRA = Math.max(3500, stipendioBase * 1.6);
    const PAROLE_EXTRA = ['vendita auto', 'eredit', 'tfr', 'liquidazione', 'rimborso 730'];

    let entrateOrdinarieCorrenti = 0;
    const entrateOrdinariePassate = {};

    txAnalisi.forEach(t => {
      if (!t.data || !t.categoria_id) return;
      const imp = Number(t.importo || 0);
      if (imp <= 0) return;

      const notaLower = (t.nota || '').toLowerCase();
      const isExtra = imp >= SOGLIA_ENTRATA_EXTRA || PAROLE_EXTRA.some(p => notaLower.includes(p));
      if (isExtra) return; // Esclude entrate straordinarie dal budget operativo quotidiano!

      const ym = t.data.substring(0, 7);
      if (t.data.startsWith(meseCorrenteYM)) {
        entrateOrdinarieCorrenti += imp;
      } else {
        entrateOrdinariePassate[ym] = (entrateOrdinariePassate[ym] || 0) + imp;
      }
    });

    const listaPassata = Object.values(entrateOrdinariePassate);
    const mediaPassata = listaPassata.length > 0
      ? listaPassata.reduce((a, b) => a + b, 0) / listaPassata.length
      : 0;

    const stipendioGiaArrivato = entrateOrdinarieCorrenti >= (stipendioBase * 0.75);
    const entrateMesePreviste = stipendioGiaArrivato
      ? entrateOrdinarieCorrenti
      : (mediaPassata >= 1000 ? mediaPassata : stipendioBase);

    // 3. Spese ordinarie correnti del mese ESCLUDENDO outlier eccezionali (es. acquisto auto da 22.000€)
    const SOGLIA_OUTLIER_EXTRA = 1500;
    let speseOrdinarieCorrenti = 0;
    let speseExtraUnaTantum = 0;

    txAnalisi.forEach(t => {
      if (!t.data || !t.data.startsWith(meseCorrenteYM) || !t.categoria_id) return;
      const imp = Number(t.importo || 0);
      if (imp < 0) {
        const absVal = Math.abs(imp);
        if (absVal >= SOGLIA_OUTLIER_EXTRA) {
          speseExtraUnaTantum += absVal;
        } else {
          speseOrdinarieCorrenti += absVal;
        }
      }
    });

    // 4. Budget operativo residuo e quota giornaliera sostenibile
    const budgetResiduoMese = entrateMesePreviste > 0
      ? (entrateMesePreviste - costiFissiMese - speseOrdinarieCorrenti)
      : Math.max(0, liquiditaLibera - speseOrdinarieCorrenti);

    const budgetGiornaliero = budgetResiduoMese > 0
      ? budgetResiduoMese / giorniRimanenti
      : 0;

    return {
      entrateMesePreviste,
      costiFissiMese,
      speseOrdinarieCorrenti,
      speseExtraUnaTantum,
      budgetResiduoMese,
      budgetGiornaliero,
      giorniRimanenti,
      isSurplus: budgetResiduoMese >= 0
    };
  }, [txAnalisi, ricAnalisi, liquiditaLibera]);

  // Riepilogo settimanale rapido (ultimi 7 giorni vs 7 giorni precedenti)
  const digestSettimanale = useMemo(() => {
    const oggi = new Date();
    const setteGiorniFa = new Date(oggi);
    setteGiorniFa.setDate(oggi.getDate() - 7);
    const quattordiciGiorniFa = new Date(oggi);
    quattordiciGiorniFa.setDate(oggi.getDate() - 14);

    let spesa7gg = 0;
    let spesa14gg = 0;

    txAnalisi.forEach(t => {
      if (!t.data || !t.categoria_id) return;
      const imp = Number(t.importo || 0);
      if (imp >= 0) return;
      const dt = new Date(t.data);
      if (dt >= setteGiorniFa && dt <= oggi) {
        spesa7gg += Math.abs(imp);
      } else if (dt >= quattordiciGiorniFa && dt < setteGiorniFa) {
        spesa14gg += Math.abs(imp);
      }
    });

    const deltaPerc = spesa14gg > 0 ? ((spesa7gg - spesa14gg) / spesa14gg) * 100 : null;
    return { spesa7gg, spesa14gg, deltaPerc };
  }, [txAnalisi]);

  // Calcolo mesi autonomia Fondo di Emergenza
  const mesiFondoEmergenza = useMemo(() => {
    const costoMensileStimato = Math.max(500, stimaBudgetOperativo.costiFissiMese + stimaBudgetOperativo.speseOrdinarieCorrenti);
    return (saldoConti / costoMensileStimato).toFixed(1);
  }, [saldoConti, stimaBudgetOperativo]);

  // Barra di composizione del patrimonio: solo le parti positive (un saldo negativo non ha "spazio" in una barra)
  const composizione = useMemo(() => {
    const parti = [
      { chiave: 'liquidita', nome: 'Liquidità', valore: Math.max(0, saldoConti), colore: COLORI_COMPOSIZIONE.liquidita },
      { chiave: 'collezioni', nome: 'Collezioni', valore: Math.max(0, valoreFisici), colore: COLORI_COMPOSIZIONE.collezioni },
      { chiave: 'etf', nome: 'ETF', valore: Math.max(0, valoreETF), colore: COLORI_COMPOSIZIONE.etf }
    ].filter(p => p.valore > 0);
    const totale = parti.reduce((s, p) => s + p.valore, 0);
    if (totale <= 0) return null;
    for (const p of parti) p.titolo = `${p.nome}: ${Math.round((p.valore / totale) * 100)}%`;
    return { parti, descrizione: `Composizione del patrimonio: ${parti.map(p => p.titolo).join(', ')}` };
  }, [saldoConti, valoreFisici, valoreETF]);

  // Spese anticipate da farsi rimborsare (#rimborsabile)
  const creditiDaRiscuotere = useMemo(() => {
    return transazioni
      .filter(t => (t.nota || '').toLowerCase().includes('#rimborsabile'))
      .map(t => ({
        ...t,
        importoAssoluto: Math.abs(Number(t.importo || 0))
      }));
  }, [transazioni]);

  const totaleCrediti = useMemo(() => {
    return creditiDaRiscuotere.reduce((s, t) => s + t.importoAssoluto, 0);
  }, [creditiDaRiscuotere]);

  async function segnaComeRimborsato(tx) {
    if (richiedeRete(tx)) return;
    try {
      const nuovaNota = (tx.nota || '').replace(/#rimborsabile/gi, '#rimborsato').trim();
      assertOk(await supabase.from('transazioni').update({ nota: nuovaNota }).eq('id', tx.id));
      onPatch({ transazioniModificate: [{ id: tx.id, nota: nuovaNota }] });
      notify('Segnato come rimborsato!');
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  // Alert scadenze spese ricorrenti nei prossimi 7 giorni
  const speseInScadenza = useMemo(() => {
    const oggi = new Date();
    const limite7gg = new Date(oggi);
    limite7gg.setDate(oggi.getDate() + 7);

    return (speseRicorrenti || [])
      .filter(s => {
        const imp = Number(s.importo || 0);
        if (imp <= 0 || !s.data_prossima_scadenza) return false;
        const dt = new Date(s.data_prossima_scadenza);
        return dt >= oggi && dt <= limite7gg;
      })
      .map(s => {
        const dt = new Date(s.data_prossima_scadenza);
        const diffDays = Math.ceil((dt - oggi) / (1000 * 60 * 60 * 24));
        return {
          ...s,
          diffDays,
          labelDiff: diffDays === 0 ? 'Oggi' : diffDays === 1 ? 'Domani' : `Tra ${diffDays} giorni`
        };
      })
      .concat(rateDaPagare(pianiIrregolari, oggi, 7).map(({ piano, rata, giorni }) => ({
        id: rata.id,
        nome: piano.nome,
        importo: rata.importo,
        irregolare: true,
        diffDays: giorni,
        labelDiff: giorni < 0 ? 'In ritardo' : giorni === 0 ? 'Oggi' : giorni === 1 ? 'Domani' : `Tra ${giorni} giorni`
      })))
      .concat(bolletteProssime(bollette, oggi, 7).map(b => ({
        id: `bolletta-${b.id}`,
        nome: `Bolletta ${b.fornitore} ${NOMI_FORNITURA[b.fornitura] || ''}${b.domiciliata ? ' (addebito automatico)' : ''}`,
        importo: Number(b.importo),
        diffDays: b.giorni,
        labelDiff: b.giorni < 0 ? (b.domiciliata ? 'Da registrare' : 'In ritardo') : b.giorni === 0 ? 'Oggi' : b.giorni === 1 ? 'Domani' : `Tra ${b.giorni} giorni`
      })))
      .sort((a, b) => a.diffDays - b.diffDays);
  }, [speseRicorrenti, pianiIrregolari, bollette]);

  const mappaConti = useMemo(() => Object.fromEntries(conti.map(c => [c.id, c])), [conti]);
  const mappaCat = useMemo(() => Object.fromEntries(categorie.map(c => [c.id, c])), [categorie]);

  // Lista di tutti i mesi disponibili nelle transazioni per il selettore
  const listaMesi = useMemo(() => {
    const setMesi = new Set();
    transazioni.forEach(t => {
      if (t.data) {
        const ym = t.data.substring(0, 7);
        setMesi.add(ym);
      }
    });
    return Array.from(setMesi).sort().reverse();
  }, [transazioni]);

  // Calcolo Riepilogo Mensile (Mese Corrente)
  const riepilogoMese = useMemo(() => {
    const oggi = new Date();
    const meseCorrenteYM = `${oggi.getFullYear()}-${String(oggi.getMonth() + 1).padStart(2, '0')}`;
    
    let entrate = 0;
    let uscite = 0;

    transazioni.forEach(t => {
      if (!t.data || !t.data.startsWith(meseCorrenteYM)) return;
      if (!t.categoria_id) return; // Esclude giroconti e versamenti obiettivi dal cashflow puro
      const imp = Number(t.importo) || 0;
      if (imp > 0) {
        entrate += imp;
      } else if (imp < 0) {
        uscite += Math.abs(imp);
      }
    });

    const risparmio = entrate - uscite;
    const savingRate = entrate > 0 ? (risparmio / entrate) * 100 : null;

    return {
      entrate,
      uscite,
      risparmio,
      savingRate,
      nomeMese: oggi.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' })
    };
  }, [transazioni]);

  // La lista si aggiorna con priorità bassa: la digitazione nella ricerca resta fluida anche con migliaia di movimenti
  const ricercaDeferred = useDeferredValue(ricerca);
  const ricercaAttiva = ricercaDeferred.trim().length > 0;

  // Indice testuale costruito una sola volta (non ad ogni tasto premuto)
  const indiceRicerca = useMemo(() => {
    if (!ricercaAttiva) return null;
    const idx = new Map();
    for (const t of transazioni) {
      const catNome = mappaCat[t.categoria_id]?.nome || 'giroconto';
      const contoNome = mappaConti[t.conto_id]?.nome || '';
      idx.set(t.id, `${catNome}\u0000${contoNome}\u0000${t.nota || ''}\u0000${formatDateIT(t.data)}`.toLowerCase());
    }
    return idx;
  }, [ricercaAttiva, transazioni, mappaCat, mappaConti]);

  // Filtro transazioni
  const transazioniFiltrateTutte = useMemo(() => {
    const q = ricercaDeferred.trim().toLowerCase();
    const tagRegex = filtroTagAttivo
      ? new RegExp(`${filtroTagAttivo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w\\u00C0-\\u017F])`, 'i')
      : null;

    let dataMinima = null;
    if (filtroGiorni > 0) {
      dataMinima = new Date();
      dataMinima.setHours(0, 0, 0, 0);
      dataMinima.setDate(dataMinima.getDate() - (filtroGiorni - 1));
    }

    return transazioni.filter(t => {
      // Ricerca testo
      if (q && indiceRicerca && !indiceRicerca.get(t.id)?.includes(q)) return false;

      // Filtro Conto
      if (filtroConto !== 'tutti' && t.conto_id !== filtroConto) return false;

      // Filtro Categoria
      if (filtroCategoria !== 'tutti') {
        if (filtroCategoria === 'giroconto') {
          if (t.categoria_id) return false;
        } else if (t.categoria_id !== filtroCategoria) {
          return false;
        }
      }

      // Filtro Tipo
      if (filtroTipo === 'entrate' && (!t.categoria_id || Number(t.importo) <= 0)) return false;
      if (filtroTipo === 'uscite' && (!t.categoria_id || Number(t.importo) >= 0)) return false;
      if (filtroTipo === 'giroconti' && t.categoria_id) return false;

      // Filtro Mese
      if (filtroMese !== 'tutti' && (!t.data || !t.data.startsWith(filtroMese))) return false;

      // Filtri rapidi
      if (dataMinima && (!t.data || new Date(t.data) < dataMinima)) return false;
      if (filtroMinimo > 0 && Math.abs(Number(t.importo) || 0) < filtroMinimo) return false;

      // Filtro per #Tag
      // (match esatto: "#casa" non deve includere "#casalinghi")
      if (tagRegex && !tagRegex.test(t.nota || '')) return false;

      return true;
    });
  }, [transazioni, ricercaDeferred, indiceRicerca, filtroConto, filtroCategoria, filtroTipo, filtroMese, filtroTagAttivo, filtroGiorni, filtroMinimo]);

  const txVisibili = useMemo(() => {
    return transazioniFiltrateTutte.slice(0, limiteVisibili);
  }, [transazioniFiltrateTutte, limiteVisibili]);

  const filtriAttiviCount = useMemo(() => {
    let count = 0;
    if (filtroConto !== 'tutti') count++;
    if (filtroCategoria !== 'tutti') count++;
    if (filtroTipo !== 'tutti') count++;
    if (filtroMese !== 'tutti') count++;
    if (filtroGiorni > 0) count++;
    if (filtroMinimo > 0) count++;
    return count;
  }, [filtroConto, filtroCategoria, filtroTipo, filtroMese, filtroGiorni, filtroMinimo]);

  // Chip dei filtri rapidi: ognuno si attiva/disattiva con un tocco
  const meseScorso = useMemo(() => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }, []);
  const filtriRapidi = [
    { id: 'mese', label: 'Questo mese', attivo: filtroMese === meseCorrenteYM(), applica: on => { setFiltroMese(on ? meseCorrenteYM() : 'tutti'); setFiltroGiorni(0); } },
    { id: 'scorso', label: 'Mese scorso', attivo: filtroMese === meseScorso, applica: on => { setFiltroMese(on ? meseScorso : 'tutti'); setFiltroGiorni(0); } },
    { id: '7g', label: 'Ultimi 7 giorni', attivo: filtroGiorni === 7, applica: on => { setFiltroGiorni(on ? 7 : 0); if (on) setFiltroMese('tutti'); } },
    { id: 'uscite', label: 'Uscite', attivo: filtroTipo === 'uscite', applica: on => setFiltroTipo(on ? 'uscite' : 'tutti') },
    { id: 'entrate', label: 'Entrate', attivo: filtroTipo === 'entrate', applica: on => setFiltroTipo(on ? 'entrate' : 'tutti') },
    { id: '100', label: 'Sopra 100 €', attivo: filtroMinimo === 100, applica: on => setFiltroMinimo(on ? 100 : 0) },
    { id: '500', label: 'Sopra 500 €', attivo: filtroMinimo === 500, applica: on => setFiltroMinimo(on ? 500 : 0) }
  ];

  const coloriConti = useMemo(() => mappaColoriConti(conti), [conti]);

  // Movimenti visibili raggruppati per giorno (intestazione + totale del giorno, giroconti esclusi)
  const gruppiGiorno = useMemo(() => {
    const oggi = new Date();
    const ieri = new Date(oggi.getFullYear(), oggi.getMonth(), oggi.getDate() - 1);
    const kOggi = chiaveGiorno(oggi);
    const kIeri = chiaveGiorno(ieri);
    const gruppi = [];
    let corrente = null;
    for (const tx of txVisibili) {
      const d = new Date(tx.data);
      const k = chiaveGiorno(d);
      if (!corrente || corrente.chiave !== k) {
        const etichetta = k === kOggi ? 'Oggi' : k === kIeri ? 'Ieri'
          : d.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', ...(d.getFullYear() !== oggi.getFullYear() ? { year: 'numeric' } : {}) });
        corrente = { chiave: k, etichetta, totale: 0, items: [] };
        gruppi.push(corrente);
      }
      corrente.items.push(tx);
      if (tx.categoria_id) corrente.totale += Number(tx.importo) || 0;
    }
    return gruppi;
  }, [txVisibili]);

  // Andamento ultimi 6 mesi (stesso metodo di Statistiche: flussi categorizzati, asset al valore attuale)
  const andamento = useMemo(() => {
    const oggi = new Date();
    const flussi = {};
    for (const t of txAnalisi) {
      if (!t.data || !t.categoria_id) continue;
      const ym = t.data.substring(0, 7);
      flussi[ym] = (flussi[ym] || 0) + (Number(t.importo) || 0);
    }
    let valore = Number(saldoConti || 0) + Number(valoreFisici || 0) + Number(valoreETF || 0);
    const valori = [valore];
    const etichette = ['Oggi'];
    for (let i = 0; i < 5; i++) {
      const d = new Date(oggi.getFullYear(), oggi.getMonth() - i, 1);
      valore -= flussi[`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`] || 0;
      const fineMesePrec = new Date(d.getFullYear(), d.getMonth(), 0);
      valori.unshift(valore);
      etichette.unshift(`fine ${MESI_BREVI[fineMesePrec.getMonth()]}`);
    }
    return { valori, etichette, deltaMese: valori[valori.length - 1] - valori[valori.length - 2] };
  }, [txAnalisi, saldoConti, valoreFisici, valoreETF]);

  // Budget del mese (impostati in Statistiche): totale, proiezione a fine mese e categorie a rischio
  const budgetMese = useMemo(() => {
    let budgetMap = {};
    try { budgetMap = JSON.parse(localStorage.getItem('finance_app_budget_categorie') || '{}') || {}; } catch { budgetMap = {}; }
    const ids = Object.keys(budgetMap).filter(id => Number(budgetMap[id]) > 0);
    if (ids.length === 0) return null;
    const oggi = new Date();
    const ym = `${oggi.getFullYear()}-${String(oggi.getMonth() + 1).padStart(2, '0')}`;
    const spesaPerCat = {};
    for (const t of txAnalisi) {
      if (!t.categoria_id || !t.data?.startsWith(ym)) continue;
      const imp = Number(t.importo) || 0;
      if (imp < 0) spesaPerCat[t.categoria_id] = (spesaPerCat[t.categoria_id] || 0) - imp;
    }
    const giorniMese = new Date(oggi.getFullYear(), oggi.getMonth() + 1, 0).getDate();
    let budget = 0;
    let spesa = 0;
    const perCategoria = [];
    for (const id of ids) {
      const cat = categorie.find(c => c.id === id);
      if (!cat) continue;
      const b = Number(budgetMap[id]);
      const sp = spesaPerCat[id] || 0;
      budget += b;
      spesa += sp;
      perCategoria.push({ cat, budget: b, spesa: sp, perc: (sp / b) * 100 });
    }
    if (budget <= 0) return null;
    const perc = (spesa / budget) * 100;
    const proiezione = (spesa / Math.max(1, oggi.getDate())) * giorniMese;
    return {
      budget, spesa, perc, proiezione,
      giorniRimasti: giorniMese - oggi.getDate(),
      aRischio: perCategoria.filter(c => c.perc >= 80).sort((a, b) => b.perc - a.perc).slice(0, 3),
      perCategoria: [...perCategoria].sort((a, b) => b.perc - a.perc)
    };
  }, [txAnalisi, categorie]);

  // Suggerimento gesti, mostrato una volta sui dispositivi touch
  const [mostraSuggerimentoSwipe, setMostraSuggerimentoSwipe] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia?.('(hover: none)').matches && !localStorage.getItem('finance_app_hint_swipe')
  );
  function chiudiSuggerimentoSwipe() {
    localStorage.setItem('finance_app_hint_swipe', '1');
    setMostraSuggerimentoSwipe(false);
  }

  // Azioni passate alle righe: riferimenti stabili (le righe sono memo) che usano sempre lo stato aggiornato
  const azioniRef = useRef(null);
  azioniRef.current = {
    modifica: (tx) => { if (!richiedeRete(tx)) setEditTx(tx); },
    duplica: (tx) => duplicaTx(tx),
    elimina: (tx) => eliminaTx(tx)
  };
  const onModificaRiga = useCallback(tx => azioniRef.current.modifica(tx), []);
  const onDuplicaRiga = useCallback(tx => azioniRef.current.duplica(tx), []);
  const onEliminaRiga = useCallback(tx => azioniRef.current.elimina(tx), []);

  function resetFiltri() {
    setRicerca('');
    setFiltroTagAttivo(null);
    setFiltroConto('tutti');
    setFiltroCategoria('tutti');
    setFiltroTipo('tutti');
    setFiltroMese('tutti');
    setFiltroGiorni(0);
    setFiltroMinimo(0);
    setLimiteVisibili(15);
  }

  // Senza rete si possono AGGIUNGERE operazioni (coda offline), non modificarle o eliminarle
  function richiedeRete(tx) {
    if (tx?._inAttesa) {
      notify('Operazione ancora in attesa di sincronizzazione: potrai modificarla appena torna la rete.', 'error');
      return true;
    }
    if (!isOnline) {
      notify('Serve la connessione per modificare o eliminare le operazioni.', 'error');
      return true;
    }
    return false;
  }

  async function duplicaTx(tx) {
    try {
      const { patch, inCoda } = await registraOAccoda({
        transazioni: [{
          conto_id: tx.conto_id,
          categoria_id: tx.categoria_id,
          importo: Number(tx.importo || 0),
          data: new Date().toISOString(),
          nota: tx.nota || ''
        }]
      });
      onPatch(patch);
      notify(inCoda ? 'Duplicata offline: verrà sincronizzata appena torna la rete.' : 'Transazione duplicata a oggi!');
    } catch (err) {
      notify(err.message || 'Errore durante la duplicazione', 'error');
    }
  }

  async function eliminaTx(tx) {
    if (richiedeRete(tx)) return;
    const isVersamentoObiettivo = !tx.categoria_id && tx.nota?.startsWith('Versamento: ');
    // Il versamento del/della partner sul cointestato è un movimento singolo, non metà di un giroconto
    const gemellaGiroconto = !tx.categoria_id && !isVersamentoObiettivo && !isVersamentoPartner(tx)
      ? transazioni.find(other =>
          other.id !== tx.id &&
          !other.categoria_id &&
          other.conto_id !== tx.conto_id &&
          other.data === tx.data &&
          Math.abs(Number(other.importo) + Number(tx.importo)) < 0.0001
        )
      : null;

    const msg = gemellaGiroconto
      ? 'Eliminare entrambe le parti di questo giroconto e ripristinare i saldi dei due conti?'
      : 'Eliminare questa transazione e ripristinare il saldo del conto?';
    if (!confirm(msg)) return;

    try {
      let ob = null;
      if (isVersamentoObiettivo && obiettivi?.length) {
        const nomeOb = tx.nota.replace(/^Versamento:s*/, '').trim();
        ob = obiettivi.find(o => o.nome === nomeOb) || null;
      }
      const patch = await eliminaMovimenti({
        transazioni: gemellaGiroconto ? [tx, gemellaGiroconto] : [tx],
        obiettivoId: ob?.id || null,
        obiettivoDelta: ob ? -Math.abs(Number(tx.importo)) : 0
      });
      onPatch(patch);
      notify(gemellaGiroconto ? 'Giroconto eliminato' : 'Transazione eliminata');
    } catch (err) {
      notify(err.message || 'Errore durante eliminazione', 'error');
    }
  }

  const oraDelGiorno = new Date().getHours();
  const saluto = oraDelGiorno < 13 ? 'Buongiorno' : oraDelGiorno < 18 ? 'Buon pomeriggio' : 'Buonasera';

  return (
    <div className="space-y-6">
      {/* HEADER DASHBOARD */}
      <div className="flex items-center justify-between">
        <div className="min-w-0 flex items-center gap-3">
          <img src="/icon-192.png" alt="" className="w-11 h-11 rounded-full shrink-0" />
          <div className="min-w-0">
          <p className="text-xs font-semibold text-zinc-400">{saluto}</p>
          <h2 className="text-xl font-extrabold leading-tight">Dashboard</h2>
          {datiDaCache && (
            <p className="text-[11px] text-zinc-500 flex items-center gap-1 mt-0.5">
              <Clock className="w-3 h-3" />
              {isOnline ? 'Dati salvati sul dispositivo, aggiornamento in corso…' : 'Offline: ultimi dati salvati sul dispositivo'}
            </p>
          )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={onRefresh}
            className="w-10 h-10 flex items-center justify-center rounded-full bg-zinc-900 border border-white/5 hover:bg-zinc-800 transition"
            title="Aggiorna dati e prezzi"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-blue-400' : 'text-zinc-300'}`} />
          </button>
          <button
            onClick={onOpenSettings}
            className="w-10 h-10 flex items-center justify-center rounded-full bg-zinc-900 border border-white/5 hover:bg-zinc-800 transition"
            title="Backup & impostazioni"
          >
            <Settings className="w-4 h-4 text-zinc-300" />
          </button>
        </div>
      </div>

      {/* Su iPad e PC le card in due colonne (mockup); su iPhone una sotto l'altra */}
      <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr] lg:items-start">
      <div className="space-y-6 min-w-0">
      {/* CARD PATRIMONIO NETTO: fondo nero con forme geometriche proporzionali alla composizione */}
      <div className="relative overflow-hidden bg-black border border-white/10 rounded-[28px] p-6">
        {!primoCaricamento && !nascondiDati && (
          <FormePatrimonio liquidita={saldoConti} collezioni={valoreFisici} etf={valoreETF} />
        )}
        <div className="relative flex items-center gap-1 mb-2 -ml-0.5">
          <span className="text-sm font-semibold text-zinc-400">Patrimonio netto</span>
          <button
            onClick={() => setNascondiDati(!nascondiDati)}
            className="p-2 rounded-full hover:bg-zinc-800 text-blue-400 transition"
            title={nascondiDati ? 'Mostra importi' : 'Nascondi importi'}
          >
            {nascondiDati ? <EyeOff className="w-5 h-5 text-zinc-400" /> : <Eye className="w-5 h-5" />}
          </button>
        </div>
        {primoCaricamento ? (
          <div className="h-10 md:h-12 w-56 my-2 rounded-xl bg-zinc-800/80 animate-pulse" aria-label="Caricamento" />
        ) : (
          <div className="relative">
            <Importo
              valore={patrimonioNetto}
              nascosto={nascondiDati}
              className={`cifra block text-[2.5rem] leading-none md:text-6xl font-extrabold mt-2 ${patrimonioNetto < 0 ? 'text-red-400' : 'text-white'}`}
            />
            <div className="flex items-center gap-2 mt-3 text-xs">
              <span className={`px-2 py-0.5 rounded-full font-bold ${andamento.deltaMese >= 0 ? 'bg-emerald-500/15 text-emerald-400' : 'bg-red-500/15 text-red-400'}`}>
                {andamento.deltaMese >= 0 && !nascondiDati ? '+' : ''}{formatCurrency(andamento.deltaMese, nascondiDati)}
              </span>
              <span className="text-zinc-500">da inizio mese</span>
            </div>
            <div className="mt-3 -mx-1" title={nascondiDati ? undefined : andamento.etichette.map((e, i) => `${e}: ${formatCurrency(andamento.valori[i])}`).join('\n')}>
              <Sparkline valori={andamento.valori} colore={andamento.deltaMese >= 0 ? '#45DE9C' : '#FF7A6B'} />
              <div className="flex justify-between text-[10px] text-zinc-500 px-1 mt-0.5">
                <span>{andamento.etichette[0]}</span>
                <span>oggi</span>
              </div>
            </div>
          </div>
        )}
        {/* Composizione: tre tessere etichettate + barra proporzionale (colori distinguibili anche con daltonismo) */}
        <div className="relative grid grid-cols-3 gap-2 mt-4 text-xs md:text-sm" role="group" aria-label={composizione?.descrizione}>
          {[
            { nome: 'Liquidità', valore: saldoConti, colore: COLORI_COMPOSIZIONE.liquidita },
            { nome: 'Collezioni', valore: valoreFisici, colore: COLORI_COMPOSIZIONE.collezioni },
            { nome: 'ETF', valore: valoreETF, colore: COLORI_COMPOSIZIONE.etf }
          ].map(voce => (
            <div key={voce.nome} className="bg-zinc-900 rounded-2xl px-3 py-2.5 min-w-0">
              <p className="text-zinc-400 font-semibold text-[11px] md:text-xs flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: voce.colore }} aria-hidden="true" />
                {voce.nome}
              </p>
              <p className="cifra font-bold text-sm md:text-base mt-0.5 whitespace-nowrap truncate">{formatEuroIntero(voce.valore, nascondiDati)}</p>
            </div>
          ))}
        </div>
      </div>

      {/* AZIONI RAPIDE: aprono il pannello "+" già sul tipo giusto, o l'ultimo report */}
      {onNuovaOperazione && (
        <div className="grid grid-cols-4 gap-2">
          {[
            { etichetta: 'Operazione', Icona: ArrowDownRight, tipo: 0, primaria: true },
            { etichetta: 'Giroconto', Icona: ArrowLeftRight, tipo: 1 },
            { etichetta: 'Obiettivo', Icona: Target, tipo: 2 },
          ].map(({ etichetta, Icona, tipo, primaria }) => (
            <button
              key={etichetta}
              type="button"
              onClick={() => onNuovaOperazione(tipo)}
              className="flex flex-col items-center gap-1.5 text-xs font-semibold text-zinc-400 active:scale-95 transition"
            >
              <span className={`w-14 h-14 rounded-[18px] flex items-center justify-center ${primaria ? 'bg-lavanda text-inchiostro' : 'bg-zinc-900 border border-white/5 text-zinc-100'}`}>
                <Icona className="w-5 h-5" />
              </span>
              {etichetta}
            </button>
          ))}
          <button
            type="button"
            onClick={() => (onApriReport ? onApriReport(reportNuovo || meseScorsoYM()) : onApriStatistiche?.())}
            className="flex flex-col items-center gap-1.5 text-xs font-semibold text-zinc-400 active:scale-95 transition"
          >
            <span className="w-14 h-14 rounded-[18px] flex items-center justify-center bg-zinc-900 border border-white/5 text-zinc-100">
              <FileText className="w-5 h-5" />
            </span>
            Report
          </button>
        </div>
      )}

      {/* STIPENDIO DALLA BUSTA PAGA (email): da confermare con un tocco */}
      <BustePagaCard
        bustePaga={bustePaga}
        conti={conti}
        categorie={categorie}
        transazioni={transazioni}
        isOnline={isOnline}
        nascondiDati={nascondiDati}
        onPatch={onPatch}
        onRicarica={onRicaricaBustePaga || (() => {})}
        notify={notify}
      />

      {/* ENTRATE E USCITE DEL MESE: due riquadri colorati (mockup) */}
      <div className="grid grid-cols-2 gap-3">
        <div className="bg-emerald-500/10 rounded-[20px] p-4 min-w-0">
          <p className="text-xs font-semibold text-emerald-400 flex items-center gap-1.5">
            <ArrowDownRight className="w-3.5 h-3.5 shrink-0" /> Entrate del mese
          </p>
          <Importo valore={riepilogoMese.entrate} nascosto={nascondiDati} className="cifra block text-xl md:text-2xl font-extrabold mt-1.5 whitespace-nowrap truncate" />
        </div>
        <div className="bg-red-500/10 rounded-[20px] p-4 min-w-0">
          <p className="text-xs font-semibold text-red-400 flex items-center gap-1.5">
            <ArrowUpRight className="w-3.5 h-3.5 shrink-0" /> Uscite del mese
          </p>
          <Importo valore={-riepilogoMese.uscite} nascosto={nascondiDati} className="cifra block text-xl md:text-2xl font-extrabold mt-1.5 whitespace-nowrap truncate" />
        </div>
      </div>

      {/* ANCORA SPENDIBILE: disponibilità del mese, ritmo giornaliero, cuscinetto, risparmio, ultimi 7 giorni */}
      <div className="bg-zinc-900 border border-white/5 rounded-3xl p-4">
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-zinc-400">Ancora spendibile</p>
            <Importo valore={stimaBudgetOperativo.budgetResiduoMese} nascosto={nascondiDati} className="cifra block text-xl font-extrabold mt-0.5 whitespace-nowrap" />
          </div>
          {speseRimanentiMese > 0 && (
            <div className="text-right min-w-0" title="Liquidità meno le spese fisse ancora da pagare questo mese">
              <p className="text-xs font-semibold text-zinc-400">Liquidità libera</p>
              <Importo valore={liquiditaLibera} nascosto={nascondiDati} className="cifra block text-base font-bold mt-0.5 whitespace-nowrap" />
            </div>
          )}
        </div>

        {/* Barra speso / risparmiato sulle entrate del mese */}
        {riepilogoMese.entrate > 0 && (
          <div className="mt-3">
            <div className="w-full bg-zinc-800 h-2 rounded-full overflow-hidden flex gap-0.5">
              <div
                className="bg-red-400 h-full rounded-full transition-all"
                style={{ width: `${Math.min(100, (riepilogoMese.uscite / riepilogoMese.entrate) * 100)}%` }}
                title={`Speso: ${((riepilogoMese.uscite / riepilogoMese.entrate) * 100).toFixed(0)}%`}
              />
              <div
                className="bg-emerald-400 h-full rounded-full transition-all"
                style={{ width: `${Math.max(0, Math.min(100, (riepilogoMese.risparmio / riepilogoMese.entrate) * 100))}%` }}
                title={`Risparmiato: ${Math.max(0, riepilogoMese.savingRate || 0).toFixed(0)}%`}
              />
            </div>
            <div className="flex justify-between items-center text-[11px] text-zinc-400 mt-1">
              <span>Speso {((riepilogoMese.uscite / riepilogoMese.entrate) * 100).toFixed(0)}% delle entrate</span>
              <span>Risparmiato {Math.max(0, riepilogoMese.savingRate || 0).toFixed(0)}%</span>
            </div>
          </div>
        )}

        <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 mt-3 text-xs text-zinc-400">
          <span className="flex items-center gap-1.5" title={`Disponibilità residua mese: ${formatCurrency(stimaBudgetOperativo.budgetResiduoMese, nascondiDati)}`}>
            <Calendar className="w-3.5 h-3.5 text-blue-400 shrink-0" />
            {stimaBudgetOperativo.isSurplus ? (
              <span><strong className="text-zinc-100 font-semibold">{formatCurrency(stimaBudgetOperativo.budgetGiornaliero, nascondiDati)}</strong> al giorno per {stimaBudgetOperativo.giorniRimanenti} gg</span>
            ) : (
              <span className="text-amber-400">Budget esaurito ({stimaBudgetOperativo.giorniRimanenti} gg)</span>
            )}
          </span>
          <span className="flex items-center gap-1.5" title="Copertura spese impreviste in assenza di entrate">
            <Shield className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span><strong className="text-zinc-100 font-semibold">{String(mesiFondoEmergenza).replace(".", ",")} mesi</strong> di cuscinetto</span>
          </span>
        </div>

        <div className="border-t border-white/5 mt-3 pt-3 space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-zinc-400 flex items-center gap-1.5">
              <PiggyBank className="w-3.5 h-3.5 text-blue-400" />
              Risparmio di {riepilogoMese.nomeMese}:
              <strong className={riepilogoMese.risparmio >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                {riepilogoMese.risparmio >= 0 && !nascondiDati ? '+' : ''}{formatCurrency(riepilogoMese.risparmio, nascondiDati)}
              </strong>
            </span>
            {riepilogoMese.savingRate !== null && (
              <span className={`text-[11px] px-2 py-0.5 rounded-full font-bold ${
                riepilogoMese.savingRate >= 20 ? 'bg-emerald-500/15 text-emerald-400'
                  : riepilogoMese.savingRate >= 0 ? 'bg-blue-400/15 text-blue-400'
                  : 'bg-red-500/15 text-red-400'
              }`}>
                {riepilogoMese.savingRate >= 0 ? '+' : ''}{riepilogoMese.savingRate.toFixed(1)}%
              </span>
            )}
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-zinc-400 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-blue-400" />
              Ultimi 7 giorni: <strong className="text-white">{formatCurrency(digestSettimanale.spesa7gg, nascondiDati)}</strong>
            </span>
            {digestSettimanale.deltaPerc !== null ? (
              <span className={`text-[11px] font-bold ${digestSettimanale.deltaPerc <= 0 ? 'text-emerald-400' : 'text-amber-400'}`}>
                {digestSettimanale.deltaPerc > 0 ? '+' : ''}{digestSettimanale.deltaPerc.toFixed(0)}% vs settimana prec.
              </span>
            ) : (
              <span className="text-[11px] text-zinc-500">Prima settimana</span>
            )}
          </div>
        </div>
      </div>

      {/* OBIETTIVI: card piene a colori con l'avanzamento (mockup) */}
      {obiettivi?.length > 0 && (
        <div>
          <div className="flex items-center justify-between mb-2 px-0.5">
            <span className="text-base font-bold">Obiettivi</span>
          </div>
          <div className="flex gap-3 overflow-x-auto scrollbar-none -mx-4 px-4 lg:mx-0 lg:px-0 snap-x">
            {obiettivi.map((o, i) => {
              const target = Number(o.importo_target) || 0;
              const attuale = Number(o.importo_attuale) || 0;
              const perc = target > 0 ? Math.min(100, (attuale / target) * 100) : 0;
              const colore = COLORI_OBIETTIVI[i % COLORI_OBIETTIVI.length];
              return (
                <div key={o.id} className="relative overflow-hidden shrink-0 w-40 rounded-[22px] p-3.5 text-inchiostro snap-start" style={{ backgroundColor: colore }}>
                  <span className="pointer-events-none absolute -right-5 -top-5 w-16 h-16 rounded-full bg-white/30" aria-hidden="true" />
                  <p className="relative text-[11px] font-bold opacity-75">{Math.round(perc)}% raggiunto</p>
                  <p className="relative text-[15px] font-extrabold leading-tight mt-0.5 line-clamp-2">{o.nome}</p>
                  <p className="relative text-xs font-bold mt-4 cifra whitespace-nowrap">
                    {formatEuroIntero(attuale, nascondiDati)} / {formatEuroIntero(target, nascondiDati)}
                  </p>
                  <div className="relative h-1.5 rounded-full bg-inchiostro/20 mt-1.5 overflow-hidden">
                    <div className="h-full rounded-full bg-inchiostro" style={{ width: `${perc}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
      </div>
      <div className="space-y-6 min-w-0">
      {/* PROMEMORIA BACKUP MENSILE */}
      {backupDaFare && onBackup && !primoCaricamento && transazioni.length > 0 && (
        <div className="w-full p-4 rounded-2xl border border-blue-500/25 bg-blue-600/10 flex items-center justify-between gap-3 animate-in fade-in">
          <span className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-blue-500/20 text-blue-200 flex items-center justify-center shrink-0">
              <Cloud className="w-5 h-5" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-bold text-white">Backup di {new Date().toLocaleDateString('it-IT', { month: 'long' })}</span>
              <span className="block text-xs text-zinc-400">Un tocco per salvare una copia su Google Drive o file</span>
            </span>
          </span>
          <button
            type="button"
            onClick={eseguiBackup}
            disabled={backupInCorso}
            className="shrink-0 py-2 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition active:scale-95 disabled:opacity-50"
          >
            Salva ora
          </button>
        </div>
      )}

      {/* PROMEMORIA REPORT MENSILE */}
      {reportNuovo && onApriReport && (
        <button
          type="button"
          onClick={() => onApriReport(reportNuovo)}
          className="w-full p-4 rounded-2xl border border-violet-500/30 bg-gradient-to-r from-violet-600/15 to-blue-600/10 flex items-center justify-between gap-3 text-left animate-in fade-in"
        >
          <span className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-violet-500/20 text-violet-200 flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5" />
            </span>
            <span>
              <span className="block text-sm font-bold text-white">Il report di {nomeMese(reportNuovo).split(' ')[0]} è pronto</span>
              <span className="block text-xs text-zinc-400">Entrate, uscite e risparmio del mese, con il commento di Gemini</span>
            </span>
          </span>
          <ChevronRight className="w-5 h-5 text-violet-300 shrink-0" />
        </button>
      )}

      {/* BUDGET PER CATEGORIA (mockup): totale del mese e le categorie più vicine al limite con barre sottili */}
      {budgetMese ? (
        <button
          type="button"
          onClick={onApriStatistiche}
          className="w-full text-left bg-zinc-900 border border-white/5 rounded-3xl p-4 hover:bg-zinc-900/80 transition"
        >
          <div className="flex items-center justify-between mb-1">
            <span className="text-base font-bold flex items-center gap-2">
              <Target className="w-4 h-4 text-blue-400" /> Budget del mese
            </span>
            <span className="text-xs text-blue-400 font-semibold flex items-center gap-0.5">
              {budgetMese.giorniRimasti} gg rimasti <ChevronRight className="w-3.5 h-3.5" />
            </span>
          </div>
          <p className="text-sm">
            <strong className="text-white">{formatCurrency(budgetMese.spesa, nascondiDati)}</strong>
            <span className="text-zinc-400"> di {formatCurrency(budgetMese.budget, nascondiDati)}</span>
          </p>
          <div className="w-full bg-zinc-800 h-2 rounded-full overflow-hidden mt-2" role="progressbar" aria-valuenow={Math.round(budgetMese.perc)} aria-valuemin={0} aria-valuemax={100}>
            <div
              className={`h-full rounded-full transition-all ${budgetMese.perc > 100 ? 'bg-red-500' : budgetMese.perc >= 80 ? 'bg-amber-400' : 'bg-emerald-500'}`}
              style={{ width: `${Math.min(100, budgetMese.perc)}%` }}
            />
          </div>
          <p className={`text-[11px] mt-1.5 ${budgetMese.proiezione > budgetMese.budget ? 'text-amber-400' : 'text-zinc-500'}`}>
            {budgetMese.perc.toFixed(0)}% usato · a questo ritmo a fine mese: {formatCurrency(budgetMese.proiezione, nascondiDati)}
          </p>
          <div className="mt-2 divide-y divide-white/5">
            {budgetMese.perCategoria.slice(0, 4).map(({ cat, budget, spesa, perc }) => {
              const Icona = iconaCategoria(cat);
              const colore = coloreCategoria(cat);
              const oltre = spesa > budget;
              return (
                <div key={cat.id} className="py-2.5">
                  <div className="flex items-center justify-between gap-2 text-sm font-semibold">
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span className="w-8 h-8 rounded-[10px] flex items-center justify-center shrink-0" style={{ backgroundColor: `${colore}22`, color: colore }}>
                        <Icona className="w-4 h-4" />
                      </span>
                      <span className="truncate">{cat.nome}</span>
                    </span>
                    <span className="cifra whitespace-nowrap">{formatCurrency(spesa, nascondiDati)}</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-zinc-800 mt-2 overflow-hidden">
                    <div className="h-full rounded-full" style={{ width: `${Math.min(100, perc)}%`, backgroundColor: oltre ? '#FF7A6B' : colore }} />
                  </div>
                  <p className={`text-[11px] mt-1 text-right ${oltre ? 'text-red-400' : 'text-zinc-500'}`}>
                    {oltre
                      ? `Superato di ${formatCurrency(spesa - budget, nascondiDati)}`
                      : `Restano ${formatCurrency(budget - spesa, nascondiDati)} su ${formatCurrency(budget, nascondiDati)}`}
                  </p>
                </div>
              );
            })}
          </div>
        </button>
      ) : onApriStatistiche && (
        <button
          type="button"
          onClick={onApriStatistiche}
          className="w-full text-left px-4 py-3 rounded-3xl border border-dashed border-zinc-700 text-xs text-zinc-500 hover:text-zinc-300 transition flex items-center gap-2"
        >
          <Target className="w-4 h-4" /> Imposta dei budget mensili per tenerli d'occhio qui
          <ChevronRight className="w-3.5 h-3.5 ml-auto" />
        </button>
      )}

      {/* CREDITI DA RISCUOTERE (SPESE ANTICIPATE) */}
      {totaleCrediti > 0 && (
        <div className="p-4 rounded-3xl bg-zinc-900 border border-white/5 space-y-2.5 animate-in fade-in duration-200">
          <div className="flex items-center justify-between">
            <span className="text-base font-bold flex items-center gap-2">
              <Users className="w-4 h-4 text-blue-400" />
              Crediti da riscuotere
            </span>
            <span className="text-xs font-extrabold text-inchiostro bg-lavanda px-2.5 py-0.5 rounded-full">
              {formatCurrency(totaleCrediti, nascondiDati)}
            </span>
          </div>
          <div className="divide-y divide-white/5 text-sm">
            {creditiDaRiscuotere.map(t => (
              <div key={t.id} className="py-2.5 first:pt-1 last:pb-0 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-zinc-100 truncate">{t.nota.replace(/#rimborsabile/gi, '').trim() || 'Anticipo per altri'}</p>
                  <p className="text-[11px] text-zinc-500">{formatDateIT(t.data)}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-bold cifra">{formatCurrency(t.importoAssoluto, nascondiDati)}</span>
                  <button
                    type="button"
                    onClick={() => segnaComeRimborsato(t)}
                    className="px-3 py-1.5 rounded-full bg-blue-400/15 hover:bg-blue-400/25 text-blue-400 text-[11px] font-bold transition active:scale-95"
                    title="Segna come incassato/rimborsato"
                  >
                    Rimborsato ✓
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* PROSSIME SCADENZE (7 GIORNI): elenco con icona, importo e giorni mancanti (mockup) */}
      {speseInScadenza.length > 0 && (
        <div className="p-4 rounded-3xl bg-zinc-900 border border-white/5 animate-in fade-in duration-200">
          <div className="flex items-center justify-between mb-1">
            <span className="text-base font-bold flex items-center gap-2">
              <Calendar className="w-4 h-4 text-blue-400" />
              Prossime scadenze
            </span>
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-300 font-bold">
              {speseInScadenza.length} in 7 giorni
            </span>
          </div>
          <div className="divide-y divide-white/5">
            {speseInScadenza.map(s => {
              const cat = s.categoria_id ? mappaCat[s.categoria_id] : null;
              const Icona = cat ? iconaCategoria(cat) : Calendar;
              const colore = cat ? coloreCategoria(cat) : s.irregolare ? '#BF5AF2' : '#F5D565';
              const urgente = s.diffDays <= 1;
              return (
                <div key={s.id} className="py-2.5 flex items-center gap-3">
                  <span className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0" style={{ backgroundColor: `${colore}22`, color: colore }}>
                    <Icona className="w-4 h-4" />
                  </span>
                  <span className="flex-1 min-w-0 text-sm font-semibold truncate">{s.nome}</span>
                  <span className="text-right shrink-0">
                    {s.irregolare && !s.importo
                      ? <span className="block text-xs text-zinc-400 italic">importo da inserire</span>
                      : <span className="block text-sm font-bold cifra">{formatCurrency(s.importo, nascondiDati)}</span>}
                    <span className={`inline-block mt-0.5 text-[11px] font-bold px-2 py-0.5 rounded-full ${urgente ? 'bg-red-500/15 text-red-400' : 'bg-zinc-800 text-zinc-400'}`}>
                      {s.labelDiff}
                    </span>
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
      </div>
      </div>

      {/* BARRA DI RICERCA & FILTRI */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-zinc-500 absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={ricerca}
              onChange={e => {
                setRicerca(e.target.value);
                setLimiteVisibili(15);
              }}
              placeholder="Cerca spesa, nota, conto o data..."
              className="w-full bg-zinc-900 border border-zinc-800 rounded-2xl pl-11 pr-4 py-3 text-sm focus:outline-none focus:border-blue-500"
            />
            {ricerca && (
              <button
                onClick={() => setRicerca('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <button
            onClick={() => setShowFiltri(!showFiltri)}
            className={`px-3.5 py-3 rounded-2xl border flex items-center gap-1.5 text-sm font-medium transition ${
              filtriAttiviCount > 0 || showFiltri
                ? 'bg-blue-600/15 border-blue-500/30 text-blue-400'
                : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:bg-zinc-800'
            }`}
            title="Filtri avanzati"
          >
            <Filter className="w-4 h-4" />
            <span className="hidden sm:inline">Filtri</span>
            {filtriAttiviCount > 0 && (
              <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center">
                {filtriAttiviCount}
              </span>
            )}
          </button>
        </div>

        {/* FILTRI RAPIDI */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none -mx-1 px-1">
          {filtriRapidi.map(fr => (
            <button
              key={fr.id}
              type="button"
              aria-pressed={fr.attivo}
              onClick={() => { fr.applica(!fr.attivo); setLimiteVisibili(15); }}
              className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold border transition active:scale-95 ${
                fr.attivo
                  ? 'bg-blue-600 border-blue-500 text-white'
                  : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700'
              }`}
            >
              {fr.label}
            </button>
          ))}
          {filtriAttiviCount > 0 && (
            <button
              type="button"
              onClick={resetFiltri}
              className="shrink-0 px-2.5 py-1.5 rounded-full text-xs font-semibold text-zinc-500 hover:text-zinc-200 flex items-center gap-1"
            >
              <X className="w-3 h-3" /> Azzera
            </button>
          )}
        </div>

        {/* CAROSELLO #TAG TRASVERSALI */}
        {listaTagDisponibili.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs scrollbar-none pt-0.5">
            <span className="text-[11px] text-zinc-500 font-semibold shrink-0 mr-1 flex items-center gap-1">
              <Tag className="w-3 h-3 text-blue-400" /> Tag:
            </span>
            {filtroTagAttivo && (
              <button
                type="button"
                onClick={() => setFiltroTagAttivo(null)}
                className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white shrink-0 flex items-center gap-1 text-[11px] font-medium transition"
              >
                <X className="w-3 h-3" /> Resetta tag
              </button>
            )}
            {listaTagDisponibili.map(({ tag, count }) => {
              const active = filtroTagAttivo === tag;
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => { setFiltroTagAttivo(active ? null : tag); setLimiteVisibili(15); }}
                  className={`px-2.5 py-1 rounded-xl shrink-0 text-[11px] font-semibold flex items-center gap-1.5 transition ${
                    active
                      ? 'bg-blue-600 text-white shadow-sm shadow-blue-600/30'
                      : 'bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700'
                  }`}
                >
                  <span>{tag}</span>
                  <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${active ? 'bg-blue-700 text-white' : 'bg-zinc-800 text-zinc-500'}`}>
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* PANNELLO FILTRI ESPANDIBILE */}
        {showFiltri && (
          <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-4 space-y-3 animate-in fade-in duration-150">
            <div className="flex items-center justify-between pb-2 border-b border-zinc-800">
              <span className="text-xs font-semibold text-zinc-400">Filtra movimenti</span>
              {filtriAttiviCount > 0 && (
                <button
                  onClick={resetFiltri}
                  className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1 font-medium"
                >
                  <RotateCcw className="w-3 h-3" /> Resetta
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
              {/* Conto */}
              <div>
                <label className="text-[11px] text-zinc-400 block mb-1">Conto</label>
                <select
                  value={filtroConto}
                  onChange={e => {
                    setFiltroConto(e.target.value);
                    setLimiteVisibili(15);
                  }}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-2.5 py-2 text-xs focus:outline-none focus:border-blue-500"
                >
                  <option value="tutti">Tutti i conti</option>
                  {conti.map(c => (
                    <option key={c.id} value={c.id}>{c.nome}</option>
                  ))}
                </select>
              </div>

              {/* Categoria */}
              <div>
                <label className="text-[11px] text-zinc-400 block mb-1">Categoria</label>
                <SelettoreCategoria
                  categorie={categorie}
                  valore={filtroCategoria}
                  onChange={id => {
                    setFiltroCategoria(id);
                    setLimiteVisibili(15);
                  }}
                  extra={FILTRI_CATEGORIA}
                  titolo="Filtra per categoria"
                  compatto
                />
              </div>

              {/* Tipo */}
              <div>
                <label className="text-[11px] text-zinc-400 block mb-1">Tipo movimento</label>
                <select
                  value={filtroTipo}
                  onChange={e => {
                    setFiltroTipo(e.target.value);
                    setLimiteVisibili(15);
                  }}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-2.5 py-2 text-xs focus:outline-none focus:border-blue-500"
                >
                  <option value="tutti">Tutti i tipi</option>
                  <option value="uscite">Solo uscite (spese)</option>
                  <option value="entrate">Solo entrate</option>
                  <option value="giroconti">Solo giroconti</option>
                </select>
              </div>

              {/* Mese */}
              <div>
                <label className="text-[11px] text-zinc-400 block mb-1">Mese</label>
                <select
                  value={filtroMese}
                  onChange={e => {
                    setFiltroMese(e.target.value);
                    setLimiteVisibili(15);
                  }}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-2.5 py-2 text-xs focus:outline-none focus:border-blue-500"
                >
                  <option value="tutti">Tutto lo storico</option>
                  {listaMesi.map(ym => {
                    const [y, m] = ym.split('-');
                    const dateObj = new Date(parseInt(y), parseInt(m) - 1, 1);
                    const label = dateObj.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });
                    return (
                      <option key={ym} value={ym}>{label}</option>
                    );
                  })}
                </select>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* LISTA TRANSAZIONI */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-lg font-bold flex items-center gap-2">
            <ArrowLeftRight className="w-5 h-5 text-blue-500" />
            {ricerca.trim() || filtriAttiviCount > 0 || filtroTagAttivo ? 'Movimenti Filtrati' : 'Ultime Transazioni'}
          </h3>
          <span className="text-xs text-zinc-400">
            {transazioniFiltrateTutte.length} {transazioniFiltrateTutte.length === 1 ? 'operazione' : 'operazioni'}
          </span>
        </div>

        {transazioniFiltrateTutte.length === 0 ? (
          <div className="text-center py-12 bg-zinc-900/40 border border-zinc-800/60 rounded-2xl text-zinc-500 text-sm space-y-2">
            <p>{ricerca.trim() || filtriAttiviCount > 0 || filtroTagAttivo ? 'Nessun risultato con i filtri correnti.' : 'Nessuna transazione registrata.'}</p>
            {(ricerca.trim() || filtriAttiviCount > 0 || filtroTagAttivo) && (
              <button
                onClick={resetFiltri}
                className="text-xs text-blue-400 hover:underline font-semibold"
              >
                Ripristina tutti i filtri
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {mostraSuggerimentoSwipe && (
              <div className="flex items-center gap-2.5 p-3 rounded-2xl bg-blue-500/10 border border-blue-500/25 text-xs text-blue-200 animate-in fade-in">
                <Hand className="w-4 h-4 shrink-0 text-blue-400" />
                <span className="flex-1">Tocca un movimento per modificarlo. Scorri a <strong>destra</strong> per duplicarlo, a <strong>sinistra</strong> per eliminarlo.</span>
                <button onClick={chiudiSuggerimentoSwipe} className="p-1 rounded-lg hover:bg-blue-500/20" aria-label="Chiudi suggerimento">
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {gruppiGiorno.map(g => (
              <section key={g.chiave}>
                <div className="flex items-baseline justify-between px-1 mb-1.5">
                  <h4 className="text-xs font-semibold text-zinc-300 first-letter:uppercase">{g.etichetta}</h4>
                  {g.totale !== 0 && (
                    <span className={`text-xs font-semibold tabular-nums ${g.totale > 0 ? 'text-emerald-400/90' : 'text-zinc-500'}`}>
                      {g.totale > 0 && !nascondiDati ? '+' : ''}{formatCurrency(g.totale, nascondiDati)}
                    </span>
                  )}
                </div>
                <div className="bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden divide-y divide-zinc-800/70 shadow-lg">
                  {g.items.map(tx => (
                    <RigaTransazione
                      key={tx.id}
                      tx={tx}
                      cat={mappaCat[tx.categoria_id]}
                      conto={mappaConti[tx.conto_id]}
                      coloreConto={coloriConti[tx.conto_id] || '#2E2E54'}
                      nascondiDati={nascondiDati}
                      onEdit={onModificaRiga}
                      onDuplica={onDuplicaRiga}
                      onElimina={onEliminaRiga}
                    />
                  ))}
                </div>
              </section>
            ))}

            {/* BARRA PAGINAZIONE / MOSTRA ALTRE */}
            {transazioniFiltrateTutte.length > txVisibili.length && (
              <div className="p-4 bg-zinc-900/60 border border-zinc-800 rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-zinc-400">
                <span>
                  Visualizzate <strong className="text-zinc-200">{txVisibili.length}</strong> di <strong className="text-zinc-200">{transazioniFiltrateTutte.length}</strong>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setLimiteVisibili(prev => prev + 15)}
                    className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-100 rounded-xl font-medium transition"
                  >
                    Mostra altre (+15)
                  </button>
                  <button
                    onClick={() => setLimiteVisibili(transazioniFiltrateTutte.length)}
                    className="px-3 py-2 text-blue-400 hover:text-blue-300 font-medium transition"
                  >
                    Mostra tutte ({transazioniFiltrateTutte.length})
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {editTx && (
        <EditTransazioneModal
          tx={editTx}
          conti={conti}
          categorie={categorie}
          onClose={() => setEditTx(null)}
          onSaved={(patch) => {
            setEditTx(null);
            onPatch(patch);
            notify('Transazione aggiornata!');
          }}
          notify={notify}
        />
      )}
    </div>
  );
}

function EditTransazioneModal({ tx, conti, categorie, onClose, onSaved, notify }) {
  const [importo, setImporto] = useState(String(Math.abs(Number(tx.importo) || 0)));
  const dataOriginale = new Date(tx.data).toISOString().split('T')[0];
  const [data, setData] = useState(dataOriginale);
  const [nota, setNota] = useState(tx.nota || '');
  const [contoId, setContoId] = useState(tx.conto_id || '');
  const [categoriaId, setCategoriaId] = useState(tx.categoria_id || '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function handleSave(e) {
    e.preventDefault();
    const val = Math.abs(parseDecimal(importo, 0));
    if (val <= 0) return notify('Inserisci un importo valido', 'error');

    const cat = categorie.find(c => c.id === categoriaId);
    const nuovoConto = conti.find(c => c.id === contoId);
    if (!cat || !nuovoConto) return notify('Seleziona conto e categoria', 'error');

    const nuovoImporto = cat.is_entrata ? val : -val;
    setSaving(true);

    try {
      // Aggiornamento atomico: transazione + saldo del vecchio e del nuovo conto
      const patch = await modificaTransazione(tx, {
        importo: nuovoImporto,
        // Se la data non è stata toccata manteniamo l'orario originale (ordine dei movimenti invariato)
        data: data === dataOriginale ? tx.data : new Date(data).toISOString(),
        nota,
        conto_id: nuovoConto.id,
        categoria_id: cat.id
      });
      onSaved(patch);
    } catch (err) {
      notify(err.message || 'Errore salvataggio', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-end md:items-center justify-center p-0 md:p-4 animate-in fade-in" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="bg-zinc-900 border border-zinc-800 rounded-t-3xl md:rounded-3xl p-6 w-full max-w-md space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto overscroll-contain pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] md:pb-6 animate-in slide-in-from-bottom">
        <ManigliaFoglio onClose={onClose} />
        <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
          <h3 className="font-bold text-lg">Modifica transazione</h3>
          <button onClick={onClose} className="p-2.5 -m-2 rounded-xl hover:bg-zinc-800 text-zinc-400" aria-label="Chiudi">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="text-xs text-zinc-400 block mb-1">Importo (€)</label>
            <input
              type="text"
              inputMode="decimal"
              value={importo}
              onChange={e => setImporto(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-3 text-lg font-bold focus:outline-none focus:border-blue-500"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-zinc-400 block mb-1">Data</label>
              <input
                type="date"
                value={data}
                onChange={e => setData(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-blue-500"
                required
              />
            </div>
            <div>
              <label className="text-xs text-zinc-400 block mb-1">Conto</label>
              <select
                value={contoId}
                onChange={e => setContoId(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-blue-500"
                required
              >
                {conti.map(c => (
                  <option key={c.id} value={c.id}>{c.nome}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="text-xs text-zinc-400 block mb-1">Categoria</label>
            <SelettoreCategoria categorie={categorie} valore={categoriaId} onChange={setCategoriaId} />
          </div>

          <div>
            <label className="text-xs text-zinc-400 block mb-1">Nota (opzionale)</label>
            <input
              type="text"
              value={nota}
              onChange={e => setNota(e.target.value)}
              placeholder="Aggiungi una nota..."
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-3 rounded-xl border border-zinc-800 text-zinc-300 hover:bg-zinc-800 font-semibold text-sm transition"
            >
              Annulla
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-3 bg-blue-600 hover:bg-blue-500 text-white rounded-xl font-semibold text-sm shadow-lg shadow-blue-600/25 transition disabled:opacity-50"
            >
              {saving ? 'Salvataggio...' : 'Salva Modifiche'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
