import React, { useState, useMemo } from 'react';
import { Landmark, Trash2, Pencil, Check, X, TrendingUp, Calendar, AlertTriangle, ShieldCheck, ArrowUpRight, ArrowDownRight, CalendarDays, ListFilter, Home, Calculator, Sparkles, Users } from 'lucide-react';
import { supabase } from '../supabaseClient';
import { formatCurrency } from '../utils/format';
import { assertOk, parseDecimal } from '../utils/db';
import { avanzaScadenza, rateScaduteDalla } from '../utils/date';
import { salvaImpostazione } from '../utils/impostazioni';
import { PALETTE, CHIAVE_COLORI_CONTI, leggiColoriConti, mappaColoriConti } from '../utils/aspetto';
import ContoCointestatoSezione from './ContoCointestatoSezione';
import DivisioneMutuoCard from './DivisioneMutuoCard';
import VersamentoCapitaleDivisione from './VersamentoCapitaleDivisione';
import Detrazione730Banner from './Detrazione730Banner';
import MutuoVsPacCard from './MutuoVsPacCard';
import { leggiDivisioneMutuo } from '../utils/cointestato';
import { eseguitaNelMese } from '../utils/automazioni';
import { leggiPiani, rateNelMese, CHIAVE_SCADENZE_IRREGOLARI } from '../utils/scadenzeIrregolari';
import ScadenzeIrregolariCard from './ScadenzeIrregolariCard';
import BolletteEmailCard from './BolletteEmailCard';
import Importo from './Importo';
import { NOMI_FORNITURA } from '../utils/bollette';

export default function ContiTab({
  conti, speseRicorrenti = [], transazioni = [], categorie = [], cointestati = {}, onCambiaCointestati,
  nascondiDati, onRefresh, onPatch, onAnticipa, isOnline = true, notify,
  bollette = [], statoBollette, onRicaricaBollette
}) {
  // Colore di ogni conto (sincronizzato tra dispositivi): usato anche nella lista movimenti
  const [coloriScelti, setColoriScelti] = useState(leggiColoriConti);
  const coloriConti = useMemo(() => mappaColoriConti(conti, coloriScelti), [conti, coloriScelti]);
  function scegliColore(contoId, colore) {
    const next = { ...coloriScelti, [contoId]: colore };
    setColoriScelti(next);
    salvaImpostazione(CHIAVE_COLORI_CONTI, JSON.stringify(next));
  }

  const [orizzonteGiorni, setOrizzonteGiorni] = useState(30); // 30 o 60 giorni
  const [contoSelezionatoId, setContoSelezionatoId] = useState('tutti');
  const [sezioneConti, setSezioneConti] = useState('saldi'); // 'saldi' | 'scadenze' | 'mutuo' | 'cointestato'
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

  // Calcolo matematico piano di ammortamento alla francese a partire dalla data di stipula
  const calcoloMutuo = useMemo(() => {
    const capIniziale = parseFloat(mutuoConfig.capitaleIniziale) || 140000;
    const tan = parseFloat(mutuoConfig.tan) || 2.83;
    const R = parseFloat(mutuoConfig.rataAttuale) || 567.50;
    const anniIniziali = parseFloat(mutuoConfig.durataAnni) || 30;
    const totRateIniziali = Math.round(anniIniziali * 12);
    const E = parseFloat(abbattimento) || 0;

    if (capIniziale <= 0 || tan <= 0 || R <= 0) return null;

    const i = (tan / 100) / 12; // tasso mensile

    // Calcolo mesi trascorsi dalla stipula reale a oggi
    const dataInizio = new Date(mutuoConfig.dataStipula || '2025-04-28');
    const oggi = new Date();
    // Rate già scadute (conta anche il giorno: prima del giorno della rata quella del mese non è pagata)
    const mesiTrascorsi = rateScaduteDalla(dataInizio, oggi);

    // Calcolo ammortamento storico mese per mese
    let debito = capIniziale;
    let capitaleGiaRimborsato = 0;
    let interessiGiaPagati = 0;

    for (let m = 1; m <= mesiTrascorsi; m++) {
      const quotaInteressi = debito * i;
      const quotaCapitale = Math.max(0, R - quotaInteressi);
      debito -= quotaCapitale;
      interessiGiaPagati += quotaInteressi;
      capitaleGiaRimborsato += quotaCapitale;
      if (debito <= 0) break;
    }

    const debitoResiduoOggi = Math.max(0, debito);
    const rateRimanentiAttuali = Math.max(1, totRateIniziali - mesiTrascorsi);
    const anniRimanentiAttuali = (rateRimanentiAttuali / 12).toFixed(1);
    const interessiFuturiAttuali = Math.max(0, (rateRimanentiAttuali * R) - debitoResiduoOggi);

    if (E <= 0 || E >= debitoResiduoOggi) {
      return {
        capIniziale,
        mesiTrascorsi,
        rateRimanentiAttuali,
        anniRimanentiAttuali,
        capitaleGiaRimborsato: Math.round(capitaleGiaRimborsato),
        interessiGiaPagati: Math.round(interessiGiaPagati),
        debitoResiduoOggi: Math.round(debitoResiduoOggi),
        interessiFuturiAttuali: Math.round(interessiFuturiAttuali),
        simulazioneAttiva: false
      };
    }

    const D_nuovo = debitoResiduoOggi - E;

    // Opzione 1: Riduci Durata (rata invariata R)
    // Se la rata non copre nemmeno gli interessi la formula darebbe NaN: niente simulazione
    if (R <= i * D_nuovo) {
      return {
        capIniziale,
        mesiTrascorsi,
        rateRimanentiAttuali,
        anniRimanentiAttuali,
        capitaleGiaRimborsato: Math.round(capitaleGiaRimborsato),
        interessiGiaPagati: Math.round(interessiGiaPagati),
        debitoResiduoOggi: Math.round(debitoResiduoOggi),
        interessiFuturiAttuali: Math.round(interessiFuturiAttuali),
        simulazioneAttiva: false,
        rataInsufficiente: true
      };
    }
    const n_nuovo = -Math.log(1 - (i * D_nuovo) / R) / Math.log(1 + i);
    const rateRisparmiate = Math.max(0, Math.round(rateRimanentiAttuali - n_nuovo));
    const anniRisparmiati = (rateRisparmiate / 12).toFixed(1);
    const interessiFuturiNuoviDurata = Math.max(0, (n_nuovo * R) - D_nuovo);
    const interessiRisparmiatiDurata = Math.max(0, Math.round(interessiFuturiAttuali - interessiFuturiNuoviDurata));

    // Opzione 2: Riduci Rata Mensile (durata invariata)
    const R_nuova = D_nuovo * (i / (1 - Math.pow(1 + i, -rateRimanentiAttuali)));
    const risparmioRataMensile = Math.max(0, Math.round((R - R_nuova) * 100) / 100);
    const interessiFuturiNuoviRata = Math.max(0, (rateRimanentiAttuali * R_nuova) - D_nuovo);
    const interessiRisparmiatiRata = Math.max(0, Math.round(interessiFuturiAttuali - interessiFuturiNuoviRata));

    return {
      capIniziale,
      mesiTrascorsi,
      rateRimanentiAttuali,
      anniRimanentiAttuali,
      capitaleGiaRimborsato: Math.round(capitaleGiaRimborsato),
      interessiGiaPagati: Math.round(interessiGiaPagati),
      debitoResiduoOggi: Math.round(debitoResiduoOggi),
      interessiFuturiAttuali: Math.round(interessiFuturiAttuali),
      simulazioneAttiva: true,
      rateRisparmiate,
      anniRisparmiati,
      interessiRisparmiatiDurata,
      R_nuova: R_nuova.toFixed(2),
      risparmioRataMensile,
      interessiRisparmiatiRata
    };
  }, [mutuoConfig, abbattimento]);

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
  const [editNome, setEditNome] = useState('');
  const [editSaldo, setEditSaldo] = useState('');

  // Calcolo proiezione saldo futuro a 30 / 60 giorni
  const proiezioneLiquidita = useMemo(() => {
    const oggi = new Date();
    const giornoOggi = oggi.getDate();

    // Saldo di partenza
    let saldoPartenza = 0;
    if (contoSelezionatoId === 'tutti') {
      saldoPartenza = conti.reduce((s, c) => s + Number(c.saldo_iniziale || 0), 0);
    } else {
      const c = conti.find(x => x.id === contoSelezionatoId);
      saldoPartenza = c ? Number(c.saldo_iniziale || 0) : 0;
    }

    const fineOrizzonte = new Date(oggi);
    fineOrizzonte.setDate(oggi.getDate() + orizzonteGiorni);

    const eventiFuturi = [];

    (speseRicorrenti || []).forEach(s => {
      const imp = Number(s.importo || 0);
      if (imp <= 0) return;

      const isGiroconto = Boolean(s.conto_destinazione_id);

      // Calcolo impatto su questo conto:
      // Nel caso "tutti": i giroconti hanno delta = 0 (spostamento interno tra propri conti), le spese reali hanno delta = -imp
      // Nel caso singolo conto:
      // - s.conto_id (origine): delta = -imp (denaro che esce)
      // - s.conto_destinazione_id (destinazione): delta = +imp (denaro che entra!)
      let deltaConto = 0;
      if (contoSelezionatoId === 'tutti') {
        if (isGiroconto) return; // Giroconto tra propri conti non intacca la liquidità complessiva
        deltaConto = -imp;
      } else {
        if (isGiroconto) {
          if (s.conto_id === contoSelezionatoId) deltaConto = -imp;
          else if (s.conto_destinazione_id === contoSelezionatoId) deltaConto = +imp;
          else return;
        } else {
          if (s.conto_id === contoSelezionatoId) deltaConto = -imp;
          else return;
        }
      }

      const freq = s.frequenza || 'Mensile';
      const prossima = (d) => avanzaScadenza(d, freq) || avanzaScadenza(d, 'Mensile');
      let curDate = s.data_prossima_scadenza ? new Date(s.data_prossima_scadenza) : new Date(oggi);
      while (curDate < oggi) curDate = prossima(curDate);

      while (curDate <= fineOrizzonte) {
        eventiFuturi.push({
          date: new Date(curDate),
          nome: s.nome,
          delta: deltaConto,
          isGiroconto
        });
        curDate = prossima(curDate);
      }
    });

    eventiFuturi.sort((a, b) => a.date - b.date);

    let saldoCorrente = saldoPartenza;
    let saldoMinimo = saldoPartenza;
    let giornoMinimo = 0;

    eventiFuturi.forEach(ev => {
      saldoCorrente += ev.delta;
      const diffDays = Math.ceil((ev.date - oggi) / (1000 * 60 * 60 * 24));
      if (saldoCorrente < saldoMinimo) {
        saldoMinimo = saldoCorrente;
        giornoMinimo = Math.max(1, diffDays);
      }
    });

    const deltaNetto = saldoCorrente - saldoPartenza;

    return {
      saldoPartenza,
      saldoFinale: saldoCorrente,
      saldoMinimo,
      giornoMinimo,
      deltaNetto,
      conteggioEventi: eventiFuturi.length,
      rischioScoperto: saldoMinimo < 0
    };
  }, [conti, speseRicorrenti, orizzonteGiorni, contoSelezionatoId]);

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

  async function salvaModifica(id) {
    if (!editNome.trim()) return;
    const s = parseDecimal(editSaldo, 0);
    try {
      assertOk(await supabase.from('conti').update({
        nome: editNome.trim(),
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="titolo-grande">I miei conti</h2>
        <div className="flex bg-zinc-900 border border-zinc-800 p-1 rounded-xl text-xs font-semibold">
          <button
            type="button"
            onClick={() => setSezioneConti('saldi')}
            className={`px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 transition ${sezioneConti === 'saldi' ? 'bg-blue-600 text-white' : 'text-zinc-400 hover:text-white'}`}
          >
            <ListFilter className="w-3.5 h-3.5" /> Saldi
          </button>
          <button
            type="button"
            onClick={() => setSezioneConti('scadenze')}
            className={`px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 transition ${sezioneConti === 'scadenze' ? 'bg-blue-600 text-white' : 'text-zinc-400 hover:text-white'}`}
          >
            <CalendarDays className="w-3.5 h-3.5" /> Scadenze
          </button>
          <button
            type="button"
            onClick={() => setSezioneConti('mutuo')}
            className={`px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 transition ${sezioneConti === 'mutuo' ? 'bg-blue-600 text-white' : 'text-zinc-400 hover:text-white'}`}
          >
            <Home className="w-3.5 h-3.5" /> Mutuo
          </button>
          <button
            type="button"
            onClick={() => setSezioneConti('cointestato')}
            className={`px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 transition ${sezioneConti === 'cointestato' ? 'bg-blue-600 text-white' : 'text-zinc-400 hover:text-white'}`}
          >
            <Users className="w-3.5 h-3.5" /> Cointestato
          </button>
        </div>
      </div>

      {sezioneConti === 'cointestato' && (
        <ContoCointestatoSezione
          conti={conti}
          transazioni={transazioni}
          categorie={categorie}
          cointestati={cointestati}
          onCambiaCointestati={onCambiaCointestati}
          nascondiDati={nascondiDati}
          onPatch={onPatch}
          notify={notify}
        />
      )}

      {/* VISTA CALENDARIO MENSILE SCADENZE */}
      {sezioneConti === 'scadenze' && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-5 md:p-6 space-y-4 shadow-xl animate-in fade-in duration-200">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-bold text-base text-white flex items-center gap-2">
                <CalendarDays className="w-5 h-5 text-blue-400" />
                Scadenzario pagamenti mensile
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5 capitalize">{calendarioScadenze.nomeMese}</p>
            </div>
            <span className="text-xs px-2.5 py-1 rounded-full bg-blue-500/15 text-blue-300 font-bold">
              {speseRicorrenti.length} addebiti censiti
            </span>
          </div>

          {/* INTESTAZIONE GIORNI SETTIMANA */}
          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-bold text-zinc-500 uppercase tracking-wider">
            {['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'].map(d => (
              <div key={d} className="py-1">{d}</div>
            ))}
          </div>

          {/* GRIGLIA GIORNI DEL MESE */}
          <div className="grid grid-cols-7 gap-1.5">
            {Array.from({ length: calendarioScadenze.offsetLunedi }).map((_, idx) => (
              <div key={`empty-${idx}`} className="h-14 rounded-xl bg-zinc-950/20 border border-transparent" />
            ))}

            {Array.from({ length: calendarioScadenze.giorniNelMese }).map((_, idx) => {
              const g = idx + 1;
              const addebiti = calendarioScadenze.mappaGiorni[g] || [];
              const hasAddebiti = addebiti.length > 0;
              const daFare = addebiti.filter(a => !a.fatta);
              const tuttiFatti = hasAddebiti && daFare.length === 0;
              const isOggi = new Date().getDate() === g;
              const totaleGiorno = (tuttiFatti ? addebiti : daFare).reduce((s, a) => s + Number(a.importo || 0), 0);
              const isSelezionato = giornoDettaglio === g;

              return (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGiornoDettaglio(hasAddebiti && !isSelezionato ? g : null)}
                  className={`h-14 rounded-xl p-1 flex flex-col justify-between items-center transition relative border ${
                    isSelezionato
                      ? 'bg-blue-600/25 border-blue-500 ring-2 ring-blue-500/30'
                      : isOggi
                      ? 'bg-zinc-800/90 border-blue-500/60 text-white'
                      : tuttiFatti
                      ? 'bg-zinc-950 border-emerald-500/30 cursor-pointer'
                      : hasAddebiti
                      ? 'bg-zinc-950 border-amber-500/40 hover:border-amber-500/80 cursor-pointer'
                      : 'bg-zinc-950/60 border-zinc-800/60 text-zinc-400'
                  }`}
                >
                  <span className={`text-[11px] font-bold ${isOggi ? 'text-blue-400' : 'text-zinc-300'}`}>{g}</span>
                  {hasAddebiti && (
                    <div className="w-full text-center">
                      {tuttiFatti ? (
                        <Check className="w-3.5 h-3.5 mx-auto text-emerald-400" aria-label="Già eseguito" />
                      ) : (
                        <span className="block text-[10px] font-extrabold text-amber-400 truncate">
                          -{Math.round(totaleGiorno)}€
                        </span>
                      )}
                      <div className="flex justify-center gap-0.5 mt-0.5">
                        {addebiti.slice(0, 3).map((a, i) => (
                          <span
                            key={i}
                            className={`w-1.5 h-1.5 rounded-full ${a.fatta ? 'bg-emerald-500/60' : a.bolletta ? 'bg-teal-400' : a.irregolare ? 'bg-violet-400' : a.conto_destinazione_id ? 'bg-blue-400' : 'bg-amber-400'}`}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          {/* DETTAGLIO ADDEBITI DEL GIORNO SELEZIONATO */}
          {dettaglioGiorno.length > 0 && (
            <div className="p-4 rounded-2xl bg-zinc-950 border border-zinc-800 space-y-2 animate-in fade-in duration-150">
              <div className="flex items-center justify-between border-b border-zinc-800/80 pb-2">
                <span className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-blue-400" />
                  Pagamenti del giorno {giornoDettaglio} ({dettaglioGiorno.length})
                </span>
                <span className="text-xs font-bold text-amber-400">
                  Da pagare: -{formatCurrency(dettaglioGiorno.filter(a => !a.fatta).reduce((s, a) => s + Number(a.importo || 0), 0), nascondiDati)}
                </span>
              </div>
              <div className="divide-y divide-zinc-800/60 text-xs">
                {dettaglioGiorno.map(a => (
                  <div key={a.id} className="py-2 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className={`font-semibold truncate ${a.fatta ? 'text-zinc-400' : 'text-zinc-200'}`}>{a.nome}</p>
                      <p className="text-[10px] text-zinc-500">
                        {a.bolletta ? 'Bolletta da email' : a.irregolare ? 'Piano di scadenze' : a.conto_destinazione_id ? 'Giroconto interno' : 'Addebito ricorrente'} • {a.frequenza}
                        {a.fatta && <> • <span className="text-emerald-400">{a.irregolare || a.bolletta ? 'pagata' : 'già eseguito questo mese'}</span></>}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className={`font-bold ${a.fatta ? 'text-zinc-500 line-through' : 'text-white'}`}>-{formatCurrency(a.importo, nascondiDati)}</span>
                      {!a.fatta && a.irregolare && (
                        <button
                          type="button"
                          onClick={() => setRataInPagamento(a.id)}
                          className="px-2.5 py-2 rounded-lg bg-violet-500/15 text-violet-300 font-semibold"
                        >
                          Paga
                        </button>
                      )}
                      {!a.fatta && !a.irregolare && !a.bolletta && onAnticipa && new Date(a.data_prossima_scadenza) > new Date() && (
                        <button
                          type="button"
                          onClick={() => anticipa(a)}
                          disabled={!isOnline || anticipoInCorso !== null}
                          className="px-2.5 py-2 rounded-lg bg-blue-600/15 text-blue-300 font-semibold disabled:opacity-40"
                          title={isOnline ? 'Registra oggi e passa alla scadenza successiva' : 'Serve la connessione'}
                        >
                          {anticipoInCorso === a.id ? '…' : 'Fatto oggi'}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="pt-2 border-t border-zinc-800">
            <ScadenzeIrregolariCard
              piani={pianiIrregolari}
              onCambia={cambiaPianiIrregolari}
              conti={conti}
              categorie={categorie}
              inPagamento={rataInPagamento}
              setInPagamento={setRataInPagamento}
              nascondiDati={nascondiDati}
              onPatch={onPatch}
              notify={notify}
            />
          </div>

          <div className="pt-2 border-t border-zinc-800">
            <BolletteEmailCard
              bollette={bollette}
              stato={statoBollette}
              conti={conti}
              categorie={categorie}
              onRicarica={onRicaricaBollette}
              onPatch={onPatch}
              nascondiDati={nascondiDati}
              notify={notify}
            />
          </div>
        </div>
      )}

      {/* SIMULATORE RIMBORSO ANTICIPATO MUTUO */}
      {sezioneConti === 'mutuo' && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-5 md:p-6 space-y-5 shadow-xl animate-in fade-in duration-200">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-zinc-800 pb-3">
            <div>
              <h3 className="font-bold text-lg text-white flex items-center gap-2">
                <Home className="w-5 h-5 text-amber-400" />
                Calcolatore rimborso anticipato mutuo
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                Valuta il risparmio reale in interessi bancari e anni di debito con un abbattimento straordinario
              </p>
            </div>
          </div>

          {/* DIVISIONE CON IL/LA PARTNER (quote diverse, rata intera a chi resta) */}
          <DivisioneMutuoCard
            mutuoConfig={mutuoConfig}
            nomePartnerSuggerito={Object.values(cointestati).find(c => c.partner)?.partner || ''}
            nascondiDati={nascondiDati}
            onCambia={setDivisioneMutuo}
          />

          {/* RIEPILOGO STATO ATTUALE DEL MUTUO */}
          {calcoloMutuo && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <div className="p-3 bg-zinc-950 rounded-2xl border border-zinc-800/80">
                <span className="text-[11px] text-zinc-500 font-bold">Debito residuo oggi</span>
                <p className="text-base font-extrabold text-white mt-0.5">{formatCurrency(calcoloMutuo.debitoResiduoOggi, nascondiDati)}</p>
                <span className="text-[10px] text-zinc-500">Iniziale: {formatCurrency(calcoloMutuo.capIniziale, nascondiDati)}</span>
              </div>
              <div className="p-3 bg-zinc-950 rounded-2xl border border-zinc-800/80">
                <span className="text-[11px] text-zinc-500 font-bold">Durata residua</span>
                <p className="text-base font-extrabold text-amber-400 mt-0.5">~{calcoloMutuo.anniRimanentiAttuali} Anni</p>
                <span className="text-[10px] text-zinc-500">{calcoloMutuo.rateRimanentiAttuali} rate rimaste</span>
              </div>
              <div className="p-3 bg-zinc-950 rounded-2xl border border-zinc-800/80">
                <span className="text-[11px] text-zinc-500 font-bold">Capitale restituito</span>
                <p className="text-base font-extrabold text-emerald-400 mt-0.5">{formatCurrency(calcoloMutuo.capitaleGiaRimborsato, nascondiDati)}</p>
                <span className="text-[10px] text-zinc-500">{calcoloMutuo.mesiTrascorsi} rate già pagate</span>
              </div>
              <div className="p-3 bg-zinc-950 rounded-2xl border border-zinc-800/80">
                <span className="text-[11px] text-zinc-500 font-bold">Interessi già versati</span>
                <p className="text-base font-extrabold text-zinc-300 mt-0.5">{formatCurrency(calcoloMutuo.interessiGiaPagati, nascondiDati)}</p>
                <span className="text-[10px] text-zinc-500">Alla banca</span>
              </div>
            </div>
          )}

          {/* RIMBORSO 730 STIMATO SUGLI INTERESSI DELL'ANNO */}
          <Detrazione730Banner
            mutuoConfig={mutuoConfig}
            quota={quotaDetrazione}
            onQuota={q => salvaConfigMutuo('quotaDetrazione', q)}
            nascondiDati={nascondiDati}
          />

          {/* PARAMETRI MUTUO CONFIGURABILI (Capitale, Data stipula, Durata, Tasso, Rata) */}
          <div className="p-4 bg-zinc-950/70 border border-zinc-800/80 rounded-2xl space-y-3 overflow-hidden">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-zinc-300 block">
                Dati del Contratto di Mutuo (Configurabili)
              </span>
              <span className="text-[10px] text-zinc-500">I dati si aggiornano automaticamente</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 overflow-hidden">
              <div className="min-w-0 overflow-hidden">
                <label className="text-[10px] text-zinc-400 block mb-1 font-medium">Capitale iniziale finanziato (€)</label>
                <input
                  type="text"
                  value={mutuoConfig.capitaleIniziale || '140000'}
                  onChange={e => salvaConfigMutuo('capitaleIniziale', e.target.value)}
                  className="w-full min-w-0 max-w-full box-border bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2.5 text-xs font-bold text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="min-w-0 overflow-hidden">
                <label className="text-[10px] text-zinc-400 block mb-1 font-medium">Data di stipula alla firma</label>
                <input
                  type="date"
                  value={mutuoConfig.dataStipula || '2025-04-28'}
                  onChange={e => salvaConfigMutuo('dataStipula', e.target.value)}
                  className="w-full min-w-0 max-w-full box-border bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2.5 text-xs font-bold text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="min-w-0 overflow-hidden">
                <label className="text-[10px] text-zinc-400 block mb-1 font-medium">Rata mensile attuale (€)</label>
                <input
                  type="text"
                  value={mutuoConfig.rataAttuale || '567.50'}
                  onChange={e => salvaConfigMutuo('rataAttuale', e.target.value)}
                  className="w-full min-w-0 max-w-full box-border bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2.5 text-xs font-bold text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="min-w-0 overflow-hidden">
                <label className="text-[10px] text-zinc-400 block mb-1 font-medium">Durata iniziale alla firma (anni)</label>
                <input
                  type="text"
                  value={mutuoConfig.durataAnni || '30'}
                  onChange={e => salvaConfigMutuo('durataAnni', e.target.value)}
                  className="w-full min-w-0 max-w-full box-border bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2.5 text-xs font-bold text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="min-w-0 sm:col-span-2 md:col-span-1 overflow-hidden">
                <label className="text-[10px] text-zinc-400 block mb-1 font-medium">Tasso di interesse (% TAN/TAEG)</label>
                <input
                  type="text"
                  value={mutuoConfig.tan || '2.83'}
                  onChange={e => salvaConfigMutuo('tan', e.target.value)}
                  className="w-full min-w-0 max-w-full box-border bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2.5 text-xs font-bold text-white focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>
          </div>

          {/* SIMULAZIONE ABBATTIMENTO STRAORDINARIO */}
          <div className="bg-zinc-950 border border-zinc-800/80 rounded-2xl p-4 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <span className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Calculator className="w-4 h-4 text-blue-400" />
                  Quota straordinaria da versare
                </span>
                <p className="text-[11px] text-zinc-500 mt-0.5">Seleziona o digita quanto vorresti estinguere</p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {[1000, 5000, 10000, 50000].map(val => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setAbbattimento(String(val))}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                      abbattimento === String(val) ? 'bg-blue-600 text-white' : 'bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white'
                    }`}
                  >
                    +{val / 1000}k€
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
              <input
                type="text"
                value={abbattimento}
                onChange={e => setAbbattimento(e.target.value)}
                placeholder="es. 5000"
                className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm font-bold text-white focus:outline-none focus:border-blue-500"
              />

              {/* Selettore Opzione: Riduci Durata vs Riduci Rata */}
              <div className="grid grid-cols-2 bg-zinc-900 border border-zinc-800 p-1 rounded-xl text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setOpzioneRiduzione('durata')}
                  className={`py-1.5 rounded-lg transition ${opzioneRiduzione === 'durata' ? 'bg-blue-600 text-white' : 'text-zinc-400 hover:text-white'}`}
                >
                  Riduci Anni (Durata)
                </button>
                <button
                  type="button"
                  onClick={() => setOpzioneRiduzione('rata')}
                  className={`py-1.5 rounded-lg transition ${opzioneRiduzione === 'rata' ? 'bg-blue-600 text-white' : 'text-zinc-400 hover:text-white'}`}
                >
                  Riduci rata mensile
                </button>
              </div>
            </div>

            {calcoloMutuo?.rataInsufficiente && (
              <p className="text-xs text-amber-400">
                La rata indicata non copre gli interessi mensili: controlla rata e tasso nei dati del contratto.
              </p>
            )}

            {/* RISULTATO SIMULAZIONE */}
            {calcoloMutuo && calcoloMutuo.simulazioneAttiva && (
              <div className="pt-2 border-t border-zinc-800/80 space-y-3">
                {opzioneRiduzione === 'durata' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-3.5 bg-emerald-500/10 border border-emerald-500/25 rounded-2xl">
                      <span className="text-[11px] font-bold text-emerald-400">Interessi risparmiati alla banca</span>
                      <p className="text-2xl font-black text-emerald-300 mt-0.5">
                        {formatCurrency(calcoloMutuo.interessiRisparmiatiDurata, nascondiDati)}
                      </p>
                      <p className="text-[10px] text-zinc-400 mt-1">Interessi che non dovrai mai più pagare</p>
                    </div>

                    <div className="p-3.5 bg-blue-500/10 border border-blue-500/25 rounded-2xl">
                      <span className="text-[11px] font-bold text-blue-400">Tempo risparmiato</span>
                      <p className="text-2xl font-black text-blue-300 mt-0.5">
                        {calcoloMutuo.anniRisparmiati} Anni
                      </p>
                      <p className="text-[10px] text-zinc-400 mt-1">
                        Estinzione anticipata di ben {calcoloMutuo.rateRisparmiate} mesi di rate!
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-3.5 bg-emerald-500/10 border border-emerald-500/25 rounded-2xl">
                      <span className="text-[11px] font-bold text-emerald-400">Nuova rata mensile più leggera</span>
                      <p className="text-2xl font-black text-emerald-300 mt-0.5">
                        {calcoloMutuo.R_nuova} € / mese
                      </p>
                      <p className="text-[10px] text-emerald-400 font-semibold mt-1">
                        Risparmi {calcoloMutuo.risparmioRataMensile} € ogni singolo mese!
                      </p>
                    </div>

                    <div className="p-3.5 bg-blue-500/10 border border-blue-500/25 rounded-2xl">
                      <span className="text-[11px] font-bold text-blue-400">Interessi totali risparmiati</span>
                      <p className="text-2xl font-black text-blue-300 mt-0.5">
                        {formatCurrency(calcoloMutuo.interessiRisparmiatiRata, nascondiDati)}
                      </p>
                      <p className="text-[10px] text-zinc-400 mt-1">Mantenendo la scadenza invariata</p>
                    </div>
                  </div>
                )}

                {/* Mutuo diviso: effetto del versamento sulle quote di ciascuno */}
                {divisioneMutuo?.attiva && (
                  <VersamentoCapitaleDivisione
                    divisione={divisioneMutuo}
                    rataIntera={parseFloat(String(mutuoConfig.rataAttuale ?? '').replace(',', '.')) || 567.5}
                    importo={parseFloat(String(abbattimento).replace(',', '.')) || 0}
                    opzione={opzioneRiduzione}
                    interessiRisparmiati={opzioneRiduzione === 'durata' ? calcoloMutuo.interessiRisparmiatiDurata : calcoloMutuo.interessiRisparmiatiRata}
                    rataNuova={Number(calcoloMutuo.R_nuova)}
                    chiVersa={chiVersa}
                    onChiVersa={setChiVersa}
                    nascondiDati={nascondiDati}
                  />
                )}
              </div>
            )}
          </div>

          {/* CONVIENE IL PAC O ANTICIPARE IL MUTUO? */}
          <MutuoVsPacCard
            calcoloMutuo={calcoloMutuo}
            mutuoConfig={mutuoConfig}
            divisioneMutuo={divisioneMutuo}
            speseRicorrenti={speseRicorrenti}
            quotaDetrazione={quotaDetrazione}
            nascondiDati={nascondiDati}
          />
        </div>
      )}

      {/* CARD PROIEZIONE SALDO FUTURO A 30/60 GIORNI */}
      {sezioneConti === 'saldi' && (<>
      <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-5 md:p-6 space-y-4 shadow-xl">
        <div className="space-y-3">
          <div className="flex justify-between items-start gap-2">
            <div>
              <h3 className="font-bold text-base text-white flex items-center gap-2">
                <TrendingUp className="w-5 h-5 text-blue-400" />
                Previsione saldo futuro
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                Stima dell'evoluzione della liquidità basata su {proiezioneLiquidita.conteggioEventi} addebiti pianificati
              </p>
            </div>

            {/* Toggle 30 vs 60 giorni */}
            <div className="flex bg-zinc-950 border border-zinc-800 p-0.5 rounded-xl text-xs font-semibold shrink-0">
              <button
                type="button"
                onClick={() => setOrizzonteGiorni(30)}
                className={`px-2.5 py-1 rounded-lg transition ${orizzonteGiorni === 30 ? 'bg-blue-600 text-white' : 'text-zinc-400'}`}
              >
                30 gg
              </button>
              <button
                type="button"
                onClick={() => setOrizzonteGiorni(60)}
                className={`px-2.5 py-1 rounded-lg transition ${orizzonteGiorni === 60 ? 'bg-blue-600 text-white' : 'text-zinc-400'}`}
              >
                60 gg
              </button>
            </div>
          </div>

          {/* Selettore Conto Responsivo */}
          <div className="pt-1">
            <select
              value={contoSelezionatoId}
              onChange={e => setContoSelezionatoId(e.target.value)}
              className="w-full sm:w-auto bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-200"
            >
              <option value="tutti">Tutti i conti (liquidità complessiva)</option>
              {conti.map(c => (
                <option key={c.id} value={c.id}>{c.nome} ({formatCurrency(c.saldo_iniziale)})</option>
              ))}
            </select>
          </div>
        </div>

        {/* METRICHE PREVISIONALI */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div className="col-span-2 sm:col-span-1 p-3.5 bg-zinc-950 rounded-2xl border border-zinc-800/80">
            <span className="text-[11px] text-zinc-400">Saldo odierno</span>
            <p className="text-lg font-bold text-white mt-0.5">{formatCurrency(proiezioneLiquidita.saldoPartenza, nascondiDati)}</p>
          </div>

          <div className="p-3.5 bg-zinc-950 rounded-2xl border border-zinc-800/80">
            <span className="text-[11px] text-zinc-400">Previsto a {orizzonteGiorni} gg</span>
            <p className={`text-lg font-bold mt-0.5 ${proiezioneLiquidita.deltaNetto >= 0 ? 'text-emerald-400' : 'text-zinc-100'}`}>
              {formatCurrency(proiezioneLiquidita.saldoFinale, nascondiDati)}
            </p>
            <span className="text-[10px] text-zinc-500">
              Delta: {proiezioneLiquidita.deltaNetto >= 0 ? '+' : ''}{formatCurrency(proiezioneLiquidita.deltaNetto, nascondiDati)}
            </span>
          </div>

          <div className="p-3.5 bg-zinc-950 rounded-2xl border border-zinc-800/80">
            <span className="text-[11px] text-zinc-400">Punto minimo</span>
            <p className={`text-lg font-bold mt-0.5 ${proiezioneLiquidita.rischioScoperto ? 'text-red-400' : 'text-emerald-400'}`}>
              {formatCurrency(proiezioneLiquidita.saldoMinimo, nascondiDati)}
            </p>
            <span className="text-[10px] text-zinc-500">
              {proiezioneLiquidita.giornoMinimo > 0 ? `Previsto tra ${proiezioneLiquidita.giornoMinimo} giorni` : 'Oggi'}
            </span>
          </div>
        </div>

        {/* STATUS BANNER */}
        {proiezioneLiquidita.rischioScoperto ? (
          <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-xs text-red-400 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              Attenzione: con le spese fisse in programma, il saldo rischia di andare in negativo ({formatCurrency(proiezioneLiquidita.saldoMinimo, nascondiDati)}).
            </span>
          </div>
        ) : (
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-400 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>
              Liquidità sufficiente: il saldo si manterrà sempre positivo nei prossimi {orizzonteGiorni} giorni al netto delle spese fisse programmate.
            </span>
          </div>
        )}
      </div>

      <form onSubmit={aggiungiConto} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 grid grid-cols-2 md:grid-cols-3 gap-3">
        <input
          type="text"
          placeholder="Nome conto (es. Intesa, Revolut)"
          value={nome}
          onChange={e => setNome(e.target.value)}
          className="col-span-2 md:col-span-1 bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm"
        />
        <input
          type="text"
          inputMode="decimal"
          placeholder="Saldo attuale (€)"
          value={saldo}
          onChange={e => setSaldo(e.target.value)}
          className="min-w-0 bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm"
        />
        <button type="submit" className="bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-xl py-2.5 text-sm whitespace-nowrap">
          + Aggiungi conto
        </button>
      </form>

      {conti.length === 0 ? (
        <p className="text-center text-zinc-500 py-10 text-sm">Nessun conto presente. Creane uno qui sopra!</p>
      ) : (
        // Conti come "carte" colorate nel colore scelto (redesign); in modifica la carta torna scura con i campi
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {conti.map(conto => (
            <div
              key={conto.id}
              className={editingId === conto.id
                ? 'p-4 flex items-center justify-between gap-3 bg-zinc-900 border border-zinc-800 rounded-3xl sm:col-span-2'
                : 'relative overflow-hidden min-h-[140px] p-4 flex flex-col justify-between gap-3 rounded-3xl text-inchiostro'}
              style={editingId === conto.id ? undefined : { backgroundColor: coloriConti[conto.id] }}
            >
              {editingId === conto.id ? (
                <div className="flex-1 flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
                  <input
                    value={editNome}
                    onChange={e => setEditNome(e.target.value)}
                    className="flex-1 bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm"
                  />
                  <input
                    inputMode="decimal"
                    value={editSaldo}
                    onChange={e => setEditSaldo(e.target.value)}
                    className="sm:w-36 bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm"
                  />
                  <div className="flex items-center gap-1.5 flex-wrap" role="radiogroup" aria-label="Colore del conto">
                    {PALETTE.slice(0, 8).map(col => (
                      <button
                        key={col}
                        type="button"
                        role="radio"
                        aria-checked={coloriConti[conto.id] === col}
                        aria-label={`Colore ${col}`}
                        onClick={() => scegliColore(conto.id, col)}
                        className={`w-6 h-6 rounded-full transition ${coloriConti[conto.id] === col ? 'ring-2 ring-white ring-offset-2 ring-offset-zinc-900' : 'opacity-70 hover:opacity-100'}`}
                        style={{ backgroundColor: col }}
                      />
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <button onClick={() => salvaModifica(conto.id)} className="p-2 rounded-lg bg-emerald-600 text-white" title="Salva">
                      <Check className="w-4 h-4" />
                    </button>
                    <button onClick={() => setEditingId(null)} className="p-2 rounded-lg bg-zinc-800 text-zinc-300" title="Annulla">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Cerchi decorativi della carta */}
                  <span className="pointer-events-none absolute -right-8 -bottom-10 w-36 h-36 rounded-full border-[22px] border-white/25" aria-hidden="true" />
                  <span className="pointer-events-none absolute right-2 bottom-0 w-16 h-16 rounded-full border-[12px] border-white/20" aria-hidden="true" />
                  <div className="relative flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-9 h-9 rounded-xl bg-inchiostro/15 flex items-center justify-center shrink-0">
                        <Landmark className="w-[18px] h-[18px]" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-[15px] font-extrabold truncate leading-tight">{conto.nome}</p>
                        {cointestati?.[conto.id] && (
                          <p className="text-[11px] font-bold opacity-75">Cointestato · tua quota {cointestati[conto.id].quota}%</p>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => {
                          setEditingId(conto.id);
                          setEditNome(conto.nome);
                          setEditSaldo(String(conto.saldo_iniziale));
                        }}
                        className="w-9 h-9 flex items-center justify-center rounded-full bg-inchiostro/10 hover:bg-inchiostro/20 transition"
                        title="Modifica conto"
                        aria-label="Modifica conto"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button onClick={() => eliminaConto(conto.id)} className="w-9 h-9 flex items-center justify-center rounded-full bg-inchiostro/10 hover:bg-inchiostro/20 transition" title="Elimina conto" aria-label="Elimina conto">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <Importo
                    valore={conto.saldo_iniziale}
                    nascosto={nascondiDati}
                    className="relative cifra font-extrabold text-[26px] whitespace-nowrap leading-tight"
                  />
                </>
              )}
            </div>
          ))}
        </div>
      )}
      </>)}
    </div>
  );
}
