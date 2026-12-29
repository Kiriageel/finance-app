// Conti → Saldi: carte dei conti, nuovo conto, previsione a 30/60 giorni, resa della liquidità
import { useCallback, useMemo, useState } from 'react';
import { Landmark, Trash2, Pencil, Plus } from 'lucide-react';
import { mappaColoriConti, scurisci } from '../../utils/aspetto';
import Importo from '../Importo';
import { StimaInteressi } from './StimaInteressi';
import { PrevisioneSaldo } from './PrevisioneSaldo';
import { ResaLiquidita } from './ResaLiquidita';
import { ModificaContoModal } from './ModificaContoModal';

export function VistaSaldi({
  aggiungiConto, bollette, bustePaga, categorie, cointestati, coloriScelti, conti, contoSelezionatoId,
  editingId, eliminaConto, nascondiDati, nome, orizzonteGiorni, pianiIrregolari, saldo, salvaModifica, scegliColore,
  setContoSelezionatoId, setEditingId, setNome, setOrizzonteGiorni,
  setSaldo, speseRicorrenti, transazioni
}) {
  const coloriConti = useMemo(() => mappaColoriConti(conti, coloriScelti), [conti, coloriScelti]);
  const [nuovoConto, setNuovoConto] = useState(false);
  const inModifica = conti.find(c => c.id === editingId);
  const chiudiModifica = useCallback(() => setEditingId(null), [setEditingId]);

  return (
    <>
    <>
    {conti.length === 0 ? (
      <p className="text-center text-zinc-500 py-10 text-sm">Nessun conto presente. Creane uno qui sotto.</p>
    ) : (
      // Conti come "carte" colorate nel colore scelto (redesign); si modificano in un pannello
      <div className="flex sm:grid sm:grid-cols-2 gap-3 overflow-x-auto sm:overflow-visible snap-x snap-mandatory scrollbar-none -mx-4 px-4 sm:mx-0 sm:px-0">
        {conti.map(conto => (
          <div
            key={conto.id}
            className="carta-conto relative overflow-hidden w-[82%] sm:w-auto shrink-0 snap-start min-h-[150px] p-4 md:p-5 flex flex-col justify-between gap-3 rounded-2xl text-inchiostro"
            style={{ background: `linear-gradient(140deg, ${coloriConti[conto.id]}, ${scurisci(coloriConti[conto.id], 0.84)})` }}
          >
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
                  onClick={() => setEditingId(conto.id)}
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
            <div className="relative">
              <Importo
                valore={conto.saldo_iniziale}
                nascosto={nascondiDati}
                className="cifra font-medium text-[26px] whitespace-nowrap leading-tight"
              />
              {!cointestati?.[conto.id] && (
                <StimaInteressi conto={conto} transazioni={transazioni} speseRicorrenti={speseRicorrenti} nascondiDati={nascondiDati} />
              )}
            </div>
          </div>
        ))}
      </div>
    )}

    {inModifica && (
      <ModificaContoModal
        key={inModifica.id}
        conto={inModifica}
        colore={coloriConti[inModifica.id]}
        onScegliColore={scegliColore}
        onSalva={salvaModifica}
        onClose={chiudiModifica}
      />
    )}

    {/* Si crea un conto di rado: il modulo compare solo quando serve */}
    {!nuovoConto && conti.length > 0 ? (
      <button type="button" onClick={() => setNuovoConto(true)} className="!mt-3 min-h-[40px] text-sm font-semibold text-blue-400 flex items-center gap-1.5">
        <Plus className="w-4 h-4" /> Nuovo conto
      </button>
    ) : (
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
    )}

    <PrevisioneSaldo
      bollette={bollette}
      bustePaga={bustePaga}
      categorie={categorie}
      cointestati={cointestati}
      conti={conti}
      contoSelezionatoId={contoSelezionatoId}
      nascondiDati={nascondiDati}
      orizzonteGiorni={orizzonteGiorni}
      pianiIrregolari={pianiIrregolari}
      setContoSelezionatoId={setContoSelezionatoId}
      setOrizzonteGiorni={setOrizzonteGiorni}
      speseRicorrenti={speseRicorrenti}
      transazioni={transazioni}
    />

    <ResaLiquidita
      categorie={categorie}
      cointestati={cointestati}
      conti={conti}
      nascondiDati={nascondiDati}
      transazioni={transazioni}
    />
    </>
    </>
  );
}
