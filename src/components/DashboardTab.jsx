import React, { useState, useMemo, useDeferredValue, useEffect, useRef, lazy, Suspense } from 'react';
import {
  RefreshCw, Settings, Plus, ArrowLeftRight, ArrowUpRight, ArrowDownRight, Clock, ChevronRight, Target,
  FileText, Cloud, TriangleAlert
} from 'lucide-react';
import { meseCorrenteYM } from '../utils/date';
import {
  speseFisseRimanenti, riepilogoMese as calcolaRiepilogoMese, andamentoPatrimonio, CHIAVE_FOTOGRAFIE,
  leggiFotografie
} from '../utils/cruscotto';
import { registraOAccoda, eliminaMovimenti } from '../utils/operazioni';
import { isVersamentoPartner } from '../utils/cointestato';
import Importo from './Importo';
import BustePagaCard from './BustePagaCard';
import { reportDaVedere, nomeMese } from '../utils/reportMensile';
import { backupDelMeseDaFare } from '../utils/backup';
import { leggiPiani, rateDaPagare, totaleDaPagareNelMese } from '../utils/scadenzeIrregolari';
import { bolletteProssime, totaleBolletteNelMese, NOMI_FORNITURA } from '../utils/bollette';
import { formatEuroIntero } from './dashboard/GraficiHome';
import { EditTransazioneModal } from './dashboard/EditTransazioneModal';
import { COLORI_COMPOSIZIONE } from './dashboard/comune';
import { CartaPatrimonio } from './dashboard/CartaPatrimonio';
import { AncoraSpendibile } from './dashboard/AncoraSpendibile';
import { ObiettiviHome } from './dashboard/ObiettiviHome';
import { BudgetHome } from './dashboard/BudgetHome';
import { CreditiHome } from './dashboard/CreditiHome';
import { ScadenzeHome } from './dashboard/ScadenzeHome';
import { RicercaFiltri } from './dashboard/RicercaFiltri';
import { ListaMovimenti } from './dashboard/ListaMovimenti';
import { CHIAVE_INSOLITE_VISTE, conVista, leggiViste, speseInsolite } from '../utils/speseInsolite';
import { salvaImpostazione } from '../utils/impostazioni';

const SpeseInsoliteModal = lazy(() => import('./dashboard/SpeseInsoliteModal'));

// Mese precedente "AAAA-MM" (report aperto dalle azioni rapide quando non ce n'è uno nuovo da vedere)
function meseScorsoYM() {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export default function DashboardTab({
  conti, categorie, transazioni, obiettivi, speseRicorrenti = [], bollette = [], transazioniAnalisi, ricorrentiAnalisi, saldoConti, valoreFisici, valoreETF, patrimonioNetto,
  nascondiDati, setNascondiDati, onRefresh, onPatch, isOnline = true, loading, primoCaricamento = false, datiDaCache = false, notify, onOpenSettings, onNuovaOperazione, bustePaga = [], onRicaricaBustePaga,
  onApriStatistiche, onApriReport, onBackup
}) {
  // Promemoria backup mensile (si aggiorna anche se il backup arriva da un altro dispositivo)
  const [backupDaFare, setBackupDaFare] = useState(() => backupDelMeseDaFare());
  const [backupInCorso, setBackupInCorso] = useState(false);
  // Fotografie del patrimonio a fine mese (scattate da App, sincronizzate tra dispositivi)
  const [fotografie, setFotografie] = useState(() => leggiFotografie(localStorage.getItem(CHIAVE_FOTOGRAFIE)));
  // Spese insolite già confermate dall'utente
  const [insoliteViste, setInsoliteViste] = useState(() => leggiViste());
  const [mostraInsolite, setMostraInsolite] = useState(false);
  useEffect(() => {
    const aggiorna = () => {
      setInsoliteViste(leggiViste());
      setBackupDaFare(backupDelMeseDaFare());
      setFotografie(leggiFotografie(localStorage.getItem(CHIAVE_FOTOGRAFIE)));
    };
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

  // Paginazione
  const [limiteVisibili, setLimiteVisibili] = useState(15);

  // Calcoli di budget e andamento sulla tua parte (conti cointestati alla tua quota): la lista
  // movimenti e le scadenze mostrano invece gli importi reali
  const txAnalisi = transazioniAnalisi || transazioni;
  const ricAnalisi = ricorrentiAnalisi || speseRicorrenti;

  // Spese fisse ancora da pagare entro fine mese (escluse dalla liquidità libera): utils/cruscotto.js
  const speseRimanentiMese = useMemo(() => speseFisseRimanenti(ricAnalisi || [], new Date()), [ricAnalisi]);

  // Scadenze irregolari (condominio, bollette): lette al montaggio del tab, già aggiornate dalla sincronizzazione
  const pianiIrregolari = useMemo(() => leggiPiani(), []);
  const liquiditaLibera = saldoConti - speseRimanentiMese - totaleDaPagareNelMese(pianiIrregolari) - totaleBolletteNelMese(bollette);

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

  const insolite = useMemo(() => speseInsolite({ transazioni, viste: insoliteViste, oggi: new Date() }), [transazioni, insoliteViste]);
  function segnaGiusta(tx) {
    const nuove = conVista(leggiViste(), tx.id);
    setInsoliteViste(nuove);
    salvaImpostazione(CHIAVE_INSOLITE_VISTE, JSON.stringify(nuove));
    if (insolite.length <= 1) setMostraInsolite(false);
  }

  const mappaCat = useMemo(() => Object.fromEntries(categorie.map(c => [c.id, c])), [categorie]);

  // Entrate e uscite del mese alla tua quota, confrontate con lo stesso periodo del mese scorso
  const riepilogoMese = useMemo(() => calcolaRiepilogoMese(txAnalisi, new Date()), [txAnalisi]);

  // La lista si aggiorna con priorità bassa: la digitazione nella ricerca resta fluida anche con migliaia di movimenti
  const ricercaDeferred = useDeferredValue(ricerca);
  const ricercaAttiva = ricercaDeferred.trim().length > 0;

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

  // Andamento del patrimonio: fotografie di fine mese salvate (dati reali) o ricostruzione a ritroso
  const andamento = useMemo(() => andamentoPatrimonio({
    transazioni: txAnalisi,
    valoreAttuale: Number(saldoConti || 0) + Number(valoreFisici || 0) + Number(valoreETF || 0),
    fotografie,
    oggi: new Date()
  }), [txAnalisi, saldoConti, valoreFisici, valoreETF, fotografie]);

  // Suggerimento gesti, mostrato una volta sui dispositivi touch
  const [mostraSuggerimentoSwipe, setMostraSuggerimentoSwipe] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia?.('(hover: none)').matches && !localStorage.getItem('finance_app_hint_swipe')
  );

  // Azioni passate alle righe: riferimenti stabili (le righe sono memo) che usano sempre lo stato aggiornato
  const azioniRef = useRef(null);
  azioniRef.current = {
    modifica: (tx) => { if (!richiedeRete(tx)) setEditTx(tx); },
    duplica: (tx) => duplicaTx(tx),
    elimina: (tx) => eliminaTx(tx)
  };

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
      notify(inCoda ? 'Duplicata offline: verrà sincronizzata appena torna la rete.' : 'Transazione duplicata a oggi');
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
      <CartaPatrimonio
        andamento={andamento}
        composizione={composizione}
        etichetteAndamento={etichetteAndamento}
        nascondiDati={nascondiDati}
        patrimonioNetto={patrimonioNetto}
        primoCaricamento={primoCaricamento}
        saldoConti={saldoConti}
        segno={segno}
        setNascondiDati={setNascondiDati}
        valoreETF={valoreETF}
        valoreFisici={valoreFisici}
      />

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

      {/* SPESE INSOLITE: compare solo se c'è qualcosa da controllare */}
      {insolite.length > 0 && !primoCaricamento && (
        <button
          type="button"
          onClick={() => setMostraInsolite(true)}
          className="w-full px-4 py-3 rounded-2xl border border-white/[0.08] bg-zinc-900 hover:bg-zinc-800 transition-colors flex items-center gap-3 text-left"
        >
          <span className="w-8 h-8 rounded-lg bg-amber-400/15 text-amber-400 flex items-center justify-center shrink-0"><TriangleAlert className="w-4 h-4" /></span>
          <span className="flex-1 min-w-0 text-[15px] font-medium truncate">
            {insolite.length > 1 ? `${insolite.length} spese da controllare` : insolite[0].tipo === 'doppio' ? 'Possibile doppio addebito' : 'Spesa più alta del solito'}
          </span>
          <ChevronRight className="w-5 h-5 text-zinc-500 shrink-0" />
        </button>
      )}

      {/* ANCORA SPENDIBILE: disponibilità del mese, righello dei giorni, ritmo, cuscinetto, risparmio, ultimi 7 giorni */}
      <AncoraSpendibile
        liquiditaLibera={liquiditaLibera}
        mappaCat={mappaCat}
        nascondiDati={nascondiDati}
        ricAnalisi={ricAnalisi}
        riepilogoMese={riepilogoMese}
        saldoConti={saldoConti}
        segno={segno}
        speseInScadenza={speseInScadenza}
        speseRimanentiMese={speseRimanentiMese}
        transazioni={transazioni}
        txAnalisi={txAnalisi}
      />

      {/* OBIETTIVI: card scure con anello e striscia del loro colore (stessi colori del Portafoglio) */}
      {obiettivi?.length > 0 && <ObiettiviHome nascondiDati={nascondiDati} obiettivi={obiettivi} />}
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
      <BudgetHome
        categorie={categorie}
        nascondiDati={nascondiDati}
        onApriStatistiche={onApriStatistiche}
        txAnalisi={txAnalisi}
      />

      {/* CREDITI DA RISCUOTERE (SPESE ANTICIPATE) */}
      {totaleCrediti > 0 && (
        <CreditiHome
          creditiDaRiscuotere={creditiDaRiscuotere}
          nascondiDati={nascondiDati}
          notify={notify}
          onPatch={onPatch}
          richiedeRete={richiedeRete}
          totaleCrediti={totaleCrediti}
          transazioni={transazioni}
        />
      )}

      {/* PROSSIME SCADENZE (7 GIORNI): elenco con icona, importo e giorni mancanti (mockup) */}
      {speseInScadenza.length > 0 && (
        <ScadenzeHome
          mappaCat={mappaCat}
          nascondiDati={nascondiDati}
          speseInScadenza={speseInScadenza}
        />
      )}
      </div>
      </div>

      {/* BARRA DI RICERCA & FILTRI */}
      <RicercaFiltri
        categorie={categorie}
        conti={conti}
        filtriAttiviCount={filtriAttiviCount}
        filtriRapidi={filtriRapidi}
        filtroCategoria={filtroCategoria}
        filtroConto={filtroConto}
        filtroMese={filtroMese}
        filtroTagAttivo={filtroTagAttivo}
        filtroTipo={filtroTipo}
        resetFiltri={resetFiltri}
        ricerca={ricerca}
        setFiltroCategoria={setFiltroCategoria}
        setFiltroConto={setFiltroConto}
        setFiltroMese={setFiltroMese}
        setFiltroTagAttivo={setFiltroTagAttivo}
        setFiltroTipo={setFiltroTipo}
        setLimiteVisibili={setLimiteVisibili}
        setRicerca={setRicerca}
        setShowFiltri={setShowFiltri}
        showFiltri={showFiltri}
        transazioni={transazioni}
      />

      {/* LISTA TRANSAZIONI */}
      <ListaMovimenti
        azioniRef={azioniRef}
        conti={conti}
        filtriAttiviCount={filtriAttiviCount}
        filtroCategoria={filtroCategoria}
        filtroConto={filtroConto}
        filtroGiorni={filtroGiorni}
        filtroMese={filtroMese}
        filtroMinimo={filtroMinimo}
        filtroTagAttivo={filtroTagAttivo}
        filtroTipo={filtroTipo}
        limiteVisibili={limiteVisibili}
        mappaCat={mappaCat}
        mostraSuggerimentoSwipe={mostraSuggerimentoSwipe}
        nascondiDati={nascondiDati}
        resetFiltri={resetFiltri}
        ricerca={ricerca}
        ricercaAttiva={ricercaAttiva}
        ricercaDeferred={ricercaDeferred}
        setLimiteVisibili={setLimiteVisibili}
        setMostraSuggerimentoSwipe={setMostraSuggerimentoSwipe}
        transazioni={transazioni}
      />

      {mostraInsolite && insolite.length > 0 && (
        <Suspense fallback={null}>
          <SpeseInsoliteModal
            insolite={insolite}
            mappaCat={mappaCat}
            nascondiDati={nascondiDati}
            onGiusta={segnaGiusta}
            onModifica={tx => { setMostraInsolite(false); azioniRef.current.modifica(tx); }}
            onElimina={tx => azioniRef.current.elimina(tx)}
            onClose={() => setMostraInsolite(false)}
          />
        </Suspense>
      )}

      {editTx && (
        <EditTransazioneModal
          tx={editTx}
          conti={conti}
          categorie={categorie}
          onClose={() => setEditTx(null)}
          onSaved={(patch) => {
            setEditTx(null);
            onPatch(patch);
            notify('Transazione aggiornata');
          }}
          notify={notify}
        />
      )}
    </div>
  );
}
