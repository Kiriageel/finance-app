import React, { useState, useMemo, useDeferredValue, useEffect, useCallback, useRef } from 'react';
import {
  RefreshCw, Settings, Plus, Eye, EyeOff, Search, ArrowLeftRight, TrendingUp, Trash2, Pencil, X, Copy, ArrowUpRight, ArrowDownRight, Filter, ChevronDown, PiggyBank, RotateCcw, Calendar, Tag, CheckCircle, Shield, Clock, ChevronRight, Hand, Target, FileText, Cloud, Check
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
  { id: 'tutti', nome: 'Tutte le categorie', icona: IconaTutte, colore: '#A3A9B8' },
  { id: 'giroconto', nome: 'Solo giroconti', icona: IconaGiroconto, colore: '#6AA2FF' }
];

// Colori della composizione del patrimonio (blu/ambra/verde acqua: distinguibili anche con daltonismo)
const COLORI_COMPOSIZIONE = { liquidita: '#6AA2FF', collezioni: '#F5D565', etf: '#4FC7AC' };

// Importo arrotondato all'euro (tessere della composizione: lo spazio su iPhone è poco)
function formatEuroIntero(val, hidden = false) {
  if (hidden) return '**** €';
  return Math.round(Number(val) || 0).toLocaleString('it-IT') + ' €';
}

// Anello di avanzamento (obiettivi): SVG puro, percentuale al centro
function Anello({ perc, colore, size = 44, spessore = 5 }) {
  const r = (size - spessore) / 2;
  const c = 2 * Math.PI * r;
  const m = size / 2;
  const p = Math.max(0, Math.min(100, perc));
  return (
    <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} className="shrink-0" aria-hidden="true">
      <circle cx={m} cy={m} r={r} fill="none" stroke="#1C1E2C" strokeWidth={spessore} />
      <circle
        cx={m} cy={m} r={r} fill="none" stroke={colore} strokeWidth={spessore} strokeLinecap="round"
        strokeDasharray={`${(c * p) / 100} ${c}`} transform={`rotate(-90 ${m} ${m})`}
      />
      <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" fill="#EEF0F5" fontSize="11" fontWeight="500">
        {Math.round(p)}%
      </text>
    </svg>
  );
}

// Righello del mese: una tacca per giorno, alta quanto la spesa di quel giorno (giorni pesanti in corallo),
// oggi in lavanda, i giorni futuri bassi; sotto, un puntino colorato per ogni scadenza dei prossimi giorni.
function RighelloMese({ spesaGiorni, oggi, giorniMese, scadenze, nascosto }) {
  const passati = spesaGiorni.slice(0, oggi);
  const max = Math.max(1, ...passati);
  const media = passati.length ? passati.reduce((a, b) => a + b, 0) / passati.length : 0;
  const colonne = { gridTemplateColumns: `repeat(${giorniMese}, minmax(0, 1fr))` };
  return (
    <div className="mt-5" aria-hidden="true">
      <div className="grid gap-[3px] items-end h-10" style={colonne}>
        {Array.from({ length: giorniMese }, (_, i) => {
          const g = i + 1;
          const v = spesaGiorni[i] || 0;
          const futuro = g > oggi;
          const altezza = futuro || nascosto ? 8 : 8 + (32 * v) / max;
          const colore = futuro ? '#1C1E2C' : g === oggi ? '#ABA9FF' : v > media * 1.8 && v > 0 ? '#FF7A6B' : '#4A4F7A';
          return <span key={g} className="rounded-[2px]" style={{ height: altezza, backgroundColor: colore }} />;
        })}
      </div>
      <div className="grid gap-[3px] h-2 mt-1.5" style={colonne}>
        {Array.from({ length: giorniMese }, (_, i) => (
          <span key={i} className="w-[5px] h-[5px] rounded-full justify-self-center" style={{ backgroundColor: scadenze[i + 1] || 'transparent' }} />
        ))}
      </div>
    </div>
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

// Curva del patrimonio (SVG puro, niente Recharts: resta nel bundle di avvio senza pesare).
// Linea morbida Catmull-Rom → Bézier, griglia tenue, area sfumata dello stesso colore.
function CurvaPatrimonio({ valori, colore = '#ABA9FF' }) {
  if (!valori || valori.length < 2) return null;
  const min = Math.min(...valori);
  const max = Math.max(...valori);
  const span = max - min || 1;
  const H = 40;
  const punti = valori.map((v, i) => [(i / (valori.length - 1)) * 100, H - 3 - ((v - min) / span) * (H - 6)]);
  let linea = `M${punti[0][0].toFixed(2)},${punti[0][1].toFixed(2)}`;
  for (let i = 0; i < punti.length - 1; i++) {
    const p0 = punti[i - 1] || punti[i], p1 = punti[i], p2 = punti[i + 1], p3 = punti[i + 2] || p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    linea += ` C${c1[0].toFixed(2)},${c1[1].toFixed(2)} ${c2[0].toFixed(2)},${c2[1].toFixed(2)} ${p2[0].toFixed(2)},${p2[1].toFixed(2)}`;
  }
  const [ux, uy] = punti[punti.length - 1];
  return (
    <div className="relative">
      <svg viewBox={`0 0 100 ${H}`} preserveAspectRatio="none" className="w-full h-24 md:h-28 overflow-visible" aria-hidden="true">
        <defs>
          <linearGradient id="areaPatrimonio" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={colore} stopOpacity="0.32" />
            <stop offset="100%" stopColor={colore} stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75].map(f => (
          <line key={f} x1="0" x2="100" y1={H * f} y2={H * f} stroke="rgba(171,169,255,0.10)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        ))}
        <path d={`${linea} L100,${H} L0,${H} Z`} fill="url(#areaPatrimonio)" />
        <path d={linea} fill="none" stroke={colore} strokeWidth="2.25" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
      </svg>
      {/* Punto finale in HTML: dentro l'SVG deformato (preserveAspectRatio="none") diventerebbe un ovale */}
      <span
        className="absolute w-2.5 h-2.5 -ml-[5px] -mt-[5px] rounded-full"
        style={{ left: `${ux}%`, top: `${(uy / H) * 100}%`, backgroundColor: colore, boxShadow: '0 0 0 3px #18173F' }}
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
    
    // Confronto onesto: il mese scorso fino allo stesso giorno (non il mese intero contro un mese a metà)
    const prec = new Date(oggi.getFullYear(), oggi.getMonth() - 1, 1);
    const mesePrecYM = `${prec.getFullYear()}-${String(prec.getMonth() + 1).padStart(2, '0')}`;
    const giornoLimite = String(Math.min(oggi.getDate(), new Date(prec.getFullYear(), prec.getMonth() + 1, 0).getDate())).padStart(2, '0');

    let entrate = 0;
    let uscite = 0;
    let entratePrec = 0;
    let uscitePrec = 0;

    transazioni.forEach(t => {
      if (!t.data || !t.categoria_id) return; // Esclude giroconti e versamenti obiettivi dal cashflow puro
      const corrente = t.data.startsWith(meseCorrenteYM);
      const precedente = !corrente && t.data.startsWith(mesePrecYM) && t.data.substring(8, 10) <= giornoLimite;
      if (!corrente && !precedente) return;
      const imp = Number(t.importo) || 0;
      if (imp > 0) {
        if (corrente) entrate += imp; else entratePrec += imp;
      } else if (imp < 0) {
        if (corrente) uscite += Math.abs(imp); else uscitePrec += Math.abs(imp);
      }
    });

    const risparmio = entrate - uscite;
    const savingRate = entrate > 0 ? (risparmio / entrate) * 100 : null;

    return {
      entrate,
      uscite,
      risparmio,
      savingRate,
      entratePrec,
      uscitePrec,
      etichettaConfronto: `${Number(giornoLimite)} ${MESI_BREVI[prec.getMonth()].toLowerCase()}`,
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
    for (let i = 0; i < 11; i++) {
      const d = new Date(oggi.getFullYear(), oggi.getMonth() - i, 1);
      valore -= flussi[`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`] || 0;
      const fineMesePrec = new Date(d.getFullYear(), d.getMonth(), 0);
      valori.unshift(valore);
      etichette.unshift(`fine ${MESI_BREVI[fineMesePrec.getMonth()]}`);
    }
    return { valori, etichette, deltaMese: valori[valori.length - 1] - valori[valori.length - 2] };
  }, [txAnalisi, saldoConti, valoreFisici, valoreETF]);

  // Righello del mese: spesa di ogni giorno del mese corrente (alla tua quota) e scadenze dei prossimi giorni
  const righello = useMemo(() => {
    const oggi = new Date();
    const giorniMese = new Date(oggi.getFullYear(), oggi.getMonth() + 1, 0).getDate();
    const ym = `${oggi.getFullYear()}-${String(oggi.getMonth() + 1).padStart(2, '0')}`;
    const spesaGiorni = Array(giorniMese).fill(0);
    for (const t of txAnalisi) {
      if (!t.data || !t.categoria_id || !t.data.startsWith(ym)) continue;
      const imp = Number(t.importo) || 0;
      if (imp >= 0) continue;
      const g = Number(t.data.substring(8, 10));
      if (g >= 1 && g <= giorniMese) spesaGiorni[g - 1] += -imp;
    }
    const scadenze = {};
    for (const s of speseInScadenza) {
      const g = oggi.getDate() + s.diffDays;
      if (s.diffDays < 0 || g > giorniMese || scadenze[g]) continue;
      scadenze[g] = s.irregolare ? '#D08CF7' : String(s.id).startsWith('bolletta-') ? '#FFB06B'
        : coloreCategoria(mappaCat[s.categoria_id]) || '#ABA9FF';
    }
    return { spesaGiorni, giorniMese, oggi: oggi.getDate(), scadenze };
  }, [txAnalisi, speseInScadenza, mappaCat]);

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

  const nomeMeseTitolo = new Date().toLocaleDateString('it-IT', { month: 'long' });
  const titoloMese = nomeMeseTitolo.charAt(0).toUpperCase() + nomeMeseTitolo.slice(1);
  // Confronto con lo stesso periodo del mese scorso: per le uscite spendere meno è positivo
  const deltaEntrate = riepilogoMese.entrate - riepilogoMese.entratePrec;
  const deltaUscite = riepilogoMese.uscite - riepilogoMese.uscitePrec;
  const segno = v => (v > 0 && !nascondiDati ? '+' : '');
  const etichetteAndamento = [andamento.etichette[0], andamento.etichette[Math.floor(andamento.etichette.length / 2)], 'oggi'];

  return (
    <div className="space-y-6">
      {/* TESTATA: il titolo è il mese */}
      <div className="flex items-center justify-between">
        <div className="min-w-0">
          <h2 className="titolo-grande">{titoloMese}</h2>
          <p className="text-xs text-zinc-500 flex items-center gap-1.5 mt-1">
            {datiDaCache ? (
              <>
                <Clock className="w-3 h-3" />
                {isOnline ? 'Dati salvati sul dispositivo, aggiornamento in corso…' : 'Offline: ultimi dati salvati sul dispositivo'}
              </>
            ) : (
              <>
                <span className={`w-1.5 h-1.5 rounded-full ${isOnline ? 'bg-emerald-400' : 'bg-amber-400'}`} aria-hidden="true" />
                {isOnline ? 'Dati aggiornati' : 'Offline'}
              </>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={onRefresh}
            className="w-10 h-10 flex items-center justify-center rounded-xl bg-zinc-900 border border-white/[0.08] hover:bg-zinc-800 transition-colors"
            title="Aggiorna dati e prezzi"
            aria-label="Aggiorna dati e prezzi"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-blue-400' : 'text-zinc-400'}`} />
          </button>
          <button
            onClick={onOpenSettings}
            className="w-10 h-10 flex items-center justify-center rounded-xl bg-zinc-900 border border-white/[0.08] hover:bg-zinc-800 transition-colors"
            title="Backup e impostazioni"
            aria-label="Backup e impostazioni"
          >
            <Settings className="w-4 h-4 text-zinc-400" />
          </button>
        </div>
      </div>

      {/* Su iPad orizzontale e PC le card in due colonne; su iPhone una sotto l'altra */}
      <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr] lg:items-start">
      <div className="space-y-3 min-w-0">
      {/* CARD PATRIMONIO NETTO: carta indaco con la curva dell'anno e la composizione a colori */}
      <div className="carta-patrimonio relative overflow-hidden rounded-[20px] p-5 md:p-6">
        <div className="flex items-center justify-between -mr-2 -mt-1">
          <span className="text-[13px] text-blue-300">Patrimonio netto</span>
          <button
            onClick={() => setNascondiDati(!nascondiDati)}
            className="p-2 rounded-lg hover:bg-white/10 text-blue-300 transition-colors"
            title={nascondiDati ? 'Mostra importi' : 'Nascondi importi'}
            aria-label={nascondiDati ? 'Mostra importi' : 'Nascondi importi'}
          >
            {nascondiDati ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
        {primoCaricamento ? (
          <div className="h-10 md:h-12 w-56 my-2 rounded-xl bg-white/10 animate-pulse" aria-label="Caricamento" />
        ) : (
          <>
            <Importo
              valore={patrimonioNetto}
              nascosto={nascondiDati}
              className={`cifra block text-[2.5rem] leading-none md:text-5xl font-medium mt-1 ${patrimonioNetto < 0 ? 'text-red-400' : 'text-white'}`}
            />
            <div className="flex items-center gap-2 mt-3 text-[13px] text-blue-300">
              <span className={`inline-flex items-center gap-1 h-[22px] px-2 rounded-md text-xs font-medium ${andamento.deltaMese >= 0 ? 'bg-emerald-400/15 text-emerald-400' : 'bg-red-400/15 text-red-400'}`}>
                {andamento.deltaMese >= 0 ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />}
                {segno(andamento.deltaMese)}{formatCurrency(andamento.deltaMese, nascondiDati)}
              </span>
              da inizio mese
            </div>
            {!nascondiDati && (
              <div className="mt-4" title={andamento.etichette.map((e, i) => `${e}: ${formatCurrency(andamento.valori[i])}`).join('\n')}>
                <CurvaPatrimonio valori={andamento.valori} />
                <div className="flex justify-between text-[11px] text-[#8E8CC8] mt-2">
                  {etichetteAndamento.map(e => <span key={e}>{e}</span>)}
                </div>
              </div>
            )}
          </>
        )}
        {/* Composizione: una barra proporzionale + tre voci (colori distinguibili anche con daltonismo) */}
        <div className="mt-4 pt-4 border-t border-blue-400/15" role="group" aria-label={composizione?.descrizione}>
          {composizione && !nascondiDati && (
            <div className="flex gap-[3px] h-2">
              {composizione.parti.map(p => (
                <span key={p.chiave} className="h-full rounded-[3px]" style={{ width: `${(p.valore / composizione.parti.reduce((s, x) => s + x.valore, 0)) * 100}%`, backgroundColor: p.colore }} title={p.titolo} />
              ))}
            </div>
          )}
          <div className="grid grid-cols-3 gap-2 mt-3">
            {[
              { nome: 'Liquidità', valore: saldoConti, colore: COLORI_COMPOSIZIONE.liquidita },
              { nome: 'ETF', valore: valoreETF, colore: COLORI_COMPOSIZIONE.etf },
              { nome: 'Collezioni', valore: valoreFisici, colore: COLORI_COMPOSIZIONE.collezioni }
            ].map(voce => (
              <div key={voce.nome} className="min-w-0">
                <p className="text-xs text-blue-300 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-[2px] shrink-0" style={{ backgroundColor: voce.colore }} aria-hidden="true" />
                  {voce.nome}
                </p>
                <p className="cifra font-medium text-[15px] md:text-base mt-1 whitespace-nowrap truncate">{formatEuroIntero(voce.valore, nascondiDati)}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* AZIONI RAPIDE: aprono il pannello "+" già sul tipo giusto, o l'ultimo report */}
      {onNuovaOperazione && (
        <div className="grid grid-cols-4 gap-2 pt-1">
          {[
            { etichetta: 'Operazione', Icona: Plus, azione: () => onNuovaOperazione(0), primaria: true },
            { etichetta: 'Giroconto', Icona: ArrowLeftRight, azione: () => onNuovaOperazione(1) },
            { etichetta: 'Obiettivo', Icona: Target, azione: () => onNuovaOperazione(2) },
            { etichetta: 'Report', Icona: FileText, azione: () => (onApriReport ? onApriReport(reportNuovo || meseScorsoYM()) : onApriStatistiche?.()) },
          ].map(({ etichetta, Icona, azione, primaria }) => (
            <button
              key={etichetta}
              type="button"
              onClick={azione}
              className="flex flex-col items-center gap-1.5 text-xs text-zinc-400 active:scale-[0.97] transition-transform"
            >
              <span className={`w-full h-12 rounded-[14px] flex items-center justify-center transition-colors ${primaria ? 'bg-lavanda text-inchiostro shadow-[inset_0_1px_0_rgba(255,255,255,0.3)] hover:bg-blue-300' : 'bg-zinc-900 border border-white/[0.08] text-zinc-100 hover:bg-zinc-800'}`}>
                <Icona className="w-5 h-5" />
              </span>
              {etichetta}
            </button>
          ))}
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

      {/* ENTRATE E USCITE DEL MESE, con il confronto allo stesso giorno del mese scorso */}
      <div className="grid grid-cols-2 gap-2">
        {[
          { nome: 'Entrate', valore: riepilogoMese.entrate, delta: deltaEntrate, buono: deltaEntrate >= 0, Icona: ArrowDownRight, colore: 'text-emerald-400 bg-emerald-400/15' },
          { nome: 'Uscite', valore: riepilogoMese.uscite, delta: deltaUscite, buono: deltaUscite <= 0, Icona: ArrowUpRight, colore: 'text-red-400 bg-red-400/15' }
        ].map(({ nome, valore, delta, buono, Icona, colore }) => (
          <div key={nome} className="bg-zinc-900 border border-white/[0.08] rounded-2xl p-4 min-w-0">
            <p className="text-[13px] text-zinc-400 flex items-center gap-2">
              <span className={`w-6 h-6 rounded-[7px] flex items-center justify-center shrink-0 ${colore}`}><Icona className="w-3.5 h-3.5" /></span>
              {nome}
            </p>
            <Importo valore={valore} nascosto={nascondiDati} className="cifra block text-[22px] md:text-2xl font-medium mt-3 whitespace-nowrap truncate" />
            <p className="text-xs text-zinc-500 mt-1 truncate">
              {Math.abs(delta) < 0.5
                ? <>come al {riepilogoMese.etichettaConfronto}</>
                : <><span className={buono ? 'text-emerald-400' : 'text-red-400'}>{segno(delta)}{formatEuroIntero(delta, nascondiDati)}</span> vs {riepilogoMese.etichettaConfronto}</>}
            </p>
          </div>
        ))}
      </div>

      {/* ANCORA SPENDIBILE: disponibilità del mese, righello dei giorni, ritmo, cuscinetto, risparmio, ultimi 7 giorni */}
      <div className="bg-zinc-900 border border-white/[0.08] rounded-2xl p-5">
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[13px] text-zinc-400">Ancora spendibile</p>
            <Importo valore={stimaBudgetOperativo.budgetResiduoMese} nascosto={nascondiDati} className={`cifra block text-[28px] leading-none font-medium mt-2 whitespace-nowrap ${stimaBudgetOperativo.isSurplus ? '' : 'text-red-400'}`} />
          </div>
          {speseRimanentiMese > 0 && (
            <div className="text-right min-w-0" title="Liquidità meno le spese fisse ancora da pagare questo mese">
              <p className="text-[13px] text-zinc-400">Liquidità libera</p>
              <Importo valore={liquiditaLibera} nascosto={nascondiDati} className="cifra block text-[15px] font-medium mt-1 whitespace-nowrap" />
            </div>
          )}
        </div>

        <RighelloMese
          spesaGiorni={righello.spesaGiorni}
          oggi={righello.oggi}
          giorniMese={righello.giorniMese}
          scadenze={righello.scadenze}
          nascosto={nascondiDati}
        />
        <div className="relative h-4 text-[11px] text-zinc-500 mt-1.5">
          <span className="absolute left-0">1</span>
          {/* "oggi" sotto la sua tacca, senza uscire dai bordi della card */}
          <span
            className="absolute text-blue-400 whitespace-nowrap -translate-x-1/2"
            style={{ left: `clamp(2rem, ${((righello.oggi - 0.5) / righello.giorniMese) * 100}%, calc(100% - 2.5rem))` }}
          >
            oggi, {righello.oggi}
          </span>
          <span className="absolute right-0">{righello.giorniMese}</span>
        </div>

        <div className="mt-4 pt-2 border-t border-white/[0.08] text-[13px] text-zinc-400">
          <div className="flex items-center justify-between gap-2 min-h-9" title={`Disponibilità residua mese: ${formatCurrency(stimaBudgetOperativo.budgetResiduoMese, nascondiDati)}`}>
            <span className="flex items-center gap-2.5 min-w-0">
              <span className="w-[26px] h-[26px] rounded-lg flex items-center justify-center shrink-0 bg-blue-400/15 text-blue-400"><Calendar className="w-3.5 h-3.5" /></span>
              <span className="truncate">{stimaBudgetOperativo.isSurplus ? `Al giorno, per ${stimaBudgetOperativo.giorniRimanenti} giorni` : `Budget esaurito, ${stimaBudgetOperativo.giorniRimanenti} giorni alla fine`}</span>
            </span>
            {stimaBudgetOperativo.isSurplus && <strong className="font-medium text-zinc-100 whitespace-nowrap">{formatCurrency(stimaBudgetOperativo.budgetGiornaliero, nascondiDati)}</strong>}
          </div>
          <div className="flex items-center justify-between gap-2 min-h-9" title="Copertura spese impreviste in assenza di entrate">
            <span className="flex items-center gap-2.5">
              <span className="w-[26px] h-[26px] rounded-lg flex items-center justify-center shrink-0 bg-emerald-400/15 text-emerald-400"><Shield className="w-3.5 h-3.5" /></span>
              Cuscinetto
            </span>
            <strong className="font-medium text-zinc-100 whitespace-nowrap">{String(mesiFondoEmergenza).replace('.', ',')} mesi</strong>
          </div>
          <div className="flex items-center justify-between gap-2 min-h-9">
            <span className="flex items-center gap-2.5 min-w-0">
              <span className="w-[26px] h-[26px] rounded-lg flex items-center justify-center shrink-0 bg-teal-400/15 text-teal-400"><PiggyBank className="w-3.5 h-3.5" /></span>
              <span className="truncate">Risparmio del mese</span>
            </span>
            <span className="whitespace-nowrap">
              <strong className={`font-medium ${riepilogoMese.risparmio >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                {segno(riepilogoMese.risparmio)}{formatCurrency(riepilogoMese.risparmio, nascondiDati)}
              </strong>
              {riepilogoMese.savingRate !== null && <span className="text-xs text-zinc-500"> · {riepilogoMese.savingRate.toFixed(0)}%</span>}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 min-h-9">
            <span className="flex items-center gap-2.5">
              <span className="w-[26px] h-[26px] rounded-lg flex items-center justify-center shrink-0 bg-orange-400/15 text-orange-400"><Clock className="w-3.5 h-3.5" /></span>
              Ultimi 7 giorni
            </span>
            <span className="whitespace-nowrap">
              <strong className="font-medium text-zinc-100">{formatCurrency(digestSettimanale.spesa7gg, nascondiDati)}</strong>
              {digestSettimanale.deltaPerc !== null && (
                <span className={`text-xs ${digestSettimanale.deltaPerc <= 0 ? 'text-emerald-400' : 'text-amber-400'}`}> {digestSettimanale.deltaPerc > 0 ? '+' : ''}{digestSettimanale.deltaPerc.toFixed(0)}% vs 7 gg prima</span>
              )}
            </span>
          </div>
        </div>
      </div>

      {/* OBIETTIVI: card scure con anello e striscia del loro colore (stessi colori del Portafoglio) */}
      {obiettivi?.length > 0 && (
        <div className="pt-3">
          <div className="flex items-center justify-between mb-2 px-1">
            <h3 className="text-[17px] font-medium">Obiettivi</h3>
          </div>
          <div className="flex gap-2 overflow-x-auto scrollbar-none -mx-4 px-4 lg:mx-0 lg:px-0 snap-x">
            {obiettivi.map((o, i) => {
              const target = Number(o.importo_target) || 0;
              const attuale = Number(o.importo_attuale) || 0;
              const perc = target > 0 ? Math.min(100, (attuale / target) * 100) : 0;
              const colore = COLORI_OBIETTIVI[i % COLORI_OBIETTIVI.length];
              return (
                <div key={o.id} className="relative overflow-hidden shrink-0 w-40 rounded-2xl p-4 bg-zinc-900 border border-white/[0.08] snap-start">
                  <span className="absolute inset-x-0 top-0 h-[3px]" style={{ backgroundColor: colore }} aria-hidden="true" />
                  <Anello perc={perc} colore={colore} />
                  <p className="text-sm font-medium leading-snug mt-3 line-clamp-2">{o.nome}</p>
                  <p className="text-xs text-zinc-500 mt-1 cifra whitespace-nowrap">
                    {formatEuroIntero(attuale, nascondiDati)} di {formatEuroIntero(target, nascondiDati)}
                  </p>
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
        <div className="w-full p-4 rounded-2xl border border-white/[0.08] bg-zinc-900 flex items-center justify-between gap-3 animate-in fade-in">
          <span className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-blue-400/15 text-blue-400 flex items-center justify-center shrink-0">
              <Cloud className="w-5 h-5" />
            </span>
            <span className="min-w-0">
              <span className="block text-[15px] font-medium text-white">Backup di {new Date().toLocaleDateString('it-IT', { month: 'long' })}</span>
              <span className="block text-xs text-zinc-400">Un tocco per salvare una copia su Google Drive o file</span>
            </span>
          </span>
          <button
            type="button"
            onClick={eseguiBackup}
            disabled={backupInCorso}
            className="shrink-0 h-9 px-4 rounded-[10px] bg-lavanda hover:bg-blue-300 text-inchiostro text-[13px] font-medium transition-[background-color,transform] active:scale-[0.97] disabled:opacity-50"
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
          className="w-full p-4 rounded-2xl border border-white/[0.08] bg-zinc-900 hover:bg-zinc-800 transition-colors flex items-center justify-between gap-3 text-left animate-in fade-in"
        >
          <span className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-violet-400/15 text-violet-400 flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5" />
            </span>
            <span>
              <span className="block text-[15px] font-medium text-white">Il report di {nomeMese(reportNuovo).split(' ')[0]} è pronto</span>
              <span className="block text-xs text-zinc-400">Entrate, uscite e risparmio del mese, con il commento di Gemini</span>
            </span>
          </span>
          <ChevronRight className="w-5 h-5 text-zinc-500 shrink-0" />
        </button>
      )}

      {/* BUDGET PER CATEGORIA (mockup): totale del mese e le categorie più vicine al limite con barre sottili */}
      {budgetMese ? (
        <button
          type="button"
          onClick={onApriStatistiche}
          className="w-full text-left bg-zinc-900 border border-white/[0.08] rounded-2xl p-4 md:p-5 hover:bg-zinc-800/60 transition-colors"
        >
          <div className="flex items-center justify-between mb-1">
            <span className="text-[17px] font-medium">Budget del mese</span>
            <span className="text-[13px] text-blue-400 flex items-center gap-0.5">
              {budgetMese.giorniRimasti} giorni rimasti <ChevronRight className="w-3.5 h-3.5" />
            </span>
          </div>
          <p className="text-sm mt-2">
            <strong className="cifra text-xl font-medium text-white">{formatCurrency(budgetMese.spesa, nascondiDati)}</strong>
            <span className="text-zinc-400"> di {formatCurrency(budgetMese.budget, nascondiDati)}</span>
          </p>
          <div className="w-full bg-zinc-800 h-1.5 rounded-full overflow-hidden mt-3" role="progressbar" aria-valuenow={Math.round(budgetMese.perc)} aria-valuemin={0} aria-valuemax={100}>
            <div
              className={`h-full rounded-full ${budgetMese.perc > 100 ? 'bg-red-500' : budgetMese.perc >= 80 ? 'bg-amber-400' : 'bg-emerald-500'}`}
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
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0" style={{ backgroundColor: `${colore}24`, color: colore }}>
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
          className="w-full text-left px-4 py-3 rounded-2xl border border-dashed border-zinc-700 text-xs text-zinc-500 hover:text-zinc-300 transition flex items-center gap-2"
        >
          <Target className="w-4 h-4" /> Imposta dei budget mensili per tenerli d'occhio qui
          <ChevronRight className="w-3.5 h-3.5 ml-auto" />
        </button>
      )}

      {/* CREDITI DA RISCUOTERE (SPESE ANTICIPATE) */}
      {totaleCrediti > 0 && (
        <div className="p-4 md:p-5 rounded-2xl bg-zinc-900 border border-white/[0.08] space-y-2.5 animate-in fade-in duration-200">
          <div className="flex items-center justify-between">
            <span className="text-[17px] font-medium">Crediti da riscuotere</span>
            <span className="cifra text-[15px] font-medium text-blue-400">
              {formatCurrency(totaleCrediti, nascondiDati)}
            </span>
          </div>
          <div className="divide-y divide-white/5 text-sm">
            {creditiDaRiscuotere.map(t => (
              <div key={t.id} className="py-2.5 first:pt-1 last:pb-0 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium text-zinc-100 truncate">{t.nota.replace(/#rimborsabile/gi, '').trim() || 'Anticipo per altri'}</p>
                  <p className="text-[11px] text-zinc-500">{formatDateIT(t.data)}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-medium cifra">{formatCurrency(t.importoAssoluto, nascondiDati)}</span>
                  <button
                    type="button"
                    onClick={() => segnaComeRimborsato(t)}
                    className="h-8 px-3 rounded-lg bg-blue-400/15 hover:bg-blue-400/25 text-blue-400 text-xs font-medium transition-[background-color,transform] active:scale-[0.97]"
                    title="Segna come incassato/rimborsato"
                  >
                    Rimborsato
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* PROSSIME SCADENZE (7 GIORNI): elenco con icona, importo e giorni mancanti (mockup) */}
      {speseInScadenza.length > 0 && (
        <div className="p-4 md:p-5 rounded-2xl bg-zinc-900 border border-white/[0.08] animate-in fade-in duration-200">
          <div className="flex items-center justify-between mb-1">
            <span className="text-[17px] font-medium">In scadenza</span>
            <span className="text-[13px] text-zinc-500">
              {speseInScadenza.length} in 7 giorni
            </span>
          </div>
          <div className="divide-y divide-white/5">
            {speseInScadenza.map(s => {
              const cat = s.categoria_id ? mappaCat[s.categoria_id] : null;
              const Icona = cat ? iconaCategoria(cat) : Calendar;
              const colore = cat ? coloreCategoria(cat) : s.irregolare ? '#D08CF7' : '#FFB06B';
              const urgente = s.diffDays <= 1;
              return (
                <div key={s.id} className="py-2.5 flex items-center gap-3">
                  <span className="w-9 h-9 rounded-[10px] flex items-center justify-center shrink-0" style={{ backgroundColor: `${colore}24`, color: colore }}>
                    <Icona className="w-4 h-4" />
                  </span>
                  <span className="flex-1 min-w-0 text-[15px] font-medium truncate">{s.nome}</span>
                  <span className="text-right shrink-0">
                    {s.irregolare && !s.importo
                      ? <span className="block text-[13px] text-zinc-500">Da definire</span>
                      : <span className="block text-[15px] font-medium cifra">{formatCurrency(s.importo, nascondiDati)}</span>}
                    <span className={`block mt-0.5 text-xs ${urgente ? 'text-red-400' : 'text-zinc-500'}`}>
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
              className={`shrink-0 h-8 px-3 rounded-lg text-[13px] border transition-colors active:scale-[0.97] ${
                fr.attivo
                  ? 'bg-zinc-800 border-blue-400/40 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.07)]'
                  : 'bg-zinc-900 border-white/[0.08] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {fr.label}
            </button>
          ))}
          {filtriAttiviCount > 0 && (
            <button
              type="button"
              onClick={resetFiltri}
              className="shrink-0 h-8 px-2.5 rounded-lg text-[13px] text-zinc-500 hover:text-zinc-200 flex items-center gap-1"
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
                      ? 'bg-blue-600 text-white'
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
          <h3 className="text-[17px] font-medium">
            {ricerca.trim() || filtriAttiviCount > 0 || filtroTagAttivo ? 'Movimenti filtrati' : 'Movimenti'}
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
                <div className="bg-zinc-900 border border-white/[0.08] rounded-2xl overflow-hidden divide-y divide-white/[0.06]">
                  {g.items.map(tx => (
                    <RigaTransazione
                      key={tx.id}
                      tx={tx}
                      cat={mappaCat[tx.categoria_id]}
                      conto={mappaConti[tx.conto_id]}
                      coloreConto={coloriConti[tx.conto_id] || '#2C2F42'}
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
              className="flex-1 py-3 bg-blue-600 hover:bg-blue-500 text-white rounded-xl font-semibold text-sm transition-colors disabled:opacity-50"
            >
              {saving ? 'Salvataggio...' : 'Salva Modifiche'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
