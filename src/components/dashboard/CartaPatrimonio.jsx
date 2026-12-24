// Home → carta del patrimonio netto: curva dell'anno, composizione a colori
import { Eye, EyeOff, ArrowUpRight, ArrowDownRight } from 'lucide-react';
import { formatCurrency } from '../../utils/format';
import Importo from '../Importo';
import { formatEuroIntero, CurvaPatrimonio } from '../dashboard/GraficiHome';
import { COLORI_COMPOSIZIONE } from './comune';

export function CartaPatrimonio({
  andamento, composizione, etichetteAndamento, nascondiDati, patrimonioNetto, primoCaricamento,
  saldoConti, segno, setNascondiDati, valoreETF, valoreFisici
}) {
  return (
    <>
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
    </>
  );
}
