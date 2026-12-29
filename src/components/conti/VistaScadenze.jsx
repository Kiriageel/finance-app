// Conti → Scadenze: calendario mensile di automazioni, scadenze irregolari e bollette
import { Check, Calendar, CalendarDays } from 'lucide-react';
import { formatCurrency } from '../../utils/format';
import ScadenzeIrregolariCard from '../ScadenzeIrregolariCard';
import BolletteEmailCard from '../BolletteEmailCard';

export function VistaScadenze({
  anticipa, anticipoInCorso, bollette, calendarioScadenze, cambiaPianiIrregolari, categorie, conti,
  dettaglioGiorno, giornoDettaglio, isOnline, nascondiDati, notify, onAnticipa, onPatch,
  onRicaricaBollette, pianiIrregolari, rataInPagamento, setGiornoDettaglio, setRataInPagamento,
  speseRicorrenti, statoBollette
}) {
  return (
    <>
    <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 md:p-6 space-y-4 shadow-xl animate-in fade-in duration-200">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-bold text-base text-white flex items-center gap-2">
            <CalendarDays className="w-5 h-5 shrink-0 text-blue-400" />
            Scadenzario pagamenti mensile
          </h3>
          <p className="text-xs text-zinc-400 mt-0.5 capitalize">{calendarioScadenze.nomeMese}</p>
        </div>
        <span className="shrink-0 whitespace-nowrap text-xs px-2.5 py-1 rounded-full bg-blue-500/15 text-blue-300 font-bold">
          {speseRicorrenti.length} addebiti
        </span>
      </div>

      {/* INTESTAZIONE GIORNI SETTIMANA */}
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-zinc-500">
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
                    <span className="block text-[11px] font-extrabold text-amber-400 truncate">
                      {totaleGiorno > 0 ? `-${Math.round(totaleGiorno)}€` : 'da def.'}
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
                  <p className="text-[11px] text-zinc-500">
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
    </>
  );
}
