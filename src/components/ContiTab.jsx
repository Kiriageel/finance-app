import React, { useState, useMemo } from 'react';
import { CalendarDays, ListFilter, Home, Users } from 'lucide-react';
import { supabase } from '../supabaseClient';
import { formatCurrency } from '../utils/format';
import { assertOk, parseDecimal } from '../utils/db';
import { salvaImpostazione } from '../utils/impostazioni';
import { CHIAVE_COLORI_CONTI, leggiColoriConti } from '../utils/aspetto';
import { leggiDivisioneMutuo } from '../utils/cointestato';
import { eseguitaNelMese } from '../utils/automazioni';
import { leggiPiani, rateNelMese, CHIAVE_SCADENZE_IRREGOLARI } from '../utils/scadenzeIrregolari';
import Importo from './Importo';
import { NOMI_FORNITURA } from '../utils/bollette';
import { VistaCointestato } from './conti/VistaCointestato';
import { VistaScadenze } from './conti/VistaScadenze';
import { VistaMutuo } from './conti/VistaMutuo';
import { VistaSaldi } from './conti/VistaSaldi';

export default function ContiTab({
  conti, speseRicorrenti = [], transazioni = [], categorie = [], cointestati = {}, onCambiaCointestati,
  nascondiDati, onRefresh, onPatch, onAnticipa, isOnline = true, notify,
  bollette = [], bustePaga = [], statoBollette, onRicaricaBollette, vistaIniziale = 'saldi'
}) {
  // Colore di ogni conto (sincronizzato tra dispositivi): usato anche nella lista movimenti
  const [coloriScelti, setColoriScelti] = useState(leggiColoriConti);
  function scegliColore(contoId, colore) {
    const next = { ...coloriScelti, [contoId]: colore };
    setColoriScelti(next);
    salvaImpostazione(CHIAVE_COLORI_CONTI, JSON.stringify(next));
  }

  const [orizzonteGiorni, setOrizzonteGiorni] = useState(30); // 30 o 60 giorni
  const [contoSelezionatoId, setContoSelezionatoId] = useState('tutti');
  const [sezioneConti, setSezioneConti] = useState(vistaIniziale); // 'saldi' | 'scadenze' | 'mutuo' | 'cointestato'
  const [giornoDettaglio, setGiornoDettaglio] = useState(null); // numero del giorno selezionato
  const [anticipoInCorso, setAnticipoInCorso] = useState(null); // id dell'automazione in anticipo
  // Scadenze irregolari (condominio, bollette): preferenza sincronizzata, usata dal calendario e dalla card
  const [pianiIrregolari, setPianiIrregolari] = useState(leggiPiani);
  const [rataInPagamento, setRataInPagamento] = useState(null);
  function cambiaPianiIrregolari(next) {
    setPianiIrregolari(next);
    salvaImpostazione(CHIAVE_SCADENZE_IRREGOLARI, JSON.stringify(next));
  }

  // Configurazione Mutuo Personale (Default: 140k stipulato il 28/04/2025 a 30 anni, 2.83% TAEG/TAN, rata 567.50€)
  const [mutuoConfig, setMutuoConfig] = useState(() => {
    try {
      const saved = localStorage.getItem('finance_app_mutuo_config');
      if (saved) return JSON.parse(saved);
    } catch {}
    return {
      capitaleIniziale: '140000',
      dataStipula: '2025-04-28',
      durataAnni: '30',
      tan: '2.83',
      rataAttuale: '567.50'
    };
  });

  const [abbattimento, setAbbattimento] = useState('5000');
  const [opzioneRiduzione, setOpzioneRiduzione] = useState('durata'); // 'durata' | 'rata'
  // Divisione del mutuo con il/la partner (aggiornata dalla card) e chi fa il versamento simulato
  const [divisioneMutuo, setDivisioneMutuo] = useState(leggiDivisioneMutuo);
  const [chiVersa, setChiVersa] = useState('mia');
  // Quota di intestazione per la detrazione 730: di default 50% se il mutuo è diviso, altrimenti 100%
  const quotaDetrazione = Number(mutuoConfig.quotaDetrazione) || (divisioneMutuo?.attiva ? 50 : 100);

  function salvaConfigMutuo(field, value) {
    setMutuoConfig(prev => {
      const next = { ...prev, [field]: value };
      salvaImpostazione('finance_app_mutuo_config', JSON.stringify(next));
      return next;
    });
  }

  // Mappa delle scadenze raggruppate per giorno del mese corrente
  const calendarioScadenze = useMemo(() => {
    const oggi = new Date();
    const meseCorrente = oggi.getMonth();
    const annoCorrente = oggi.getFullYear();
    const giorniNelMese = new Date(annoCorrente, meseCorrente + 1, 0).getDate();
    const primoGiornoSettimana = new Date(annoCorrente, meseCorrente, 1).getDay();
    const offsetLunedi = primoGiornoSettimana === 0 ? 6 : primoGiornoSettimana - 1;

    const mappaGiorni = {};
    for (let g = 1; g <= giorniNelMese; g++) {
      mappaGiorni[g] = [];
    }

    (speseRicorrenti || []).forEach(s => {
      const imp = Number(s.importo || 0);
      if (imp <= 0 || !s.data_prossima_scadenza) return;
      const dt = new Date(s.data_prossima_scadenza);
      // Le spese non mensili (trimestrali, annuali...) compaiono solo nel mese in cui scadono davvero
      if (s.frequenza !== 'Mensile' && (dt.getMonth() !== meseCorrente || dt.getFullYear() !== annoCorrente)) return;
      const gm = dt.getDate();
      if (mappaGiorni[gm]) {
        // Mensile con prossima scadenza dopo questo mese = già eseguita (o anticipata) questo mese
        mappaGiorni[gm].push({ ...s, fatta: eseguitaNelMese(s, oggi) });
      }
    });

    // Bollette lette dalle email con scadenza in questo mese
    const prefissoMese = `${annoCorrente}-${String(meseCorrente + 1).padStart(2, '0')}-`;
    for (const b of bollette) {
      if (!b.scadenza?.startsWith(prefissoMese)) continue;
      mappaGiorni[Number(b.scadenza.slice(8, 10))]?.push({
        id: `bolletta-${b.id}`,
        nome: `Bolletta ${b.fornitore} ${NOMI_FORNITURA[b.fornitura] || ''}`.trim(),
        importo: Number(b.importo),
        frequenza: b.domiciliata ? 'addebito automatico' : 'da pagare',
        bolletta: true,
        irregolare: false,
        fatta: Boolean(b.pagata_il)
      });
    }

    // Rate delle scadenze irregolari che cadono in questo mese
    const irregolari = rateNelMese(pianiIrregolari, annoCorrente, meseCorrente);
    for (const [g, voci] of Object.entries(irregolari)) {
      for (const { piano, rata } of voci) {
        mappaGiorni[g]?.push({
          id: rata.id,
          nome: piano.nome,
          importo: rata.pagata ? rata.pagata.importo : (rata.importo || 0),
          frequenza: rata.importo || rata.pagata ? 'scadenza irregolare' : 'importo da definire',
          irregolare: true,
          fatta: Boolean(rata.pagata)
        });
      }
    }

    return {
      giorniNelMese,
      offsetLunedi,
      mappaGiorni,
      nomeMese: oggi.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' })
    };
  }, [speseRicorrenti, pianiIrregolari, bollette]);

  // Addebiti del giorno selezionato, sempre dai dati aggiornati (dopo un anticipo si vede subito "già eseguito")
  const dettaglioGiorno = giornoDettaglio ? (calendarioScadenze.mappaGiorni[giornoDettaglio] || []) : [];

  async function anticipa(a) {
    const scadenza = new Date(a.data_prossima_scadenza).toLocaleDateString('it-IT');
    const tipo = a.conto_destinazione_id ? 'il giroconto' : 'l\'addebito';
    if (!confirm(`Registrare oggi ${tipo} "${a.nome}" (${formatCurrency(Math.abs(Number(a.importo)), false)})?\n\nLa scadenza del ${scadenza} non partirà: l'automazione passa direttamente alla successiva.`)) return;
    setAnticipoInCorso(a.id);
    try {
      await onAnticipa(a);
    } finally {
      setAnticipoInCorso(null);
    }
  }
  const [nome, setNome] = useState('');
  const [saldo, setSaldo] = useState('');
  const [editingId, setEditingId] = useState(null);

  async function aggiungiConto(e) {
    e.preventDefault();
    if (!nome.trim()) return;
    const s = parseDecimal(saldo, 0);
    try {
      assertOk(await supabase.from('conti').insert({ nome: nome.trim(), saldo_iniziale: s }));
      setNome('');
      setSaldo('');
      notify('Conto aggiunto!');
      onRefresh();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function salvaModifica(id, nuovoNome, nuovoSaldo) {
    if (!nuovoNome.trim()) return;
    const s = parseDecimal(nuovoSaldo, NaN);
    if (!Number.isFinite(s)) return notify('Inserisci un saldo valido', 'error');
    try {
      assertOk(await supabase.from('conti').update({
        nome: nuovoNome.trim(),
        saldo_iniziale: s
      }).eq('id', id));
      setEditingId(null);
      notify('Conto aggiornato!');
      onRefresh();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function eliminaConto(id) {
    if (!confirm('Eliminare questo conto e tutte le sue transazioni collegate?')) return;
    try {
      assertOk(await supabase.from('conti').delete().eq('id', id));
      notify('Conto eliminato');
      onRefresh();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  const liquiditaTotale = conti.reduce((s, c) => s + Number(c.saldo_iniziale || 0), 0);

  return (
    <div className="space-y-6">
      {/* INTESTAZIONE (mockup): titolo, liquidità totale e selettore a pillola */}
      <div className="space-y-4">
        <div>
          <h2 className="titolo-grande">Conti</h2>
          <p className="text-sm text-zinc-400 mt-0.5">
            Liquidità totale{' '}
            <Importo valore={liquiditaTotale} nascosto={nascondiDati} className="cifra font-medium text-zinc-100" />
          </p>
        </div>
        <div className="grid grid-cols-4 bg-zinc-900 border border-white/[0.08] p-[3px] rounded-[11px] text-xs font-medium">
          {[
            { id: 'saldi', etichetta: 'Saldi', Icona: ListFilter },
            { id: 'scadenze', etichetta: 'Scadenze', Icona: CalendarDays },
            { id: 'mutuo', etichetta: 'Mutuo', Icona: Home },
            { id: 'cointestato', etichetta: 'Cointestato', Icona: Users },
          ].map(({ id, etichetta, Icona }) => (
            <button
              key={id}
              type="button"
              onClick={() => setSezioneConti(id)}
              aria-pressed={sezioneConti === id}
              className={`min-w-0 px-1 py-2 rounded-lg flex items-center justify-center gap-1.5 transition ${sezioneConti === id ? 'bg-zinc-800 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.07)]' : 'text-zinc-400 hover:text-white'}`}
            >
              <Icona className="w-3.5 h-3.5 shrink-0 hidden sm:block" />
              <span className="truncate">{etichetta}</span>
            </button>
          ))}
        </div>
      </div>

      {sezioneConti === 'cointestato' && (
        <VistaCointestato
          categorie={categorie}
          cointestati={cointestati}
          conti={conti}
          nascondiDati={nascondiDati}
          notify={notify}
          onCambiaCointestati={onCambiaCointestati}
          onPatch={onPatch}
          transazioni={transazioni}
        />
      )}

      {/* VISTA CALENDARIO MENSILE SCADENZE */}
      {sezioneConti === 'scadenze' && (
        <VistaScadenze
          anticipa={anticipa}
          anticipoInCorso={anticipoInCorso}
          bollette={bollette}
          calendarioScadenze={calendarioScadenze}
          cambiaPianiIrregolari={cambiaPianiIrregolari}
          categorie={categorie}
          conti={conti}
          dettaglioGiorno={dettaglioGiorno}
          giornoDettaglio={giornoDettaglio}
          isOnline={isOnline}
          nascondiDati={nascondiDati}
          notify={notify}
          onAnticipa={onAnticipa}
          onPatch={onPatch}
          onRicaricaBollette={onRicaricaBollette}
          pianiIrregolari={pianiIrregolari}
          rataInPagamento={rataInPagamento}
          setGiornoDettaglio={setGiornoDettaglio}
          setRataInPagamento={setRataInPagamento}
          speseRicorrenti={speseRicorrenti}
          statoBollette={statoBollette}
        />
      )}

      {/* SIMULATORE RIMBORSO ANTICIPATO MUTUO */}
      {sezioneConti === 'mutuo' && (
        <VistaMutuo
          abbattimento={abbattimento}
          chiVersa={chiVersa}
          cointestati={cointestati}
          divisioneMutuo={divisioneMutuo}
          mutuoConfig={mutuoConfig}
          nascondiDati={nascondiDati}
          opzioneRiduzione={opzioneRiduzione}
          quotaDetrazione={quotaDetrazione}
          salvaConfigMutuo={salvaConfigMutuo}
          setAbbattimento={setAbbattimento}
          setChiVersa={setChiVersa}
          setDivisioneMutuo={setDivisioneMutuo}
          setOpzioneRiduzione={setOpzioneRiduzione}
          speseRicorrenti={speseRicorrenti}
        />
      )}

      {/* VISTA SALDI: carte dei conti, nuovo conto, previsione a 30/60 giorni */}
      {sezioneConti === 'saldi' && (
        <VistaSaldi
          aggiungiConto={aggiungiConto}
          bollette={bollette}
          bustePaga={bustePaga}
          categorie={categorie}
          cointestati={cointestati}
          coloriScelti={coloriScelti}
          conti={conti}
          contoSelezionatoId={contoSelezionatoId}
          editingId={editingId}
          eliminaConto={eliminaConto}
          nascondiDati={nascondiDati}
          nome={nome}
          orizzonteGiorni={orizzonteGiorni}
          pianiIrregolari={pianiIrregolari}
          saldo={saldo}
          salvaModifica={salvaModifica}
          scegliColore={scegliColore}
          setContoSelezionatoId={setContoSelezionatoId}
          setEditingId={setEditingId}
          setNome={setNome}
          setOrizzonteGiorni={setOrizzonteGiorni}
          setSaldo={setSaldo}
          speseRicorrenti={speseRicorrenti}
          transazioni={transazioni}
        />
      )}
    </div>
  );
}
