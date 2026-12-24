// Conti → Saldi: carte dei conti, nuovo conto, previsione a 30/60 giorni
import { useMemo } from 'react';
import { Landmark, Trash2, Pencil, Check, X, TrendingUp, AlertTriangle, ShieldCheck } from 'lucide-react';
import { formatCurrency } from '../../utils/format';
import { avanzaScadenza } from '../../utils/date';
import { PALETTE, mappaColoriConti, scurisci } from '../../utils/aspetto';
import Importo from '../Importo';

export function VistaSaldi({
  aggiungiConto, cointestati, coloriScelti, conti, contoSelezionatoId, editNome, editSaldo,
  editingId, eliminaConto, nascondiDati, nome, orizzonteGiorni, saldo, salvaModifica, scegliColore,
  setContoSelezionatoId, setEditNome, setEditSaldo, setEditingId, setNome, setOrizzonteGiorni,
  setSaldo, speseRicorrenti
}) {
  const coloriConti = useMemo(() => mappaColoriConti(conti, coloriScelti), [conti, coloriScelti]);

  // Calcolo proiezione saldo futuro a 30 / 60 giorni
  const proiezioneLiquidita = useMemo(() => {
    const oggi = new Date();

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

  return (
    <>
    <>
    {conti.length === 0 ? (
      <p className="text-center text-zinc-500 py-10 text-sm">Nessun conto presente. Creane uno qui sotto!</p>
    ) : (
      // Conti come "carte" colorate nel colore scelto (redesign); in modifica la carta torna scura con i campi
      <div className="flex sm:grid sm:grid-cols-2 gap-3 overflow-x-auto sm:overflow-visible snap-x snap-mandatory scrollbar-none -mx-4 px-4 sm:mx-0 sm:px-0">
        {conti.map(conto => (
          <div
            key={conto.id}
            className={editingId === conto.id
              ? 'w-full shrink-0 p-4 flex items-center justify-between gap-3 bg-zinc-900 border border-zinc-800 rounded-2xl sm:col-span-2'
              : 'carta-conto relative overflow-hidden w-[82%] sm:w-auto shrink-0 snap-start min-h-[150px] p-4 md:p-5 flex flex-col justify-between gap-3 rounded-2xl text-inchiostro'}
            style={editingId === conto.id ? undefined : { background: `linear-gradient(140deg, ${coloriConti[conto.id]}, ${scurisci(coloriConti[conto.id], 0.84)})` }}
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
                <div className="relative flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-inchiostro/15 flex items-center justify-center shrink-0">
                      <Landmark className="w-[18px] h-[18px]" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[15px] font-semibold truncate leading-tight">{conto.nome}</p>
                      {cointestati?.[conto.id] && (
                        <p className="text-xs opacity-75">Cointestato · tua quota {cointestati[conto.id].quota}%</p>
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
                      className="w-9 h-9 flex items-center justify-center rounded-[10px] bg-inchiostro/10 hover:bg-inchiostro/20 transition-colors"
                      title="Modifica conto"
                      aria-label="Modifica conto"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button onClick={() => eliminaConto(conto.id)} className="w-9 h-9 flex items-center justify-center rounded-[10px] bg-inchiostro/10 hover:bg-inchiostro/20 transition-colors" title="Elimina conto" aria-label="Elimina conto">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <Importo
                  valore={conto.saldo_iniziale}
                  nascosto={nascondiDati}
                  className="relative cifra font-medium text-[26px] whitespace-nowrap leading-tight"
                />
              </>
            )}
          </div>
        ))}
      </div>
    )}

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

    <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 md:p-6 space-y-4 shadow-xl">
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

    </>
    </>
  );
}
