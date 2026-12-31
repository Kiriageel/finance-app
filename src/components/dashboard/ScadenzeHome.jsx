// Home → prossime scadenze dei 7 giorni
import { Calendar } from 'lucide-react';
import { formatCurrency } from '../../utils/format';
import { iconaCategoria, coloreCategoria } from '../../utils/aspetto';

/** Elenco delle scadenze: in Home e nel pannello "La tua settimana". */
export function RigheScadenze({ scadenze, mappaCat, nascondiDati }) {
  return (
    <div className="divide-y divide-white/5">
      {scadenze.map(s => {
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
  );
}

export function ScadenzeHome({
  mappaCat, nascondiDati, speseInScadenza
}) {
  return (
    <>
    <div className="p-4 md:p-5 rounded-2xl bg-zinc-900 border border-white/[0.08] animate-in fade-in duration-200">
      <div className="flex items-center justify-between mb-1">
        <span className="text-[17px] font-medium">In scadenza</span>
        <span className="text-[13px] text-zinc-500">
          {speseInScadenza.length} in 7 giorni
        </span>
      </div>
      <RigheScadenze scadenze={speseInScadenza} mappaCat={mappaCat} nascondiDati={nascondiDati} />
    </div>
    </>
  );
}
