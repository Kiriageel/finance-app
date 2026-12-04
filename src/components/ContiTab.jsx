import React, { useState } from 'react';
import { Landmark, Trash2, Pencil, Check, X, TrendingUp, Calendar, AlertTriangle, ShieldCheck, ArrowUpRight, ArrowDownRight, CalendarDays, ListFilter } from 'lucide-react';
import { useMemo } from 'react';
import { supabase } from '../supabaseClient';
import { formatCurrency } from '../utils/format';
import { assertOk, parseDecimal } from '../utils/db';

export default function ContiTab({ conti, speseRicorrenti = [], nascondiDati, onRefresh, notify }) {
  const [orizzonteGiorni, setOrizzonteGiorni] = useState(30); // 30 o 60 giorni
  const [contoSelezionatoId, setContoSelezionatoId] = useState('tutti');
  const [vistaCalendario, setVistaCalendario] = useState(false);
  const [giornoDettaglio, setGiornoDettaglio] = useState(null);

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
      const gm = dt.getDate();
      if (mappaGiorni[gm]) {
        mappaGiorni[gm].push(s);
      }
    });

    return {
      giorniNelMese,
      offsetLunedi,
      mappaGiorni,
      nomeMese: oggi.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' })
    };
  }, [speseRicorrenti]);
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

    // Filtra spese ricorrenti pertinenti al conto selezionato
    const spesePertinenti = (speseRicorrenti || []).filter(s => {
      if (contoSelezionatoId !== 'tutti' && s.conto_id && s.conto_id !== contoSelezionatoId) return false;
      return true;
    });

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

      let curDate = s.data_prossima_scadenza ? new Date(s.data_prossima_scadenza) : new Date(oggi);
      while (curDate < oggi) {
        const m = curDate.getMonth();
        const y = curDate.getFullYear();
        if (s.frequenza === 'Trimestrale') curDate.setMonth(m + 3);
        else if (s.frequenza === 'Semestrale') curDate.setMonth(m + 6);
        else if (s.frequenza === 'Annuale') curDate.setFullYear(y + 1);
        else curDate.setMonth(m + 1);
      }

      while (curDate <= fineOrizzonte) {
        eventiFuturi.push({
          date: new Date(curDate),
          nome: s.nome,
          delta: deltaConto,
          isGiroconto
        });

        const m = curDate.getMonth();
        const y = curDate.getFullYear();
        if (s.frequenza === 'Trimestrale') curDate.setMonth(m + 3);
        else if (s.frequenza === 'Semestrale') curDate.setMonth(m + 6);
        else if (s.frequenza === 'Annuale') curDate.setFullYear(y + 1);
        else curDate.setMonth(m + 1);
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
    <div className="space-y-6 pb-24 md:pb-10">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold">I Miei Conti</h2>
        <div className="flex bg-zinc-900 border border-zinc-800 p-1 rounded-xl text-xs font-semibold">
          <button
            type="button"
            onClick={() => setVistaCalendario(false)}
            className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition ${!vistaCalendario ? 'bg-blue-600 text-white' : 'text-zinc-400 hover:text-white'}`}
          >
            <ListFilter className="w-3.5 h-3.5" /> Saldi
          </button>
          <button
            type="button"
            onClick={() => setVistaCalendario(true)}
            className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition ${vistaCalendario ? 'bg-blue-600 text-white' : 'text-zinc-400 hover:text-white'}`}
          >
            <CalendarDays className="w-3.5 h-3.5" /> Scadenze
          </button>
        </div>
      </div>

      {/* VISTA CALENDARIO MENSILE SCADENZE */}
      {vistaCalendario && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-5 md:p-6 space-y-4 shadow-xl animate-in fade-in duration-200">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-bold text-base text-white flex items-center gap-2">
                <CalendarDays className="w-5 h-5 text-blue-400" />
                Scadenzario Pagamenti Mensile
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
              const isOggi = new Date().getDate() === g;
              const totaleGiorno = addebiti.reduce((s, a) => s + Number(a.importo || 0), 0);
              const isSelezionato = giornoDettaglio?.giorno === g;

              return (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGiornoDettaglio(hasAddebiti ? (isSelezionato ? null : { giorno: g, addebiti, totaleGiorno }) : null)}
                  className={`h-14 rounded-xl p-1 flex flex-col justify-between items-center transition relative border ${
                    isSelezionato
                      ? 'bg-blue-600/25 border-blue-500 ring-2 ring-blue-500/30'
                      : isOggi
                      ? 'bg-zinc-800/90 border-blue-500/60 text-white'
                      : hasAddebiti
                      ? 'bg-zinc-950 border-amber-500/40 hover:border-amber-500/80 cursor-pointer'
                      : 'bg-zinc-950/60 border-zinc-800/60 text-zinc-400'
                  }`}
                >
                  <span className={`text-[11px] font-bold ${isOggi ? 'text-blue-400' : 'text-zinc-300'}`}>{g}</span>
                  {hasAddebiti && (
                    <div className="w-full text-center">
                      <span className="block text-[9px] font-extrabold text-amber-400 truncate">
                        -{Math.round(totaleGiorno)}€
                      </span>
                      <div className="flex justify-center gap-0.5 mt-0.5">
                        {addebiti.slice(0, 3).map((a, i) => (
                          <span
                            key={i}
                            className={`w-1.5 h-1.5 rounded-full ${a.conto_destinazione_id ? 'bg-blue-400' : 'bg-amber-400'}`}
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
          {giornoDettaglio && (
            <div className="p-4 rounded-2xl bg-zinc-950 border border-zinc-800 space-y-2 animate-in fade-in duration-150">
              <div className="flex items-center justify-between border-b border-zinc-800/80 pb-2">
                <span className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-blue-400" />
                  Pagamenti del giorno {giornoDettaglio.giorno} ({giornoDettaglio.addebiti.length})
                </span>
                <span className="text-xs font-bold text-amber-400">
                  Totale: -{formatCurrency(giornoDettaglio.totaleGiorno, nascondiDati)}
                </span>
              </div>
              <div className="divide-y divide-zinc-800/60 text-xs">
                {giornoDettaglio.addebiti.map((a, i) => (
                  <div key={i} className="py-2 flex items-center justify-between">
                    <div>
                      <p className="font-semibold text-zinc-200">{a.nome}</p>
                      <p className="text-[10px] text-zinc-500">
                        {a.conto_destinazione_id ? 'Giroconto interno' : 'Addebito ricorrente'} • {a.frequenza}
                      </p>
                    </div>
                    <span className="font-bold text-white">-{formatCurrency(a.importo, nascondiDati)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* CARD PROIEZIONE SALDO FUTURO A 30/60 GIORNI */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-5 md:p-6 space-y-4 shadow-xl">
        <div className="space-y-3">
          <div className="flex justify-between items-start gap-2">
            <div>
              <h3 className="font-bold text-base text-white flex items-center gap-2">
                <TrendingUp className="w-5 h-5 text-blue-400" />
                Previsione Saldo Futuro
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
              <option value="tutti">Tutti i conti (Liquidità Complessiva)</option>
              {conti.map(c => (
                <option key={c.id} value={c.id}>{c.nome} ({formatCurrency(c.saldo_iniziale)})</option>
              ))}
            </select>
          </div>
        </div>

        {/* METRICHE PREVISIONALI */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-3.5 bg-zinc-950 rounded-2xl border border-zinc-800/80">
            <span className="text-[11px] text-zinc-400">Saldo Odierno</span>
            <p className="text-lg font-bold text-white mt-0.5">{formatCurrency(proiezioneLiquidita.saldoPartenza, nascondiDati)}</p>
          </div>

          <div className="p-3.5 bg-zinc-950 rounded-2xl border border-zinc-800/80">
            <span className="text-[11px] text-zinc-400">Saldo Previsto (a {orizzonteGiorni} gg)</span>
            <p className={`text-lg font-bold mt-0.5 ${proiezioneLiquidita.deltaNetto >= 0 ? 'text-emerald-400' : 'text-zinc-100'}`}>
              {formatCurrency(proiezioneLiquidita.saldoFinale, nascondiDati)}
            </p>
            <span className="text-[10px] text-zinc-500">
              Delta: {proiezioneLiquidita.deltaNetto >= 0 ? '+' : ''}{formatCurrency(proiezioneLiquidita.deltaNetto, nascondiDati)}
            </span>
          </div>

          <div className="p-3.5 bg-zinc-950 rounded-2xl border border-zinc-800/80">
            <span className="text-[11px] text-zinc-400">Punto Minimo Raggiunto</span>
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

      <form onSubmit={aggiungiConto} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 grid grid-cols-1 md:grid-cols-3 gap-3">
        <input
          type="text"
          placeholder="Nome Conto (es. Intesa, Revolut)"
          value={nome}
          onChange={e => setNome(e.target.value)}
          className="bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm"
        />
        <input
          type="text"
          inputMode="decimal"
          placeholder="Saldo Attuale (€)"
          value={saldo}
          onChange={e => setSaldo(e.target.value)}
          className="bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm"
        />
        <button type="submit" className="bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-xl py-2.5 text-sm">
          + Aggiungi Conto
        </button>
      </form>

      {conti.length === 0 ? (
        <p className="text-center text-zinc-500 py-10 text-sm">Nessun conto presente. Creane uno qui sopra!</p>
      ) : (
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl divide-y divide-zinc-800">
          {conti.map(conto => (
            <div key={conto.id} className="p-4 flex items-center justify-between gap-3">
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
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-blue-500/15 text-blue-400 flex items-center justify-center">
                      <Landmark className="w-5 h-5" />
                    </div>
                    <span className="font-semibold">{conto.nome}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-bold text-lg">{formatCurrency(conto.saldo_iniziale, nascondiDati)}</span>
                    <button
                      onClick={() => {
                        setEditingId(conto.id);
                        setEditNome(conto.nome);
                        setEditSaldo(String(conto.saldo_iniziale));
                      }}
                      className="text-zinc-500 hover:text-blue-400"
                      title="Modifica conto"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button onClick={() => eliminaConto(conto.id)} className="text-zinc-500 hover:text-red-400" title="Elimina conto">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
